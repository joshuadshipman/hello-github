'use strict';

const DEFAULT_TIMEOUT_MS = 2000;

const STAGES = Object.freeze({
  PRE_SEND: 'PRE_SEND',
  POST_TURN: 'POST_TURN',
  POST_CONVERSATION: 'POST_CONVERSATION',
});

const OUTCOMES = Object.freeze({
  PASS: 'PASS',
  REVIEW: 'REVIEW',
  BLOCK: 'BLOCK',
});

const VALID_STAGES = new Set(Object.values(STAGES));
const VALID_OUTCOMES = new Set(Object.values(OUTCOMES));

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeFinding(finding, checkName) {
  if (!isPlainObject(finding)) {
    return {
      check: checkName,
      severity: OUTCOMES.REVIEW,
      code: 'GUARDIAN_INVALID_FINDING',
      message: 'Check produced a non-object finding; treated as REVIEW (fail-closed).',
      details: { received: typeof finding },
    };
  }

  const severity = VALID_OUTCOMES.has(finding.severity)
    ? finding.severity
    : OUTCOMES.REVIEW;

  return {
    check: typeof finding.check === 'string' && finding.check.length > 0
      ? finding.check
      : checkName,
    severity,
    code: typeof finding.code === 'string' && finding.code.length > 0
      ? finding.code
      : 'GUARDIAN_FINDING',
    message: typeof finding.message === 'string'
      ? finding.message
      : '',
    details: isPlainObject(finding.details) ? finding.details : {},
  };
}

function reviewFinding(checkName, code, message, details) {
  return {
    check: checkName,
    severity: OUTCOMES.REVIEW,
    code,
    message,
    details: isPlainObject(details) ? details : {},
  };
}

function outcomeFromFindings(findings) {
  let outcome = OUTCOMES.PASS;
  for (const finding of findings) {
    if (finding.severity === OUTCOMES.BLOCK) {
      return OUTCOMES.BLOCK;
    }
    if (finding.severity === OUTCOMES.REVIEW) {
      outcome = OUTCOMES.REVIEW;
    }
  }
  return outcome;
}

function validateCheck(check, index) {
  if (!isPlainObject(check)) {
    throw new TypeError(`guardian check at index ${index} must be an object`);
  }
  if (typeof check.name !== 'string' || check.name.length === 0) {
    throw new TypeError(`guardian check at index ${index} must have a non-empty string name`);
  }
  if (!Array.isArray(check.stages) || check.stages.length === 0) {
    throw new TypeError(`guardian check "${check.name}" must declare a non-empty stages array`);
  }
  for (const stage of check.stages) {
    if (!VALID_STAGES.has(stage)) {
      throw new TypeError(`guardian check "${check.name}" declares unknown stage "${stage}"`);
    }
  }
  if (typeof check.run !== 'function') {
    throw new TypeError(`guardian check "${check.name}" must expose a run(ctx) function`);
  }
}

function validatePolicy(policy) {
  if (policy === undefined || policy === null) {
    return { timeoutMs: DEFAULT_TIMEOUT_MS };
  }
  if (!isPlainObject(policy)) {
    throw new TypeError('guardian policy must be an object when provided');
  }
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  if (policy.timeoutMs !== undefined) {
    if (typeof policy.timeoutMs !== 'number' || !Number.isFinite(policy.timeoutMs) || policy.timeoutMs <= 0) {
      throw new TypeError('guardian policy.timeoutMs must be a positive finite number');
    }
    timeoutMs = policy.timeoutMs;
  }
  return { timeoutMs };
}

function validateTimers(timers) {
  if (timers === undefined || timers === null) {
    return {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    };
  }
  if (!isPlainObject(timers)) {
    throw new TypeError('guardian timers must be an object when provided');
  }
  if (typeof timers.setTimeout !== 'function' || typeof timers.clearTimeout !== 'function') {
    throw new TypeError('guardian timers must expose setTimeout and clearTimeout functions');
  }
  return {
    setTimeout: timers.setTimeout.bind(timers),
    clearTimeout: timers.clearTimeout.bind(timers),
  };
}

function validateEvents(events) {
  if (events === undefined || events === null) {
    return null;
  }
  if (typeof events.append !== 'function') {
    throw new TypeError('guardian events must expose an append(event) function');
  }
  return events;
}

function createGuardian(options) {
  if (!isPlainObject(options)) {
    throw new TypeError('createGuardian(options) requires an options object');
  }

  const checks = options.checks === undefined ? [] : options.checks;
  if (!Array.isArray(checks)) {
    throw new TypeError('guardian checks must be an array');
  }
  checks.forEach(validateCheck);

  const policy = validatePolicy(options.policy);
  const timers = validateTimers(options.timers);
  const events = validateEvents(options.events);

  const checksByStage = new Map();
  for (const stage of VALID_STAGES) {
    checksByStage.set(stage, []);
  }
  for (const check of checks) {
    for (const stage of check.stages) {
      checksByStage.get(stage).push(check);
    }
  }

  function appendEvent(event) {
    if (!events) {
      return;
    }
    try {
      events.append(event);
    } catch (err) {
      // Event emission must never break evaluation; swallow and continue.
    }
  }

  function runCheckWithTimeout(check, ctx) {
    return new Promise((resolve) => {
      let settled = false;
      let timer = null;

      const finish = (findings) => {
        if (settled) {
          return;
        }
        settled = true;
        if (timer !== null) {
          timers.clearTimeout(timer);
          timer = null;
        }
        resolve(findings);
      };

      timer = timers.setTimeout(() => {
        finish([
          reviewFinding(
            check.name,
            'GUARDIAN_CHECK_TIMEOUT',
            `Check "${check.name}" exceeded the ${policy.timeoutMs}ms timeout; treated as REVIEW (fail-closed).`,
            { timeoutMs: policy.timeoutMs },
          ),
        ]);
      }, policy.timeoutMs);

      let result;
      try {
        result = check.run(ctx);
      } catch (err) {
        finish([
          reviewFinding(
            check.name,
            'GUARDIAN_CHECK_THREW',
            `Check "${check.name}" threw during evaluation; treated as REVIEW (fail-closed).`,
            { error: err && err.message ? String(err.message) : String(err) },
          ),
        ]);
        return;
      }

      Promise.resolve(result).then(
        (value) => {
          if (value === undefined || value === null) {
            finish([]);
            return;
          }
          if (!Array.isArray(value)) {
            finish([
              reviewFinding(
                check.name,
                'GUARDIAN_CHECK_INVALID_RESULT',
                `Check "${check.name}" returned a non-array result; treated as REVIEW (fail-closed).`,
                { received: typeof value },
              ),
            ]);
            return;
          }
          finish(value.map((finding) => normalizeFinding(finding, check.name)));
        },
        (err) => {
          finish([
            reviewFinding(
              check.name,
              'GUARDIAN_CHECK_REJECTED',
              `Check "${check.name}" rejected during evaluation; treated as REVIEW (fail-closed).`,
              { error: err && err.message ? String(err.message) : String(err) },
            ),
          ]);
        },
      );
    });
  }

  async function evaluate(stage, ctx) {
    if (!VALID_STAGES.has(stage)) {
      throw new TypeError(`guardian.evaluate received unknown stage "${stage}"`);
    }

    const stageChecks = checksByStage.get(stage);
    const findings = [];

    for (const check of stageChecks) {
      const checkFindings = await runCheckWithTimeout(check, ctx);
      for (const finding of checkFindings) {
        findings.push(finding);
      }
    }

    const outcome = outcomeFromFindings(findings);

    appendEvent({
      type: 'guardian.evaluated',
      stage,
      outcome,
      findings,
      timestamp: new Date().toISOString(),
    });

    return { outcome, findings };
  }

  function asHooks() {
    return {
      preSend: (ctx) => evaluate(STAGES.PRE_SEND, ctx),
      postTurn: (ctx) => evaluate(STAGES.POST_TURN, ctx),
    };
  }

  return { evaluate, asHooks };
}

module.exports = {
  createGuardian,
  STAGES,
  OUTCOMES,
  DEFAULT_TIMEOUT_MS,
};