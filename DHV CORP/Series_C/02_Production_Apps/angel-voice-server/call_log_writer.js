'use strict';
/**
 * call_log_writer.js — Local & Container JSONL Call Log Writer for angel-voice-server
 * ===================================================================================
 * Appends PII-scrubbed, structured call log entries to angel-voice-server/call_logs.jsonl
 * (overridable via CALL_LOGS_JSONL_PATH; falls back to os.tmpdir() on read-only container FS).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

let piiScrubber = null;
try { piiScrubber = require('./pii-log-scrubber'); } catch (_) {}
let parityGuards = null;
try { parityGuards = require('./trade_parity_guards'); } catch (_) {}

const DEFAULT_CALL_LOGS_PATH = path.join(__dirname, 'call_logs.jsonl');

function redactText(val) {
  if (val === null || val === undefined) return '';
  let out = String(val);
  if (parityGuards && typeof parityGuards.redactPII === 'function') {
    out = parityGuards.redactPII(out);
  }
  if (piiScrubber && typeof piiScrubber.scrubObjectPii === 'function') {
    const wrapped = piiScrubber.scrubObjectPii({ v: out });
    if (wrapped && typeof wrapped.v === 'string') out = wrapped.v;
  }
  return out;
}

function maskCallbackPhone(raw) {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length < 4) return null;
  return '***-***-' + digits.slice(-4);
}

function buildCallLogEntry(session = {}, ticket = {}, extra = {}) {
  const ref = ticket.ref || session.claimRef || ('SVC-' + Date.now());
  const rawCallback = ticket.callbackPhone || ticket.from || session.fromNumber || '';
  const slots = {
    callerName: ticket.callerName || (session.fnolData && session.fnolData.callerName) || null,
    callbackPhone: maskCallbackPhone(rawCallback),
    serviceAddress: redactText(ticket.serviceAddress || '') || null,
    issueSummary: redactText(ticket.issueSummary || ticket.problemDescription || '') || null,
    urgencyOrShutoff: redactText(ticket.urgencyOrShutoff || ticket.urgency || '') || null
  };
  const populatedSlotsCount = Object.values(slots).filter((v) => typeof v === 'string' && v.trim().length > 0).length;

  return {
    ts: new Date().toISOString(),
    event: extra.phase || (session.isComplete ? 'call_completed' : 'call_checkpoint'),
    callSid: String(session.callSid || ticket.callSid || ''),
    ref: String(ref),
    specialist: String(session.specialist || ticket.specialist || 'plumbing'),
    routeDid: String(session.routeDid || ticket.routeDid || (session.specialist === 'plumbing' ? '+17543342877' : '')),
    language: String(session.language || ticket.language || 'en'),
    mode: String(session.mode || ticket.mode || 'intake'),
    slots,
    populatedSlotsCount,
    preferredWindow: redactText(ticket.preferredWindow || '') || null,
    emergency: Boolean(ticket.emergency),
    containmentInstructionDelivered: Boolean(ticket.containmentInstructionDelivered),
    summaryConfirmed: Boolean(ticket.summaryConfirmed),
    smsConsent: Boolean(ticket.smsConsent),
    photoConsent: Boolean(ticket.photoConsent),
    leadRecorded: Boolean(ticket.leadRecorded),
    axiscore: typeof ticket.axiscore === 'number' ? ticket.axiscore : null,
    band: ticket.band || null,
    durationSec: typeof ticket.durationSec === 'number' ? ticket.durationSec : 0,
    transcriptExcerpt: redactText(String(session.transcript || ticket.transcript || '')).slice(-600)
  };
}

function appendCallLog(session = {}, ticket = {}, opts = {}) {
  if (process.env.SKIP_ARCHIVE_DISK_IO === 'true' && !opts.forceWrite) {
    return { written: false, reason: 'SKIP_ARCHIVE_DISK_IO' };
  }
  const entry = buildCallLogEntry(session, ticket, opts);
  const line = JSON.stringify(entry) + '\n';
  let targetPath = opts.logPath || process.env.CALL_LOGS_JSONL_PATH || DEFAULT_CALL_LOGS_PATH;

  const tryAppend = (p) => {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.appendFileSync(p, line, 'utf8');
    return p;
  };

  try {
    targetPath = tryAppend(targetPath);
  } catch (_) {
    targetPath = tryAppend(path.join(os.tmpdir(), 'angel-voice-server', 'call_logs.jsonl'));
  }
  return { written: true, logPath: targetPath, entry };
}

if (require.main === module && process.argv.includes('--self-test')) {
  const assert = require('assert');
  const tmpLog = path.join(os.tmpdir(), `call_log_writer_selftest_${process.pid}_${Date.now()}.jsonl`);
  try {
    const res = appendCallLog(
      {
        callSid: 'CA_SELFTEST_PLB_01',
        claimRef: 'SVC-PLB-90001',
        specialist: 'plumbing',
        fromNumber: '+17545550199',
        language: 'en',
        mode: 'intake',
        isComplete: true,
        transcript: 'Caller: My card is 4111 1111 1111 1111 and SSN 123-45-6789 at 123 Main St, Fort Lauderdale.'
      },
      {
        ref: 'SVC-PLB-90001',
        callerName: 'John Miller',
        callbackPhone: '754-555-0199',
        serviceAddress: '123 Main Street, Fort Lauderdale',
        issueSummary: 'Burst pipe under kitchen sink',
        urgencyOrShutoff: 'Emergency — Same-Day Priority Dispatch (water still running)',
        preferredWindow: 'today',
        emergency: true,
        containmentInstructionDelivered: true,
        summaryConfirmed: true,
        smsConsent: true,
        photoConsent: true,
        leadRecorded: true,
        axiscore: 100,
        band: 'EXCELLENT'
      },
      { logPath: tmpLog, forceWrite: true }
    );
    assert.strictEqual(res.written, true);
    assert.ok(fs.existsSync(tmpLog) && fs.statSync(tmpLog).size > 100, 'JSONL file must be non-empty');
    const raw = fs.readFileSync(tmpLog, 'utf8').trim();
    assert.ok(!/4111\s*1111|123-45-6789|754-555-0199/.test(raw), 'Raw PII must be scrubbed from call_logs.jsonl');
    const parsed = JSON.parse(raw);
    assert.strictEqual(parsed.populatedSlotsCount, 5);
    assert.strictEqual(parsed.slots.callbackPhone, '***-***-0199');
    assert.strictEqual(parsed.summaryConfirmed, true);
    assert.strictEqual(parsed.leadRecorded, true);
    console.log('[PASS] call_log_writer.js self-test passed (5/5 slots logged, PII scrubbed, JSONL valid).');
    process.exit(0);
  } finally {
    try { if (fs.existsSync(tmpLog)) fs.unlinkSync(tmpLog); } catch (_) {}
  }
}

module.exports = { buildCallLogEntry, appendCallLog, maskCallbackPhone, DEFAULT_CALL_LOGS_PATH };
