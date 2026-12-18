'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { systemClock } = require('../contracts/clock');
const { newId: defaultNewId } = require('../contracts/ids');
const { createMemoryRepos } = require('../persistence/memory');
const { assertValidPayload } = require('../contracts/payload_schemas');

// SUPPORTED_LOCALES: canonical EN/ES bilingual parity set. Pass 7 hardening -
// every other locale variant collapses onto one of these two so downstream
// (prompts, Jarvis/JEV signal routing, OSINT/Mirofish consumers) never has to
// branch on a third shape.
const SUPPORTED_LOCALES = Object.freeze({
  en: 'en', 'en-us': 'en', 'en-gb': 'en', 'en-ca': 'en',
  es: 'es', 'es-us': 'es', 'es-mx': 'es', 'es-es': 'es', 'es-419': 'es'
});

/**
 * Normalizes a locale string to the canonical 'en' or 'es' tag.
 * @param {any} locale
 * @returns {string}
 */
function normalizeLocale(locale) {
  const raw = typeof locale === 'string' && locale.trim() !== '' ? locale.trim().toLowerCase() : 'en';
  const canonical = SUPPORTED_LOCALES[raw];
  if (!canonical) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Unsupported locale "${locale}". Supported locales: en, es (and regional variants).`
    );
  }
  return canonical;
}

/**
 * Deterministic, non-LLM signal emitter for cross-module telemetry contracts
 * (Jarvis/JEV routing, OSINT/Mirofish consumers). Never throws: a telemetry
 * sink failure must not break the conversation/session state transition it
 * is reporting on.
 * @param {{record?: Function}|null|undefined} telemetry
 * @param {string} signal
 * @param {Record<string, any>} payload
 */
function emitSignal(telemetry, signal, payload) {
  if (!telemetry || typeof telemetry.record !== 'function') return;
  try {
    telemetry.record(signal, payload);
  } catch (_) {
    // deterministic signal routing is best-effort; never propagate sink errors
  }
}

/**
 * Deep-clones an object or value to prevent reference leakage.
 * @template T
 * @param {T} val
 * @returns {T}
 */
function clone(val) {
  if (val === undefined || val === null) return val;
  if (typeof structuredClone === 'function') {
    return structuredClone(val);
  }
  return JSON.parse(JSON.stringify(val));
}

/**
 * Recursively deep-freezes an object.
 * @template T
 * @param {T} obj
 * @returns {T}
 */
function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  Object.freeze(obj);
  for (const key of Object.getOwnPropertyNames(obj)) {
    const val = obj[key];
    if (val !== null && typeof val === 'object' && !Object.isFrozen(val)) {
      deepFreeze(val);
    }
  }
  return obj;
}

/**
 * Validates non-empty string.
 * @param {any} val
 * @param {string} fieldName
 */
function assertNonEmptyString(val, fieldName) {
  if (typeof val !== 'string' || val.trim() === '') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `${fieldName} must be a non-empty string, got: ${typeof val === 'string' ? 'empty string' : typeof val}`
    );
  }
}

/**
 * Canonical factory for Conversation and Channel Session Service.
 * @param {Object} [opts={}]
 * @param {Object} [opts.repos] - Persistence repositories containing conversations and channel_sessions
 * @param {Object} [opts.events] - EventLog writer service implementing append(tenantId, event)
 * @param {Object} [opts.clock] - Clock instance
 * @param {Object} [opts.ids] - ID generator instance
 */
function createConversationService(opts = {}) {
  const defaultMemory = createMemoryRepos();
  const repos = opts.repos || defaultMemory;
  const convRepo = repos.conversations;
  const sessionRepo = repos.channel_sessions;
  const events = opts.events || repos.events || defaultMemory.events;
  const clock = opts.clock || systemClock;
  const ids = opts.ids || { newId: defaultNewId };
  const telemetry = opts.telemetry || null;

  if (!convRepo) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'createConversationService requires repos.conversations');
  }
  if (!sessionRepo) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'createConversationService requires repos.channel_sessions');
  }
  if (!events || typeof events.append !== 'function') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'createConversationService requires events.append method');
  }

  // Mutex locks for serialization on concurrent calls
  const locks = new Map();

  function withLock(lockKey, fn) {
    const prev = locks.get(lockKey) || Promise.resolve();
    let release;
    const current = new Promise((resolve) => {
      release = resolve;
    });
    const chainTail = prev.then(() => current);
    locks.set(lockKey, chainTail);

    return prev.then(async () => {
      try {
        return await fn();
      } finally {
        release();
        // STRESS/CONCURRENCY-07: under high-concurrency churn across many
        // distinct lockKeys (one per providerSessionRef), never releasing the
        // map entry leaks one Promise reference per key for the process
        // lifetime. Drop it once this chain has settled, but only if nobody
        // queued another waiter after us (locks.get === our tail).
        if (locks.get(lockKey) === chainTail) {
          locks.delete(lockKey);
        }
      }
    });
  }

  function generateId(prefix) {
    if (ids && typeof ids.newId === 'function') {
      return ids.newId(prefix);
    }
    return `${prefix}_${crypto.randomUUID()}`;
  }

  function getTimestamp() {
    if (clock && typeof clock.iso === 'function') {
      return clock.iso();
    }
    if (clock && typeof clock.now === 'function') {
      return clock.now().toISOString();
    }
    return new Date().toISOString();
  }

  /**
   * Opens a new conversation within a tenant and emits conversation.opened event.
   * Rolls back conversation record if event append rejects.
   * @param {string} tenantId
   * @param {Object} [params={}]
   * @param {string|null} [params.customerId=null]
   * @param {string} [params.locale='en']
   * @param {Record<string, any>} [params.metadata={}]
   * @param {Object|null} [params.agentRef=null]
   * @returns {Promise<Record<string, any>>}
   */
  async function open(tenantId, params = {}) {
    assertNonEmptyString(tenantId, 'tenantId');

    const customerId = params.customerId !== undefined ? params.customerId : null;
    const locale = normalizeLocale(params.locale);
    const metadata = clone(params.metadata || {});
    const agentRef = params.agentRef || null;

    const conversationId = generateId('cnv');
    const now = getTimestamp();

    const conversationDoc = {
      conversation_id: conversationId,
      tenant_id: tenantId,
      customer_id: customerId,
      status: 'OPEN',
      ai_paused: false,
      locale: locale,
      agent_ref: agentRef,
      opened_at: now,
      last_event_at: now,
      closed_at: null,
      workflow_state_id: null,
      disposition: null,
      tags: []
    };

    // 1. Put conversation doc in repo
    await convRepo.put(tenantId, conversationDoc);

    // 2. Build and validate event
    const eventPayload = Object.keys(metadata).length > 0 ? { metadata } : {};
    assertValidPayload('conversation.opened', eventPayload);

    const event = {
      event_id: generateId('evt'),
      schema_version: 1,
      tenant_id: tenantId,
      conversation_id: conversationId,
      session_id: null,
      type: 'conversation.opened',
      channel: 'SYSTEM',
      actor: {
        kind: 'SYSTEM',
        id: null
      },
      occurred_at: now,
      recorded_at: now,
      correlation_id: null,
      causation_id: null,
      idempotency_key: `evt_open_${conversationId}`,
      payload: eventPayload
    };

    // 3. Append event with rollback on error
    try {
      await events.append(tenantId, event);
    } catch (err) {
      await convRepo.delete(tenantId, conversationId);
      throw err;
    }

    emitSignal(telemetry, 'conversation.opened', {
      tenant_id: tenantId,
      conversation_id: conversationId,
      locale
    });

    return deepFreeze(clone(conversationDoc));
  }

  /**
   * Attaches a channel session to a conversation and emits session.started event.
   * Idempotent by providerSessionRef: returns existing session without duplicating event.
   * @param {string} tenantId
   * @param {string} conversationId
   * @param {Object} params
   * @param {string} params.channel
   * @param {string} params.provider
   * @param {string} params.providerSessionRef
   * @param {Record<string, any>} [params.metadata={}]
   * @returns {Promise<Record<string, any>>}
   */
  async function attachSession(tenantId, conversationId, params = {}) {
    assertNonEmptyString(tenantId, 'tenantId');
    assertNonEmptyString(conversationId, 'conversationId');
    assertNonEmptyString(params.channel, 'channel');
    assertNonEmptyString(params.provider, 'provider');
    assertNonEmptyString(params.providerSessionRef, 'providerSessionRef');

    const rawChannel = params.channel.trim().toUpperCase();
    const rawProvider = params.provider.trim().toUpperCase();
    const providerSessionRef = params.providerSessionRef.trim();
    const metadata = clone(params.metadata || {});

    const lockKey = `${tenantId}:attach:${providerSessionRef}`;

    return withLock(lockKey, async () => {
      // 1. Ensure conversation exists in tenant
      const conv = await convRepo.get(tenantId, conversationId);
      if (!conv || conv.tenant_id !== tenantId) {
        throw new OmniError(
          ERROR_CODES.NOT_FOUND,
          `Conversation "${conversationId}" not found for tenant "${tenantId}"`
        );
      }

      // 2. Check for existing session with same providerSessionRef
      const existingSessions = await sessionRepo.query(tenantId);
      if (Array.isArray(existingSessions)) {
        const found = existingSessions.find(
          (s) => s.provider_session_ref === providerSessionRef
        );
        if (found) {
          // Idempotent return
          return deepFreeze(clone(found));
        }
      }

      // 3. Create new session doc
      const sessionId = generateId('ses');
      const now = getTimestamp();

      const sessionDoc = {
        session_id: sessionId,
        tenant_id: tenantId,
        conversation_id: conversationId,
        channel: rawChannel,
        provider: rawProvider,
        provider_session_ref: providerSessionRef,
        status: 'ACTIVE',
        started_at: now,
        ended_at: null,
        metadata
      };

      await sessionRepo.put(tenantId, sessionDoc);

      // Update conversation last_event_at
      const updatedConv = {
        ...conv,
        last_event_at: now
      };
      await convRepo.put(tenantId, updatedConv);

      // 4. Emit session.started event
      const eventPayload = {
        channel: rawChannel,
        provider_session_ref: providerSessionRef
      };
      assertValidPayload('session.started', eventPayload);

      const event = {
        event_id: generateId('evt'),
        schema_version: 1,
        tenant_id: tenantId,
        conversation_id: conversationId,
        session_id: sessionId,
        type: 'session.started',
        channel: rawChannel,
        actor: {
          kind: 'SYSTEM',
          id: null
        },
        occurred_at: now,
        recorded_at: now,
        correlation_id: null,
        causation_id: null,
        idempotency_key: `evt_ses_started_${sessionId}`,
        payload: eventPayload
      };

      try {
        await events.append(tenantId, event);
      } catch (err) {
        await sessionRepo.delete(tenantId, sessionId);
        throw err;
      }

      emitSignal(telemetry, 'session.started', {
        tenant_id: tenantId,
        conversation_id: conversationId,
        session_id: sessionId,
        channel: rawChannel
      });

      return deepFreeze(clone(sessionDoc));
    });
  }

  /**
   * Ends an active channel session and emits session.ended event.
   * @param {string} tenantId
   * @param {string} sessionId
   * @param {string} [reason='AGENT_COMPLETED']
   * @param {number} [durationMs]
   * @returns {Promise<Record<string, any>>}
   */
  async function endSession(tenantId, sessionId, reason = 'AGENT_COMPLETED', durationMs) {
    assertNonEmptyString(tenantId, 'tenantId');
    assertNonEmptyString(sessionId, 'sessionId');

    const validReasons = ['CALLER_HUNG_UP', 'AGENT_COMPLETED', 'TIMEOUT', 'ERROR', 'TRANSFERRED'];
    const normReason = typeof reason === 'string' ? reason.trim().toUpperCase() : 'AGENT_COMPLETED';

    if (!validReasons.includes(normReason)) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Invalid session end reason "${reason}". Must be one of: ${validReasons.join(', ')}`
      );
    }

    if (durationMs !== undefined && durationMs !== null) {
      if (typeof durationMs !== 'number' || durationMs < 0 || !Number.isInteger(durationMs)) {
        throw new OmniError(
          ERROR_CODES.VALIDATION_FAILED,
          `durationMs must be a non-negative integer, got: ${durationMs}`
        );
      }
    }

    const sess = await sessionRepo.get(tenantId, sessionId);
    if (!sess || sess.tenant_id !== tenantId) {
      throw new OmniError(
        ERROR_CODES.NOT_FOUND,
        `Session "${sessionId}" not found for tenant "${tenantId}"`
      );
    }

    const now = getTimestamp();
    const updatedSession = {
      ...sess,
      status: 'ENDED',
      ended_at: now
    };

    await sessionRepo.put(tenantId, updatedSession);

    // Update conversation last_event_at
    const conv = await convRepo.get(tenantId, sess.conversation_id);
    if (conv && conv.tenant_id === tenantId) {
      await convRepo.put(tenantId, {
        ...conv,
        last_event_at: now
      });
    }

    // Emit session.ended event
    const eventPayload = {
      reason: normReason,
      ...(durationMs !== undefined && durationMs !== null ? { duration_ms: durationMs } : {})
    };
    assertValidPayload('session.ended', eventPayload);

    const event = {
      event_id: generateId('evt'),
      schema_version: 1,
      tenant_id: tenantId,
      conversation_id: sess.conversation_id,
      session_id: sessionId,
      type: 'session.ended',
      channel: sess.channel || 'SYSTEM',
      actor: {
        kind: 'SYSTEM',
        id: null
      },
      occurred_at: now,
      recorded_at: now,
      correlation_id: null,
      causation_id: null,
      idempotency_key: `evt_ses_ended_${sessionId}`,
      payload: eventPayload
    };

    await events.append(tenantId, event);

    emitSignal(telemetry, 'session.ended', {
      tenant_id: tenantId,
      session_id: sessionId,
      conversation_id: sess.conversation_id,
      reason: normReason
    });

    return deepFreeze(clone(updatedSession));
  }

  /**
   * Closes a conversation and emits conversation.closed event.
   * @param {string} tenantId
   * @param {string} conversationId
   * @param {string} [disposition='RESOLVED']
   * @param {string} [summary]
   * @returns {Promise<Record<string, any>>}
   */
  async function close(tenantId, conversationId, disposition = 'RESOLVED', summary) {
    assertNonEmptyString(tenantId, 'tenantId');
    assertNonEmptyString(conversationId, 'conversationId');

    const validDispositions = ['RESOLVED', 'ABANDONED', 'ESCALATED', 'TRANSFERRED', 'TIMEOUT', 'OTHER'];
    const normDisposition = typeof disposition === 'string' ? disposition.trim().toUpperCase() : 'RESOLVED';

    if (!validDispositions.includes(normDisposition)) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Invalid disposition "${disposition}". Must be one of: ${validDispositions.join(', ')}`
      );
    }

    const conv = await convRepo.get(tenantId, conversationId);
    if (!conv || conv.tenant_id !== tenantId) {
      throw new OmniError(
        ERROR_CODES.NOT_FOUND,
        `Conversation "${conversationId}" not found for tenant "${tenantId}"`
      );
    }

    const now = getTimestamp();
    const updatedConv = {
      ...conv,
      status: 'CLOSED',
      closed_at: now,
      last_event_at: now,
      disposition: normDisposition
    };

    await convRepo.put(tenantId, updatedConv);

    // Emit conversation.closed event
    const eventPayload = {
      disposition: normDisposition,
      ...(summary && typeof summary === 'string' ? { summary: summary.trim() } : {})
    };
    assertValidPayload('conversation.closed', eventPayload);

    const event = {
      event_id: generateId('evt'),
      schema_version: 1,
      tenant_id: tenantId,
      conversation_id: conversationId,
      session_id: null,
      type: 'conversation.closed',
      channel: 'SYSTEM',
      actor: {
        kind: 'SYSTEM',
        id: null
      },
      occurred_at: now,
      recorded_at: now,
      correlation_id: null,
      causation_id: null,
      idempotency_key: `evt_conv_closed_${conversationId}`,
      payload: eventPayload
    };

    await events.append(tenantId, event);

    emitSignal(telemetry, 'conversation.closed', {
      tenant_id: tenantId,
      conversation_id: conversationId,
      disposition: normDisposition
    });

    return deepFreeze(clone(updatedConv));
  }

  /**
   * Retrieves a channel session by its provider reference within a tenant.
   * @param {string} tenantId
   * @param {string} [provider]
   * @param {string} ref
   * @returns {Promise<Record<string, any>|null>}
   */
  async function getBySessionRef(tenantId, provider, ref) {
    if (!tenantId || typeof tenantId !== 'string') return null;

    // Handle 2-arg signature getBySessionRef(tenantId, ref)
    const targetRef = ref !== undefined ? ref : provider;
    const targetProvider = ref !== undefined ? provider : null;

    if (!targetRef || typeof targetRef !== 'string') return null;

    const docs = await sessionRepo.query(tenantId);
    if (!Array.isArray(docs)) return null;

    const normRef = targetRef.trim();
    const normProvider = targetProvider ? targetProvider.trim().toUpperCase() : null;

    const match = docs.find((s) => {
      if (s.provider_session_ref !== normRef) return false;
      if (normProvider && s.provider !== normProvider) return false;
      return true;
    });

    return match ? deepFreeze(clone(match)) : null;
  }

  /**
   * Toggles the ai_paused flag on a conversation.
   * @param {string} tenantId
   * @param {string} conversationId
   * @param {boolean} paused
   * @returns {Promise<Record<string, any>>}
   */
  async function setAiPaused(tenantId, conversationId, paused) {
    assertNonEmptyString(tenantId, 'tenantId');
    assertNonEmptyString(conversationId, 'conversationId');

    const conv = await convRepo.get(tenantId, conversationId);
    if (!conv || conv.tenant_id !== tenantId) {
      throw new OmniError(
        ERROR_CODES.NOT_FOUND,
        `Conversation "${conversationId}" not found for tenant "${tenantId}"`
      );
    }

    const now = getTimestamp();
    const updatedConv = {
      ...conv,
      ai_paused: Boolean(paused),
      last_event_at: now
    };

    await convRepo.put(tenantId, updatedConv);
    return deepFreeze(clone(updatedConv));
  }

  /**
   * Adds a unique tag to a conversation.
   * @param {string} tenantId
   * @param {string} conversationId
   * @param {string} tag
   * @returns {Promise<Record<string, any>>}
   */
  async function addTag(tenantId, conversationId, tag) {
    assertNonEmptyString(tenantId, 'tenantId');
    assertNonEmptyString(conversationId, 'conversationId');
    assertNonEmptyString(tag, 'tag');

    const conv = await convRepo.get(tenantId, conversationId);
    if (!conv || conv.tenant_id !== tenantId) {
      throw new OmniError(
        ERROR_CODES.NOT_FOUND,
        `Conversation "${conversationId}" not found for tenant "${tenantId}"`
      );
    }

    const trimmedTag = tag.trim();
    const currentTags = Array.isArray(conv.tags) ? [...conv.tags] : [];
    if (!currentTags.includes(trimmedTag)) {
      currentTags.push(trimmedTag);
    }

    const now = getTimestamp();
    const updatedConv = {
      ...conv,
      tags: currentTags,
      last_event_at: now
    };

    await convRepo.put(tenantId, updatedConv);
    return deepFreeze(clone(updatedConv));
  }

  /**
   * Retrieves a conversation by ID within a tenant.
   * Returns null if not found or tenant does not match.
   * @param {string} tenantId
   * @param {string} conversationId
   * @returns {Promise<Record<string, any>|null>}
   */
  async function getConversation(tenantId, conversationId) {
    if (!tenantId || typeof tenantId !== 'string') return null;
    if (!conversationId || typeof conversationId !== 'string') return null;

    const conv = await convRepo.get(tenantId, conversationId);
    if (!conv || conv.tenant_id !== tenantId) {
      return null;
    }
    return deepFreeze(clone(conv));
  }

  /**
   * Retrieves a channel session by ID within a tenant.
   * Returns null if not found or tenant does not match.
   * @param {string} tenantId
   * @param {string} sessionId
   * @returns {Promise<Record<string, any>|null>}
   */
  async function getSession(tenantId, sessionId) {
    if (!tenantId || typeof tenantId !== 'string') return null;
    if (!sessionId || typeof sessionId !== 'string') return null;

    const sess = await sessionRepo.get(tenantId, sessionId);
    if (!sess || sess.tenant_id !== tenantId) {
      return null;
    }
    return deepFreeze(clone(sess));
  }

  return deepFreeze({
    open,
    attachSession,
    endSession,
    close,
    getBySessionRef,
    setAiPaused,
    addTag,
    getConversation,
    getSession
  });
}

module.exports = {
  createConversationService
};
