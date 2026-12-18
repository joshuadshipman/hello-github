/**
 * Self-test for VOICE-PERSIST-01 call_evidence_store.js
 * Run: node _selftest_call_evidence_store.js   (exits 0 on pass, 1 on fail)
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const store = require('./call_evidence_store');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'call_evidence_selftest_'));
let failed = false;

function check(label, fn) {
  try { fn(); console.log('PASS - ' + label); }
  catch (e) { failed = true; console.log('FAIL - ' + label + ' :: ' + e.message); }
}

check('recordEvidence persists a row retrievable by callSid', () => {
  store.recordEvidence(dir, {
    callSid: 'CA-TEST-1', claimRef: 'FNOL-TEST-1',
    recordingSid: 'RE-1', recordingUrl: 'https://api.twilio.com/rec1.mp3',
    recordingDuration: '42', recordingStatus: 'completed',
  });
  const rows = store.getEvidenceByCallSid(dir, 'CA-TEST-1');
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].recordingUrl, 'https://api.twilio.com/rec1.mp3');
  assert.strictEqual(rows[0].recordingDuration, 42);
});

check('retrieval by claimRef finds the same row', () => {
  const rows = store.getEvidenceByClaimRef(dir, 'FNOL-TEST-1');
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].callSid, 'CA-TEST-1');
});

check('re-callback for same (callSid, recordingSid) upserts, does not duplicate', () => {
  store.recordEvidence(dir, {
    callSid: 'CA-TEST-1', claimRef: 'FNOL-TEST-1',
    recordingSid: 'RE-1', recordingUrl: 'https://api.twilio.com/rec1.mp3',
    recordingDuration: '43', recordingStatus: 'completed',
  });
  const rows = store.getEvidenceByCallSid(dir, 'CA-TEST-1');
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].recordingDuration, 43);
});

check('a second distinct recording on the same call is retained as a second row', () => {
  store.recordEvidence(dir, {
    callSid: 'CA-TEST-1', claimRef: 'FNOL-TEST-1',
    recordingSid: 'RE-2', recordingUrl: 'https://api.twilio.com/rec2.mp3',
    recordingDuration: '10', recordingStatus: 'completed',
  });
  const rows = store.getEvidenceByCallSid(dir, 'CA-TEST-1');
  assert.strictEqual(rows.length, 2);
});

check('missing callSid lookup returns empty, not a throw', () => {
  assert.deepStrictEqual(store.getEvidenceByCallSid(dir, 'CA-NEVER-EXISTED'), []);
});

check('corrupt store file is quarantined and self-heals instead of crashing', () => {
  const p = store.storePath(dir);
  fs.writeFileSync(p, '{not valid json', 'utf8');
  const row = store.recordEvidence(dir, {
    callSid: 'CA-TEST-2', recordingSid: 'RE-3',
    recordingUrl: 'https://api.twilio.com/rec3.mp3', recordingStatus: 'completed',
  });
  assert.strictEqual(row.callSid, 'CA-TEST-2');
  const rows = store.getEvidenceByCallSid(dir, 'CA-TEST-2');
  assert.strictEqual(rows.length, 1);
  const quarantined = fs.readdirSync(dir).filter(f => f.includes('.corrupt.'));
  assert.ok(quarantined.length >= 1, 'expected a quarantined .corrupt. file');
});

check('audio evidence write+read latency stays under 50ms (no network/vendor call on hot path)', () => {
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 20; i++) {
    store.recordEvidence(dir, {
      callSid: 'CA-PERF-' + i, recordingSid: 'RE-PERF-' + i,
      recordingUrl: 'https://api.twilio.com/perf' + i + '.mp3', recordingStatus: 'completed',
    });
    store.getEvidenceByCallSid(dir, 'CA-PERF-' + i);
  }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  console.log('    (20 write+read cycles took ' + ms.toFixed(2) + 'ms, avg ' + (ms / 20).toFixed(2) + 'ms/op)');
  assert.ok(ms / 20 < 50, 'expected avg < 50ms/op, got ' + (ms / 20).toFixed(2) + 'ms');
});

fs.rmSync(dir, { recursive: true, force: true });

if (failed) { console.log('\nSELFTEST RESULT: FAIL'); process.exit(1); }
console.log('\nSELFTEST RESULT: PASS (7/7)');
process.exit(0);
