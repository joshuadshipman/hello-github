/**
 * TEST SUITE: Gemini Spark Workflow Engine (Series C)
 * ====================================================
 * Verifies the event-driven Spark workflow architecture:
 * - Intent extraction & ambient entity parsing
 * - T1.29 Persuasion Boundary compliance
 * - T1.33 Model Router tiered rung assignments
 * - T1.2 $0 spend compliance & Four Gates checks
 * - T1.25f Standalone $10k/mo NOI target & T1.25d REVENUE-25
 * - Full pipeline integration and CLI output
 */

'use strict';

const assert = require('assert');
const path = require('path');
const { execFileSync } = require('child_process');
const {
  GeminiSparkWorkflowEngine,
  SUPPORTED_VERTICALS,
  MODEL_ROUTER_RUNGS,
  STANDALONE_NOI_TARGET_USD,
  DEMAND_ALLOCATION_FLOOR_PCT
} = require('../02_Production_Apps/gemini_spark_workflow_engine');

console.log('=== RUNNING GEMINI SPARK WORKFLOW ENGINE TEST SUITE ===');

const engine = new GeminiSparkWorkflowEngine();

// 1. Instantiation and Constants
assert(engine instanceof GeminiSparkWorkflowEngine, 'Engine should instantiate properly');
assert.strictEqual(STANDALONE_NOI_TARGET_USD, 10000, 'Standalone NOI target must be $10,000/mo per T1.25f');
assert.strictEqual(DEMAND_ALLOCATION_FLOOR_PCT, 25.0, 'Demand allocation floor must be 25% per T1.25d');
assert(SUPPORTED_VERTICALS.CLAIMS_FNOL, 'Claims FNOL vertical must exist');
assert(SUPPORTED_VERTICALS.HVAC_DISPATCH, 'HVAC dispatch vertical must exist');
assert(SUPPORTED_VERTICALS.PLUMBING_EMERGENCY, 'Plumbing emergency vertical must exist');
assert(MODEL_ROUTER_RUNGS.PLANNER, 'Planner rung must exist');
assert(MODEL_ROUTER_RUNGS.WORKER_PRIMARY, 'Primary worker rung must exist');
assert(MODEL_ROUTER_RUNGS.WORKER_FAST_FANOUT, 'Fast fanout worker rung must exist');
console.log('  [PASS] Test 1: Instantiation & Constants verification');

// 2. Intent & Entity Extraction Spark
const rawClaimsCall = {
  transcript: "Hi, calling is David Henderson. Policy # POL-99201. I was involved in an accident on Highway 183. Front bumper smashed.",
  contactPhone: "214-555-0188"
};
const claimsIntent = engine.extractIntentSpark(rawClaimsCall, 'CLAIMS_FNOL');
assert.strictEqual(claimsIntent.success, true, 'Claims intent extraction should succeed');
assert.strictEqual(claimsIntent.intent, 'CLAIM_SUBMISSION', 'Intent should be classified as CLAIM_SUBMISSION');
assert.strictEqual(claimsIntent.extractedEntities.callerName, 'David Henderson', 'Caller name extracted');
assert.strictEqual(claimsIntent.extractedEntities.contactPhone, '214-555-0188', 'Phone number extracted');
assert.strictEqual(claimsIntent.extractedEntities.policyNumber, 'POL-99201', 'Policy number extracted');

const emptyIntent = engine.extractIntentSpark('', 'CLAIMS_FNOL');
assert.strictEqual(emptyIntent.success, false, 'Empty input should fail gracefully');
console.log('  [PASS] Test 2: Intent & Entity Extraction Spark');

// 3. Compliance Spark: Spend Control ($0 Default per T1.2)
const compliantSpend = engine.evaluateComplianceSpark(claimsIntent, { proposedSpendUsd: 0.0 });
assert.strictEqual(compliantSpend.passed, true, '$0 spend must pass compliance');
assert.strictEqual(compliantSpend.zeroSpendCompliant, true, 'Zero spend flag true');

const unapprovedSpend = engine.evaluateComplianceSpark(claimsIntent, { proposedSpendUsd: 25.0 });
assert.strictEqual(unapprovedSpend.passed, false, 'Proposed spend > $0 must fail compliance');
assert(unapprovedSpend.issues.some(i => i.includes('T1.2')), 'Error message references T1.2 spend mandate');
console.log('  [PASS] Test 3: T1.2 Spend Control Compliance');

// 4. Compliance Spark: T1.29 Persuasion Boundary Law
const neutralIntent = engine.extractIntentSpark({
  transcript: "I need to report damage to my roof after the hail storm yesterday at 1200 Maple Ave.",
  contactPhone: "972-555-0122"
}, 'CLAIMS_FNOL');
const passBoundary = engine.evaluateComplianceSpark(neutralIntent);
assert.strictEqual(passBoundary.passed, true, 'Objective, non-coercive input passes Persuasion Boundary');
assert.strictEqual(passBoundary.persuasionBoundaryCompliant, true, 'Persuasion boundary compliant flag true');

const coerciveIntent = engine.extractIntentSpark({
  transcript: "You must agree immediately to this settlement or act now or lose your chance forever!",
  contactPhone: "972-555-0122"
}, 'CLAIMS_FNOL');
const failBoundary = engine.evaluateComplianceSpark(coerciveIntent);
assert.strictEqual(failBoundary.passed, false, 'Coercive sales language on claimant surface must fail T1.29');
assert.strictEqual(failBoundary.persuasionBoundaryCompliant, false, 'Persuasion boundary compliant flag false');
assert(failBoundary.issues.some(i => i.includes('T1.29')), 'Issues must cite T1.29 violation');
console.log('  [PASS] Test 4: T1.29 Persuasion Boundary Law Enforcement');

// 5. Model Router Law (T1.33)
const workerRoute = engine.routeModelSpark('EXTRACTION');
assert.strictEqual(workerRoute.isCompliantWithT133, true, 'Bulk worker task compliant with T1.33');
assert.strictEqual(workerRoute.selectedRung, 'Mistral Large Latest', 'Default bulk task assigned to Mistral Large');

const fanoutRoute = engine.routeModelSpark('TRIAGE');
assert.strictEqual(fanoutRoute.selectedRung, 'Cerebras GPT-OSS 120B', 'Fast fanout triage assigned to Cerebras');

const codeRoute = engine.routeModelSpark('SCHEMA_MAPPING');
assert.strictEqual(codeRoute.selectedRung, 'Codestral Latest', 'Schema mapping assigned to Codestral');

const plannerRoute = engine.routeModelSpark('PLANNING');
assert.strictEqual(plannerRoute.selectedRung, 'Claude Opus 5 / Gemini Ultra', 'Planning assigned to high-tier model');
console.log('  [PASS] Test 5: T1.33 Model Router Tiered Routing');

// 6. Downstream Dispatch Spark
const validCompliance = engine.evaluateComplianceSpark(claimsIntent);
const dispatchResult = engine.generateDispatchSpark(claimsIntent, validCompliance);
assert.strictEqual(dispatchResult.success, true, 'Dispatch generation succeeds on valid input');
assert(dispatchResult.sparkId.startsWith('SPARK_'), 'Spark ID format verified');
assert.strictEqual(dispatchResult.crmPayload.recordId, dispatchResult.sparkId, 'CRM record ID matches Spark ID');
assert.strictEqual(dispatchResult.crmPayload.contact.name, 'David Henderson', 'CRM payload preserves contact name');

const failedDispatch = engine.generateDispatchSpark(claimsIntent, failBoundary);
assert.strictEqual(failedDispatch.success, false, 'Dispatch must abort when compliance fails');
console.log('  [PASS] Test 6: Downstream Dispatch Spark Synthesis');

// 7. Standalone $10k/mo NOI Trajectory (T1.25f & T1.25d)
const noiBaseline = engine.calculateNoiTrajectory({
  activeSubscribers: 0,
  avgMonthlyPriceUsd: 497,
  demandAllocationPct: 25.0
});
assert.strictEqual(noiBaseline.targetNoiMonthlyUsd, 10000, 'NOI target is $10k/mo');
assert.strictEqual(noiBaseline.currentNoiMonthlyUsd, 0, 'Current NOI is 0 at baseline');
assert.strictEqual(noiBaseline.subscribersNeededForTarget, 21, 'Math.ceil(10000/497) = 21 subscribers needed');
assert.strictEqual(noiBaseline.revenue25Compliant, true, '25% allocation is compliant');

const noiActive = engine.calculateNoiTrajectory({
  activeSubscribers: 10,
  avgMonthlyPriceUsd: 500,
  demandAllocationPct: 15.0
});
assert.strictEqual(noiActive.currentNoiMonthlyUsd, 5000, 'Current NOI is $5,000 for 10 subscribers @ $500');
assert.strictEqual(noiActive.targetGapUsd, 5000, 'Target gap is $5,000');
assert.strictEqual(noiActive.progressPct, 50.0, 'Progress is 50%');
assert.strictEqual(noiActive.revenue25Compliant, false, '15% allocation fails REVENUE-25 floor');
console.log('  [PASS] Test 7: Standalone $10k/mo NOI Trajectory Calculation');

// 8. End-to-End Pipeline Execution
const fullPipeline = engine.processSpark(rawClaimsCall, 'CLAIMS_FNOL');
assert.strictEqual(fullPipeline.overallSuccess, true, 'Full pipeline execution should succeed');
assert(fullPipeline.phases.intent.success, 'Intent phase successful');
assert(fullPipeline.phases.compliance.passed, 'Compliance phase passed');
assert(fullPipeline.phases.dispatch.success, 'Dispatch phase successful');
assert(fullPipeline.phases.revenue.targetNoiMonthlyUsd === 10000, 'Revenue phase accurate');
assert.strictEqual(fullPipeline.governance.t129Compliant, true, 'T1.29 compliance confirmed in governance block');
console.log('  [PASS] Test 8: End-to-End processSpark Pipeline Execution');

// 9. Full Engine Audit
const audit = engine.runAudit();
assert.strictEqual(audit.status, 'PASS', 'Audit should return PASS');
assert.strictEqual(audit.complianceChecks.zeroSpendDefault, true, 'Zero spend checked');
assert.strictEqual(audit.complianceChecks.persuasionBoundaryEnforced, true, 'Persuasion boundary checked');
assert.strictEqual(audit.complianceChecks.modelRoutingTiered, true, 'Model router checked');
console.log('  [PASS] Test 9: Full Engine Audit');

// 10. CLI Execution Check
const cliScriptPath = path.join(__dirname, '..', '02_Production_Apps', 'gemini_spark_workflow_engine.js');
const cliOutputJson = execFileSync(process.execPath, [cliScriptPath, '--json'], { encoding: 'utf8' });
const parsedCli = JSON.parse(cliOutputJson);
assert.strictEqual(parsedCli.status, 'PASS', 'CLI --json audit must pass');
assert(parsedCli.sampleRuns.claimsFnol.success, 'CLI sample run claimsFnol succeeds');
assert(parsedCli.sampleRuns.hvacDispatch.success, 'CLI sample run hvacDispatch succeeds');

const cliOutputText = execFileSync(process.execPath, [cliScriptPath, '--audit'], { encoding: 'utf8' });
assert(cliOutputText.includes('SERIES C GEMINI SPARK WORKFLOW ENGINE SCORECARD'), 'Scorecard header found');
assert(cliOutputText.includes('STANDALONE $10K/MO NOI TRAJECTORY'), 'NOI trajectory header found');
console.log('  [PASS] Test 10: CLI Execution with --json and --audit flags');

console.log('\n=== ALL 10 TESTS PASSED SUCCESSFULLY (Exit Code: 0) ===');
