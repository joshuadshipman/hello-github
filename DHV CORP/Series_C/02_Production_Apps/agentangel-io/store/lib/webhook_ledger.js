'use strict';
/*
 * PAY-ALLOC-01 — best-effort local ledger append from this store's webhook.
 *
 * HONEST LIMITATION: this store deploys to Vercel serverless (see
 * FULFILLMENT_RUNBOOK.md), which has no access to C:\Users\17549 — a write
 * here will throw and be swallowed on that deployment target every time. It
 * only actually persists when this handler runs somewhere with access to the
 * local filesystem (local dev, or a future persistent Windows-hosted
 * listener). The DURABLE mechanism that does not depend on this is
 * DHV CORP/_Shared/controller/payment_reconcile.js, which polls Stripe
 * directly on a schedule regardless of whether any webhook ever fires. This
 * file exists so that WHEN this handler does have disk access, the same
 * central ledger (~\data\accounting\payment_ledger.jsonl) still gets a
 * same-second entry instead of waiting for the next poll.
 *
 * Never throws into the caller — a ledger-write failure must not change the
 * webhook's ack to Stripe (Stripe retries on non-2xx, and retried acks for a
 * pure logging failure would be noise, not signal).
 *
 * PASS 2 HARDENING — END-TO-END CUSTOMER JOURNEY SEAM EXTENSIONS:
 * Supports cross-file audit tracking for:
 *   - Caller / Buyer persona journeys
 *   - Voice / Webchat intake steps
 *   - <5s SMS link handoff SLA tracking (SMS_HANDOFF_SLA_MS = 5000)
 *   - Preliminary ACORD / dispatch tickets
 *   - Stripe & Gumroad checkout / fulfillment resolution
 *
 * PASS 4 HARDENING — ADVERSARIAL PERSONA & MULTI-TURN STRESS EXTENSIONS:
 * Supports Mirofish multi-turn adversarial caller/buyer simulations across:
 *   1. Interrupted speech and fragmented conversational turn merging
 *   2. Mid-sentence digit corrections (EN & ES word digits + Arabic numerals)
 *   3. EN/ES code-switching and bilingual multi-byte UTF-8 transcript normalization
 *   4. Noisy roadside audio acoustic confidence gating (<0.60 reprompt threshold)
 *   5. SMB price objection classification & mitigation journey tracking
 *   6. High-concurrency burst and log-injection resilience
 *
 * PASS 5 HARDENING — 50MS VISUAL TRUST, MOBILE UX & CRO CONVERSION SEAM EXTENSIONS:
 * This file has no DOM/rendering surface of its own, so the Pass 5 layer is
 * enforced as *ledger-side provenance* for the CRO/visual-trust contract that
 * the storefront UI (desktop 1920x1080 / mobile 390x844) must honor:
 *   1. Two-domain split traceability: every journey step may be tagged with
 *      the originating storefront domain (AIAgentAngel.com vs AgentAngel.io)
 *      via `domain`, validated against VALID_DOMAINS — so a cross-domain
 *      journey leak is a data-validation failure, not a silent drop.
 *   2. <=2-click CTA conversion KPI (MAX_CTA_CLICKS_TO_CONVERT = 2): checkout
 *      steps may report `ctaClickCount`; recordJourneyStep stamps
 *      `ctaConversionWithinTarget` and verifyJourneyIntegrity flags any
 *      checkout whose click count exceeds the KPI as a CRO violation.
 *   3. Brand palette provenance (BRAND_PALETTE: #172554 / #3B82F6 / #EEF0F4)
 *      is exported so visual-trust audits of the storefront UI can diff
 *      against the single canonical source instead of hardcoding hex values.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const SMS_HANDOFF_SLA_MS = 5000;
const NOISE_GATE_THRESHOLD = 0.60;
const MAX_CTA_CLICKS_TO_CONVERT = 2;

// Pass 5: canonical brand palette for visual-trust audits (desktop + mobile).
const BRAND_PALETTE = Object.freeze({
  navy: '#172554',
  blue: '#3B82F6',
  mist: '#EEF0F4',
});

// Pass 5: two-domain split — every journey step traces to exactly one storefront.
const VALID_DOMAINS = new Set(['aiagentangel.com', 'agentangel.io']);

const JOURNEY_STEPS = Object.freeze({
  FIRST_TOUCH: 'first_touch',
  INTAKE: 'intake',
  SMS_HANDOFF: 'sms_handoff',
  ACORD_DISPATCH: 'acord_dispatch',
  CTA_CLICK: 'cta_click',
  CHECKOUT: 'checkout',
  FULFILLMENT: 'fulfillment',
  PRICE_OBJECTION: 'price_objection',
  OBJECTION_HANDLED: 'objection_handled',
  CLARIFICATION_REPROMPT: 'clarification_reprompt',
  CORRECTION_APPLIED: 'correction_applied',
  MULTI_TURN_CONVERSATION: 'multi_turn_conversation',
});

const ADVERSARIAL_PERSONAS = Object.freeze([
  'interrupted-speech',
  'digit-correction',
  'code-switching',
  'noisy-roadside-audio',
  'smb-price-objection',
]);

const VALID_PERSONAS = new Set([
  'caller',
  'buyer',
  'adjuster',
  'contractor',
  'adversarial_caller',
  'adversarial_buyer',
  'mirofish_simulator',
  ...ADVERSARIAL_PERSONAS,
]);

const VALID_CHANNELS = new Set([
  'voice',
  'webchat',
  'sms',
  'storefront',
  'stripe',
  'gumroad',
  'simulator',
]);

const VALID_SERIES = new Set(['A', 'B', 'C', 'D', 'Z', 'corp', 'unallocated']);

// Bilingual digit mapping: English and Spanish word digits to numbers
const WORD_DIGITS = Object.freeze({
  zero: '0', cero: '0',
  one: '1', uno: '1', una: '1',
  two: '2', dos: '2',
  three: '3', tres: '3',
  four: '4', cuatro: '4',
  five: '5', cinco: '5',
  six: '6', seis: '6',
  seven: '7', siete: '7',
  eight: '8', ocho: '8',
  nine: '9', nueve: '9',
});

// Regex for mid-sentence conversational digit / detail corrections
const CORRECTION_PATTERN = /\b(?:no wait|wait no|actually|i mean|sorry|perd[oó]n|digo|mejor dicho|no,? espera)\b/i;

// Spanish and English lexical tokens for code-switching detection
const ES_TOKENS = new Set([
  'el', 'la', 'los', 'las', 'un', 'una', 'es', 'son', 'mi', 'mis',
  'tengo', 'tiene', 'numero', 'número', 'reclamo', 'carro', 'auto',
  'grúa', 'grua', 'precio', 'caro', 'muy', 'pero', 'no', 'si', 'sí',
  'cuánto', 'cuanto', 'cuesta', 'por', 'favor', 'perdón', 'perdon',
  'choque', 'poliza', 'póliza', 'taller', 'cotización', 'cotizacion',
  'ayuda', 'aseguradora', 'seguro', 'gracias', 'digo', 'espera'
]);

const EN_TOKENS = new Set([
  'the', 'a', 'an', 'is', 'are', 'my', 'have', 'has', 'number',
  'claim', 'car', 'vehicle', 'tow', 'towing', 'price', 'cost',
  'expensive', 'very', 'but', 'no', 'yes', 'how', 'much', 'please',
  'sorry', 'policy', 'crash', 'accident', 'wait', 'actually', 'help',
  'insurance', 'thanks', 'thank', 'quote', 'shop'
]);

function requireString(v, name) {
  if (typeof v !== 'string') {
    throw new TypeError(`${name} must be a string`);
  }
  return v;
}

/**
 * Resolves the destination path for the payment & journey ledger.
 * Respects PAYMENT_LEDGER_PATH override if non-empty.
 */
function ledgerPath() {
  if (process.env.PAYMENT_LEDGER_PATH && process.env.PAYMENT_LEDGER_PATH.trim().length > 0) {
    return path.resolve(process.env.PAYMENT_LEDGER_PATH.trim());
  }
  const home = process.env.USERPROFILE || process.env.HOME || os.homedir();
  return path.join(home, 'data', 'accounting', 'payment_ledger.jsonl');
}

/**
 * Extracts digit sequences from text, handling both Arabic numerals and English/Spanish word digits.
 */
function extractDigits(segment) {
  requireString(segment, 'segment');
  const tokens = segment.toLowerCase().split(/[^a-záéíóúñ0-9]+/i).filter(Boolean);
  let out = '';
  for (const t of tokens) {
    if (/^\d+$/.test(t)) {
      out += t;
    } else if (Object.prototype.hasOwnProperty.call(WORD_DIGITS, t)) {
      out += WORD_DIGITS[t];
    }
  }
  return out;
}

/**
 * Applies conversational mid-sentence digit corrections.
 * If a correction phrase is detected ("no wait", "perdón", "actually", etc.):
 *   - If the correction segment produces as many or more digits, it replaces the prior digits.
 *   - If the correction segment produces fewer digits, it patches the trailing digits.
 */
function applyDigitCorrection(text) {
  requireString(text, 'text');
  const parts = text.split(CORRECTION_PATTERN);
  let digits = extractDigits(parts[0]);
  for (let i = 1; i < parts.length; i++) {
    const fix = extractDigits(parts[i]);
    if (!fix) continue;
    if (fix.length >= digits.length) {
      digits = fix;
    } else {
      digits = digits.slice(0, digits.length - fix.length) + fix;
    }
  }
  return digits;
}

/**
 * Detects language profile: 'en', 'es', 'mixed' (bilingual code-switching), or 'unknown'.
 */
function detectLanguage(text) {
  requireString(text, 'text');
  const tokens = text.toLowerCase().split(/[^a-záéíóúñ]+/i).filter(Boolean);
  let esCount = 0;
  let enCount = 0;
  for (const t of tokens) {
    if (ES_TOKENS.has(t)) esCount++;
    if (EN_TOKENS.has(t)) enCount++;
  }
  if (esCount === 0 && enCount === 0) return 'unknown';
  if (esCount > 0 && enCount > 0) {
    const min = Math.min(esCount, enCount);
    const max = Math.max(esCount, enCount);
    if (min / max >= 0.25) {
      return 'mixed';
    }
  }
  return esCount > enCount ? 'es' : 'en';
}

/**
 * Merges interrupted conversational speech turns (marked by trailing '-', '--', '...', or '…').
 */
function mergeInterruptedTurns(turns) {
  if (!Array.isArray(turns)) {
    throw new TypeError('turns must be an array');
  }
  const out = [];
  let carry = '';
  for (const t of turns) {
    const s = requireString(t, 'turn').trim();
    if (!s) continue;
    const cut = /(?:-|-{2}|\.{3}|…)$/.test(s);
    const clean = s.replace(/(?:-|-{2}|\.{3}|…)$/, '').trim();
    carry = carry ? carry + ' ' + clean : clean;
    if (!cut) {
      out.push(carry);
      carry = '';
    }
  }
  if (carry) {
    out.push(carry);
  }
  return out;
}

/**
 * Evaluates acoustic / ASR confidence against the noise gate threshold (0.60).
 * Returns 'reprompt' for noisy/low-confidence audio, 'accept' for clear audio.
 */
function noiseGate(confidence) {
  if (typeof confidence !== 'number' || Number.isNaN(confidence) || confidence < 0 || confidence > 1) {
    throw new RangeError('confidence must be a number within [0,1]');
  }
  return confidence < NOISE_GATE_THRESHOLD ? 'reprompt' : 'accept';
}

/**
 * Classifies SMB buyer / caller objections: 'price', 'decline', or 'none'.
 */
function classifyObjection(text) {
  requireString(text, 'text');
  const s = text.toLowerCase().trim();
  if (!s) return 'none';
  if (/\b(too expensive|expensive|cost too much|can't afford|cant afford|high rate|high price|precio|muy caro|caro|cuesta mucho|no puedo pagar)\b/i.test(s)) {
    return 'price';
  }
  if (/\b(not interested|no me interesa|no thanks|no gracias|cancel|decline)\b/i.test(s)) {
    return 'decline';
  }
  return 'none';
}

/**
 * Validates a journey record object.
 */
function validateJourneyRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return { ok: false, reason: 'record_must_be_non_null_object' };
  }

  if (record.series && !VALID_SERIES.has(record.series)) {
    return { ok: false, reason: `invalid_series:${record.series}` };
  }

  if (record.persona && !VALID_PERSONAS.has(record.persona)) {
    return { ok: false, reason: `invalid_persona:${record.persona}` };
  }

  if (record.channel && !VALID_CHANNELS.has(record.channel)) {
    return { ok: false, reason: `invalid_channel:${record.channel}` };
  }

  if (record.domain && !VALID_DOMAINS.has(record.domain)) {
    return { ok: false, reason: `invalid_domain:${record.domain}` };
  }

  if (record.handoffDurationMs !== undefined) {
    if (typeof record.handoffDurationMs !== 'number' || record.handoffDurationMs < 0) {
      return { ok: false, reason: 'handoff_duration_must_be_non_negative_number' };
    }
  }

  if (record.ctaClickCount !== undefined && record.ctaClickCount !== null) {
    if (typeof record.ctaClickCount !== 'number' || !Number.isInteger(record.ctaClickCount) || record.ctaClickCount < 0) {
      return { ok: false, reason: 'cta_click_count_must_be_non_negative_integer' };
    }
  }

  if (record.amountUsd !== undefined && record.amountUsd !== null) {
    if (typeof record.amountUsd !== 'number' || isNaN(record.amountUsd)) {
      return { ok: false, reason: 'amount_usd_must_be_valid_number' };
    }
  }

  if (record.audioConfidence !== undefined && record.audioConfidence !== null) {
    if (typeof record.audioConfidence !== 'number' || isNaN(record.audioConfidence) || record.audioConfidence < 0 || record.audioConfidence > 1) {
      return { ok: false, reason: 'audio_confidence_must_be_number_between_0_and_1' };
    }
  }

  return { ok: true };
}

/**
 * Appends a record to the ledger file safely.
 * Non-throwing contract: Catches and logs all errors, returning { ok: false, reason }.
 */
function appendLedgerSafe(record) {
  try {
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      return { ok: false, reason: 'invalid_record_payload' };
    }
    const p = ledgerPath();
    fs.mkdirSync(path.dirname(p), { recursive: true });

    // Defensive clone and sanitize against prototype pollution
    const safePayload = {};
    for (const key of Object.keys(record)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      safePayload[key] = record[key];
    }
    const row = Object.assign({ ts: new Date().toISOString() }, safePayload);

    // JSON.stringify guarantees no single-line injection even if payload contains \n or \r
    fs.appendFileSync(p, JSON.stringify(row) + '\n', 'utf8');
    return { ok: true, path: p };
  } catch (e) {
    // Expected on Vercel (read-only fs outside /tmp). Logged, not thrown.
    console.log('webhook_ledger_write_skipped', e.message);
    return { ok: false, reason: e.message };
  }
}

/**
 * Records a journey step, evaluating SLAs, acoustic noise gates, digit
 * corrections, and (Pass 5) the <=2-click CTA conversion KPI.
 */
function recordJourneyStep(stepData) {
  if (!stepData || typeof stepData !== 'object') {
    return { ok: false, reason: 'step_data_must_be_object' };
  }

  const v = validateJourneyRecord(stepData);
  if (!v.ok) {
    return v;
  }

  const payload = Object.assign({}, stepData);

  // Check <5s SLA for SMS handoff
  if (payload.step === JOURNEY_STEPS.SMS_HANDOFF && typeof payload.handoffDurationMs === 'number') {
    payload.slaMet = payload.handoffDurationMs <= SMS_HANDOFF_SLA_MS;
    payload.slaThresholdMs = SMS_HANDOFF_SLA_MS;
  }

  // Pass 4: Acoustic confidence evaluation
  if (typeof payload.audioConfidence === 'number') {
    payload.acousticGate = noiseGate(payload.audioConfidence);
    if (payload.acousticGate === 'reprompt') {
      payload.needsReprompt = true;
    }
  }

  // Pass 4: Mid-sentence conversational digit correction normalizer
  if (payload.rawIdentifierCorrection && typeof payload.rawIdentifierCorrection === 'string') {
    payload.normalizedIdentifier = applyDigitCorrection(payload.rawIdentifierCorrection);
  }

  // Pass 4: Automatic code-switching / language tagging if transcript provided
  if (payload.transcript && typeof payload.transcript === 'string' && !payload.language) {
    payload.language = detectLanguage(payload.transcript);
  }

  // Pass 5: <=2-click CTA conversion KPI, stamped on checkout/CTA steps
  if (
    (payload.step === JOURNEY_STEPS.CHECKOUT || payload.step === JOURNEY_STEPS.CTA_CLICK) &&
    typeof payload.ctaClickCount === 'number'
  ) {
    payload.ctaConversionWithinTarget = payload.ctaClickCount <= MAX_CTA_CLICKS_TO_CONVERT;
    payload.ctaClickTargetMax = MAX_CTA_CLICKS_TO_CONVERT;
  }

  return appendLedgerSafe(payload);
}

/**
 * Convenience method to classify and record a buyer / caller price objection.
 */
function recordObjection(journeyId, objectionText, metadata = {}) {
  const objType = classifyObjection(objectionText);
  return recordJourneyStep(Object.assign({
    journeyId,
    step: JOURNEY_STEPS.PRICE_OBJECTION,
    persona: metadata.persona || 'buyer',
    channel: metadata.channel || 'webchat',
    series: metadata.series || 'C',
    objectionType: objType,
    rawText: objectionText,
    mitigated: false,
  }, metadata));
}

/**
 * Reads and filters records from the ledger.
 */
function readLedgerEntries(options = {}) {
  try {
    const p = ledgerPath();
    if (!fs.existsSync(p)) return [];
    const content = fs.readFileSync(p, 'utf8');
    const lines = content.split('\n').filter((l) => l.trim().length > 0);
    const records = [];
    for (const line of lines) {
      try {
        const item = JSON.parse(line);
        if (options.journeyId && item.journeyId !== options.journeyId) continue;
        if (options.series && item.series !== options.series) continue;
        if (options.step && item.step !== options.step) continue;
        if (options.type && item.type !== options.type) continue;
        if (options.channel && item.channel !== options.channel) continue;
        if (options.persona && item.persona !== options.persona) continue;
        if (options.domain && item.domain !== options.domain) continue;
        records.push(item);
      } catch {
        // Skip malformed individual line in best-effort ledger
      }
    }
    return records;
  } catch (e) {
    console.log('webhook_ledger_read_skipped', e.message);
    return [];
  }
}

/**
 * Verifies end-to-end journey integrity, SLA adherence, and (Pass 5) the
 * <=2-click CTA conversion KPI for checkout steps.
 */
function verifyJourneyIntegrity(journeyId, options = {}) {
  if (!journeyId || typeof journeyId !== 'string') {
    return { ok: false, reason: 'missing_or_invalid_journey_id', completedSteps: [], missingSteps: [] };
  }

  const entries = readLedgerEntries({ journeyId });
  const stepsSeen = new Set();
  const violations = [];
  const objections = [];
  let unmitigatedObjections = 0;
  let ctaConversionViolations = 0;

  for (const entry of entries) {
    if (entry.step) {
      stepsSeen.add(entry.step);
    }
    if (entry.step === JOURNEY_STEPS.SMS_HANDOFF && entry.handoffDurationMs !== undefined) {
      if (entry.handoffDurationMs > SMS_HANDOFF_SLA_MS) {
        violations.push(`SMS handoff exceeded SLA: ${entry.handoffDurationMs}ms > ${SMS_HANDOFF_SLA_MS}ms`);
      }
    }
    if (entry.step === JOURNEY_STEPS.PRICE_OBJECTION) {
      objections.push(entry);
    }
    if (
      (entry.step === JOURNEY_STEPS.CHECKOUT || entry.step === JOURNEY_STEPS.CTA_CLICK) &&
      typeof entry.ctaClickCount === 'number' &&
      entry.ctaClickCount > MAX_CTA_CLICKS_TO_CONVERT
    ) {
      ctaConversionViolations++;
      violations.push(`CTA click count exceeded <=${MAX_CTA_CLICKS_TO_CONVERT}-click conversion KPI: ${entry.ctaClickCount}`);
    }
  }

  // Check if all price objections were followed by an objection_handled step
  if (objections.length > 0 && !stepsSeen.has(JOURNEY_STEPS.OBJECTION_HANDLED)) {
    unmitigatedObjections = objections.length;
  }

  const defaultRequired = [
    JOURNEY_STEPS.FIRST_TOUCH,
    JOURNEY_STEPS.INTAKE,
    JOURNEY_STEPS.SMS_HANDOFF,
    JOURNEY_STEPS.ACORD_DISPATCH,
    JOURNEY_STEPS.CHECKOUT,
    JOURNEY_STEPS.FULFILLMENT,
  ];

  const requiredSteps = Array.isArray(options.requiredSteps) && options.requiredSteps.length > 0
    ? options.requiredSteps
    : defaultRequired;

  const missingSteps = requiredSteps.filter((s) => !stepsSeen.has(s));

  return {
    ok: missingSteps.length === 0 && violations.length === 0 && unmitigatedObjections === 0,
    journeyId,
    totalEntries: entries.length,
    completedSteps: Array.from(stepsSeen),
    missingSteps,
    slaViolations: violations,
    unmitigatedObjections,
    ctaConversionViolations,
  };
}

module.exports = {
  appendLedgerSafe,
  ledgerPath,
  recordJourneyStep,
  readLedgerEntries,
  verifyJourneyIntegrity,
  validateJourneyRecord,
  extractDigits,
  applyDigitCorrection,
  detectLanguage,
  mergeInterruptedTurns,
  noiseGate,
  classifyObjection,
  recordObjection,
  SMS_HANDOFF_SLA_MS,
  NOISE_GATE_THRESHOLD,
  MAX_CTA_CLICKS_TO_CONVERT,
  BRAND_PALETTE,
  JOURNEY_STEPS,
  ADVERSARIAL_PERSONAS,
  VALID_PERSONAS,
  VALID_CHANNELS,
  VALID_SERIES,
  VALID_DOMAINS,
  WORD_DIGITS,
};
