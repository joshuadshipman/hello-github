'use strict';

const { aggregate, OUTCOMES } = require('./outcomes');

const DEFAULT_FALLBACK_EN =
  'I have recorded your information. A licensed representative will review your request and follow up shortly.';
const DEFAULT_FALLBACK_ES =
  'He registrado su información. Un representante autorizado revisará su solicitud y se pondrá en contacto en breve.';

/**
 * Global telemetry metrics for repair loop executions.
 */
const metrics = {
  repairs_attempted: 0,
  repairs_succeeded: 0,
  repairs_exhausted: 0
};

/**
 * Returns a snapshot of current repair telemetry counters.
 * @returns {{ repairs_attempted: number, repairs_succeeded: number, repairs_exhausted: number }}
 */
function getRepairMetrics() {
  return { ...metrics };
}

/**
 * Resets repair telemetry counters (for testing and isolated runs).
 */
function resetRepairMetrics() {
  metrics.repairs_attempted = 0;
  metrics.repairs_succeeded = 0;
  metrics.repairs_exhausted = 0;
}

/**
 * Helper to evaluate draft through guardian instance or function.
 * @param {object | Function} guardian
 * @param {string} stage
 * @param {object} ctx
 * @param {string} draftText
 * @returns {Promise<{ outcome: string, findings: Array<object> }>}
 */
async function evaluateGuardian(guardian, stage, ctx, draftText) {
  let rawResult;
  if (typeof guardian === 'function') {
    rawResult = await guardian(stage, ctx, draftText);
  } else if (guardian && typeof guardian.evaluate === 'function') {
    rawResult = await guardian.evaluate(stage, ctx, draftText);
  } else if (guardian && typeof guardian.check === 'function') {
    rawResult = await guardian.check(stage, ctx, draftText);
  } else {
    throw new Error('Guardian evaluator must be a function or an object with evaluate()');
  }

  let findings = [];
  let outcome = OUTCOMES.PASS;

  if (Array.isArray(rawResult)) {
    findings = rawResult;
    outcome = aggregate(findings);
  } else if (rawResult && typeof rawResult === 'object') {
    findings = Array.isArray(rawResult.findings) ? rawResult.findings : [];
    outcome = rawResult.outcome || aggregate(findings);
  }

  return { outcome, findings };
}

/**
 * Executes the closed-loop repair mechanism for PRE_SEND Guardian findings.
 * On REPAIR_REQUIRED:
 * - Collects suggested repairs as regeneration constraints.
 * - Invokes generateTurn(ctx) exactly ONCE (never loops more than once).
 * - Re-evaluates repaired draft.
 * - If still failing or blocked, applies deterministic stepFallback.
 *
 * @param {object} params
 * @param {object | Function} params.guardian - Guardian evaluator
 * @param {Function} params.generateTurn - Regeneration function (ctx) => Promise<string | object>
 * @param {object} [params.ctx={}] - Conversation context
 * @param {string} [params.draft=''] - Initial draft text
 * @param {string} [params.stepFallback] - Fallback text if repair fails
 * @param {number} [params.maxAttempts=1] - Maximum regeneration attempts (strictly capped at 1)
 * @returns {Promise<{ ok: boolean, draft: string, attempts: number, repaired: boolean, fallback_used?: boolean, findings: Array<object>, outcome: string }>}
 */
async function executeRepairLoop({
  guardian,
  generateTurn,
  ctx = {},
  draft = '',
  stepFallback,
  maxAttempts = 1
}) {
  const lang = (ctx && (ctx.language || ctx.locale))?.toString().toLowerCase().startsWith('es')
    ? 'es'
    : 'en';
  const effectiveFallback =
    stepFallback || (lang === 'es' ? DEFAULT_FALLBACK_ES : DEFAULT_FALLBACK_EN);

  // 1. Initial Evaluation
  const firstEval = await evaluateGuardian(guardian, 'PRE_SEND', ctx, draft);

  // Clean pass (PASS or PASS_WITH_WARNING)
  if (
    firstEval.outcome === OUTCOMES.PASS ||
    firstEval.outcome === OUTCOMES.PASS_WITH_WARNING
  ) {
    return {
      ok: true,
      draft,
      attempts: 0,
      repaired: false,
      findings: firstEval.findings,
      outcome: firstEval.outcome
    };
  }

  // BLOCKED: Do not regenerate; apply safe fallback immediately
  if (firstEval.outcome === OUTCOMES.BLOCKED) {
    return {
      ok: true,
      draft: effectiveFallback,
      attempts: 0,
      repaired: false,
      fallback_used: true,
      findings: firstEval.findings,
      outcome: OUTCOMES.BLOCKED
    };
  }

  // REPAIR_REQUIRED
  if (firstEval.outcome === OUTCOMES.REPAIR_REQUIRED) {
    metrics.repairs_attempted++;

    if (typeof generateTurn !== 'function' || maxAttempts <= 0) {
      metrics.repairs_exhausted++;
      return {
        ok: true,
        draft: effectiveFallback,
        attempts: 0,
        repaired: false,
        fallback_used: true,
        findings: firstEval.findings,
        outcome: firstEval.outcome
      };
    }

    // Extract suggested repairs into constraints
    const repairConstraints = [];
    for (const f of firstEval.findings) {
      if (!f) continue;
      if (typeof f.suggested_repair === 'string') {
        repairConstraints.push(f.suggested_repair);
      } else if (f.suggested_repair && typeof f.suggested_repair === 'object') {
        const instruction =
          f.suggested_repair.instruction ||
          f.suggested_repair.message ||
          JSON.stringify(f.suggested_repair);
        repairConstraints.push(instruction);
      }
    }

    const repairCtx = {
      ...ctx,
      repair_constraints: repairConstraints,
      is_repair_attempt: true
    };

    // Execute exactly one regeneration turn
    let repairedDraftText = '';
    try {
      const generated = await generateTurn(repairCtx);
      repairedDraftText =
        typeof generated === 'string'
          ? generated
          : (generated?.draft || generated?.text || generated?.reply || generated?.content || '');
    } catch (err) {
      metrics.repairs_exhausted++;
      return {
        ok: true,
        draft: effectiveFallback,
        attempts: 1,
        repaired: false,
        fallback_used: true,
        findings: firstEval.findings,
        outcome: OUTCOMES.REPAIR_REQUIRED,
        error: err.message
      };
    }

    // Re-evaluate the regenerated draft
    const secondEval = await evaluateGuardian(guardian, 'PRE_SEND', repairCtx, repairedDraftText);

    if (
      secondEval.outcome === OUTCOMES.PASS ||
      secondEval.outcome === OUTCOMES.PASS_WITH_WARNING
    ) {
      metrics.repairs_succeeded++;
      return {
        ok: true,
        draft: repairedDraftText,
        attempts: 1,
        repaired: true,
        findings: secondEval.findings,
        outcome: secondEval.outcome
      };
    }

    // If still failing after one regeneration attempt, exhaust and use deterministic fallback
    metrics.repairs_exhausted++;
    return {
      ok: true,
      draft: effectiveFallback,
      attempts: 1,
      repaired: false,
      fallback_used: true,
      findings: secondEval.findings,
      outcome: secondEval.outcome
    };
  }

  // Any other outcome (e.g. HUMAN_REVIEW_REQUIRED)
  return {
    ok: true,
    draft,
    attempts: 0,
    repaired: false,
    findings: firstEval.findings,
    outcome: firstEval.outcome
  };
}

module.exports = {
  executeRepairLoop,
  getRepairMetrics,
  resetRepairMetrics,
  DEFAULT_FALLBACK_EN,
  DEFAULT_FALLBACK_ES
};
