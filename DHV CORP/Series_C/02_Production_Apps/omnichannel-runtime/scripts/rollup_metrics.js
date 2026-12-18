// RT/scripts/rollup_metrics.js
'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_METRICS_PATH = path.resolve(
  process.env.METRICS_SNAPSHOT_PATH || path.join(__dirname, '..', '..', 'data', 'metrics', 'snapshot.json')
);

const DEFAULT_ROLLUP_DIR = path.resolve(
  process.env.METRICS_ROLLUP_DIR || path.join(__dirname, '..', '..', 'data', 'metrics', 'rollups')
);

const ALLOWED_METRIC_KEYS = new Set([
  'requests_total',
  'requests_errors_total',
  'request_duration_ms_sum',
  'request_duration_ms_count',
  'active_connections',
  'queue_depth',
  'queue_processed_total',
  'queue_failed_total',
  'cache_hits_total',
  'cache_misses_total',
  'uptime_seconds',
  'memory_rss_bytes',
  'cpu_usage_ratio',
  'build_info',
  'started_at',
  'generated_at'
]);

const FORBIDDEN_KEY_PATTERN = /(email|e-mail|phone|ssn|social|address|name|user|customer|account|token|secret|password|ip|session|cookie|card|iban|passport|dob|birth)/i;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeMetrics(input, depth) {
  const level = typeof depth === 'number' ? depth : 0;
  if (level > 6) {
    return null;
  }
  if (input === null || input === undefined) {
    return null;
  }
  if (typeof input === 'number') {
    return Number.isFinite(input) ? input : null;
  }
  if (typeof input === 'boolean' || typeof input === 'string') {
    return input;
  }
  if (Array.isArray(input)) {
    const out = [];
    for (const item of input) {
      const sanitized = sanitizeMetrics(item, level + 1);
      if (sanitized !== null) {
        out.push(sanitized);
      }
    }
    return out;
  }
  if (isPlainObject(input)) {
    const out = {};
    for (const key of Object.keys(input)) {
      if (FORBIDDEN_KEY_PATTERN.test(key)) {
        continue;
      }
      if (level === 0 && !ALLOWED_METRIC_KEYS.has(key)) {
        continue;
      }
      const sanitized = sanitizeMetrics(input[key], level + 1);
      if (sanitized !== null) {
        out[key] = sanitized;
      }
    }
    return out;
  }
  return null;
}

function readSnapshot(metricsPath) {
  const target = metricsPath || DEFAULT_METRICS_PATH;
  let raw;
  try {
    raw = fs.readFileSync(target, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return {};
    }
    throw err;
  }
  if (!raw || raw.trim() === '') {
    return {};
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Invalid metrics snapshot JSON at ${target}: ${err.message}`);
  }
  if (!isPlainObject(parsed)) {
    throw new Error(`Metrics snapshot at ${target} must be a JSON object`);
  }
  return parsed;
}

function toFiniteNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function computeRollup(snapshot, date) {
  const sanitized = sanitizeMetrics(snapshot, 0) || {};
  const counters = {};
  const gauges = {};

  for (const key of Object.keys(sanitized)) {
    const value = sanitized[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      if (/_total$/.test(key) || /_count$/.test(key) || /_sum$/.test(key)) {
        counters[key] = value;
      } else {
        gauges[key] = value;
      }
    }
  }

  const requestsTotal = toFiniteNumber(counters.requests_total);
  const requestsErrors = toFiniteNumber(counters.requests_errors_total);
  const durationSum = toFiniteNumber(counters.request_duration_ms_sum);
  const durationCount = toFiniteNumber(counters.request_duration_ms_count);

  const errorRate =
    requestsTotal !== null && requestsTotal > 0 && requestsErrors !== null
      ? requestsErrors / requestsTotal
      : null;

  const avgLatencyMs =
    durationSum !== null && durationCount !== null && durationCount > 0
      ? durationSum / durationCount
      : null;

  return {
    date,
    generated_at: new Date().toISOString(),
    counters,
    gauges,
    derived: {
      error_rate: errorRate,
      avg_request_duration_ms: avgLatencyMs
    }
  };
}

function defaultSink(rollup, options) {
  const dir = (options && options.rollupDir) || DEFAULT_ROLLUP_DIR;
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, `${rollup.date}.json`);
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(rollup, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, filePath);
  return filePath;
}

function normalizeDate(input) {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      throw new Error('Invalid Date provided for rollup');
    }
    return input.toISOString().slice(0, 10);
  }
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return input;
  }
  if (typeof input === 'string' && input.trim() !== '') {
    const parsed = new Date(input);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
  }
  return new Date().toISOString().slice(0, 10);
}

function runRollup(options) {
  const opts = options || {};
  const date = normalizeDate(opts.date);
  const snapshot = readSnapshot(opts.metricsPath);
  const rollup = computeRollup(snapshot, date);
  const sink = typeof opts.sink === 'function' ? opts.sink : defaultSink;
  const result = sink(rollup, opts);
  return { rollup, result };
}

if (require.main === module) {
  try {
    const { rollup, result } = runRollup({
      date: process.argv[2],
      metricsPath: process.argv[3]
    });
    process.stdout.write(
      `${JSON.stringify({ ok: true, date: rollup.date, written: result })}\n`
    );
  } catch (err) {
    process.stderr.write(`${JSON.stringify({ ok: false, error: err.message })}\n`);
    process.exitCode = 1;
  }
}

module.exports = {
  ALLOWED_METRIC_KEYS,
  DEFAULT_METRICS_PATH,
  DEFAULT_ROLLUP_DIR,
  sanitizeMetrics,
  readSnapshot,
  computeRollup,
  defaultSink,
  normalizeDate,
  runRollup
};