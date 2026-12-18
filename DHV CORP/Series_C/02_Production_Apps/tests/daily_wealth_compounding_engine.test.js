/**
 * daily_wealth_compounding_engine.test.js
 * Comprehensive unit and integration test suite for Series C Daily Wealth Compounding Engine.
 *
 * Backlog Item: YT-SERIES-C-9B02E79B
 * Reference: "Rules of people who get Richer every day" (Max Flex, KaOkc0LE-x4)
 */

'use strict';

const assert = require('assert');
const path = require('path');
const { execFileSync } = require('child_process');
const {
  DailyWealthCompoundingEngine,
  COMPOUNDING_RULES,
  STANDALONE_NOI_TARGET_USD
} = require('../02_Production_Apps/daily_wealth_compounding_engine');

console.log('=== Running daily_wealth_compounding_engine test suite ===\n');

// 1. Instantiation and Constants
const engine = new DailyWealthCompoundingEngine();
assert(engine instanceof DailyWealthCompoundingEngine, 'Engine should instantiate properly');
assert.strictEqual(STANDALONE_NOI_TARGET_USD, 10000, 'Standalone NOI target must be $10,000/mo per T1.25f');
assert(COMPOUNDING_RULES.RULE_1_CONVEX_ASYMMETRY, 'Rule 1 constant must exist');
assert(COMPOUNDING_RULES.RULE_2_ASSET_OVER_LABOR, 'Rule 2 constant must exist');
assert(COMPOUNDING_RULES.RULE_3_REINVESTMENT_VELOCITY, 'Rule 3 constant must exist');
assert(COMPOUNDING_RULES.RULE_4_ZERO_FRICTION_DISTRIBUTION, 'Rule 4 constant must exist');
assert(COMPOUNDING_RULES.RULE_5_WEALTH_LEAK_ELIMINATION, 'Rule 5 constant must exist');
console.log('  [PASS] Test 1: Instantiation & Constants verification');

// 2. Rule 1: Asymmetric Convexity
const passConvex = engine.evaluateConvexity({
  fixedCostsMonthly: 0,
  variableMarginalCostPerUnit: 0,
  digitalAssetCount: 5,
  targetAov: 497
});
assert.strictEqual(passConvex.passed, true, 'Default zero-cost structure should pass convexity');
assert.strictEqual(passConvex.score, 100, 'Score should be 100 with zero fixed and marginal costs');
assert(passConvex.leverageRatio >= 5.0, 'Leverage ratio should exceed target threshold');

const failConvex = engine.evaluateConvexity({
  fixedCostsMonthly: 500,
  variableMarginalCostPerUnit: 20,
  digitalAssetCount: 1,
  targetAov: 100
});
assert.strictEqual(failConvex.passed, false, 'High overhead and low asset count must fail convexity');
assert(failConvex.score < 80, 'Score should be penalized for high overhead');
console.log('  [PASS] Test 2: Rule 1 Asymmetric Convexity evaluation');

// 3. Rule 2: Asset-Over-Labor
const passAsset = engine.evaluateAssetLeverage({
  autonomousTaskCount: 90,
  manualTaskCount: 10
});
assert.strictEqual(passAsset.passed, true, '90% autonomous tasks must pass Rule 2');
assert.strictEqual(passAsset.autonomousRatio, 0.900, 'Autonomous ratio calculation correct');

const failAsset = engine.evaluateAssetLeverage({
  autonomousTaskCount: 40,
  manualTaskCount: 60
});
assert.strictEqual(failAsset.passed, false, '40% autonomous tasks must fail Rule 2');
assert.strictEqual(failAsset.autonomousRatio, 0.400, 'Autonomous ratio calculation correct');
console.log('  [PASS] Test 3: Rule 2 Asset-Over-Labor evaluation');

// 4. Rule 3: Reinvestment Velocity (REVENUE-25)
const passReinvestment = engine.evaluateReinvestmentVelocity({
  demandAllocationPct: 25.0,
  prospectSendsPerDay: 5,
  dailyGoalsDemandRows: 1
});
assert.strictEqual(passReinvestment.passed, true, '25% allocation and 5 sends/day must pass Rule 3');
assert.strictEqual(passReinvestment.score, 100, 'Full score for meeting all REVENUE-25 requirements');

const failReinvestment = engine.evaluateReinvestmentVelocity({
  demandAllocationPct: 10.0,
  prospectSendsPerDay: 0,
  dailyGoalsDemandRows: 0
});
assert.strictEqual(failReinvestment.passed, false, '10% allocation and zero sends must fail Rule 3');
assert.strictEqual(failReinvestment.score, 50, 'Score should reflect failed REVENUE-25 criteria');
console.log('  [PASS] Test 4: Rule 3 Reinvestment Velocity (REVENUE-25) evaluation');

// 5. Rule 4: Zero-Friction Distribution
const passDistribution = engine.evaluateDistributionFriction({
  activeCheckoutLinks: 5,
  demoLineActive: true,
  instantOnboardingReady: true
});
assert.strictEqual(passDistribution.passed, true, '5 checkout links + active demo line must pass Rule 4');
assert.strictEqual(passDistribution.score, 100, 'Full score for complete distribution pipeline');

const failDistribution = engine.evaluateDistributionFriction({
  activeCheckoutLinks: 1,
  demoLineActive: false,
  instantOnboardingReady: false
});
assert.strictEqual(failDistribution.passed, false, 'Inactive demo line and 1 link must fail Rule 4');
assert(failDistribution.score < 85, 'Score should be below target friction threshold');
console.log('  [PASS] Test 5: Rule 4 Zero-Friction Distribution evaluation');

// 6. Rule 5: Wealth Leak Elimination
const passLeaks = engine.evaluateWealthLeaks({
  unauthorizedSpendUsd: 0,
  highTierTokenWastePct: 0,
  unverifiedClaimsCount: 0
});
assert.strictEqual(passLeaks.passed, true, '$0 spend and zero waste must pass Rule 5');
assert.strictEqual(passLeaks.score, 100, 'Perfect score for zero wealth leaks');

const failLeaks = engine.evaluateWealthLeaks({
  unauthorizedSpendUsd: 25,
  highTierTokenWastePct: 20,
  unverifiedClaimsCount: 2
});
assert.strictEqual(failLeaks.passed, false, 'Unauthorized spend must fail Rule 5');
assert(failLeaks.score <= 30, 'Penalties must compound on multiple leak violations');
console.log('  [PASS] Test 6: Rule 5 Wealth Leak Elimination evaluation');

// 7. Standalone $10k/mo NOI Trajectory (T1.25f)
const trajectoryInitial = engine.calculateNoiTrajectory({
  activeSubscribers: 0,
  avgMonthlyPriceUsd: 497,
  monthlyOperationalCostUsd: 0
});
assert.strictEqual(trajectoryInitial.targetNoiMonthlyUsd, 10000, 'Target is $10k/mo');
assert.strictEqual(trajectoryInitial.currentNoiMonthlyUsd, 0, 'Current NOI is 0 at baseline');
assert.strictEqual(trajectoryInitial.targetGapUsd, 10000, 'Target gap is $10,000');
assert.strictEqual(trajectoryInitial.subscribersNeededForTarget, 21, 'Math.ceil(10000/497) = 21 subscribers needed');
assert.strictEqual(trajectoryInitial.progressPct, 0, 'Progress 0%');

const trajectoryActive = engine.calculateNoiTrajectory({
  activeSubscribers: 10,
  avgMonthlyPriceUsd: 500,
  monthlyOperationalCostUsd: 0
});
assert.strictEqual(trajectoryActive.currentNoiMonthlyUsd, 5000, '10 * 500 = $5,000');
assert.strictEqual(trajectoryActive.targetGapUsd, 5000, 'Gap is $5,000');
assert.strictEqual(trajectoryActive.progressPct, 50.0, 'Progress is 50%');
assert.strictEqual(trajectoryActive.subscribersRemaining, 10, '10 subscribers remaining');
console.log('  [PASS] Test 7: Standalone $10k/mo NOI Trajectory (T1.25f) calculation');

// 8. Full Audit and Weighted Scoring
const fullAudit = engine.runAudit();
assert(typeof fullAudit.overallScore === 'number', 'Overall score must be numeric');
assert(fullAudit.overallScore >= 0 && fullAudit.overallScore <= 100, 'Overall score in [0, 100]');
assert(typeof fullAudit.compoundingTier === 'string', 'Compounding tier must be a string');
assert(typeof fullAudit.isCompoundingActive === 'boolean', 'Compounding active flag must be boolean');
assert(Array.isArray(fullAudit.recommendations), 'Recommendations must be an array');
assert.strictEqual(fullAudit.governance.series, 'Series C (AgentAngel.io)', 'Governance series tag verified');
console.log('  [PASS] Test 8: Full Audit execution and weighted tier scoring');

// 9. Formatted Report Generation
const formatted = engine.formatReport(fullAudit);
assert(typeof formatted === 'string' && formatted.length > 200, 'Formatted report must be non-empty string');
assert(formatted.includes('SERIES C DAILY WEALTH COMPOUNDING SCORECARD'), 'Report title present');
assert(formatted.includes('STANDALONE NOI TRAJECTORY'), 'NOI trajectory section present');
console.log('  [PASS] Test 9: Human-readable scorecard formatting');

// 10. CLI Execution Check
const cliScriptPath = path.join(__dirname, '..', '02_Production_Apps', 'daily_wealth_compounding_engine.js');
const cliOutputJson = execFileSync(process.execPath, [cliScriptPath, '--json'], { encoding: 'utf8' });
const parsedCli = JSON.parse(cliOutputJson);
assert(parsedCli.overallScore !== undefined, 'CLI --json output must parse properly');
assert(parsedCli.rules.convexity !== undefined, 'CLI output includes Rule 1');
assert(parsedCli.rules.assetLeverage !== undefined, 'CLI output includes Rule 2');
assert(parsedCli.rules.reinvestment !== undefined, 'CLI output includes Rule 3');
assert(parsedCli.rules.distribution !== undefined, 'CLI output includes Rule 4');
assert(parsedCli.rules.leaks !== undefined, 'CLI output includes Rule 5');
assert(parsedCli.noiTrajectory.targetNoiMonthlyUsd === 10000, 'CLI output includes T1.25f target');
console.log('  [PASS] Test 10: CLI execution with --json flag');

console.log('\n=== ALL 10 TESTS PASSED SUCCESSFULLY (Exit Code: 0) ===');
