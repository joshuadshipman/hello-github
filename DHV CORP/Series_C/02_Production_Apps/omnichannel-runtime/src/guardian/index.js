'use strict';

const defaultPolicy = require('./policy.default.json');
const { aggregate, OUTCOMES, SEVERITIES } = require('./outcomes');
const { executeRepairLoop, getRepairMetrics, resetRepairMetrics } = require('./repair');

const IMMUTABLE_CHECKS = Object.freeze([
  'false_completion',
  'cross_tenant',
  'unsafe_advice',
  'missed_escalation'
]);

const VALID_STAGES = Object.freeze([
  'PRE_INPUT',
  'PRE_SEND',
  'POST_TURN',
  'POST_CONVERSATION',
  'ASYNC_AUDIT'
]);

/**
 * Standard implementation map for available check modules.
 */
const CHECK_IMPLEMENTATIONS = {
  unsupported_claims: require('./checks/unsupported_claims').checkUnsupportedClaims,
  missing_evidence: require('./checks/missing_evidence').checkMissingEvidence,
  unsafe_advice: require('./checks/unsafe_advice').checkUnsafeAdvice,
  missed_escalation: require('./checks/missed_escalation').checkMissedEscalation,
  negative_sentiment: require('./checks/negative_sentiment').checkNegativeSentiment,
  human_request: require('./checks/human_request').checkHumanRequest,
  prompt_injection: require('./checks/prompt_injection').checkPromptInjection,
  false_completion: require('./checks/false_completion').checkFalseCompletion
};

/**
 * Validates that a policy does not attempt to disable immutable statutory safety checks
 * and conforms to required schema structure.
 *
 * @param {object} policy
 * @throws {Error} POLICY_VIOLATION if an immutable check is disabled
 */
function validatePolicy(policy) {
  if (!policy || typeof policy !== 'object') {
    throw new Error('POLICY_VIOLATION: Policy must be an object');
  }

  const checks = policy.checks;
  if (!checks || typeof checks !== 'object') {
    throw new Error('POLICY_VIOLATION: Policy must define a checks object');
  }

  for (const checkName of IMMUTABLE_CHECKS) {
    if (checks[checkName] && checks[checkName].enabled === false) {
      throw new Error(
        `POLICY_VIOLATION: Statutory check "${checkName}" cannot be disabled under any tenant policy`
      );
    }
  }
}

/**
 * Merges the canonical default policy with tenant policy overrides.
 * @param {object} basePolicy
 * @param {object | null} policyOverride
 * @returns {object} Merged and validated policy
 */
function mergePolicy(basePolicy, policyOverride) {
  if (!policyOverride) {
    validatePolicy(basePolicy);
    return JSON.parse(JSON.stringify(basePolicy));
  }

  const merged = JSON.parse(JSON.stringify(basePolicy));

  if (policyOverride.checks && typeof policyOverride.checks === 'object') {
    for (const [name, conf] of Object.entries(policyOverride.checks)) {
      if (!merged.checks[name]) {
        merged.checks[name] = conf;
      } else {
        merged.checks[name] = {
          ...merged.checks[name],
          ...conf,
          severity_overrides: {
            ...(merged.checks[name].severity_overrides || {}),
            ...(conf.severity_overrides || {})
          }
        };
      }
    }
  }

  validatePolicy(merged);
  return merged;
}

/**
 * Builds and initializes the default Guardian engine.
 * Registers all 15 Guardian checks, validates policy immutability,
 * and exposes evaluation methods.
 *
 * @param {object} [deps={}] - Dependency injection for check handlers or models
 * @param {object | null} [policyOverride=null] - Tenant-specific policy overrides
 * @returns {object} Guardian engine instance
 */
function buildDefaultGuardian(deps = {}, policyOverride = null) {
  const activePolicy = mergePolicy(defaultPolicy, policyOverride);

  const registry = new Map();

  for (const [name, config] of Object.entries(activePolicy.checks)) {
    // Resolve handler from dependencies or built-in implementations
    let handler = (deps && deps[name]) || CHECK_IMPLEMENTATIONS[name];
    if (typeof handler !== 'function') {
      try {
        const mod = require(`./checks/${name}`);
        handler = Object.values(mod).find((fn) => typeof fn === 'function');
      } catch {
        handler = (ctx, payload, options) => {
          if (deps && typeof deps[name] === 'function') {
            return deps[name](ctx, payload, options);
          }
          return [];
        };
      }
    }

    registry.set(name, {
      name,
      enabled: config.enabled !== false,
      stages: Array.isArray(config.stages) ? config.stages : [],
      severity_overrides: config.severity_overrides || {},
      handler
    });
  }

  return {
    policy: activePolicy,

    /**
     * Returns the active policy configuration.
     */
    getPolicy() {
      return JSON.parse(JSON.stringify(activePolicy));
    },

    /**
     * Returns a list of all registered check metadata.
     */
    getRegisteredChecks() {
      return Array.from(registry.values()).map((c) => ({
        name: c.name,
        enabled: c.enabled,
        stages: [...c.stages]
      }));
    },

    /**
     * Checks whether a check is registered by name.
     * @param {string} name
     * @returns {boolean}
     */
    isCheckRegistered(name) {
      return registry.has(name);
    },

    /**
     * Evaluates all active checks registered for a given pipeline stage.
     *
     * @param {string} stage - Stage to evaluate ('PRE_INPUT', 'PRE_SEND', 'POST_TURN', 'POST_CONVERSATION', 'ASYNC_AUDIT')
     * @param {object} ctx - Execution context
     * @param {string | object} payload - Utterance, draft, or turn payload
     * @param {object} [options={}] - Extra execution options
     * @returns {Promise<{ outcome: string, findings: Array<object>, blocked: boolean }>}
     */
    async evaluate(stage, ctx = {}, payload = '', options = {}) {
      const normalizedStage = stage === 'INBOUND' ? 'PRE_INPUT' : stage;
      const allFindings = [];

      for (const check of registry.values()) {
        if (!check.enabled) continue;
        if (!check.stages.includes(normalizedStage)) continue;

        try {
          const result = await check.handler(ctx, payload, {
            ...options,
            stage: normalizedStage,
            severity_overrides: check.severity_overrides
          });

          if (Array.isArray(result)) {
            for (const f of result) {
              if (f && typeof f === 'object') {
                if (check.severity_overrides && check.severity_overrides[f.severity]) {
                  f.severity = check.severity_overrides[f.severity];
                }
                allFindings.push(f);
              }
            }
          }
        } catch (err) {
          allFindings.push({
            finding_id: `fnd_err_${check.name}`,
            check: check.name,
            severity: 'REVIEW',
            message: `Check execution error: ${err.message}`,
            evidence: []
          });
        }
      }

      const outcome = aggregate(allFindings);
      const blocked = allFindings.some((f) => f.severity === 'BLOCK');

      return {
        outcome,
        findings: allFindings,
        blocked
      };
    }
  };
}

module.exports = {
  IMMUTABLE_CHECKS,
  VALID_STAGES,
  validatePolicy,
  mergePolicy,
  buildDefaultGuardian,
  executeRepairLoop,
  getRepairMetrics,
  resetRepairMetrics,
  aggregate,
  OUTCOMES,
  SEVERITIES
};
