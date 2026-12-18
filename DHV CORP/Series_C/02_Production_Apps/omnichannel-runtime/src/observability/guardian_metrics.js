'use strict';

/**
 * Guardian metrics for the omnichannel runtime observability layer.
 *
 * Exposes Prometheus-compatible counters:
 *   - guardian_outcome_total{outcome,stage}
 *   - guardian_finding_total{check,severity}
 *   - guardian_repair_total{result}
 *   - unsupported_answer_detected_total
 *
 * The unsupported_answer_detected_total counter is incremented whenever a
 * finding is produced by either the `unsupported_claims` or `missing_evidence`
 * checks.
 */

const METRIC_NAMES = Object.freeze({
  OUTCOME: 'guardian_outcome_total',
  FINDING: 'guardian_finding_total',
  REPAIR: 'guardian_repair_total',
  UNSUPPORTED_ANSWER: 'unsupported_answer_detected_total',
});

const UNSUPPORTED_ANSWER_CHECKS = Object.freeze([
  'unsupported_claims',
  'missing_evidence',
]);

const VALID_OUTCOMES = Object.freeze([
  'pass',
  'fail',
  'error',
  'skipped',
]);

const VALID_STAGES = Object.freeze([
  'preflight',
  'generation',
  'postflight',
  'repair',
]);

const VALID_SEVERITIES = Object.freeze([
  'info',
  'low',
  'medium',
  'high',
  'critical',
]);

const VALID_REPAIR_RESULTS = Object.freeze([
  'success',
  'failure',
  'skipped',
]);

function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError(`${label} must be a non-empty string`);
  }
}

function assertEnum(value, allowed, label) {
  assertNonEmptyString(value, label);
  if (!allowed.includes(value)) {
    throw new RangeError(
      `${label} must be one of [${allowed.join(', ')}], received "${value}"`,
    );
  }
}

function escapeLabelValue(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/"/g, '\\"');
}

function serializeLabels(labels) {
  const keys = Object.keys(labels).sort();
  if (keys.length === 0) {
    return '';
  }
  const parts = keys.map(
    (key) => `${key}="${escapeLabelValue(labels[key])}"`,
  );
  return `{${parts.join(',')}}`;
}

class Counter {
  constructor(name, help, labelNames) {
    this.name = name;
    this.help = help;
    this.labelNames = Object.freeze([...labelNames]);
    this._values = new Map();
  }

  _key(labels) {
    return this.labelNames
      .map((labelName) => `${labelName}=${labels[labelName]}`)
      .join('\u0000');
  }

  _normalizeLabels(labels) {
    const normalized = {};
    for (const labelName of this.labelNames) {
      const value = labels[labelName];
      assertNonEmptyString(value, `label "${labelName}"`);
      normalized[labelName] = value;
    }
    return normalized;
  }

  inc(labels = {}, amount = 1) {
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) {
      throw new TypeError('amount must be a non-negative finite number');
    }
    const normalized = this._normalizeLabels(labels);
    const key = this._key(normalized);
    const current = this._values.get(key);
    if (current === undefined) {
      this._values.set(key, { labels: normalized, value: amount });
    } else {
      current.value += amount;
    }
  }

  get(labels = {}) {
    const normalized = this._normalizeLabels(labels);
    const entry = this._values.get(this._key(normalized));
    return entry === undefined ? 0 : entry.value;
  }

  reset() {
    this._values.clear();
  }

  collect() {
    const lines = [
      `# HELP ${this.name} ${this.help}`,
      `# TYPE ${this.name} counter`,
    ];
    const entries = [...this._values.values()].sort((a, b) => {
      const aKey = this._key(a.labels);
      const bKey = this._key(b.labels);
      if (aKey < bKey) return -1;
      if (aKey > bKey) return 1;
      return 0;
    });
    for (const entry of entries) {
      lines.push(
        `${this.name}${serializeLabels(entry.labels)} ${entry.value}`,
      );
    }
    return lines.join('\n');
  }
}

class GuardianMetrics {
  constructor() {
    this.outcomeTotal = new Counter(
      METRIC_NAMES.OUTCOME,
      'Total number of guardian outcomes by outcome and stage.',
      ['outcome', 'stage'],
    );
    this.findingTotal = new Counter(
      METRIC_NAMES.FINDING,
      'Total number of guardian findings by check and severity.',
      ['check', 'severity'],
    );
    this.repairTotal = new Counter(
      METRIC_NAMES.REPAIR,
      'Total number of guardian repair attempts by result.',
      ['result'],
    );
    this.unsupportedAnswerDetectedTotal = new Counter(
      METRIC_NAMES.UNSUPPORTED_ANSWER,
      'Total number of unsupported answer findings detected.',
      [],
    );
  }

  recordOutcome(outcome, stage) {
    assertEnum(outcome, VALID_OUTCOMES, 'outcome');
    assertEnum(stage, VALID_STAGES, 'stage');
    this.outcomeTotal.inc({ outcome, stage });
  }

  recordFinding(check, severity) {
    assertNonEmptyString(check, 'check');
    assertEnum(severity, VALID_SEVERITIES, 'severity');
    this.findingTotal.inc({ check, severity });
    if (UNSUPPORTED_ANSWER_CHECKS.includes(check)) {
      this.unsupportedAnswerDetectedTotal.inc();
    }
  }

  recordRepair(result) {
    assertEnum(result, VALID_REPAIR_RESULTS, 'result');
    this.repairTotal.inc({ result });
  }

  recordFindings(findings) {
    if (!Array.isArray(findings)) {
      throw new TypeError('findings must be an array');
    }
    for (const finding of findings) {
      if (finding === null || typeof finding !== 'object') {
        throw new TypeError('each finding must be an object');
      }
      this.recordFinding(finding.check, finding.severity);
    }
  }

  reset() {
    this.outcomeTotal.reset();
    this.findingTotal.reset();
    this.repairTotal.reset();
    this.unsupportedAnswerDetectedTotal.reset();
  }

  collect() {
    return [
      this.outcomeTotal.collect(),
      this.findingTotal.collect(),
      this.repairTotal.collect(),
      this.unsupportedAnswerDetectedTotal.collect(),
    ].join('\n');
  }
}

const defaultGuardianMetrics = new GuardianMetrics();

module.exports = {
  METRIC_NAMES,
  UNSUPPORTED_ANSWER_CHECKS,
  VALID_OUTCOMES,
  VALID_STAGES,
  VALID_SEVERITIES,
  VALID_REPAIR_RESULTS,
  Counter,
  GuardianMetrics,
  defaultGuardianMetrics,
};