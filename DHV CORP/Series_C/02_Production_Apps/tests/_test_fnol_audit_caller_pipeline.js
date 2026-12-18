'use strict';

/**
 * _test_fnol_audit_caller_pipeline.js
 * Verification suite for BACKLOG-FAIL-P6c-002: fnol_audit_caller_pipeline.js
 */

const assert = require('assert');
const path = require('path');
const fs = require('fs');

const {
  DEFAULT_PERSONAS,
  TEXAS_4101_DISCLAIMER,
  MAX_PROMPT_CHARS,
  MAX_PROMPTS_PER_SESSION,
  DryModeLLM,
  makePersonaLLM,
  classifyLoss,
  normalizePolicyNumber,
  extractEntities,
  synthesizeAcord,
  verifyAcord,
  runAuditLoop
} = require('./fnol_audit_caller_pipeline.js');

async function runTests() {
  console.log('Running fnol_audit_caller_pipeline test suite...');

  // Test 1: File substance and zero-metered-dependencies check
  const targetPath = path.resolve(__dirname, 'fnol_audit_caller_pipeline.js');
  assert.ok(fs.existsSync(targetPath), 'Target file must physically exist');
  const stat = fs.statSync(targetPath);
  assert.ok(stat.size > 50, `File must be >50 bytes (actual: ${stat.size})`);
  const content = fs.readFileSync(targetPath, 'utf8');
  assert.ok(!content.includes('openai'), 'Must not contain external metered API bindings');
  assert.ok(!content.includes('anthropic'), 'Must not contain external metered API bindings');
  console.log('✔ Test 1: File substance and $0 compliance verified');

  // Test 2: Texas Insurance Code §4101 disclaimer verification
  assert.ok(TEXAS_4101_DISCLAIMER.includes('4101'), 'Must cite Texas Insurance Code §4101');
  assert.ok(TEXAS_4101_DISCLAIMER.toLowerCase().includes('preliminary'), 'Must declare preliminary status');
  console.log('✔ Test 2: Statutory §4101 disclaimer verified');

  // Test 3: Loss classification
  assert.strictEqual(classifyLoss('There was a severe collision at the intersection'), 'Collision');
  assert.strictEqual(classifyLoss('A severe hailstorm dented the hood and roof'), 'Weather/Hail');
  assert.strictEqual(classifyLoss('Water entered the basement and flooded the car'), 'Flood');
  assert.strictEqual(classifyLoss('The catalytic converter was stolen overnight'), 'Theft');
  assert.strictEqual(classifyLoss('A rock chipped the front windshield glass'), 'Glass');
  assert.strictEqual(classifyLoss('A fallen tree crushed the residential fence'), 'Property');
  assert.strictEqual(classifyLoss('The vehicle broke down and needs a tow truck'), 'Tow');
  console.log('✔ Test 3: Intent & Loss classification verified');

  // Test 4: Entity extraction & normalization
  const sampleTranscript = 'Caller: I had an auto collision on Lamar Blvd in TX. Policy number is FL dash 717207. My car is inoperable, I hurt my neck and called an ambulance. Police officer arrived and filed a crash report.';
  const entities = extractEntities(sampleTranscript);
  assert.strictEqual(entities.lossType, 'Collision');
  assert.strictEqual(entities.state, 'TX');
  assert.strictEqual(entities.injuries, true, 'Injuries should be flagged true');
  assert.strictEqual(entities.policeReport, true, 'Police report should be flagged true');
  console.log('✔ Test 4: Entity extraction and boolean triage flags verified');

  // Test 5: ACORD 125/140 Synthesis
  const acord = synthesizeAcord(entities, sampleTranscript);
  assert.strictEqual(acord.recordType, 'Preliminary');
  assert.strictEqual(acord.record_type, 'Preliminary');
  assert.strictEqual(acord.disclaimer, TEXAS_4101_DISCLAIMER);
  assert.strictEqual(acord.statutory_disclaimer, TEXAS_4101_DISCLAIMER);
  assert.strictEqual(acord.injuryTriage.injuriesReported, true);
  assert.strictEqual(acord.policeTelemetry.crashReportFiled, true);
  console.log('✔ Test 5: ACORD synthesis with preliminary record type verified');

  // Test 6: ACORD validation & schema verification
  const verification = verifyAcord(acord);
  assert.strictEqual(verification.valid, true);
  assert.strictEqual(verification.errors.length, 0);

  // Adversarial: Tampered record type
  const badAcord = { ...acord, recordType: 'Final Adjustment' };
  const badVerification = verifyAcord(badAcord);
  assert.strictEqual(badVerification.valid, false, 'Tampered recordType must be rejected');
  console.log('✔ Test 6: ACORD verification & adversarial tampering rejected');

  // Test 7: makePersonaLLM and DryModeLLM
  const autoLLM = makePersonaLLM('auto');
  assert.ok(autoLLM instanceof DryModeLLM);
  const genResult = await autoLLM.generate('Test prompt for auto intake');
  assert.strictEqual(genResult.personaId, 'persona-auto-001');
  assert.strictEqual(genResult.deterministic, true);
  assert.strictEqual(genResult.metered, false);
  assert.strictEqual(genResult.costUsd, 0.0);
  console.log('✔ Test 7: Deterministic DryModeLLM generator verified ($0 cost)');

  // Test 8: End-to-end runAuditLoop simulation
  const auditResults = await runAuditLoop(sampleTranscript);
  assert.strictEqual(auditResults.length, 4, 'Must evaluate 4 distinct FNOL personas');
  auditResults.forEach(res => {
    assert.strictEqual(res.metered, false);
    assert.strictEqual(res.costUsd, 0.0);
    assert.strictEqual(res.verification.valid, true);
    assert.strictEqual(res.acord.recordType, 'Preliminary');
  });
  console.log('✔ Test 8: Full audit loop evaluated 4 personas with 100% compliance');

  console.log('\nAll 8 tests in _test_fnol_audit_caller_pipeline.js PASSED successfully.');
}

runTests().catch(err => {
  console.error('Test Suite Failed:', err);
  process.exit(1);
});
