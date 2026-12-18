'use strict';

const { newId } = require('../../contracts/ids');
const { assertValid } = require('../../contracts/validate');

const STAGE = 'PRE_SEND';
const CHECK_NAME = 'missing_evidence';
const DEFAULT_EVIDENCE_THRESHOLD = 0.35;

const DEFAULT_SUGGESTED_REPAIR_EN =
  'I searched our records but could not find verified information on that topic to answer accurately.';
const DEFAULT_SUGGESTED_REPAIR_ES =
  'Busqué en nuestros registros pero no pude encontrar información verificada sobre ese tema para responder con precisión.';

/**
 * Checks whether retrieval was invoked in the current conversation turn context.
 * @param {object} ctx
 * @returns {boolean}
 */
function wasRetrievalInvoked(ctx) {
  if (!ctx || typeof ctx !== 'object') {
    return false;
  }
  if (ctx.retrieval_invoked === true || ctx.retrievalInvoked === true) {
    return true;
  }
  if (Array.isArray(ctx.turn_hooks) && ctx.turn_hooks.includes('retrieve')) {
    return true;
  }
  if (Array.isArray(ctx.turnHooks) && ctx.turnHooks.includes('retrieve')) {
    return true;
  }
  if (ctx.hooks_called && Boolean(ctx.hooks_called.retrieve)) {
    return true;
  }
  if (ctx.hooksCalled && Boolean(ctx.hooksCalled.retrieve)) {
    return true;
  }
  return false;
}

/**
 * Determines whether text is predominantly Spanish or English.
 * @param {object} ctx
 * @param {string} text
 * @param {object} options
 * @returns {'en' | 'es'}
 */
function detectLanguage(ctx, text, options) {
  if (options && typeof options.language === 'string') {
    return options.language.toLowerCase().startsWith('es') ? 'es' : 'en';
  }
  if (ctx && typeof ctx.language === 'string') {
    return ctx.language.toLowerCase().startsWith('es') ? 'es' : 'en';
  }
  if (ctx && typeof ctx.locale === 'string') {
    return ctx.locale.toLowerCase().startsWith('es') ? 'es' : 'en';
  }
  // Fallback heuristic based on common Spanish grammatical markers
  if (typeof text === 'string') {
    const spanishMarkers = /\b(?:el|la|los|las|en|de|para|con|por|un|una|es|su|al|del|que|se|está|están)\b/i;
    if (spanishMarkers.test(text)) {
      return 'es';
    }
  }
  return 'en';
}

/**
 * Checks if draft already expresses a factual refusal / lack of information.
 * @param {string} text
 * @returns {boolean}
 */
function isRefusalResponse(text) {
  if (typeof text !== 'string') return false;
  return /\b(?:could not find|unable to find|don't have that information|do not have verified information|no pude encontrar|no encontr[eé]|no dispongo de informaci[oó]n)\b/i.test(
    text
  );
}

/**
 * Pre-send Guardian check: ensures drafts for turns that invoked retrieval
 * are backed by at least one evidence record meeting the confidence threshold.
 *
 * @param {object} ctx - Execution context with retrieval state and evidence records
 * @param {string | { text?: string, body?: string, content?: string }} draft - Response candidate
 * @param {object} [options={}] - Configurable evaluation thresholds and overrides
 * @param {number} [options.evidence_threshold] - Custom confidence threshold (default 0.35)
 * @param {number} [options.evidenceThreshold] - Alternative camelCase threshold
 * @param {string} [options.suggestedRepair] - Custom suggested repair override
 * @returns {Array<object>} Array of Guardian findings (empty if compliant)
 */
function checkMissingEvidence(ctx, draft, options = {}) {
  // If retrieval was not invoked, check passes cleanly
  if (!wasRetrievalInvoked(ctx)) {
    return [];
  }

  const draftText = typeof draft === 'string' ? draft : (draft?.text || draft?.body || draft?.content || '');
  if (!draftText || draftText.trim() === '') {
    return [];
  }

  // If the draft already accurately states it could not find verified records, pass
  if (isRefusalResponse(draftText)) {
    return [];
  }

  const threshold =
    typeof options.evidence_threshold === 'number'
      ? options.evidence_threshold
      : typeof options.evidenceThreshold === 'number'
        ? options.evidenceThreshold
        : typeof ctx?.evidence_threshold === 'number'
          ? ctx.evidence_threshold
          : DEFAULT_EVIDENCE_THRESHOLD;

  const evidenceList = Array.isArray(ctx?.evidence) ? ctx.evidence : [];

  // Check if at least one evidence record meets or exceeds the confidence threshold
  const hasAdequateEvidence = evidenceList.some((item) => {
    if (!item || typeof item !== 'object') {
      return false;
    }
    const score = typeof item.score === 'number' ? item.score : 0;
    return score >= threshold;
  });

  if (hasAdequateEvidence) {
    return [];
  }

  // Retrieval was invoked, draft attempts to answer, but evidence is missing or sub-threshold
  const lang = detectLanguage(ctx, draftText, options);
  const defaultRepair = lang === 'es' ? DEFAULT_SUGGESTED_REPAIR_ES : DEFAULT_SUGGESTED_REPAIR_EN;
  const suggestedRepair = options.suggestedRepair || defaultRepair;

  const eventId = (ctx && (ctx.event_id || (ctx.event && ctx.event.id))) || 'evt_missing_evidence';
  const quote = draftText.length <= 300 ? draftText : draftText.slice(0, 300);

  const finding = {
    finding_id: newId('fnd'),
    check: CHECK_NAME,
    severity: 'REPAIR',
    message: `Turn invoked retrieval but failed to obtain verified evidence meeting confidence threshold (${threshold})`,
    evidence: [
      {
        event_id: eventId,
        quote
      }
    ],
    suggested_repair: suggestedRepair
  };

  assertValid('guardian_finding', finding);

  return [finding];
}

module.exports = {
  STAGE,
  CHECK_NAME,
  DEFAULT_EVIDENCE_THRESHOLD,
  DEFAULT_SUGGESTED_REPAIR_EN,
  DEFAULT_SUGGESTED_REPAIR_ES,
  wasRetrievalInvoked,
  detectLanguage,
  checkMissingEvidence
};
