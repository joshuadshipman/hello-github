'use strict';

/**
 * PII redaction utility for omnichannel-runtime.
 * Masks personal data in text strings and log objects.
 * Delegates secret redaction to an injected secretRedactDeep function.
 *
 * Pass 7 (COS-FILE-AUDIT-SERIES-C-PII-REDACT-07): adds a deterministic cross-module
 * telemetry contract, non-LLM Jarvis/JEV signal routing for redaction categories, and
 * bilingual EN/ES parity coverage so Spanish-language transcripts/webhooks get the same
 * redaction guarantees as English ones.
 */

// Luhn algorithm for credit/debit card validation
function luhnCheck(numStr) {
  const digits = String(numStr).replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = parseInt(digits.charAt(i), 10);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

// 13 to 19 digits with optional spaces or hyphens between groups
const CARD_CANDIDATE_RE = /\b(?:\d{4}[- ]\d{4}[- ]\d{4}[- ]\d{1,7}|\d{4}[- ]\d{6}[- ]\d{5}|\d{13,19})\b/g;

// Standard US SSN format: 3 digits - 2 digits - 4 digits (with dashes or spaces)
const SSN_RE = /\b\d{3}[- ]\d{2}[- ]\d{4}\b/g;

// Policy-number-like tokens
const POLICY_PREFIX_RE = /\b(?:POL|POLICY|PA|HO|AUTO|CLM|INS)[-#][A-Za-z0-9]{4,16}\b/gi;
// Token must contain a digit, so prose like "Policy effective date" is left alone
const POLICY_KEYWORD_RE = /\b(policy(?:\s*(?:number|no|#))?[:\s#]+)([A-Za-z0-9-]*\d[A-Za-z0-9-]*)\b/gi;
// Spanish equivalent: "poliza"/"póliza" (with or without accent) number tokens
const POLICY_KEYWORD_ES_RE = /\b(p[oó]liza(?:\s*(?:n[uú]mero|no|#))?[:\s#]+)([A-Za-z0-9-]*\d[A-Za-z0-9-]*)\b/gi;

// Simple street address pattern (EN)
const STREET_SUFFIXES = 'Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Court|Ct|Circle|Cir|Way|Parkway|Pkwy|Place|Pl|Terrace|Ter|Trail|Trl|Highway|Hwy';
const ADDRESS_RE = new RegExp(
  `\\b\\d{1,6}\\s+(?:[A-Za-z0-9#.-]+\\s+){1,4}(?:${STREET_SUFFIXES})\\b\\.?(?:,?\\s*(?:Apt|Apartment|Suite|Ste|Unit|#|Room|Fl|Floor)\\.?\\s*[A-Za-z0-9-]+)?`,
  'gi'
);
// Spanish-language street address pattern: prefix + house number (e.g. "Calle Falsa 123")
const STREET_PREFIXES_ES = 'Calle|Avenida|Av|Avda|Carrera|Cra|Boulevard|Blvd|Camino|Paseo';
const ADDRESS_ES_RE = new RegExp(
  `\\b(?:${STREET_PREFIXES_ES})\\.?\\s+(?:[A-Za-zÁÉÍÓÚÑáéíóúñ0-9#.-]+\\s+){0,4}\\d{1,6}\\b(?:,?\\s*(?:Apto|Apartamento|Suite|Unidad|#|Piso)\\.?\\s*[A-Za-z0-9-]+)?`,
  'gi'
);

// Phone numbers (US/Intl), excluding dates YYYY-MM-DD or amounts
const PHONE_RE = /(?:\+1\d{10}\b|\b1[2-9]\d{9}\b|\b[2-9]\d{9}\b|(?:\+?1[-.\s]?)?\(?[2-9]\d{2}\)?[-.\s]\d{3}[-.\s]\d{4}\b|\+\d{1,3}[-.\s]\d{2,4}[-.\s]\d{3,4}[-.\s]\d{3,4}\b)/g;

/**
 * Mask PII in a string: emails, cards (Luhn-checked), SSN, policies, addresses, phones.
 * Preserves dates and currency amounts without over-redaction. Covers both EN and ES
 * surface forms (policy/poliza keyword labels, EN/ES street-address shapes).
 */
function redactText(text) {
  if (typeof text !== 'string' || !text) return text;

  let out = text;

  // 1. Emails
  out = out.replace(EMAIL_RE, '[EMAIL:***]');

  // 2. Card numbers (Luhn checked)
  out = out.replace(CARD_CANDIDATE_RE, (match) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length >= 13 && digits.length <= 19 && luhnCheck(digits)) {
      return `[CARD:***${digits.slice(-4)}]`;
    }
    return match;
  });

  // 3. SSN
  out = out.replace(SSN_RE, (match) => {
    const digits = match.replace(/\D/g, '');
    return `[SSN:***${digits.slice(-4)}]`;
  });

  // 4. Policy numbers (EN + ES keyword forms, plus bare prefixed tokens)
  out = out.replace(POLICY_PREFIX_RE, (match) => {
    const clean = match.replace(/[-#]/g, '');
    const last4 = clean.length >= 4 ? clean.slice(-4) : match;
    return `[POLICY:***${last4}]`;
  });
  out = out.replace(POLICY_KEYWORD_RE, (match, prefix, token) => {
    // Avoid dates like 2026-10-01
    if (/^\d{4}[-/]\d{2}[-/]\d{2}$/.test(token)) return match;
    const clean = token.replace(/[-#]/g, '');
    const last4 = clean.length >= 4 ? clean.slice(-4) : token;
    return `${prefix}[POLICY:***${last4}]`;
  });
  out = out.replace(POLICY_KEYWORD_ES_RE, (match, prefix, token) => {
    if (/^\d{4}[-/]\d{2}[-/]\d{2}$/.test(token)) return match;
    const clean = token.replace(/[-#]/g, '');
    const last4 = clean.length >= 4 ? clean.slice(-4) : token;
    return `${prefix}[POLICY:***${last4}]`;
  });

  // 5. Street addresses (EN + ES)
  out = out.replace(ADDRESS_RE, '[ADDRESS:***]');
  out = out.replace(ADDRESS_ES_RE, '[ADDRESS:***]');

  // 6. Phone numbers
  out = out.replace(PHONE_RE, (match) => {
    // Guard against date patterns
    if (/^\d{4}[-./]\d{2}[-./]\d{2}$/.test(match) || /^\d{2}[-./]\d{2}[-./]\d{4}$/.test(match)) {
      return match;
    }
    const digits = match.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) return match;
    return `[PHONE:***${digits.slice(-4)}]`;
  });

  return out;
}

/**
 * Recursively walk an object/value and apply redactText to string fields.
 * Skips known secret markers and circular references.
 */
function walkAndRedactPii(val, seen = new WeakSet()) {
  if (val === null || val === undefined) return val;
  if (typeof val === 'string') {
    if (val === '[REDACTED]' || val === '[REDACTED-SECRET]' || val === '[circular]' || val === '[depth-limit]' || val === '[function]') {
      return val;
    }
    return redactText(val);
  }
  if (typeof val === 'number' || typeof val === 'boolean' || typeof val === 'bigint') {
    return val;
  }
  if (typeof val === 'function') {
    return '[function]';
  }
  if (typeof val === 'object') {
    if (seen.has(val)) return '[circular]';
    seen.add(val);
    if (Array.isArray(val)) {
      return val.map((item) => walkAndRedactPii(item, seen));
    }
    const result = {};
    for (const [k, v] of Object.entries(val)) {
      result[k] = walkAndRedactPii(v, seen);
    }
    return result;
  }
  return val;
}

/**
 * Factory for creating a composite redactor that delegates secrets to an injected secretRedactDeep.
 * Stateless per call (fresh WeakSet each invocation), so safe under concurrent/parallel use.
 */
function createRedactor(options = {}) {
  const secretFn = (options && typeof options.secretRedactDeep === 'function')
    ? options.secretRedactDeep
    : (x) => x;

  function redactDeep(value, opts) {
    const intermediate = secretFn(value, opts);
    return walkAndRedactPii(intermediate);
  }

  return {
    redactDeep,
    redactText,
  };
}

/*
 * ---- Pass 3 hardening: Cross-System Workflows & Handoff Seams ----
 * COS-FILE-AUDIT-SERIES-C-PII-REDACT-03.
 *
 * Everything below wraps redactText/walkAndRedactPii at the specific points where a payload
 * crosses a service boundary: cross-service state transitions, webhook payload contracts,
 * the post-call 12-defect Groq/AxiRate flywheel trigger, verify_prospect_gate handoffs, and
 * the Second Brain sync. Each seam preserves the small set of structural fields the receiving
 * side matches on (correlation ids, defect codes, gate decisions) so redaction never breaks
 * the handoff contract, while still scrubbing every PII-bearing field.
 */

const DEFAULT_REDACT_DEEP = createRedactor().redactDeep;

// ---- cross-service state-transition seam ----
const STATE_TRANSITION_PRESERVE_KEYS = ['state', 'prevState', 'correlationId', 'callId', 'leadId', 'timestamp'];

function redactStateTransition(transition, opts) {
  if (!transition || typeof transition !== 'object') return transition;
  const redactDeep = (opts && opts.redactDeep) || DEFAULT_REDACT_DEEP;
  const redacted = redactDeep(transition, opts);
  for (const k of STATE_TRANSITION_PRESERVE_KEYS) {
    if (Object.prototype.hasOwnProperty.call(transition, k)) {
      redacted[k] = transition[k];
    }
  }
  return redacted;
}

// ---- webhook payload contract seam ----
// Webhook consumers (Second Brain ingest, dashboard receivers) validate payload shape before
// touching content; redaction must not change the set of top-level keys the contract checks.
function redactWebhookPayload(payload, opts) {
  if (!payload || typeof payload !== 'object') return payload;
  const redactDeep = (opts && opts.redactDeep) || DEFAULT_REDACT_DEEP;
  const redacted = redactDeep(payload, opts);
  for (const k of Object.keys(payload)) {
    if (!Object.prototype.hasOwnProperty.call(redacted, k)) redacted[k] = '[REDACTED]';
  }
  return redacted;
}

// ---- post-call 12-defect Groq/AxiRate flywheel trigger seam ----
// Defect trigger payloads carry a fixed defect code (1-12) plus free-text evidence (call
// transcript excerpts) that frequently contains the caller's PII. The defect code and
// severity must pass through unredacted since the flywheel routes on them.
const FLYWHEEL_DEFECT_CODES = Object.freeze(Array.from({ length: 12 }, (_, i) => i + 1));

function redactFlywheelTrigger(trigger, opts) {
  if (!trigger || typeof trigger !== 'object') return trigger;
  if (typeof trigger.defectCode !== 'number' || !FLYWHEEL_DEFECT_CODES.includes(trigger.defectCode)) {
    throw new Error(`pii_redact: flywheel trigger missing valid defectCode (1-12), got ${trigger.defectCode}`);
  }
  const redactDeep = (opts && opts.redactDeep) || DEFAULT_REDACT_DEEP;
  const redacted = redactDeep(trigger, opts);
  redacted.defectCode = trigger.defectCode;
  if (Object.prototype.hasOwnProperty.call(trigger, 'severity')) redacted.severity = trigger.severity;
  return redacted;
}

// ---- verify_prospect_gate handoff seam ----
// The gate's decision (pass/fail/review) and reasonCode must reach the next stage unredacted;
// everything the gate collected to make that decision (name, phone, address) must not.
function redactGateHandoff(gateResult, opts) {
  if (!gateResult || typeof gateResult !== 'object') return gateResult;
  if (!('decision' in gateResult)) {
    throw new Error('pii_redact: verify_prospect_gate handoff missing required "decision" field');
  }
  const redactDeep = (opts && opts.redactDeep) || DEFAULT_REDACT_DEEP;
  const redacted = redactDeep(gateResult, opts);
  redacted.decision = gateResult.decision;
  if ('reasonCode' in gateResult) redacted.reasonCode = gateResult.reasonCode;
  return redacted;
}

/** True if a string still carries anything PII-shaped once run back through redactText. */
function hasPII(value) {
  if (typeof value === 'string') return redactText(value) !== value;
  if (value === null || typeof value !== 'object') return false;
  const seen = new WeakSet();
  function walk(v) {
    if (v === null || v === undefined) return false;
    if (typeof v === 'string') return redactText(v) !== v;
    if (typeof v !== 'object') return false;
    if (seen.has(v)) return false;
    seen.add(v);
    if (Array.isArray(v)) return v.some(walk);
    return Object.values(v).some(walk);
  }
  return walk(value);
}

// ---- Second Brain sync seam ----
// Records synced to Second Brain are append-only and long-lived, so under-redaction here is
// the highest-blast-radius failure mode in this module. A hard assertion blocks the sync if
// any PII survives redaction.
function redactForSecondBrainSync(record, opts) {
  if (!record || typeof record !== 'object') return record;
  const redactDeep = (opts && opts.redactDeep) || DEFAULT_REDACT_DEEP;
  const redacted = redactDeep(record, opts);
  if (hasPII(redacted)) {
    throw new Error('pii_redact: residual PII detected post-redaction, blocking Second Brain sync');
  }
  return redacted;
}

/*
 * ---- Pass 7 hardening: OSINT/Mirofish Live Integration & Zero-Slop Stress Verification ----
 * COS-FILE-AUDIT-SERIES-C-PII-REDACT-07.
 *
 * Adds: (1) a deterministic, frozen cross-module telemetry contract so downstream consumers
 * (OSINT/Mirofish dashboards) get a stable shape regardless of input size; (2) non-LLM
 * deterministic Jarvis/JEV signal routing for each redaction category, keyed purely on a
 * static severity table (no model calls, fully reproducible); (3) bilingual EN/ES parity
 * checking so a transcript and its Spanish counterpart redact the same category set.
 */

const PII_CATEGORY_TAG_RE = /\[(EMAIL|CARD|SSN|POLICY|ADDRESS|PHONE):/g;

/** Extract the sorted list of distinct redaction category tags present in already-redacted text. */
function extractRedactionCategories(redactedText) {
  if (typeof redactedText !== 'string' || !redactedText) return [];
  const found = new Set();
  let m;
  PII_CATEGORY_TAG_RE.lastIndex = 0;
  while ((m = PII_CATEGORY_TAG_RE.exec(redactedText)) !== null) {
    found.add(m[1]);
  }
  return Array.from(found).sort();
}

/**
 * Deterministic cross-module telemetry contract for a single text/object redaction.
 * Shape is stable and frozen; safe to compare with deepStrictEqual across calls/processes.
 */
function buildTelemetryContract(originalText) {
  if (typeof originalText !== 'string') {
    throw new TypeError('pii_redact: buildTelemetryContract requires a string input');
  }
  const redacted = redactText(originalText);
  const categories = extractRedactionCategories(redacted);
  const categoryCounts = {};
  for (const cat of categories) {
    const re = new RegExp(`\\[${cat}:`, 'g');
    categoryCounts[cat] = (redacted.match(re) || []).length;
  }
  const contract = {
    categories,
    category_counts: Object.freeze(categoryCounts),
    total_redactions: categories.reduce((sum, c) => sum + categoryCounts[c], 0),
    has_pii: categories.length > 0,
  };
  return Object.freeze(contract);
}

// ---- Jarvis/JEV non-LLM deterministic signal routing ----
// High-sensitivity categories (financial/identity) route to Jarvis for immediate guardian
// review; lower-sensitivity contact-detail categories route to JEV for standard journey
// logging. Routing is a pure lookup table, never an LLM call, so it is fully deterministic.
const SIGNAL_ROUTES = Object.freeze({ JARVIS: 'jarvis', JEV: 'jev' });

const PII_CATEGORY_SEVERITY = Object.freeze({
  SSN: 'high',
  CARD: 'high',
  POLICY: 'medium',
  ADDRESS: 'medium',
  PHONE: 'low',
  EMAIL: 'low',
});

class PiiRouteError extends Error {}

/** Route a single redaction category tag (e.g. "SSN") to its deterministic signal destination. */
function routePiiCategory(category) {
  const severity = PII_CATEGORY_SEVERITY[category];
  if (!severity) {
    throw new PiiRouteError(`pii_redact: unknown redaction category for routing: ${category}`);
  }
  return severity === 'high' || severity === 'medium' ? SIGNAL_ROUTES.JARVIS : SIGNAL_ROUTES.JEV;
}

/** Route an already-built telemetry contract to its highest-priority signal destination. */
function routeTelemetrySignal(contract) {
  if (!contract || !Array.isArray(contract.categories)) {
    throw new PiiRouteError('pii_redact: routeTelemetrySignal requires a telemetry contract');
  }
  if (contract.categories.length === 0) return SIGNAL_ROUTES.JEV;
  const routes = contract.categories.map(routePiiCategory);
  return routes.includes(SIGNAL_ROUTES.JARVIS) ? SIGNAL_ROUTES.JARVIS : SIGNAL_ROUTES.JEV;
}

// ---- Bilingual EN/ES parity ----
/**
 * Compare redaction category coverage between an English string and its Spanish counterpart.
 * Returns a frozen, deterministic report; `parity` is true only when both surfaces trigger
 * the exact same category set (order-independent).
 */
function computeBilingualParity(textEn, textEs) {
  const enCategories = extractRedactionCategories(redactText(textEn));
  const esCategories = extractRedactionCategories(redactText(textEs));
  const parity =
    enCategories.length === esCategories.length && enCategories.every((c) => esCategories.includes(c));
  return Object.freeze({
    en_categories: enCategories,
    es_categories: esCategories,
    parity,
  });
}

module.exports = {
  redactText,
  createRedactor,
  luhnCheck,
  hasPII,
  redactStateTransition,
  redactWebhookPayload,
  redactFlywheelTrigger,
  redactGateHandoff,
  redactForSecondBrainSync,
  FLYWHEEL_DEFECT_CODES,
  extractRedactionCategories,
  buildTelemetryContract,
  routePiiCategory,
  routeTelemetrySignal,
  computeBilingualParity,
  SIGNAL_ROUTES,
  PII_CATEGORY_SEVERITY,
  PiiRouteError,
};
