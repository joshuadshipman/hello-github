/**
 * DHV CORP — Series C Tests
 * Unit & Integration Test Suite for Government Procurement & Contracting Engine
 * Backlog Item: YT-SERIES-C-28953A62
 * Reference: "How Anyone Can Make $10K+/Month From the Government" (Chris Koerner, xrU6tVo-qME)
 * Governance: GEMINI.md T1.25f (Standalone $10k/mo NOI) & T1.2 ($0 Spend Default)
 */

'use strict';

const assert = require('assert');
const path = require('path');
const { execSync } = require('child_process');

const {
  PROCUREMENT_THRESHOLDS,
  DHV_CAPABILITY_PROFILE,
  PUBLIC_SECTOR_TIERS,
  evaluateProcurementFriction,
  scoreOpportunity,
  calculateArbitrage,
  projectNoiRunway,
  generateCapabilityStatement,
  runOperationalAudit
} = require('../02_Production_Apps/government_procurement_engine');

console.log('=== Running government_procurement_engine test suite (YT-SERIES-C-28953A62) ===');

// ---------------------------------------------------------------------------
// Test 1: Statutory Constants & Threshold Integrity
// ---------------------------------------------------------------------------
assert(PROCUREMENT_THRESHOLDS.FEDERAL.MICRO_PURCHASE_STANDARD === 10000, 'Federal micro-purchase threshold must be $10,000');
assert(PROCUREMENT_THRESHOLDS.FEDERAL.SIMPLIFIED_ACQUISITION_LIMIT === 250000, 'SAT threshold must be $250,000');
assert(PROCUREMENT_THRESHOLDS.STATE_MUNICIPAL_DEFAULTS.TEXAS_MUNICIPAL_EXEMPT === 50000, 'Texas municipal threshold must be $50,000');
assert(typeof DHV_CAPABILITY_PROFILE.legalEntity === 'string', 'Legal entity must be set');
assert(DHV_CAPABILITY_PROFILE.diverseSupplierStatus.nglccCertified === true, 'NGLCC certification must be true');
console.log('  [PASS] Test 1: Statutory thresholds and corporate profiles validated');

// ---------------------------------------------------------------------------
// Test 2: NAICS Codes & Capability Statement
// ---------------------------------------------------------------------------
const caps = generateCapabilityStatement();
assert(caps.designatedNaicsCodes.length >= 5, 'Must contain at least 5 primary NAICS codes');
assert(caps.designatedNaicsCodes.some(n => n.code === '561421'), 'Must include 561421 Telephone Answering / Voice AI');
assert(caps.designatedNaicsCodes.some(n => n.code === '541511'), 'Must include 541511 Custom Computer Programming');
assert(caps.procurementMethodsAccepted.includes('Government Commercial Purchase Card (P-Card)'), 'Must accept P-Cards');
console.log('  [PASS] Test 2: NAICS mapping and capability statement generated');

// ---------------------------------------------------------------------------
// Test 3: Micro-Purchase Friction Evaluation (FAR Part 13)
// ---------------------------------------------------------------------------
// Sub-$10k Federal: Zero Friction P-Card
const microResult = evaluateProcurementFriction(9996, 'FEDERAL');
assert.strictEqual(microResult.status, 'PASS');
assert.strictEqual(microResult.frictionLevel, 'ZERO_FRICTION');
assert.strictEqual(microResult.pCardEligible, true);
assert.strictEqual(microResult.requiresFormalRfp, false);

// $50k Federal: Simplified Acquisition Procedure (SAT)
const satResult = evaluateProcurementFriction(50000, 'FEDERAL');
assert.strictEqual(satResult.status, 'PASS');
assert.strictEqual(satResult.frictionLevel, 'LOW_FRICTION');
assert.strictEqual(satResult.pathway, 'SIMPLIFIED_ACQUISITION_PROCEDURE');
assert.strictEqual(satResult.pCardEligible, false);

// $500k Federal: High Friction Formal RFP
const rfpResult = evaluateProcurementFriction(500000, 'FEDERAL');
assert.strictEqual(rfpResult.status, 'HEAVY_GATE');
assert.strictEqual(rfpResult.frictionLevel, 'HIGH_FRICTION');
assert.strictEqual(rfpResult.requiresFormalRfp, true);

// State Texas: $45,000 is under $50,000 exempt threshold
const txResult = evaluateProcurementFriction(45000, 'STATE_TEXAS');
assert.strictEqual(txResult.status, 'PASS');
assert.strictEqual(txResult.frictionLevel, 'ZERO_FRICTION');

console.log('  [PASS] Test 3: Procurement friction across jurisdictions validated');

// ---------------------------------------------------------------------------
// Test 4: Opportunity Win-Probability Scoring Model
// ---------------------------------------------------------------------------
const highConvictionOpp = scoreOpportunity({
  title: 'Housing Authority Automated Tenant Emergency Intake',
  estimatedValueUsd: 9996,
  naicsCode: '561421',
  jurisdiction: 'FEDERAL',
  isSmallBusinessSetAside: true,
  isDiverseSetAsideEligible: true,
  competitorDensity: 'LOW'
});
assert(highConvictionOpp.finalScore >= 80, 'High-conviction opportunity should score >= 80');
assert.strictEqual(highConvictionOpp.tier, 'TIER_A_HIGH_CONVICTION');

const crowdedOpp = scoreOpportunity({
  title: 'Generic Enterprise IT RFP',
  estimatedValueUsd: 500000,
  naicsCode: '999999',
  jurisdiction: 'FEDERAL',
  isSmallBusinessSetAside: false,
  isDiverseSetAsideEligible: false,
  competitorDensity: 'HIGH'
});
assert(crowdedOpp.finalScore < 60, 'High-friction crowded RFP should score < 60');
console.log('  [PASS] Test 4: Opportunity win-probability scoring model verified');

// ---------------------------------------------------------------------------
// Test 5: Subcontracting Arbitrage & Prompt Payment Act Net-30 Cash Flow
// ---------------------------------------------------------------------------
const arb = calculateArbitrage(100000, 70000, '2026-09-01T00:00:00.000Z');
assert.strictEqual(arb.grossRetainedProfitUsd, 30000);
assert.strictEqual(arb.marginPercentage, 30.0);
assert.strictEqual(arb.isHealthyArbitrage, true);
assert.strictEqual(arb.cashFlowSchedule.invoiceDate, '2026-09-01');
assert.strictEqual(arb.cashFlowSchedule.statutoryPromptPaymentNet30Due, '2026-10-01');
assert(arb.cashFlowSchedule.dailyLateFeeAccrualUsd > 0, 'Late fee interest must be calculated');

// Unhealthy arbitrage test (< 15% margin)
const tightArb = calculateArbitrage(100000, 90000);
assert.strictEqual(tightArb.marginPercentage, 10.0);
assert.strictEqual(tightArb.isHealthyArbitrage, false);
console.log('  [PASS] Test 5: Arbitrage margin and Prompt Payment Act schedule verified');

// ---------------------------------------------------------------------------
// Test 6: Standalone $10,000/mo NOI Target Modeler (T1.25f)
// ---------------------------------------------------------------------------
const emptyModel = projectNoiRunway([], []);
assert.strictEqual(emptyModel.targetNoiUsd, 10000);
assert.strictEqual(emptyModel.currentNoiUsd, 0);
assert.strictEqual(emptyModel.gapUsd, 10000);
assert.strictEqual(emptyModel.pathwayToCloseGap.optionMicroPurchaseUnits.requiredUnits, 13); // ceil(10000 / 833) = 13

// Model with existing revenue
const activeAccounts = [
  { accountName: 'Municipal Housing Authority A', monthlyValueUsd: 833 },
  { accountName: 'City Transit Dispatch', monthlyValueUsd: 833 }
];
const pipeline = [
  { title: 'County 311 Voice Bot', monthlyValueUsd: 2500, winProbabilityPercent: 60 }
];
const activeModel = projectNoiRunway(activeAccounts, pipeline);
assert(activeModel.currentMonthlyRevenueUsd === 1666, 'Current monthly revenue must be 1666');
assert(activeModel.currentNoiUsd === 1616, 'Current NOI must account for cost floor');
assert(activeModel.pipelineForecast.weightedMonthlyContributionUsd === 1500, 'Pipeline contribution must be 1500');
console.log('  [PASS] Test 6: Standalone $10k/mo NOI model validated');

// ---------------------------------------------------------------------------
// Test 7: Operational Audit Harness
// ---------------------------------------------------------------------------
const audit = runOperationalAudit();
assert.strictEqual(audit.checks.microPurchaseFrictionCheck, 'PASS');
assert.strictEqual(audit.checks.opportunityScoringIntegrity, 'PASS');
assert.strictEqual(audit.checks.promptPaymentCashFlowAccuracy, 'PASS');
assert.strictEqual(audit.checks.standaloneNoiModelProjection, 'PASS');
assert.strictEqual(audit.checks.capabilityStatementReady, 'PASS');
console.log('  [PASS] Test 7: Operational audit integrity passed all 5 gates');

// ---------------------------------------------------------------------------
// Test 8: CLI Execution Verification
// ---------------------------------------------------------------------------
const enginePath = path.resolve(__dirname, '../02_Production_Apps/government_procurement_engine.js');
const cliOutput = execSync(`node "${enginePath}" --audit --format json`, { encoding: 'utf8' });
const cliParsed = JSON.parse(cliOutput);
assert.strictEqual(cliParsed.checks.microPurchaseFrictionCheck, 'PASS', 'CLI JSON output must contain valid audit check');

const cliCaps = execSync(`node "${enginePath}" --capabilities`, { encoding: 'utf8' });
assert(cliCaps.includes('DUB HUJAR VENTURES LLC'), 'CLI capabilities output must render entity name');
console.log('  [PASS] Test 8: CLI invocation and JSON serialization verified');

console.log('\n✅ ALL 8 TESTS PASSED WITH ZERO ERRORS. Engine production-ready.');
