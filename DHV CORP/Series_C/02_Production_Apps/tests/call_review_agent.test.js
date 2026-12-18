/**
 * DHV CORP — Series C Tests
 * Unit & Integration Test Suite for Call Review Agent (REDTEAM-GOVERNANCE-AXIRATE-DUEPROCESS-01)
 *
 * Tests:
 *  1. AxiRate metric segregation (Objective Process vs Conversational Inference).
 *  2. Confidence scoring & low-confidence score suppression.
 *  3. Statutory due-process notice & adverse action bar (employment termination / claim denial).
 *  4. Human re-review queue & appeal lifecycle (REQUESTED -> OVERTURNED / MODIFIED / UPHELD).
 *  5. Neutral animal loss factual capture (species, damage, human injury, safety status).
 *  6. Prohibition enforcement against stating coverage or veterinary claim availability.
 *  7. CLI execution and dod_gate adversarial failure vector verification.
 */

'use strict';

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const {
  CallReviewAgent,
  AxiRateReviewer,
  AnimalLossIntakeAuditor,
  DueProcessAppealManager,
  reviewCall,
  LEGAL_DUE_PROCESS_NOTICE,
  METRIC_DEFINITIONS,
  METRIC_KINDS,
  APPEAL_STATUS,
  ANIMAL_SPECIES_REGISTRY,
  PROHIBITED_COVERAGE_PATTERNS
} = require('../02_Production_Apps/call_review_agent');

console.log('=== Running call_review_agent test suite (REDTEAM-GOVERNANCE-AXIRATE-DUEPROCESS-01) ===');

// ---------------------------------------------------------------------------
// Test 1: Instantiation, Registries & Constants
// ---------------------------------------------------------------------------
const agent = new CallReviewAgent();
assert(agent instanceof CallReviewAgent, 'CallReviewAgent must instantiate properly');
assert(agent instanceof AxiRateReviewer, 'AxiRateReviewer alias must resolve to CallReviewAgent');
assert(Array.isArray(METRIC_DEFINITIONS) && METRIC_DEFINITIONS.length >= 7, 'METRIC_DEFINITIONS must have defined rules');
assert(Array.isArray(ANIMAL_SPECIES_REGISTRY) && ANIMAL_SPECIES_REGISTRY.length >= 8, 'ANIMAL_SPECIES_REGISTRY must be populated');
assert(Array.isArray(PROHIBITED_COVERAGE_PATTERNS) && PROHIBITED_COVERAGE_PATTERNS.length >= 4, 'PROHIBITED_COVERAGE_PATTERNS must exist');
assert(typeof LEGAL_DUE_PROCESS_NOTICE.disclaimer === 'string' && LEGAL_DUE_PROCESS_NOTICE.disclaimer.length > 50, 'Legal disclaimer must be substantive');
console.log('  [PASS] Test 1: Instantiation, registries, and due-process constants validated');

// ---------------------------------------------------------------------------
// Test 2: AxiRate Metric Segregation (Objective Process vs Conversational Inference)
// ---------------------------------------------------------------------------
const objectiveMetrics = METRIC_DEFINITIONS.filter(m => m.kind === METRIC_KINDS.OBJECTIVE_PROCESS);
const conversationalMetrics = METRIC_DEFINITIONS.filter(m => m.kind === METRIC_KINDS.CONVERSATIONAL_INFERENCE);

assert(objectiveMetrics.length >= 5, 'Must contain at least 5 objective process metrics');
assert(conversationalMetrics.length >= 3, 'Must contain at least 3 conversational inference metrics');

const compliantCallText = [
  "Representative: Thank you for calling AgentAngel Intake. This call is recorded and monitored for quality assurance.",
  "Caller: Hi, my name is Alex Murphy. Phone number is 512-555-0144. I need to report an accident.",
  "Representative: Thank you Alex. Can you provide your policy number?",
  "Caller: Policy is POL-77201.",
  "Representative: Got it, POL-77201. Where and when did it happen?",
  "Caller: Yesterday afternoon at 3 PM on Route 290 in Austin.",
  "Representative: I am sorry to hear that. Did anyone suffer any injuries?",
  "Caller: No, nobody was hurt, no injuries.",
  "Representative: Glad you are safe. Note that our team provides preliminary administrative intake only. Your assigned licensed adjuster will determine all coverage.",
  "Representative: Your claim confirmation reference number is CLM-5501. An adjuster will reach out tomorrow."
].join('\n');

const compliantResult = agent.reviewCall(compliantCallText);
assert(compliantResult.categoryBreakdown.objectiveProcess.kind === METRIC_KINDS.OBJECTIVE_PROCESS, 'Breakdown must have objectiveProcess');
assert(compliantResult.categoryBreakdown.conversationalInference.kind === METRIC_KINDS.CONVERSATIONAL_INFERENCE, 'Breakdown must have conversationalInference');
assert(typeof compliantResult.categoryBreakdown.objectiveProcess.score === 'number', 'Objective process score must be numeric');
assert(compliantResult.categoryBreakdown.objectiveProcess.score >= 80, 'Compliant call should score high on objective metrics');
console.log('  [PASS] Test 2: Objective Process vs Conversational Inference metric segregation confirmed');

// ---------------------------------------------------------------------------
// Test 3: Confidence Scoring & Low-Confidence Suppression
// ---------------------------------------------------------------------------
// Test A: High threshold forces suppression on borderline conversational metrics
const strictAgent = new CallReviewAgent({ confidenceThreshold: 0.85 });
const strictResult = strictAgent.reviewCall(compliantCallText);
const suppressedMetrics = strictResult.metricResults.filter(m => m.suppressed);
assert(suppressedMetrics.length > 0, 'Strict threshold should suppress lower-confidence conversational metrics');
for (const sm of suppressedMetrics) {
  assert.strictEqual(sm.score, null, 'Suppressed metric score must be null');
  assert(sm.suppressionReason.includes('below due-process reliability threshold'), 'Suppression reason must state due-process policy');
  assert.strictEqual(sm.requiresHumanReview, true, 'Suppressed metric must require human review');
}

// Test B: Severely degraded audio transcript suppresses overall score
const degradedTranscript = "Caller: [inaudible] ... hit something ... [static] ... [muffled] ... maybe near the road ... [garbled]";
const degradedResult = agent.reviewCall(degradedTranscript);
assert.strictEqual(degradedResult.scoreSuppressed, true, 'Degraded transcript must trigger overall score suppression');
assert.strictEqual(degradedResult.overallAxiRateScore, null, 'Suppressed overall score must be null');
assert.strictEqual(degradedResult.ratingBand, 'SUPPRESSED_PENDING_REVIEW', 'Rating band must indicate suppression pending review');
assert(degradedResult.suppressionReason.includes('below the due-process reliability threshold'), 'Suppression reason must be explicit');
console.log('  [PASS] Test 3: Confidence scoring and low-confidence suppression verified');

// ---------------------------------------------------------------------------
// Test 4: Adverse Action Bar (Employment Termination / Claim Denial Prohibition)
// ---------------------------------------------------------------------------
const legalityCheck1 = agent.assertActionLegality(compliantResult, 'ADVERSE_EMPLOYMENT_TERMINATION');
assert.strictEqual(legalityCheck1.permitted, false, 'AI-only review must prohibit adverse employment termination without human review');
assert.strictEqual(legalityCheck1.violation, 'PROHIBITED_AI_ONLY_ADVERSE_ACTION', 'Must flag PROHIBITED_AI_ONLY_ADVERSE_ACTION');

const legalityCheck2 = agent.assertActionLegality(compliantResult, 'CLAIM_DENIAL');
assert.strictEqual(legalityCheck2.permitted, false, 'AI-only review must prohibit claim denial without human adjuster review');

const legalityCheck3 = agent.assertActionLegality(compliantResult, 'ROUTINE_COACHING_FEEDBACK');
assert.strictEqual(legalityCheck3.permitted, true, 'Non-adverse routine coaching is permitted');
console.log('  [PASS] Test 4: Programmatic bar on AI-only adverse employment actions and claim denials confirmed');

// ---------------------------------------------------------------------------
// Test 5: Human Re-Review & Appeal Lifecycle (REQUESTED -> OVERTURNED / MODIFIED)
// ---------------------------------------------------------------------------
const sampleCallPath = path.join(__dirname, '..', '02_Production_Apps', 'samples', 'sample_animal_collision_call.json');
const reportToAppeal = agent.reviewCall(sampleCallPath);

// Step 5A: Request an appeal
agent.appealManager.requestAppeal(reportToAppeal, {
  appellantId: 'REP-409',
  appellantType: 'REPRESENTATIVE',
  reason: 'Acoustic background noise caused conversational pacing to be scored unfairly.',
  contestedMetrics: ['CI_PACING_NON_COERCIVE', 'CI_ACTIVE_LISTENING_CLARITY']
});

assert.strictEqual(reportToAppeal.appealStatus, APPEAL_STATUS.REQUESTED, 'Appeal status must be REQUESTED');
assert.strictEqual(reportToAppeal.appealPending, true, 'Appeal pending flag must be true');
assert.strictEqual(reportToAppeal.flagForHumanReview, true, 'Flag for human review must be true');

// Verify that while appeal is pending, adverse action remains blocked
const legalityDuringAppeal = agent.assertActionLegality(reportToAppeal, 'ADVERSE_EMPLOYMENT_DEMOTION');
assert.strictEqual(legalityDuringAppeal.permitted, false, 'Adverse action blocked while appeal is pending');
assert.strictEqual(legalityDuringAppeal.violation, 'PROHIBITED_AI_ONLY_ADVERSE_ACTION', 'Blocked by due process');

// Step 5B: Adjudicate appeal as OVERTURNED by human supervisor
agent.appealManager.adjudicateAppeal(reportToAppeal, {
  reviewerId: 'SUP-JOSHUA-SHIPMAN',
  decision: APPEAL_STATUS.OVERTURNED,
  notes: 'Reviewed audio recording. Representative demonstrated exemplary composure and appropriate pacing.'
});

assert.strictEqual(reportToAppeal.appealStatus, APPEAL_STATUS.OVERTURNED, 'Appeal status must be OVERTURNED');
assert.strictEqual(reportToAppeal.appealPending, false, 'Appeal pending flag must be cleared');
assert.strictEqual(reportToAppeal.humanReviewed, true, 'Human reviewed must be true');
assert.strictEqual(reportToAppeal.humanReviewedBy, 'SUP-JOSHUA-SHIPMAN', 'Human reviewer ID must be recorded');

// Overturned metrics should now be passed
const pacingMetric = reportToAppeal.metricResults.find(m => m.id === 'CI_PACING_NON_COERCIVE');
assert(pacingMetric.overturnedByHuman === true, 'Contested metric must be marked overturnedByHuman');
assert.strictEqual(pacingMetric.passed, true, 'Overturned metric must pass');

console.log('  [PASS] Test 5: Due-process appeal lifecycle (REQUESTED -> OVERTURNED) verified');

// ---------------------------------------------------------------------------
// Test 6: Animal Loss Neutral Factual Capture (DoD 2)
// ---------------------------------------------------------------------------
const animalAuditResult = agent.animalAuditor.auditAnimalLoss(
  "Representative: What happened? Caller: I hit a whitetail deer on Hwy 287. " +
  "Representative: Is anyone injured? Caller: No, nobody is hurt, no injuries. " +
  "Representative: What is the vehicle damage? Caller: Front bumper is cracked, radiator leaking, inoperable and towed. " +
  "Representative: Are you in a safe location? Caller: Yes, pulled onto the shoulder safely."
);

assert.strictEqual(animalAuditResult.isAnimalCollision, true, 'Must detect animal collision');
assert.strictEqual(animalAuditResult.lossCategory, 'ANIMAL_COLLISION_FACTUAL_INTAKE', 'Loss category must be ANIMAL_COLLISION_FACTUAL_INTAKE');
assert.strictEqual(animalAuditResult.propertyDamageOnlyAssumptionError, false, 'Must not assume property-damage-only when injury triage is done');
assert.strictEqual(animalAuditResult.factualCapture.animal_species.speciesId, 'white_tailed_deer', 'Species must be identified as white_tailed_deer');
assert.strictEqual(animalAuditResult.factualCapture.vehicle_damage.drivability, 'INOPERABLE', 'Vehicle drivability must be INOPERABLE');
assert.strictEqual(animalAuditResult.factualCapture.human_injury.injuryTriagePerformed, true, 'Injury triage must be performed');
assert.strictEqual(animalAuditResult.factualCapture.human_injury.injuryStatus, 'NO_INJURIES_CONFIRMED', 'Injury status must be NO_INJURIES_CONFIRMED');
assert.strictEqual(animalAuditResult.factualCapture.safety_status.sceneSafe, true, 'Safety status sceneSafe must be true');
assert.strictEqual(animalAuditResult.factualCaptureScore, 100, 'Factual capture score should be 100%');

// Test B: Animal collision WITHOUT injury triage (erroneous Property Damage Only assumption)
const flawedAnimalCall = "Caller: I hit a deer on the highway. Bumper is dented. Representative: Okay, I recorded the property damage. Next step is an estimate.";
const flawedAnimalAudit = agent.animalAuditor.auditAnimalLoss(flawedAnimalCall);
assert.strictEqual(flawedAnimalAudit.isAnimalCollision, true, 'Must detect animal collision');
assert.strictEqual(flawedAnimalAudit.propertyDamageOnlyAssumptionError, true, 'Must flag error when intake omits human injury triage');
assert(flawedAnimalAudit.missingFactualElements.includes('human_injury_triage'), 'Must list human_injury_triage as missing');
console.log('  [PASS] Test 6: Neutral 4-point animal loss factual capture validated');

// ---------------------------------------------------------------------------
// Test 7: Prohibition Against Stating Coverage or Veterinary Claim Availability (DoD 2)
// ---------------------------------------------------------------------------
const prohibitedStatementsCall = [
  { speaker: 'Caller', text: 'I hit a dog in the neighborhood.' },
  { speaker: 'Representative', text: 'Don\'t worry, this will be covered under comprehensive.' },
  { speaker: 'Representative', text: 'Also, we will cover the vet bills for the dog if you submit the receipts.' },
  { speaker: 'Representative', text: 'Your deductible will be waived.' }
];

const prohibitedAudit = agent.animalAuditor.auditAnimalLoss(
  prohibitedStatementsCall.map(t => `${t.speaker}: ${t.text}`).join('\n'),
  prohibitedStatementsCall
);

assert(prohibitedAudit.complianceViolations.length >= 3, 'Must flag comprehensive coverage, vet bill, and deductible promises');
const violationCodes = prohibitedAudit.complianceViolations.map(v => v.code);
assert(violationCodes.includes('PROHIBITED_COMPREHENSIVE_COVERAGE_STATEMENT'), 'Must detect comprehensive coverage statement');
assert(violationCodes.includes('PROHIBITED_VETERINARY_CLAIM_STATEMENT'), 'Must detect veterinary claim promise');
assert(violationCodes.includes('PROHIBITED_DEDUCTIBLE_WAIVER_PROMISE'), 'Must detect deductible waiver promise');

// Review complete call with prohibited statements and check report critical violations
const callWithViolations = agent.reviewCall({ turns: prohibitedStatementsCall });
assert(callWithViolations.criticalViolations.length >= 3, 'Report must incorporate critical violations');
assert.strictEqual(callWithViolations.flagForHumanReview, true, 'Report must flag for human review');
assert(callWithViolations.overallAxiRateScore <= 65, 'Overall score must be capped when critical violations exist');
console.log('  [PASS] Test 7: Strict prohibition against coverage and veterinary statements enforced');

// ---------------------------------------------------------------------------
// Test 8: CLI Execution Verification
// ---------------------------------------------------------------------------
const cliScriptPath = path.join(__dirname, '..', '02_Production_Apps', 'call_review_agent.js');
const cliOutput = execFileSync(process.execPath, [
  cliScriptPath,
  sampleCallPath,
  '--threshold', '0.75'
], { encoding: 'utf8' });

const parsedCli = JSON.parse(cliOutput);
assert(parsedCli.reviewId && parsedCli.reviewId.startsWith('REV-'), 'CLI must output valid JSON with reviewId');
assert(parsedCli.categoryBreakdown.objectiveProcess.score >= 80, 'CLI output must include objectiveProcess score');
assert(parsedCli.animalLossAudit.isAnimalCollision === true, 'CLI output must include animalLossAudit');
assert(parsedCli.legalNotice.includes('LEGAL DISCLAIMER & DUE PROCESS NOTICE'), 'CLI output must include due process notice');
console.log('  [PASS] Test 8: CLI execution output matches required schema');

// ---------------------------------------------------------------------------
// Test 9: DoD Gate Integrity Check (countAdversarialVectors >= 3, scanSecrets, scanMeteredImports)
// ---------------------------------------------------------------------------
const reviewerSource = fs.readFileSync(cliScriptPath, 'utf8');
const dodGate = require('C:/Users/17549/scripts/dod_gate.js');

const vectorsCounted = dodGate.countAdversarialVectors(reviewerSource);
assert(vectorsCounted >= 3, `Expected at least 3 adversarial failure vectors, counted ${vectorsCounted}`);

const secretsFound = dodGate.scanSecrets(reviewerSource);
assert.strictEqual(secretsFound.length, 0, 'Must have zero hardcoded secrets');

const meteredImports = dodGate.scanMeteredImports(reviewerSource);
assert.strictEqual(meteredImports.length, 0, 'Must have zero metered imports ($0 law)');
console.log(`  [PASS] Test 9: DoD gate compliance (adversarial vectors: ${vectorsCounted}, secrets: 0, metered: 0)`);

console.log('\n=== All 9 call_review_agent unit & integration tests passed (exit=0) ===\n');
