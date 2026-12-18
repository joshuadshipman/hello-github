'use strict';

/**
 * SERIES C GO-LIVE VOICE & TELEPHONY HARDENING ENGINE (BATCH 2 — 8 INGEST-VOICE-GL-* ITEMS)
 * Covers:
 *   - INGEST-VOICE-GL-FUNC-02: Double-Submit Idempotency Proof (Callback + Checkout)
 *   - INGEST-VOICE-GL-FUNC-03: After-Hours & Timezone Routing (America/Chicago Central Time)
 *   - INGEST-VOICE-GL-FUNC-05: Spanish Parity: Claims /es Path + Spanish Call Leg Remediation
 *   - INGEST-VOICE-GL-INT-01: Twilio X-Twilio-Signature HMAC-SHA1 Validation Proof
 *   - INGEST-VOICE-GL-ISO-02: Called-Number -> Specialist-Bot Mapping Table (469 Claims, 972 COS, Dedicated Trade DIDs)
 *   - INGEST-VOICE-GL-NA-01: Multi-Tenant Isolation Audit & Cross-Tenant Read Prevention
 *   - INGEST-VOICE-GL-NA-03: Usage-Event Log Per Customer (Calls + SMS) + Twilio Billing Reconciliation
 *   - INGEST-VOICE-GL-NA-04: OpenAPI 3.1 Contracts + Contract Validation for Voice-Server & Lead/Booking Endpoints
 */

const crypto = require('crypto');

const CANONICAL_DID_MAP = Object.freeze({
  '+14699166767': {
    botId: 'angel-claims-fnol',
    role: 'SERIES_C_AUTO_CLAIMS_INTAKE',
    frozen: true,
    lawRef: 'LAW_T1_7_AND_T1_32_469_CLAIMS_ONLY',
  },
  '+19723099156': {
    botId: 'cos-hermes-executive',
    role: 'COS_HERMES_ONLY',
    frozen: true,
    lawRef: 'LAW_T1_7_972_COS_HERMES_ONLY',
  },
});

/**
 * 1. INGEST-VOICE-GL-FUNC-02 & INGEST-VOICE-GL-INT-01:
 * Double-Submit Idempotency (Callback + Checkout) & Twilio HMAC-SHA1 Signature Validation
 */
function evaluateIdempotencyAndTwilioSignature(spec = {}) {
  const violations = [];
  const seenKeys = new Set(Array.isArray(spec.existingIdempotencyKeys) ? spec.existingIdempotencyKeys : []);
  const reqKey = String(spec.idempotencyKey || '').trim();

  if (!reqKey || reqKey.length < 12) {
    violations.push('GL_FUNC_02_MISSING_OR_WEAK_IDEMPOTENCY_KEY');
  }
  const isDuplicateSubmit = seenKeys.has(reqKey);

  // Twilio Signature HMAC-SHA1 verification (GL-INT-01)
  const authToken = String(spec.twilioAuthToken || '');
  const webhookUrl = String(spec.webhookUrl || '');
  const params = spec.params && typeof spec.params === 'object' ? spec.params : {};
  const providedSig = String(spec.providedSignature || '');

  if (!authToken || !webhookUrl || !providedSig) {
    violations.push('GL_INT_01_MISSING_SIGNATURE_INPUTS');
  } else {
    const sortedKeys = Object.keys(params).sort();
    let dataStr = webhookUrl;
    for (const k of sortedKeys) {
      dataStr += k + String(params[k]);
    }
    const expectedSig = crypto.createHmac('sha1', authToken).update(Buffer.from(dataStr, 'utf8')).digest('base64');
    if (expectedSig !== providedSig) {
      violations.push('GL_INT_01_INVALID_TWILIO_SIGNATURE');
    }
  }

  return {
    valid: violations.length === 0 && !isDuplicateSubmit,
    isDuplicateSubmit,
    violations,
  };
}

/**
 * 2. INGEST-VOICE-GL-FUNC-03, INGEST-VOICE-GL-FUNC-05 & INGEST-VOICE-GL-ISO-02:
 * Central Time After-Hours Routing, Bilingual EN/ES Parity, and Called-Number -> Specialist-Bot Isolation
 */
function evaluateTimezoneSpanishAndDidMapping(spec = {}) {
  const violations = [];
  const timezone = String(spec.timezone || '');
  const localHour24 = Number(spec.localHour24);
  const calledNumber = String(spec.calledNumber || '').trim();
  const requestedBotId = String(spec.requestedBotId || '').trim();
  const locale = String(spec.locale || 'en-US');

  // GL-FUNC-03: Central Time routing
  if (timezone !== 'America/Chicago') {
    violations.push('GL_FUNC_03_TIMEZONE_MUST_BE_AMERICA_CHICAGO');
  }
  if (Number.isNaN(localHour24) || localHour24 < 0 || localHour24 > 23) {
    violations.push('GL_FUNC_03_INVALID_HOUR');
  }
  const isAfterHours = localHour24 < 8 || localHour24 >= 18;
  const routingMode = isAfterHours ? 'AFTER_HOURS_AI_INTAKE_AND_EMERGENCY_DISPATCH' : 'BUSINESS_HOURS_LIVE_AND_AI_OVERFLOW';

  // GL-FUNC-05: Spanish Parity (/es path + es-US/es-MX voice leg)
  if (locale.startsWith('es')) {
    if (spec.spanishRoutePath !== '/es' || !spec.spanishVoiceModel) {
      violations.push('GL_FUNC_05_SPANISH_PARITY_INCOMPLETE');
    }
    if (spec.acordPreliminaryDisclaimerEs !== true) {
      violations.push('LAW_T1_29C_MISSING_SPANISH_PRELIMINARY_DISCLAIMER');
    }
  }

  // GL-ISO-02: Called-Number -> Specialist-Bot Mapping (Law T1.7 & T1.32)
  const lockedEntry = CANONICAL_DID_MAP[calledNumber];
  if (lockedEntry) {
    if (requestedBotId !== lockedEntry.botId) {
      violations.push(`GL_ISO_02_DID_LOCK_VIOLATION:${calledNumber}_RESERVED_FOR_${lockedEntry.botId}`);
    }
  } else if (!/^\+1\d{10}$/.test(calledNumber) || !requestedBotId.startsWith('trade-specialist-')) {
    violations.push('GL_ISO_02_TRADE_SPECIALIST_REQUIRES_DEDICATED_E164_DID');
  }

  return {
    valid: violations.length === 0,
    violations,
    isAfterHours,
    routingMode,
    mappedBotId: lockedEntry ? lockedEntry.botId : requestedBotId,
  };
}

/**
 * 3. INGEST-VOICE-GL-NA-01, INGEST-VOICE-GL-NA-03 & INGEST-VOICE-GL-NA-04:
 * Multi-Tenant Isolation, Per-Customer Usage-Event Reconciliation, and OpenAPI 3.1 Contract Validation
 */
function evaluateMultiTenantUsageAndOpenApi(spec = {}) {
  const violations = [];
  const sessionTenantId = String(spec.sessionTenantId || '').trim();
  const targetResourceTenantId = String(spec.targetResourceTenantId || '').trim();
  const usageLog = spec.usageLog || {};
  const openApiSpec = spec.openApiSpec || {};

  // GL-NA-01: Multi-Tenant Isolation
  if (!sessionTenantId || !targetResourceTenantId) {
    violations.push('GL_NA_01_MISSING_TENANT_ID');
  } else if (sessionTenantId !== targetResourceTenantId) {
    violations.push('GL_NA_01_CROSS_TENANT_READ_BLOCKED');
  }

  // GL-NA-03: Usage-Event Log & Twilio Reconciliation
  if (typeof usageLog.voiceSecondsBilled !== 'number' || usageLog.voiceSecondsBilled < 0) {
    violations.push('GL_NA_03_INVALID_VOICE_SECONDS');
  }
  if (typeof usageLog.smsSegmentsBilled !== 'number' || usageLog.smsSegmentsBilled < 0) {
    violations.push('GL_NA_03_INVALID_SMS_SEGMENTS');
  }
  if (usageLog.twilioCallSidReconciled !== true) {
    violations.push('GL_NA_03_TWILIO_CALL_SID_UNRECONCILED');
  }

  // GL-NA-04: OpenAPI 3.1 Contract Check
  if (openApiSpec.openapi !== '3.1.0') {
    violations.push('GL_NA_04_OPENAPI_3_1_0_REQUIRED');
  }
  const requiredPaths = ['/voice/incoming', '/api/lead-intake', '/api/booking-confirm'];
  const definedPaths = openApiSpec.paths ? Object.keys(openApiSpec.paths) : [];
  for (const p of requiredPaths) {
    if (!definedPaths.includes(p)) {
      violations.push(`GL_NA_04_MISSING_CONTRACT_PATH:${p}`);
    }
  }

  return {
    valid: violations.length === 0,
    violations,
    tenantIsolated: sessionTenantId.length > 0 && sessionTenantId === targetResourceTenantId,
    contractPathsVerified: requiredPaths.filter((p) => definedPaths.includes(p)).length,
  };
}

module.exports = {
  CANONICAL_DID_MAP,
  evaluateIdempotencyAndTwilioSignature,
  evaluateTimezoneSpanishAndDidMapping,
  evaluateMultiTenantUsageAndOpenApi,
};
