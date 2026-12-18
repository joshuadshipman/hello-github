/**
 * neuro_cognitive_intake_engine.test.js
 * Comprehensive unit and integration test suite for Series C Neuro-Cognitive Intake Engine.
 *
 * Backlog Item: YT-SERIES-C-AF2B9DBC
 * Reference: "Every ADHD Symptom EXPLAINED in 12 Minutes" (ADHD Jesse, D7QUxM0IPdU)
 * Governance: GEMINI.md T1.29 (Persuasion Boundary), T1.25f ($10k/mo NOI), T1.25d (REVENUE-25).
 */

'use strict';

const assert = require('assert');
const path = require('path');
const { execFileSync } = require('child_process');
const {
  NeuroCognitiveIntakeEngine,
  CognitiveLoadAnalyzer,
  ExecutiveFunctionSupportEngine,
  EmotionalDeescalationAndRsdShield,
  NEURO_ERGONOMIC_STANDARDS
} = require('../02_Production_Apps/neuro_cognitive_intake_engine');

console.log('=== Running neuro_cognitive_intake_engine test suite ===\n');

// 1. Instantiation and Standards Constant Integrity
const engine = new NeuroCognitiveIntakeEngine();
assert(engine instanceof NeuroCognitiveIntakeEngine, 'Engine should instantiate properly');
assert(engine.analyzer instanceof CognitiveLoadAnalyzer, 'Analyzer component should instantiate');
assert(engine.supportEngine instanceof ExecutiveFunctionSupportEngine, 'Support engine component should instantiate');
assert(engine.rsdShield instanceof EmotionalDeescalationAndRsdShield, 'RSD shield component should instantiate');

const standardKeys = [
  'STANDARD_1_ATOMIC_ELICITATION',
  'STANDARD_2_WORKING_MEMORY_OFFLOAD',
  'STANDARD_3_ACTIVATION_MOMENTUM',
  'STANDARD_4_TEMPORAL_GROUNDING',
  'STANDARD_5_NON_JUDGMENTAL_SAFETY',
  'STANDARD_6_BARGE_IN_RESILIENCE',
  'STANDARD_7_SEMANTIC_ANCHORING',
  'STANDARD_8_SENSORY_CADENCE'
];

let totalWeight = 0;
for (const key of standardKeys) {
  assert(NEURO_ERGONOMIC_STANDARDS[key], `Standard ${key} must exist`);
  assert(NEURO_ERGONOMIC_STANDARDS[key].id.startsWith('NES-'), `Standard ${key} must have NES- prefix`);
  totalWeight += NEURO_ERGONOMIC_STANDARDS[key].weight;
}
assert(Math.abs(totalWeight - 1.0) < 0.001, `Standards weights must sum to 1.0 (got ${totalWeight})`);
console.log('  [PASS] Test 1: Instantiation & Standards Constants Verification');

// 2. Cognitive Load Analyzer - Single vs Multi-part Questions
const singleQ = engine.analyzer.analyzePrompt('Are you in a safe location right now?');
assert.strictEqual(singleQ.isMultiPart, false, 'Single question should not be multi-part');
assert.strictEqual(singleQ.questionCount, 1, 'Question count should be 1');
assert(singleQ.cognitiveLoadScore < 40, 'Single question should have low cognitive load score');

const multiQ = engine.analyzer.analyzePrompt('What is your policy number, where are you located, and is anyone injured?');
assert.strictEqual(multiQ.isMultiPart, true, 'Compound question must be flagged as multi-part');
assert(multiQ.cognitiveLoadScore >= 50, 'Multi-part question must have elevated cognitive load');
assert(multiQ.flags.includes('COMPOUND_INTENT_DETECTED') || multiQ.flags.includes('MULTIPLE_QUESTIONS_DETECTED'));

const multiMarkQ = engine.analyzer.analyzePrompt('Where are you? Did the airbags deploy?');
assert.strictEqual(multiMarkQ.isMultiPart, true, 'Multiple question marks must be flagged as multi-part');
assert.strictEqual(multiMarkQ.questionCount, 2, 'Should detect 2 question marks');
console.log('  [PASS] Test 2: Cognitive Load Analyzer - Multi-part Question Detection');

// 3. Cognitive Load Analyzer - Jargon & Ambiguous Time Detection
const jargonPrompt = engine.analyzer.analyzePrompt('We need to review the tortfeasor subrogation file soon.');
assert(jargonPrompt.flags.includes('TECHNICAL_JARGON_DETECTED'), 'Technical jargon must be flagged');
assert(jargonPrompt.flags.includes('AMBIGUOUS_TIMELINE_DETECTED'), 'Ambiguous timeline (soon) must be flagged');
assert(jargonPrompt.cognitiveLoadScore >= 45, 'Jargon + ambiguous time should elevate load score');

const emptyPrompt = engine.analyzer.analyzePrompt('');
assert.strictEqual(emptyPrompt.cognitiveLoadScore, 0, 'Empty prompt should return 0 score');
assert(emptyPrompt.flags.includes('EMPTY_OR_INVALID_INPUT'), 'Empty prompt should flag invalid input');
console.log('  [PASS] Test 3: Cognitive Load Analyzer - Jargon & Ambiguity Detection');

// 4. Executive Function Support - Context Mirroring
const mirror1 = engine.supportEngine.generateContextualMirror({
  location: 'Main Street & 5th Ave',
  vehicle: '2022 Honda Civic',
  issue: 'rear-end collision'
});
assert(mirror1.includes('Main Street & 5th Ave'), 'Mirror must include location');
assert(mirror1.includes('2022 Honda Civic'), 'Mirror must include vehicle');
assert(mirror1.includes('rear-end collision'), 'Mirror must include issue');

const mirrorEmpty = engine.supportEngine.generateContextualMirror({});
assert(mirrorEmpty.length > 0, 'Empty state should return polite fallback mirror');
console.log('  [PASS] Test 4: Executive Function Support - Context Mirroring');

// 5. Executive Function Support - Compound Question Chunking
const compoundText = 'Please state your full name, your phone number, and policy number?';
const chunks = engine.supportEngine.chunkPrompt(compoundText);
assert(chunks.length >= 2, `Should chunk compound question into multiple items (got ${chunks.length})`);
for (const c of chunks) {
  assert(c.endsWith('?'), `Each chunk must be a formatted question (got "${c}")`);
}
console.log('  [PASS] Test 5: Executive Function Support - Question Chunking');

// 6. Executive Function Support - Temporal Grounding
const vagueText = 'Our dispatcher will contact you soon.';
const anchored = engine.supportEngine.injectTemporalAnchors(vagueText, { expectedMinutes: 10, actionName: 'HVAC dispatch lead' });
assert(!anchored.includes('soon'), 'Should remove vague "soon"');
assert(anchored.includes('within 10 minutes'), 'Should inject concrete minute target');
assert(anchored.includes('HVAC dispatch lead'), 'Should reference the named action coordinator');
console.log('  [PASS] Test 6: Executive Function Support - Temporal Grounding');

// 7. Executive Function Support - INCUP Micro-Commitment Openings
const claimsOpener = engine.supportEngine.generateMicroCommitmentOpening('claims');
assert(claimsOpener.openingTurn.includes('safe location'), 'Claims opener should ask about safety first');
assert(claimsOpener.cognitiveLoad <= 20, 'Opening cognitive load must be <= 20');

const hvacOpener = engine.supportEngine.generateMicroCommitmentOpening('hvac');
assert(hvacOpener.openingTurn.includes('property right now'), 'HVAC opener should ask simple property presence');

const legalOpener = engine.supportEngine.generateMicroCommitmentOpening('legal');
assert(legalOpener.openingTurn.includes('private place'), 'Legal opener should ask simple privacy check');
console.log('  [PASS] Test 7: Executive Function Support - INCUP Micro-Commitment Openings');

// 8. Emotional De-escalation & RSD Shield - Shame Sanitization
const accusatoryPrompt = 'You failed to provide your deductible, and you did not answer our question.';
const sanitized = engine.rsdShield.auditAndSanitize(accusatoryPrompt);
assert.strictEqual(sanitized.wasModified, true, 'Accusatory prompt must be modified');
assert(!sanitized.sanitizedText.includes('You failed to'), 'Must replace "You failed to"');
assert(!sanitized.sanitizedText.includes('you did not'), 'Must replace "you did not"');
assert(sanitized.complianceT129Pass, 'Sanitized text must remain compliant with T1.29');

const recovery1 = engine.rsdShield.generateSafeRecoveryTurn(1, 'policy number');
assert(recovery1.includes('Take your time'), 'Tier 1 recovery must be patient');

const recovery2 = engine.rsdShield.generateSafeRecoveryTurn(2, 'policy number');
assert(recovery2.includes('yes-or-no question'), 'Tier 2 recovery should offer binary simplification');

const recovery3 = engine.rsdShield.generateSafeRecoveryTurn(3, 'policy number');
assert(recovery3.includes('connect you directly'), 'Tier 3 recovery should offer direct human handoff');
console.log('  [PASS] Test 8: Emotional De-escalation & RSD Shield - Shame Sanitization');

// 9. Compliance with GEMINI.md T1.29 (Persuasion Boundary)
const coerciveScarcity = 'Act now or lose your claim settlement eligibility today!';
const auditCoercive = engine.rsdShield.auditAndSanitize(coerciveScarcity);
assert.strictEqual(auditCoercive.complianceT129Pass, false, 'Scarcity coercion must fail T1.29 compliance');
assert(auditCoercive.violationsRemoved.some(v => v.type === 'T1.29_COERCIVE_PERSUASION_VIOLATION'), 'Must record T1.29 violation');

const coerciveGuilt = 'As a responsible homeowner you must purchase this emergency protection package.';
const auditGuilt = engine.rsdShield.auditAndSanitize(coerciveGuilt);
assert.strictEqual(auditGuilt.complianceT129Pass, false, 'Identity manipulation must fail T1.29 compliance');

const compliantSupport = "Take all the time you need. I am right here to help you get this resolved.";
const auditSupport = engine.rsdShield.auditAndSanitize(compliantSupport);
assert.strictEqual(auditSupport.complianceT129Pass, true, 'Pure reassuring customer support must pass T1.29');
console.log('  [PASS] Test 9: Compliance Gate - GEMINI.md T1.29 Persuasion Boundary');

// 10. End-to-End Dialogue Evaluation & Auto-Remediation
const badFlow = {
  vertical: 'insurance_claims_fnol',
  turns: [
    { speaker: 'agent', text: 'Hello, please state your full legal name, your policy number, and what happened?' },
    { speaker: 'caller', text: 'Alex Smith, policy 12345, car crash.' },
    { speaker: 'agent', text: 'You failed to provide the date. Why haven\'t you checked your insurance card?' },
    { speaker: 'caller', text: 'I am on the side of the highway.' },
    { speaker: 'agent', text: 'An adjuster will call you soon.' }
  ]
};

const badEval = engine.evaluateIntakeFlow(badFlow);
assert.strictEqual(badEval.pass, false, 'Poorly structured flow must fail evaluation');
assert(badEval.defects.length >= 3, `Expected at least 3 defects (got ${badEval.defects.length})`);
assert(badEval.overallScore < 80, `Overall score should be < 80 for bad flow (got ${badEval.overallScore})`);

const remediatedTurns = engine.autoRemediateFlow(badFlow.turns, { expectedMinutes: 15 });
assert(remediatedTurns.length > badFlow.turns.length, 'Remediated flow should have chunked turns');

const remediatedEval = engine.evaluateIntakeFlow({ vertical: badFlow.vertical, turns: remediatedTurns });
assert(remediatedEval.overallScore >= 80, `Remediated flow should score >= 80 (got ${remediatedEval.overallScore})`);
assert.strictEqual(remediatedEval.t129Compliant, true, 'Remediated flow must be T1.29 compliant');
console.log('  [PASS] Test 10: End-to-End Dialogue Evaluation & Auto-Remediation');

// 11. CLI Execution & Parameter Handling Integration
const cliBenchmarkOut = execFileSync(
  process.execPath,
  [path.resolve(__dirname, '../02_Production_Apps/neuro_cognitive_intake_engine.js'), '--benchmark'],
  { encoding: 'utf8' }
);
assert(cliBenchmarkOut.includes('Benchmark completed successfully.'), 'CLI --benchmark should complete successfully');

const cliSanitizeJsonOut = execFileSync(
  process.execPath,
  [
    path.resolve(__dirname, '../02_Production_Apps/neuro_cognitive_intake_engine.js'),
    '--sanitize',
    'You failed to upload documents',
    '--json'
  ],
  { encoding: 'utf8' }
);
const parsedJson = JSON.parse(cliSanitizeJsonOut);
assert.strictEqual(parsedJson.wasModified, true, 'CLI --sanitize JSON output must indicate wasModified: true');
assert.strictEqual(parsedJson.complianceT129Pass, true, 'CLI sanitize should preserve T1.29 compliance');
console.log('  [PASS] Test 11: CLI Execution & JSON Interface Verification');

console.log('\n======================================================');
console.log('ALL 11 TESTS PASSED — Neuro-Cognitive Intake Engine Verified');
console.log('======================================================\n');
