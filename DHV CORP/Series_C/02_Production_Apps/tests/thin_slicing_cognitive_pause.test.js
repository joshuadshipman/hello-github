/**
 * TEST SUITE: Thin Slicing & Cognitive Pause Engine
 * ==================================================
 * Validates the operational implementation of Dr. Tracey Marks'
 * neuroscience insights for Series C voice and telephony intake.
 */

'use strict';

const assert = require('assert');
const path = require('path');
const {
  COGNITIVE_PAUSE_CONFIG,
  analyzeThinSlice,
  computeCognitivePause,
  evaluateMisfireRisk,
  enforcePersuasionBoundary,
  generatePacedResponse
} = require('../02_Production_Apps/thin_slicing_cognitive_pause.js');

function runAllTests() {
  let passed = 0;
  let total = 0;

  function test(name, fn) {
    total++;
    try {
      fn();
      passed++;
      console.log(`  [PASS] ${name}`);
    } catch (err) {
      console.error(`  [FAIL] ${name}: ${err.message}`);
      throw err;
    }
  }

  console.log('\n=== RUNNING THIN SLICING & COGNITIVE PAUSE TEST SUITE ===\n');

  // Test 1: Config and bounds sanity
  test('Config constants strictly define physiological pause bounds', () => {
    assert(COGNITIVE_PAUSE_CONFIG.MIN_PAUSE_MS >= 300, 'Min pause should be >= 300ms');
    assert(COGNITIVE_PAUSE_CONFIG.MAX_PAUSE_MS <= 1000, 'Max pause should be <= 1000ms');
    assert(COGNITIVE_PAUSE_CONFIG.DEFAULT_PAUSE_MS >= COGNITIVE_PAUSE_CONFIG.MIN_PAUSE_MS);
    assert(COGNITIVE_PAUSE_CONFIG.DEFAULT_PAUSE_MS <= COGNITIVE_PAUSE_CONFIG.MAX_PAUSE_MS);
  });

  // Test 2: Composed baseline caller
  test('analyzeThinSlice classifies standard conversational input as composed', () => {
    const input = {
      text: 'Yes, my name is John Doe and my policy number is PA-88201.',
      responseLatencyMs: 420,
      wordsPerMinute: 135,
      interruptionCount: 0
    };
    const profile = analyzeThinSlice(input);
    assert.strictEqual(profile.caller_state, 'composed');
    assert.strictEqual(profile.urgency_tier, 'standard');
    assert.strictEqual(profile.flags.is_rapid, false);
    assert.strictEqual(profile.flags.is_interruption, false);
  });

  // Test 3: Urgent and agitated caller detection
  test('analyzeThinSlice detects acute agitation and high priority urgency', () => {
    const input = {
      text: 'There is smoke and water pouring from the ceiling, hurry immediately, danger!',
      responseLatencyMs: 200,
      wordsPerMinute: 195,
      interruptionCount: 1
    };
    const profile = analyzeThinSlice(input);
    assert.strictEqual(profile.caller_state, 'agitated_urgent');
    assert.strictEqual(profile.urgency_tier, 'high_priority');
    assert.strictEqual(profile.flags.is_rapid, true);
    assert(profile.confidence >= 0.85);
  });

  // Test 4: Hesitant reflective caller detection
  test('analyzeThinSlice identifies cognitive hesitation and recall delays', () => {
    const input = {
      text: 'Um, let me think... uh, I think it was maybe Tuesday, hard to say...',
      responseLatencyMs: 1450,
      wordsPerMinute: 85,
      interruptionCount: 0
    };
    const profile = analyzeThinSlice(input);
    assert.strictEqual(profile.caller_state, 'hesitant_reflective');
    assert.strictEqual(profile.flags.is_delayed, true);
    assert.strictEqual(profile.flags.is_slow, true);
  });

  // Test 5: Defensive / guarded caller detection
  test('analyzeThinSlice detects defensive posturing and adversarial cues', () => {
    const input = {
      text: 'Are you recording me? Is this a scam or some trick to sue me in court?',
      responseLatencyMs: 80,
      wordsPerMinute: 160,
      interruptionCount: 1
    };
    const profile = analyzeThinSlice(input);
    assert.strictEqual(profile.caller_state, 'defensive_guarded');
    assert.strictEqual(profile.urgency_tier, 'elevated_care');
    assert.strictEqual(profile.flags.is_interruption, true);
  });

  // Test 6: Empty/edge case input handling
  test('analyzeThinSlice safely handles empty, null, or missing parameters', () => {
    const emptyProfile = analyzeThinSlice();
    assert.strictEqual(emptyProfile.caller_state, 'composed');
    assert.strictEqual(emptyProfile.word_count, 0);

    const nullProfile = analyzeThinSlice({ text: null });
    assert.strictEqual(nullProfile.caller_state, 'composed');
  });

  // Test 7: Cognitive pause duration calculation across states
  test('computeCognitivePause returns calibrated pauses respecting boundary caps', () => {
    const urgentProfile = { caller_state: 'agitated_urgent', flags: {} };
    const urgentPause = computeCognitivePause(urgentProfile);
    assert.strictEqual(urgentPause.pause_ms, 400);
    assert.strictEqual(urgentPause.ssml_break_tag, '<break time="400ms"/>');

    const hesitantProfile = { caller_state: 'hesitant_reflective', flags: {} };
    const hesitantPause = computeCognitivePause(hesitantProfile);
    assert.strictEqual(hesitantPause.pause_ms, 700);

    const defensiveProfile = { caller_state: 'defensive_guarded', flags: { is_interruption: true } };
    const defensivePause = computeCognitivePause(defensiveProfile);
    assert(defensivePause.pause_ms >= 650);
    assert(defensivePause.pause_ms <= COGNITIVE_PAUSE_CONFIG.MAX_PAUSE_MS);
  });

  // Test 8: Heuristic misfire prevention (System 1 vs System 2 decoupling)
  test('evaluateMisfireRisk detects misfire when caller is hesitant but factual', () => {
    const thinSlice = { caller_state: 'hesitant_reflective', confidence: 0.75 };
    const facts = {
      policy_id: 'POL-99214',
      incident_date: '2026-09-15',
      vehicle_make: 'Toyota Camry'
    };
    const evaluation = evaluateMisfireRisk(thinSlice, facts);
    assert.strictEqual(evaluation.is_misfire_detected, true);
    assert.strictEqual(evaluation.safe_disposition, 'proceed_with_verification');
    assert(evaluation.recommendations.length > 0);
  });

  // Test 9: Heuristic misfire prevention for defensive caller
  test('evaluateMisfireRisk protects defensive caller who shares substantive claim info', () => {
    const thinSlice = { caller_state: 'defensive_guarded', confidence: 0.80 };
    const facts = { location: 'Main & 4th Street, Dallas TX' };
    const evaluation = evaluateMisfireRisk(thinSlice, facts);
    assert.strictEqual(evaluation.is_misfire_detected, true);
    assert(evaluation.misfire_reason.includes('uncooperative'));
  });

  // Test 10: Composed caller with facts passes without misfire
  test('evaluateMisfireRisk approves composed caller without unnecessary flags', () => {
    const thinSlice = { caller_state: 'composed', confidence: 0.70 };
    const facts = { policy_id: 'POL-1001' };
    const evaluation = evaluateMisfireRisk(thinSlice, facts);
    assert.strictEqual(evaluation.is_misfire_detected, false);
    assert.strictEqual(evaluation.safe_disposition, 'standard_progression');
  });

  // Test 11: T1.29 Persuasion Boundary compliance check
  test('enforcePersuasionBoundary blocks coercive, manipulative, and scarcity phrases', () => {
    const violationUtterance = 'You must settle right now or you will regret it, it is now or never!';
    const audit = enforcePersuasionBoundary(violationUtterance);
    assert.strictEqual(audit.compliant, false);
    assert(audit.violation_count >= 2);
    assert(audit.sanitized_text.includes('[rephrased for neutral delivery]'));

    const cleanUtterance = 'Thank you for providing that detail. Could you please confirm the nearest cross street?';
    const cleanAudit = enforcePersuasionBoundary(cleanUtterance);
    assert.strictEqual(cleanAudit.compliant, true);
    assert.strictEqual(cleanAudit.violation_count, 0);
  });

  // Test 12: generatePacedResponse builds valid Twilio SSML with cognitive breaks
  test('generatePacedResponse produces valid SSML with initial pause and clause timing', () => {
    const text = 'I understand how stressful that can be. Let me pull up your policy details right away.';
    const result = generatePacedResponse(text, 550);
    assert.strictEqual(result.initial_pause_ms, 550);
    assert.strictEqual(result.sentence_count, 2);
    assert(result.ssml.startsWith('<speak><break time="550ms"/>'));
    assert(result.ssml.includes('<break time="180ms"/>'));
    assert(result.ssml.endsWith('</speak>'));
    assert.strictEqual(result.t1_29_compliant, true);
  });

  console.log(`\nAll ${total} tests passed successfully (${passed}/${total})!\n`);
}

if (require.main === module) {
  runAllTests();
}

module.exports = { runAllTests };
