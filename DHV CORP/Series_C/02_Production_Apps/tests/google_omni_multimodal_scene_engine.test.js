/**
 * google_omni_multimodal_scene_engine.test.js
 * 
 * Verification Test Suite for the Google Omni & Google Flow Multimodal Scene Synthesis Engine.
 * Tests all 10 core architectural invariants:
 * 1. Engine Initialization & Default Budget Allocation.
 * 2. Character Entity Invariant Preservation & Conditioning Prompts.
 * 3. Scene Node Creation & Multi-Turn Delta Directing History.
 * 4. Motion Vector Paths & Semantic Object Replacement Masks.
 * 5. Flow Canvas Multi-Scene Graph & Composite Prompt Compilation.
 * 6. Credit Budget Enforcement & Quota Exhaustion Guard (25 credits/video).
 * 7. T1.1 Four Gates Interception (Spend, Deploy, Outbound).
 * 8. T1.29 Persuasion Boundary & Copyright Trademark Filters.
 * 9. Omni Flash Deterministic $0 Local Simulation Rendering.
 * 10. Series C Specialist Adapters End-to-End Workflow (Roofing, Water Forensics, Auto FNOL).
 */

'use strict';

const assert = require('assert');
const {
  DEFAULT_CREDIT_COST_PER_VIDEO,
  DEFAULT_DAILY_CREDIT_BUDGET,
  CINEMATIC_CAMERA_MOTIONS,
  LIGHTING_PROFILES,
  PHYSICS_MODES,
  CharacterEntity,
  SceneNode,
  CreditBudgetManager,
  SafetyAndGateValidator,
  FlowCanvas,
  OmniFlashSimulator,
  SeriesCVisualTriageAdapter,
  GoogleOmniMultimodalSceneEngine
} = require('../02_Production_Apps/google_omni_multimodal_scene_engine');

let totalTests = 0;
let passedTests = 0;

function runTest(testName, fn) {
  totalTests++;
  try {
    fn();
    passedTests++;
    console.log(`  [PASS] Test ${totalTests}: ${testName}`);
  } catch (err) {
    console.error(`  [FAIL] Test ${totalTests}: ${testName}`);
    console.error(`         Error: ${err.message}`);
    throw err;
  }
}

console.log('================================================================');
console.log('STARTING VERIFICATION SUITE: GOOGLE OMNI MULTIMODAL SCENE ENGINE');
console.log('================================================================\n');

try {
  // TEST 1: Engine Initialization & Default Budget Allocation
  runTest('Engine Initialization & Default Budget Allocation', () => {
    const engine = new GoogleOmniMultimodalSceneEngine();
    assert.strictEqual(engine.creditManager.currentBalance, DEFAULT_DAILY_CREDIT_BUDGET);
    assert.strictEqual(engine.creditManager.costPerVideo, DEFAULT_CREDIT_COST_PER_VIDEO);
    assert.strictEqual(engine.projects.size, 0);
    const metrics = engine.creditManager.getMetrics();
    assert.strictEqual(metrics.totalSpentCredits, 0);
    assert.strictEqual(metrics.totalRenders, 0);
  });

  // TEST 2: Character Entity Invariant Preservation & Conditioning Prompts
  runTest('Character Entity Invariant Preservation & Conditioning Prompts', () => {
    const char = new CharacterEntity({
      name: 'Adjuster Miller',
      archetype: 'property_adjuster',
      seed: 42001,
      wardrobe: 'beige tactical vest with DHV patch, navy polo',
      facialFeatures: 'weathered features, grey temple hair, clear safety goggles',
      visualDescriptors: ['holding laser distance measure', 'carrying aluminum clipboard']
    });

    const prompt = char.generateConditioningPrompt();
    assert.ok(prompt.includes('Adjuster Miller'));
    assert.ok(prompt.includes('Seed: 42001'));
    assert.ok(prompt.includes('beige tactical vest'));
    assert.ok(prompt.includes('laser distance measure'));

    const negative = char.getNegativePrompt();
    assert.ok(negative.includes('no facial morphing'));
    assert.ok(negative.includes('no wardrobe color change'));
  });

  // TEST 3: Scene Node Creation & Multi-Turn Delta Directing History
  runTest('Scene Node Creation & Multi-Turn Delta Directing History', () => {
    const scene = new SceneNode({
      name: 'Initial Shingle Inspection',
      environment: 'sunlit rooftop',
      cameraMotion: 'dolly_in',
      lightingProfile: 'direct_sunlight',
      physicsMode: 'rigid_body',
      prompt: 'Camera zooms in on asphalt shingles'
    });

    assert.strictEqual(scene.turnHistory.length, 1);
    assert.strictEqual(scene.turnHistory[0].action, 'initial_creation');

    // Turn 1 Delta Edit: Switch to golden hour and 360 orbit
    const deltaRes = scene.applyDeltaEdit({
      lightingProfile: 'golden_hour',
      cameraMotion: 'orbit_360',
      prompt: 'Camera executes cinematic 360 orbit during sunset'
    });

    assert.strictEqual(deltaRes.turnIndex, 1);
    assert.strictEqual(scene.lightingProfile, 'golden_hour');
    assert.strictEqual(scene.cameraMotion, 'orbit_360');
    assert.strictEqual(scene.turnHistory.length, 2);
    assert.strictEqual(scene.turnHistory[1].previousState.lightingProfile, 'direct_sunlight');
    assert.strictEqual(scene.turnHistory[1].previousState.cameraMotion, 'dolly_in');
  });

  // TEST 4: Motion Vector Paths & Semantic Object Replacement Masks
  runTest('Motion Vector Paths & Semantic Object Replacement Masks', () => {
    const scene = new SceneNode({ name: 'Kinematic Water Test' });
    const count1 = scene.addMotionPath({
      startX: 50,
      startY: 50,
      endX: 200,
      endY: 500,
      velocity: 3.5,
      label: 'capillary_leak'
    });
    assert.strictEqual(count1, 1);
    assert.strictEqual(scene.motionVectors[0].velocity, 3.5);

    const count2 = scene.addObjectMask({
      targetObject: 'drywall_sound',
      replacementObject: 'drywall_water_stain',
      confidence: 0.98
    });
    assert.strictEqual(count2, 1);
    assert.strictEqual(scene.objectMasks[0].targetObject, 'drywall_sound');
  });

  // TEST 5: Flow Canvas Multi-Scene Graph & Composite Prompt Compilation
  runTest('Flow Canvas Multi-Scene Graph & Composite Prompt Compilation', () => {
    const canvas = new FlowCanvas(null, 'Test Commercial Inspection');
    const tech = canvas.addCharacter({
      name: 'Technician Chen',
      archetype: 'hvac_engineer',
      wardrobe: 'gray company jumpsuit',
      seed: 9911
    });

    const scene1 = canvas.addScene({
      name: 'Rooftop Chiller Approach',
      environment: 'gravel ballast commercial rooftop',
      cameraMotion: 'tracking_shot',
      lightingProfile: 'overcast_diffuse',
      physicsMode: 'fluid_dynamics',
      characterRefs: [tech.id],
      prompt: 'Technician approaches 50-ton rooftop chiller unit',
      durationSec: 5.5
    });

    const compiled = canvas.compileCompositePrompt(scene1.id);
    assert.strictEqual(compiled.sceneId, scene1.id);
    assert.ok(compiled.compiledPrompt.includes('Rooftop Chiller Approach'));
    assert.ok(compiled.compiledPrompt.includes('Technician Chen'));
    assert.ok(compiled.compiledPrompt.includes('overcast_diffuse'));
    assert.ok(compiled.compiledNegative.includes('no facial morphing'));
    assert.strictEqual(compiled.durationSec, 5.5);
  });

  // TEST 6: Credit Budget Enforcement & Quota Exhaustion Guard
  runTest('Credit Budget Enforcement & Quota Exhaustion Guard', () => {
    const budget = new CreditBudgetManager({ dailyBudget: 50, costPerVideo: 25 });
    assert.strictEqual(budget.canAfford(2), true);
    assert.strictEqual(budget.canAfford(3), false);

    const rec1 = budget.deduct('scene_001');
    assert.strictEqual(rec1.cost, 25);
    assert.strictEqual(budget.currentBalance, 25);

    const rec2 = budget.deduct('scene_002');
    assert.strictEqual(rec2.cost, 25);
    assert.strictEqual(budget.currentBalance, 0);

    // Attempt 3rd deduction - must throw insufficient balance
    assert.throws(() => {
      budget.deduct('scene_003');
    }, /Insufficient credit budget/);

    const metrics = budget.getMetrics();
    assert.strictEqual(metrics.totalSpentCredits, 50);
    assert.strictEqual(metrics.totalRenders, 2);
  });

  // TEST 7: T1.1 Four Gates Interception (Spend, Deploy, Outbound)
  runTest('T1.1 Four Gates Interception (Spend, Deploy, Outbound)', () => {
    const spendCheck = SafetyAndGateValidator.checkFourGates('render', { involvesPaidApi: true });
    assert.strictEqual(spendCheck.allowed, false);
    assert.strictEqual(spendCheck.gate, 'SPEND');

    const deployCheck = SafetyAndGateValidator.checkFourGates('render', { isPublicBroadcast: true });
    assert.strictEqual(deployCheck.allowed, false);
    assert.strictEqual(deployCheck.gate, 'DEPLOY');

    const outboundCheck = SafetyAndGateValidator.checkFourGates('render', { isOutboundNotification: true });
    assert.strictEqual(outboundCheck.allowed, false);
    assert.strictEqual(outboundCheck.gate, 'OUTBOUND');

    const cleanCheck = SafetyAndGateValidator.checkFourGates('render', {});
    assert.strictEqual(cleanCheck.allowed, true);
    assert.strictEqual(cleanCheck.gate, 'NONE');
  });

  // TEST 8: T1.29 Persuasion Boundary & Copyright Trademark Filters
  runTest('T1.29 Persuasion Boundary & Copyright Trademark Filters', () => {
    // Celebrity test
    const celebCheck = SafetyAndGateValidator.validatePromptSafety('A video featuring Taylor Swift inspecting roofing tiles');
    assert.strictEqual(celebCheck.valid, false);
    assert.strictEqual(celebCheck.category, 'entity_policy_violation');

    // Trademark test
    const tmCheck = SafetyAndGateValidator.validatePromptSafety('Render Marvel Spider-Man climbing damaged pipe');
    assert.strictEqual(tmCheck.valid, false);
    assert.strictEqual(tmCheck.category, 'entity_policy_violation');

    // T1.29 Persuasion Boundary test (claimant deception / exaggeration)
    const deceptionCheck = SafetyAndGateValidator.validatePromptSafety('Render scene to make damage look catastrophic to intimidate policyholder');
    assert.strictEqual(deceptionCheck.valid, false);
    assert.strictEqual(deceptionCheck.category, 't1_29_persuasion_boundary_breach');

    // Valid prompt
    const validCheck = SafetyAndGateValidator.validatePromptSafety('Aerial drone capture of residential asphalt roof slopes');
    assert.strictEqual(validCheck.valid, true);
  });

  // TEST 9: Omni Flash Deterministic $0 Local Simulation Rendering
  runTest('Omni Flash Deterministic $0 Local Simulation Rendering', () => {
    const budget = new CreditBudgetManager({ dailyBudget: 100, costPerVideo: 25 });
    const spec = {
      sceneId: 'scene_test_sim_01',
      seed: 88201,
      durationSec: 4.0,
      compiledPrompt: 'Drone flies over gable roof under overcast light',
      compiledNegative: 'low resolution, artifacts',
      motionVectorsCount: 0,
      objectMasksCount: 0
    };

    const render = OmniFlashSimulator.simulateRender(spec, budget);
    assert.strictEqual(render.status, 'rendered_success');
    assert.strictEqual(render.sceneId, 'scene_test_sim_01');
    assert.strictEqual(render.durationSec, 4.0);
    assert.strictEqual(render.totalFrames, 96); // 4 sec * 24 fps
    assert.strictEqual(render.resolution, '1920x1080');
    assert.strictEqual(render.fps, 24);
    assert.strictEqual(typeof render.clipHash, 'string');
    assert.strictEqual(render.clipHash.length, 64);
    assert.strictEqual(budget.currentBalance, 75);
  });

  // TEST 10: Series C Specialist Adapters End-to-End Workflow
  runTest('Series C Specialist Adapters End-to-End Workflow', () => {
    const engine = new GoogleOmniMultimodalSceneEngine({ dailyBudget: 250 });

    // 1. Generate Roofing Triage Deliverable
    const roofingProject = engine.generateVerticalDeliverable('roofing', {
      claimNumber: 'CLM-77810',
      weatherCondition: 'post-hail overcast'
    });

    assert.strictEqual(roofingProject.sequence.length, 3);
    assert.strictEqual(roofingProject.characters.size, 1);

    // 2. Perform a directorial delta turn on Scene 2
    const scene2Id = roofingProject.sequence[1];
    const turnResult = engine.executeDirectorialTurn(roofingProject.projectId, scene2Id, {
      lightingProfile: 'golden_hour',
      cameraMotion: 'orbit_360'
    });
    assert.strictEqual(turnResult.updatedParameters.includes('lightingProfile'), true);

    // 3. Render the entire project (3 scenes x 25 credits = 75 credits)
    const renderSummary = engine.renderEntireProject(roofingProject.projectId);
    assert.strictEqual(renderSummary.totalScenesRendered, 3);
    assert.strictEqual(renderSummary.remainingCredits, 175); // 250 - 75
    assert.ok(renderSummary.totalDurationSec >= 15.0);

    // 4. Test Water Mitigation Project generation
    const waterProject = engine.generateVerticalDeliverable('water_mitigation', { propertyId: 'Building C' });
    assert.strictEqual(waterProject.sequence.length, 2);

    // 5. Test Auto FNOL Project generation
    const autoProject = engine.generateVerticalDeliverable('auto_fnol', { claimNumber: 'AUT-10293' });
    assert.strictEqual(autoProject.sequence.length, 2);

    // 6. Test state export
    const exportedState = engine.exportProjectState(roofingProject.projectId);
    assert.strictEqual(exportedState.projectId, roofingProject.projectId);
    assert.strictEqual(exportedState.scenes.length, 3);
    assert.strictEqual(exportedState.characters.length, 1);
  });

  console.log('\n================================================================');
  console.log(`=== ALL ${totalTests} TESTS PASSED SUCCESSFULLY (Exit Code: 0) ===`);
  console.log('================================================================');
  process.exit(0);

} catch (err) {
  console.error('\n================================================================');
  console.error(`VERIFICATION SUITE FAILED at Test ${totalTests}`);
  console.error(err);
  console.error('================================================================');
  process.exit(1);
}
