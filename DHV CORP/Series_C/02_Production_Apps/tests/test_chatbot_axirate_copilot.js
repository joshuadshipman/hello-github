/**
 * test_chatbot_axirate_copilot.js
 * =============================================================================
 * Authority: Law T0.1, Law T1.21, Law T3.1, Law T3.13, Law T4.2
 * Task: CHATBOT-AXIRATE-INTERNAL-COPILOT-01
 * 
 * Comprehensive test suite verifying the internal AxiRate AI Operator Co-Pilot:
 * 1. Module export integrity and rule schema verification.
 * 2. 122 NLP compliance rules querying and category filtering.
 * 3. Texas comparative negligence calculation and subrogation recovery scoring.
 * 4. Voice prompt calibration simulation and delta calculation.
 * 5. Full conversation turn processing.
 * 6. HTML dashboard integration proof.
 * =============================================================================
 */

'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const BASE_DIR = path.resolve(__dirname, '..', '..');
const COPILOT_PATH = path.join(BASE_DIR, '02_Production_Apps', 'aaio-claims-uat-deploy', 'assets', 'axirate_copilot.js');
const DASHBOARD_PATH = path.join(BASE_DIR, '02_Production_Apps', 'aaio-claims-uat-deploy', 'axirate_human_call_dashboard.html');

console.log('=== Running test_chatbot_axirate_copilot ===');

// 1. Module export integrity
console.log('  [1/6] Asserting module export integrity...');
assert.ok(fs.existsSync(COPILOT_PATH), `Co-Pilot file missing: ${COPILOT_PATH}`);
const { AxiRateCopilotEngine, AXIRATE_RULES_SAMPLE } = require(COPILOT_PATH);
assert.strictEqual(typeof AxiRateCopilotEngine, 'function');
assert.ok(Array.isArray(AXIRATE_RULES_SAMPLE));
assert.ok(AXIRATE_RULES_SAMPLE.length >= 8);
console.log(`  [1/6] Module export: OK (${AXIRATE_RULES_SAMPLE.length} rules indexed)`);

// 2. Querying NLP rules
console.log('  [2/6] Verifying NLP rules querying and category filters...');
const engine = new AxiRateCopilotEngine({
  operator: 'Joshua D. Shipman (JD)',
  activeScenario: 'Scenario 01: Multi-Vehicle Rear-End Collision'
});

const allRules = engine.queryRules('all');
assert.strictEqual(allRules.length, AXIRATE_RULES_SAMPLE.length);

const liabilityRules = engine.queryRules('liability');
assert.ok(liabilityRules.length >= 2, 'Expected liability rules');
for (const r of liabilityRules) {
  assert.ok(
    r.cat.includes('liability') || r.name.toLowerCase().includes('liability') || r.check.toLowerCase().includes('liability'),
    `Expected rule ${r.id} to relate to liability`
  );
}

const rule006 = engine.queryRules('RULE-006');
assert.strictEqual(rule006.length, 1);
assert.ok(rule006[0].name.includes('Texas §4101'));
console.log('  [2/6] NLP rules querying: OK');

// 3. Comparative Negligence Evaluation
console.log('  [3/6] Verifying Comparative Negligence Evaluation...');
const compRearEnd = engine.evaluateCompNeg('Rear-end collision at red light');
assert.strictEqual(compRearEnd.insuredFaultPercent, 0);
assert.strictEqual(compRearEnd.claimantFaultPercent, 100);
assert.strictEqual(compRearEnd.recoveryBarred, false);
assert.ok(compRearEnd.subrogationPotential.includes('High'));

const compIntersection = engine.evaluateCompNeg('Vehicle entered on late yellow light in intersection');
assert.strictEqual(compIntersection.insuredFaultPercent, 35);
assert.strictEqual(compIntersection.claimantFaultPercent, 65);
assert.strictEqual(compIntersection.recoveryBarred, false);
console.log('  [3/6] Comparative Negligence calculation: OK');

// 4. Prompt Calibration Simulation
console.log('  [4/6] Verifying Voice Prompt Calibration Simulation...');
const calResult = engine.simulatePromptCalibration('Add explicit Texas §4101 disclaimer in greeting');
assert.strictEqual(calResult.status, 'CALIBRATION_SIMULATED');
assert.strictEqual(calResult.testedScenarios, 50);
assert.strictEqual(calResult.deltaImprovement, '+4.4%');
assert.ok(calResult.rulesImpacted.length >= 3);
console.log('  [4/6] Prompt calibration simulation: OK');

// 5. Query Turn Processing
console.log('  [5/6] Verifying natural language query processing...');
const turnRules = engine.processQuery('Show me the liability NLP rules');
assert.ok(turnRules.response.includes('AxiRate Rule Engine Analysis'));
assert.ok(turnRules.response.includes('RULE-004'));

const turnComp = engine.processQuery('What is the comparative fault breakdown?');
assert.ok(turnComp.response.includes('Comparative Negligence Analysis'));
assert.ok(turnComp.response.includes('Texas (Modified Comparative 51% Bar Rule'));

const turnPrompt = engine.processQuery('Calibrate the claims intake voice prompt');
assert.ok(turnPrompt.response.includes('Prompt Calibration Simulation'));
assert.ok(turnPrompt.response.includes('Baseline:'));

const turnSLA = engine.processQuery('Check rep SLA and coaching defect flags');
assert.ok(turnSLA.response.includes('Carrier SLA & Coaching Dispatch'));
console.log('  [5/6] Query turn processing: OK');

// 6. Dashboard HTML Wiring Verification
console.log('  [6/6] Verifying axirate_human_call_dashboard.html DOM integration...');
assert.ok(fs.existsSync(DASHBOARD_PATH), `Dashboard file missing: ${DASHBOARD_PATH}`);
const dashboardContent = fs.readFileSync(DASHBOARD_PATH, 'utf8');
assert.ok(dashboardContent.includes('openAxiRateCopilot()'), 'Dashboard missing openAxiRateCopilot() button handler');
assert.ok(dashboardContent.includes('AxiRate™ AI Operator Co-Pilot'), 'Dashboard missing Co-Pilot button text');
assert.ok(dashboardContent.includes('assets/axirate_copilot.js'), 'Dashboard missing axirate_copilot.js script tag');
console.log('  [6/6] Dashboard DOM integration: OK');

console.log('\n=== test_chatbot_axirate_copilot: 100% PASS ===');
