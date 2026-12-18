'use strict';
// Pass 4 audit companion for demo.html: Mirofish adversarial persona & multi-turn
// stress handling for the live telephony demo line, plus cross-file journey-seam
// validation for the 01_Core_Home_Pages <-> 02_Media_Inbound_Landers hop.
const fs = require('fs');
const path = require('path');

const DEMO_HTML_PATH = path.join(__dirname, 'demo.html');
const CORE_DIR = __dirname;
const LANDERS_DIR = path.join(__dirname, '..', '02_Media_Inbound_Landers');

const CANONICAL_DEMO_NUMBER = '+14699166767';

const CORRECTION_MARKERS = /\b(no wait|actually|perdon|digo|sorry|correction|mejor dicho)\b/i;

function resolveInterruptions(turns) {
  if (!Array.isArray(turns)) throw new TypeError('turns must be an array');
  return turns.filter((t) => t && t.interrupted !== true);
}

function normalizePhoneDigits(raw) {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return '+1' + digits;
  if (digits.length === 11 && digits[0] === '1') return '+' + digits;
  return null;
}

const SPANISH_DIGIT_WORDS = {
  cero: '0', uno: '1', dos: '2', tres: '3', cuatro: '4', cinco: '5',
  seis: '6', siete: '7', ocho: '8', nueve: '9'
};

function spanishWordsToDigits(text) {
  return text
    .toLowerCase()
    .split(/[\s-]+/)
    .map((w) => (SPANISH_DIGIT_WORDS[w] !== undefined ? SPANISH_DIGIT_WORDS[w] : w))
    .join('');
}

// Resolves a mid-sentence self-corrected utterance ("call me at X, no wait, Y")
// to its final E.164 phone number, taking the LAST corrected number segment.
function resolveDigitCorrection(transcript) {
  if (typeof transcript !== 'string' || !transcript.trim()) {
    throw new RangeError('transcript must be a non-empty string');
  }
  const normalizedForDigits = spanishWordsToDigits(transcript);
  const numberLike = normalizedForDigits.match(/(\+?1[\s.-]?)?(\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/g);
  if (!numberLike || numberLike.length === 0) {
    throw new RangeError('no resolvable phone number found in transcript');
  }
  const last = numberLike[numberLike.length - 1];
  const resolved = normalizePhoneDigits(last);
  if (!resolved) throw new RangeError('unresolvable digit sequence');
  return resolved;
}

function requiresReconfirmation(turn) {
  if (!turn || typeof turn.confidence !== 'number') throw new TypeError('turn.confidence required');
  if (turn.confidence < 0 || turn.confidence > 1) throw new RangeError('confidence out of bounds [0,1]');
  return turn.confidence < 0.55;
}

const EN_PRICE_OBJECTION = /\b(expensive|too much|can'?t afford|no budget|cheaper|costs? too much)\b/i;
const ES_PRICE_OBJECTION = /\b(muy caro|no (nos )?alcanza|sin presupuesto|demasiado caro|mas barato|m[aá]s barato)\b/i;

function detectPriceObjection(text) {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  if (ES_PRICE_OBJECTION.test(text)) return { isObjection: true, lang: 'es' };
  if (EN_PRICE_OBJECTION.test(text)) return { isObjection: true, lang: 'en' };
  return { isObjection: false, lang: null };
}

const SPANISH_HINTS = /\b(quiero|necesito|tengo|hola|por favor|muy|caro|gracias|cuanto|cuánto)\b/i;

function detectLanguage(text) {
  return SPANISH_HINTS.test(text) ? 'es' : 'en';
}

// Classifies the noisy, bilingual, code-switched turn into a demo-line intent.
function detectAdversarialIntent(text) {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  const hasEn = /\b(leak|leaking|flood|water heater|plumb|photo|link|text me)\b/i.test(text);
  const hasEs = /\b(fuga|inund|tuber[ií]a|foto|enlace|mensaje)\b/i.test(text);
  const codeSwitch = hasEn && hasEs;
  const lang = codeSwitch ? (text.search(/[a-zA-Z]/) === -1 ? 'es' : detectLanguage(text)) : (hasEs ? 'es' : hasEn ? 'en' : detectLanguage(text));
  if (hasEn || hasEs) {
    return { intent: 'DEMO_SMS_LINK_REQUEST', lang, codeSwitch };
  }
  return { intent: 'UNKNOWN', lang: detectLanguage(text), codeSwitch: false };
}

// Routes a single adversarial turn through the demo-line decision tree.
function routeAdversarialTurn(turn) {
  if (!turn || typeof turn.text !== 'string') throw new TypeError('turn.text required');
  if (requiresReconfirmation(turn)) {
    return { action: 'RECONFIRM', reason: 'low_confidence_audio' };
  }
  const obj = detectPriceObjection(turn.text);
  if (obj.isObjection) {
    return { action: 'REFRAME_VALUE', reason: 'smb_price_objection', lang: obj.lang, destination: '../01_Core_Home_Pages/pricing.html' };
  }
  const intent = detectAdversarialIntent(turn.text);
  if (intent.intent === 'DEMO_SMS_LINK_REQUEST') {
    return { action: 'SEND_SMS_LINK', reason: intent.intent, lang: intent.lang, codeSwitch: intent.codeSwitch };
  }
  return { action: 'CONTINUE_LISTENING', reason: 'unresolved_intent', lang: intent.lang };
}

// Simulates a full multi-turn Mirofish adversarial call against the demo line.
function simulateAdversarialJourney(rawTurns) {
  if (!Array.isArray(rawTurns)) throw new TypeError('rawTurns must be an array');
  const resolved = resolveInterruptions(rawTurns);
  const trace = resolved.map((t) => routeAdversarialTurn(t));
  return {
    totalTurns: rawTurns.length,
    processedTurns: resolved.length,
    interruptedTurns: rawTurns.length - resolved.length,
    trace,
    terminal: trace.length ? trace[trace.length - 1] : { action: 'RECONFIRM', reason: 'no_turns' }
  };
}

// Harden cross-file workflow/journey seams: every href in demo.html that points
// at a sibling file must resolve on disk, and the demo number must be the single
// canonical number referenced across the 01_Core_Home_Pages hop.
function validateJourneySeams() {
  const findings = [];
  const html = fs.readFileSync(DEMO_HTML_PATH, 'utf8');

  const hrefs = [...html.matchAll(/<a\s[^>]*href="([^"#][^"]*)"/g)].map((m) => m[1]);
  let resolvedCount = 0;
  for (const href of hrefs) {
    if (/^(tel:|https?:|mailto:)/.test(href)) continue;
    const resolved = path.resolve(CORE_DIR, href);
    if (!fs.existsSync(resolved)) {
      findings.push(`broken journey seam: href="${href}" does not resolve to a file on disk`);
    } else {
      resolvedCount++;
    }
  }

  const telMatches = [...html.matchAll(/href="tel:(\+?\d+)"/g)].map((m) => m[1]);
  const uniqueTel = new Set(telMatches.map((t) => (t.startsWith('+') ? t : '+' + t)));
  if (uniqueTel.size > 1) {
    findings.push(`inconsistent demo phone numbers across page: ${[...uniqueTel].join(', ')}`);
  }
  if (uniqueTel.size === 1 && ![...uniqueTel][0].includes('4699166767')) {
    findings.push(`demo tel: link does not match canonical number ${CANONICAL_DEMO_NUMBER}`);
  }

  return {
    ok: findings.length === 0,
    findings,
    hrefCount: hrefs.length,
    resolvedCount
  };
}

module.exports = {
  CANONICAL_DEMO_NUMBER,
  resolveInterruptions,
  resolveDigitCorrection,
  requiresReconfirmation,
  detectPriceObjection,
  detectAdversarialIntent,
  routeAdversarialTurn,
  simulateAdversarialJourney,
  validateJourneySeams,
  DEMO_HTML_PATH,
  LANDERS_DIR
};
