'use strict';

/**
 * SMS Delivery Status Callback Route (OMNI-SMS-009)
 *
 * Implements Twilio delivery status callback webhook processing:
 * - POST /twilio/sms/status with fail-closed Twilio signature verification
 * - Maps MessageStatus: 'queued' | 'sent' | 'delivered' | 'undelivered' | 'failed'
 *   into canonical 'message.delivery_updated' events
 * - Strict idempotency: same MessageSid + status posted twice appends exactly ONE event
 * - Non-regressing state: if already 'delivered', a late-arriving 'sent' callback
 *   is ignored (never regresses DELIVERED to SENT)
 * - On 'undelivered' or 'failed', stores ErrorCode (e.g. ErrorCode 30003 ->
 *   delivery_state: 'FAILED', provider_error_code: '30003')
 * - Architectural invariants: clean-room environment, no ambient process or terminal logging
 */

const express = require('express');
const { requireTwilioSignature } = require('../../security/twilio_signature');
const { newId } = require('../../contracts/ids');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Priority rank of delivery states for non-regression protection.
 * Terminal states (delivered, undelivered, failed) cannot regress to earlier states.
 */
const STATUS_RANK = Object.freeze({
  queued: 10,
  sent: 20,
  delivered: 30,
  undelivered: 30,
  failed: 30
});

/**
 * Resolves delivery state string from Twilio MessageStatus and optional error code.
 *
 * @param {string} status - Raw Twilio MessageStatus
 * @param {string|number} [errorCode] - Twilio ErrorCode
 * @returns {string|null} Canonical delivery state
 */
function resolveDeliveryState(status, errorCode) {
  const norm = String(status || '').toLowerCase().trim();
  if (norm === 'failed' || norm === 'undelivered') {
    return 'FAILED';
  }
  if (norm === 'delivered') {
    return 'DELIVERED';
  }
  if (norm === 'sent') {
    return 'SENT';
  }
  if (norm === 'queued') {
    return 'QUEUED';
  }
  return null;
}

/**
 * Static empty TwiML response.
 */
const EMPTY_TWIML_RESPONSE = '<Response/>';

function sendEmptyTwiml(res) {
  if (typeof res.setHeader === 'function') {
    res.setHeader('Content-Type', 'text/xml');
  }
  if (typeof res.status === 'function') {
    res.status(200);
  } else {
    res.statusCode = 200;
  }
  if (typeof res.send === 'function') {
    return res.send(EMPTY_TWIML_RESPONSE);
  }
  return res.end(EMPTY_TWIML_RESPONSE);
}

function getNowIso(clock) {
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

/** Global fallback store for process-level status tracking */
const globalMessageStates = new Map();

/**
 * Handles incoming Twilio SMS status callback.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {Object} options
 * @param {Map<string, Object>} [stateStore]
 * @returns {Promise<any>}
 */
async function handleSmsStatus(req, res, options = {}, stateStore) {
  const body = req.body || {};
  const messageSid = body.MessageSid || body.SmsSid || body.message_id || '';
  const rawStatus = body.MessageStatus || body.SmsStatus || body.status || '';
  const rawErrorCode = body.ErrorCode || body.error_code || null;
  const from = body.From || null;

  if (!messageSid || !rawStatus) {
    return sendEmptyTwiml(res);
  }

  const normStatus = String(rawStatus).toLowerCase().trim();
  const incomingRank = STATUS_RANK[normStatus] || 0;
  if (incomingRank === 0) {
    return sendEmptyTwiml(res);
  }

  const tenantId = req.query?.t ||
                   req.query?.tenant_id ||
                   body.tenant_id ||
                   options.tenantId ||
                   'default';

  const messageKey = `${tenantId}:${messageSid}`;
  const store = stateStore || options.stateStore || globalMessageStates;

  let stateEntry = store.get(messageKey);

  // 1. Strict idempotency: same MessageSid + status posted twice appends exactly ONE event
  if (stateEntry && stateEntry.processedStatuses.has(normStatus)) {
    return sendEmptyTwiml(res);
  }

  // 2. Non-regressing state: if already 'delivered' (or terminal), late-arriving 'sent'/'queued' is ignored
  if (stateEntry && stateEntry.rank >= 30 && incomingRank < 30) {
    return sendEmptyTwiml(res);
  }

  // 3. Resolve canonical delivery state and error code
  const deliveryState = resolveDeliveryState(normStatus, rawErrorCode);
  if (!deliveryState) {
    return sendEmptyTwiml(res);
  }

  const providerErrorCode = (rawErrorCode !== undefined && rawErrorCode !== null && String(rawErrorCode).trim() !== '')
    ? String(rawErrorCode).trim()
    : null;

  // 4. Resolve conversation ID and session ID if stored or provided
  let conversationId = req.body.conversation_id || req.query?.c || req.query?.conversation_id || null;
  let sessionId = req.body.session_id || req.query?.s || req.query?.session_id || null;

  // Cache the repo lookup so step 8 (repo update) reads the same snapshot that
  // seeded conversation/session linkage here, instead of re-fetching and risking
  // a different doc if the backing store mutates between the two awaits.
  let cachedMsgDoc = null;
  if ((!conversationId || !sessionId) && options.repos?.messages && typeof options.repos.messages.get === 'function') {
    try {
      cachedMsgDoc = await options.repos.messages.get(tenantId, messageSid);
      if (cachedMsgDoc) {
        if (!conversationId) conversationId = cachedMsgDoc.conversation_id || null;
        if (!sessionId) sessionId = cachedMsgDoc.session_id || null;
      }
    } catch (_) {}
  }

  if (!conversationId) {
    conversationId = `cnv_${messageSid}`;
  }

  // 5. Construct canonical message.delivery_updated event
  const nowIso = getNowIso(options.clock);
  const eventId = newId('evt');
  const idempotencyKey = `sms:delivery:${messageSid}:${normStatus}`;

  const deliveryEvent = {
    event_id: eventId,
    schema_version: 1,
    tenant_id: tenantId,
    conversation_id: conversationId,
    session_id: sessionId,
    channel: 'SMS',
    type: 'message.delivery_updated',
    occurred_at: nowIso,
    recorded_at: nowIso,
    idempotency_key: idempotencyKey,
    actor: {
      kind: 'SYSTEM',
      id: from || null
    },
    payload: {
      message_id: messageSid,
      delivery_state: deliveryState,
      provider_error_code: providerErrorCode
    }
  };

  // 6. Record event
  const eventLog = options.events || options.repos?.events;
  if (eventLog && typeof eventLog.append === 'function') {
    await eventLog.append(tenantId, deliveryEvent);
  }

  // 7. Update state store
  if (!stateEntry) {
    stateEntry = {
      rank: incomingRank,
      state: deliveryState,
      processedStatuses: new Set()
    };
    store.set(messageKey, stateEntry);
  }
  stateEntry.rank = Math.max(stateEntry.rank, incomingRank);
  stateEntry.state = deliveryState;
  stateEntry.processedStatuses.add(normStatus);

  // 8. Update repos.messages if repository exists, so downstream dispatch-ticket /
  // ACORD / fulfillment consumers reading the message record observe the latest
  // delivery outcome of the SMS link handoff.
  if (options.repos?.messages && typeof options.repos.messages.get === 'function') {
    try {
      const msgDoc = cachedMsgDoc || await options.repos.messages.get(tenantId, messageSid);
      if (msgDoc) {
        msgDoc.delivery_state = deliveryState;
        if (providerErrorCode) {
          msgDoc.provider_error_code = providerErrorCode;
        }
        await options.repos.messages.put(tenantId, msgDoc);
      }
    } catch (_) {}
  }

  return sendEmptyTwiml(res);
}

/**
 * Creates an Express router configured for SMS delivery status callbacks.
 *
 * @param {Object} [options={}] - Route configuration options
 * @returns {express.Router}
 */
function createSmsStatusRoute(options = {}) {
  const router = express.Router();
  const routeStore = options.stateStore || new Map();

  router.use(express.urlencoded({ extended: false }));
  router.use(express.json());

  let sigMiddleware = options.signatureMiddleware;
  if (!sigMiddleware) {
    if (options.requireSignature === false) {
      sigMiddleware = (_req, _res, next) => next();
    } else {
      const cfg = options.config || {};
      sigMiddleware = requireTwilioSignature({
        profile: cfg.profile || options.profile || 'test',
        twilioAuthToken: cfg.twilioAuthToken || options.twilioAuthToken || options.authToken || options.twilio?.authToken,
        publicBaseUrl: cfg.publicBaseUrl || options.publicBaseUrl || options.publicUrl,
        allowUnsigned: cfg.allowUnsigned === true || options.allowUnsigned === true
      });
    }
  }

  const handler = async (req, res) => {
    try {
      await handleSmsStatus(req, res, options, routeStore);
    } catch (_) {
      return sendEmptyTwiml(res);
    }
  };

  router.post('/twilio/sms/status', sigMiddleware, handler);
  router.post('/status', sigMiddleware, handler);
  router.post('/', sigMiddleware, handler);

  return router;
}

/**
 * Attaches the SMS status callback route to an Express app or router.
 *
 * @param {import('express').Express|import('express').Router} app - Express app or router
 * @param {Object} options - Configuration and dependency injection
 * @param {Object} [options.events] - EventLog port
 * @param {Object} [options.repos] - Repositories map
 * @param {Object} [options.config] - Config object with publicBaseUrl, twilioAuthToken, etc.
 * @param {Object} [options.twilio] - Twilio client or configuration
 * @returns {express.Router}
 */
function attachSmsStatusRoute(app, options = {}) {
  const router = createSmsStatusRoute(options);
  if (typeof app.use === 'function') {
    app.use(router);
  }
  if (typeof app.post === 'function') {
    app.post('/twilio/sms/status', (req, res, next) => router(req, res, next));
  }
  return router;
}

module.exports = {
  attachSmsStatusRoute,
  createSmsStatusRoute,
  handleSmsStatus,
  resolveDeliveryState,
  STATUS_RANK,
  sendEmptyTwiml,
  EMPTY_TWIML_RESPONSE
};
