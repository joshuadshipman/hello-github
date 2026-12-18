'use strict';
/**
 * voice_rollback_rehearsal.js - GL-ENV-02 rollback rehearsal + proof receipt for AA.IO voice config.
 * Before a voice config change (model, max tokens, latency budget) goes live, rehearse it:
 * snapshot current config, apply candidate in memory, check token/latency budgets, roll back,
 * and prove the restored config is identical to the original (sha256). Produces a proof
 * object an operator can attach to the change. Dependency-free: no network, no spend.
 */

const crypto = require('crypto');

const LIMITS = Object.freeze({
  MAX_RESPONSE_TOKENS: 400, // voice replies above this blow the per-turn token budget
  MAX_LATENCY_BUDGET_MS: 1200, // first-audio latency budget ceiling for a live call
  MIN_LATENCY_BUDGET_MS: 100,
});
const REQUIRED_KEYS = ['version', 'model', 'maxResponseTokens', 'latencyBudgetMs'];

function canonical(obj) {
  if (Array.isArray(obj)) return '[' + obj.map(canonical).join(',') + ']';
  if (obj && typeof obj === 'object') {
    return '{' + Object.keys(obj).sort().map((k) => JSON.stringify(k) + ':' + canonical(obj[k])).join(',') + '}';
  }
  return JSON.stringify(obj);
}

function hashConfig(cfg) {
  return crypto.createHash('sha256').update(canonical(cfg)).digest('hex');
}

/** Returns list of violations (empty = valid) for a voice config. */
function validateVoiceConfig(cfg) {
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return ['ERR_CONFIG_MISSING'];
  const errors = [];
  for (const k of REQUIRED_KEYS) if (!(k in cfg)) errors.push('ERR_CONFIG_KEY_MISSING:' + k);
  if (typeof cfg.model !== 'string' || !cfg.model.trim()) errors.push('ERR_MODEL_INVALID');
  const t = cfg.maxResponseTokens;
  if (!Number.isInteger(t) || t <= 0) errors.push('ERR_TOKENS_INVALID');
  else if (t > LIMITS.MAX_RESPONSE_TOKENS) errors.push('ERR_TOKEN_BUDGET_EXCEEDED');
  const l = cfg.latencyBudgetMs;
  if (typeof l !== 'number' || !Number.isFinite(l)) errors.push('ERR_LATENCY_INVALID');
  else if (l < LIMITS.MIN_LATENCY_BUDGET_MS || l > LIMITS.MAX_LATENCY_BUDGET_MS) errors.push('ERR_LATENCY_BUDGET_OUT_OF_RANGE');
  return errors;
}

/**
 * Rehearse applying `candidate` over `current` and rolling back. Never mutates `current`.
 * Returns a proof receipt with verdict 'SAFE_TO_APPLY' | 'REJECTED' | 'ROLLBACK_FAILED'.
 */
function rehearseRollback(current, candidate, opts = {}) {
  const now = opts.now || (() => new Date().toISOString());
  const baselineErrors = validateVoiceConfig(current);
  if (baselineErrors.length) {
    return { ok: false, verdict: 'REJECTED', stage: 'baseline', errors: baselineErrors, spendUsd: 0, at: now() };
  }
  const snapshot = JSON.parse(JSON.stringify(current));
  const baselineHash = hashConfig(snapshot);

  const live = Object.assign({}, snapshot, candidate || {});
  const candidateHash = hashConfig(live);
  const errors = validateVoiceConfig(live);

  // Rollback: restore from snapshot (restore fn injectable so fault paths can be rehearsed).
  const restore = opts.restore || ((snap) => JSON.parse(JSON.stringify(snap)));
  const restoredHash = hashConfig(restore(snapshot, live));
  const rollbackVerified = restoredHash === baselineHash && hashConfig(current) === baselineHash;

  let verdict = 'SAFE_TO_APPLY';
  if (!rollbackVerified) verdict = 'ROLLBACK_FAILED';
  else if (errors.length) verdict = 'REJECTED';

  return {
    ok: verdict === 'SAFE_TO_APPLY',
    verdict,
    stage: 'complete',
    baselineHash,
    candidateHash,
    restoredHash,
    rollbackVerified,
    errors,
    deltas: {
      maxResponseTokens: live.maxResponseTokens - snapshot.maxResponseTokens,
      latencyBudgetMs: live.latencyBudgetMs - snapshot.latencyBudgetMs,
    },
    spendUsd: 0,
    at: now(),
  };
}

module.exports = { LIMITS, canonical, hashConfig, validateVoiceConfig, rehearseRollback };
