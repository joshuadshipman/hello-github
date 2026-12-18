// [Compliance Anchor]: file:///C:/Users/17549/antigravity
/**
 * TEST SUITE: HERMES MIXTURE OF AGENTS (MoA) ENGINE
 * ============================================================================
 * Verifies end-to-end functionality, consensus mathematics, multi-layer
 * proposer-aggregator execution, fault tolerance, and $0 spend compliance.
 */

'use strict';

const assert = require('assert');
const path = require('path');
const { execSync } = require('child_process');
const { HermesMoAEngine, calculateConsensus, DEFAULT_PROPOSERS } = require('../02_Production_Apps/HermesBot/hermes_moa_engine');

let passedTests = 0;
let totalTests = 0;

function test(name, fn) {
    totalTests++;
    try {
        fn();
        console.log(`  ✓ ${name}`);
        passedTests++;
    } catch (err) {
        console.error(`  ✗ ${name}`);
        console.error(`    Error: ${err.message}`);
        throw err;
    }
}

async function asyncTest(name, fn) {
    totalTests++;
    try {
        await fn();
        console.log(`  ✓ ${name}`);
        passedTests++;
    } catch (err) {
        console.error(`  ✗ ${name}`);
        console.error(`    Error: ${err.message}`);
        throw err;
    }
}

async function runAllTests() {
    console.log('=== HERMES MIXTURE OF AGENTS (MoA) UNIT & INTEGRATION TESTS ===\n');

    // Test 1: Configuration & Default Proposers
    test('Configuration initializes with default council personas', () => {
        const engine = new HermesMoAEngine();
        assert.strictEqual(engine.config.maxLayers, 2);
        assert.strictEqual(engine.config.proposers.length, 3);
        assert.deepStrictEqual(
            engine.config.proposers.map(p => p.id),
            ['proposer_architect', 'proposer_edge_cases', 'proposer_optimizer']
        );
    });

    // Test 2: calculateConsensus scoring
    test('calculateConsensus computes accurate metrics across proposals', () => {
        // Single proposal
        const single = calculateConsensus(['Proposal with architecture and resilience.']);
        assert.strictEqual(single.score, 1.0);
        assert.strictEqual(single.agreements.length, 1);

        // High similarity proposals
        const similarA = 'The system must implement robust error handling, automated retry, and queue isolation.';
        const similarB = 'Ensure the system provides strong error handling, automated retry mechanisms, and queue isolation.';
        const highConsensus = calculateConsensus([similarA, similarB]);
        assert(highConsensus.score >= 0.5, `Expected score >= 0.5, got ${highConsensus.score}`);
        assert(highConsensus.commonWordCount >= 3, `Expected common words >= 3, got ${highConsensus.commonWordCount}`);

        // Disparate proposals
        const diffA = 'Focus exclusively on frontend liquid glass UI aesthetic tokens.';
        const diffB = 'Migrate backend PostgreSQL database schemas to SQLite memory files.';
        const lowConsensus = calculateConsensus([diffA, diffB]);
        assert(lowConsensus.score < 0.5, `Expected score < 0.5, got ${lowConsensus.score}`);
    });

    // Test 3: Layer 1 & Layer 2 End-to-End Execution with Mock Providers
    await asyncTest('MoA runs full Layer 1 Proposers -> Layer 2 Refinement -> Aggregator', async () => {
        const mockCalls = [];
        const customProviders = {
            proposer_architect: async ({ prompt }) => {
                mockCalls.push('proposer_architect');
                return { content: 'Architectural blueprint: Modular queue pipeline with clear boundary layers and strict typing.', model: 'mock-nous-3', tokens: 40 };
            },
            proposer_edge_cases: async ({ prompt }) => {
                mockCalls.push('proposer_edge_cases');
                return { content: 'Resilience analysis: Guard against malformed JSON, network dropouts, and stale mutex lock files.', model: 'mock-codestral', tokens: 45 };
            },
            proposer_optimizer: async ({ prompt }) => {
                mockCalls.push('proposer_optimizer');
                return { content: 'Optimization directive: Use zero-dependency Node.js stdlib with zero runtime cost and $0 spend.', model: 'mock-cerebras', tokens: 35 };
            },
            proposer_architect_refinement: async ({ prompt }) => {
                mockCalls.push('proposer_architect_refinement');
                return { content: 'Refined Architecture: Integrated resilience guardrails and $0 spend stdlib design into modular queue.', model: 'mock-nous-3', tokens: 60 };
            },
            proposer_edge_cases_refinement: async ({ prompt }) => {
                mockCalls.push('proposer_edge_cases_refinement');
                return { content: 'Refined Resilience: Validated all boundary conditions across the modular pipeline architecture.', model: 'mock-codestral', tokens: 55 };
            },
            proposer_optimizer_refinement: async ({ prompt }) => {
                mockCalls.push('proposer_optimizer_refinement');
                return { content: 'Refined Optimizer: Validated sub-50ms execution speed and strict zero-metered-spend compliance.', model: 'mock-cerebras', tokens: 50 };
            },
            master_aggregator: async ({ prompt }) => {
                mockCalls.push('master_aggregator');
                return { content: 'Definitive MoA Synthesis: High-performance, fault-tolerant modular queue engine built on zero-cost primitives.', model: 'mock-synthesizer', tokens: 90 };
            }
        };

        const engine = new HermesMoAEngine({ mockProviders: customProviders, maxLayers: 2 });
        const result = await engine.runMoA('Build an automated task runner for Series C');

        assert(result.ok === true, 'Result should be ok');
        assert(result.output.includes('Definitive MoA Synthesis'), 'Output should contain synthesizer output');
        assert.strictEqual(result.activeCouncilSize, 3);
        assert(result.consensusScore > 0, 'Consensus score should be positive');
        assert.strictEqual(result.metrics.estimatedCostUsd, 0.00, 'Estimated cost must strictly be $0.00 (Rule T1.2)');
        assert(mockCalls.includes('proposer_architect'), 'Should call architect');
        assert(mockCalls.includes('master_aggregator'), 'Should call master aggregator');
    });

    // Test 4: Fault Tolerance (Graceful Degradation when 1 Proposer Fails)
    await asyncTest('MoA tolerates partial proposer failure without halting council', async () => {
        const customProviders = {
            proposer_architect: async () => {
                throw new Error('Simulated network timeout in Proposer A');
            },
            proposer_edge_cases: async () => {
                return { content: 'Proposer B resilience analysis succeeds.', model: 'mock-b', tokens: 30 };
            },
            proposer_optimizer: async () => {
                return { content: 'Proposer C optimization analysis succeeds.', model: 'mock-c', tokens: 30 };
            },
            proposer_edge_cases_refinement: async () => {
                return { content: 'Refined B proposal.', model: 'mock-b', tokens: 35 };
            },
            proposer_optimizer_refinement: async () => {
                return { content: 'Refined C proposal.', model: 'mock-c', tokens: 35 };
            },
            master_aggregator: async () => {
                return { content: 'Aggregated synthesis successfully created from remaining council members.', model: 'mock-agg', tokens: 50 };
            }
        };

        const engine = new HermesMoAEngine({ mockProviders: customProviders, maxLayers: 2 });
        const result = await engine.runMoA('Fault tolerance test');

        assert(result.ok === true);
        assert.strictEqual(result.activeCouncilSize, 2, 'Council should cleanly degrade to 2 active proposers');
        assert(result.output.includes('Aggregated synthesis successfully created'));
    });

    // Test 5: Deterministic Local Offline Mode (Zero External Network / $0 Spend)
    await asyncTest('MoA runs in 100% offline deterministic mode', async () => {
        const engine = new HermesMoAEngine({ offlineMode: true, maxLayers: 2 });
        const result = await engine.runMoA('Offline synthesis objective');

        assert(result.ok === true);
        assert(result.output.includes('Hermes Local Synthesis') || result.output.length > 50);
        assert.strictEqual(result.metrics.estimatedCostUsd, 0.00);
    });

    // Test 6: CLI Script Execution
    test('MoA engine executes cleanly via Node CLI with exit code 0', () => {
        const scriptPath = path.resolve(__dirname, '../02_Production_Apps/HermesBot/hermes_moa_engine.js');
        const output = execSync(`node "${scriptPath}" "Test Objective for CLI"`, {
            encoding: 'utf8',
            timeout: 15000
        });
        assert(output.includes('HERMES MOA EXECUTION RESULT'), 'CLI output should include execution summary');
        assert(output.includes('Cost: $0'), 'CLI output must report $0 cost');
    });

    console.log(`\nAll tests passed successfully (${passedTests}/${totalTests})!`);
}

runAllTests().catch(err => {
    console.error('[FATAL] Test suite failed:', err);
    process.exit(1);
});
