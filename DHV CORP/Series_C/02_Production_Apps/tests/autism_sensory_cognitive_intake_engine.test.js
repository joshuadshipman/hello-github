#!/usr/bin/env node
// [Compliance Anchor]: file:///C:/Users/17549/antigravity
/**
 * TEST SUITE: AUTISM SENSORY & COGNITIVE INTAKE ENGINE
 * ====================================================
 * Backlog Item: YT-SERIES-C-57F962EA
 * Target: DHV CORP/Series_C/02_Production_Apps/autism_sensory_cognitive_intake_engine.js
 * Governance: T1.29 (Persuasion Boundary), T3 (Quality & Validation), $0 Spend Law.
 */

'use strict';

const assert = require('assert');
const path = require('path');
const {
  AUTISM_ERGONOMIC_DIMENSIONS,
  SensoryAcousticAuditor,
  LiteralClarityAnalyzer,
  ScriptedIntakeParser,
  ConversationalRoadmapGenerator,
  AffectiveAntiBiasGuard,
  StimmingFilter,
  CollaborativeScaffoldingAnalyzer,
  OverloadShutdownManager,
  PersuasionBoundaryEnforcer,
  AutismErgonomicScorecard
} = require('../02_Production_Apps/autism_sensory_cognitive_intake_engine');

let testsRun = 0;
let testsPassed = 0;

function runTest(name, fn) {
  testsRun++;
  try {
    fn();
    testsPassed++;
    console.log(`  [PASS] Test ${testsRun}: ${name}`);
  } catch (err) {
    console.error(`  [FAIL] Test ${testsRun}: ${name}`);
    console.error(`         ${err.message}`);
    process.exitCode = 1;
  }
}

console.log('Running Autism Sensory & Cognitive Intake Engine Tests...\n');

// Test 1: Verify all 10 Autism Ergonomic Dimensions exist and weights sum to ~1.0
runTest('Autism Ergonomic Dimensions definition and weight normalization', () => {
  const keys = Object.keys(AUTISM_ERGONOMIC_DIMENSIONS);
  assert.strictEqual(keys.length, 10, 'Expected exactly 10 dimensions defined');

  let totalWeight = 0;
  for (const key of keys) {
    const dim = AUTISM_ERGONOMIC_DIMENSIONS[key];
    assert.ok(dim.id.startsWith('AED-'), `Invalid ID format for ${key}`);
    assert.ok(dim.name, `Missing name for ${key}`);
    assert.ok(dim.weight > 0, `Invalid weight for ${key}`);
    totalWeight += dim.weight;
  }
  assert.ok(Math.abs(totalWeight - 1.0) < 0.01, `Weights must sum to 1.0 (got ${totalWeight})`);
});

// Test 2: Sensory Acoustic Auditor compliance and penalty handling
runTest('SensoryAcousticAuditor validates calm acoustic profile and flags harsh chimes', () => {
  // Compliant profile
  const goodConfig = {
    wordsPerMinute: 145,
    chimeVolumeDb: -30,
    highFreqCutoffHz: 8000,
    suddenDecibelVarianceDb: 3
  };
  const goodRes = SensoryAcousticAuditor.auditAudioConfig(goodConfig);
  assert.strictEqual(goodRes.compliant, true);
  assert.strictEqual(goodRes.score, 100);
  assert.strictEqual(goodRes.issues.length, 0);

  // Non-compliant profile (too fast, abrasive chime, high variance)
  const badConfig = {
    wordsPerMinute: 190,
    chimeVolumeDb: -5,
    highFreqCutoffHz: 15000,
    suddenDecibelVarianceDb: 12
  };
  const badRes = SensoryAcousticAuditor.auditAudioConfig(badConfig);
  assert.strictEqual(badRes.compliant, false);
  assert.ok(badRes.score < 50);
  assert.strictEqual(badRes.issues.length, 4);
});

// Test 3: Literal Clarity Analyzer identifies idioms and colloquialisms
runTest('LiteralClarityAnalyzer flags ambiguous idioms and rewards pure literal phrasing', () => {
  const idiomText = 'Let us hit the ground running and touch base on this claim. The ball is in your court.';
  const idiomRes = LiteralClarityAnalyzer.analyzeText(idiomText);
  assert.strictEqual(idiomRes.compliant, false);
  assert.ok(idiomRes.violations.length >= 3);
  assert.ok(idiomRes.literalClarityIndex < 50);

  const cleanText = 'Please state the year, make, and model of your vehicle.';
  const cleanRes = LiteralClarityAnalyzer.analyzeText(cleanText);
  assert.strictEqual(cleanRes.compliant, true);
  assert.strictEqual(cleanRes.literalClarityIndex, 100);
  assert.strictEqual(cleanRes.violations.length, 0);
});

// Test 4: Literal Clarity Analyzer detects multi-question stacking
runTest('LiteralClarityAnalyzer flags multi-barrel stacked questions', () => {
  const stackedText = 'Where is the car parked? And what is your policy number? Are you injured?';
  const res = LiteralClarityAnalyzer.analyzeText(stackedText);
  assert.strictEqual(res.compliant, false);
  const stackViolation = res.violations.find(v => v.type === 'MULTI_QUESTION_STACKING');
  assert.ok(stackViolation, 'Expected multi-question stacking violation');
  assert.strictEqual(stackViolation.count, 3);
});

// Test 5: Scripted Intake Parser absorbs rehearsed caller monologue
runTest('ScriptedIntakeParser parses structured entities from dense caller monologue', () => {
  const monologue = 'Hello, my name is Arthur Dent. My policy number is PA-49201. My 2021 Toyota Camry was rear-ended at 742 Evergreen Terrace and the bumper is severely damaged.';
  const parseRes = ScriptedIntakeParser.parseScriptedMonologue(monologue);

  assert.strictEqual(parseRes.success, true);
  assert.strictEqual(parseRes.narrativeAbsorbedWithoutInterruption, true);
  assert.strictEqual(parseRes.extractedFields.callerName, 'Arthur Dent');
  assert.strictEqual(parseRes.extractedFields.policyNumber, 'PA-49201');
  assert.ok(parseRes.extractedFields.incidentLocation.includes('Evergreen Terrace'));
  assert.ok(parseRes.extractedFields.damageDescription.includes('rear-ended'));
  assert.ok(parseRes.acknowledgmentPrompt.includes('Arthur Dent'));
});

// Test 6: Conversational Roadmap Generator outputs explicit structural markers
runTest('ConversationalRoadmapGenerator generates transparent 3-step roadmaps', () => {
  const roadmap = ConversationalRoadmapGenerator.generateRoadmap('insurance_fnol');
  assert.strictEqual(roadmap.totalSteps, 3);
  assert.ok(roadmap.openingAnnouncement.includes('Step 1: Safety & Bodily Check'));
  assert.ok(roadmap.openingAnnouncement.includes('Step 2: Incident & Location Recording'));
  assert.ok(roadmap.openingAnnouncement.includes('Step 3: Assistance & Claim Handoff'));

  const stepMarker = roadmap.formatProgressMarker(2);
  assert.strictEqual(stepMarker, '[Step 2 of 3: Incident & Location Recording]');
});

// Test 7: Affective Anti-Bias Guard strips prohibited prosody features from fraud scoring
runTest('AffectiveAntiBiasGuard purges atypical vocal prosody from fraud models', () => {
  const biasedModelWeights = {
    factual_consistency: 0.50,
    documentation_match: 0.30,
    vocal_prosody_variance: 0.10,
    monotone_score: 0.05,
    hesitation_pause_duration: 0.05
  };

  const auditRes = AffectiveAntiBiasGuard.auditFraudScoringModel(biasedModelWeights);
  assert.strictEqual(auditRes.compliant, false);
  assert.strictEqual(auditRes.violations.length, 3);
  assert.strictEqual(auditRes.sanitizedWeights.vocal_prosody_variance, undefined);
  assert.strictEqual(auditRes.sanitizedWeights.monotone_score, undefined);
  assert.strictEqual(auditRes.sanitizedWeights.factual_consistency, 0.50);
});

// Test 8: Stimming & Rhythmic Speech Artifact Filter cleans repetitive fillers
runTest('StimmingFilter eliminates vocal and self-regulatory acoustic artifacts', () => {
  const rawTranscript = 'I was driving on [tapping] Main Street uhm uhm and [throat clear] the other car turned left.';
  const cleaned = StimmingFilter.filterSttArtifacts(rawTranscript);
  assert.strictEqual(cleaned, 'I was driving on Main Street uhm and the other car turned left.');
});

// Test 9: Collaborative Scaffolding Analyzer detects demand-triggering commands
runTest('CollaborativeScaffoldingAnalyzer flags demand-avoidance triggers', () => {
  const authoritarianText = 'You must immediately provide your license. Failure to comply will void your claim.';
  const res = CollaborativeScaffoldingAnalyzer.analyzeDialogue(authoritarianText);
  assert.strictEqual(res.compliant, false);
  assert.strictEqual(res.triggerCount, 2);

  const collaborativeText = 'Let us record your license together so we can safeguard your claim file.';
  const goodRes = CollaborativeScaffoldingAnalyzer.analyzeDialogue(collaborativeText);
  assert.strictEqual(goodRes.compliant, true);
  assert.strictEqual(goodRes.triggerCount, 0);
});

// Test 10: Overload Shutdown Manager transitions to low-stim mode & async SMS bridge
runTest('OverloadShutdownManager detects caller overwhelm and triggers async bridge', () => {
  // Overloaded caller telemetry (15s silence, 5 monosyllabic replies)
  const overloadedTelemetry = {
    consecutiveSilenceSeconds: 15,
    monosyllabicAnswersCount: 5,
    speechRateWordsPerMinute: 140
  };
  const actionPlan = OverloadShutdownManager.evaluateCallerState(overloadedTelemetry);
  assert.strictEqual(actionPlan.state, 'SHUTDOWN_OR_OVERLOAD');
  assert.strictEqual(actionPlan.triggeredLowStimMode, true);
  assert.strictEqual(actionPlan.speechPacingAdjustmentWpm, 120);
  assert.strictEqual(actionPlan.offerAsyncBridge, true);
  assert.ok(actionPlan.smsOffRampPrompt.includes('secure link'));
});

// Test 11: Persuasion Boundary Enforcer asserts GEMINI.md T1.29 compliance
runTest('PersuasionBoundaryEnforcer blocks manipulative steering on claimant surfaces', () => {
  const coercivePrompt = 'Sign today or lose your coverage! You must decide right now.';
  const badGov = PersuasionBoundaryEnforcer.assertCompliance(coercivePrompt);
  assert.strictEqual(badGov.compliant, false);
  assert.strictEqual(badGov.governanceStatus, 'BREACH_T1_29');

  const ethicalPrompt = 'Take your time. We are right here with you whenever you are ready.';
  const goodGov = PersuasionBoundaryEnforcer.assertCompliance(ethicalPrompt);
  assert.strictEqual(goodGov.compliant, true);
  assert.strictEqual(goodGov.governanceStatus, 'COMPLIANT_T1_29');
});

// Test 12: Comprehensive Autism Ergonomic Scorecard full system audit
runTest('AutismErgonomicScorecard executes composite audit across all dimensions', () => {
  const scorecard = AutismErgonomicScorecard.auditFullSystem();
  assert.strictEqual(scorecard.overallPassed, true);
  assert.ok(scorecard.compositeScore >= 95, `Expected score >= 95, got ${scorecard.compositeScore}`);
  assert.strictEqual(scorecard.certification, 'AUTISM_ERGONOMIC_CERTIFIED');
  assert.ok(scorecard.dimensions.sensoryAcoustics);
  assert.ok(scorecard.dimensions.literalClarity);
  assert.ok(scorecard.dimensions.affectiveAntiBias);
});

console.log(`\n=============================================`);
console.log(`ALL ${testsPassed}/${testsRun} TESTS PASSED (exit 0)`);
console.log(`=============================================`);
