/**
 * TEST SUITE: Trades Career Transition & Operational Sizing Engine (Series C)
 * ===========================================================================
 * Verifies the domain intelligence, scoring algorithms, contractor onboarding
 * profiles, and estate governance compliance for Series C trade operations:
 * - Trade evaluation scoring (Physical Sustainability, Licensing Ramp, Capital Efficiency)
 * - Brain-over-back vs. high-attrition ranking integrity
 * - T1.29 Persuasion Boundary compliance
 * - T1.33 Model Router tiered rung assignments
 * - T1.2 $0 spend compliance & Four Gates checks
 * - T1.25f Standalone $10k/mo NOI target & T1.25d REVENUE-25 mandate
 * - Full pipeline integration and CLI output
 */

'use strict';

const assert = require('assert');
const path = require('path');
const { execFileSync } = require('child_process');
const {
  TradesCareerTransitionEngine,
  TRADE_CATALOG,
  MODEL_ROUTER_RUNGS,
  STANDALONE_NOI_TARGET_USD,
  DEMAND_ALLOCATION_FLOOR_PCT,
  DEFAULT_TRADES_AOV_MONTHLY_USD
} = require('../02_Production_Apps/trades_career_transition_engine');

console.log('=== RUNNING TRADES CAREER TRANSITION ENGINE TEST SUITE ===');

const engine = new TradesCareerTransitionEngine();

// -----------------------------------------------------------------------------
// Test 1: Instantiation & Governance Constants
// -----------------------------------------------------------------------------
assert(engine instanceof TradesCareerTransitionEngine, 'Engine must instantiate as an instance of TradesCareerTransitionEngine');
assert.strictEqual(STANDALONE_NOI_TARGET_USD, 10000, 'Standalone NOI target must be $10,000/mo per T1.25f');
assert.strictEqual(DEMAND_ALLOCATION_FLOOR_PCT, 25.0, 'Demand allocation floor must be 25% per T1.25d');
assert.strictEqual(DEFAULT_TRADES_AOV_MONTHLY_USD, 497, 'Default trades AOV must be $497/mo');

// Test spend guard throws on non-zero spend limit
assert.throws(() => {
  new TradesCareerTransitionEngine({ spendLimitUsd: 10 });
}, /ESTATE LAW T1.2 VIOLATION/, 'Engine must abort if spend limit is greater than $0');
console.log('  [PASS] Test 1: Instantiation & Estate Governance Constants verified');

// -----------------------------------------------------------------------------
// Test 2: Trade Catalog Completeness & Integrity
// -----------------------------------------------------------------------------
const catalogKeys = Object.keys(TRADE_CATALOG);
assert(catalogKeys.length >= 12, 'Catalog must contain at least 12 evaluated trades');

const expectedTrades = [
  'HOME_INSPECTION', 'ELECTRICAL_SERVICE', 'HVAC_SERVICE', 'LOCKSMITH_ACCESS',
  'WATER_TREATMENT', 'PRECISION_WELDING', 'LOW_VOLTAGE_SECURITY',
  'ROOFING', 'CONCRETE_MASONRY', 'DRYWALL_TAPING', 'FLOORING_INSTALLATION', 'SEWER_TRENCHING'
];

expectedTrades.forEach(id => {
  assert(TRADE_CATALOG[id], `Trade ID ${id} must exist in catalog`);
  const t = TRADE_CATALOG[id];
  assert(typeof t.name === 'string' && t.name.length > 0, `Trade ${id} must have a valid name`);
  assert(typeof t.physicalStrainScore === 'number' && t.physicalStrainScore >= 1 && t.physicalStrainScore <= 10, `Trade ${id} physicalStrainScore must be between 1 and 10`);
  assert(Array.isArray(t.jointVulnerability) && t.jointVulnerability.length > 0, `Trade ${id} must list joint vulnerabilities`);
  assert(typeof t.licensingRunwayMonths === 'number' && t.licensingRunwayMonths > 0, `Trade ${id} licensing runway must be positive`);
  assert(typeof t.initialCapitalSetupUsd === 'number' && t.initialCapitalSetupUsd > 0, `Trade ${id} capital setup must be positive`);
  assert(Array.isArray(t.emergencyIntakeFields) && t.emergencyIntakeFields.length >= 4, `Trade ${id} must have at least 4 intake fields`);
});
console.log('  [PASS] Test 2: Trade Catalog Completeness (12 trades verified)');

// -----------------------------------------------------------------------------
// Test 3: Individual Trade Evaluation Mechanics
// -----------------------------------------------------------------------------
const homeInspectionEval = engine.evaluateTrade('HOME_INSPECTION');
assert.strictEqual(homeInspectionEval.tradeId, 'HOME_INSPECTION');
assert.strictEqual(homeInspectionEval.tier, 'RECOMMENDED_BRAIN_OVER_BACK');
assert.strictEqual(homeInspectionEval.suitabilityVerdict, 'HIGHLY_RECOMMENDED');
assert(homeInspectionEval.scores.physicalSustainabilityIndex >= 70, 'Home inspection must have high physical sustainability');
assert(homeInspectionEval.scores.licensingRampIndex >= 85, 'Home inspection must have rapid licensing ramp');
assert(homeInspectionEval.financialImpact.annualRecoveredRevenueEstimateUsd > 20000, 'Home inspection solo operator must recover significant revenue');

const roofingEval = engine.evaluateTrade('ROOFING');
assert.strictEqual(roofingEval.tradeId, 'ROOFING');
assert.strictEqual(roofingEval.tier, 'HIGH_ATTRITION_PHYSICAL');
assert.strictEqual(roofingEval.suitabilityVerdict, 'HIGH_RISK_PHYSICAL_ATTRITION');
assert(roofingEval.scores.physicalSustainabilityIndex < 20, 'Roofing must have low physical sustainability for 40+');
console.log('  [PASS] Test 3: Trade Evaluation Mechanics & Formula Integrity verified');

// -----------------------------------------------------------------------------
// Test 4: Ranking Integrity (Brain-Over-Back vs High-Attrition)
// -----------------------------------------------------------------------------
const rankedTrades = engine.rankAllTrades();
assert.strictEqual(rankedTrades.length, catalogKeys.length, 'All catalog trades must be ranked');

// The top ranked trades must be in the RECOMMENDED tier
const topThree = rankedTrades.slice(0, 3);
topThree.forEach(t => {
  assert.strictEqual(t.tier, 'RECOMMENDED_BRAIN_OVER_BACK', `Top trade ${t.name} must be RECOMMENDED_BRAIN_OVER_BACK`);
});

// High attrition trades must rank below brain-over-back trades
const bottomThree = rankedTrades.slice(-3);
bottomThree.forEach(t => {
  assert.strictEqual(t.tier, 'HIGH_ATTRITION_PHYSICAL', `Bottom trade ${t.name} must be HIGH_ATTRITION_PHYSICAL`);
});

assert(homeInspectionEval.scores.overallTransitionScore > roofingEval.scores.overallTransitionScore, 'Home Inspection must score significantly higher than Roofing for 40+ entrants');
console.log('  [PASS] Test 4: Ranking Integrity (Brain-over-back strictly outranks high-attrition)');

// -----------------------------------------------------------------------------
// Test 5: Contractor Profile Generation & Intake SOP
// -----------------------------------------------------------------------------
const profile = engine.generateContractorProfile('ELECTRICAL_SERVICE', {
  businessName: 'Apex Electrical Solutions',
  leadTechnician: 'Marcus Vance',
  callbackPhone: '+1 (214) 555-8932'
});

assert(profile.profileId.startsWith('PROFILE_ELECTRICAL_SERVICE_'), 'Profile ID must carry trade prefix');
assert.strictEqual(profile.businessName, 'Apex Electrical Solutions');
assert.strictEqual(profile.leadTechnician, 'Marcus Vance');
assert(profile.intakeSop.receptionistGreeting.includes('Apex Electrical Solutions'), 'Greeting must include business name');
assert(profile.intakeSop.requiredFields.includes('panelTripping'), 'Intake fields must include electrical specific fields');
assert(profile.intakeSop.triageRules.urgent.includes('sparking'), 'Urgent triage rules must cover electrical hazards');
assert.strictEqual(profile.governance.spendLimitUsd, 0, 'Profile governance must enforce $0 spend');
console.log('  [PASS] Test 5: Contractor Profile Generation & Intake SOP verified');

// -----------------------------------------------------------------------------
// Test 6: T1.29 Persuasion Boundary Enforcement
// -----------------------------------------------------------------------------
const compliantCheck = engine.validatePersuasionBoundary(
  'Caller reports active sparking in the main service panel.',
  'Calmly record client name, address, and dispatch on-call technician.'
);
assert.strictEqual(compliantCheck.passed, true, 'Pure factual intake must pass Persuasion Boundary');
assert.strictEqual(compliantCheck.status, 'COMPLIANT_T1_29');

const violationCheck = engine.validatePersuasionBoundary(
  'Caller is hesitant about service fee.',
  'Use a scarcity whisper and tell them limited spots available today so buy now before price rises.'
);
assert.strictEqual(violationCheck.passed, false, 'Coercive tactics must be caught by Persuasion Boundary');
assert.strictEqual(violationCheck.status, 'VIOLATION_T1_29');
assert(violationCheck.violations.length >= 2, 'Multiple violations must be flagged');
console.log('  [PASS] Test 6: T1.29 Persuasion Boundary Validation verified');

// -----------------------------------------------------------------------------
// Test 7: T1.33 Model Router Rung Allocation
// -----------------------------------------------------------------------------
const plannerRung = engine.assignModelRouterRung('planning');
assert(plannerRung.model.includes('Opus') || plannerRung.model.includes('Ultra'), 'Planning tasks must route to Claude Opus / Gemini Ultra');

const primaryWorkerRung = engine.assignModelRouterRung('refactoring');
assert(primaryWorkerRung.model.includes('Mistral') || primaryWorkerRung.model.includes('Codestral'), 'Refactoring tasks must route to Mistral / Codestral');

const fastFanoutRung = engine.assignModelRouterRung('voice_triage');
assert(fastFanoutRung.model.includes('Cerebras') || fastFanoutRung.model.includes('Ollama'), 'Voice triage must route to Cerebras / Ollama');
assert(fastFanoutRung.targetLatencyMs <= 300, 'Fast fanout must have sub-300ms latency');
console.log('  [PASS] Test 7: T1.33 Model Router Tiered Rungs verified');

// -----------------------------------------------------------------------------
// Test 8: Standalone $10k/mo NOI & REVENUE-25 Trajectory
// -----------------------------------------------------------------------------
const noiTrajectory = engine.calculateNoiTrajectory(5, 497);
assert.strictEqual(noiTrajectory.targetMonthlyNoiUsd, 10000, 'Target NOI must be $10,000');
assert.strictEqual(noiTrajectory.currentAccounts, 5);
assert.strictEqual(noiTrajectory.pricePerAccountMonthlyUsd, 497);
assert.strictEqual(noiTrajectory.currentGrossMrrUsd, 2485);
assert.strictEqual(noiTrajectory.currentNetNoiUsd, 2485); // 0 infrastructure cost under $0 law
assert.strictEqual(noiTrajectory.accountsNeededFor10kNoi, 21, 'Math.ceil(10000/497) must equal 21 accounts');
assert.strictEqual(noiTrajectory.remainingAccountsNeeded, 16);
assert.strictEqual(noiTrajectory.pctOfGoalReached, 24.9);
assert.strictEqual(noiTrajectory.demandAllocation.floorPct, 25.0, 'Standing demand floor must be 25%');
assert.strictEqual(noiTrajectory.demandAllocation.standingDemandHoursDaily, 2.0, '25% of 8-hour workday must equal 2.0 hours');
console.log('  [PASS] Test 8: Standalone $10k/mo NOI & REVENUE-25 Trajectory verified');

// -----------------------------------------------------------------------------
// Test 9: Cryptographic Execution Receipt & Idempotency
// -----------------------------------------------------------------------------
const receipt1 = engine.generateExecutionReceipt('contractor_evaluation', { tradeId: 'HOME_INSPECTION' });
const receipt2 = engine.generateExecutionReceipt('contractor_evaluation', { tradeId: 'HOME_INSPECTION' });
assert.strictEqual(receipt1.receiptHash, receipt2.receiptHash, 'Receipt hashes must be deterministic for identical payloads');
assert.strictEqual(receipt1.spendCostUsd, 0.0, 'Receipt must show $0 spend');
assert.strictEqual(receipt1.t1GatesPassed, true, 'Receipt must certify T1 Gates passed');
console.log('  [PASS] Test 9: Cryptographic Execution Receipt & Idempotency verified');

// -----------------------------------------------------------------------------
// Test 10: CLI Subprocess Integration Execution
// -----------------------------------------------------------------------------
const scriptPath = path.resolve(__dirname, '../02_Production_Apps/trades_career_transition_engine.js');

const rankOutput = execFileSync(process.execPath, [scriptPath, '--rank'], { encoding: 'utf8' });
assert(rankOutput.includes('SKILLED TRADES RANKING'), 'CLI --rank must produce ranked summary');
assert(rankOutput.includes('Home & Commercial Property Inspection'), 'CLI --rank must include top trade');

const evalOutput = execFileSync(process.execPath, [scriptPath, '--eval', 'LOCKSMITH_ACCESS'], { encoding: 'utf8' });
const evalParsed = JSON.parse(evalOutput);
assert.strictEqual(evalParsed.tradeId, 'LOCKSMITH_ACCESS');
assert.strictEqual(evalParsed.tier, 'RECOMMENDED_BRAIN_OVER_BACK');

const noiOutput = execFileSync(process.execPath, [scriptPath, '--noi', '10'], { encoding: 'utf8' });
const noiParsed = JSON.parse(noiOutput);
assert.strictEqual(noiParsed.currentAccounts, 10);
assert.strictEqual(noiParsed.currentGrossMrrUsd, 4970);
assert.strictEqual(noiParsed.accountsNeededFor10kNoi, 21);
console.log('  [PASS] Test 10: CLI Subprocess Execution (--rank, --eval, --noi) verified');

console.log('\n=== ALL 10 TESTS PASSED SUCCESSFULLY (Exit Code: 0) ===\n');
process.exit(0);
