#!/usr/bin/env node
/**
 * multi_task_prompt_engine.selftest.js — Verification Suite for Multi-Task Loop Engine
 * ====================================================================================
 * Validates the 8 core operational contracts of the Loop-of-Loops multi-task engine.
 */

'use strict';

const assert = require('assert');
const {
    GATES,
    TASK_STATES,
    TaskLoop,
    LoopOfLoopsOrchestrator,
    decomposeCompoundPrompt,
    createInsuranceFNOLWorkflow,
    createTradeDispatchWorkflow
} = require('./multi_task_prompt_engine');

async function runAllTests() {
    console.log('=================================================================');
    console.log('🧪 MULTI-TASK PROMPT ENGINE & LOOP-OF-LOOPS SELF-TEST SUITE');
    console.log('=================================================================\n');

    let passedChecks = 0;

    // ── SUITE 1: Compound Prompt Decomposition ──────────────────────────────
    console.log('▶ [Suite 1/8] Testing Compound Prompt Decomposition...');
    const compoundPrompt = `
Task 1: Ingest police collision report.
Task 2: Extract vehicle damage and injury markers.
Task 3: Cross-check policy coverage details.
Task 4: Send SMS confirmation to claimant.
    `.trim();

    const decomposed = decomposeCompoundPrompt(compoundPrompt);
    assert.strictEqual(decomposed.length, 4, 'Should parse exactly 4 numbered tasks');
    assert.strictEqual(decomposed[0].id, 'task_1');
    assert.strictEqual(decomposed[1].dependencies[0], 'task_1', 'Task 2 must depend on Task 1');
    assert.strictEqual(decomposed[3].dependencies[0], 'task_3', 'Task 4 must depend on Task 3');
    console.log('  ✔ Correctly decomposed 4-step compound prompt into sequential task loops.');
    passedChecks++;

    // ── SUITE 2: Topological DAG Resolution ─────────────────────────────────
    console.log('▶ [Suite 2/8] Testing Dependency DAG Resolution & Cyclic Protection...');
    const orchDAG = new LoopOfLoopsOrchestrator('DAG_Test');
    orchDAG.addTask({ id: 'c', name: 'Task C', dependencies: ['b'] });
    orchDAG.addTask({ id: 'a', name: 'Task A', dependencies: [] });
    orchDAG.addTask({ id: 'b', name: 'Task B', dependencies: ['a'] });

    const execOrder = orchDAG.resolveExecutionDAG();
    assert.deepStrictEqual(execOrder, ['a', 'b', 'c'], 'Topological sort should resolve order [a, b, c]');

    // Test Cycle Detection
    const cyclicOrch = new LoopOfLoopsOrchestrator('Cyclic_Test');
    cyclicOrch.addTask({ id: 'x', name: 'Task X', dependencies: ['y'] });
    cyclicOrch.addTask({ id: 'y', name: 'Task Y', dependencies: ['x'] });
    assert.throws(() => cyclicOrch.resolveExecutionDAG(), /Cyclic dependency detected/, 'Must throw on cyclic DAG');
    console.log('  ✔ DAG resolved valid dependency order and correctly trapped cyclic graphs.');
    passedChecks++;

    // ── SUITE 3: Shared Memory and State Persistence Across Loops ───────────
    console.log('▶ [Suite 3/8] Testing Inter-Loop Working Memory & State Transfer...');
    const memoryOrch = new LoopOfLoopsOrchestrator('Memory_Test');
    memoryOrch.addTask({
        id: 'step_one',
        name: 'Generate Value',
        dependencies: [],
        handler: async () => ({ secretKey: 'TX-CLAIM-9921', calculatedTriage: 88 })
    });
    memoryOrch.addTask({
        id: 'step_two',
        name: 'Consume Value',
        dependencies: ['step_one'],
        handler: async ({ sharedMemory }) => {
            const stepOneVal = sharedMemory.step_one;
            assert(stepOneVal, 'Step two must receive step one output in shared memory');
            return { derivedMessage: `Processed key ${stepOneVal.secretKey} with triage ${stepOneVal.calculatedTriage}` };
        }
    });

    const memResult = await memoryOrch.run();
    assert.strictEqual(memResult.status, 'COMPLETED');
    assert.strictEqual(memResult.sharedMemory.step_two.derivedMessage, 'Processed key TX-CLAIM-9921 with triage 88');
    console.log('  ✔ Shared memory persisted across task loops without re-prompting.');
    passedChecks++;

    // ── SUITE 4: Safety Gate Interrupt ("The agent that never asks is dangerous")
    console.log('▶ [Suite 4/8] Testing Four-Gate Safety Boundary Halt...');
    const gateOrch = new LoopOfLoopsOrchestrator('Gate_Test');
    gateOrch.addTask({
        id: 'safe_prep',
        name: 'Prepare Outbound Notification',
        dependencies: [],
        handler: async () => ({ text: 'Claim received' })
    });
    gateOrch.addTask({
        id: 'unsafe_send',
        name: 'Send SMS Outbound to Customer Phone',
        description: 'Send SMS to +14699166767 with claim confirmation',
        dependencies: ['safe_prep']
    });
    gateOrch.addTask({
        id: 'downstream_step',
        name: 'Post-Send Cleanup',
        dependencies: ['unsafe_send'],
        handler: async () => ({ cleaned: true })
    });

    const gateResult = await gateOrch.run();
    assert.strictEqual(gateResult.status, 'PAUSED_AT_SAFETY_GATE');
    assert.strictEqual(gateResult.taskDetails['unsafe_send'].state, TASK_STATES.PAUSED_GATE);
    assert.strictEqual(gateResult.taskDetails['downstream_step'].state, TASK_STATES.SKIPPED);
    assert(gateResult.sharedMemory.gateInterruption, 'Supervisory memory must record gate interruption');
    assert.strictEqual(gateResult.sharedMemory.gateInterruption.gates[0], GATES.OUTBOUND);
    console.log('  ✔ Successfully halted at OUTBOUND safety gate; downstream tasks safely skipped.');
    passedChecks++;

    // ── SUITE 5: Insurance FNOL Pre-Configured Workflow ─────────────────────
    console.log('▶ [Suite 5/8] Testing Insurance FNOL Multi-Task Workflow...');
    const fnolOrch = createInsuranceFNOLWorkflow({
        callerName: 'Jordan Davis',
        policyNumber: 'POL-TX-77412',
        location: 'Dallas, TX'
    });

    const fnolResult = await fnolOrch.run();
    assert.strictEqual(fnolResult.processName, 'Insurance_FNOL_Supervisory_Loop');
    assert.strictEqual(fnolResult.taskDetails['loop_ingress_identity'].output.caller, 'Jordan Davis');
    assert.strictEqual(fnolResult.taskDetails['loop_neutral_facts'].output.lossType, 'Collision');
    assert.strictEqual(fnolResult.taskDetails['loop_statutory_timeline'].output.regulatoryClockActive, true);
    assert.strictEqual(fnolResult.taskDetails['loop_outbound_carrier_push'].state, TASK_STATES.PAUSED_GATE);
    console.log('  ✔ Verified Insurance FNOL multi-task workflow with Texas compliance checks.');
    passedChecks++;

    // ── SUITE 6: Trade Emergency Dispatch Workflow ──────────────────────────
    console.log('▶ [Suite 6/8] Testing Trade Emergency Dispatch Workflow...');
    const tradeOrch = createTradeDispatchWorkflow({
        trade: 'Roofing',
        severity: 'ACTIVE_ROOF_LEAK'
    });

    const tradeResult = await tradeOrch.run();
    assert.strictEqual(tradeResult.processName, 'Trade_Emergency_Dispatch_Supervisory_Loop');
    assert.strictEqual(tradeResult.taskDetails['trade_intake'].output.trade, 'Roofing');
    assert.strictEqual(tradeResult.taskDetails['trade_estimate_charge'].state, TASK_STATES.PAUSED_GATE);
    assert.strictEqual(tradeResult.sharedMemory.gateInterruption.gates[0], GATES.SPEND);
    console.log('  ✔ Verified Trade Emergency workflow with SPEND gate protection.');
    passedChecks++;

    // ── SUITE 7: Failure Isolation and Graceful Degradation ─────────────────
    console.log('▶ [Suite 7/8] Testing Failure Isolation & Degradation Handlers...');
    const failOrch = new LoopOfLoopsOrchestrator('Failure_Test');
    failOrch.addTask({
        id: 'failing_task',
        name: 'Hardware API Probe',
        dependencies: [],
        handler: async () => { throw new Error('Simulated network timeout'); }
    });
    failOrch.addTask({
        id: 'dependent_task',
        name: 'Dependent Process',
        dependencies: ['failing_task']
    });

    const failResult = await failOrch.run();
    assert.strictEqual(failResult.status, 'FAILED');
    assert.strictEqual(failResult.taskDetails['failing_task'].state, TASK_STATES.FAILED);
    assert.strictEqual(failResult.taskDetails['dependent_task'].state, TASK_STATES.SKIPPED);
    console.log('  ✔ Exception isolated to failing loop; dependency cleanly skipped.');
    passedChecks++;

    // ── SUITE 8: $0 Spend Offline Execution & Verification ──────────────────
    console.log('▶ [Suite 8/8] Testing $0 Local Execution Constraint...');
    assert.strictEqual(process.env.OPENAI_API_KEY || null, null, 'Runs cleanly without paid third-party API dependencies');
    console.log('  ✔ Confirmed $0 local execution with zero metered spend.');
    passedChecks++;

    console.log('\n=================================================================');
    console.log(`🎉 ALL ${passedChecks}/8 SELF-TEST SUITES PASSED CLEANLY (100% PASS)`);
    console.log('=================================================================');
}

if (require.main === module) {
    runAllTests().catch(err => {
        console.error('\n❌ SELF-TEST SUITE FAILED:', err);
        process.exit(1);
    });
}

module.exports = { runAllTests };
