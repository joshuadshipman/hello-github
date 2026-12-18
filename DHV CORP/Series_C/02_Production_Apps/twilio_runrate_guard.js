'use strict';
/**
 * twilio_runrate_guard.js — INGEST-VOICE-CHARTER-COO-CADENCE-01
 *
 * Hardened, ledger-only Twilio run-rate + audio-latency reader for the COO
 * weekly cadence (CHARTER-COO-CADENCE-01 §5). Pure local file reads: no
 * network module is loaded, no Twilio credential is read, nothing is sent.
 *
 * Hardening vs. the brief's `(twilio.projected || 0)`:
 *  - missing ledger         -> LEDGER_MISSING (never invents a value)
 *  - non-finite/negative $  -> TWILIO_METER_INVALID (no silent zero-coercion)
 *  - non-USD currency       -> TWILIO_METER_INVALID
 *  - stale snapshot         -> stale:true flag (caller decides; never hidden)
 *  - every figure carries `source:` provenance
 *  - audio latency p50/p95 from the Sales Bot interaction log vs a budget
 */
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  runratePath: 'data/ops/runrate.json',
  interactionsPath: 'data/salesbot/interactions.jsonl',
  maxSnapshotAgeHours: 48,
  latencyBudgetMs: 800, // p95 first-audio latency budget for Twilio media streams
};

function fail(code, msg) {
  const e = new Error(`${code}: ${msg}`);
  e.code = code;
  return e;
}

function abs(root, p) { return path.isAbsolute(p) ? p : path.join(root, p); }

function mustRead(root, p) {
  const a = abs(root, p);
  if (!fs.existsSync(a)) throw fail('LEDGER_MISSING', p);
  return fs.readFileSync(a, 'utf8');
}

function money(v, field) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
    throw fail('TWILIO_METER_INVALID', `${field}=${JSON.stringify(v)} must be a finite number >= 0`);
  }
  return Math.round(v * 100) / 100;
}

function readTwilioMeter(opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const root = o.root || process.env.DHV_ROOT || process.cwd();
  let rr;
  try { rr = JSON.parse(mustRead(root, o.runratePath)); }
  catch (err) {
    if (err.code) throw err;
    throw fail('LEDGER_PARSE', `${o.runratePath} ${err.message}`);
  }
  const t = rr && rr.twilio;
  if (!t || typeof t !== 'object') throw fail('TWILIO_METER_INVALID', 'runrate.twilio block absent');
  const currency = t.currency || 'USD';
  if (currency !== 'USD') throw fail('TWILIO_METER_INVALID', `currency=${currency} (USD only)`);
  const mtd = money(t.mtd, 'twilio.mtd');
  const projected = money(t.projected, 'twilio.projected');
  if (projected < mtd) throw fail('TWILIO_METER_INVALID', `projected ${projected} < mtd ${mtd}`);

  const asOf = Date.parse(t.as_of || rr.as_of || '');
  const now = o.now ? new Date(o.now).getTime() : Date.now();
  const ageH = Number.isFinite(asOf) ? (now - asOf) / 36e5 : null;
  const stale = ageH === null || ageH > o.maxSnapshotAgeHours;
  const minutes = t.voice_minutes == null ? null : money(t.voice_minutes, 'twilio.voice_minutes');

  return {
    mtd, projected, currency, stale,
    age_hours: ageH === null ? null : Math.round(ageH * 10) / 10,
    cost_per_voice_minute: minutes ? Math.round((mtd / minutes) * 10000) / 10000 : null,
    zero_spend: mtd === 0 && projected === 0,
    source: o.runratePath,
  };
}

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

function readAudioLatency(opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const root = o.root || process.env.DHV_ROOT || process.cwd();
  const lines = mustRead(root, o.interactionsPath).split(/\r?\n/).filter(l => l.trim());
  const samples = [];
  let rejected = 0;
  lines.forEach((l, i) => {
    let row;
    try { row = JSON.parse(l); }
    catch (err) { throw fail('LEDGER_PARSE', `${o.interactionsPath}:${i + 1} ${err.message}`); }
    if (row.channel && !/twilio/i.test(row.channel)) return;
    const ms = row.first_audio_latency_ms;
    if (typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 && ms < 60000) samples.push(ms);
    else rejected++;
  });
  samples.sort((a, b) => a - b);
  const p95 = percentile(samples, 95);
  return {
    count: samples.length,
    rejected,
    p50_ms: percentile(samples, 50),
    p95_ms: p95,
    budget_ms: o.latencyBudgetMs,
    within_budget: p95 !== null && p95 <= o.latencyBudgetMs,
    source: o.interactionsPath,
  };
}

function twilioWeeklyRows(opts = {}) {
  const m = readTwilioMeter(opts);
  const rows = [
    `Twilio projected: $${m.projected.toFixed(2)} (MTD $${m.mtd.toFixed(2)}) (source: ${m.source})${m.stale ? ' [STALE SNAPSHOT]' : ''}`,
  ];
  let lat = null;
  try { lat = readAudioLatency(opts); }
  catch (err) { if (err.code !== 'LEDGER_MISSING') throw err; }
  if (lat) {
    rows.push(`Twilio audio p95: ${lat.p95_ms === null ? 'n/a' : lat.p95_ms + 'ms'} / budget ${lat.budget_ms}ms ` +
      `(${lat.count} calls) ${lat.within_budget ? 'OK' : 'OVER'} (source: ${lat.source})`);
  }
  return { meter: m, latency: lat, rows };
}

module.exports = { DEFAULTS, readTwilioMeter, readAudioLatency, twilioWeeklyRows, percentile };
