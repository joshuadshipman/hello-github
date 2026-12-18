'use strict';
/**
 * TEST SUITE: JITRO SEO CONTENT BRIEF ENGINE
 * ----------------------------------------------------------------------------
 * End-to-end verification of the goal-driven SEO brief generation engine.
 * Tests multiple Series C verticals (Plumbing, Auto Claims, HVAC),
 * ensures deterministic scoring >= 85, validates telephony integrity,
 * verifies compliance with brand laws and persuasion boundaries, and
 * tests adversarial edge cases.
 *
 * $0 compute. Pure local Node.js.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const engine = require('../02_Production_Apps/Marketing_Agents/lib/jitro_seo_brief_engine.js');

function runTests() {
  console.log('===============================================================');
  console.log('JITRO SEO CONTENT BRIEF ENGINE — END-TO-END TEST HARNESS');
  console.log('===============================================================');

  let passedTests = 0;
  let totalTests = 0;

  function test(name, fn) {
    totalTests++;
    try {
      fn();
      console.log(`  [PASS] Test ${totalTests}: ${name}`);
      passedTests++;
    } catch (err) {
      console.error(`  [FAIL] Test ${totalTests}: ${name}`);
      console.error(`         Error: ${err.message}`);
      process.exitCode = 1;
    }
  }

  // 1. Plumbing Vertical Brief Generation & Scoring
  test('Plumbing vertical generates complete brief meeting >= 85 quality threshold', () => {
    const goal = {
      vertical: 'plumbing',
      metro: 'Dallas-Fort Worth',
      focus: 'emergency_answering',
      targetAudience: 'Plumbing business owners & master plumbers',
    };
    const result = engine.generateBrief(goal);
    assert.strictEqual(result.ok, true, 'Result ok flag must be true');
    assert.ok(result.briefMarkdown.length > 2500, 'Brief must exceed minimum substantive length');
    assert.ok(result.briefMarkdown.includes('(754) 334-2877'), 'Must include verified trades DID (754) 334-2877');
    assert.ok(!result.briefMarkdown.includes('(469) 916-6767'), 'Plumbing must not multiplex auto claims 469 line');
    assert.ok(!/555-|\(555\)/.test(result.briefMarkdown), 'Must contain zero 555 numbers');

    const evalResult = engine.evaluateBrief(result.briefMarkdown, result);
    console.log(`         Plumbing Brief Score: ${evalResult.totalScore}/100`);
    assert.ok(evalResult.totalScore >= 85, `Score must be >= 85 (got ${evalResult.totalScore})`);
    assert.strictEqual(evalResult.phoneAndContactIntegrity, 20, 'Phone integrity must be 20/20');
    assert.strictEqual(evalResult.passed, true, 'Evaluation must pass');

    // Save test
    const savedPath = engine.saveBrief(result);
    assert.ok(fs.existsSync(savedPath), `Saved brief must physically exist at ${savedPath}`);
    assert.ok(fs.statSync(savedPath).size > 2500, 'Saved brief must be non-empty');
  });

  // 2. Auto Claims Vertical Brief Generation & Routing
  test('Auto Claims vertical generates complete brief with claims DID and AxiRate compliance', () => {
    const goal = {
      vertical: 'claims',
      metro: 'Houston',
      focus: 'fnol_intake',
      targetAudience: 'Insurance carriers, TPAs, and fleet managers',
    };
    const result = engine.generateBrief(goal);
    assert.strictEqual(result.ok, true, 'Result ok flag must be true');
    assert.ok(result.briefMarkdown.includes('(469) 916-6767'), 'Must include verified claims DID (469) 916-6767');
    assert.ok(!result.briefMarkdown.includes('(754) 334-2877'), 'Claims must not multiplex trades 754 line');
    assert.ok(result.briefMarkdown.includes('AxiRate'), 'Must mention AxiRate compliance auditing');

    const evalResult = engine.evaluateBrief(result.briefMarkdown, result);
    console.log(`         Auto Claims Brief Score: ${evalResult.totalScore}/100`);
    assert.ok(evalResult.totalScore >= 85, `Score must be >= 85 (got ${evalResult.totalScore})`);
    assert.strictEqual(evalResult.phoneAndContactIntegrity, 20, 'Phone integrity must be 20/20');
    assert.strictEqual(evalResult.passed, true, 'Evaluation must pass');

    const savedPath = engine.saveBrief(result);
    assert.ok(fs.existsSync(savedPath), 'Saved file must exist');
  });

  // 3. HVAC Vertical Brief Generation & Arithmetic Validation
  test('HVAC vertical generates brief with verified leakmath arithmetic and zero fake stats', () => {
    const goal = {
      vertical: 'hvac',
      metro: 'Austin',
      focus: 'emergency_dispatch',
      targetAudience: 'HVAC service business owners and contractors',
    };
    const result = engine.generateBrief(goal);
    assert.strictEqual(result.ok, true, 'Result ok flag must be true');
    assert.ok(result.briefMarkdown.includes('leakmath.js'), 'Must cite leakmath.js deterministic calculations');
    assert.ok(result.leakStats.missedMo > 0, 'Must have calculated non-zero missed calls');
    assert.ok(result.briefMarkdown.includes('(754) 334-2877'), 'HVAC must route to trades DID (754) 334-2877');

    const evalResult = engine.evaluateBrief(result.briefMarkdown, result);
    console.log(`         HVAC Brief Score: ${evalResult.totalScore}/100`);
    assert.ok(evalResult.totalScore >= 85, `Score must be >= 85 (got ${evalResult.totalScore})`);
    assert.strictEqual(evalResult.passed, true, 'Evaluation must pass');
  });

  // 4. Adversarial Gate: Rejects Briefs with 555 Numbers or Dummy Filler
  test('Adversarial Gate: Rejects brief containing 555 synthetic numbers and lorem ipsum', () => {
    const dirtyBrief = `
# SEO Content Brief: Fake Answering Service
## 1. Strategic Overview & Metadata
Page Title Tag: Bad Title
Meta Description: Lorem ipsum dolor sit amet
Brand Theme: #3b82f6 #172554 #e5e7eb
Call us at (555) 000-0000.
`;
    const evalDirty = engine.evaluateBrief(dirtyBrief);
    assert.strictEqual(evalDirty.phoneAndContactIntegrity, 0, 'Must award 0 points for phone integrity on 555 numbers');
    assert.strictEqual(evalDirty.passed, false, 'Must fail overall evaluation');
    assert.ok(evalDirty.notes.some(n => n.includes('555')), 'Must flag 555 synthetic number in notes');
    assert.ok(evalDirty.notes.some(n => n.includes('Lorem ipsum')), 'Must flag lorem ipsum in notes');
  });

  // 5. Brand Law Test: Verified Colors & Disclosures
  test('Brand Law Gate: Ensures Sapphire, Navy, Platinum and AI disclosures are verified', () => {
    const goal = { vertical: 'plumbing', metro: 'Dallas' };
    const result = engine.generateBrief(goal);

    assert.ok(result.briefMarkdown.includes('#3b82f6'), 'Must contain Sapphire #3b82f6');
    assert.ok(result.briefMarkdown.includes('#172554'), 'Must contain Navy #172554');
    assert.ok(result.briefMarkdown.includes('#e5e7eb'), 'Must contain Platinum #e5e7eb');
    assert.ok(result.briefMarkdown.includes('Two-Party Consent Recording Notice'), 'Must contain two-party recording notice');
    assert.ok(result.briefMarkdown.includes('AI Disclosure Law'), 'Must contain AI disclosure requirement');
  });

  console.log('===============================================================');
  console.log(`TEST RUN COMPLETE: ${passedTests}/${totalTests} TESTS PASSED.`);
  console.log('===============================================================');

  if (passedTests !== totalTests) {
    process.exit(1);
  }
}

if (require.main === module) {
  runTests();
}

module.exports = { runTests };
