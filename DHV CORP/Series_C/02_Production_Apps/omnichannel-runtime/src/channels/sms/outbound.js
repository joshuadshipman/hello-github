'use strict';

/**
 * Outbound SMS Sender with Consent Gate & Idempotent Send (OMNI-SMS-005)
 *
 * Implements the single canonical outbound SMS sender for the omnichannel runtime:
 * 1. Consent verification:
 *    - REVOKED => throws CONSENT_REQUIRED (never sends after revocation, even with replyToEventId)
 *    - UNKNOWN => allowed ONLY for TRANSACTIONAL purpose with valid replyToEventId (24h inbound window)
 *    - GRANTED => allowed
 * 2. Pluggable policy gates:
 *    - Evaluates gates array sequentially (ALLOW | DEFER | DENY)
 * 3. Idempotent provider dispatch:
 *    - Dedupes by idempotencyKey (calling twilio.createMessage at most once per key)
 * 4. Audit & event recording:
 *    - Emits message.sent event carrying provider_message_ref (Twilio MessageSid)
 *
 * Architectural Invariants:
 * - Clean-room: Zero ambient environment access
 * - Zero terminal logging
 * - Exclusive sender: Only approved createMessage caller in runtime outside channels/twilio/
 */

const { OmniError, ERROR_CODES } = require('../../contracts/errors');
const { normalizePhoneE164 } = require('../../identity/normalize');
const { newId } = require('../../contracts/ids');
const { createIdempotency } = require('../../idempotency/idempotency');

/**
 * Canonical communication purpose categories.
 */
const PURPOSES = Object.freeze(['TRANSACTIONAL', 'MARKETING']);

/**
 * Maximum number of media attachment URLs allowed for outbound MMS.
 */
const MAX_MEDIA = 5;

/**
 * Default reply window duration for UNKNOWN consent: 24 hours in milliseconds.
 */
const INBOUND_REPLY_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Validates and normalizes outbound media attachment URLs.
 * Enforces HTTPS protocol requirement, string item types, and maximum limit of 5 media URLs.
 *
 * @param {any} rawMedia - Single URL string or array of URL strings
 * @returns {string[]} Validated array of HTTPS URLs
 */
function validateMediaUrls(rawMedia) {
  if (rawMedia === undefined || rawMedia === null) {
    return [];
  }

  let list;
  if (Array.isArray(rawMedia)) {
    list = rawMedia;
  } else if (typeof rawMedia === 'string') {
    list = [rawMedia];
  } else {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'mediaUrl must be a string or array of strings'
    );
  }

  if (list.length > MAX_MEDIA) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `mediaUrl cannot exceed ${MAX_MEDIA} URLs (received ${list.length})`
    );
  }

  const validated = [];
  for (const item of list) {
    if (typeof item !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'mediaUrl items must be non-empty strings'
      );
    }
    const trimmed = item.trim();
    if (!trimmed) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'mediaUrl item cannot be an empty string'
      );
    }
    if (!trimmed.toLowerCase().startsWith('https://')) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `mediaUrl must use https:// protocol, received: "${item}"`
      );
    }
    validated.push(trimmed);
  }

  return validated;
}

/**
 * Constructs an absolute statusCallback URL for Twilio message delivery status updates.
 *
 * @param {string} publicBaseUrl - Configured public base URL (e.g. 'https://api.agentangel.io')
 * @param {string} tenantId - Tenant identifier
 * @returns {string} Absolute statusCallback URL with tenant parameter
 */
function buildStatusCallbackUrl(publicBaseUrl, tenantId) {
  if (!publicBaseUrl || typeof publicBaseUrl !== 'string' || !publicBaseUrl.trim()) {
    return '';
  }
  const cleanBase = publicBaseUrl.trim().replace(/\/+$/, '');
  const encodedTenant = encodeURIComponent(tenantId || '');
  return `${cleanBase}/twilio/sms/status?t=${encodedTenant}`;
}

/**
 * Retrieves the current ISO timestamp from an injected clock or default system time.
 *
 * @param {any} [clock]
 * @returns {string} ISO-8601 timestamp string
 */
function getClockNowIso(clock) {
  if (clock && typeof clock.iso === 'function') {
    return clock.iso();
  }
  if (clock && typeof clock.now === 'function') {
    const val = clock.now();
    if (val instanceof Date) return val.toISOString();
    if (typeof val === 'number') return new Date(val).toISOString();
    if (typeof val === 'string') return new Date(val).toISOString();
  }
  return new Date().toISOString();
}

/**
 * Retrieves the current timestamp in epoch milliseconds from an injected clock.
 *
 * @param {any} [clock]
 * @returns {number} Epoch milliseconds
 */
function getClockNowMs(clock) {
  if (clock && typeof clock.now === 'function') {
    const val = clock.now();
    if (val instanceof Date) return val.getTime();
    if (typeof val === 'number') return val;
    if (typeof val === 'string') return new Date(val).getTime();
  }
  return Date.now();
}

/**
 * Mints an identifier with the given prefix using injected ids generator or fallback.
 *
 * @param {string} prefix - Entity prefix (e.g. 'evt', 'msg')
 * @param {any} [ids] - Injected ids port
 * @returns {string} Formatted identifier
 */
function mintId(prefix, ids) {
  if (ids && typeof ids.mint === 'function') {
    return ids.mint(prefix);
  }
  if (ids && typeof ids.newId === 'function') {
    return ids.newId(prefix);
  }
  if (ids && typeof ids.generateId === 'function') {
    return ids.generateId(prefix);
  }
  return newId(prefix);
}

/**
 * Resolves an idempotency runner function across varying adapter shapes.
 *
 * @param {any} idempotency - Injected idempotency runner, store, or service
 * @param {any} clock - Injected clock
 * @param {any} repos - Injected repositories
 * @returns {(tenantId: string, key: string, fn: () => Promise<any>) => Promise<any>}
 */
function resolveIdempotencyRunner(idempotency, clock, repos) {
  if (typeof idempotency === 'function') {
    return (tenantId, key, fn) => idempotency(tenantId, key, fn);
  }
  if (idempotency && typeof idempotency.withIdempotency === 'function') {
    return (tenantId, key, fn) => idempotency.withIdempotency(tenantId, key, fn);
  }
  if (idempotency && typeof idempotency.run === 'function') {
    return (tenantId, key, fn) => idempotency.run(tenantId, key, fn);
  }
  if (idempotency && typeof idempotency.get === 'function') {
    return async (tenantId, key, fn) => {
      const existing = await idempotency.get(tenantId, key);
      if (existing) {
        if (existing.result !== undefined) return existing.result;
        return existing;
      }
      const res = await fn();
      if (typeof idempotency.put === 'function') {
        const nowMs = getClockNowMs(clock);
        await idempotency.put(tenantId, {
          key,
          status: 'DONE',
          result: res,
          expires_at: nowMs + 86400000,
          tenant_id: tenantId
        });
      } else if (typeof idempotency.set === 'function') {
        await idempotency.set(tenantId, key, res);
      }
      return res;
    };
  }
  if (repos && repos.idempotency_keys) {
    const service = createIdempotency({ repos, clock });
    return (tenantId, key, fn) => service.withIdempotency(tenantId, key, fn);
  }

  const inMemoryStore = new Map();
  return (tenantId, key, fn) => {
    const compositeKey = `${tenantId}:${key}`;
    if (inMemoryStore.has(compositeKey)) {
      return inMemoryStore.get(compositeKey);
    }
    // Store the in-flight promise synchronously (before awaiting fn) so that
    // concurrent callers racing on the same key join the same provider call
    // instead of each slipping through and double-dispatching to Twilio.
    const inFlight = (async () => fn())();
    inMemoryStore.set(compositeKey, inFlight);
    inFlight.catch(() => inMemoryStore.delete(compositeKey));
    return inFlight;
  };
}

/**
 * Factory for creating an outbound SMS sender.
 *
 * @param {object} options
 * @param {object} options.twilio - TwilioPort implementation with createMessage()
 * @param {object} options.consent - Consent service with state()
 * @param {object} [options.idempotency] - Idempotency service with withIdempotency()
 * @param {object} [options.events] - EventLog port with append()
 * @param {Array<Function>} [options.gates=[]] - Pluggable validation gates
 * @param {object} [options.clock] - Injected system/test clock
 * @param {object} [options.ids] - Injected ID generator
 * @param {object} [options.config] - Runtime configuration (e.g. publicBaseUrl)
 * @param {object} [options.repos] - Persistence repositories
 * @returns {{ send: Function, buildStatusCallbackUrl: Function }}
 */
function createSmsSender(options = {}) {
  const {
    twilio,
    consent,
    idempotency,
    events,
    gates = [],
    clock,
    ids,
    config,
    repos
  } = options;

  if (!twilio || typeof twilio.createMessage !== 'function') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'createSmsSender requires a twilio client implementing createMessage()'
    );
  }

  if (!consent || typeof consent.state !== 'function') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'createSmsSender requires a consent service implementing state()'
    );
  }

  const runWithIdempotency = resolveIdempotencyRunner(idempotency, clock, repos);
  const publicBaseUrl = config?.publicBaseUrl || options.publicBaseUrl || '';

  /**
   * Sends an outbound SMS with consent verification, gate checks, and idempotent provider dispatch.
   *
   * @param {string} tenantId - Tenant identifier
   * @param {object} params - Outbound SMS parameters
   * @param {string} [params.conversationId] - Associated conversation identifier
   * @param {string} [params.sessionId] - Associated channel session identifier
   * @param {string} params.to - Destination phone number
   * @param {string} params.from - Originating phone number
   * @param {string} [params.body] - Text message body
   * @param {string} [params.purpose='TRANSACTIONAL'] - Message purpose (TRANSACTIONAL | MARKETING)
   * @param {string|string[]} [params.mediaUrl] - Optional attachment media URL(s)
   * @param {string} params.idempotencyKey - Mandatory unique idempotency key
   * @param {string} [params.replyToEventId] - Causation inbound event ID (required for UNKNOWN consent)
   * @param {string|number|Date} [params.replyToEventTimestamp] - Timestamp of causation event
   * @param {string} [params.statusCallback] - Custom status callback URL override
   * @returns {Promise<object>} Outbound delivery receipt
   */
  async function send(tenantId, params = {}) {
    if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'tenantId must be a non-empty string'
      );
    }

    if (!params || typeof params !== 'object') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'params must be an object'
      );
    }

    const {
      to,
      from,
      body = '',
      purpose = 'TRANSACTIONAL',
      mediaUrl,
      idempotencyKey,
      replyToEventId,
      replyToEventTimestamp,
      conversationId,
      sessionId,
      statusCallback
    } = params;

    if (!to || typeof to !== 'string' || !to.trim()) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Destination "to" must be a non-empty string'
      );
    }

    if (!from || typeof from !== 'string' || !from.trim()) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Originating "from" must be a non-empty string'
      );
    }

    if (!idempotencyKey || typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'idempotencyKey must be a non-empty string'
      );
    }

    const normalizedPurpose = String(purpose).trim().toUpperCase();
    if (!PURPOSES.includes(normalizedPurpose)) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Invalid purpose: "${purpose}". Must be one of: ${PURPOSES.join(', ')}`
      );
    }

    const rawMedia = params.mediaUrl !== undefined
      ? params.mediaUrl
      : (params.mediaUrls !== undefined ? params.mediaUrls : params.media_url);
    const validatedMedia = validateMediaUrls(rawMedia);

    const hasMedia = validatedMedia.length > 0;
    const hasBody = typeof body === 'string' && body.trim().length > 0;

    if (!hasBody && !hasMedia) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Either message body or mediaUrl must be provided'
      );
    }

    const normalizedTo = normalizePhoneE164(to);
    const normalizedFrom = normalizePhoneE164(from);

    // =========================================================================
    // STEP 1: Consent Validation
    // =========================================================================
    const consentState = await consent.state(tenantId, normalizedTo, 'SMS', normalizedPurpose);

    // Rule: REVOKED is a hard stop for both TRANSACTIONAL and MARKETING,
    // even if a valid replyToEventId is present.
    if (consentState === 'REVOKED') {
      throw new OmniError(
        ERROR_CODES.CONSENT_REQUIRED,
        `CONSENT_REQUIRED: Recipient ${normalizedTo} has revoked consent for ${normalizedPurpose} SMS`
      );
    }

    // Rule: UNKNOWN is permitted ONLY for TRANSACTIONAL replies to an inbound within 24h.
    if (consentState !== 'GRANTED') {
      if (normalizedPurpose !== 'TRANSACTIONAL') {
        throw new OmniError(
          ERROR_CODES.CONSENT_REQUIRED,
          `CONSENT_REQUIRED: Recipient ${normalizedTo} requires granted consent for ${normalizedPurpose} SMS`
        );
      }

      if (!replyToEventId || typeof replyToEventId !== 'string' || !replyToEventId.trim()) {
        throw new OmniError(
          ERROR_CODES.CONSENT_REQUIRED,
          `CONSENT_REQUIRED: Unknown consent state requires valid replyToEventId for TRANSACTIONAL reply`
        );
      }

      if (replyToEventTimestamp) {
        const replyMs = new Date(replyToEventTimestamp).getTime();
        const nowMs = getClockNowMs(clock);
        if (Number.isFinite(replyMs) && (nowMs - replyMs > INBOUND_REPLY_WINDOW_MS)) {
          throw new OmniError(
            ERROR_CODES.CONSENT_REQUIRED,
            `CONSENT_REQUIRED: Inbound reply window expired (exceeds 24 hours)`
          );
        }
      }
    }

    // =========================================================================
    // STEP 2: Pluggable Gates Evaluation
    // =========================================================================
    if (Array.isArray(gates) && gates.length > 0) {
      for (const gate of gates) {
        if (typeof gate === 'function') {
          const outcome = await gate(tenantId, params);
          if (outcome === 'DENY') {
            throw new OmniError(
              ERROR_CODES.PERMISSION_DENIED,
              'Outbound gate denied send'
            );
          }
          if (outcome === 'DEFER') {
            throw new OmniError(
              'DEFERRED',
              'Outbound gate deferred send'
            );
          }
          if (outcome && typeof outcome === 'object') {
            const decision = outcome.status || outcome.decision;
            if (decision === 'DENY') {
              throw new OmniError(
                outcome.code || ERROR_CODES.PERMISSION_DENIED,
                outcome.reason || 'Outbound gate denied send',
                outcome.details || {}
              );
            }
            if (decision === 'DEFER') {
              throw new OmniError(
                outcome.code || 'DEFERRED',
                outcome.reason || 'Outbound gate deferred send',
                outcome.details || {}
              );
            }
          }
        }
      }
    }

    // =========================================================================
    // STEP 3: Idempotent Twilio Dispatch & Event Recording
    // =========================================================================
    return await dispatchToProvider(tenantId, {
      ...params,
      to: normalizedTo,
      from: normalizedFrom,
      body: hasBody ? body : '',
      mediaUrl: validatedMedia
    });
  }

  /**
   * Internal executor for dispatching an SMS to Twilio with idempotency and event recording.
   *
   * @param {string} tenantId
   * @param {object} params
   * @returns {Promise<object>} Delivery receipt
   */
  async function dispatchToProvider(tenantId, params) {
    const {
      to,
      from,
      body = '',
      mediaUrl,
      idempotencyKey,
      replyToEventId,
      conversationId,
      sessionId,
      statusCallback,
      evidenceRefs
    } = params;

    return await runWithIdempotency(tenantId, idempotencyKey, async () => {
      const messageArgs = {
        to,
        from
      };

      if (body && typeof body === 'string' && body.trim()) {
        messageArgs.body = body;
      }

      if (Array.isArray(mediaUrl) && mediaUrl.length > 0) {
        messageArgs.mediaUrl = mediaUrl;
      }

      const callback = statusCallback || buildStatusCallbackUrl(publicBaseUrl, tenantId);
      if (callback) {
        messageArgs.statusCallback = callback;
      }

      const providerResult = await twilio.createMessage(messageArgs);
      const providerMessageRef = providerResult.sid || providerResult.MessageSid;

      const messageId = mintId('msg', ids);
      const eventId = mintId('evt', ids);
      const nowIso = getClockNowIso(clock);

      const effectiveConversationId = conversationId && typeof conversationId === 'string' && conversationId.trim()
        ? conversationId.trim()
        : `cnv_${idempotencyKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

      const sentEvent = {
        event_id: eventId,
        schema_version: 1,
        tenant_id: tenantId,
        conversation_id: effectiveConversationId,
        session_id: sessionId || null,
        channel_session_id: sessionId || null,
        channel: 'SMS',
        type: 'message.sent',
        occurred_at: nowIso,
        recorded_at: nowIso,
        correlation_id: replyToEventId || eventId,
        causation_id: replyToEventId || null,
        idempotency_key: `sms:sent:${idempotencyKey}`,
        provider_message_ref: providerMessageRef,
        actor: {
          kind: 'SYSTEM',
          id: from
        },
        payload: {
          message_id: messageId,
          body: body || '',
          evidence_refs: Array.isArray(evidenceRefs) ? evidenceRefs : []
        }
      };

      if (events && typeof events.append === 'function') {
        await events.append(tenantId, sentEvent);
      }

      return {
        message_id: messageId,
        event_id: eventId,
        provider_message_ref: providerMessageRef,
        sid: providerMessageRef,
        status: providerResult.status || 'queued',
        event: sentEvent
      };
    });
  }

  /**
   * Dedicated post-revocation bypass for sending exactly one opt-out confirmation.
   * This is the ONLY permitted outbound send after consent has been revoked.
   *
   * @param {string} tenantId - Tenant identifier
   * @param {object} params - Outbound confirmation parameters
   * @returns {Promise<object>} Delivery receipt
   */
  async function sendOptOutConfirmation(tenantId, params = {}) {
    if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'tenantId must be a non-empty string'
      );
    }

    if (!params || typeof params !== 'object') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'params must be an object'
      );
    }

    const {
      to,
      from,
      body,
      idempotencyKey,
      conversationId,
      sessionId,
      statusCallback
    } = params;

    if (!to || typeof to !== 'string' || !to.trim()) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Destination "to" must be a non-empty string'
      );
    }

    const normalizedTo = normalizePhoneE164(to);
    const normalizedFrom = from ? normalizePhoneE164(from) : '';
    const confirmationBody = body || 'You have been unsubscribed and will receive no further messages. Reply START to resubscribe.';
    const effectiveIdempKey = idempotencyKey || `optout_${normalizedTo}_${Date.now()}`;

    return await dispatchToProvider(tenantId, {
      to: normalizedTo,
      from: normalizedFrom,
      body: confirmationBody,
      idempotencyKey: effectiveIdempKey,
      conversationId,
      sessionId,
      statusCallback
    });
  }

  return {
    send,
    sendOptOutConfirmation,
    buildStatusCallbackUrl
  };
}

module.exports = {
  createSmsSender,
  buildStatusCallbackUrl,
  validateMediaUrls,
  MAX_MEDIA,
  PURPOSES,
  INBOUND_REPLY_WINDOW_MS
};
