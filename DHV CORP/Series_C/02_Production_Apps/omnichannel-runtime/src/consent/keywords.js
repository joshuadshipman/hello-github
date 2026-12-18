'use strict';

/**
 * Pure Inbound SMS Consent Keyword Classifier (OMNI-SMS-003)
 *
 * Classifies whole incoming message bodies into canonical consent classes:
 * - STOP: Opt-out / revocation keywords (English and Spanish)
 * - HELP: Assistance / information request keywords (English and Spanish)
 * - START: Opt-in / subscription reactivation keywords (English and Spanish)
 * - NONE: Conversational or unclassified text
 *
 * Invariants:
 * - Exact match of the WHOLE message after trim, uppercase, and punctuation stripping
 * - English lists are a strict superset of PA/LeadRecall/tcpa.js
 * - Natural-language revocations ('stop calling me please') return NONE
 * - Zero module imports or loader calls (100% pure function, no dependencies)
 * - Zero ambient environment access
 *
 * Pass 6 (Enterprise Red-Team, NTLB & Revenue Conversion Hardening):
 * - classifyKeyword/normalizeMessage NEVER throw, regardless of input shape
 *   (adversarial objects, symbols, getters that throw, circular refs, BigInt).
 * - MAX_INPUT_LENGTH bounds normalization work so a single call stays
 *   deterministically sub-50ms even for pathological multi-kilobyte payloads
 *   (oversized webhook bodies from misbehaving or adversarial upstreams).
 * - Revenue dispatch resilience: Stripe/Gumroad/Twilio webhook handlers that
 *   gate checkout/dispatch on this classifier can call classifyKeyword directly
 *   on untrusted request bodies without their own try/catch — STOP must always
 *   take precedence and must never be starved by a thrown exception.
 */

/**
 * Canonical keyword class enumeration.
 */
const KEYWORD_CLASSES = Object.freeze({
  STOP: 'STOP',
  HELP: 'HELP',
  START: 'START',
  NONE: 'NONE'
});

/**
 * Hard cap on characters considered during normalization. SMS bodies are
 * capped at 1600 chars (10-segment concatenated SMS); 2048 gives headroom
 * while bounding regex work against adversarially oversized webhook payloads.
 */
const MAX_INPUT_LENGTH = 2048;

/**
 * Opt-out / revocation keywords (English and Spanish).
 * Strict superset of legacy PA/LeadRecall/tcpa.js OPT_OUT_WORDS.
 */
const STOP_KEYWORDS = Object.freeze([
  'STOP',
  'STOPALL',
  'STOP ALL',
  'UNSUBSCRIBE',
  'CANCEL',
  'END',
  'QUIT',
  'REVOKE',
  'OPTOUT',
  'OPT OUT',
  'ALTO',
  'PARAR',
  'BAJA'
]);

/**
 * Help / information request keywords (English and Spanish).
 * Strict superset of legacy PA/LeadRecall/tcpa.js HELP_WORDS.
 */
const HELP_KEYWORDS = Object.freeze([
  'HELP',
  'INFO',
  'AYUDA'
]);

/**
 * Opt-in / reactivation keywords (English and Spanish).
 * Strict superset of legacy PA/LeadRecall/tcpa.js OPT_IN_WORDS.
 */
const START_KEYWORDS = Object.freeze([
  'START',
  'UNSTOP',
  'YES',
  'SUBSCRIBE',
  'INICIAR'
]);

const STOP_SET = new Set(STOP_KEYWORDS);
const HELP_SET = new Set(HELP_KEYWORDS);
const START_SET = new Set(START_KEYWORDS);

/**
 * Normalizes input message body:
 * 1. Validates string type (adversarial non-string input -> '')
 * 2. Truncates to MAX_INPUT_LENGTH to bound regex work (NTLB latency guard)
 * 3. Maps hyphens/underscores to spaces
 * 4. Strips Unicode punctuation and symbols
 * 5. Collapses whitespace runs and trims
 * 6. Converts to uppercase
 *
 * Never throws: any unexpected input shape degrades to ''.
 *
 * @param {any} body
 * @returns {string} Normalized uppercase keyword string
 */
function normalizeMessage(body) {
  try {
    if (body === null || body === undefined || typeof body !== 'string') {
      return '';
    }

    const bounded = body.length > MAX_INPUT_LENGTH ? body.slice(0, MAX_INPUT_LENGTH) : body;

    // Replace hyphens and underscores with spaces to handle compound forms like 'opt-out' -> 'opt out'
    const withHyphenSpaced = bounded.replace(/[-_]/g, ' ');

    // Strip all non-letter, non-digit, non-space characters across Unicode
    const stripped = withHyphenSpaced.replace(/[^\p{L}\p{N}\s]/gu, '');

    // Normalize multiple spaces into single space, trim, and convert to uppercase
    return stripped.replace(/\s+/g, ' ').trim().toUpperCase();
  } catch (_err) {
    // Defensive: revenue dispatch callers (Stripe/Gumroad/Twilio webhooks)
    // must never crash on a malformed/adversarial message body.
    return '';
  }
}

/**
 * Classifies an inbound SMS message into a canonical consent keyword category.
 * Never throws (see normalizeMessage) — safe to call directly inside
 * Stripe/Gumroad/Twilio webhook/dispatch handlers on untrusted input.
 *
 * @param {string} body - Raw incoming SMS message body
 * @returns {'STOP' | 'HELP' | 'START' | 'NONE'} Canonical classification result
 */
function classifyKeyword(body) {
  const normalized = normalizeMessage(body);
  if (!normalized) {
    return KEYWORD_CLASSES.NONE;
  }

  if (STOP_SET.has(normalized)) {
    return KEYWORD_CLASSES.STOP;
  }
  if (HELP_SET.has(normalized)) {
    return KEYWORD_CLASSES.HELP;
  }
  if (START_SET.has(normalized)) {
    return KEYWORD_CLASSES.START;
  }

  // Also check without internal spaces for forms like 'STOPALL' vs 'STOP ALL' or 'OPTOUT' vs 'OPT OUT'
  const noSpaces = normalized.replace(/\s+/g, '');
  if (STOP_SET.has(noSpaces)) {
    return KEYWORD_CLASSES.STOP;
  }
  if (HELP_SET.has(noSpaces)) {
    return KEYWORD_CLASSES.HELP;
  }
  if (START_SET.has(noSpaces)) {
    return KEYWORD_CLASSES.START;
  }

  return KEYWORD_CLASSES.NONE;
}

/**
 * Convenience helper to determine if message is an opt-out keyword.
 * @param {string} body
 * @returns {boolean}
 */
function isOptOutKeyword(body) {
  return classifyKeyword(body) === KEYWORD_CLASSES.STOP;
}

/**
 * Convenience helper to determine if message is an opt-in keyword.
 * @param {string} body
 * @returns {boolean}
 */
function isOptInKeyword(body) {
  return classifyKeyword(body) === KEYWORD_CLASSES.START;
}

/**
 * Convenience helper to determine if message is a help keyword.
 * @param {string} body
 * @returns {boolean}
 */
function isHelpKeyword(body) {
  return classifyKeyword(body) === KEYWORD_CLASSES.HELP;
}

/**
 * Revenue conversion dispatch guard: Stripe/Gumroad/Twilio checkout and
 * message-dispatch integrations must call this before sending a checkout
 * link, invoice, or marketing dispatch in reply to an inbound message.
 * Returns true only when it is safe to proceed with revenue dispatch
 * (i.e. the inbound message is NOT an opt-out/help keyword).
 *
 * @param {string} body
 * @returns {boolean}
 */
function isSafeForRevenueDispatch(body) {
  const cls = classifyKeyword(body);
  return cls !== KEYWORD_CLASSES.STOP && cls !== KEYWORD_CLASSES.HELP;
}

module.exports = {
  classifyKeyword,
  isOptOutKeyword,
  isOptInKeyword,
  isHelpKeyword,
  isSafeForRevenueDispatch,
  normalizeMessage,
  KEYWORD_CLASSES,
  STOP_KEYWORDS,
  HELP_KEYWORDS,
  START_KEYWORDS,
  MAX_INPUT_LENGTH
};
