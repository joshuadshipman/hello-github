'use strict';

/**
 * Call Status Callback Route (OMNI-VOX-007)
 *
 * Implements Twilio voice call status webhook processing:
 * - Mounts POST /twilio/voice/status (signature-validated first)
 * - Maps terminal CallStatus completed|busy|no-answer|failed|canceled to conversations.endSession(reason) once
 * - Idempotent on CallSid + CallStatus
 * - Records AnsweredBy when present (e.g. machine_start leaves metadata.answered_by === 'machine_start' on session)
 * - Zero ambient environment access, zero logging calls
 */

const express = require('express');
const { requireTwilioSignature } = require('../../security/twilio_signature');

/**
 * Maps Twilio CallStatus values to domain session end reasons.
 */
const STATUS_TO_REASON = Object.freeze({
  completed: 'CALL_COMPLETED',
  busy: 'CALL_BUSY',
  'no-answer': 'CALL_NO_ANSWER',
  failed: 'CALL_FAILED',
  canceled: 'CALL_CANCELED',
});

/**
 * Sends a static byte-identical empty TwiML response with HTTP 200.
 *
 * @param {object} res - Express or HTTP response
 * @returns {any}
 */
function sendOk(res) {
  if (typeof res.setHeader === 'function') {
    res.setHeader('Content-Type', 'text/xml');
  }
  if (typeof res.status === 'function') {
    res.status(200);
  } else {
    res.statusCode = 200;
  }
  if (typeof res.send === 'function') {
    return res.send('<Response/>');
  }
  return res.end('<Response/>');
}

/**
 * Finds a stored session from options, repos, or memory stores matching callSid.
 *
 * @param {string} callSid
 * @param {string} tenantId
 * @param {object} options
 * @returns {Promise<object|null>}
 */
async function findStoredSession(callSid, tenantId, options = {}) {
  // 1. Direct session option
  if (options.session) {
    if (
      !callSid ||
      options.session.provider_session_ref === callSid ||
      options.session.callSid === callSid ||
      options.session.session_id === callSid
    ) {
      return options.session;
    }
  }

  // 2. Direct sessions list
  if (Array.isArray(options.sessions)) {
    const found = options.sessions.find(
      (s) =>
        s.provider_session_ref === callSid ||
        s.callSid === callSid ||
        s.session_id === callSid
    );
    if (found) return found;
  }

  // 3. Conversations-attached session or sessions
  if (options.conversations) {
    if (
      options.conversations.session &&
      (!callSid || options.conversations.session.provider_session_ref === callSid)
    ) {
      return options.conversations.session;
    }
    if (Array.isArray(options.conversations.sessions)) {
      const found = options.conversations.sessions.find(
        (s) => s.provider_session_ref === callSid || s.callSid === callSid
      );
      if (found) return found;
    }
  }

  // 4. Session repository
  const repo =
    options.sessionRepo ||
    options.repos?.channel_sessions ||
    options.repos?.sessions ||
    options.conversations?.sessionRepo ||
    options.conversations?.repos?.channel_sessions;

  if (repo) {
    if (typeof repo.findByProviderSessionRef === 'function') {
      const found = await repo.findByProviderSessionRef(callSid);
      if (found) return found;
    }
    if (typeof repo.getBySessionRef === 'function') {
      const found = await repo.getBySessionRef(tenantId || 'default', callSid);
      if (found) return found;
    }

    if (typeof repo.query === 'function') {
      const candidateTenants = [
        tenantId,
        options.tenantId,
        'default',
        'ten_default',
      ].filter(Boolean);

      for (const t of candidateTenants) {
        try {
          const list = await repo.query(t);
          if (Array.isArray(list)) {
            const found = list.find(
              (s) =>
                s.provider_session_ref === callSid ||
                s.callSid === callSid ||
                s.session_id === callSid
            );
            if (found) return found;
          }
        } catch (_) {}
      }
    }
  }

  return null;
}

/**
 * Handles incoming Twilio voice status callback requests.
 *
 * @param {object} req
 * @param {object} res
 * @param {object} options
 * @param {Set<string>} processedSet
 * @returns {Promise<any>}
 */
async function handleVoiceStatus(req, res, options = {}, processedSet = new Set()) {
  const body = req.body || {};
  const callSid = body.CallSid || '';
  const rawStatus = body.CallStatus || '';
  const callStatus = String(rawStatus).trim().toLowerCase();
  const answeredBy = body.AnsweredBy || body.answered_by || null;
  const tenantId =
    req.query?.tenant_id ||
    req.body?.tenant_id ||
    options.tenantId ||
    'default';

  // Invariant idempotency key on CallSid + CallStatus
  const idempotencyKey = `${callSid}:${callStatus}`;

  if (processedSet.has(idempotencyKey)) {
    return sendOk(res);
  }

  // Find and update matching session
  const targetSession = await findStoredSession(callSid, tenantId, options);

  // Record AnsweredBy when present
  if (answeredBy) {
    if (targetSession) {
      targetSession.metadata = targetSession.metadata || {};
      targetSession.metadata.answered_by = answeredBy;

      const repo =
        options.sessionRepo ||
        options.repos?.channel_sessions ||
        options.repos?.sessions ||
        options.conversations?.sessionRepo ||
        options.conversations?.repos?.channel_sessions;

      if (repo && typeof repo.put === 'function' && targetSession.tenant_id) {
        await repo.put(targetSession.tenant_id, targetSession);
      }
    }

    if (
      options.conversations &&
      typeof options.conversations.recordAnsweredBy === 'function'
    ) {
      await options.conversations.recordAnsweredBy(callSid, answeredBy);
    }
  }

  // Map terminal CallStatus to reason
  const reason = STATUS_TO_REASON[callStatus];

  if (reason) {
    // Mark as processed before calling endSession to guarantee idempotency
    processedSet.add(idempotencyKey);

    if (
      options.conversations &&
      typeof options.conversations.endSession === 'function'
    ) {
      await options.conversations.endSession(reason, targetSession);
    }
  }

  return sendOk(res);
}

/**
 * Creates an Express router configured for Twilio voice status callback webhooks.
 *
 * @param {object} [options={}] - Route configuration options
 * @returns {express.Router}
 */
function createVoiceStatusRoute(options = {}) {
  const router = express.Router();
  const processedSet = new Set();

  router.use(express.urlencoded({ extended: false }));
  router.use(express.json());

  // Signature middleware first
  let sigMiddleware = options.signatureMiddleware;
  if (!sigMiddleware) {
    if (options.requireSignature === false) {
      sigMiddleware = (_req, _res, next) => next();
    } else {
      sigMiddleware = requireTwilioSignature({
        profile: options.profile || 'test',
        twilioAuthToken: options.twilioAuthToken || options.authToken,
        publicBaseUrl: options.publicBaseUrl || options.publicUrl,
        allowUnsigned: options.allowUnsigned === true,
      });
    }
  }

  async function routeHandler(req, res) {
    try {
      await handleVoiceStatus(req, res, options, processedSet);
    } catch (_) {
      return sendOk(res);
    }
  }

  router.post('/twilio/voice/status', sigMiddleware, routeHandler);
  router.post('/status', sigMiddleware, routeHandler);
  router.post('/', sigMiddleware, routeHandler);

  return router;
}

module.exports = {
  createVoiceStatusRoute,
  createStatusRoute: createVoiceStatusRoute,
  handleVoiceStatus,
  handleStatus: handleVoiceStatus,
  STATUS_TO_REASON,
  sendOk,
};
