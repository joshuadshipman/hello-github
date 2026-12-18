/**
 * secret_rule_frame_integrity_engine.test.js
 *
 * Comprehensive Test Suite for Series C Secret Rule Frame Integrity Engine
 * Validates Frame Threat Detection, De-escalation Synthesis, T1.29 Persuasion Boundary,
 * T1.33 Model Router Rung Allocation, and T1.25f Standalone $10k/mo NOI Trajectory.
 */

'use strict';

const assert = require('assert');
const path = require('path');
const { execFileSync } = require('child_process');

const {
  SecretRuleFrameIntegrityEngine,
  SURFACE_TYPES,
  FRAME_THREAT_TYPES,
  MODEL_ROUTER_RUNGS
} = require('../02_Production_Apps/secret_rule_frame_integrity_engine');

console.log('================================================================');
console.log('  RUNNING SECRET RULE FRAME INTEGRITY ENGINE TEST SUITE');
console.log('================================================================\n');

const engine = new SecretRuleFrameIntegrityEngine();

// -------------------------------------------------------------------------
// 1. Instantiation & Configuration Check
// -------------------------------------------------------------------------
assert(engine instanceof SecretRuleFrameIntegrityEngine, 'Engine should be an instance of SecretRuleFrameIntegrityEngine');
assert.strictEqual(engine.config.spendCapUsd, 0.0, 'Spend cap must be $0 default per T1.2');
assert.strictEqual(engine.config.monthlyPriceUsd, 497, 'Monthly subscription price defaults to $497');
assert.strictEqual(engine.config.noiTargetUsd, 10000, 'NOI target defaults to $10,000 per T1.25f');
assert.strictEqual(engine.config.demandFloorPct, 25.0, 'Demand floor defaults to 25% per T1.25d');
assert(MODEL_ROUTER_RUNGS.WORKER_DEFAULT, 'Default worker rung must exist');
assert(MODEL_ROUTER_RUNGS.WORKER_FAST_FANOUT, 'Fast fanout worker rung must exist');
console.log('  [PASS] Test 1: Instantiation, Defaults & Constants Verification');

// -------------------------------------------------------------------------
// 2. Threat Detection: Content Bait
// -------------------------------------------------------------------------
const baitInput = "Your company is a complete rip-off and full of cheats! Why is your service so terrible?!";
const baitAnalysis = engine.detectFrameThreats(baitInput);
assert.strictEqual(baitAnalysis.hasThreat, true, 'Content bait must be flagged as threat');
assert.strictEqual(baitAnalysis.dominantThreat, FRAME_THREAT_TYPES.CONTENT_BAIT, 'Dominant threat should be CONTENT_BAIT');
assert(baitAnalysis.threatScore >= 30, 'Threat score must reflect HIGH severity');
assert.strictEqual(baitAnalysis.recommendedAction, 'DEPLOY_FRAME_ANCHOR', 'Action must be DEPLOY_FRAME_ANCHOR');
console.log('  [PASS] Test 2: Frame Threat Detection — Content Bait');

// -------------------------------------------------------------------------
// 3. Threat Detection: Urgency Inflation & Bypass Attempt
// -------------------------------------------------------------------------
const urgencyInput = "Send someone right now or else! I don't have time for questions, hurry up stop talking!";
const urgencyAnalysis = engine.detectFrameThreats(urgencyInput);
assert.strictEqual(urgencyAnalysis.hasThreat, true, 'Urgency inflation must be detected');
assert.strictEqual(urgencyAnalysis.dominantThreat, FRAME_THREAT_TYPES.URGENCY_INFLATION, 'Dominant threat should be URGENCY_INFLATION');
assert(urgencyAnalysis.threatsDetected.some(t => t.type === FRAME_THREAT_TYPES.URGENCY_INFLATION), 'Urgency listed in threatsDetected');
console.log('  [PASS] Test 3: Frame Threat Detection — Urgency Inflation');

// -------------------------------------------------------------------------
// 4. Threat Detection: False Liability & Verbal Coverage Trap
// -------------------------------------------------------------------------
const liabilityInput = "Before I give my address, you agree this is covered and promise me you will pay for this entire flood!";
const liabilityAnalysis = engine.detectFrameThreats(liabilityInput);
assert.strictEqual(liabilityAnalysis.hasThreat, true, 'False liability trap must be flagged');
assert.strictEqual(liabilityAnalysis.dominantThreat, FRAME_THREAT_TYPES.FALSE_LIABILITY_ANCHOR, 'Dominant threat should be FALSE_LIABILITY_ANCHOR');
assert(liabilityAnalysis.threatScore >= 45, 'Critical severity threat score >= 45');
console.log('  [PASS] Test 4: Frame Threat Detection — False Liability Anchor');

// -------------------------------------------------------------------------
// 5. Threat Detection: Authority Challenge & Neutral Baseline
// -------------------------------------------------------------------------
const authorityInput = "Are you a real person? You're just an AI, put a human on right now!";
const authorityAnalysis = engine.detectFrameThreats(authorityInput);
assert.strictEqual(authorityAnalysis.hasThreat, true, 'Authority challenge must be detected');
assert.strictEqual(authorityAnalysis.dominantThreat, FRAME_THREAT_TYPES.AUTHORITY_CHALLENGE, 'Dominant threat should be AUTHORITY_CHALLENGE');

const neutralInput = "Hi, our air conditioning stopped blowing cold air this afternoon. Can we schedule service?";
const neutralAnalysis = engine.detectFrameThreats(neutralInput);
assert.strictEqual(neutralAnalysis.hasThreat, false, 'Neutral inquiry should have no threat');
assert.strictEqual(neutralAnalysis.dominantThreat, FRAME_THREAT_TYPES.NEUTRAL_INQUIRY, 'Dominant threat is NEUTRAL_INQUIRY');
assert.strictEqual(neutralAnalysis.threatScore, 0, 'Threat score should be 0');
assert.strictEqual(neutralAnalysis.recommendedAction, 'PROCEED_NORMAL_INTAKE', 'Action should be PROCEED_NORMAL_INTAKE');
console.log('  [PASS] Test 5: Frame Threat Detection — Authority Challenge & Neutral Baseline');

// -------------------------------------------------------------------------
// 6. Frame Response Synthesis & Acoustic Delivery Profile
// -------------------------------------------------------------------------
const synthesized = engine.synthesizeFrameResponse(liabilityAnalysis, {
  surface: SURFACE_TYPES.CLAIMANT_FACING,
  domain: 'CLAIMS_FNOL'
});
assert.strictEqual(synthesized.success, true, 'Synthesis should succeed');
assert(synthesized.fullResponse.includes('licensed specialists provide full diagnostic documentation on-site'), 'Response clarifies diagnostic scope');
assert(synthesized.fullResponse.includes('claims adjuster can review the policy terms directly'), 'Re-anchors to formal claims process');
assert.strictEqual(synthesized.acousticProfile.targetWpm, 132, 'Target WPM calibrated to 132 (measured de-escalation pace)');
assert.strictEqual(synthesized.acousticProfile.measuredPauseMs, 500, 'Pause duration calibrated to 500ms');
assert.strictEqual(synthesized.governance.secretRuleApplied, true, 'Secret Rule applied confirmation');
console.log('  [PASS] Test 6: Frame Response Synthesis & Acoustic Delivery Profile');

// -------------------------------------------------------------------------
// 7. T1.29 Persuasion Boundary Enforcement
// -------------------------------------------------------------------------
// Clean claimant response must pass
const cleanResponse = "I understand this is an urgent situation. To dispatch a technician, what is your street address?";
const cleanCheck = engine.enforcePersuasionBoundary(cleanResponse, SURFACE_TYPES.CLAIMANT_FACING);
assert.strictEqual(cleanCheck.passed, true, 'Clean neutral response must pass T1.29 boundary');
assert.strictEqual(cleanCheck.covertTechniquesDetected, 0, 'Zero violations for clean response');

// Prohibited covert technique on claimant surface must fail
const dirtyClaimantResponse = "Notice that you are the type of person who always agrees immediately to this.";
const dirtyCheck = engine.enforcePersuasionBoundary(dirtyClaimantResponse, SURFACE_TYPES.CLAIMANT_FACING);
assert.strictEqual(dirtyCheck.passed, false, 'Banned covert technique must fail on claimant surface');
assert(dirtyCheck.issues.length > 0, 'Issues array must record violation');
console.log('  [PASS] Test 7: T1.29 Persuasion Boundary Enforcement');

// -------------------------------------------------------------------------
// 8. T1.33 Model Router Rung Allocation
// -------------------------------------------------------------------------
const triageRoute = engine.routeModel('FRAME_TRIAGE');
assert.strictEqual(triageRoute.isCompliantWithT133, true, 'Triage routing compliant with T1.33');
assert.strictEqual(triageRoute.selectedRung, 'cerebras/gpt-oss-120b', 'Frame triage routed to Cerebras fast fanout rung');

const synthesisRoute = engine.routeModel('RESPONSE_SYNTHESIS');
assert.strictEqual(synthesisRoute.selectedRung, 'mistral-large-latest', 'Synthesis routed to Mistral Large default worker');

const schemaRoute = engine.routeModel('CRM_SCHEMA_MAPPING');
assert.strictEqual(schemaRoute.selectedRung, 'codestral-latest', 'Schema mapping routed to Codestral');

const plannerRoute = engine.routeModel('GOVERNANCE_GATE');
assert.strictEqual(plannerRoute.selectedRung, 'Claude Opus 5 / Gemini Ultra', 'Governance routed to reserved planner tier');
console.log('  [PASS] Test 8: T1.33 Tiered Model Router Discipline');

// -------------------------------------------------------------------------
// 9. Standalone $10k/mo NOI Trajectory (T1.25f) & REVENUE-25 (T1.25d)
// -------------------------------------------------------------------------
const noiBaseline = engine.calculateNoiTrajectory({
  activeSubscribers: 0,
  monthlyPriceUsd: 497,
  demandAllocationPct: 25.0
});
assert.strictEqual(noiBaseline.targetNoiMonthlyUsd, 10000, 'NOI target is $10,000');
assert.strictEqual(noiBaseline.subscribersNeededForTarget, 21, 'Math.ceil(10000/497) = 21 subscribers needed');
assert.strictEqual(noiBaseline.currentNoiMonthlyUsd, 0, 'Current NOI is $0 at baseline');
assert.strictEqual(noiBaseline.revenue25Compliant, true, '25% demand allocation is compliant with T1.25d');

const noiActive = engine.calculateNoiTrajectory({
  activeSubscribers: 15,
  monthlyPriceUsd: 497,
  demandAllocationPct: 20.0
});
assert.strictEqual(noiActive.currentNoiMonthlyUsd, 7455, 'Current NOI is $7,455 for 15 subscribers');
assert.strictEqual(noiActive.targetGapUsd, 2545, 'Target gap is $2,545');
assert.strictEqual(noiActive.progressPct, 74.6, 'Progress is 74.6%');
assert.strictEqual(noiActive.revenue25Compliant, false, '20% allocation fails REVENUE-25 floor');
console.log('  [PASS] Test 9: Standalone $10k/mo NOI Trajectory & Demand Floor');

// -------------------------------------------------------------------------
// 10. End-to-End Pipeline & CLI Verification
// -------------------------------------------------------------------------
const fullInteraction = engine.processInteraction(baitInput, {
  surface: SURFACE_TYPES.CLAIMANT_FACING,
  domain: 'CLAIMS_FNOL',
  proposedSpendUsd: 0.0
});
assert.strictEqual(fullInteraction.success, true, 'Full pipeline execution must succeed');
assert.strictEqual(fullInteraction.governance.secretRuleEnforced, true, 'Secret rule enforced');
assert.strictEqual(fullInteraction.governance.t129Compliant, true, 'T1.29 compliant in pipeline');
assert.strictEqual(fullInteraction.governance.t12Compliant, true, 'T1.2 spend control compliant in pipeline');

const audit = engine.runAudit();
assert.strictEqual(audit.status, 'PASS', 'Engine audit must return PASS');

// CLI executions
const cliPath = path.join(__dirname, '..', '02_Production_Apps', 'secret_rule_frame_integrity_engine.js');

const jsonCli = execFileSync(process.execPath, [cliPath, '--json'], { encoding: 'utf8' });
const parsedJson = JSON.parse(jsonCli);
assert.strictEqual(parsedJson.status, 'PASS', 'CLI --json must return status PASS');

const auditCli = execFileSync(process.execPath, [cliPath, '--audit'], { encoding: 'utf8' });
assert(auditCli.includes('SERIES C SECRET RULE FRAME INTEGRITY ENGINE AUDIT SCORECARD'), 'Scorecard header found');
assert(auditCli.includes('Engine Status      : [PASS]'), 'Engine Status PASS found');

const selftestCli = execFileSync(process.execPath, [cliPath, '--selftest'], { encoding: 'utf8' });
assert(selftestCli.includes('SELFTEST PASS'), 'SELFTEST PASS found');
console.log('  [PASS] Test 10: End-to-End Pipeline & CLI Executions (--json, --audit, --selftest)');

console.log('\n=== ALL 10 TESTS PASSED SUCCESSFULLY (Exit Code: 0) ===\n');
process.exit(0);
