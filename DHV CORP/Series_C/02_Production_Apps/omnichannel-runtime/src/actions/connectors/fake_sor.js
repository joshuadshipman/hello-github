'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Fake System-of-Record connector (OMNI-CONN-FAKE-SOR).
 *
 * In-memory, deterministic stand-in for a real SOR integration, shared by
 * action handlers under src/actions/definitions/*. Used by both unit tests
 * and the Pass 4 adversarial/multi-turn voice stress harness.
 *
 * Pass 4 (Adversarial Persona & Multi-Turn Stress) seam:
 * Mirofish caller/buyer simulations feed this connector raw, noisy
 * transcript fragments across turns before a record mutation is attempted:
 *  - interrupted speech (trailing "--" / mid-word cutoffs)
 *  - mid-sentence digit corrections ("four five two, no wait, four five three")
 *  - EN/ES code-switching ("sí, yes, cancel it")
 *  - noisy roadside audio (low ASR confidence, filler/noise tokens)
 *  - SMB price objections ("that's too expensive for us")
 * The normalization helpers below resolve these into deterministic,
 * idempotent SOR mutations instead of propagating transcript noise into the
 * record store.
 */

const NOISE_TOKENS = Object.freeze(['[noise]', '[static]', '[inaudible]', 'uh', 'um', 'ah']);
const CORRECTION_MARKERS = Object.freeze(['no wait', 'i mean', 'sorry', 'actually', 'correction', 'make that']);
const ES_AFFIRM = Object.freeze(['si', 'sí', 'claro', 'correcto', 'vale']);
const EN_AFFIRM = Object.freeze(['yes', 'yeah', 'yep', 'correct', 'confirmed']);
const ES_NEGATE = Object.freeze(['no', 'nunca', 'negativo']);
const EN_NEGATE = Object.freeze(['no', 'nope', 'cancel', 'negative']);
const PRICE_OBJECTION_PATTERNS = Object.freeze([
  'too expensive', 'too much', 'cant afford', "can't afford", 'cheaper', 'demasiado caro',
  'muy caro', 'no budget', 'out of budget', 'lower price', 'better price', 'discount'
]);

function stripNoiseTokens(text) {
  let out = text;
  for (const token of NOISE_TOKENS) {
    out = out.split(token).join(' ');
  }
  return out.replace(/--+$/, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Resolves mid-sentence digit corrections in a noisy multi-turn transcript
 * fragment into the final intended digit string.
 *
 * Example: "my policy is four five two, no wait, four five three" -> "453"
 *
 * @param {string} rawText
 * @returns {{ digits: string, correctionApplied: boolean }}
 */
function resolveDigitCorrection(rawText) {
  if (typeof rawText !== 'string') {
    throw new TypeError('rawText must be a string');
  }
  const cleaned = stripNoiseTokens(rawText.toLowerCase());

  const numberWords = {
    zero: '0', oh: '0', one: '1', two: '2', three: '3', four: '4',
    five: '5', six: '6', seven: '7', eight: '8', nine: '9'
  };

  let correctionApplied = false;
  let segments = [cleaned];
  for (const marker of CORRECTION_MARKERS) {
    const next = [];
    for (const seg of segments) {
      const parts = seg.split(marker);
      if (parts.length > 1) correctionApplied = true;
      next.push(...parts);
    }
    segments = next;
  }

  // Only the final segment reflects the caller's corrected intent.
  const finalSegment = segments[segments.length - 1];
  const tokens = finalSegment.split(/[\s,]+/).filter(Boolean);
  let digits = '';
  for (const tok of tokens) {
    if (/^\d+$/.test(tok)) {
      digits += tok;
    } else if (numberWords[tok]) {
      digits += numberWords[tok];
    }
  }

  return { digits, correctionApplied };
}

/**
 * Resolves an EN/ES code-switched confirmation utterance into a boolean
 * intent, independent of which language the caller finishes the turn in.
 *
 * @param {string} rawText
 * @returns {{ intent: ('affirm'|'negate'|'unknown'), language: ('en'|'es'|'mixed') }}
 */
function resolveCodeSwitchedIntent(rawText) {
  if (typeof rawText !== 'string') {
    throw new TypeError('rawText must be a string');
  }
  const cleaned = stripNoiseTokens(rawText.toLowerCase()).replace(/[.,!¿?]/g, '');
  const tokens = cleaned.split(/\s+/).filter(Boolean);

  let sawEn = false;
  let sawEs = false;
  let intent = 'unknown';

  // Last matching token wins: callers often self-correct mid-turn
  // ("no... yes, confirmed") and the final word carries true intent.
  for (const tok of tokens) {
    if (EN_AFFIRM.includes(tok)) { intent = 'affirm'; sawEn = true; }
    else if (ES_AFFIRM.includes(tok)) { intent = 'affirm'; sawEs = true; }
    else if (EN_NEGATE.includes(tok)) { intent = 'negate'; sawEn = true; }
    else if (ES_NEGATE.includes(tok)) { intent = 'negate'; sawEs = true; }
  }

  const language = sawEn && sawEs ? 'mixed' : sawEs ? 'es' : 'en';
  return { intent, language };
}

/**
 * Scores ASR transcript confidence for noisy roadside audio, deciding
 * whether the fragment is reliable enough to drive a SOR mutation or must
 * be re-prompted.
 *
 * @param {string} rawText
 * @param {object} [opts]
 * @param {number} [opts.asrConfidence] - upstream ASR confidence [0,1]
 * @param {number} [opts.threshold=0.55]
 * @returns {{ score: number, reliable: boolean, noiseRatio: number }}
 */
function scoreTranscriptConfidence(rawText, opts = {}) {
  if (typeof rawText !== 'string') {
    throw new TypeError('rawText must be a string');
  }
  const threshold = Number.isFinite(opts.threshold) ? opts.threshold : 0.55;
  const tokens = rawText.toLowerCase().split(/\s+/).filter(Boolean);
  const noiseCount = tokens.filter((t) => NOISE_TOKENS.includes(t)).length;
  const noiseRatio = tokens.length > 0 ? noiseCount / tokens.length : 1;

  const asrConfidence = Number.isFinite(opts.asrConfidence) ? opts.asrConfidence : 1;
  const score = Math.max(0, Math.min(1, asrConfidence * (1 - noiseRatio)));

  return { score, reliable: score >= threshold, noiseRatio };
}

/**
 * Detects an SMB price objection in a buyer utterance (EN/ES).
 *
 * @param {string} rawText
 * @returns {{ objection: boolean, matched: (string|null) }}
 */
function detectPriceObjection(rawText) {
  if (typeof rawText !== 'string') {
    throw new TypeError('rawText must be a string');
  }
  const cleaned = stripNoiseTokens(rawText.toLowerCase());
  for (const pattern of PRICE_OBJECTION_PATTERNS) {
    if (cleaned.includes(pattern)) {
      return { objection: true, matched: pattern };
    }
  }
  return { objection: false, matched: null };
}

/**
 * Creates an in-memory fake System-of-Record connector.
 *
 * @param {object} [opts={}]
 * @param {Array} [opts.seedRecords] - initial [id, record] pairs
 * @param {boolean} [opts.shouldFail]
 * @param {string} [opts.errorCode]
 * @param {string} [opts.errorMessage]
 * @returns {object} Fake SOR connector
 */
function createFakeSorConnector(opts = {}) {
  const records = new Map(opts.seedRecords || []);
  const mutationLog = [];

  function assertAvailable() {
    if (opts.shouldFail) {
      throw new OmniError(
        opts.errorCode || ERROR_CODES.PROVIDER_UNAVAILABLE,
        opts.errorMessage || 'Fake SOR unavailable'
      );
    }
  }

  return {
    /**
     * Upserts a record from raw multi-turn adversarial input: resolves digit
     * corrections, code-switched confirmation, and roadside noise before
     * committing — never trusts a single noisy turn as final.
     *
     * @param {string} recordId
     * @param {object} rawTurn - { fieldFragments: [], confirmationText, transcript, asrConfidence, tenant_id }
     * @returns {object} { ok, record, idempotency_key, confidence, objection }
     */
    upsertFromAdversarialTurn(recordId, rawTurn = {}) {
      assertAvailable();
      if (!recordId || typeof recordId !== 'string') {
        throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'recordId is required');
      }

      const confidence = scoreTranscriptConfidence(rawTurn.transcript || '', {
        asrConfidence: rawTurn.asrConfidence
      });
      if (!confidence.reliable) {
        throw new OmniError(
          ERROR_CODES.VALIDATION_FAILED,
          `Transcript confidence ${confidence.score.toFixed(2)} below reliability threshold`,
          { confidence }
        );
      }

      const fragments = Array.isArray(rawTurn.fieldFragments) ? rawTurn.fieldFragments : [];
      const resolvedDigits = fragments.map((f) => resolveDigitCorrection(f).digits).join('');

      const confirmation = rawTurn.confirmationText
        ? resolveCodeSwitchedIntent(rawTurn.confirmationText)
        : { intent: 'unknown', language: 'en' };

      const objection = detectPriceObjection(rawTurn.transcript || '');

      const idempotencyKey = `${recordId}:${resolvedDigits || 'none'}:${confirmation.intent}`;
      const existing = records.get(recordId) || { id: recordId, tenant_id: rawTurn.tenant_id || 'ten_default' };
      const updated = {
        ...existing,
        id: recordId,
        resolved_digits: resolvedDigits || existing.resolved_digits || null,
        confirmation_intent: confirmation.intent,
        confirmation_language: confirmation.language,
        price_objection: objection.objection,
        updated_at: new Date().toISOString()
      };

      records.set(recordId, updated);
      mutationLog.push({ recordId, idempotencyKey, at: updated.updated_at });

      return Object.freeze({
        ok: true,
        record: updated,
        idempotency_key: idempotencyKey,
        confidence,
        objection
      });
    },

    getRecord(id) {
      return records.get(id) || null;
    },

    getMutationLog() {
      return mutationLog.slice();
    }
  };
}

module.exports = {
  createFakeSorConnector,
  resolveDigitCorrection,
  resolveCodeSwitchedIntent,
  scoreTranscriptConfidence,
  detectPriceObjection,
  stripNoiseTokens,
  NOISE_TOKENS,
  CORRECTION_MARKERS
};
