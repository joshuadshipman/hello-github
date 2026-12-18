/**
 * End-to-End Verification Test for YT-SERIES-C-8B2A14A4
 * ====================================================
 * Verifies ingestion, strategy briefs, dependencies, and ledger entries
 * for "The Reason Trust Doesn't Return After an Apology" (Video ID: BiRBu5dS9KM, Dr. Tracy Marks).
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const WORKTREE_ROOT = path.resolve(__dirname, '../../..');
let passCount = 0;
let failCount = 0;

function assert(condition, name, details = '') {
    if (condition) {
        console.log(`  ✅ PASS: ${name}`);
        passCount++;
    } else {
        console.error(`  ❌ FAIL: ${name} ${details ? '- ' + details : ''}`);
        failCount++;
    }
}

console.log('=== RUNNING VERIFICATION SUITE: YT-SERIES-C-8B2A14A4 ===\n');

// Test 1: Python Transcript Extractor
const transcriptScript = path.join(WORKTREE_ROOT, 'DHV CORP/Series_C/02_Production_Apps/Agents/03_Ingestion_Daemons/get_youtube_transcript.py');
assert(fs.existsSync(transcriptScript), 'get_youtube_transcript.py exists in worktree');
try {
    const pyOutput = execSync(`python "${transcriptScript}" "BiRBu5dS9KM"`, { encoding: 'utf8', timeout: 25000 });
    const parsed = JSON.parse(pyOutput.trim());
    assert(parsed.status === 'success' && parsed.video_id === 'BiRBu5dS9KM', 'get_youtube_transcript.py extracts transcript', `status=${parsed.status}`);
    assert(parsed.transcript.length > 9000, `Transcript length is substantive (${parsed.transcript.length} chars > 9000)`);
    assert(
        parsed.transcript.includes('prefrontal cortex') &&
        parsed.transcript.includes('predictive processing') &&
        parsed.transcript.includes('apology') &&
        parsed.transcript.includes('trust'),
        'Transcript contains expected neuroscience and clinical keywords'
    );
} catch (e) {
    assert(false, 'get_youtube_transcript.py execution failed', e.message);
}

// Test 2: Primary Dispatcher Dependency
const primaryDispatcher = path.join(WORKTREE_ROOT, 'DHV CORP/Series_C/02_Production_Apps/Agents/01_Core_Orchestrators/Primary_Dispatcher.js');
assert(fs.existsSync(primaryDispatcher), 'Primary_Dispatcher.js exists in worktree');
try {
    const mod = require(primaryDispatcher);
    assert(typeof mod.dispatch === 'function', 'Primary_Dispatcher exports dispatch function');
} catch (e) {
    assert(false, 'Primary_Dispatcher failed to require', e.message);
}

// Test 3: Series C Knowledge Note
const seriesCNote = path.join(WORKTREE_ROOT, 'DHV CORP/Series_C/01_Strategy_Docs/brain/YT_SERIES_C_BiRBu5dS9KM.md');
assert(fs.existsSync(seriesCNote), 'Series C knowledge note exists');
if (fs.existsSync(seriesCNote)) {
    const content = fs.readFileSync(seriesCNote, 'utf8');
    assert(content.includes('status: active') && content.includes('scope: series_c'), 'Series C note has active frontmatter');
    assert(content.length >= 4000, `Series C note has high substance (length: ${content.length} chars >= 4000)`);
    assert(content.includes('## 1. Executive Summary'), 'Series C note has Section 1');
    assert(content.includes('## 2. Core Strategic & Architectural Concepts'), 'Series C note has Section 2');
    assert(content.includes('## 3. Dynamic Deliverables'), 'Series C note has Section 3');
    assert(content.includes('## 4. Actionable Applications for DHV Corp'), 'Series C note has Section 4');
    assert(content.includes('## 5. Recommended Prompt Updates'), 'Series C note has Section 5');
    assert(content.includes('AgentAngel.io'), 'Series C note references AgentAngel.io');
    assert(content.includes('Texas Insurance Code'), 'Series C note covers statutory compliance');
    assert(content.includes('Predictive Processing'), 'Series C note covers predictive processing');
    
    // Validate JSON footer
    const lines = content.trim().split('\n');
    const last3 = lines.slice(-3).join('\n');
    try {
        const jsonFooter = JSON.parse(last3.replace(/```json|```/g, '').trim());
        assert(jsonFooter.disposition === 'needs_jd', 'Series C JSON footer has valid disposition');
        assert(Array.isArray(jsonFooter.action_items) && jsonFooter.action_items.length >= 2, 'Series C JSON footer has action items');
        assert(typeof jsonFooter.video_logic === 'string' && jsonFooter.video_logic.length > 20, 'Series C JSON footer has video logic');
    } catch (err) {
        assert(false, 'Series C JSON footer failed to parse', err.message);
    }
}

// Test 4: Series B Knowledge Note
const seriesBNote = path.join(WORKTREE_ROOT, 'DHV CORP/Series_B/01_Strategy_Docs/brain/YT_SERIES_B_BiRBu5dS9KM.md');
assert(fs.existsSync(seriesBNote), 'Series B knowledge note exists');
if (fs.existsSync(seriesBNote)) {
    const content = fs.readFileSync(seriesBNote, 'utf8');
    assert(content.includes('status: active') && content.includes('scope: series_b'), 'Series B note has active frontmatter');
    assert(content.length >= 4000, `Series B note has high substance (length: ${content.length} chars >= 4000)`);
    assert(content.includes('## 1. Executive Summary'), 'Series B note has Section 1');
    assert(content.includes('## 2. Core Strategic Concepts'), 'Series B note has Section 2');
    assert(content.includes('## 3. Dynamic Deliverables'), 'Series B note has Section 3');
    assert(content.includes('## 4. Actionable Applications for DHV Corp'), 'Series B note has Section 4');
    assert(content.includes('## 5. Recommended Prompt Updates'), 'Series B note has Section 5');
    assert(content.includes('PMAction 7-Day Trust Re-Prediction Challenge') || content.includes('7-Day PMAction Trust Re-Prediction Challenge'), 'Series B note contains 7-day challenge');
    assert(content.includes('shame collapse') || content.includes('Shame Collapse'), 'Series B note addresses shame collapse mechanism');
    
    // Validate JSON footer
    const lines = content.trim().split('\n');
    const last3 = lines.slice(-3).join('\n');
    try {
        const jsonFooter = JSON.parse(last3.replace(/```json|```/g, '').trim());
        assert(jsonFooter.disposition === 'needs_jd', 'Series B JSON footer has valid disposition');
        assert(Array.isArray(jsonFooter.action_items) && jsonFooter.action_items.length >= 2, 'Series B JSON footer has action items');
        assert(typeof jsonFooter.video_logic === 'string' && jsonFooter.video_logic.length > 20, 'Series B JSON footer has video logic');
    } catch (err) {
        assert(false, 'Series B JSON footer failed to parse', err.message);
    }
}

// Test 5: Governance Orchestrator Implementation Brief
const briefFile = path.join(WORKTREE_ROOT, 'DHV CORP/Governance/OVERNIGHT_2026-07-17/briefs/orch/YT-SERIES-C-8B2A14A4_brief.md');
assert(fs.existsSync(briefFile), 'Orchestrator implementation brief exists');
if (fs.existsSync(briefFile)) {
    const content = fs.readFileSync(briefFile, 'utf8');
    assert(content.includes('YT-SERIES-C-8B2A14A4'), 'Brief references task ID');
    assert(content.includes('BiRBu5dS9KM'), 'Brief references video ID');
    assert(content.length >= 2000, `Brief has substantial detail (${content.length} chars >= 2000)`);
}

// Test 6: Ingestion Ledger (YOUTUBE_INGESTIONS.json)
const logFile = path.join(WORKTREE_ROOT, 'DHV CORP/Series_C/04_Infrastructure_Logs/Logs/YOUTUBE_INGESTIONS.json');
assert(fs.existsSync(logFile), 'YOUTUBE_INGESTIONS.json exists');
if (fs.existsSync(logFile)) {
    const logs = JSON.parse(fs.readFileSync(logFile, 'utf8'));
    const entry = logs.find(l => l.video_id === 'BiRBu5dS9KM');
    assert(!!entry, 'BiRBu5dS9KM found in YOUTUBE_INGESTIONS.json');
    assert(entry && entry.status === 'ok', 'BiRBu5dS9KM status is ok');
    assert(entry && entry.scope === 'series_c', 'BiRBu5dS9KM scope is series_c');
    assert(entry && entry.actionability === 'highly-actionable', 'BiRBu5dS9KM actionability is highly-actionable');
}

// Test 7: Action Items Hot Store (ACTION_ITEMS.jsonl)
const actionFile = path.join(WORKTREE_ROOT, 'DHV CORP/Series_C/04_Infrastructure_Logs/Logs/ACTION_ITEMS.jsonl');
assert(fs.existsSync(actionFile), 'ACTION_ITEMS.jsonl exists');
if (fs.existsSync(actionFile)) {
    const lines = fs.readFileSync(actionFile, 'utf8').split('\n').filter(Boolean);
    const parsedLines = lines.map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const item = parsedLines.find(l => l.video_id === 'BiRBu5dS9KM');
    assert(!!item, 'BiRBu5dS9KM found in ACTION_ITEMS.jsonl');
    assert(item && item.action_items && item.action_items.length >= 2, 'action_items array populated');
    assert(item && item.video_logic && item.video_logic.length > 20, 'video_logic summary populated');
}

console.log(`\nVerification complete: ${passCount} PASSED, ${failCount} FAILED.`);
if (failCount > 0) {
    process.exit(1);
} else {
    process.exit(0);
}
