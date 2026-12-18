#!/usr/bin/env node
/**
 * Test Suite: YT-SERIES-C-7DDA9BF2 Ingestion & Production Verification
 * ==============================================================================
 * Verifies end-to-end:
 * 1. Transcript extraction integrity (VOqD76lXteU).
 * 2. Second Brain Knowledge Note structure, sections, and metadata compliance.
 * 3. Source context classification in source_context_registry.json.
 * 4. SMB AI Workflow & Outcome Audit Engine execution & ROI math.
 * 5. Infrastructure log entry and action item ledger consistency.
 * ==============================================================================
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const DHV_ROOT = path.resolve(__dirname, '../..');
const NOTE_PATH = path.join(DHV_ROOT, 'Series_C/01_Strategy_Docs/brain/YT_SERIES_C_VOqD76lXteU.md');
const REGISTRY_PATH = path.join(DHV_ROOT, 'Series_C/02_Production_Apps/Agents/03_Ingestion_Daemons/source_context_registry.json');
const AUDIT_ENGINE_PATH = path.join(DHV_ROOT, 'Series_C/02_Production_Apps/smb_ai_audit_engine.js');
const INGESTIONS_LOG = path.join(DHV_ROOT, 'Series_C/04_Infrastructure_Logs/Logs/YOUTUBE_INGESTIONS.json');
const ACTION_ITEMS_LOG = path.join(DHV_ROOT, 'Series_C/04_Infrastructure_Logs/Logs/ACTION_ITEMS.jsonl');

let testsPassed = 0;
let testsTotal = 0;

function assert(condition, message) {
    testsTotal++;
    if (condition) {
        testsPassed++;
        console.log(`  ✓ [PASS] ${message}`);
    } else {
        console.error(`  ✗ [FAIL] ${message}`);
    }
}

console.log('======================================================================');
console.log('🧪 VERIFYING YT-SERIES-C-7DDA9BF2 INGESTION & PRODUCTION CAPABILITY');
console.log('======================================================================\n');

// Test 1: Verify Knowledge Note exists and is non-empty
assert(fs.existsSync(NOTE_PATH), `Knowledge note exists at ${path.basename(NOTE_PATH)}`);
const noteContent = fs.readFileSync(NOTE_PATH, 'utf8');
assert(noteContent.length > 2000, `Knowledge note has substantive length (${noteContent.length} bytes)`);

// Test 2: Verify Second Brain line 1 header compliance
const lines = noteContent.split(/\r?\n/);
assert(lines[0].trim() === 'status: active', 'Line 1 is exactly "status: active" (Second Brain indexing contract)');

// Test 3: Verify required strategic sections exist
const requiredSections = [
    '# Executive Strategy Brief',
    '## 1. Executive Summary',
    '## 2. Core Strategic Concepts',
    '## 3. Dynamic Deliverables',
    '## 4. Actionable Applications for DHV Corp',
    '## 5. Recommended Prompt Updates'
];
for (const sec of requiredSections) {
    assert(noteContent.includes(sec), `Brief contains mandatory section "${sec}"`);
}

// Test 4: Verify 10 AI skills are addressed in concepts
const keyConcepts = [
    'Sell Outcomes, Not AI Access',
    'SMB Implementation Bridge',
    'Domain-Specific AI Operating Systems',
    'One-Person Enterprise Architecture',
    'Productizing Professional Services',
    'Implementation Arbitrage',
    'Anti-Wrapper Doctrine',
    'Asymmetric Leverage',
    'Selling Trust',
    'Picks and Shovels'
];
let foundConcepts = 0;
for (const kc of keyConcepts) {
    if (noteContent.toLowerCase().includes(kc.toLowerCase())) {
        foundConcepts++;
    }
}
assert(foundConcepts >= 8, `Brief covers core concepts (found ${foundConcepts}/${keyConcepts.length})`);

// Test 5: Verify JSON action block at bottom of brief
const jsonMatch = noteContent.match(/```json\s*([\s\S]*?)\s*```/);
assert(jsonMatch !== null, 'Brief includes fenced JSON action block');
if (jsonMatch) {
    try {
        const actionBlock = JSON.parse(jsonMatch[1]);
        assert(actionBlock.disposition === 'enhancement', 'JSON disposition is "enhancement"');
        assert(Array.isArray(actionBlock.action_items) && actionBlock.action_items.length >= 3, 'JSON action_items array contains ≥3 items');
        assert(typeof actionBlock.video_logic === 'string' && actionBlock.video_logic.length > 20, 'JSON video_logic is substantive');
        assert(typeof actionBlock.touches === 'string' && actionBlock.touches.includes('Series C'), 'JSON touches correctly targets Series C');
    } catch (e) {
        assert(false, `JSON block parsing error: ${e.message}`);
    }
}

// Test 6: Verify Source Context Registry entry
assert(fs.existsSync(REGISTRY_PATH), 'source_context_registry.json exists');
const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
const arlanRule = registry.sources.find(s => s.match.includes('arlan hamilton'));
assert(arlanRule !== undefined, 'Arlan Hamilton registered in source_context_registry.json');
assert(arlanRule?.target_scope === 'series_c', 'Arlan Hamilton correctly mapped to target_scope "series_c"');
assert(arlanRule?.product === 'AgentAngel', 'Arlan Hamilton mapped to product "AgentAngel"');

// Test 7: Verify smb_ai_audit_engine.js execution
assert(fs.existsSync(AUDIT_ENGINE_PATH), 'smb_ai_audit_engine.js exists in Series_C production apps');
const { runSmbAudit, renderMarkdownReport, VERTICAL_BENCHMARKS } = require(AUDIT_ENGINE_PATH);

const plumbingAudit = runSmbAudit({ vertical: 'emergency_plumbing' });
assert(plumbingAudit.solutionBlueprint.monthlyRescuedOutcomes > 0, 'Audit calculates positive monthly rescued outcomes');
assert(plumbingAudit.solutionBlueprint.annualNetProfitIncreaseUSD > 50000, `Audit projects substantial annual net gain ($${plumbingAudit.solutionBlueprint.annualNetProfitIncreaseUSD.toLocaleString()})`);
assert(plumbingAudit.recommendedAddOns.length === 3, 'Audit recommends 3 Series D add-on modules');

const legalAudit = runSmbAudit({ vertical: 'personal_injury_law' });
assert(legalAudit.vertical.name === 'Personal Injury Law', 'Vertical benchmark resolution works correctly');
assert(legalAudit.solutionBlueprint.monthlyRescuedRevenueUSD > 20000, `Personal Injury rescues high-ticket value ($${legalAudit.solutionBlueprint.monthlyRescuedRevenueUSD.toLocaleString()}/mo)`);

const mdReport = renderMarkdownReport(legalAudit);
assert(mdReport.includes('Personal Injury Law') && mdReport.includes('Executive AI Diagnostic Audit'), 'Markdown audit report renders correctly');

// Test 8: Verify transcript extractor execution
const extractorPath = path.join(DHV_ROOT, 'Series_C/02_Production_Apps/Agents/03_Ingestion_Daemons/get_youtube_transcript.py');
assert(fs.existsSync(extractorPath), 'get_youtube_transcript.py exists');
try {
    const rawOut = execSync(`python "${extractorPath}" VOqD76lXteU`, { encoding: 'utf8', timeout: 20000 });
    const parsed = JSON.parse(rawOut);
    assert(parsed.status === 'success', 'get_youtube_transcript.py returns status: success for VOqD76lXteU');
    assert(parsed.transcript && parsed.transcript.length > 5000, `Extracted full transcript (${parsed.transcript?.length} chars)`);
} catch (e) {
    assert(false, `Extractor test execution failed: ${e.message}`);
}

console.log('\n======================================================================');
console.log(`RESULTS: ${testsPassed}/${testsTotal} tests passed.`);
console.log('======================================================================\n');

if (testsPassed === testsTotal) {
    process.exit(0);
} else {
    process.exit(1);
}
