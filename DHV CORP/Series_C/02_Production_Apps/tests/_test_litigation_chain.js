#!/usr/bin/env node
/**
 * _test_litigation_chain.js — standalone verification for
 * REDTEAM-EVIDENCE-LITIGATION-CHAIN-01.
 *
 * Exercises the evidence-chain surface added to claims_intake_engine.js:
 *   1. storeImmutableAudio()   — write-once local WORM-equivalent storage
 *   2. buildEvidenceBundle()   — SHA-256 hash bundle + model/prompt/param provenance
 *   3. checkFactPreservation() — automated fact-preservation check (pass + fail cases)
 *   4. appendReviewerEditAuditLog() — append-only JSONL reviewer-edit audit trail
 *
 * $0 spend. Node built-ins only (fs, path, crypto, assert). No network calls.
 * Run with: node _test_litigation_chain.js   (from this directory)
 * Exits 0 on success, 1 on any failure.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');

const engine = require('./claims_intake_engine.js');

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    fn();
    pass++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    fail++;
    console.log(`  FAIL  ${name} — ${err.message}`);
  }
}

console.log('=== REDTEAM-EVIDENCE-LITIGATION-CHAIN-01 verification ===');

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------
// OS temp dir, never the repo tree: test evidence must not land in git.
const TEST_DIR = path.join(require('os').tmpdir(), 'dhv_litigation_chain_test');
const AUDIO_DIR = path.join(TEST_DIR, 'audio');
const AUDIT_LOG_PATH = path.join(TEST_DIR, 'audit_log.jsonl');

// Clean slate for a repeatable run (the WORM guarantee is about the module
// refusing to overwrite EXISTING evidence mid-run, not about test hygiene
// across separate invocations of this script).
if (fs.existsSync(TEST_DIR)) {
  // Files were written read-only (0o444); chmod back to writable so this
  // test harness itself can clean up between runs.
  const rmRecursiveWritable = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) rmRecursiveWritable(p);
      else fs.chmodSync(p, 0o666);
    }
  };
  rmRecursiveWritable(TEST_DIR);
  fs.rmSync(TEST_DIR, { recursive: true, force: true });
}

const fakeAudioBuffer = Buffer.from('FAKE-WAV-AUDIO-BYTES-' + 'x'.repeat(200), 'utf8');
const rawTranscript =
  "Caller: My name is Maria Gonzalez. I was rear-ended on Main Street. " +
  "My arm is broken and I was taken to the hospital by ambulance. " +
  "The other driver hit my bumper and the windshield is shattered. " +
  "Damages are estimated at $4,500.00. The other driver's name is John Smith.";

const summaryComplete =
  "Claimant Maria Gonzalez reported a collision on Main Street. Caller stated her arm is broken " +
  "and she was taken to the hospital by ambulance. The other driver hit my bumper and the windshield is shattered. " +
  "Damages are estimated at $4,500.00. Other driver identified as John Smith.";

// Intentionally OMITS the injury fact ("my arm is broken... hospital by ambulance")
// to prove the fact-checker catches a dropped fact.
const summaryIncomplete =
  "Claimant Maria Gonzalez reported a collision on Main Street. The other driver hit my bumper " +
  "and the windshield is shattered. Damages are estimated at $4,500.00.";

// ---------------------------------------------------------------------------
// 1. storeImmutableAudio — write-once WORM-equivalent storage
// ---------------------------------------------------------------------------
let storedAudio;
check('storeImmutableAudio writes the file and returns sha256/path/bytes', () => {
  storedAudio = engine.storeImmutableAudio(fakeAudioBuffer, 'CALL-TEST-001.wav', { dir: AUDIO_DIR });
  assert.ok(fs.existsSync(storedAudio.path), 'audio file should exist on disk');
  assert.strictEqual(storedAudio.bytes, fakeAudioBuffer.length);
  assert.match(storedAudio.sha256, /^[0-9a-f]{64}$/, 'sha256 must be 64-char hex');
});

check('stored audio file is read-only (mode has no write bits)', () => {
  const stat = fs.statSync(storedAudio.path);
  // eslint-disable-next-line no-bitwise
  const writeBitsSet = (stat.mode & 0o222) !== 0;
  assert.strictEqual(writeBitsSet, false, `expected no write bits, got mode ${stat.mode.toString(8)}`);
});

check('a second write to the same path throws (WORM refusal)', () => {
  assert.throws(
    () => engine.storeImmutableAudio(fakeAudioBuffer, 'CALL-TEST-001.wav', { dir: AUDIO_DIR }),
    /WORM VIOLATION/
  );
});

check('stored audio sha256 matches a manually computed crypto.createHash sha256', () => {
  const manual = crypto.createHash('sha256').update(fakeAudioBuffer).digest('hex');
  assert.strictEqual(storedAudio.sha256, manual);
});

// ---------------------------------------------------------------------------
// 2. buildEvidenceBundle — hash bundle + provenance
// ---------------------------------------------------------------------------
let bundle;
check('buildEvidenceBundle returns a full hash+provenance bundle', () => {
  bundle = engine.buildEvidenceBundle({
    callSid: 'CALL-TEST-001',
    audioFilePath: storedAudio.path,
    rawTranscript,
    modelId: 'claude-sonnet-5',
    promptVersion: 'claims-summary-prompt-v3',
    parameters: { temperature: 0.2, top_p: 0.9, max_tokens: 500 },
    toolCalls: [{ name: 'lookupPolicy', args: { policyNumber: 'POL-1234' } }],
    summaryText: summaryComplete,
  });
  assert.match(bundle.audioSha256, /^[0-9a-f]{64}$/);
  assert.match(bundle.transcriptSha256, /^[0-9a-f]{64}$/);
  assert.match(bundle.summarySha256, /^[0-9a-f]{64}$/);
  assert.strictEqual(bundle.modelId, 'claude-sonnet-5');
  assert.strictEqual(bundle.promptVersion, 'claims-summary-prompt-v3');
  assert.strictEqual(bundle.parameters.temperature, 0.2);
  assert.strictEqual(bundle.toolCalls.length, 1);
});

check('bundle audioSha256 matches manual hash of the stored audio file bytes', () => {
  const manual = crypto.createHash('sha256').update(fs.readFileSync(storedAudio.path)).digest('hex');
  assert.strictEqual(bundle.audioSha256, manual);
  assert.strictEqual(bundle.audioSha256, storedAudio.sha256);
});

check('bundle transcriptSha256 matches manual hash of the raw transcript string', () => {
  const manual = crypto.createHash('sha256').update(Buffer.from(rawTranscript, 'utf8')).digest('hex');
  assert.strictEqual(bundle.transcriptSha256, manual);
});

check('bundle summarySha256 matches manual hash of the summary text', () => {
  const manual = crypto.createHash('sha256').update(Buffer.from(summaryComplete, 'utf8')).digest('hex');
  assert.strictEqual(bundle.summarySha256, manual);
});

check('buildEvidenceBundle throws when required provenance fields are missing', () => {
  assert.throws(() => engine.buildEvidenceBundle({
    audioBuffer: fakeAudioBuffer, rawTranscript, summaryText: summaryComplete,
    // modelId / promptVersion intentionally omitted
  }));
});

// ---------------------------------------------------------------------------
// 3. checkFactPreservation — pass case (complete summary) + fail case (omitted fact)
// ---------------------------------------------------------------------------
let factsExtracted;
check('extractFacts pulls at least the injury, damage, and money facts out of the transcript', () => {
  factsExtracted = engine.extractFacts(rawTranscript);
  assert.ok(factsExtracted.length >= 3, `expected >=3 facts, got ${factsExtracted.length}: ${JSON.stringify(factsExtracted)}`);
  assert.ok(factsExtracted.some(f => f.includes('$4,500.00')), 'should extract the dollar amount verbatim');
});

check('checkFactPreservation PASSES (pass=true, no missing facts) for the complete summary', () => {
  const result = engine.checkFactPreservation(rawTranscript, summaryComplete);
  assert.strictEqual(result.pass, true, `expected pass=true, missing=${JSON.stringify(result.missingFacts)}`);
  assert.strictEqual(result.missingFacts.length, 0);
  assert.ok(result.totalFacts > 0);
});

check('checkFactPreservation FAILS (pass=false, missing fact listed) for the incomplete summary', () => {
  const result = engine.checkFactPreservation(rawTranscript, summaryIncomplete);
  assert.strictEqual(result.pass, false, 'expected pass=false when a fact was omitted');
  assert.ok(result.missingFacts.length >= 1, 'expected at least one missing fact');
  const missingJoined = result.missingFacts.join(' | ').toLowerCase();
  assert.ok(
    missingJoined.includes('hospital') || missingJoined.includes('broken') || missingJoined.includes('ambulance'),
    `expected the omitted injury fact to be listed as missing, got: ${JSON.stringify(result.missingFacts)}`
  );
});

// ---------------------------------------------------------------------------
// 4. appendReviewerEditAuditLog — append-only JSONL audit trail
// ---------------------------------------------------------------------------
check('appendReviewerEditAuditLog appends a new JSON-lines entry with reviewerId/timestamp/diff', () => {
  const before = summaryIncomplete;
  const after = summaryComplete;
  const linesBefore = fs.existsSync(AUDIT_LOG_PATH) ? fs.readFileSync(AUDIT_LOG_PATH, 'utf8').split(/\n/).filter(Boolean).length : 0;

  const entry = engine.appendReviewerEditAuditLog({
    reviewerId: 'reviewer-jd-001',
    callSid: 'CALL-TEST-001',
    beforeText: before,
    afterText: after,
    auditLogPath: AUDIT_LOG_PATH,
  });

  assert.strictEqual(entry.reviewerId, 'reviewer-jd-001');
  assert.ok(entry.timestamp && !Number.isNaN(Date.parse(entry.timestamp)), 'timestamp must be a valid ISO string');
  assert.ok(Array.isArray(entry.diff) && entry.diff.length > 0, 'diff must be a non-empty array');
  assert.ok(entry.diff.some(d => d.type === 'added' || d.type === 'removed'), 'diff must show at least one changed line');

  assert.ok(fs.existsSync(AUDIT_LOG_PATH), 'audit log file must exist');
  const linesAfter = fs.readFileSync(AUDIT_LOG_PATH, 'utf8').split(/\n/).filter(Boolean);
  assert.strictEqual(linesAfter.length, linesBefore + 1, 'exactly one new line should be appended');

  const lastEntry = JSON.parse(linesAfter[linesAfter.length - 1]);
  assert.strictEqual(lastEntry.reviewerId, 'reviewer-jd-001');
  assert.strictEqual(lastEntry.before, before);
  assert.strictEqual(lastEntry.after, after);
});

check('appendReviewerEditAuditLog is append-only across multiple calls (log grows, never truncates)', () => {
  const before1 = fs.readFileSync(AUDIT_LOG_PATH, 'utf8').split(/\n/).filter(Boolean).length;
  engine.appendReviewerEditAuditLog({
    reviewerId: 'reviewer-jd-002',
    callSid: 'CALL-TEST-001',
    beforeText: 'line A\nline B',
    afterText: 'line A\nline C',
    auditLogPath: AUDIT_LOG_PATH,
  });
  const after1 = fs.readFileSync(AUDIT_LOG_PATH, 'utf8').split(/\n/).filter(Boolean).length;
  assert.strictEqual(after1, before1 + 1);
});

check('appendReviewerEditAuditLog throws without a reviewerId', () => {
  assert.throws(() => engine.appendReviewerEditAuditLog({ beforeText: 'a', afterText: 'b', auditLogPath: AUDIT_LOG_PATH }));
});

// ---------------------------------------------------------------------------
// 5. Hardened fact preservation — critical tokens may not be paraphrased away
// ---------------------------------------------------------------------------
check('fact check FAILS when the dollar amount is changed ($4,500.00 -> $1,500.00)', () => {
  const r = engine.checkFactPreservation(rawTranscript, summaryComplete.replace('$4,500.00', '$1,500.00'));
  assert.strictEqual(r.pass, false);
  assert.ok(r.missingFacts.some(f => f.includes('4,500')), JSON.stringify(r.missingFacts));
});

check('fact check FAILS when a party name is dropped (John Smith omitted)', () => {
  const r = engine.checkFactPreservation(rawTranscript, summaryComplete.replace('Other driver identified as John Smith.', 'Other driver identified.'));
  assert.strictEqual(r.pass, false);
  assert.ok(r.missingFacts.some(f => f.includes('John Smith')), JSON.stringify(r.missingFacts));
});

check('fact check FAILS when an injury keyword is dropped even with high word overlap', () => {
  const r = engine.checkFactPreservation(rawTranscript, summaryComplete.replace('by ambulance', 'by car'));
  assert.strictEqual(r.pass, false);
  assert.ok(r.missingFacts.some(f => f.includes('ambulance')), JSON.stringify(r.missingFacts));
});

check('fact check uses whole words ("harm" does not satisfy "arm")', () => {
  // 2 significant words (arm, hurt): substring matching would score "harm" as 2/2.
  const t = 'Caller: My arm hurt.';
  assert.strictEqual(engine.checkFactPreservation(t, 'Caller said arm hurt.').pass, true);
  assert.strictEqual(engine.checkFactPreservation(t, 'Caller said harm hurt.').pass, false);
});

// ---------------------------------------------------------------------------
// 6. Hash-chained reviewer audit log is tamper-evident
// ---------------------------------------------------------------------------
check('reviewer audit log entries are hash-chained and verify clean', () => {
  const lines = fs.readFileSync(AUDIT_LOG_PATH, 'utf8').split(/\n/).filter(Boolean).map(JSON.parse);
  assert.strictEqual(lines[0].prevHash, '0'.repeat(64));
  assert.strictEqual(lines[1].prevHash, lines[0].entryHash);
  assert.match(lines[0].beforeSha256, /^[0-9a-f]{64}$/);
  const v = engine.verifyHashChain(AUDIT_LOG_PATH);
  assert.deepStrictEqual([v.valid, v.entries], [true, 2]);
});

check('editing a past reviewer entry breaks the chain at that line', () => {
  const tampered = path.join(TEST_DIR, 'audit_log_tampered.jsonl');
  const lines = fs.readFileSync(AUDIT_LOG_PATH, 'utf8').split(/\n/).filter(Boolean);
  const first = JSON.parse(lines[0]); first.reviewerId = 'someone-else';
  lines[0] = JSON.stringify(first);
  fs.writeFileSync(tampered, lines.join('\n') + '\n');
  const v = engine.verifyHashChain(tampered);
  assert.strictEqual(v.valid, false);
  assert.strictEqual(v.brokenAt, 0);
});

check('deleting a past reviewer entry breaks the chain', () => {
  const tampered = path.join(TEST_DIR, 'audit_log_deleted.jsonl');
  const lines = fs.readFileSync(AUDIT_LOG_PATH, 'utf8').split(/\n/).filter(Boolean);
  fs.writeFileSync(tampered, lines.slice(1).join('\n') + '\n');
  assert.strictEqual(engine.verifyHashChain(tampered).valid, false);
});

// ---------------------------------------------------------------------------
// 7. sealIntakeRecord — end-to-end sealed, verifiable intake record
// ---------------------------------------------------------------------------
const SEAL_DIR = path.join(TEST_DIR, 'sealed');
const sealBase = {
  audioBuffer: fakeAudioBuffer, rawTranscript, modelId: 'claude-sonnet-5', promptVersion: 'claims-summary-prompt-v3',
  parameters: { temperature: 0.2 }, toolCalls: [{ name: 'lookupPolicy', args: { policyNumber: 'POL-1234' } }], evidenceDir: SEAL_DIR,
};
let sealed;
check('sealIntakeRecord writes audio + record + ledger and marks a complete summary READY_FOR_REVIEW', () => {
  sealed = engine.sealIntakeRecord({ ...sealBase, callSid: 'CA-SEAL-001', summaryText: summaryComplete });
  assert.strictEqual(sealed.reviewStatus, 'READY_FOR_REVIEW');
  assert.match(sealed.recordSha256, /^[0-9a-f]{64}$/);
  for (const k of ['audioSha256', 'transcriptSha256', 'summarySha256']) assert.match(sealed.evidence[k], /^[0-9a-f]{64}$/);
  assert.strictEqual(sealed.evidence.modelId, 'claude-sonnet-5');
  assert.strictEqual(sealed.evidence.toolCalls[0].name, 'lookupPolicy');
  assert.strictEqual((fs.statSync(sealed.recordPath).mode & 0o222), 0, 'sealed record must be read-only');
  assert.strictEqual(engine.verifyIntakeRecord(sealed.recordPath).valid, true);
});

check('sealIntakeRecord marks an omitting summary HOLD_FACT_OMISSION and chains a second ledger line', () => {
  const held = engine.sealIntakeRecord({ ...sealBase, callSid: 'CA-SEAL-002', summaryText: summaryIncomplete });
  assert.strictEqual(held.reviewStatus, 'HOLD_FACT_OMISSION');
  assert.ok(held.factPreservation.missingFacts.length >= 1);
  const ledger = path.join(SEAL_DIR, 'custody_ledger.jsonl');
  const v = engine.verifyHashChain(ledger);
  assert.deepStrictEqual([v.valid, v.entries], [true, 2]);
  const last = JSON.parse(fs.readFileSync(ledger, 'utf8').trim().split('\n').pop());
  assert.strictEqual(last.prevHash, sealed.ledgerEntryHash);
});

check('re-sealing the same callSid is refused (WORM)', () => {
  assert.throws(() => engine.sealIntakeRecord({ ...sealBase, callSid: 'CA-SEAL-001', summaryText: summaryComplete }), /WORM VIOLATION/);
});

check('verifyEvidenceBundle detects an altered summary; verifyIntakeRecord detects an altered record', () => {
  const audioPath = path.join(SEAL_DIR, 'audio', 'CA-SEAL-001.wav');
  assert.strictEqual(engine.verifyEvidenceBundle(sealed.evidence, { audioFilePath: audioPath, rawTranscript, summaryText: summaryComplete }).valid, true);
  const bad = engine.verifyEvidenceBundle(sealed.evidence, { audioFilePath: audioPath, rawTranscript, summaryText: summaryComplete + ' edited' });
  assert.deepStrictEqual(bad.mismatches, ['summarySha256']);
  const copy = path.join(SEAL_DIR, 'records', 'CA-SEAL-001.tampered.json');
  const rec = JSON.parse(fs.readFileSync(sealed.recordPath, 'utf8'));
  rec.factPreservation.missingFacts = []; rec.reviewStatus = 'READY_FOR_REVIEW'; rec.evidence.modelId = 'other-model';
  fs.writeFileSync(copy, JSON.stringify(rec));
  const vr = engine.verifyIntakeRecord(copy);
  assert.strictEqual(vr.valid, false);
  assert.ok(vr.problems.some(p => p.includes('recordSha256')));
});

// ---------------------------------------------------------------------------
// 8. Instance API — engine.sealSession / engine.recordReviewerEdit on a real session
// ---------------------------------------------------------------------------
const SESSION_DIR = path.join(TEST_DIR, 'session');
let liveSession;
check('sealIntakeRecord with bad provenance throws BEFORE writing audio (WORM slot not burned)', () => {
  assert.throws(() => engine.sealIntakeRecord({ ...sealBase, evidenceDir: SESSION_DIR, callSid: 'CA-BADPROV', modelId: undefined, summaryText: summaryComplete }));
  assert.strictEqual(fs.existsSync(path.join(SESSION_DIR, 'audio', 'CA-BADPROV.wav')), false);
});

check('callerStatements keeps only Caller: lines', () => {
  const t = '\nAI Agent Angel: Hi, is anyone injured?\nCaller: My arm is broken.\nExecutive Narrator: demo';
  assert.strictEqual(engine.callerStatements(t), 'Caller: My arm is broken.');
});

check('engine.sealSession seals a real session transcript; fact check uses caller lines only', () => {
  liveSession = engine.createSession('CA-LIVE-001', '+15550001111', 'Acme', 'en');
  liveSession.transcript =
    '\nAI Agent Angel: Tell me what happened. Was anyone taken to the hospital by ambulance?' +
    '\nCaller: My name is Maria Gonzalez. I was rear-ended on Main Street.' +
    '\nCaller: The windshield is shattered. Damages are estimated at $4,500.00.';
  const summary = 'Caller name is Maria Gonzalez. She was rear-ended on Main Street. The windshield is shattered. Damages are estimated at $4,500.00.';
  const s = engine.sealSession(liveSession, { ...sealBase, evidenceDir: SESSION_DIR, summaryText: summary });
  // The AI's own question mentions hospital/ambulance; it must NOT be demanded of the summary.
  assert.strictEqual(s.reviewStatus, 'READY_FOR_REVIEW', JSON.stringify(s.factPreservation.missingFacts));
  assert.strictEqual(s.evidence.transcriptSha256, engine.sha256Hex(liveSession.transcript), 'full transcript is what gets hashed');
  assert.strictEqual(liveSession.evidenceSeal.recordSha256, s.recordSha256);
  assert.strictEqual(engine.verifyIntakeRecord(s.recordPath).valid, true);
});

check('engine.sealSession HOLDs when the summary drops a caller-stated damage fact', () => {
  const sess = engine.createSession('CA-LIVE-002', '+15550001111', 'Acme', 'en');
  sess.transcript = liveSession.transcript;
  const s = engine.sealSession(sess, { ...sealBase, evidenceDir: SESSION_DIR, summaryText: 'Maria Gonzalez was rear-ended on Main Street.' });
  assert.strictEqual(s.reviewStatus, 'HOLD_FACT_OMISSION');
  assert.ok(s.factPreservation.missingFacts.some(f => f.includes('4,500')), JSON.stringify(s.factPreservation.missingFacts));
  assert.throws(() => engine.sealSession(sess, { ...sealBase, evidenceDir: SESSION_DIR, summaryText: 'x' }), /WORM VIOLATION/);
});

check('engine.recordReviewerEdit logs reviewer/timestamp/diff bound to the seal, and refuses unsealed sessions', () => {
  const e = engine.recordReviewerEdit(liveSession, { reviewerId: 'adjuster-042', beforeText: 'Damages $4,500.00', afterText: 'Damages $4,500.00 (rear bumper, windshield)' });
  assert.strictEqual(e.reviewerId, 'adjuster-042');
  assert.strictEqual(e.recordSha256, liveSession.evidenceSeal.recordSha256);
  assert.ok(e.diff.some(d => d.type === 'added') && e.diff.some(d => d.type === 'removed'));
  assert.strictEqual(engine.verifyHashChain(path.join(SESSION_DIR, 'audit_log.jsonl')).valid, true);
  assert.throws(() => engine.recordReviewerEdit(engine.createSession('CA-UNSEALED'), { reviewerId: 'r', beforeText: 'a', afterText: 'b' }), /must be sealed/);
});

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
console.log('');
console.log(`=== ${pass} passed, ${fail} failed ===`);
if (fail > 0) {
  console.log('OVERALL: FAIL');
  process.exit(1);
} else {
  console.log('OVERALL: PASS');
  process.exit(0);
}
