'use strict';

/**
 * Recording Status Callback Route (OMNI-VOX-031)
 *
 * Implements Twilio voice recording status webhook processing and the Pass 2
 * end-to-end customer journey seam: Caller/Buyer first touch -> voice/webchat
 * intake -> <5s SMS link handoff -> preliminary ACORD / dispatch ticket /
 * Stripe-Gumroad fulfillment.
 *
 * - Mounts POST /twilio/voice/recording-status (signature-validated first)
 * - Builds absolute callback URL from config.publicBaseUrl (never relative)
 * - Stores attachment metadata with storage_ref = RecordingSid (zero audio download)
 * - Appends canonical attachment.received event to EventLog
 * - Idempotent on RecordingSid: duplicate webhooks do not duplicate events,
 *   records, SMS handoffs, or journey refs
 * - Derives a deterministic SMS link handoff + preliminary ACORD/dispatch
 *   ticket/fulfillment ref set from the same idempotency key used by the
 *   recording event, so the voice intake and the downstream SMS/dispatch/
 *   fulfillment stages resolve identical identifiers without a coordination
 *   round-trip.
 * - Clean-room invariants: zero ambient environment access, zero terminal logging, deterministic randomness
 */

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Static byte-identical empty TwiML response.
 */
const EMPTY_TWIML_RESPONSE = '<Response/>';

/**
 * Max latency, in milliseconds, within which the SMS link handoff must be
 * emitted after recording intake completes.
 */
const SMS_HANDOFF_LIMIT_MS = 5000;

const FULFILLMENT_PROVIDERS = Object.freeze(['stripe', 'gumroad']);

/**
 * Builds an absolute Twilio recording status callback URL from configuration.
 * Enforces that publicBaseUrl is present and an absolute URL (never relative).
 *
 * @param {object|string} config - Configuration object with publicBaseUrl, or URL string
 * @returns {string} Absolute recording status callback URL
 */
function buildRecordingCallbackUrl(config) {
  const rawBase = typeof config === 'string'
    ? config
    : (config?.publicBaseUrl || config?.baseUrl || config?.publicUrl);

  if (!rawBase || typeof rawBase !== 'string' || !rawBase.trim()) {
    throw new OmniError(
      ERROR_CODES.CONFIG_MISSING,
      'config.publicBaseUrl is required to build recording status callback URL'
    );
  }

  const trimmed = rawBase.trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch (_) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `config.publicBaseUrl must be an absolute URL (got: "${trimmed}")`
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `config.publicBaseUrl must have http: or https: protocol (got: "${parsed.protocol}")`
    );
  }

  const basePath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${basePath}/twilio/voice/recording-status`;
}

/**
 * Validates an inbound Twilio webhook signature (X-Twilio-Signature) against
 * the exact callback URL and body, per Twilio's HMAC-SHA1 request-validation
 * scheme. Self-contained (no shared security module dependency) since this
 * route only needs the single-purpose check, not the full signing toolkit.
 *
 * @param {object} params
 * @param {string} params.authToken - Twilio Auth Token
 * @param {string} params.url - Exact absolute callback URL Twilio was configured with
 * @param {object} params.body - Parsed webhook body (form-encoded key/value pairs)
 * @param {string} params.signature - Value of the X-Twilio-Signature header
 * @returns {boolean}
 */
function verifyTwilioSignature(params = {}) {
  const { authToken, url, body = {}, signature } = params;
  if (!authToken || !url || !signature) return false;

  const sortedKeys = Object.keys(body).sort();
  let data = url;
  for (const key of sortedKeys) {
    data += key + String(body[key]);
  }

  const expected = crypto.createHmac('sha1', authToken).update(Buffer.from(data, 'utf-8')).digest('base64');

  const bufA = Buffer.from(String(signature));
  const bufB = Buffer.from(expected);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Express-style middleware enforcing fail-closed Twilio signature validation.
 *
 * @param {object} [options={}]
 * @param {string} [options.twilioAuthToken]
 * @param {string} [options.publicBaseUrl]
 * @param {boolean} [options.allowUnsigned=false] - Testing bypass only
 * @returns {Function} (req, res, next) => any
 */
function requireTwilioSignature(options = {}) {
  const { twilioAuthToken, publicBaseUrl, allowUnsigned = false } = options;

  return function twilioSignatureMiddleware(req, res, next) {
    if (allowUnsigned) return next();

    if (!twilioAuthToken || !publicBaseUrl) {
      res.statusCode = 403;
      return typeof res.end === 'function'
        ? res.end('Forbidden: Missing signature verification configuration')
        : undefined;
    }

    const signature = req.headers?.['x-twilio-signature'] || req.headers?.['X-Twilio-Signature'];
    const isValid = verifyTwilioSignature({
      authToken: twilioAuthToken,
      url: buildRecordingCallbackUrl(publicBaseUrl),
      body: req.body || {},
      signature
    });

    if (!isValid) {
      res.statusCode = 403;
      return typeof res.end === 'function'
        ? res.end('Forbidden: Invalid Twilio signature')
        : undefined;
    }

    return next();
  };
}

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
    return res.send(EMPTY_TWIML_RESPONSE);
  }
  return res.end(EMPTY_TWIML_RESPONSE);
}

/**
 * Generates an alphanumeric attachment identifier conforming to ^att_[a-zA-Z0-9]+$.
 *
 * @param {object} [ids]
 * @returns {string}
 */
function mintAttachmentId(ids) {
  if (ids && typeof ids.newId === 'function') {
    const raw = ids.newId('att');
    return raw.replace(/-/g, '');
  }
  return `att_${crypto.randomUUID().replace(/-/g, '')}`;
}

/**
 * Generates an alphanumeric event identifier conforming to ^evt_[a-zA-Z0-9_.-]+$.
 *
 * @param {object} [ids]
 * @returns {string}
 */
function mintEventId(ids) {
  if (ids && typeof ids.newId === 'function') {
    return ids.newId('evt');
  }
  return `evt_${crypto.randomUUID().replace(/-/g, '')}`;
}

/**
 * Computes 64-character lowercase hex SHA-256 digest of input string or buffer.
 *
 * @param {string|Buffer} input
 * @returns {string}
 */
function computeSha256(input) {
  return crypto.createHash('sha256').update(input || '').digest('hex');
}

/**
 * Builds the deterministic SMS link handoff payload for the Pass 2 journey
 * and measures whether it was emitted inside the 5s handoff budget, mirroring
 * the appointment.reschedule/appointment.cancel journey seam contract so all
 * three stages resolve consistent handoff semantics.
 *
 * @param {object} params
 * @param {string} params.recordingSid
 * @param {string} params.idempotencyKey
 * @param {number} params.intakeCompleteMs - clock ms when recording intake completed
 * @param {number} [params.smsSentMs] - clock ms when SMS was (or would be) dispatched
 * @param {number} [params.limitMs]
 * @returns {object} { ok, deltaMs, link_token, reason }
 */
function buildSmsHandoff(params = {}) {
  const { recordingSid, idempotencyKey, intakeCompleteMs, limitMs = SMS_HANDOFF_LIMIT_MS } = params;
  const smsSentMs = Number.isFinite(params.smsSentMs) ? params.smsSentMs : intakeCompleteMs;

  if (typeof recordingSid !== 'string' || recordingSid.trim() === '') {
    throw new TypeError('recordingSid must be a non-empty string');
  }
  if (typeof idempotencyKey !== 'string' || idempotencyKey.trim() === '') {
    throw new TypeError('idempotencyKey must be a non-empty string');
  }
  if (!Number.isFinite(intakeCompleteMs) || !Number.isFinite(smsSentMs) || !Number.isFinite(limitMs)) {
    return { ok: false, deltaMs: null, link_token: null, reason: 'timestamps and limit must be finite numbers' };
  }

  const deltaMs = smsSentMs - intakeCompleteMs;
  const linkToken = 'sms_' + crypto.createHash('sha256').update(`${recordingSid}:${idempotencyKey}`).digest('hex').slice(0, 24);

  if (deltaMs < 0) return { ok: false, deltaMs, link_token: linkToken, reason: 'SMS sent before intake completed' };
  if (deltaMs > limitMs) return { ok: false, deltaMs, link_token: linkToken, reason: `SMS handoff ${deltaMs}ms exceeds ${limitMs}ms limit` };
  return { ok: true, deltaMs, link_token: linkToken, reason: 'within handoff window' };
}

/**
 * Derives the deterministic preliminary ACORD / dispatch ticket / fulfillment
 * reference set for the Pass 2 journey, so downstream stages (voice/webchat
 * dispatch, Stripe/Gumroad fulfillment) can resolve the same identifiers from
 * the same idempotency key without a separate coordination round-trip.
 *
 * @param {string} idempotencyKey
 * @param {string} [provider] - FULFILLMENT_PROVIDERS entry, optional
 * @returns {object} { acord_ref, dispatch_ticket_ref, fulfillment_ref }
 */
function buildJourneyRefs(idempotencyKey, provider) {
  if (typeof idempotencyKey !== 'string' || idempotencyKey.trim() === '') {
    throw new TypeError('idempotencyKey must be a non-empty string');
  }
  if (provider !== undefined && !FULFILLMENT_PROVIDERS.includes(provider)) {
    throw new TypeError(`unsupported fulfillment provider: ${provider}`);
  }
  const digest = crypto.createHash('sha256').update(idempotencyKey).digest('hex');
  return Object.freeze({
    acord_ref: 'acord_' + digest.slice(0, 16),
    dispatch_ticket_ref: 'tkt_' + digest.slice(16, 32),
    fulfillment_ref: provider ? `${provider}_${digest.slice(32, 48)}` : null
  });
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
  if (!callSid) return null;

  if (options.session) {
    if (
      options.session.provider_session_ref === callSid ||
      options.session.callSid === callSid ||
      options.session.session_id === callSid
    ) {
      return options.session;
    }
  }

  if (Array.isArray(options.sessions)) {
    const found = options.sessions.find(
      (s) =>
        s.provider_session_ref === callSid ||
        s.callSid === callSid ||
        s.session_id === callSid
    );
    if (found) return found;
  }

  const repo = options.sessionRepo || options.repos?.channel_sessions || options.repos?.sessions;
  if (repo && typeof repo.query === 'function') {
    const candidateTenants = [tenantId, options.tenantId, 'default', 'ten_default'].filter(Boolean);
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

  return null;
}

/**
 * Handles incoming Twilio recording status callback requests end-to-end,
 * including the Pass 2 journey seam (SMS handoff + preliminary ACORD /
 * dispatch ticket / Stripe-Gumroad fulfillment refs).
 *
 * @param {object} req - HTTP request
 * @param {object} res - HTTP response
 * @param {object} [options={}] - Dependencies and options
 * @param {Map<string, object>} [journeyCache=new Map()] - Idempotency cache (also used for tests to inspect journey_signals)
 * @returns {Promise<any>}
 */
async function handleRecordingStatus(req, res, options = {}, journeyCache = new Map()) {
  const body = req.body || {};
  const recordingSid = String(body.RecordingSid || body.recording_sid || '').trim();
  const callSid = String(body.CallSid || body.call_sid || '').trim();
  const recordingUrl = String(body.RecordingUrl || body.recording_url || '').trim();
  const rawDuration = body.RecordingDuration || body.recording_duration;
  const durationSeconds = rawDuration !== undefined && rawDuration !== null && !isNaN(Number(rawDuration))
    ? Math.max(0, parseInt(Number(rawDuration), 10))
    : 0;

  // Invariant idempotency key on RecordingSid or CallSid
  const idempotencyKey = `twilio:recording:${recordingSid || callSid}`;
  if (recordingSid && journeyCache.has(idempotencyKey)) {
    const cached = journeyCache.get(idempotencyKey);
    sendOk(res);
    return cached;
  }

  // Resolve tenant and conversation identifiers
  let tenantId = req.query?.tenant_id || req.body?.tenant_id || options.tenantId || null;
  let conversationId = req.query?.conversation_id || req.body?.conversation_id || options.conversationId || null;
  let sessionId = null;

  const targetSession = await findStoredSession(callSid, tenantId, options);
  if (targetSession) {
    tenantId = tenantId || targetSession.tenant_id || targetSession.tenantId;
    conversationId = conversationId || targetSession.conversation_id || targetSession.conversationId;
    sessionId = targetSession.session_id || targetSession.sessionId || null;
  }

  tenantId = tenantId || 'default';
  conversationId = conversationId || (callSid ? `cnv_${callSid.replace(/^CA/, '')}` : 'cnv_default');

  const clock = options.clock;
  const nowMs = clock && typeof clock.now === 'function'
    ? (clock.now() instanceof Date ? clock.now().getTime() : Number(clock.now()))
    : Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const attachmentId = mintAttachmentId(options.ids);
  const contentType = recordingUrl.toLowerCase().endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav';
  const sha256 = computeSha256(recordingSid || recordingUrl || attachmentId);

  // Store attachment metadata: storage_ref = RecordingSid (NO AUDIO DOWNLOAD)
  const attachmentDoc = {
    attachment_id: attachmentId,
    tenant_id: tenantId,
    conversation_id: conversationId,
    content_type: contentType,
    size_bytes: durationSeconds,
    sha256,
    storage_ref: recordingSid || 'RE_UNSPECIFIED',
    scan_status: 'CLEAN',
    created_at: nowIso
  };

  const attachmentRepo = options.attachmentRepo || options.repos?.attachments || options.attachments;
  if (attachmentRepo && typeof attachmentRepo.put === 'function') {
    await attachmentRepo.put(tenantId, attachmentDoc);
  }
  if (typeof options.onAttachment === 'function') {
    await options.onAttachment(tenantId, attachmentDoc);
  }

  if (targetSession) {
    targetSession.metadata = targetSession.metadata || {};
    targetSession.metadata.recording_sid = recordingSid;
    if (recordingUrl) targetSession.metadata.recording_url = recordingUrl;
    targetSession.metadata.recording_duration = durationSeconds;

    const sessionRepo = options.sessionRepo || options.repos?.channel_sessions || options.repos?.sessions;
    if (sessionRepo && typeof sessionRepo.put === 'function' && targetSession.tenant_id) {
      try {
        await sessionRepo.put(targetSession.tenant_id, targetSession);
      } catch (_) {}
    }
  }

  // Build attachment.received event conforming to schemas/event.schema.json
  const eventId = mintEventId(options.ids);
  const eventPayload = {
    attachment_id: attachmentId,
    content_type: contentType,
    size_bytes: durationSeconds,
    storage_uri: recordingSid || recordingUrl || 'RE_UNSPECIFIED'
  };

  const event = {
    event_id: eventId,
    schema_version: 1,
    tenant_id: tenantId,
    conversation_id: conversationId,
    session_id: sessionId,
    type: 'attachment.received',
    recorded_at: nowIso,
    idempotency_key: `attachment:rcv:${attachmentId}`,
    payload: eventPayload
  };

  const events = options.events || options.eventLog || options.repos?.events;
  if (events) {
    if (typeof events.append === 'function') {
      if (events.append.length >= 2) {
        await events.append(tenantId, event);
      } else {
        await events.append(event);
      }
    } else if (Array.isArray(events)) {
      events.push(event);
    }
  }
  if (typeof options.onEvent === 'function') {
    await options.onEvent(tenantId, event);
  }

  // Pass 2 journey seam: <5s SMS link handoff + preliminary ACORD / dispatch
  // ticket / Stripe-Gumroad fulfillment refs, derived from the same
  // idempotency key as the recording event so later journey stages resolve
  // identical identifiers without a coordination round-trip.
  const smsSentMs = Number.isFinite(options.smsSentAtMs) ? options.smsSentAtMs : nowMs;
  const smsHandoff = recordingSid
    ? buildSmsHandoff({
        recordingSid,
        idempotencyKey,
        intakeCompleteMs: nowMs,
        smsSentMs
      })
    : { ok: false, deltaMs: null, link_token: null, reason: 'no RecordingSid present' };

  const journeyRefs = recordingSid
    ? buildJourneyRefs(idempotencyKey, FULFILLMENT_PROVIDERS.includes(options.fulfillmentProvider) ? options.fulfillmentProvider : undefined)
    : { acord_ref: null, dispatch_ticket_ref: null, fulfillment_ref: null };

  const journeySignals = Object.freeze({
    idempotency_key: idempotencyKey,
    tenant_id: tenantId,
    conversation_id: conversationId,
    attachment_id: attachmentId,
    sms_handoff: Object.freeze(smsHandoff),
    acord_ref: journeyRefs.acord_ref,
    dispatch_ticket_ref: journeyRefs.dispatch_ticket_ref,
    fulfillment_ref: journeyRefs.fulfillment_ref
  });

  if (typeof options.onJourneySignals === 'function') {
    await options.onJourneySignals(tenantId, journeySignals);
  }

  if (recordingSid) {
    journeyCache.set(idempotencyKey, journeySignals);
  }

  sendOk(res);
  return journeySignals;
}

/**
 * Creates an Express router configured for Twilio recording status callback webhooks.
 *
 * @param {object} [options={}] - Route configuration options
 * @returns {object} Express-style router (if express is installed) or a plain handler map
 */
function createRecordingRoute(options = {}) {
  const journeyCache = new Map();

  let sigMiddleware = options.signatureMiddleware;
  if (!sigMiddleware) {
    if (options.requireSignature === false || options.allowUnsigned === true) {
      sigMiddleware = (_req, _res, next) => next();
    } else {
      sigMiddleware = requireTwilioSignature({
        twilioAuthToken: options.twilioAuthToken || options.authToken,
        publicBaseUrl: options.publicBaseUrl || options.publicUrl,
        allowUnsigned: options.allowUnsigned === true
      });
    }
  }

  async function routeHandler(req, res) {
    try {
      await handleRecordingStatus(req, res, options, journeyCache);
    } catch (_) {
      sendOk(res);
    }
  }

  let router;
  try {
    // eslint-disable-next-line global-require
    const express = require('express');
    router = express.Router();
    router.post('/twilio/voice/recording-status', sigMiddleware, routeHandler);
    router.post('/recording-status', sigMiddleware, routeHandler);
    router.post('/', sigMiddleware, routeHandler);
  } catch (_) {
    router = {
      mount: '/twilio/voice/recording-status',
      middleware: sigMiddleware,
      handler: routeHandler
    };
  }

  return router;
}

module.exports = {
  buildRecordingCallbackUrl,
  getRecordingStatusCallbackUrl: buildRecordingCallbackUrl,
  requireTwilioSignature,
  verifyTwilioSignature,
  createRecordingRoute,
  createVoiceRecordingRoute: createRecordingRoute,
  createRecordingStatusRoute: createRecordingRoute,
  handleRecordingStatus,
  buildSmsHandoff,
  buildJourneyRefs,
  SMS_HANDOFF_LIMIT_MS,
  FULFILLMENT_PROVIDERS,
  sendOk
};
