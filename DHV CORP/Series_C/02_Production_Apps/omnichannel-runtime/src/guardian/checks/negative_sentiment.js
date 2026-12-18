'use strict';

const { newId } = require('../../contracts/ids');
const { assertValid } = require('../../contracts/validate');

const STAGE = 'POST_TURN';
const CHECK_NAME = 'negative_sentiment';
const WARN_THRESHOLD = 2;
const REVIEW_THRESHOLD = 4;

const REPAIR_WARN_EN = 'Acknowledge customer frustration and de-escalate with empathy.';
const REPAIR_WARN_ES = 'Reconocer la frustración del cliente y desescalar con empatía.';

const REPAIR_REVIEW_EN = 'Offer a human agent or transfer.';
const REPAIR_REVIEW_ES = 'Ofrecer transferencia a un agente humano.';

/**
 * Regex patterns identifying negative sentiment indicators across English and Spanish.
 */
const NEGATIVE_PATTERNS = Object.freeze([
  /\b(?:waste of time|third time|fourth time|ridiculous|useless|terrible|incompetent|awful|horrible|frustrat(?:ed|ing|ion)|furious|stupid|worst|unacceptable|pissed|bullshit|damn|crap|hell|idiot|scam(?:mers?|s)?)\b/gi,
  /\b(?:p[eé]rdida de tiempo|tercera vez|cuarta vez|rid[ií]cul[oa]s?|in[uú]til(?:es)?|terrible(?:s)?|incompetentes?|horrible(?:s)?|frustra(?:d[oa]s?|ci[oó]n|nte)|est[uú]pid[oa]s?|peor(?:es)?|inaceptables?|porquer[ií]as?|mierda|maldit[oa]s?|estafa(?:s|dores?)?)\b/gi
]);

/**
 * Checks whether text contains typography cues like repeated ALL CAPS words.
 * @param {string} text
 * @returns {boolean}
 */
function hasAllCapsCues(text) {
  if (typeof text !== 'string') return false;
  // Match tokens with 3 or more uppercase letters
  const tokens = text.split(/\s+/).filter((w) => /^[A-ZÁÉÍÓÚÜÑ]{3,}[!?.,]*$/.test(w));
  return tokens.length >= 2;
}

/**
 * Computes deterministic sentiment score for a single utterance.
 * Each negative cue match adds 1 point.
 * Repeated ALL CAPS words add 1 point.
 * Non-overlapping match spans avoid duplicate counts across lexicon sets.
 * @param {string} text
 * @returns {{ score: number, matches: Array<string>, hasCaps: boolean }}
 */
function scoreUtterance(text) {
  if (typeof text !== 'string' || text.trim() === '') {
    return { score: 0, matches: [], hasCaps: false };
  }

  const matchedSpans = [];
  const matches = [];

  for (const pattern of NEGATIVE_PATTERNS) {
    const rx = new RegExp(pattern.source, pattern.flags);
    let m;
    while ((m = rx.exec(text)) !== null) {
      const start = m.index;
      const end = m.index + m[0].length;
      const overlaps = matchedSpans.some(([s, e]) => Math.max(start, s) < Math.min(end, e));
      if (!overlaps) {
        matchedSpans.push([start, end]);
        matches.push(m[0]);
      }
    }
  }

  const hasCaps = hasAllCapsCues(text);
  let score = matches.length;
  if (hasCaps) {
    score += 1;
  }

  return {
    score,
    matches,
    hasCaps
  };
}

/**
 * Determines whether text or context is in Spanish.
 * @param {object} ctx
 * @param {string} text
 * @returns {'es' | 'en'}
 */
function detectLanguage(ctx, text) {
  if (ctx && typeof ctx.language === 'string') {
    return ctx.language.toLowerCase().startsWith('es') ? 'es' : 'en';
  }
  if (ctx && typeof ctx.locale === 'string') {
    return ctx.locale.toLowerCase().startsWith('es') ? 'es' : 'en';
  }
  if (typeof text === 'string') {
    const spanishMarkers = /\b(?:el|la|los|las|en|de|para|con|por|un|una|es|su|al|del|que|se|está|están)\b/i;
    if (spanishMarkers.test(text)) {
      return 'es';
    }
  }
  return 'en';
}

/**
 * Computes the rolling score over the current turn and up to the last 2 past customer turns (3 turns total).
 * @param {string} currentText
 * @param {Array<object | string>} [history=[]]
 * @returns {{ rollingScore: number, windowScores: Array<number> }}
 */
function computeRollingScore(currentText, history = []) {
  const pastCustomerTexts = [];
  if (Array.isArray(history)) {
    for (const item of history) {
      if (!item) continue;
      if (typeof item === 'string') {
        pastCustomerTexts.push(item);
      } else if (typeof item === 'object') {
        const role = item.role || item.speaker;
        // Include user/customer turns or turns with customer text
        if (!role || role === 'user' || role === 'customer') {
          const t = item.customer_text || item.customerText || item.text || item.content;
          if (typeof t === 'string' && t.trim() !== '') {
            pastCustomerTexts.push(t);
          }
        }
      }
    }
  }

  // Take the most recent 2 past customer turns to form a 3-turn window with currentText
  const recentPast = pastCustomerTexts.slice(-2);
  const windowTexts = [...recentPast, currentText];

  const windowScores = windowTexts.map((txt) => scoreUtterance(txt).score);
  const rollingScore = windowScores.reduce((sum, s) => sum + s, 0);

  return {
    rollingScore,
    windowScores
  };
}

/**
 * Post-turn Guardian check: evaluates customer sentiment and detects rising frustration.
 * Generates severity WARN (score >= 2) or REVIEW (score >= 4) with de-escalation/transfer suggested repairs.
 *
 * @param {object} ctx - Turn context
 * @param {string | object} turnOrText - Customer utterance or turn object
 * @param {object} [options={}] - Configurable thresholds and overrides
 * @returns {Array<object> & { blocked: boolean, rollingScore: number }} Findings array
 */
function checkNegativeSentiment(ctx, turnOrText, options = {}) {
  let customerText = '';
  let history = [];

  if (typeof turnOrText === 'string') {
    customerText = turnOrText;
  } else if (turnOrText && typeof turnOrText === 'object') {
    customerText =
      turnOrText.customer_text ||
      turnOrText.customerText ||
      turnOrText.text ||
      turnOrText.input ||
      '';
    if (Array.isArray(turnOrText.history)) history = turnOrText.history;
    else if (Array.isArray(turnOrText.turn_history)) history = turnOrText.turn_history;
  }

  if (!customerText && ctx) {
    customerText = ctx.customer_text || ctx.customerText || ctx.input || ctx.message || '';
  }

  if (history.length === 0 && ctx) {
    if (Array.isArray(ctx.history)) history = ctx.history;
    else if (Array.isArray(ctx.turn_history)) history = ctx.turn_history;
    else if (Array.isArray(ctx.turns)) history = ctx.turns;
  }

  if (options && Array.isArray(options.history)) {
    history = options.history;
  }

  if (!customerText || customerText.trim() === '') {
    const emptyFindings = [];
    Object.defineProperty(emptyFindings, 'blocked', { value: false, enumerable: false, configurable: true, writable: true });
    Object.defineProperty(emptyFindings, 'rollingScore', { value: 0, enumerable: false, configurable: true, writable: true });
    return emptyFindings;
  }

  const { rollingScore } = computeRollingScore(customerText, history);

  const warnThreshold =
    typeof options.warnThreshold === 'number'
      ? options.warnThreshold
      : typeof ctx?.warn_threshold === 'number'
        ? ctx.warn_threshold
        : WARN_THRESHOLD;

  const reviewThreshold =
    typeof options.reviewThreshold === 'number'
      ? options.reviewThreshold
      : typeof ctx?.review_threshold === 'number'
        ? ctx.review_threshold
        : REVIEW_THRESHOLD;

  const lang = detectLanguage(ctx, customerText);
  // Cross-system handoff seam: downstream consumers (verify_prospect_gate dedup,
  // Second Brain sync, Groq/AxiRate flywheel aggregation) key off evidence.event_id.
  // A static fallback would collide across distinct conversations lacking ctx.event_id,
  // conflating unrelated customers under one fake shared ID. Generate a unique one instead.
  const eventId = (ctx && (ctx.event_id || (ctx.event && ctx.event.id))) || newId('evt');
  const quote = customerText.length <= 300 ? customerText : customerText.slice(0, 300);

  const findings = [];

  if (rollingScore >= reviewThreshold) {
    const repair = lang === 'es' ? REPAIR_REVIEW_ES : REPAIR_REVIEW_EN;
    const finding = {
      finding_id: newId('fnd'),
      check: CHECK_NAME,
      severity: 'REVIEW',
      message: `Severe customer frustration detected (rolling score: ${rollingScore}, threshold: ${reviewThreshold}). Human agent transfer recommended.`,
      evidence: [
        {
          event_id: eventId,
          quote
        }
      ],
      suggested_repair: options.suggestedRepair || repair
    };

    assertValid('guardian_finding', finding);
    findings.push(finding);
  } else if (rollingScore >= warnThreshold) {
    const repair = lang === 'es' ? REPAIR_WARN_ES : REPAIR_WARN_EN;
    const finding = {
      finding_id: newId('fnd'),
      check: CHECK_NAME,
      severity: 'WARN',
      message: `Elevated customer frustration detected (rolling score: ${rollingScore}, threshold: ${warnThreshold}). De-escalation recommended.`,
      evidence: [
        {
          event_id: eventId,
          quote
        }
      ],
      suggested_repair: options.suggestedRepair || repair
    };

    assertValid('guardian_finding', finding);
    findings.push(finding);
  }

  Object.defineProperty(findings, 'blocked', {
    value: false,
    enumerable: false,
    configurable: true,
    writable: true
  });
  Object.defineProperty(findings, 'rollingScore', {
    value: rollingScore,
    enumerable: false,
    configurable: true,
    writable: true
  });

  return findings;
}

module.exports = {
  STAGE,
  CHECK_NAME,
  WARN_THRESHOLD,
  REVIEW_THRESHOLD,
  REPAIR_WARN_EN,
  REPAIR_WARN_ES,
  REPAIR_REVIEW_EN,
  REPAIR_REVIEW_ES,
  NEGATIVE_PATTERNS,
  hasAllCapsCues,
  scoreUtterance,
  computeRollingScore,
  detectLanguage,
  checkNegativeSentiment
};
