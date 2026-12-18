'use strict';

const { OmniError, ERROR_CODES } = require('../../contracts/errors');

const DEFAULT_APOLOGY = "I'm sorry, our specialist is currently unavailable. Let me continue helping you.";
const DEFAULT_STREAM_URL = 'wss://localhost/twilio/voice/stream';

/**
 * Appends an event to the events sink, supporting arrays, event brokers, and repositories.
 *
 * @param {Object|Array} eventsSink
 * @param {string} tenantId
 * @param {Object} eventDoc
 * @returns {Promise<void>}
 */
async function appendEvent(eventsSink, tenantId, eventDoc) {
  if (!eventsSink) return;

  if (Array.isArray(eventsSink)) {
    eventsSink.push(eventDoc);
    return;
  }
  if (typeof eventsSink.append === 'function') {
    return eventsSink.append(tenantId, eventDoc);
  }
  if (typeof eventsSink.put === 'function') {
    return eventsSink.put(tenantId, eventDoc);
  }
  if (typeof eventsSink.record === 'function') {
    return eventsSink.record(tenantId, eventDoc);
  }
}

/**
 * Raises an escalation idempotently based on CallSid and dial status.
 *
 * @param {Object|Array} escalationsSink
 * @param {string} tenantId
 * @param {Object} escalationDoc
 * @returns {Promise<boolean>} True if new escalation recorded, false if duplicate skipped
 */
async function raiseIdempotentEscalation(escalationsSink, tenantId, escalationDoc) {
  if (!escalationsSink) return false;

  const key = escalationDoc.idempotency_key || escalationDoc.escalation_id;
  const callSid = escalationDoc.call_sid;
  const dialStatus = escalationDoc.dial_call_status;

  if (Array.isArray(escalationsSink)) {
    const duplicate = escalationsSink.some(
      (e) =>
        e.idempotency_key === key ||
        e.escalation_id === escalationDoc.escalation_id ||
        (e.call_sid === callSid && e.dial_call_status === dialStatus)
    );
    if (duplicate) {
      return false;
    }
    escalationsSink.push(escalationDoc);
    return true;
  }

  if (typeof escalationsSink.get === 'function') {
    const existing = await escalationsSink.get(tenantId, escalationDoc.escalation_id);
    if (existing) {
      return false;
    }
  }

  if (typeof escalationsSink.query === 'function') {
    const matches = await escalationsSink.query(tenantId, {
      where: { idempotency_key: key }
    });
    if (Array.isArray(matches) && matches.length > 0) {
      return false;
    }
  }

  if (typeof escalationsSink.put === 'function') {
    await escalationsSink.put(tenantId, escalationDoc);
    return true;
  }
  if (typeof escalationsSink.raise === 'function') {
    await escalationsSink.raise({ tenantId }, escalationDoc);
    return true;
  }
  if (typeof escalationsSink.append === 'function') {
    await escalationsSink.append(tenantId, escalationDoc);
    return true;
  }

  return false;
}

/**
 * Handles Twilio dial action result callbacks (POST /twilio/voice/dial-result).
 *
 * @param {Object} params
 * @param {Object|Array} [params.events] - Events store or collection
 * @param {Object|Array} [params.escalations] - Escalations store or collection
 * @param {Object} [params.repos] - Repositories map
 * @param {Object} [params.config] - Recovery configuration
 * @param {string} [params.config.streamUrl] - Reconnect WebSocket stream URL
 * @param {string} [params.config.apologyText] - Apology speech text
 * @param {Object} [params.body={}] - Parsed form body from Twilio dial webhook
 * @param {Object} [params.headers={}] - HTTP headers
 * @param {string} [params.tenantId='default'] - Tenant identifier
 * @param {string} [params.conversationId] - Active conversation ID
 * @returns {Promise<{ twiml: string, status: string, handled: boolean, eventRecorded: boolean, escalationRaised: boolean }>}
 */
async function handleDialResult(params = {}) {
  const {
    events = params.repos?.events,
    escalations = params.repos?.escalations,
    config = {},
    body = {},
    tenantId = 'default'
  } = params;

  const rawStatus = body.DialCallStatus || body.dial_call_status || body.status || '';
  const dialStatus = String(rawStatus).trim().toLowerCase();

  const callSid = body.CallSid || body.call_sid || body.callSid || 'CA_unknown';
  const dialCallSid = body.DialCallSid || body.dial_call_sid || null;
  const dialDuration = body.DialCallDuration || body.dial_call_duration || null;
  const conversationId =
    params.conversationId ||
    body.conversation_id ||
    body.conversationId ||
    (callSid ? `cnv_${callSid}` : 'cnv_default');

  if (dialStatus === 'completed') {
    const eventDoc = {
      event_id: `evt_hnd_${callSid}_${Date.now()}`,
      type: 'handoff.completed',
      tenant_id: tenantId,
      conversation_id: conversationId,
      session_id: `ses_${callSid}`,
      channel: 'VOICE',
      recorded_at: new Date().toISOString(),
      payload: {
        handoff_id: `hnd_${callSid}`,
        call_sid: callSid,
        dial_call_sid: dialCallSid,
        dial_call_duration: dialDuration,
        disposition: 'RESOLVED',
        status: 'completed'
      }
    };

    await appendEvent(events, tenantId, eventDoc);

    const twiml = '<Response><Hangup/></Response>';
    return {
      twiml,
      status: 'completed',
      handled: true,
      eventRecorded: true,
      escalationRaised: false
    };
  }

  // Failure cases: busy, no-answer, failed, canceled
  const normalizedFailureStatus = dialStatus || 'failed';
  const escalationId = `esc_action_failure_${callSid}_${normalizedFailureStatus}`;

  const escalationDoc = {
    escalation_id: escalationId,
    tenant_id: tenantId,
    conversation_id: conversationId,
    reason: 'ACTION_FAILURE',
    reason_code: 'ACTION_FAILURE',
    severity: 'HIGH',
    status: 'OPEN',
    idempotency_key: `escalation:action_failure:${callSid}:${normalizedFailureStatus}`,
    call_sid: callSid,
    dial_call_status: normalizedFailureStatus,
    created_at: new Date().toISOString(),
    details: {
      call_sid: callSid,
      dial_call_status: normalizedFailureStatus,
      dial_call_sid: dialCallSid,
      reason: 'ACTION_FAILURE'
    }
  };

  const wasRaised = await raiseIdempotentEscalation(escalations, tenantId, escalationDoc);

  const apology = config.apologyText || DEFAULT_APOLOGY;
  const streamUrl = config.streamUrl || config.wsUrl || DEFAULT_STREAM_URL;

  const twiml = `<Response><Say>${apology}</Say><Connect><Stream url="${streamUrl}"/></Connect></Response>`;

  return {
    twiml,
    status: normalizedFailureStatus,
    handled: true,
    eventRecorded: false,
    escalationRaised: wasRaised
  };
}

/**
 * Creates an Express route handler for POST /twilio/voice/dial-result.
 *
 * @param {Object} options
 * @returns {Function} Express middleware (req, res)
 */
function createDialResultRoute(options = {}) {
  return async function dialResultRoute(req, res) {
    const result = await handleDialResult({
      ...options,
      body: req.body || {},
      headers: req.headers || {}
    });

    if (typeof res?.set === 'function') {
      res.set('Content-Type', 'text/xml');
    } else if (typeof res?.setHeader === 'function') {
      res.setHeader('Content-Type', 'text/xml');
    }

    if (typeof res?.status === 'function') {
      return res.status(200).send(result.twiml);
    }
    res.statusCode = 200;
    return res.end(result.twiml);
  };
}

module.exports = {
  handleDialResult,
  createDialResultRoute,
  DEFAULT_APOLOGY,
  DEFAULT_STREAM_URL
};
