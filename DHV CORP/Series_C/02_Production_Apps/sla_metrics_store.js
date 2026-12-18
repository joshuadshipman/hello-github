/**
 * SLA-METER-01 — local metrics sink for guarantee-clock instrumentation.
 *
 * No metrics store existed anywhere in this estate for the voice engines
 * (verified: no logMetric/metrics-table implementation found in
 * specialist_engines.js, claims_intake_engine.js, or voice_webhook_server.js
 * before this file). This is the minimal local, $0, no-network, no-new-dep
 * replacement: an append-only JSON-lines file. Same shape a real metrics
 * table would use (metric_key, metric_value, category, tags, timestamp) so a
 * future DB-backed store is a drop-in swap, not a rewrite.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_STORE_PATH = path.join(__dirname, 'data', 'sla_metrics.jsonl');

// Cross-system seam guard: a Twilio webhook retry or a late turn hitting an
// already-closed session (voice_webhook_server.js defers activeSessions
// deletion by 30s after isFinal) can drive specialist_engines.archiveCall a
// second time for the same callSid. Without a guard that silently
// double-writes the terminal SLA row, corrupting guarantee-clock stats
// downstream (a call counted as closed twice). In-memory, per-process —
// matches this store's existing no-DB, no-network scope.
const TERMINAL_METRIC_KEYS = new Set(['sla_clock_stop', 'sla_clock_orphan', 'sla_terminal']);
const seenTerminalKeys = new Set();

function recordSlaMetric(metricKey, metricValue, category, tags, storePath) {
  const p = storePath || DEFAULT_STORE_PATH;
  const callSid = tags && tags.callSid;
  if (TERMINAL_METRIC_KEYS.has(metricKey) && callSid) {
    const dedupeKey = metricKey + '|' + callSid;
    if (seenTerminalKeys.has(dedupeKey)) {
      console.error('[SLA_METRICS_STORE DUPLICATE TERMINAL]', metricKey, callSid, '- skipped to prevent double-counted SLA row');
      return { skipped: true, reason: 'duplicate_terminal', metric_key: metricKey, callSid: callSid };
    }
    seenTerminalKeys.add(dedupeKey);
  }
  const row = {
    timestamp: new Date().toISOString(),
    metric_key: metricKey,
    metric_value: typeof metricValue === 'number' && !Number.isNaN(metricValue) ? metricValue : null,
    category: category || 'sla',
    tags: tags || {}
  };
  try {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.appendFileSync(p, JSON.stringify(row) + '\n', 'utf8');
  } catch (e) {
    console.error('[SLA_METRICS_STORE WRITE ERROR]', e.message);
  }
  return row;
}

// Test-only escape hatch: the dedupe set is process-lifetime by design (it
// must survive across the many require() calls each webhook turn makes), so
// a deterministic test suite needs a way to reset it between cases.
function __resetTerminalDedupeForTests() {
  seenTerminalKeys.clear();
}

/** recordSlaTerminal: exported per SLA-METER-01 §4.3 for a guarantee's real
 * terminal action (lead dispatched / booking confirmed / alert sent). Left
 * unused by any vertical until that vertical's engine actually performs the
 * terminal action in code — calling this next to a console.log with no real
 * send behind it would be a fabricated proof and is explicitly forbidden. */
function recordSlaTerminal(callSid, specialist, terminalEvent, elapsedMs, storePath) {
  return recordSlaMetric('sla_terminal', elapsedMs, 'sla', { callSid, specialist, terminal: terminalEvent, elapsed_ms: elapsedMs }, storePath);
}

function readMetrics(storePath) {
  const p = storePath || DEFAULT_STORE_PATH;
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => { try { return JSON.parse(line); } catch (_) { return null; } })
    .filter(Boolean);
}

module.exports = { recordSlaMetric, recordSlaTerminal, readMetrics, DEFAULT_STORE_PATH, __resetTerminalDedupeForTests };
