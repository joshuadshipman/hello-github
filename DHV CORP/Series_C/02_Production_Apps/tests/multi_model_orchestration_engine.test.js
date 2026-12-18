/**
 * multi_model_orchestration_engine.test.js
 * Unit and integration tests for AgentAngel.io Multi-Model Orchestration Engine (Series C)
 *
 * Traceability:
 *   - Backlog ID: YTAPP-260902-49
 *   - Reference: Jack Roberts "Claude Design OS Changes Everything (Insane)"
 *   - Scope: Series C Multi-Model Orchestration Layer & Design System Sovereignty
 */

'use strict';

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const {
  BRAND_LAW,
  MODEL_REGISTRY,
  WORK_CLASSES,
  DesignSystemIngestor,
  MultiModelOrchestrator,
  WorkflowEngine,
  ReflectiveMemoryEngine
} = require('../02_Production_Apps/multi_model_orchestration_engine');

console.log('=== Running multi_model_orchestration_engine test suite ===');

// -----------------------------------------------------------------------------
// Test 1: Registry Integrity & Model Family Metadata
// -----------------------------------------------------------------------------
assert(typeof MODEL_REGISTRY === 'object' && Object.keys(MODEL_REGISTRY).length >= 8, 'Registry must contain at least 8 models');
for (const [modelId, meta] of Object.entries(MODEL_REGISTRY)) {
  assert(meta.id === modelId, `Model ${modelId} id must match key`);
  assert(typeof meta.provider === 'string' && meta.provider.length > 0, `Model ${modelId} must have a valid provider`);
  assert(typeof meta.family === 'string' && meta.family.length > 0, `Model ${modelId} must declare its weights family (anti-monoculture)`);
  assert(Array.isArray(meta.capabilities) && meta.capabilities.length > 0, `Model ${modelId} must declare capabilities`);
  assert(typeof meta.latencyProfileMs === 'number' && meta.latencyProfileMs > 0, `Model ${modelId} must have latency profile`);
}
console.log('  [PASS] Test 1: Model registry structure, providers, and weight families validated');

// -----------------------------------------------------------------------------
// Test 2: Work Classes Definition & Routing Rules
// -----------------------------------------------------------------------------
const requiredClasses = [
  'design_system_synthesis',
  'claims_intake_reasoning',
  'specialist_copy',
  'code_and_integration',
  'fast_fanout',
  'second_opinion_audit'
];
for (const cls of requiredClasses) {
  assert(WORK_CLASSES[cls], `Work class ${cls} must be defined`);
  assert(Array.isArray(WORK_CLASSES[cls].primary) && WORK_CLASSES[cls].primary.length > 0, `${cls} primary array must be non-empty`);
  assert(Array.isArray(WORK_CLASSES[cls].fallback) && WORK_CLASSES[cls].fallback.length > 0, `${cls} fallback array must be non-empty`);
  assert(Array.isArray(WORK_CLASSES[cls].validator) && WORK_CLASSES[cls].validator.length > 0, `${cls} validator array must be non-empty`);
}
console.log('  [PASS] Test 2: All required work classes and routing hierarchies verified');

// -----------------------------------------------------------------------------
// Test 3: Design System Sovereignty Ingestion & Brand Law Enforcement
// -----------------------------------------------------------------------------
const ingestor = new DesignSystemIngestor();
const validPayload = {
  brandName: 'Titan Roofing & Exterior Intake',
  vertical: 'Roofing Specialist',
  colors: {
    primary: '#172554',
    accent: '#3B82F6',
    base: '#EEF0F4'
  },
  typography: {
    headingFont: 'Inter, sans-serif',
    bodyFont: 'Roboto, sans-serif'
  },
  voiceTone: 'Urgent, professional, storm-response ready'
};

const ingested = ingestor.ingest(validPayload);
assert.strictEqual(ingested.brandName, 'Titan Roofing & Exterior Intake');
assert.strictEqual(ingested.colors.primary, '#172554');
assert.strictEqual(ingested.colors.accent, '#3B82F6');
assert.strictEqual(ingested.colors.base, '#EEF0F4');
assert(ingested.tokensSha256 && ingested.tokensSha256.length === 64, 'Token sha256 must be generated');
assert(ingested.legalNotice.includes('Texas Insurance Code §4101'), 'Legal notice must include preliminary non-adjudication disclaimer');
console.log('  [PASS] Test 3: Design system ingestion binds valid DHV brand law tokens');

// -----------------------------------------------------------------------------
// Test 4: Brand Law Defenses (Vector 3: Banned Colors Detection)
// -----------------------------------------------------------------------------
const bannedColors = ['teal', 'gold', 'orange', '#008080', '#FFD700', '#FFA500'];
for (const banned of bannedColors) {
  assert.throws(() => {
    ingestor.ingest({
      brandName: 'Unauthorized Brand',
      colors: { primary: banned, accent: '#3b82f6', base: '#fff' }
    });
  }, /Brand Law violation/, `Must throw Brand Law violation on banned color ${banned}`);
}
console.log('  [PASS] Test 4: Mechanical rejection of banned colors (teal/gold/orange) verified');

// -----------------------------------------------------------------------------
// Test 5: Anti-Monoculture Verification Gate (Vector 1: RUNG-MONOCULTURE-01)
// -----------------------------------------------------------------------------
const orchestrator = new MultiModelOrchestrator();

// Cerebras GPT-OSS-120B and Groq GPT-OSS-120B share family 'openai-gpt-oss'
const cerebrasModel = 'cerebras-gpt-oss-120b';
const candidateValidators = ['groq-gpt-oss-120b', 'cerebras-gemma-4-31b', 'qwen2.5-coder-7b-local'];

const chosen = orchestrator.selectValidatorModel(cerebrasModel, candidateValidators);
assert.strictEqual(chosen, 'cerebras-gemma-4-31b', 'Must skip groq (same weight family) and pick cerebras-gemma-4-31b');

assert.throws(() => {
  orchestrator.selectValidatorModel(cerebrasModel, ['groq-gpt-oss-120b']);
}, /Monoculture violation/, 'Must throw if only candidate shares weight family with primary');
console.log('  [PASS] Test 5: Anti-monoculture family diversity strictly enforced');

// -----------------------------------------------------------------------------
// Test 6: Spend Sentinel & Status Classifier (Vector 2: $0 Law)
// -----------------------------------------------------------------------------
assert.strictEqual(orchestrator.classifyStatus(200), 'ok');
assert.strictEqual(orchestrator.classifyStatus(402), 'billing_dead');
assert.strictEqual(orchestrator.classifyStatus(403, 'tier_not_allowed'), 'tier_dead');
assert.strictEqual(orchestrator.classifyStatus(401), 'auth_dead');
assert.strictEqual(orchestrator.classifyStatus(404), 'model_retired');
assert.strictEqual(orchestrator.classifyStatus(429), 'throttled');
console.log('  [PASS] Test 6: HTTP status classifications protect $0 spend and fail closed');

// -----------------------------------------------------------------------------
// Test 7: End-to-End ACOS Workflow Pipeline Execution
// -----------------------------------------------------------------------------
(async () => {
  const engine = new WorkflowEngine(orchestrator, ingestor);
  const result = await engine.executePipeline({
    workflowId: 'test-pipeline-49',
    workClass: 'design_system_synthesis',
    clientDesign: validPayload,
    prompt: 'Synthesize AgentAngel.io brand design system tokens for high-speed storm intake portal.',
    gates: { allowOutbound: false, allowDeploy: false, maxSpendUsd: 0.0 }
  });

  assert(result.readyForDistribution, 'Distribution package must be ready');
  assert(result.isMonocultureFree, 'Pipeline must be monoculture-free');
  assert(result.gateChecks.spendGatePassed, 'Spend gate must pass at $0');
  assert(result.gateChecks.outboundGatePassed, 'Outbound gate must be enforced (held)');
  assert(result.gateChecks.deployGatePassed, 'Deploy gate must be enforced (held)');
  assert(result.gateChecks.legalGatePassed, 'Legal disclaimer gate must pass');
  assert(typeof result.packageSha256 === 'string' && result.packageSha256.length === 64, 'Package sha256 must be present');
  console.log('  [PASS] Test 7: Multi-step ACOS pipeline runs deterministically');

  // ---------------------------------------------------------------------------
  // Test 8: Reflective Memory Engine ("Agentic Dreaming")
  // ---------------------------------------------------------------------------
  const memory = new ReflectiveMemoryEngine();
  memory.recordExecution(result);

  const dreaming = memory.generateDreamingReport();
  assert.strictEqual(dreaming.totalRunsAnalyzed, 1);
  assert.strictEqual(dreaming.monocultureAdherencePercent, 100);
  assert(Array.isArray(dreaming.recommendations) && dreaming.recommendations.length > 0, 'Must provide recommendations');
  console.log('  [PASS] Test 8: Reflective memory engine generates actionable self-optimization report');

  // ---------------------------------------------------------------------------
  // Test 9: CLI Interface Verification
  // ---------------------------------------------------------------------------
  const cliScript = path.join(__dirname, '..', '02_Production_Apps', 'multi_model_orchestration_engine.js');
  const cliOutput = execFileSync(process.execPath, [cliScript, '--selftest'], { encoding: 'utf8' });
  assert(cliOutput.includes('17 passed, 0 failed'), 'CLI selftest must exit 0 with all 17 checks passing');

  const cliStatus = execFileSync(process.execPath, [cliScript, '--status'], { encoding: 'utf8' });
  const parsedStatus = JSON.parse(cliStatus);
  assert(parsedStatus.models && parsedStatus.workClasses, 'CLI status must return valid JSON models and workClasses');
  console.log('  [PASS] Test 9: CLI execution (--selftest and --status) executes cleanly');

  // ---------------------------------------------------------------------------
  // Test 10: Adversarial Failure Vectors Documentation in Code
  // ---------------------------------------------------------------------------
  const sourceCode = fs.readFileSync(cliScript, 'utf8');
  assert(sourceCode.includes('Vector 1: Monoculture Corroboration Vulnerability'), 'Source must document Vector 1');
  assert(sourceCode.includes('Vector 2: Runaway Spend or Billing Loop'), 'Source must document Vector 2');
  assert(sourceCode.includes('Vector 3: Brand Law & Four-Gate Breach'), 'Source must document Vector 3');
  console.log('  [PASS] Test 10: 3 adversarial failure vectors documented in source code');

  console.log('\n=== ALL 10 TEST SUITES PASSED (100% GREEN) ===');
})();
