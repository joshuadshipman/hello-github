'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');
const { computeSignature, verifyTwilioRequest } = require('../../security/twilio_signature');

const E164_REGEX = /^\+[1-9]\d{1,14}$/;

/**
 * Validates that a phone number adheres strictly to E.164 formatting.
 *
 * @param {string} phone
 * @returns {boolean}
 */
function isE164(phone) {
  if (typeof phone !== 'string') return false;
  return E164_REGEX.test(phone.trim());
}

/**
 * Finds active channel session for a given call SID.
 *
 * @param {Object} repo - channel_sessions repository
 * @param {string} tenantId - Tenant identifier
 * @param {string} callSid - Provider call SID
 * @returns {Promise<Object|null>}
 */
async function findActiveSession(repo, tenantId, callSid) {
  if (!repo || !callSid) return null;

  if (typeof repo.query === 'function') {
    const byRef = await repo.query(tenantId, {
      where: { provider_session_ref: callSid, status: 'ACTIVE' }
    });
    if (Array.isArray(byRef) && byRef.length > 0) return byRef[0];
  }

  if (typeof repo.get === 'function') {
    let s = await repo.get(tenantId, callSid);
    if (!s && !callSid.startsWith('ses_')) {
      s = await repo.get(tenantId, `ses_${callSid}`);
    }
    if (s && s.status === 'ACTIVE') return s;
    if (s && !s.status) return s;
  }

  if (typeof repo.query === 'function') {
    const all = await repo.query(tenantId, { where: { status: 'ACTIVE' } });
    if (Array.isArray(all)) {
      return (
        all.find(
          (s) =>
            s.provider_session_ref === callSid ||
            s.session_id === callSid ||
            s.session_id === `ses_${callSid}` ||
            s.metadata?.call_sid === callSid
        ) || null
      );
    }
  }

  return null;
}

/**
 * Active in-flight transfer controllers keyed by conferenceName, callSid, and humanCallSid.
 */
const activeTransfers = new Map();

function getActiveTransfer(key) {
  if (!key) return null;
  return activeTransfers.get(key) || null;
}

function clearActiveTransfers() {
  activeTransfers.clear();
}

/**
 * Executes a cold transfer request via Twilio by updating the live call with a Dial TwiML instruction.
 *
 * @param {Object} params
 * @param {Object} params.twilio - Injected Twilio client or adapter with updateCall
 * @param {Object} [params.tenant] - Tenant configuration record
 * @param {string} params.callSid - Call SID of the active voice session
 * @param {string} params.toNumber - Destination phone number in E.164 format
 * @param {string} [params.callerId] - Optional caller ID to present to destination
 * @param {string} [params.actionUrl] - Optional URL for Twilio to invoke when dial completes
 * @returns {Promise<{ requested: boolean, provider_ref: string }>}
 */
async function coldTransfer(params = {}) {
  const { twilio, tenant, callSid, toNumber, callerId, actionUrl } = params;

  if (!twilio || typeof twilio.updateCall !== 'function') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'A valid twilio client with updateCall() is required for cold transfer'
    );
  }

  if (!callSid || typeof callSid !== 'string' || callSid.trim().length === 0) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'callSid is required');
  }

  const cleanTo = typeof toNumber === 'string' ? toNumber.trim() : '';
  if (!isE164(cleanTo)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Destination number "${toNumber}" is not a valid E.164 phone number`
    );
  }

  const allowedNumbers = Array.isArray(tenant?.settings?.handoff?.transfer_numbers)
    ? tenant.settings.handoff.transfer_numbers
    : [];

  if (tenant?.settings?.handoff?.transfer_numbers && !allowedNumbers.includes(cleanTo)) {
    throw new OmniError(
      ERROR_CODES.PERMISSION_DENIED,
      `Destination number "${cleanTo}" is not permitted by tenant handoff configuration`
    );
  }

  const actionAttr = actionUrl ? ` action="${actionUrl}"` : '';
  const callerIdAttr = callerId ? ` callerId="${callerId}"` : '';
  const twiml = `<Response><Dial timeout="20"${actionAttr}${callerIdAttr}><Number>${cleanTo}</Number></Dial></Response>`;

  const result = await twilio.updateCall(callSid, { twiml });

  const providerRef = result?.sid || result?.id || result?.provider_ref || 'transfer_req';

  return {
    requested: true,
    provider_ref: providerRef
  };
}

/**
 * Executes a warm transfer by bridging caller and human destination into a shared conference.
 *
 * @param {Object} params
 * @param {Object} params.twilio - Injected Twilio client or adapter
 * @param {string} params.callSid - Caller call SID
 * @param {string} [params.conferenceName] - Unique conference room name
 * @param {string} params.humanNumber - Human agent destination phone number in E.164 format
 * @param {string} [params.whisperText] - Text spoken to human before entering conference
 * @param {Function} [params.onBridged] - Fired once when both participants are bridged
 * @param {Function} [params.onFailed] - Fired once if warm transfer fails (e.g. timeout)
 * @param {Object} [params.timers] - Custom timer implementation with setTimeout and clearTimeout
 * @param {number} [params.timeoutMs=30000] - Timeout ceiling in milliseconds
 * @param {Object} [params.repos] - Repositories map
 * @param {string} [params.tenantId='default'] - Tenant identifier
 * @param {Object} [params.tenant] - Tenant config record
 * @param {string} [params.callerId] - Caller ID for outbound call
 * @param {string} [params.actionUrl] - Action callback URL
 * @param {string} [params.statusCallbackUrl] - Status callback URL
 * @returns {Promise<Object>} Controller for monitoring or manual event dispatch
 */
async function warmTransfer(params = {}) {
  const {
    twilio,
    callSid,
    humanNumber,
    whisperText,
    onBridged,
    onFailed,
    timers,
    timeoutMs = 30000,
    repos,
    tenantId = 'default',
    tenant,
    callerId,
    actionUrl,
    statusCallbackUrl
  } = params;

  if (!twilio || typeof twilio.createCall !== 'function' || typeof twilio.updateCall !== 'function') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'A valid twilio client with createCall() and updateCall() is required for warm transfer'
    );
  }

  if (!callSid || typeof callSid !== 'string' || callSid.trim().length === 0) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'callSid is required');
  }

  const cleanHuman = typeof humanNumber === 'string' ? humanNumber.trim() : '';
  if (!isE164(cleanHuman)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Destination number "${humanNumber}" is not a valid E.164 phone number`
    );
  }

  const allowedNumbers = Array.isArray(tenant?.settings?.handoff?.transfer_numbers)
    ? tenant.settings.handoff.transfer_numbers
    : [];

  if (tenant?.settings?.handoff?.transfer_numbers && !allowedNumbers.includes(cleanHuman)) {
    throw new OmniError(
      ERROR_CODES.PERMISSION_DENIED,
      `Destination number "${cleanHuman}" is not permitted by tenant handoff configuration`
    );
  }

  const conferenceName =
    typeof params.conferenceName === 'string' && params.conferenceName.trim().length > 0
      ? params.conferenceName.trim()
      : `conf_${callSid}`;

  const clock = timers || {
    setTimeout: (...args) => globalThis.setTimeout(...args),
    clearTimeout: (...args) => globalThis.clearTimeout(...args)
  };

  const sessionRepo = repos?.channel_sessions || repos?.sessions || params.sessionRepo || null;
  let session = null;

  if (sessionRepo) {
    session = await findActiveSession(sessionRepo, tenantId, callSid);
    if (!session) {
      session = {
        session_id: callSid.startsWith('ses_') ? callSid : `ses_${callSid}`,
        tenant_id: tenantId,
        provider_session_ref: callSid,
        channel: 'VOICE',
        status: 'ACTIVE',
        metadata: {}
      };
    }
    session.metadata = Object.assign({}, session.metadata, {
      whisper_text: whisperText || null,
      warm_transfer: {
        status: 'INITIATED',
        conference_name: conferenceName,
        human_number: cleanHuman,
        caller_sid: callSid,
        whisper_text: whisperText || null
      }
    });
    await sessionRepo.put(tenantId, session);
  }

  let state = 'INITIATED';
  let humanJoined = false;
  let callerJoined = false;
  let bridgedFired = false;
  let failedFired = false;
  let timeoutTimer = null;
  let humanCallSid = null;

  async function purgeWhisperMetadata(finalStatus) {
    if (!sessionRepo) return;
    const current =
      (session?.session_id ? await sessionRepo.get(tenantId, session.session_id) : null) || session;
    if (current && current.metadata) {
      delete current.metadata.whisper_text;
      if (current.metadata.warm_transfer) {
        delete current.metadata.warm_transfer.whisper_text;
        current.metadata.warm_transfer.status = finalStatus;
      }
      await sessionRepo.put(tenantId, current);
    }
  }

  async function failTransfer(reason = 'TIMEOUT', error = null) {
    if (state === 'BRIDGED' || state === 'FAILED') return;
    state = 'FAILED';

    if (timeoutTimer !== null) {
      clock.clearTimeout(timeoutTimer);
      timeoutTimer = null;
    }

    activeTransfers.delete(conferenceName);
    activeTransfers.delete(callSid);
    if (humanCallSid) activeTransfers.delete(humanCallSid);

    if (typeof onFailed === 'function' && !failedFired) {
      failedFired = true;
      onFailed({ reason, error, conferenceName, callSid, humanCallSid });
    }

    await purgeWhisperMetadata('FAILED');
  }

  async function handleParticipantJoin(participantSid) {
    if (state === 'FAILED') return { state };

    // Human participant enters conference
    if (
      participantSid === humanCallSid ||
      participantSid === cleanHuman ||
      (!humanJoined && participantSid && participantSid !== callSid)
    ) {
      if (humanJoined) return { state };
      humanJoined = true;
      state = 'HUMAN_JOINED';

      if (timeoutTimer !== null) {
        clock.clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }

      // Move caller into conference (beep: false)
      const callerTwiml = `<Response><Dial><Conference beep="false">${conferenceName}</Conference></Dial></Response>`;
      await twilio.updateCall(callSid, { twiml: callerTwiml });

      if (sessionRepo && session) {
        const cur =
          (session.session_id ? await sessionRepo.get(tenantId, session.session_id) : null) || session;
        if (cur?.metadata?.warm_transfer) {
          cur.metadata.warm_transfer.status = 'HUMAN_JOINED';
          cur.metadata.warm_transfer.human_joined = true;
          await sessionRepo.put(tenantId, cur);
        }
      }

      return { state: 'HUMAN_JOINED' };
    }

    // Caller participant enters conference
    if (participantSid === callSid) {
      if (callerJoined) return { state };
      callerJoined = true;
      state = 'BRIDGED';

      activeTransfers.delete(conferenceName);
      activeTransfers.delete(callSid);
      if (humanCallSid) activeTransfers.delete(humanCallSid);

      if (typeof onBridged === 'function' && !bridgedFired) {
        bridgedFired = true;
        onBridged({
          callSid,
          conferenceName,
          humanCallSid,
          humanNumber: cleanHuman
        });
      }

      await purgeWhisperMetadata('BRIDGED');

      return { state: 'BRIDGED' };
    }

    return { state };
  }

  async function handleConferenceEnd(rawEvent = {}) {
    if (state !== 'BRIDGED' && state !== 'FAILED') {
      await failTransfer('CONFERENCE_ENDED');
    }
    return { state };
  }

  async function handleEvent(rawEvent = {}) {
    const eventName =
      rawEvent.StatusCallbackEvent ||
      rawEvent.event ||
      rawEvent.status_callback_event ||
      '';
    const participantSid =
      rawEvent.CallSid ||
      rawEvent.callSid ||
      rawEvent.participantCallSid;

    if (eventName === 'participant-join' || rawEvent.action === 'join') {
      return handleParticipantJoin(participantSid);
    }
    if (eventName === 'conference-end' || eventName === 'end') {
      return handleConferenceEnd(rawEvent);
    }
    return { state };
  }

  // Arm 30-second timeout
  timeoutTimer = clock.setTimeout(() => {
    return failTransfer('TIMEOUT');
  }, timeoutMs);

  // Dial human into conference with whisper text spoken before joining
  const humanTwiml = whisperText
    ? `<Response><Say>${whisperText}</Say><Dial><Conference beep="false">${conferenceName}</Conference></Dial></Response>`
    : `<Response><Dial><Conference beep="false">${conferenceName}</Conference></Dial></Response>`;

  const createCallOptions = {
    to: cleanHuman,
    twiml: humanTwiml
  };
  if (callerId) createCallOptions.from = callerId;
  if (statusCallbackUrl) createCallOptions.statusCallback = statusCallbackUrl;
  if (actionUrl) createCallOptions.action = actionUrl;

  const humanCallResult = await twilio.createCall(createCallOptions);
  humanCallSid =
    humanCallResult?.sid ||
    humanCallResult?.callSid ||
    humanCallResult?.id ||
    'CA_human';

  if (session && session.metadata?.warm_transfer) {
    session.metadata.warm_transfer.human_call_sid = humanCallSid;
    if (sessionRepo) {
      await sessionRepo.put(tenantId, session);
    }
  }

  const controller = {
    requested: true,
    callSid,
    conferenceName,
    humanCallSid,
    humanNumber: cleanHuman,
    getState: () => state,
    get state() {
      return state;
    },
    get status() {
      return state;
    },
    handleEvent,
    handleParticipantJoin,
    handleConferenceEnd,
    fail: failTransfer,
    cancel: () => failTransfer('CANCELLED')
  };

  activeTransfers.set(conferenceName, controller);
  activeTransfers.set(callSid, controller);
  activeTransfers.set(humanCallSid, controller);

  return controller;
}

/**
 * Creates an Express or HTTP callback route handler for conference events.
 *
 * @param {Object} [options={}]
 * @param {string} options.authToken - Twilio Auth Token
 * @param {string} options.publicUrl - Public URL of webhook
 * @param {boolean} [options.allowUnsigned=false] - Testing bypass
 * @param {Function} [options.onParticipantJoin] - Hook for join events
 * @param {Function} [options.onConferenceEnd] - Hook for end events
 * @param {Function} [options.onEvent] - Hook for all events
 * @param {Function} [options.getTransfer] - Resolver for transfer controller
 * @returns {Function} Express middleware/handler (req, res)
 */
function createConferenceCallbackHandler(options = {}) {
  const {
    authToken,
    publicUrl,
    allowUnsigned = false,
    onParticipantJoin,
    onConferenceEnd,
    onEvent,
    getTransfer
  } = options;

  return async function conferenceCallbackHandler(req, res) {
    if (!allowUnsigned) {
      if (!authToken || !publicUrl) {
        if (typeof res?.status === 'function') {
          return res.status(403).send('Forbidden: Missing signature verification configuration');
        }
        res.statusCode = 403;
        return res.end('Forbidden: Missing signature verification configuration');
      }

      const isValid = verifyTwilioRequest({
        authToken,
        publicUrl,
        headers: req.headers || {},
        body: req.body || {}
      });

      if (!isValid) {
        if (typeof res?.status === 'function') {
          return res.status(403).send('Forbidden: Invalid Twilio signature');
        }
        res.statusCode = 403;
        return res.end('Forbidden: Invalid Twilio signature');
      }
    }

    const body = req.body || {};
    const eventName =
      body.StatusCallbackEvent || body.event || body.status_callback_event || '';
    const conferenceName =
      body.FriendlyName || body.conferenceName || body.ConferenceName || '';
    const callSid = body.CallSid || body.callSid || '';
    const conferenceSid = body.ConferenceSid || body.conferenceSid || '';

    const eventPayload = {
      event: eventName,
      conferenceName,
      callSid,
      conferenceSid,
      raw: body
    };

    let transfer = null;
    if (typeof getTransfer === 'function') {
      transfer = getTransfer(conferenceName, callSid);
    } else {
      transfer =
        activeTransfers.get(conferenceName) ||
        activeTransfers.get(callSid) ||
        null;
    }

    if (transfer && typeof transfer.handleEvent === 'function') {
      await transfer.handleEvent(body);
    }

    if (eventName === 'participant-join' && typeof onParticipantJoin === 'function') {
      await onParticipantJoin(eventPayload);
    } else if (
      (eventName === 'conference-end' || eventName === 'end') &&
      typeof onConferenceEnd === 'function'
    ) {
      await onConferenceEnd(eventPayload);
    }

    if (typeof onEvent === 'function') {
      await onEvent(eventPayload, req);
    }

    if (typeof res?.set === 'function') {
      res.set('Content-Type', 'text/xml');
    } else if (typeof res?.setHeader === 'function') {
      res.setHeader('Content-Type', 'text/xml');
    }

    const xml = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';
    if (typeof res?.status === 'function') {
      return res.status(200).send(xml);
    }
    res.statusCode = 200;
    return res.end(xml);
  };
}

/**
 * Direct conference event handler with signature check.
 *
 * @param {Object} event - Event body
 * @param {Object} [options={}] - Verification options
 * @returns {Promise<Object>} Handled event summary
 */
async function handleConferenceEvent(event = {}, options = {}) {
  const { authToken, publicUrl, signature, headers, allowUnsigned = false } = options;

  if (!allowUnsigned && (authToken || signature)) {
    const passedSig =
      signature ||
      headers?.['x-twilio-signature'] ||
      headers?.['X-Twilio-Signature'];
    if (!passedSig || !authToken || !publicUrl) {
      throw new OmniError(ERROR_CODES.PERMISSION_DENIED, 'Twilio signature verification failed');
    }
    const expectedSig = computeSignature(authToken, publicUrl, event);
    const bufA = Buffer.from(passedSig, 'utf8');
    const bufB = Buffer.from(expectedSig, 'utf8');
    if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
      throw new OmniError(ERROR_CODES.PERMISSION_DENIED, 'Invalid Twilio conference event signature');
    }
  }

  const eventName = event.StatusCallbackEvent || event.event || '';
  const callSid = event.CallSid || event.callSid || '';
  const conferenceName = event.FriendlyName || event.conferenceName || '';

  const transfer =
    options.transfer ||
    activeTransfers.get(conferenceName) ||
    activeTransfers.get(callSid) ||
    null;

  if (transfer && typeof transfer.handleEvent === 'function') {
    await transfer.handleEvent(event);
  }

  return {
    handled: true,
    event: eventName,
    callSid,
    conferenceName,
    state: transfer?.state || null
  };
}

module.exports = {
  coldTransfer,
  warmTransfer,
  isE164,
  createConferenceCallbackHandler,
  handleConferenceEvent,
  getActiveTransfer,
  clearActiveTransfers
};
