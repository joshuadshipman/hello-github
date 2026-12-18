'use strict';

const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { systemClock } = require('../contracts/clock');
const { createConversationService } = require('./conversation_service');
const { createMemoryRepos } = require('../persistence/memory');

/** Default resumption window: 72 hours in milliseconds */
const DEFAULT_RESUMPTION_WINDOW_MS = 72 * 60 * 60 * 1000;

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
 * Normalizes channel identifier to canonical payload schema enum.
 * Maps 'WEB_CHAT' to 'CHAT' to ensure compatibility with session.started schema.
 * @param {string} channel
 * @returns {string}
 */
function normalizeChannel(channel) {
  if (typeof channel !== 'string') return channel;
  const upper = channel.trim().toUpperCase();
  if (upper === 'WEB_CHAT') return 'CHAT';
  return upper;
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
 * Inspects whether a customer is an unverified chat-anonymous actor.
 * @param {string} tenantId
 * @param {string} customerId
 * @param {Object} repos
 * @returns {Promise<boolean>}
 */
async function isCustomerUnverifiedAnonymous(tenantId, customerId, repos) {
  if (!repos || !customerId) return false;

  // 1. Inspect customer document in repos.customers if available
  if (repos.customers && typeof repos.customers.get === 'function') {
    const cust = await repos.customers.get(tenantId, customerId);
    if (cust) {
      if ((cust.status === 'ANONYMOUS' || cust.anonymous === true) && !cust.verified) {
        return true;
      }
      if (cust.metadata && (cust.metadata.anonymous === true || cust.metadata.unverified === true)) {
        if (!cust.verified && !cust.metadata.verified) {
          return true;
        }
      }
    }
  }

  // 2. Inspect customer identifiers in repos.customer_identifiers
  if (repos.customer_identifiers && typeof repos.customer_identifiers.query === 'function') {
    const idDocs = await repos.customer_identifiers.query(tenantId);
    if (Array.isArray(idDocs)) {
      const customerIds = idDocs.filter((d) => d.customer_id === customerId);
      if (customerIds.length > 0) {
        // Any verified identifier grants verified identity status
        const hasVerified = customerIds.some((d) => Boolean(d.verified));
        if (hasVerified) return false;

        // All identifiers are CHAT_ANON_ID and unverified
        const allChatAnon = customerIds.every(
          (d) => (d.kind || '').toUpperCase() === 'CHAT_ANON_ID'
        );
        if (allChatAnon) return true;

        // Customer has CHAT_ANON_ID and 0 verified credentials
        const hasChatAnon = customerIds.some(
          (d) => (d.kind || '').toUpperCase() === 'CHAT_ANON_ID'
        );
        if (hasChatAnon && !hasVerified) return true;
      }
    }
  }

  return false;
}

/**
 * Inspects whether a candidate conversation holds verified data.
 * Signals include direct flags, metadata flags, verified tags, or verified channel sessions.
 * @param {string} tenantId
 * @param {Object} conv
 * @param {Object} repos
 * @returns {Promise<boolean>}
 */
async function conversationHasVerifiedData(tenantId, conv, repos) {
  if (!conv) return false;

  // 1. Direct verified flags on conversation document
  if (conv.has_verified_data === true || conv.verified_data === true) {
    return true;
  }

  // 2. Metadata verified flags
  if (conv.metadata && typeof conv.metadata === 'object') {
    if (
      conv.metadata.has_verified_data === true ||
      conv.metadata.verified === true ||
      conv.metadata.verified_data === true
    ) {
      return true;
    }
  }

  // 3. Conversation tags
  if (Array.isArray(conv.tags)) {
    const verifiedTags = [
      'VERIFIED',
      'VERIFIED_DATA',
      'HAS_VERIFIED_DATA',
      'PAYMENT_VERIFIED',
      'CLAIM_VERIFIED'
    ];
    if (
      conv.tags.some(
        (t) => typeof t === 'string' && verifiedTags.includes(t.trim().toUpperCase())
      )
    ) {
      return true;
    }
  }

  // 4. Channel sessions with verified credentials attached to this conversation
  if (repos && repos.channel_sessions && typeof repos.channel_sessions.query === 'function') {
    const sessions = await repos.channel_sessions.query(tenantId);
    if (Array.isArray(sessions)) {
      const convSessions = sessions.filter((s) => s.conversation_id === conv.conversation_id);
      for (const s of convSessions) {
        if (s.metadata && typeof s.metadata === 'object') {
          if (
            s.metadata.has_verified_data === true ||
            s.metadata.verified === true ||
            s.metadata.caller_verified === true
          ) {
            return true;
          }
        }
        const chan = (s.channel || '').toUpperCase();
        if (['VOICE', 'SMS', 'EMAIL'].includes(chan) && s.metadata && s.metadata.verified === true) {
          return true;
        }
      }
    }
  }

  return false;
}

/**
 * Factory for Cross-Channel Continuation service (OMNI-FND-031).
 * @param {Object} [opts={}]
 * @param {Object} [opts.repos] - Repositories containing conversations, channel_sessions, customers, customer_identifiers
 * @param {Object} [opts.conversations] - ConversationService instance
 * @param {Object} [opts.clock] - Clock instance
 * @param {Object} [opts.ids] - ID generator
 */
function createContinuation(opts = {}) {
  const defaultMemory = createMemoryRepos();
  const repos = opts.repos || defaultMemory;
  const clock = opts.clock || systemClock;
  const conversations =
    opts.conversations ||
    createConversationService({
      repos,
      clock,
      ids: opts.ids
    });

  // Mutex locks for serializing concurrent continuation requests
  const locks = new Map();

  function withLock(lockKey, fn) {
    const prev = locks.get(lockKey) || Promise.resolve();
    let release;
    const current = new Promise((resolve) => {
      release = resolve;
    });
    locks.set(lockKey, prev.then(() => current));

    return prev.then(async () => {
      try {
        return await fn();
      } finally {
        release();
      }
    });
  }

  /**
   * Finds a resumable conversation for a customer within a tenant.
   * Enforces 72-hour window and Security Gate: an unverified chat-anonymous caller
   * is strictly barred from resuming any conversation holding verified data.
   *
   * @param {string} tenantId
   * @param {string|null} customerId
   * @param {Object} [options={}]
   * @param {number} [options.windowMs=259200000] Resumption window in ms (default: 72 hours)
   * @param {string|Date|number} [options.now] Custom reference time
   * @param {boolean} [options.isAnonymous] Explicit anonymous flag override
   * @returns {Promise<Record<string, any>|null>} Most recent resumable conversation, or null
   */
  async function findResumable(tenantId, customerId, options = {}) {
    assertNonEmptyString(tenantId, 'tenantId');

    if (!customerId || typeof customerId !== 'string' || customerId.trim() === '') {
      return null;
    }

    const normCustomerId = customerId.trim();
    const windowMs =
      typeof options.windowMs === 'number' && options.windowMs > 0
        ? options.windowMs
        : DEFAULT_RESUMPTION_WINDOW_MS;

    let nowMs;
    if (options.now !== undefined && options.now !== null) {
      nowMs = new Date(options.now).getTime();
    } else if (clock && typeof clock.now === 'function') {
      nowMs = clock.now().getTime();
    } else {
      nowMs = Date.now();
    }

    const convRepo = repos.conversations;
    if (!convRepo || typeof convRepo.query !== 'function') {
      return null;
    }

    const allConversations = await convRepo.query(tenantId);
    if (!Array.isArray(allConversations)) {
      return null;
    }

    // Filter candidate conversations
    const candidates = allConversations.filter((c) => {
      if (c.tenant_id !== tenantId) return false;
      if (c.customer_id !== normCustomerId) return false;
      if (c.status !== 'OPEN') return false;

      const activityIso = c.last_event_at || c.opened_at || c.created_at;
      if (!activityIso) return false;
      const activityMs = new Date(activityIso).getTime();
      if (Number.isNaN(activityMs)) return false;

      const elapsed = nowMs - activityMs;
      return elapsed <= windowMs;
    });

    if (candidates.length === 0) {
      return null;
    }

    // Sort descending by most recent activity
    candidates.sort((a, b) => {
      const timeA = new Date(a.last_event_at || a.opened_at || 0).getTime();
      const timeB = new Date(b.last_event_at || b.opened_at || 0).getTime();
      return timeB - timeA;
    });

    // Security Gate check:
    // An UNVERIFIED chat-anonymous customer NEVER resumes a conversation that holds verified data!
    const isAnon =
      options.isAnonymous !== undefined
        ? Boolean(options.isAnonymous)
        : await isCustomerUnverifiedAnonymous(tenantId, normCustomerId, repos);

    for (const candidate of candidates) {
      if (isAnon) {
        const hasVerified = await conversationHasVerifiedData(tenantId, candidate, repos);
        if (hasVerified) {
          // Denied by security gate: skip candidate
          continue;
        }
      }
      return deepFreeze(clone(candidate));
    }

    return null;
  }

  /**
   * Resumes an existing conversation if eligible within the window, or opens a new one.
   * Attaches the incoming channel session idempotently.
   *
   * @param {string} tenantId
   * @param {Object} params
   * @param {string|null} [params.customerId=null]
   * @param {string} params.channel
   * @param {string} params.provider
   * @param {string} params.providerSessionRef
   * @param {string} [params.locale='en']
   * @param {Record<string, any>} [params.metadata={}]
   * @param {number} [params.windowMs]
   * @param {string|Date|number} [params.now]
   * @param {boolean} [params.isAnonymous]
   * @param {Object|null} [params.agentRef=null]
   * @returns {Promise<{ conversation: Record<string, any>, session: Record<string, any>, resumed: boolean, isNewSession: boolean, idempotent?: boolean }>}
   */
  async function continueOrOpen(tenantId, params = {}) {
    assertNonEmptyString(tenantId, 'tenantId');
    if (!params || typeof params !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'params must be an object');
    }

    assertNonEmptyString(params.channel, 'channel');
    assertNonEmptyString(params.provider, 'provider');
    assertNonEmptyString(params.providerSessionRef, 'providerSessionRef');

    const customerId =
      params.customerId !== undefined && params.customerId !== null && typeof params.customerId === 'string'
        ? params.customerId.trim()
        : null;

    const rawChannel = normalizeChannel(params.channel);
    const rawProvider = params.provider.trim().toUpperCase();
    const providerSessionRef = params.providerSessionRef.trim();
    const locale = params.locale || 'en';
    const metadata = clone(params.metadata || {});
    const agentRef = params.agentRef || null;
    const windowMs = params.windowMs;
    const now = params.now;
    const isAnonymous = params.isAnonymous;

    const lockKey = `${tenantId}:continuation:${providerSessionRef}`;

    return withLock(lockKey, async () => {
      // 1. Idempotency check: does a session with this providerSessionRef already exist?
      const existingSession = await conversations.getBySessionRef(
        tenantId,
        rawProvider,
        providerSessionRef
      );

      if (existingSession) {
        const conv = await conversations.getConversation(
          tenantId,
          existingSession.conversation_id
        );
        return deepFreeze({
          conversation: conv,
          session: existingSession,
          resumed: false,
          isNewSession: false,
          idempotent: true
        });
      }

      // 2. Check for resumable conversation if customerId is present
      let resumable = null;
      if (customerId) {
        resumable = await findResumable(tenantId, customerId, {
          windowMs,
          now,
          isAnonymous
        });
      }

      if (resumable) {
        // Resume existing conversation by attaching new session
        const session = await conversations.attachSession(tenantId, resumable.conversation_id, {
          channel: rawChannel,
          provider: rawProvider,
          providerSessionRef,
          metadata
        });

        const updatedConv = await conversations.getConversation(
          tenantId,
          resumable.conversation_id
        );

        return deepFreeze({
          conversation: updatedConv || resumable,
          session,
          resumed: true,
          isNewSession: true
        });
      }

      // 3. No resumable conversation found -> open a new conversation and attach session
      const newConv = await conversations.open(tenantId, {
        customerId,
        locale,
        metadata,
        agentRef
      });

      const session = await conversations.attachSession(tenantId, newConv.conversation_id, {
        channel: rawChannel,
        provider: rawProvider,
        providerSessionRef,
        metadata
      });

      const updatedConv = await conversations.getConversation(
        tenantId,
        newConv.conversation_id
      );

      return deepFreeze({
        conversation: updatedConv || newConv,
        session,
        resumed: false,
        isNewSession: true
      });
    });
  }

  return deepFreeze({
    findResumable,
    continueOrOpen,
    DEFAULT_RESUMPTION_WINDOW_MS
  });
}

module.exports = {
  createContinuation,
  DEFAULT_RESUMPTION_WINDOW_MS
};
