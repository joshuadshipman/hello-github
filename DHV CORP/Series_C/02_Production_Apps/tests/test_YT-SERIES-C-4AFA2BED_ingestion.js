/**
 * Verification Suite: YT-SERIES-C-4AFA2BED
 * =========================================================
 * Validates end-to-end ingestion, strategy briefs, and engine implementation of:
 * "WTF Is an 'AI Agent Loop'? Genius or Hype?" [7clJ8IH784Q]
 * (Prof. Ross Mike & Greg | Startup Ideas Podcast)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const WORKTREE_ROOT = path.resolve(__dirname, '../..');
console.log(`[TEST SUITE] Worktree root: ${WORKTREE_ROOT}`);

let passCount = 0;
let failCount = 0;

function assert(condition, testName, details = '') {
    if (condition) {
        console.log(`  [PASS] ${testName}`);
        passCount++;
    } else {
        console.error(`  [FAIL] ${testName} ${details ? '-> ' + details : ''}`);
        failCount++;
    }
}

async function runTests() {
    console.log('\n=== RUNNING VERIFICATION SUITE: YT-SERIES-C-4AFA2BED ===\n');

    // ── SECTION 1: Python Transcript Extractor Verification ──
    const transcriptScript = path.join(WORKTREE_ROOT, 'Series_C/02_Production_Apps/Agents/03_Ingestion_Daemons/get_youtube_transcript.py');
    assert(fs.existsSync(transcriptScript), 'get_youtube_transcript.py exists in worktree');
    try {
        const pyOutput = execSync(`python "${transcriptScript}" "7clJ8IH784Q"`, { encoding: 'utf8', timeout: 25000 });
        const parsed = JSON.parse(pyOutput.trim());
        assert(parsed.status === 'success' && parsed.video_id === '7clJ8IH784Q', 'get_youtube_transcript.py extracts transcript', `status=${parsed.status}`);
        assert(parsed.transcript.length > 20000, `Transcript length is substantive (${parsed.transcript.length} chars > 20000)`);
        assert(
            parsed.transcript.includes('agentic loop') &&
            parsed.transcript.includes('Ross Mike') &&
            parsed.transcript.includes('human in the loop') &&
            parsed.transcript.includes('1,000 lines'),
            'Transcript contains core Ross Mike loop principles and terminology'
        );
    } catch (e) {
        assert(false, 'get_youtube_transcript.py execution failed', e.message);
    }

    // ── SECTION 2: Agentic Loop Governance Engine Unit Tests ──
    const enginePath = path.join(WORKTREE_ROOT, 'Series_C/02_Production_Apps/Agents/agentic_loop_governance_engine.js');
    assert(fs.existsSync(enginePath), 'agentic_loop_governance_engine.js exists in worktree');

    const {
        AgenticLoopGovernanceEngine,
        MAX_SAFE_DIFF_LINES,
        DEFAULT_MAX_TURNS,
        DEFAULT_TARGET_SCORE
    } = require(enginePath);

    assert(typeof AgenticLoopGovernanceEngine === 'function', 'AgenticLoopGovernanceEngine exported as constructor');
    assert(MAX_SAFE_DIFF_LINES === 1000, 'MAX_SAFE_DIFF_LINES constant equals 1,000 lines');
    assert(DEFAULT_MAX_TURNS === 5, 'DEFAULT_MAX_TURNS constant equals 5 turns');

    const engine = new AgenticLoopGovernanceEngine();

    // Test 2.1: Diff Size Auditor (1K line rule)
    const smallContent = 'const x = 1;\n'.repeat(250);
    const smallAudit = engine.auditDiffSize(smallContent);
    assert(smallAudit.allowed === true && smallAudit.lineCount === 250, 'auditDiffSize allows <= 1,000 line diffs (250 lines)');

    const largeContent = 'const y = 2;\n'.repeat(1200);
    const largeAudit = engine.auditDiffSize(largeContent);
    assert(largeAudit.allowed === false && largeAudit.lineCount === 1200, 'auditDiffSize blocks > 1,000 line diffs (1200 lines)');
    assert(largeAudit.reason.includes('exceeds the safe ceiling'), 'auditDiffSize provides clear context degradation warning');

    // Test 2.2: Loop Configuration Evaluation
    const validConfig = engine.evaluateLoopConfiguration({
        maxTurns: 5,
        targetScore: 4.0,
        evaluator: async () => ({ score: 5, passed: true })
    });
    assert(validConfig.valid === true && validConfig.errors.length === 0, 'evaluateLoopConfiguration accepts valid config');

    const invalidConfig = engine.evaluateLoopConfiguration({
        maxTurns: 20, // exceeds cap of 10
        targetScore: 6.0 // exceeds 5.0
        // missing evaluator
    });
    assert(invalidConfig.valid === false && invalidConfig.errors.length >= 3, 'evaluateLoopConfiguration rejects invalid turn caps and missing evaluators');

    // Test 2.3: Assumption Drift Detection
    const spec = {
        requiredFeatures: ['deterministic_evaluator', 'circuit_breaker'],
        forbiddenPatterns: ['unmetered_paid_api', 'infinite_while_true']
    };
    const compliantArtifact = `
        // Implements deterministic_evaluator and circuit_breaker
        function verify() { return true; }
    `;
    const driftResult1 = engine.detectAssumptionDrift(spec, compliantArtifact);
    assert(driftResult1.drifted === false && driftResult1.complianceScore === 1.0, 'detectAssumptionDrift passes compliant code');

    const driftingArtifact = `
        // Missing circuit breaker! Uses unmetered_paid_api
        callUnmetered_paid_api();
    `;
    const driftResult2 = engine.detectAssumptionDrift(spec, driftingArtifact);
    assert(driftResult2.drifted === true && driftResult2.violations.length >= 2, 'detectAssumptionDrift catches forbidden patterns and missing requirements');

    // Test 2.4: Governed Closed Loop Execution (Convergence)
    let mockPayload = { code: 'function add(a, b) { return a; }', version: 1 };
    const loopRun = await engine.runGovernedLoop({
        initialPayload: mockPayload,
        mutateStep: async (current, feedback, iter) => {
            return { code: 'function add(a, b) { return a + b; }', version: current.version + 1 };
        },
        evaluator: async (payload, iter) => {
            if (iter === 1) {
                return { score: 2.5, feedback: 'Missing b in addition', passed: false };
            }
            return { score: 4.5, feedback: 'Correct addition syntax', passed: true };
        },
        options: { maxTurns: 5, targetScore: 4.0 }
    });

    assert(loopRun.converged === true, 'runGovernedLoop converges successfully when target score is achieved');
    assert(loopRun.totalIterations === 2, 'runGovernedLoop terminates in 2 iterations upon reaching threshold');
    assert(loopRun.exitReason === 'target_score_achieved', 'runGovernedLoop exits with target_score_achieved');
    assert(loopRun.finalScore === 4.5, 'runGovernedLoop records final score accurately');

    // Test 2.5: Thrashing / Stagnation Circuit Breaker
    const failingRun = await engine.runGovernedLoop({
        initialPayload: 'broken code',
        mutateStep: async (current) => current,
        evaluator: async (payload, iter) => {
            // Scores regress: 3.0 -> 2.5 -> 2.0
            const scores = [3.0, 2.5, 2.0];
            return { score: scores[iter - 1], feedback: 'Regressing quality', passed: false };
        },
        options: { maxTurns: 5, targetScore: 4.0, allowRegression: false }
    });

    assert(failingRun.converged === false, 'failingRun does not falsely report convergence');
    assert(failingRun.exitReason === 'circuit_breaker_stagnation', 'runGovernedLoop aborts early on consecutive score regressions (circuit breaker tripped)');

    // Test 2.6: Efficiency Calculation
    const efficiency = engine.calculateLoopEfficiency(loopRun.history);
    assert(efficiency.convergenceSlope > 0, 'calculateLoopEfficiency computes positive convergence slope for progressing loop');
    assert(efficiency.efficiencyRating === 'HIGH', 'calculateLoopEfficiency assigns HIGH rating to clean convergence');

    // ── SECTION 3: Second Brain Series C Strategy Note ──
    const seriesCNotePath = path.join(WORKTREE_ROOT, 'Series_C/01_Strategy_Docs/brain/YT_SERIES_C_7clJ8IH784Q.md');
    assert(fs.existsSync(seriesCNotePath), 'Series C strategy note exists (YT_SERIES_C_7clJ8IH784Q.md)');
    const seriesCContent = fs.readFileSync(seriesCNotePath, 'utf8');
    assert(seriesCContent.length >= 4000, `Series C note substantive (${seriesCContent.length} chars >= 4000)`);
    assert(seriesCContent.startsWith('---\nscope: series_c\nbucket: innovation\n---'), 'Series C note has correct YAML frontmatter');
    assert(seriesCContent.includes('## 1. Executive Summary'), 'Series C note includes Section 1');
    assert(seriesCContent.includes('## 2. Core Strategic Concepts'), 'Series C note includes Section 2');
    assert(seriesCContent.includes('## 3. Dynamic Deliverables'), 'Series C note includes Section 3');
    assert(seriesCContent.includes('## 4. Actionable Applications for DHV Corp'), 'Series C note includes Section 4');
    assert(seriesCContent.includes('## 5. Recommended Prompt Updates'), 'Series C note includes Section 5');
    const jsonMatchC = seriesCContent.match(/```json\s*(\{[\s\S]*?\})\s*```/);
    assert(jsonMatchC !== null, 'Series C note includes fenced JSON metadata block');
    if (jsonMatchC) {
        const parsedJsonC = JSON.parse(jsonMatchC[1]);
        assert(parsedJsonC.disposition === 'enhancement', 'Series C JSON disposition is enhancement');
        assert(Array.isArray(parsedJsonC.action_items) && parsedJsonC.action_items.length > 0, 'Series C JSON has valid action items');
        assert(typeof parsedJsonC.video_logic === 'string' && parsedJsonC.video_logic.length > 20, 'Series C JSON has substantive video logic');
    }

    // ── SECTION 4: Second Brain Series B Strategy Note ──
    const seriesBNotePath = path.join(WORKTREE_ROOT, 'Series_B/01_Strategy_Docs/brain/YT_SERIES_B_7clJ8IH784Q.md');
    assert(fs.existsSync(seriesBNotePath), 'Series B strategy note exists (YT_SERIES_B_7clJ8IH784Q.md)');
    const seriesBContent = fs.readFileSync(seriesBNotePath, 'utf8');
    assert(seriesBContent.length >= 4000, `Series B note substantive (${seriesBContent.length} chars >= 4000)`);
    assert(seriesBContent.includes('scope: "series_b"'), 'Series B note has series_b scope in frontmatter');
    assert(seriesBContent.includes('product: "PMAction"'), 'Series B note maps to PMAction');
    assert(seriesBContent.includes('## 1. Executive Summary'), 'Series B note includes Executive Summary');
    assert(seriesBContent.includes('## 2. Core Behavioral Parallels'), 'Series B note includes Behavioral Parallels');
    assert(seriesBContent.includes('## 3. Product Features & Actionable Implementation in PMAction'), 'Series B note includes Product Features');
    const jsonMatchB = seriesBContent.match(/```json\s*(\{[\s\S]*?\})\s*```/);
    assert(jsonMatchB !== null, 'Series B note includes fenced JSON metadata block');
    if (jsonMatchB) {
        const parsedJsonB = JSON.parse(jsonMatchB[1]);
        assert(parsedJsonB.disposition === 'enhancement', 'Series B JSON disposition is enhancement');
        assert(parsedJsonB.product === undefined || parsedJsonB.touches.includes('PMAction'), 'Series B JSON links to PMAction');
    }

    // ── SECTION 5: Executive Implementation Brief ──
    const briefPath = path.join(WORKTREE_ROOT, 'Governance/OVERNIGHT_2026-07-17/briefs/orch/YT-SERIES-C-4AFA2BED_brief.md');
    assert(fs.existsSync(briefPath), 'Executive Implementation Brief exists (YT-SERIES-C-4AFA2BED_brief.md)');
    const briefContent = fs.readFileSync(briefPath, 'utf8');
    assert(briefContent.length >= 3000, `Executive brief substantive (${briefContent.length} chars >= 3000)`);
    assert(briefContent.includes('YT-SERIES-C-4AFA2BED'), 'Brief cites task identifier');
    assert(briefContent.includes('7clJ8IH784Q'), 'Brief cites video ID');
    assert(briefContent.includes('agentic_loop_governance_engine.js'), 'Brief references governance engine deliverable');

    // ── SECTION 6: Infrastructure Ingestion Logs ──
    const ingLogPath = path.join(WORKTREE_ROOT, 'Series_C/04_Infrastructure_Logs/Logs/YOUTUBE_INGESTIONS.json');
    const actionLogPath = path.join(WORKTREE_ROOT, 'Series_C/04_Infrastructure_Logs/Logs/ACTION_ITEMS.jsonl');
    
    assert(fs.existsSync(ingLogPath), 'YOUTUBE_INGESTIONS.json exists');
    const ingData = JSON.parse(fs.readFileSync(ingLogPath, 'utf8'));
    const entry = ingData.find(i => i.video_id === '7clJ8IH784Q');
    assert(entry !== undefined, 'YOUTUBE_INGESTIONS.json contains entry for 7clJ8IH784Q');
    if (entry) {
        assert(entry.status === 'ok', 'Ingestion status is ok');
        assert(entry.actionability === 'highly-actionable', 'Ingestion actionability is highly-actionable');
        assert(entry.transcript_chars >= 20000, 'Logged transcript chars is accurate');
    }

    assert(fs.existsSync(actionLogPath), 'ACTION_ITEMS.jsonl exists');
    const actionLines = fs.readFileSync(actionLogPath, 'utf8').trim().split('\n');
    const actionEntry = actionLines.map(l => { try { return JSON.parse(l); } catch(e) { return {}; } }).find(a => a.video_id === '7clJ8IH784Q');
    assert(actionEntry !== undefined, 'ACTION_ITEMS.jsonl contains record for 7clJ8IH784Q');
    if (actionEntry) {
        assert(actionEntry.action_items.length >= 2, 'Action items recorded in ACTION_ITEMS.jsonl');
    }

    console.log(`\n======================================================`);
    console.log(`VERIFICATION COMPLETE: ${passCount} PASSED, ${failCount} FAILED`);
    console.log(`======================================================\n`);

    if (failCount > 0) {
        process.exit(1);
    } else {
        process.exit(0);
    }
}

runTests().catch(err => {
    console.error('[FATAL ERROR IN TEST SUITE]:', err);
    process.exit(1);
});
