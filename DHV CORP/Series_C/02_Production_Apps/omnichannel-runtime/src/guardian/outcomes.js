'use strict';

/**
 * Standard frozen enum of Guardian evaluation outcomes.
 */
const OUTCOMES = Object.freeze({
  PASS: 'PASS',
  PASS_WITH_WARNING: 'PASS_WITH_WARNING',
  REPAIR_REQUIRED: 'REPAIR_REQUIRED',
  HUMAN_REVIEW_REQUIRED: 'HUMAN_REVIEW_REQUIRED',
  BLOCKED: 'BLOCKED'
});

/**
 * Standard frozen enum of Guardian finding severities.
 */
const SEVERITIES = Object.freeze({
  INFO: 'INFO',
  WARN: 'WARN',
  REPAIR: 'REPAIR',
  REVIEW: 'REVIEW',
  BLOCK: 'BLOCK'
});

/**
 * Deterministically aggregates an array of Guardian findings into a single outcome.
 *
 * Evaluation rules:
 * - Empty list or no findings: PASS
 * - Any BLOCK severity: BLOCKED
 * - Else any REVIEW severity: HUMAN_REVIEW_REQUIRED
 * - Else any REPAIR severity: REPAIR_REQUIRED
 * - Else any WARN severity: PASS_WITH_WARNING
 * - Else: PASS
 *
 * @param {Array<{ severity: string }>} [findings=[]]
 * @returns {string} Aggregated outcome from OUTCOMES
 */
function aggregate(findings) {
  if (!Array.isArray(findings) || findings.length === 0) {
    return OUTCOMES.PASS;
  }

  let hasWarn = false;
  let hasRepair = false;
  let hasReview = false;

  for (const finding of findings) {
    if (!finding || typeof finding.severity !== 'string') {
      continue;
    }
    const sev = finding.severity.toUpperCase();
    if (sev === SEVERITIES.BLOCK) {
      return OUTCOMES.BLOCKED;
    }
    if (sev === SEVERITIES.REVIEW) {
      hasReview = true;
    } else if (sev === SEVERITIES.REPAIR) {
      hasRepair = true;
    } else if (sev === SEVERITIES.WARN) {
      hasWarn = true;
    }
  }

  if (hasReview) {
    return OUTCOMES.HUMAN_REVIEW_REQUIRED;
  }
  if (hasRepair) {
    return OUTCOMES.REPAIR_REQUIRED;
  }
  if (hasWarn) {
    return OUTCOMES.PASS_WITH_WARNING;
  }

  return OUTCOMES.PASS;
}

module.exports = {
  OUTCOMES,
  SEVERITIES,
  aggregate
};
