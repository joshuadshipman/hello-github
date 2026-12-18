'use strict';

const DECISIONS = Object.freeze({
  ANSWER: 'ANSWER',
  UNABLE_TO_VERIFY: 'UNABLE_TO_VERIFY',
  NEEDS_HUMAN: 'NEEDS_HUMAN'
});

const UNABLE_TO_VERIFY_TEXT = Object.freeze({
  en: 'I am not able to verify that. I can have a team member follow up.',
  es: 'No puedo verificar esa información en este momento. Puedo pedirle a un miembro de nuestro equipo que le dé seguimiento.'
});

/**
 * Returns fixed unable-to-verify text based on language.
 * Defaults to English for unsupported language codes.
 *
 * @param {string} [language='en']
 * @returns {string}
 */
function getUnableToVerifyText(language = 'en') {
  const langKey = typeof language === 'string' ? language.trim().toLowerCase() : 'en';
  return UNABLE_TO_VERIFY_TEXT[langKey] || UNABLE_TO_VERIFY_TEXT.en;
}

/**
 * Decides whether the runtime should answer, return unable-to-verify fallback,
 * or escalate to human review based on retrieval evidence confidence and conflicts.
 *
 * Mandatory Invariant: Never answer from model memory when evidence is empty or below threshold.
 *
 * @param {object} input
 * @param {Array<object>} [input.evidence=[]] - Retrieval evidence citations
 * @param {Array<object> | object} [input.conflicts=[]] - Detected knowledge conflicts
 * @param {object} [options={}]
 * @param {number} [options.minScore=0.5] - Minimum required confidence threshold
 * @param {string} [options.language='en'] - Query language ('en' | 'es')
 * @returns {{
 *   decision: 'ANSWER' | 'UNABLE_TO_VERIFY' | 'NEEDS_HUMAN',
 *   text?: string,
 *   reason: string,
 *   conflict?: object,
 *   allConflicts?: Array<object>,
 *   evidence?: Array<object>,
 *   topEvidence?: object,
 *   score?: number,
 *   minScore?: number
 * }}
 */
function decide({ evidence = [], conflicts = [] } = {}, options = {}) {
  const minScore = typeof options.minScore === 'number' && !Number.isNaN(options.minScore)
    ? options.minScore
    : 0.5;
  const language = options.language || 'en';

  // 1. Conflict evaluation: any active knowledge conflict mandates human routing
  let activeConflicts = [];
  if (Array.isArray(conflicts)) {
    activeConflicts = conflicts.filter(
      (c) =>
        c &&
        (c.hasConflict === true ||
          c.status === 'CONFLICT' ||
          c.status === 'POSSIBLE_CONFLICT')
    );
  } else if (conflicts && typeof conflicts === 'object') {
    if (
      conflicts.hasConflict === true ||
      conflicts.status === 'CONFLICT' ||
      conflicts.status === 'POSSIBLE_CONFLICT'
    ) {
      activeConflicts = [conflicts];
    }
  }

  if (activeConflicts.length > 0) {
    const primaryConflict = activeConflicts[0];
    return {
      decision: DECISIONS.NEEDS_HUMAN,
      conflict: primaryConflict,
      allConflicts: activeConflicts,
      reason: `Knowledge conflict detected: ${
        primaryConflict.conflictType || primaryConflict.status || 'CONFLICT'
      }`
    };
  }

  // 2. Empty evidence evaluation: answers from ungrounded model memory are prohibited
  const evidenceList = Array.isArray(evidence) ? evidence.filter(Boolean) : [];
  if (evidenceList.length === 0) {
    return {
      decision: DECISIONS.UNABLE_TO_VERIFY,
      text: getUnableToVerifyText(language),
      reason:
        'Empty retrieval evidence: answers from ungrounded model memory strictly prohibited'
    };
  }

  // 3. Confidence threshold evaluation
  const validScoredEvidence = evidenceList
    .map((e) => ({
      item: e,
      score: typeof e.score === 'number' ? e.score : 0
    }))
    .sort((a, b) => b.score - a.score);

  const topScored = validScoredEvidence[0];
  const maxScore = topScored.score;

  if (maxScore < minScore) {
    return {
      decision: DECISIONS.UNABLE_TO_VERIFY,
      text: getUnableToVerifyText(language),
      score: maxScore,
      minScore,
      reason: `Retrieval evidence confidence score (${maxScore}) is below required minimum threshold (${minScore})`
    };
  }

  // 4. Grounded answer decision
  const eligibleEvidence = validScoredEvidence
    .filter((e) => e.score >= minScore)
    .map((e) => e.item);

  return {
    decision: DECISIONS.ANSWER,
    evidence: eligibleEvidence,
    topEvidence: topScored.item,
    score: maxScore,
    minScore,
    reason: `Grounded evidence verified with confidence score ${maxScore} >= ${minScore}`
  };
}

module.exports = {
  DECISIONS,
  UNABLE_TO_VERIFY_TEXT,
  getUnableToVerifyText,
  decide
};
