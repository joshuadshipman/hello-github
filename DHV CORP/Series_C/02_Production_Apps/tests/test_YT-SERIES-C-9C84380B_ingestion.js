/**
 * Verification Suite: YT-SERIES-C-9C84380B
 * =========================================================
 * Validates end-to-end ingestion and implementation of:
 * "How to Make People Love Talking to You (Audiobook)" [2ZcPAboCHSM]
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

console.log('\n=== RUNNING VERIFICATION SUITE: YT-SERIES-C-9C84380B ===\n');

// Test 1: Python Transcript Extractor
const transcriptScript = path.join(WORKTREE_ROOT, 'Series_C/02_Production_Apps/Agents/03_Ingestion_Daemons/get_youtube_transcript.py');
assert(fs.existsSync(transcriptScript), 'get_youtube_transcript.py exists in worktree');
try {
    const pyOutput = execSync(`python "${transcriptScript}" "2ZcPAboCHSM"`, { encoding: 'utf8', timeout: 25000 });
    const parsed = JSON.parse(pyOutput.trim());
    assert(parsed.status === 'success' && parsed.video_id === '2ZcPAboCHSM', 'get_youtube_transcript.py extracts transcript', `status=${parsed.status}`);
    assert(parsed.transcript.length > 20000, `Transcript length is substantive (${parsed.transcript.length} chars > 20000)`);
    assert(
        parsed.transcript.includes('People do not remember what you said in a conversation') &&
        parsed.transcript.includes('managing your experience to attending to theirs') &&
        parsed.transcript.includes('better questions') &&
        parsed.transcript.includes('Listening to understand'),
        'Transcript contains expected core conversational psychology insights'
    );
} catch (e) {
    assert(false, 'get_youtube_transcript.py execution failed', e.message);
}

// Test 2: Primary Dispatcher Dependency
const primaryDispatcher = path.join(WORKTREE_ROOT, 'Series_C/02_Production_Apps/Agents/01_Core_Orchestrators/Primary_Dispatcher.js');
assert(fs.existsSync(primaryDispatcher), 'Primary_Dispatcher.js exists in worktree');
try {
    const mod = require(primaryDispatcher);
    assert(typeof mod.dispatch === 'function', 'Primary_Dispatcher exports dispatch function');
} catch (e) {
    assert(false, 'Primary_Dispatcher failed to require', e.message);
}

// Test 3: Conversational Presence Engine
const enginePath = path.join(WORKTREE_ROOT, 'Series_C/02_Production_Apps/Agents/conversational_presence_engine.js');
assert(fs.existsSync(enginePath), 'conversational_presence_engine.js exists in worktree');
try {
    const engine = require(enginePath);
    assert(typeof engine.analyzeConversation === 'function', 'Engine exports analyzeConversation');
    assert(typeof engine.auditPrompt === 'function', 'Engine exports auditPrompt');
    assert(typeof engine.runSelfTest === 'function', 'Engine exports runSelfTest');

    const selfTestPassed = engine.runSelfTest();
    assert(selfTestPassed, 'conversational_presence_engine.js built-in self-test passes');
} catch (e) {
    assert(false, 'conversational_presence_engine execution failed', e.message);
}

// Test 4: Series C Second Brain Knowledge Note
const seriesCNote = path.join(WORKTREE_ROOT, 'Series_C/01_Strategy_Docs/brain/YT_SERIES_C_2ZcPAboCHSM.md');
assert(fs.existsSync(seriesCNote), 'Series C knowledge note exists');
if (fs.existsSync(seriesCNote)) {
    const content = fs.readFileSync(seriesCNote, 'utf8');
    assert(content.includes('status: "active"') || content.includes('status: active'), 'Series C note has active frontmatter');
    assert(content.includes('scope: "series_c"') || content.includes('scope: series_c'), 'Series C note has series_c scope');
    assert(content.length >= 4000, `Series C note has high substance (length: ${content.length} chars >= 4000)`);
    assert(content.includes('## 1. Executive Summary'), 'Series C note has Section 1');
    assert(content.includes('## 2. Core Strategic & Architectural Concepts'), 'Series C note has Section 2');
    assert(content.includes('## 3. Dynamic Deliverables'), 'Series C note has Section 3');
    assert(content.includes('## 4. Actionable Applications for DHV Corp'), 'Series C note has Section 4');
    assert(content.includes('## 5. Recommended Prompt Updates'), 'Series C note has Section 5');
    assert(content.includes('AgentAngel.io'), 'Series C note references AgentAngel.io');
    assert(content.includes('voice_webhook_server.js'), 'Series C note references voice_webhook_server.js');
    assert(content.includes('Texas Insurance Code'), 'Series C note covers statutory compliance (§541/§542)');
    assert(content.includes('T1.29'), 'Series C note cites Law T1.29 Persuasion Boundary');

    // Validate JSON footer
    const lines = content.trim().split('\n');
    const lastBlock = lines.slice(-25).join('\n');
    try {
        const jsonMatch = lastBlock.match(/```json\s*([\s\S]*?)\s*```/);
        assert(!!jsonMatch, 'Series C note contains JSON code block in footer');
        if (jsonMatch) {
            const jsonFooter = JSON.parse(jsonMatch[1]);
            assert(jsonFooter.disposition === 'needs_jd', 'Series C JSON footer has valid disposition');
            assert(Array.isArray(jsonFooter.action_items) && jsonFooter.action_items.length >= 2, 'Series C JSON footer has action items');
            assert(typeof jsonFooter.video_logic === 'string' && jsonFooter.video_logic.length > 20, 'Series C JSON footer has video logic');
        }
    } catch (err) {
        assert(false, 'Series C JSON footer failed to parse', err.message);
    }
}

// Test 5: Series B Second Brain Knowledge Note
const seriesBNote = path.join(WORKTREE_ROOT, 'Series_B/01_Strategy_Docs/brain/YT_SERIES_B_2ZcPAboCHSM.md');
assert(fs.existsSync(seriesBNote), 'Series B knowledge note exists');
if (fs.existsSync(seriesBNote)) {
    const content = fs.readFileSync(seriesBNote, 'utf8');
    assert(content.includes('status: "active"') || content.includes('status: active'), 'Series B note has active frontmatter');
    assert(content.includes('scope: "series_b"') || content.includes('scope: series_b'), 'Series B note has series_b scope');
    assert(content.length >= 4000, `Series B note has high substance (length: ${content.length} chars >= 4000)`);
    assert(content.includes('## 1. Executive Summary'), 'Series B note has Section 1');
    assert(content.includes('## 2. Core Strategic Concepts'), 'Series B note has Section 2');
    assert(content.includes('## 3. Dynamic Deliverables'), 'Series B note has Section 3');
    assert(content.includes('## 4. Actionable Applications for DHV Corp'), 'Series B note has Section 4');
    assert(content.includes('## 5. Recommended Prompt Updates'), 'Series B note has Section 5');
    assert(content.includes('PMAction'), 'Series B note references PMAction');
    assert(content.includes('shame collapse') || content.includes('Shame collapse') || content.includes('Anti-Shame'), 'Series B note addresses shame collapse mechanism');
    assert(content.includes('Reflective Check-In Protocol'), 'Series B note establishes Reflective Check-In Protocol');

    // Validate JSON footer
    const lines = content.trim().split('\n');
    const lastBlock = lines.slice(-25).join('\n');
    try {
        const jsonMatch = lastBlock.match(/```json\s*([\s\S]*?)\s*```/);
        assert(!!jsonMatch, 'Series B note contains JSON code block in footer');
        if (jsonMatch) {
            const jsonFooter = JSON.parse(jsonMatch[1]);
            assert(jsonFooter.disposition === 'needs_jd', 'Series B JSON footer has valid disposition');
            assert(Array.isArray(jsonFooter.action_items) && jsonFooter.action_items.length >= 2, 'Series B JSON footer has action items');
            assert(typeof jsonFooter.video_logic === 'string' && jsonFooter.video_logic.length > 20, 'Series B JSON footer has video logic');
        }
    } catch (err) {
        assert(false, 'Series B JSON footer failed to parse', err.message);
    }
}

// Test 6: Governance Orchestrator Implementation Brief
const briefFile = path.join(WORKTREE_ROOT, 'Governance/OVERNIGHT_2026-07-17/briefs/orch/YT-SERIES-C-9C84380B_brief.md');
assert(fs.existsSync(briefFile), 'Orchestrator implementation brief exists');
if (fs.existsSync(briefFile)) {
    const content = fs.readFileSync(briefFile, 'utf8');
    assert(content.includes('YT-SERIES-C-9C84380B'), 'Brief references task ID');
    assert(content.includes('2ZcPAboCHSM'), 'Brief references video ID');
    assert(content.length >= 2000, `Brief has substantial detail (${content.length} chars >= 2000)`);
}

// Test 7: Ingestion Ledger (YOUTUBE_INGESTIONS.json)
const logFile = path.join(WORKTREE_ROOT, 'Series_C/04_Infrastructure_Logs/Logs/YOUTUBE_INGESTIONS.json');
assert(fs.existsSync(logFile), 'YOUTUBE_INGESTIONS.json exists');
if (fs.existsSync(logFile)) {
    const logs = JSON.parse(fs.readFileSync(logFile, 'utf8'));
    const entry = logs.find(l => l.video_id === '2ZcPAboCHSM');
    assert(!!entry, '2ZcPAboCHSM found in YOUTUBE_INGESTIONS.json');
    assert(entry && entry.status === 'ok', '2ZcPAboCHSM status is ok');
    assert(entry && entry.scope === 'series_c', '2ZcPAboCHSM scope is series_c');
    assert(entry && entry.actionability === 'highly-actionable', '2ZcPAboCHSM actionability is highly-actionable');
}

// Test 8: Action Items Hot Store (ACTION_ITEMS.jsonl)
const actionFile = path.join(WORKTREE_ROOT, 'Series_C/04_Infrastructure_Logs/Logs/ACTION_ITEMS.jsonl');
assert(fs.existsSync(actionFile), 'ACTION_ITEMS.jsonl exists');
if (fs.existsSync(actionFile)) {
    const lines = fs.readFileSync(actionFile, 'utf8').split('\n').filter(Boolean);
    const parsedLines = lines.map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const item = parsedLines.find(l => l.video_id === '2ZcPAboCHSM');
    assert(!!item, '2ZcPAboCHSM found in ACTION_ITEMS.jsonl');
    assert(item && item.action_items && item.action_items.length >= 2, 'action_items array populated');
    assert(item && item.video_logic && item.video_logic.length > 20, 'video_logic summary populated');
}

console.log(`\nVerification complete: ${passCount} PASSED, ${failCount} FAILED.`);
if (failCount > 0) {
    process.exit(1);
} else {
    process.exit(0);
}
