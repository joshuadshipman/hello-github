#!/usr/bin/env node
/**
 * Test Suite: YT-SERIES-C-B5F20BBE Ingestion & Client Acquisition Trust Audit
 * ============================================================================
 * Verifies end-to-end delivery of the YouTube ingestion, copy audit engine,
 * strategy briefs, governance documentation, and copy sanitization.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const WORKTREE_ROOT = path.resolve(__dirname, '../../..');

let passCount = 0;
let failCount = 0;

function assert(condition, testName, detail = '') {
    if (condition) {
        console.log(`[PASS] ${testName}`);
        passCount++;
    } else {
        console.error(`[FAIL] ${testName}: ${detail}`);
        failCount++;
    }
}

console.log('=== RUNNING VERIFICATION SUITE: YT-SERIES-C-B5F20BBE ===\n');

// Test 1: Python Transcript Extractor
const transcriptScript = path.join(WORKTREE_ROOT, 'DHV CORP/Series_C/02_Production_Apps/Agents/03_Ingestion_Daemons/get_youtube_transcript.py');
assert(fs.existsSync(transcriptScript), 'get_youtube_transcript.py exists in worktree');
try {
    const pyOutput = execSync(`python "${transcriptScript}" "h9QAv_9A5iE"`, { encoding: 'utf8', timeout: 25000 });
    const parsed = JSON.parse(pyOutput.trim());
    assert(parsed.status === 'success' && parsed.video_id === 'h9QAv_9A5iE', 'get_youtube_transcript.py extracts transcript', `status=${parsed.status}`);
    assert(parsed.transcript.length > 900, `Transcript length is substantive (${parsed.transcript.length} chars > 900)`);
    assert(
        parsed.transcript.includes('type of person') &&
        parsed.transcript.includes('asleep at the wheel') &&
        parsed.transcript.includes('trade comfort') &&
        parsed.transcript.includes('alignment'),
        'Transcript contains expected cult mechanics and trust keywords'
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

// Test 3: Client Acquisition Trust Auditor Engine
const auditorScript = path.join(WORKTREE_ROOT, 'DHV CORP/Series_C/02_Production_Apps/Marketing_Agents/client_acquisition_trust_auditor.js');
assert(fs.existsSync(auditorScript), 'client_acquisition_trust_auditor.js exists');
try {
    const auditor = require(auditorScript);
    assert(typeof auditor.auditText === 'function', 'Auditor exports auditText');
    assert(typeof auditor.auditFile === 'function', 'Auditor exports auditFile');
    assert(typeof auditor.auditDirectory === 'function', 'Auditor exports auditDirectory');
    assert(typeof auditor.runSelfTest === 'function', 'Auditor exports runSelfTest');
    assert(auditor.runSelfTest() === true, 'Auditor self-test passes successfully');

    // Test specific manipulative pattern detection
    const testSample = "Most people are asleep at the wheel, but you are a rare visionary in the top 1% of contractors.";
    const auditRes = auditor.auditText(testSample, 'test');
    assert(auditRes.violationCount >= 2, 'Auditor correctly flags multiple cult-like trust patterns in test sample');
    assert(auditRes.authenticityScore < 100, 'Auditor penalizes manipulative copy score');
} catch (e) {
    assert(false, 'client_acquisition_trust_auditor failed test', e.message);
}

// Test 4: Copy Remediation in leads.json and voice_webhook_server.js
const leadsPath = path.join(WORKTREE_ROOT, 'DHV CORP/Series_C/02_Production_Apps/outreach_queue/leads.json');
assert(fs.existsSync(leadsPath), 'leads.json exists in outreach queue');
if (fs.existsSync(leadsPath)) {
    const auditor = require(auditorScript);
    const leadsRes = auditor.auditFile(leadsPath);
    assert(leadsRes.isCompliant && leadsRes.violationCount === 0, 'leads.json has 0 trust violations after remediation');
}

const voiceServerPath = path.join(WORKTREE_ROOT, 'DHV CORP/Series_C/02_Production_Apps/voice_webhook_server.js');
assert(fs.existsSync(voiceServerPath), 'voice_webhook_server.js exists');
if (fs.existsSync(voiceServerPath)) {
    const content = fs.readFileSync(voiceServerPath, 'utf8');
    assert(!content.includes('Last-Chance Free Pilot Allocation Expiration Alert'), 'voice_webhook_server.js has no false urgency alerts');
    assert(content.includes('Technical Milestone Review: Pilot Scope & ACORD 108 XML Telemetry'), 'voice_webhook_server.js contains transparent technical review title');
    try {
        execSync(`node -c "${voiceServerPath}"`, { encoding: 'utf8' });
        assert(true, 'voice_webhook_server.js syntax verification passes (node -c)');
    } catch (syntaxErr) {
        assert(false, 'voice_webhook_server.js syntax error', syntaxErr.message);
    }
}

// Test 5: Series C Second Brain Knowledge Note
const seriesCNote = path.join(WORKTREE_ROOT, 'DHV CORP/Series_C/01_Strategy_Docs/brain/YT_SERIES_C_h9QAv_9A5iE.md');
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
    assert(content.includes('Texas Insurance Code'), 'Series C note covers statutory compliance (§541/§542)');
    assert(content.includes('Transparent Value Propositions') || content.includes('transparent value proposition'), 'Series C note covers transparent value propositions');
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

// Test 6: Series B Second Brain Knowledge Note
const seriesBNote = path.join(WORKTREE_ROOT, 'DHV CORP/Series_B/01_Strategy_Docs/brain/YT_SERIES_B_h9QAv_9A5iE.md');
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

// Test 7: Governance Orchestrator Implementation Brief
const briefFile = path.join(WORKTREE_ROOT, 'DHV CORP/Governance/OVERNIGHT_2026-07-17/briefs/orch/YT-SERIES-C-B5F20BBE_brief.md');
assert(fs.existsSync(briefFile), 'Orchestrator implementation brief exists');
if (fs.existsSync(briefFile)) {
    const content = fs.readFileSync(briefFile, 'utf8');
    assert(content.includes('YT-SERIES-C-B5F20BBE'), 'Brief references task ID');
    assert(content.includes('h9QAv_9A5iE'), 'Brief references video ID');
    assert(content.length >= 2000, `Brief has substantial detail (${content.length} chars >= 2000)`);
}

// Test 8: Audit Report
const reportFile = path.join(WORKTREE_ROOT, 'DHV CORP/Series_C/01_Strategy_Docs/CLIENT_ACQUISITION_TRUST_AUDIT_REPORT.md');
assert(fs.existsSync(reportFile), 'CLIENT_ACQUISITION_TRUST_AUDIT_REPORT.md exists');
if (fs.existsSync(reportFile)) {
    const content = fs.readFileSync(reportFile, 'utf8');
    assert(content.includes('100/100'), 'Audit report certifies 100/100 score');
    assert(content.length >= 1500, `Audit report is substantive (${content.length} chars >= 1500)`);
}

// Test 9: Ingestion Ledgers (YOUTUBE_INGESTIONS.json & ACTION_ITEMS.jsonl)
const logFile = path.join(WORKTREE_ROOT, 'DHV CORP/Series_C/04_Infrastructure_Logs/Logs/YOUTUBE_INGESTIONS.json');
assert(fs.existsSync(logFile), 'YOUTUBE_INGESTIONS.json exists');
if (fs.existsSync(logFile)) {
    const logs = JSON.parse(fs.readFileSync(logFile, 'utf8'));
    const entry = logs.find(l => l.video_id === 'h9QAv_9A5iE');
    assert(!!entry, 'h9QAv_9A5iE found in YOUTUBE_INGESTIONS.json');
    assert(entry && entry.status === 'ok', 'h9QAv_9A5iE status is ok');
    assert(entry && entry.scope === 'series_c', 'h9QAv_9A5iE scope is series_c');
    assert(entry && entry.actionability === 'highly-actionable', 'h9QAv_9A5iE actionability is highly-actionable');
}

const actionFile = path.join(WORKTREE_ROOT, 'DHV CORP/Series_C/04_Infrastructure_Logs/Logs/ACTION_ITEMS.jsonl');
assert(fs.existsSync(actionFile), 'ACTION_ITEMS.jsonl exists');
if (fs.existsSync(actionFile)) {
    const lines = fs.readFileSync(actionFile, 'utf8').split('\n').filter(Boolean);
    const parsedLines = lines.map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const item = parsedLines.find(l => l.video_id === 'h9QAv_9A5iE');
    assert(!!item, 'h9QAv_9A5iE found in ACTION_ITEMS.jsonl');
    assert(item && item.action_items && item.action_items.length >= 2, 'action_items array populated');
    assert(item && item.video_logic && item.video_logic.length > 20, 'video_logic summary populated');
}

console.log(`\nVerification complete: ${passCount} PASSED, ${failCount} FAILED.`);
if (failCount > 0) {
    process.exit(1);
} else {
    process.exit(0);
}
