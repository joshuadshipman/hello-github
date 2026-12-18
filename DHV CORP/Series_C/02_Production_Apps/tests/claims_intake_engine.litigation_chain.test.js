'use strict';

/**
 * Test suite for REDTEAM-EVIDENCE-LITIGATION-CHAIN-01 (claims_intake_engine.js):
 * 1. SHA-256 determinism/integrity for audio, transcript, and summary.
 * 2. buildChainOfCustodyRecord bundles model ID / prompt version / parameters / tool calls.
 * 3. verifyFactPreservation catches a dropped caller-stated injury/damage/party fact.
 * 4. appendReviewerEditAudit captures reviewer ID, timestamp, and an exact field diff
 *    without mutating the prior audit log (append-only chain of custody).
 */

const assert = require('assert');
const crypto = require('crypto');
const {
  sha256Hex,
  buildChainOfCustodyRecord,
  verifyFactPreservation,
  appendReviewerEditAudit,
} = require('../claims_intake_engine');

function run() {
  // 1. sha256Hex determinism + tamper detection on audio bytes
  const audioBuffer = crypto.randomBytes(256);
  const hashA = sha256Hex(audioBuffer);
  const hashB = sha256Hex(Buffer.from(audioBuffer));
  assert.strictEqual(hashA, hashB, 'sha256Hex must be deterministic for identical audio bytes');
  const tamperedBuffer = Buffer.from(audioBuffer);
  tamperedBuffer[0] = tamperedBuffer[0] ^ 0xff;
  const hashTampered = sha256Hex(tamperedBuffer);
  assert.notStrictEqual(hashA, hashTampered, 'a single flipped byte in the audio must change the hash');
  assert.strictEqual(hashA.length, 64, 'SHA-256 hex digest must be 64 characters');
  console.log('PASS: sha256Hex deterministic + tamper-sensitive on raw audio bytes');

  // 2. buildChainOfCustodyRecord bundles every DoD-required field
  const transcriptText = 'Caller stated: I was rear-ended, my bumper is dented and my wrist is injured. The other driver fled.';
  const summaryText = 'Collision claim: caller reports a dented bumper and an injured wrist after being rear-ended by the other driver.';
  const record = buildChainOfCustodyRecord({
    audioBuffer,
    transcriptText,
    summaryText,
    modelId: 'local-ollama/llama3.1:8b',
    promptVersion: 'fnol-intake-v7',
    parameters: { temperature: 0.2, maxTokens: 512 },
    toolCalls: [{ name: 'detectLossType', args: { text: transcriptText } }],
  });
  assert.strictEqual(record.audioSha256, sha256Hex(audioBuffer), 'record must hash the exact audio bytes passed in');
  assert.strictEqual(record.transcriptSha256, sha256Hex(transcriptText));
  assert.strictEqual(record.summarySha256, sha256Hex(summaryText));
  assert.strictEqual(record.modelId, 'local-ollama/llama3.1:8b');
  assert.strictEqual(record.promptVersion, 'fnol-intake-v7');
  assert.strictEqual(record.parameters.temperature, 0.2);
  assert.strictEqual(record.toolCalls.length, 1);
  assert.ok(record.generatedAt, 'record must carry a generation timestamp');
  assert.throws(() => Object.assign(record, { modelId: 'tampered' }) && (record.modelId = 'tampered'), /Cannot assign/, 'record must be frozen/immutable');
  assert.strictEqual(record.modelId, 'local-ollama/llama3.1:8b', 'frozen record must reject mutation');
  console.log('PASS: buildChainOfCustodyRecord bundles audio/transcript/summary hashes + model/prompt/params/tool-calls, and is immutable');

  // 2b. buildChainOfCustodyRecord fails loud on missing required evidence (never a silent partial exhibit)
  assert.throws(() => buildChainOfCustodyRecord({ transcriptText, summaryText, modelId: 'x' }), /audioBuffer/, 'missing audio must fail loud');
  assert.throws(() => buildChainOfCustodyRecord({ audioBuffer, summaryText, modelId: 'x' }), /transcriptText/, 'missing transcript must fail loud');
  console.log('PASS: buildChainOfCustodyRecord fails loud on missing audio/transcript');

  // 3. verifyFactPreservation: complete summary passes
  const completePass = verifyFactPreservation(transcriptText, summaryText);
  assert.strictEqual(completePass.pass, true, 'summary containing the stated injury + damage facts must pass');
  assert.ok(completePass.statedFactCount >= 2, 'must have extracted at least the injury and damage facts');
  console.log('PASS: verifyFactPreservation passes when caller-stated facts survive into the summary');

  // 3b. verifyFactPreservation: a summary that drops the injury fact must FAIL, not silently pass
  const incompleteSummary = 'Collision claim: caller reports a dented bumper after being rear-ended.';
  const incompletePass = verifyFactPreservation(transcriptText, incompleteSummary);
  assert.strictEqual(incompletePass.pass, false, 'summary missing the stated injury fact must fail the check');
  assert.ok(incompletePass.missingFacts.some((f) => f.category === 'injury'), 'missing-fact list must name the dropped injury fact');
  console.log('PASS: verifyFactPreservation FAILS when a caller-stated injury is dropped from the summary (impeachment-evidence guard)');

  // 4. appendReviewerEditAudit: append-only, captures reviewer ID / timestamp / exact diff
  const emptyLog = [];
  const logAfterEdit1 = appendReviewerEditAudit(emptyLog, {
    reviewerId: 'adjuster-4471',
    before: { policyNumber: 'ABC123', injuryStatus: null },
    after: { policyNumber: 'ABC123', injuryStatus: 'wrist injury reported' },
  });
  assert.strictEqual(emptyLog.length, 0, 'original log array must never be mutated');
  assert.strictEqual(logAfterEdit1.length, 1);
  assert.strictEqual(logAfterEdit1[0].reviewerId, 'adjuster-4471');
  assert.ok(logAfterEdit1[0].timestamp, 'audit entry must carry a timestamp');
  assert.deepStrictEqual(Object.keys(logAfterEdit1[0].diff), ['injuryStatus'], 'diff must contain ONLY the field that actually changed');
  assert.strictEqual(logAfterEdit1[0].diff.injuryStatus.before, null);
  assert.strictEqual(logAfterEdit1[0].diff.injuryStatus.after, 'wrist injury reported');
  const logAfterEdit2 = appendReviewerEditAudit(logAfterEdit1, {
    reviewerId: 'adjuster-9902',
    before: { policyNumber: 'ABC123' },
    after: { policyNumber: 'XYZ999' },
  });
  assert.strictEqual(logAfterEdit1.length, 1, 'prior log entry must remain untouched by a later append');
  assert.strictEqual(logAfterEdit2.length, 2, 'audit log must be append-only, preserving history');
  console.log('PASS: appendReviewerEditAudit is append-only and captures reviewer ID + timestamp + exact field diff');

  console.log('\nALL TESTS PASSED (6 assertion groups) for REDTEAM-EVIDENCE-LITIGATION-CHAIN-01');
}

run();
