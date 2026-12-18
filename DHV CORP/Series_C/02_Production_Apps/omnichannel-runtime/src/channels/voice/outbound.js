'use strict';

const { OmniError, ERROR_CODES } = require('../../contracts/errors');
const { isE164 } = require('./transfer');

const PURPOSES = Object.freeze(['TRANSACTIONAL', 'MARKETING']);
const inMemoryIdempotencyStore = new Map();

/**
 * Builds an absolute HTTPS URL, ensuring protocol scheme is strictly https://.
 *
 * @param {string} [urlStr]
 * @param {string} defaultPath
 * @param {string} [baseUrl]
 * @returns {string} Absolute HTTPS URL
 */
function ensureHttpsUrl(urlStr, defaultPath, baseUrl) {
  let finalUrl = urlStr;
  if (!finalUrl && baseUrl) {
    const cleanBase = baseUrl.trim().replace(/\/+$/, '');
    finalUrl = `${cleanBase}${defaultPath}`;
  }
  if (!finalUrl) {
    finalUrl = `https://api.agentangel.io${defaultPath}`;
  }
  if (!finalUrl.startsWith('https://')) {
    if (finalUrl.startsWith('http://')) {
      finalUrl = 'https://' + finalUrl.slice(7);
    } else {
      finalUrl = 'https://' + finalUrl.replace(/^\/+/, '');
    }
  }
  return finalUrl;
}

/**
 * Retrieves the current ISO timestamp from an injected clock or default Date.
 *
 * @param {any} [clock]
 * @returns {string} ISO-8601 string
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
 * Derives a YYYY-MM-DD day string from an injected clock.
 *
 * @param {any} [clock]
 * @returns {string} Date string (YYYY-MM-DD)
 */
function getDayString(clock) {
  return getClockNowIso(clock).slice(0, 10);
}

/**
 * Builds an idempotency key string based on tenant, destination, conversation, purpose, and day.
 *
 * @param {string} tenantId
 * @param {string} toNumber
 * @param {string} conversationId
 * @param {string} purpose
 * @param {string} day
 * @returns {string}
 */
function buildIdempotencyKey(tenantId, toNumber, conversationId, purpose, day) {
  return `outbound_voice:${tenantId}:${toNumber}:${conversationId}:${purpose}:${day}`;
}

function clearIdempotencyStore() {
  inMemoryIdempotencyStore.clear();
}

/**
 * Initiates an outbound voice call with strict sequential pre-dial gates:
 * 1. Consent state for channel 'VOICE' and purpose
 * 2. Do-not-contact check (injected fn)
 * 3. Quiet-hours gate (injected fn)
 * 4. Idempotency key (tenant, to, conversation, purpose, day via clock)
 * 5. twilio.createCall with statusCallback + machineDetection: 'DetectMessageEnd'
 *
 * @param {Object} params
 * @param {string} params.tenantId - Tenant identifier
 * @param {string} params.toNumber - Destination phone number in E.164 format
 * @param {('TRANSACTIONAL'|'MARKETING')} params.purpose - Outbound communication purpose
 * @param {string} params.conversationId - Conversation identifier
 * @param {Object} [params.config] - Configuration (e.g. publicBaseUrl, from, url)
 * @param {Object} params.twilio - Twilio client or adapter with createCall()
 * @param {Object|Function} [params.consentService] - Consent service implementing state()
 * @param {Function} [params.dncCheck] - Injected Do-Not-Contact validation function
 * @param {Function} [params.quietHoursCheck] - Injected Quiet-Hours validation function
 * @param {Object} [params.clock] - Injected clock instance
 * @param {Object} [params.repos] - Repositories map containing idempotency_keys
 * @returns {Promise<{ call_sid: string }>}
 */
async function placeCall(params = {}) {
  const {
    tenantId = 'default',
    toNumber,
    purpose,
    conversationId,
    config = {},
    twilio,
    consentService,
    dncCheck,
    quietHoursCheck,
    clock,
    repos
  } = params;

  // Validation
  if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'tenantId is required');
  }

  if (!toNumber || typeof toNumber !== 'string' || !toNumber.trim()) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'toNumber is required');
  }

  const cleanNumber = toNumber.trim();
  if (!isE164(cleanNumber)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `toNumber "${toNumber}" is not a valid E.164 phone number`
    );
  }

  const normalizedPurpose = String(purpose || '').trim().toUpperCase();
  if (!PURPOSES.includes(normalizedPurpose)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Invalid purpose "${purpose}". Must be one of: ${PURPOSES.join(', ')}`
    );
  }

  if (!conversationId || typeof conversationId !== 'string' || !conversationId.trim()) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'conversationId is required');
  }

  if (!twilio || typeof twilio.createCall !== 'function') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'twilio client with createCall() is required'
    );
  }

  // Gate 1: Consent state for channel VOICE and purpose
  if (consentService) {
    let consentState;
    if (typeof consentService.state === 'function') {
      consentState = await consentService.state(tenantId, cleanNumber, 'VOICE', normalizedPurpose);
    } else if (typeof consentService === 'function') {
      consentState = await consentService(tenantId, cleanNumber, 'VOICE', normalizedPurpose);
    } else if (typeof consentService.check === 'function') {
      consentState = await consentService.check(tenantId, cleanNumber, 'VOICE', normalizedPurpose);
    }

    const isGranted =
      consentState === 'GRANTED' ||
      consentState === true ||
      consentState?.allowed === true ||
      consentState?.status === 'GRANTED';

    if (!isGranted) {
      throw new OmniError(
        ERROR_CODES.CONSENT_REQUIRED,
        `Outbound voice call blocked: consent required for channel "VOICE" and purpose "${normalizedPurpose}"`,
        {
          channel: 'VOICE',
          purpose: normalizedPurpose,
          toNumber: cleanNumber,
          state: consentState
        }
      );
    }
  }

  // Gate 2: Do-not-contact check (injected fn)
  if (typeof dncCheck === 'function') {
    const dncResult = await dncCheck(tenantId, cleanNumber, {
      purpose: normalizedPurpose,
      conversationId
    });
    if (
      dncResult === false ||
      dncResult?.allowed === false ||
      dncResult?.blocked === true ||
      dncResult?.isDnc === true
    ) {
      throw new OmniError(
        ERROR_CODES.PERMISSION_DENIED,
        `Outbound voice call blocked: number "${cleanNumber}" is on the Do-Not-Contact list`,
        { toNumber: cleanNumber, gate: 'DO_NOT_CONTACT' }
      );
    }
  }

  // Gate 3: Quiet-hours gate (injected fn)
  if (typeof quietHoursCheck === 'function') {
    const qhResult = await quietHoursCheck(tenantId, cleanNumber, {
      purpose: normalizedPurpose,
      conversationId,
      clock
    });
    if (
      qhResult === false ||
      qhResult?.allowed === false ||
      qhResult?.inQuietHours === true ||
      qhResult?.blocked === true
    ) {
      throw new OmniError(
        ERROR_CODES.PERMISSION_DENIED,
        `Outbound voice call blocked: quiet hours policy active for number "${cleanNumber}"`,
        { toNumber: cleanNumber, gate: 'QUIET_HOURS' }
      );
    }
  }

  // Gate 4: Idempotency key (tenant, to, conversation, purpose, day via injected clock)
  const day = getDayString(clock);
  const idempotencyKey = buildIdempotencyKey(
    tenantId,
    cleanNumber,
    conversationId,
    normalizedPurpose,
    day
  );

  let cachedResult = null;
  if (repos?.idempotency_keys && typeof repos.idempotency_keys.get === 'function') {
    const record = await repos.idempotency_keys.get(tenantId, idempotencyKey);
    if (record && record.result) {
      cachedResult = record.result;
    }
  } else if (inMemoryIdempotencyStore.has(`${tenantId}:${idempotencyKey}`)) {
    cachedResult = inMemoryIdempotencyStore.get(`${tenantId}:${idempotencyKey}`);
  }

  if (cachedResult) {
    return cachedResult;
  }

  // Gate 5: twilio.createCall with statusCallback + machineDetection: 'DetectMessageEnd'
  const publicBaseUrl = config.publicBaseUrl || 'https://api.agentangel.io';
  const callUrl = ensureHttpsUrl(config.url, '/twilio/voice/connect', publicBaseUrl);
  // Carry tenant/conversation/purpose on the status callback so the receiving
  // webhook (post-call flywheel trigger, verify_prospect_gate handoff, Second
  // Brain sync) can correlate the Twilio event back to this call without a
  // separate lookup keyed only on Twilio's CallSid.
  const statusCallbackUrl = ensureHttpsUrl(
    config.statusCallbackUrl || config.statusCallback,
    `/twilio/voice/status?tenant=${encodeURIComponent(tenantId)}` +
      `&conversation_id=${encodeURIComponent(conversationId)}` +
      `&purpose=${encodeURIComponent(normalizedPurpose)}`,
    publicBaseUrl
  );
  const callerId = config.from || config.callerId || '+15550001111';

  const callResult = await twilio.createCall({
    to: cleanNumber,
    from: callerId,
    url: callUrl,
    statusCallback: statusCallbackUrl,
    machineDetection: 'DetectMessageEnd'
  });

  const callSid = callResult?.sid || callResult?.callSid || callResult?.id || 'CA_outbound';
  // Full handoff payload: downstream cross-system consumers (idempotency
  // replay, post-call flywheel, verify_prospect_gate, Second Brain sync) must
  // get tenant/conversation/purpose context from this result directly rather
  // than re-deriving it, since the cached replay path returns this same shape.
  const result = {
    call_sid: callSid,
    tenant_id: tenantId,
    conversation_id: conversationId,
    purpose: normalizedPurpose,
    to: cleanNumber,
    from: callerId,
    status_callback_url: statusCallbackUrl
  };

  // Record in idempotency repository
  if (repos?.idempotency_keys && typeof repos.idempotency_keys.put === 'function') {
    await repos.idempotency_keys.put(tenantId, {
      key: idempotencyKey,
      tenant_id: tenantId,
      status: 'DONE',
      result,
      created_at: getClockNowIso(clock)
    });
  } else {
    inMemoryIdempotencyStore.set(`${tenantId}:${idempotencyKey}`, result);
  }

  return result;
}

module.exports = {
  placeCall,
  PURPOSES,
  buildIdempotencyKey,
  clearIdempotencyStore
};
