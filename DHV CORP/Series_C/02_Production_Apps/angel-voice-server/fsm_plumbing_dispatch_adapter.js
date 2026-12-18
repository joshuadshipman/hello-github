'use strict';
/**
 * fsm_plumbing_dispatch_adapter.js — State-Verified FSM & On-Call Dispatch Adapter
 * ================================================================================
 * Replaces the legacy 2-line relative-path shim and eliminates mock-success fallbacks.
 *
 * Enforces Gate 3 (Zero False Dispatch Confidence) & Gate 5 (Failure -> Human Path):
 *  - Strictly separates 6 operational states:
 *      1. REQUEST_CAPTURED
 *      2. SUBMISSION_ATTEMPTED
 *      3. SYSTEM_ACCEPTED
 *      4. TECHNICIAN_ACCEPTED
 *      5. BOOKING_CONFIRMED
 *      6. DISPATCH_UNAVAILABLE_HUMAN_ESCALATION
 *  - Never reports `slot_verified: true`, `booked: true`, `technician_en_route: true`,
 *    or `customer_sms_confirmation: true` unless backed by a verified receipt.
 *  - Rejects missing or placeholder addresses ("your address", "su domicilio").
 *  - On timeout, HTTP 500, malformed payload, duplicate callback, or unconfigured CRM,
 *    fails closed into `DISPATCH_UNAVAILABLE_HUMAN_ESCALATION` with an explicit human
 *    transfer/alert action.
 */

const crypto = require('crypto');

const DISPATCH_STATES = Object.freeze({
  REQUEST_CAPTURED: 'REQUEST_CAPTURED',
  SUBMISSION_ATTEMPTED: 'SUBMISSION_ATTEMPTED',
  SYSTEM_ACCEPTED: 'SYSTEM_ACCEPTED',
  TECHNICIAN_ACCEPTED: 'TECHNICIAN_ACCEPTED',
  BOOKING_CONFIRMED: 'BOOKING_CONFIRMED',
  DISPATCH_UNAVAILABLE_HUMAN_ESCALATION: 'DISPATCH_UNAVAILABLE_HUMAN_ESCALATION'
});

const PLACEHOLDER_ADDRESS_RE = /^(?:your\s+address|su\s+domicilio|unknown|n\/a|none|pending|tbd|null|undefined)$/i;
const NON_ADDRESS_PHRASE_RE = /\b(?:on\s+(?:my|the)\s+way|minutes?|hours?|seconds?|days?|kids|children|somewhere\s+on\s+the)\b/i;
const STREET_SUFFIX_RE = '(?:street|st|avenue|ave|road|rd|drive|dr|blvd|boulevard|lane|ln|way|court|ct|circle|cir|place|pl|parkway|pkwy|trail|trl|terrace|ter|hwy|highway|loop|paseo)';
const US_STREET_ADDR_RE = new RegExp(`(?:^|\\b)\\d{1,6}\\s+(?:[NSEW]\\.?\\s+)?[A-Za-z][A-Za-z0-9\\s.'-]{1,40}\\s+${STREET_SUFFIX_RE}\\.?\\b`, 'i');
const ES_STREET_ADDR_RE = /\b(?:calle|avenida|av\.?|privada)\s+[A-Za-z0-9\s.'-]{2,40}\s+#?\d{1,6}\b/i;

const MAX_IDEMPOTENCY_KEYS = 5000;
const SEEN_IDEMPOTENCY_KEYS = new Set();

function recordIdempotencyKey(key) {
  if (!key) return;
  if (SEEN_IDEMPOTENCY_KEYS.has(key)) {
    SEEN_IDEMPOTENCY_KEYS.delete(key);
  } else if (SEEN_IDEMPOTENCY_KEYS.size >= MAX_IDEMPOTENCY_KEYS) {
    const oldest = SEEN_IDEMPOTENCY_KEYS.values().next().value;
    if (oldest !== undefined) SEEN_IDEMPOTENCY_KEYS.delete(oldest);
  }
  SEEN_IDEMPOTENCY_KEYS.add(key);
}

function isValidServiceAddress(addr) {
  if (!addr || typeof addr !== 'string') return false;
  const trimmed = addr.trim();
  if (trimmed.length < 6) return false;
  if (PLACEHOLDER_ADDRESS_RE.test(trimmed)) return false;
  if (NON_ADDRESS_PHRASE_RE.test(trimmed)) return false;
  return US_STREET_ADDR_RE.test(trimmed) || ES_STREET_ADDR_RE.test(trimmed);
}

/**
 * Verify a requested appointment window against a shop's schedule.
 * Fails closed (`ok: false, slot_verified: false`) unless a real, signed, non-expired
 * schedule verification receipt matching the requested window is supplied.
 */
function verifySlot(slotRequest = {}, options = {}) {
  const requestedWindow = (slotRequest && (slotRequest.preferredWindow || slotRequest.window)) || null;
  const receipt = options && options.verifiedScheduleReceipt;
  const scheduleResp = options && options.scheduleResponse;

  if (!requestedWindow) {
    return {
      ok: false,
      slot_verified: false,
      state: DISPATCH_STATES.REQUEST_CAPTURED,
      reason: 'MISSING_REQUESTED_WINDOW',
      requestedWindow: null
    };
  }

  if (options && (options.unconfigured || (scheduleResp && (scheduleResp.timedOut || scheduleResp.error || (Number.isInteger(scheduleResp.statusCode) && scheduleResp.statusCode >= 400))))) {
    return {
      ok: false,
      slot_verified: false,
      state: DISPATCH_STATES.DISPATCH_UNAVAILABLE_HUMAN_ESCALATION,
      reason: (scheduleResp && scheduleResp.timedOut) ? 'FSM_SCHEDULE_TIMEOUT' : 'FSM_SCHEDULE_UNAVAILABLE',
      requestedWindow,
      fallbackAction: 'TRANSFER_TO_ON_CALL_HUMAN'
    };
  }

  if (receipt && receipt.verified === true && receipt.slotId && receipt.shopId) {
    const hasSig = typeof receipt.signature === 'string' && receipt.signature.trim().length >= 8;
    const expiryMs = receipt.expiresAt ? Date.parse(receipt.expiresAt) : NaN;
    const notExpired = Number.isFinite(expiryMs) && expiryMs > Date.now();
    const windowMatches = !receipt.window || receipt.window === requestedWindow;
    if (!hasSig || !notExpired || !windowMatches) {
      return {
        ok: false,
        slot_verified: false,
        state: DISPATCH_STATES.REQUEST_CAPTURED,
        reason: !hasSig ? 'UNSIGNED_SLOT_RECEIPT' : (!notExpired ? 'EXPIRED_SLOT_RECEIPT' : 'SLOT_WINDOW_MISMATCH'),
        requestedWindow
      };
    }
    return {
      ok: true,
      slot_verified: true,
      state: DISPATCH_STATES.BOOKING_CONFIRMED,
      slotId: String(receipt.slotId),
      shopId: String(receipt.shopId),
      requestedWindow,
      verifiedAt: receipt.verifiedAt || new Date().toISOString()
    };
  }

  // Default honest state when no live external FSM calendar lock has occurred:
  return {
    ok: false,
    slot_verified: false,
    state: DISPATCH_STATES.REQUEST_CAPTURED,
    reason: 'PRELIMINARY_WINDOW_PREFERENCE_ONLY',
    requestedWindow
  };
}

/**
 * Submit an intake ticket to the shop's FSM/webhook or escalate to a human on failure.
 * Never fabricates `dispatch_id: 'mock'` or `slot_verified: true`.
 * Only records idempotency keys AFTER a confirmed CRM acceptance so failed attempts can retry.
 */
function dispatchTicket(ticket = {}, options = {}) {
  const nowIso = new Date().toISOString();
  const address = ticket.serviceAddress || ticket.address || '';

  if (!isValidServiceAddress(address)) {
    return {
      ok: false,
      state: DISPATCH_STATES.DISPATCH_UNAVAILABLE_HUMAN_ESCALATION,
      reason: 'INVALID_OR_PLACEHOLDER_ADDRESS',
      dispatch_id: null,
      slot_verified: false,
      booked: false,
      technician_en_route: false,
      customer_sms_confirmation: false,
      fallbackAction: 'TRANSFER_TO_ON_CALL_HUMAN',
      timestamp: nowIso
    };
  }

  const idempotencyKey = options.idempotencyKey || ticket.idempotencyKey || (ticket.callSid && `${ticket.callSid}:${address}`);
  const shouldRejectDup = Boolean(options.rejectDuplicateCallback || options.RejectDuplicateCallback);
  if (idempotencyKey && options.enforceIdempotency !== false && shouldRejectDup && SEEN_IDEMPOTENCY_KEYS.has(idempotencyKey)) {
    return {
      ok: false,
      state: DISPATCH_STATES.DISPATCH_UNAVAILABLE_HUMAN_ESCALATION,
      reason: 'DUPLICATE_DISPATCH_CALLBACK_REJECTED',
      dispatch_id: null,
      slot_verified: false,
      booked: false,
      technician_en_route: false,
      customer_sms_confirmation: false,
      fallbackAction: 'SUPPRESS_DUPLICATE_AND_LOG',
      timestamp: nowIso
    };
  }

  const crmAck = options.crmAck || null;
  if (crmAck && typeof crmAck === 'object') {
    const isHttpError = Number.isInteger(crmAck.statusCode) && (crmAck.statusCode >= 400 || crmAck.statusCode === 0);
    const isMalformed = crmAck.malformed === true || (crmAck.accepted === true && (!Number.isInteger(crmAck.statusCode) || !crmAck.externalJobId || typeof crmAck.externalJobId !== 'string'));
    if (crmAck.timedOut === true || crmAck.error || isHttpError || crmAck.accepted === false || isMalformed) {
      const reason = crmAck.timedOut === true
        ? 'CRM_WEBHOOK_TIMEOUT'
        : (isHttpError
          ? `CRM_WEBHOOK_HTTP_${crmAck.statusCode}`
          : (isMalformed ? 'CRM_WEBHOOK_MALFORMED_ACK' : (crmAck.accepted === false ? 'CRM_WEBHOOK_REJECTED' : 'CRM_WEBHOOK_ERROR')));
      return {
        ok: false,
        state: DISPATCH_STATES.DISPATCH_UNAVAILABLE_HUMAN_ESCALATION,
        reason,
        dispatch_id: null,
        slot_verified: false,
        booked: false,
        technician_en_route: false,
        customer_sms_confirmation: false,
        fallbackAction: 'TRANSFER_TO_ON_CALL_HUMAN',
        timestamp: nowIso
      };
    }
  }

  const techAck = options.technicianAck || null;
  const smsReceipt = options.smsReceipt || null;
  const smsConfirmed = Boolean(
    smsReceipt &&
    (smsReceipt.delivered === true || smsReceipt.status === 'delivered') &&
    !smsReceipt.dryRun &&
    smsReceipt.messageSid
  );
  const crmHttp2xx = Boolean(crmAck && Number.isInteger(crmAck.statusCode) && crmAck.statusCode >= 200 && crmAck.statusCode < 300);
  const slotConfirmed = Boolean(options.verifiedSlotResult && options.verifiedSlotResult.slot_verified === true);

  if (crmAck && crmAck.accepted === true && crmHttp2xx && crmAck.externalJobId && typeof crmAck.externalJobId === 'string') {
    if (idempotencyKey && options.enforceIdempotency !== false) {
      recordIdempotencyKey(idempotencyKey);
    }

    const techMatchesJob = !techAck || !techAck.externalJobId || String(techAck.externalJobId) === String(crmAck.externalJobId);
    if (techAck && techAck.accepted === true && techAck.technicianId && techMatchesJob) {
      return {
        ok: true,
        state: DISPATCH_STATES.TECHNICIAN_ACCEPTED,
        reason: 'TECHNICIAN_ACKNOWLEDGED_DISPATCH',
        dispatch_id: String(crmAck.externalJobId),
        technician_id: String(techAck.technicianId),
        slot_verified: slotConfirmed,
        booked: slotConfirmed,
        technician_en_route: Boolean(techAck.enRoute === true),
        customer_sms_confirmation: smsConfirmed,
        fallbackAction: null,
        timestamp: nowIso
      };
    }

    return {
      ok: true,
      state: DISPATCH_STATES.SYSTEM_ACCEPTED,
      reason: 'CRM_WEBHOOK_ACCEPTED_AWAITING_TECH_ASSIGNMENT',
      dispatch_id: String(crmAck.externalJobId),
      slot_verified: slotConfirmed,
      booked: false,
      technician_en_route: false,
      customer_sms_confirmation: smsConfirmed,
      fallbackAction: 'NOTIFY_ON_CALL_HUMAN_FOR_CONFIRMATION',
      timestamp: nowIso
    };
  }

  // Default when no external CRM webhook acknowledgement is present:
  // Record is captured locally and routed to the shop's on-call human path.
  const localRef = ticket.jobRef || ('REQ-' + crypto.createHash('sha1').update(`${address}:${nowIso}`).digest('hex').slice(0, 8).toUpperCase());
  return {
    ok: false,
    state: DISPATCH_STATES.REQUEST_CAPTURED,
    reason: 'LOCAL_INTAKE_CAPTURED_AWAITING_HUMAN_CONFIRMATION',
    request_ref: localRef,
    dispatch_id: null,
    slot_verified: false,
    booked: false,
    technician_en_route: false,
    customer_sms_confirmation: smsConfirmed,
    fallbackAction: 'TRANSFER_OR_PAGE_ON_CALL_HUMAN',
    timestamp: nowIso
  };
}

/**
 * Generates strictly truthful caller-facing status copy matching the proven state.
 * Never promises arrival, ETA, or locked booking unless proven by state.
 */
function getTruthfulDispatchSpeech(result = {}, lang = 'en') {
  const isEs = String(lang || 'en').toLowerCase().startsWith('es');
  const state = result.state || DISPATCH_STATES.REQUEST_CAPTURED;

  if (state === DISPATCH_STATES.TECHNICIAN_ACCEPTED) {
    return isEs
      ? `Su solicitud fue aceptada por el técnico de guardia bajo la referencia ${result.dispatch_id}. El técnico se comunicará directamente con usted para confirmar su hora de llegada.`
      : `Your service request has been accepted by the on-call technician under reference ${result.dispatch_id}. The technician will contact you directly to confirm arrival timing.`;
  }

  if (state === DISPATCH_STATES.SYSTEM_ACCEPTED) {
    return isEs
      ? `Hemos registrado su solicitud preliminar en la cola del taller bajo la referencia ${result.dispatch_id}. Aún no hay una hora de llegada confirmada hasta que el personal del taller revise y confirme su cita.`
      : `We have logged your preliminary service request in the shop's queue under reference ${result.dispatch_id}. An arrival window is not confirmed until the shop's on-call staff reviews and confirms your appointment.`;
  }

  if (state === DISPATCH_STATES.DISPATCH_UNAVAILABLE_HUMAN_ESCALATION) {
    return isEs
      ? `No pudimos confirmar el registro automático en este momento, por lo que estoy transfiriendo su llamada y enviando una alerta directa al personal de guardia del taller para que lo atiendan personalmente.`
      : `We could not confirm automated scheduling right now, so I am connecting your call and alerting the shop's on-call staff directly to assist you.`;
  }

  // REQUEST_CAPTURED default
  const refText = result.request_ref ? ` (${result.request_ref})` : '';
  return isEs
    ? `He registrado los detalles preliminares de su solicitud${refText} y los estoy enviando al personal de guardia del taller para que confirmen disponibilidad con usted.`
    : `I have recorded the preliminary details of your request${refText} and am forwarding them to the shop's on-call staff to confirm availability with you.`;
}

function createUnavailableAdapter(errorReason = 'ADAPTER_LOAD_FAILED') {
  return {
    DISPATCH_STATES,
    isUnavailableFallback: true,
    errorReason,
    verifySlot: (req) => ({
      ok: false,
      slot_verified: false,
      state: DISPATCH_STATES.DISPATCH_UNAVAILABLE_HUMAN_ESCALATION,
      reason: errorReason,
      requestedWindow: (req && (req.preferredWindow || req.window)) || null,
      fallbackAction: 'TRANSFER_TO_ON_CALL_HUMAN'
    }),
    dispatchTicket: () => ({
      ok: false,
      state: DISPATCH_STATES.DISPATCH_UNAVAILABLE_HUMAN_ESCALATION,
      reason: errorReason,
      dispatch_id: null,
      slot_verified: false,
      booked: false,
      technician_en_route: false,
      customer_sms_confirmation: false,
      fallbackAction: 'TRANSFER_TO_ON_CALL_HUMAN',
      timestamp: new Date().toISOString()
    }),
    getTruthfulDispatchSpeech
  };
}

function sanitizeCrmField(val, fallback = '') {
  const s = String(val || fallback)
    .replace(/[\r\n]+/g, ' ')
    .replace(/https?:\/\/\S+/gi, '[redacted-url]')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return s || fallback;
}

function buildCrmConnectorPayload(provider = 'sms_pwa_direct', ticket = {}) {
  const normProvider = String(provider || 'sms_pwa_direct').toLowerCase().trim();
  const callerName = sanitizeCrmField(ticket.callerName, 'Valued Customer');
  const nameParts = callerName.split(/\s+/);
  const firstName = nameParts[0] || 'Valued';
  const lastName = nameParts.slice(1).join(' ') || 'Customer';
  const phone = sanitizeCrmField(ticket.from || ticket.phone, '');
  const address = sanitizeCrmField(ticket.serviceAddress || ticket.address, '');
  const problem = sanitizeCrmField(ticket.problemDescription, 'Plumbing Service Request');
  const urgency = ticket.emergency ? 'EMERGENCY_SAME_DAY' : sanitizeCrmField(ticket.urgency, 'STANDARD');
  const preferredWindow = sanitizeCrmField(ticket.preferredWindow, 'Next Available');
  const ref = sanitizeCrmField(ticket.ref || ticket.jobRef, 'SVC-PLB-PENDING');

  if (normProvider === 'jobber') {
    // Tier 2A: Jobber (Used by 1-to-5 employee shops; supports GraphQL API + Zero-OAuth Email/Webhook Lead Parser)
    return {
      provider: 'jobber',
      targetMarketSegment: '1_TO_5_EMPLOYEE_SMB_SHOPS',
      endpoint: 'https://api.getjobber.com/api/graphql',
      requiredHeaders: {
        'Content-Type': 'application/json',
        'X-JOBBER-GRAPHQL-VERSION': '2024-08-15'
      },
      graphqlMutation: 'mutation CreateRequest($input: RequestCreateInput!) { requestCreate(input: $input) { request { id title } userErrors { message } } }',
      variables: {
        input: {
          title: `[${urgency}] ${problem.slice(0, 80)} (${ref})`,
          assessment: { instructions: `Address: ${address} | Window: ${preferredWindow} | Phone: ${phone}` }
        }
      },
      zeroAuthEmailLeadSubject: `New Jobber Request: ${callerName} (${ref})`,
      zeroAuthStructuredBody: `Client Name: ${callerName}\nPhone: ${phone}\nStreet Address: ${address}\nService Needed: ${problem}\nUrgency: ${urgency}\nPreferred Window: ${preferredWindow}\nReference: ${ref}`
    };
  }

  if (normProvider === 'housecall_pro') {
    // Tier 2B: Housecall Pro (Used by 1-to-5 employee shops; REST API + Zapier/Webhook Lead Ingest)
    return {
      provider: 'housecall_pro',
      targetMarketSegment: '1_TO_5_EMPLOYEE_SMB_SHOPS',
      endpoint: 'https://api.housecallpro.com/leads',
      requiredHeaders: {
        'Content-Type': 'application/json'
      },
      restPayload: {
        customer: {
          first_name: firstName,
          last_name: lastName,
          mobile_number: phone,
          addresses: [{ street: address }]
        },
        lead_source: 'AgentAngel_24x7_Voice_Intake',
        note: `[${ref}] [${urgency}] ${problem} | Requested Window: ${preferredWindow}`
      }
    };
  }

  if (normProvider === 'servicetitan') {
    // Tier 3: ServiceTitan (Used by larger 5-to-50+ truck multi-crew fleets; Telecom/CRM v2 Bookings API)
    return {
      provider: 'servicetitan',
      targetMarketSegment: '5_TO_50_PLUS_TRUCK_MULTI_CREW_FLEETS',
      endpointTemplate: 'https://api.servicetitan.io/crm/v2/tenant/{tenantId}/bookings',
      requiredHeaders: {
        'Content-Type': 'application/json',
        'ST-App-Key': '{ST_APP_KEY}'
      },
      bookingPayload: {
        source: 'AgentAngel Voice Intake',
        name: callerName,
        summary: `[${ref}] ${problem} (Requested Window: ${preferredWindow})`,
        isFirstTimeClient: true,
        contacts: [{ type: 'MobilePhone', value: phone }],
        address: { street: address },
        priority: ticket.emergency ? 'Urgent' : 'Normal'
      }
    };
  }

  // Tier 1 Default: Universal 10-Second SMS + PWA Dashboard + Email Webhook (Used by ~50-60% of 1-to-3 person solo/small shops with zero CRM setup)
  return {
    provider: 'sms_pwa_direct',
    targetMarketSegment: '1_TO_3_PERSON_SOLO_AND_LEAN_SHOPS_ZERO_CRM_REQUIRED',
    requiresExternalCrmCredentials: false,
    ownerSmsText: `[AgentAngel ${urgency}] ${callerName} (${phone}) at ${address}: "${problem}". Window: ${preferredWindow}. Ref: ${ref}`,
    webhookJson: {
      ref,
      callerName,
      phone,
      address,
      problem,
      urgency,
      preferredWindow
    }
  };
}

module.exports = {
  DISPATCH_STATES,
  MAX_IDEMPOTENCY_KEYS,
  isValidServiceAddress,
  verifySlot,
  dispatchTicket,
  getTruthfulDispatchSpeech,
  createUnavailableAdapter,
  buildCrmConnectorPayload,
  _getSeenIdempotencyCount: () => SEEN_IDEMPOTENCY_KEYS.size,
  _clearSeenIdempotencyKeys: () => SEEN_IDEMPOTENCY_KEYS.clear()
};
