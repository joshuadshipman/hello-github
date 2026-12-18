#!/usr/bin/env node
'use strict';
/**
 * Self-test for gpt56_linkedin_ab_engine.js (YT-SERIES-C-0193577B).
 * 
 * Verifies:
 * 1. $0 Law (zero metered dependencies, no paid API calls).
 * 2. Multi-vertical post generation (Trade Dispatch, Claims FNOL, Enterprise AI, Legal Tech).
 * 3. Archetype generation (Hook+Breakdown, Contrarian Mythbuster, Case Study Teardown).
 * 4. Anti-slop and Persuasion Boundary compliance sanitation.
 * 5. Manual workflow baseline calibration.
 * 6. Metric scoring engines (Hook strength, Readability/Dwell, SEO discoverability, EPI).
 * 7. Welch's t-test statistical significance calculation.
 * 8. Full A/B test execution and safe staging to review queue (Zero Outbound Gate).
 * 9. Adversarial input resilience.
 * 
 * Exits 0 on pass, 1 on any failure.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const modulePath = path.join(__dirname, 'gpt56_linkedin_ab_engine.js');
const source = fs.readFileSync(modulePath, 'utf8');

console.log('[SELFTEST START] gpt56_linkedin_ab_engine.selftest.js');

// ---------------------------------------------------------------------------
// CHECK 1: $0 Law & Gate 1/3 Verification
// ---------------------------------------------------------------------------
console.log('-> Check 1: $0 law & zero metered dependencies');
assert.ok(!/require\(['"]openai['"]\)/i.test(source), 'Must not import openai sdk');
assert.ok(!/require\(['"]@anthropic-ai/i.test(source), 'Must not import anthropic sdk');
assert.ok(!/api\.openai\.com/i.test(source), 'Must not reference metered OpenAI API endpoints');
assert.ok(!/api\.anthropic\.com/i.test(source), 'Must not reference metered Anthropic API endpoints');
assert.ok(!/fetch\(['"]https:\/\/api\.linkedin\.com/i.test(source), 'Must not make outbound calls to LinkedIn API (T1.1 Gate 3)');

const {
  GPT56LinkedInGenerator,
  ManualWorkflowBaseline,
  ABTestingEngagementEngine,
  VERTICAL_SPECS,
  BANNED_BUZZWORDS
} = require(modulePath);

// ---------------------------------------------------------------------------
// CHECK 2: Generator Multi-Vertical & Archetype Verification
// ---------------------------------------------------------------------------
console.log('-> Check 2: Multi-vertical and archetype post generation');
const generator = new GPT56LinkedInGenerator();

const testVerticals = ['trade_dispatch', 'claims_fnol', 'enterprise_ai', 'legal_compliance'];
const testArchetypes = ['short_form_hook_breakdown', 'contrarian_mythbuster', 'teardown_case_study'];

for (const vertical of testVerticals) {
  for (const archetype of testArchetypes) {
    const post = generator.generatePost(vertical, archetype);
    assert.ok(post && post.content, `Expected generated post for ${vertical} / ${archetype}`);
    assert.ok(post.content.length > 100, `Post too short for ${vertical} / ${archetype}: ${post.content.length} chars`);
    assert.ok(post.hook.length > 0, `Expected non-empty hook for ${vertical} / ${archetype}`);
    assert.ok(Array.isArray(post.hashtags) && post.hashtags.length >= 3, `Expected at least 3 hashtags for ${vertical}`);
    assert.ok(post.productionTimeSeconds > 0 && post.productionTimeSeconds < 10, 'Expected fast automated production time (<10s)');
  }
}

// ---------------------------------------------------------------------------
// CHECK 3: Anti-Slop & Persuasion Boundary Enforcement
// ---------------------------------------------------------------------------
console.log('-> Check 3: Anti-slop and persuasion boundary sanitation');
const slopInput = 'Our revolutionary and cutting-edge game-changer will disrupt the industry and unlock your true potential.';
const sanitizedSlop = generator.sanitizeText(slopInput);
for (const buzzword of ['revolutionary', 'cutting-edge', 'game-changer', 'disrupt the industry']) {
  assert.ok(!sanitizedSlop.toLowerCase().includes(buzzword), `Expected buzzword "${buzzword}" to be sanitized`);
}

const persuasionInput = 'You must act now or lose everything with this secret technique that carriers hate!';
const sanitizedPersuasion = generator.sanitizeText(persuasionInput);
assert.ok(!sanitizedPersuasion.includes('you must act now or lose everything'), 'Expected coercive phrase to be sanitized');

// ---------------------------------------------------------------------------
// CHECK 4: Manual Workflow Baseline Verification
// ---------------------------------------------------------------------------
console.log('-> Check 4: Manual workflow baseline calibration');
const baseline = new ManualWorkflowBaseline();
const manualPost = baseline.generatePost('trade_dispatch');
assert.ok(manualPost && manualPost.content, 'Expected manual baseline post');
assert.ok(manualPost.productionTimeSeconds >= 1000, `Expected manual production time >= 1000s, got ${manualPost.productionTimeSeconds}s`);
assert.ok(manualPost.generator.includes('Manual'), 'Expected generator name to denote manual baseline');

// ---------------------------------------------------------------------------
// CHECK 5: Metrics Scoring Engines Verification
// ---------------------------------------------------------------------------
console.log('-> Check 5: Hook, Readability, SEO and EPI scoring');
const engine = new ABTestingEngagementEngine();

// Hook Strength
const strongHookText = 'Hiring a 3rd night dispatcher won\'t fix your after-hours call leakage.\n\nHere is what happens at 7:15 PM:';
const weakHookText = 'Hey network, I wanted to share some thoughts on after-hours dispatch for home services companies.';
const strongHookScore = engine.evaluateHookStrength(strongHookText);
const weakHookScore = engine.evaluateHookStrength(weakHookText);
assert.ok(strongHookScore > weakHookScore, `Expected strong hook (${strongHookScore}) > weak hook (${weakHookScore})`);

// Readability & Dwell
const scannablePost = `Hook line.\n\nParagraph 1.\n\n• Point A\n• Point B\n• Point C\n\nCall to action.\n\nClosing question?`;
const wallOfText = `This is a long unbroken paragraph that goes on and on without any line breaks or bullet points or scannable formatting which makes it very hard to read on a mobile phone screen during a busy workday and therefore users will quickly scroll past it.`;
const scannableScore = engine.evaluateReadabilityAndDwell(scannablePost);
const wallScore = engine.evaluateReadabilityAndDwell(wallOfText);
assert.ok(scannableScore > wallScore, `Expected scannable (${scannableScore}) > wall of text (${wallScore})`);

// SEO Discoverability
const seoPost = `At AgentAngel.io, our after-hours calls engine prevents missed call revenue in field service automation.\n\n#TradeServices #FieldService #HVAC #Plumbing`;
const noSeoPost = `Just an ordinary update about life and general business with no relevant tags or keywords.`;
const seoScore1 = engine.evaluateSeoDiscoverability(seoPost, 'trade_dispatch');
const seoScore2 = engine.evaluateSeoDiscoverability(noSeoPost, 'trade_dispatch');
assert.ok(seoScore1 > seoScore2, `Expected SEO post (${seoScore1}) > non-SEO post (${seoScore2})`);

// Composite EPI
const epiResult = engine.computeEngagementPredictionIndex(strongHookText + '\n\n• Test bullet\n• Test bullet 2\n• Test bullet 3\n\nWhat is your protocol?\n\n#HVAC #Plumbing #TradeServices', 'trade_dispatch');
assert.ok(epiResult.epi >= 0 && epiResult.epi <= 100, `EPI must be between 0 and 100, got ${epiResult.epi}`);
assert.ok(epiResult.hookScore > 0 && epiResult.dwellScore > 0, 'Component scores must be positive');

// ---------------------------------------------------------------------------
// CHECK 6: Welch\'s T-Test Statistical Computation
// ---------------------------------------------------------------------------
console.log('-> Check 6: Welch\'s t-test calculation accuracy');
const group1 = [40, 42, 38, 45, 39, 41];
const group2 = [85, 88, 82, 90, 86, 89];
const tTest = engine.calculateWelchTTest(group1, group2);
assert.ok(tTest.tStat > 10, `Expected large tStat for distinctly separated groups, got ${tTest.tStat}`);
assert.ok(tTest.pValue < 0.001, `Expected significant pValue, got ${tTest.pValue}`);
assert.strictEqual(tTest.significant, true, 'Expected test to be statistically significant');

// Equal groups test
const equalTTest = engine.calculateWelchTTest([50, 50, 50], [50, 50, 50]);
assert.strictEqual(equalTTest.tStat, 0, 'Expected tStat 0 for identical groups');

// ---------------------------------------------------------------------------
// CHECK 7: Full A/B Test Execution & Safe Staging
// ---------------------------------------------------------------------------
console.log('-> Check 7: Full A/B test run and safe review staging');
const testRun = engine.runABTest({ samplesPerVariant: 6, verticalId: 'claims_fnol' });

assert.ok(testRun && testRun.testId, 'Expected valid testRun object with testId');
assert.strictEqual(testRun.sampleSizePerVariant, 6, 'Expected sample size 6 per variant');
assert.ok(testRun.comparisons.timeReductionPercent > 90, `Expected >90% time reduction, got ${testRun.comparisons.timeReductionPercent}%`);
assert.ok(testRun.comparisons.epiLiftPercent > 0, `Expected positive EPI lift, got ${testRun.comparisons.epiLiftPercent}%`);
assert.strictEqual(testRun.comparisons.winner, 'Variant B (GPT 5.6 Automated)', 'Expected Variant B to win A/B test');

// Verify safe staging files exist
const reportJsonPath = path.join(__dirname, '..', '..', 'data', 'reports', `linkedin_ab_test_${testRun.testId}.json`);
assert.ok(fs.existsSync(reportJsonPath), `Expected report JSON file to exist at ${reportJsonPath}`);
const jsonContent = JSON.parse(fs.readFileSync(reportJsonPath, 'utf8'));
assert.strictEqual(jsonContent.testId, testRun.testId, 'Report JSON content must match testId');

const reviewQueuePath = path.join(__dirname, 'pending_reviews.json');
assert.ok(fs.existsSync(reviewQueuePath), `Expected review queue file at ${reviewQueuePath}`);
const reviewQueue = JSON.parse(fs.readFileSync(reviewQueuePath, 'utf8'));
assert.ok(Array.isArray(reviewQueue.pending_items), 'Expected pending_items array in review queue');
const stagedEntry = reviewQueue.pending_items.find(i => i.item_id === testRun.testId);
assert.ok(stagedEntry, 'Expected test run to be staged in pending_reviews.json');
assert.strictEqual(stagedEntry.status, 'PENDING_EXEC_REVIEW', 'Staged status must be PENDING_EXEC_REVIEW');

// ---------------------------------------------------------------------------
// CHECK 8: Adversarial & Edge Cases Handling
// ---------------------------------------------------------------------------
console.log('-> Check 8: Adversarial and edge case handling');
assert.strictEqual(engine.evaluateHookStrength(null), 0, 'Null hook must score 0');
assert.strictEqual(engine.evaluateReadabilityAndDwell(''), 0, 'Empty text must score 0');
assert.strictEqual(engine.evaluateSeoDiscoverability(12345, 'trade_dispatch'), 0, 'Numeric input must score 0');

const fallbackPost = generator.generatePost('nonexistent_vertical_id');
assert.ok(fallbackPost && fallbackPost.content, 'Expected safe fallback for invalid vertical');

const singleSampleTTest = engine.calculateWelchTTest([10], [20]);
assert.strictEqual(singleSampleTTest.significant, false, 'Single element arrays must fail gracefully without exception');

console.log('------------------------------------------------------------');
console.log('SELFTEST PASS: gpt56_linkedin_ab_engine.js (8/8 check suites passed)');
console.log('------------------------------------------------------------');
process.exit(0);
