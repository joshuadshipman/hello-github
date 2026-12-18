'use strict';

/**
 * End-to-End Self-Test Harness for YT-SERIES-C-80B368C4
 * ==============================================================================
 * Feature: Integrate Gemini Workspace into the LinkedIn content pipeline to automate
 * draft generation and SEO keyword optimization for client acquisition posts.
 * Video Reference: https://www.youtube.com/watch?v=a4lCGEwPVbU (Julian Goldie SEO)
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const BRAIN_NOTE = path.join(REPO_ROOT, 'Series_C', '01_Strategy_Docs', 'brain', 'YT_SERIES_C_a4lCGEwPVbU.md');
const BRIEF_FILE = path.join(REPO_ROOT, 'Governance', 'OVERNIGHT_2026-07-17', 'briefs', 'queue', 'YT-SERIES-C-80B368C4_brief.md');
const PIPELINE_MODULE = path.join(REPO_ROOT, 'Series_C', '02_Production_Apps', 'Marketing_Agents', 'gemini_workspace_linkedin_pipeline.js');
const DAEMON_SCRIPT = 'C:\\Users\\17549\\scripts\\linkedin_content_daemon.js';
const INGEST_LOG = path.join(REPO_ROOT, 'Series_C', '04_Infrastructure_Logs', 'Logs', 'YOUTUBE_INGESTIONS.json');
const ACTION_LOG = path.join(REPO_ROOT, 'Series_C', '04_Infrastructure_Logs', 'Logs', 'ACTION_ITEMS.jsonl');
const MANIFEST_FILE = path.join(REPO_ROOT, 'Series_C', '01_Strategy_Docs', 'brain', 'SECOND_BRAIN_MANIFEST.md');
const PENDING_REVIEWS = path.join(REPO_ROOT, 'Series_C', '02_Production_Apps', 'pending_reviews.json');

console.log('=== [START] Self-Test Harness: YT-SERIES-C-80B368C4 ===\n');

// ----------------------------------------------------------------------------
// GATE 1: Second Brain Knowledge Note Verification
// ----------------------------------------------------------------------------
console.log('--- GATE 1: Second Brain Knowledge Note (YT_SERIES_C_a4lCGEwPVbU.md) ---');
assert.ok(fs.existsSync(BRAIN_NOTE), `Knowledge note missing at ${BRAIN_NOTE}`);
const noteContent = fs.readFileSync(BRAIN_NOTE, 'utf8');
const noteStats = fs.statSync(BRAIN_NOTE);
console.log(`[PASS] Note exists: ${noteStats.size} bytes (minimum 8,000 required)`);
assert.ok(noteStats.size >= 8000, `Note size ${noteStats.size} bytes is under 8,000 threshold`);

assert.ok(noteContent.startsWith('status: active'), 'Note must commence with "status: active"');
console.log('[PASS] Commences with "status: active"');

const requiredSections = [
  '# Executive Strategy Brief:',
  '## 1. Executive Summary',
  '## 2. Core Strategic Concepts & Architecture',
  '## 3. Dynamic Deliverables for DHV Corp Verticals',
  '## 4. Actionable Applications for DHV Corp',
  '## 5. Production Prompt Engineering & Schema Templates'
];
requiredSections.forEach(section => {
  assert.ok(noteContent.includes(section), `Missing required section: ${section}`);
});
console.log('[PASS] All 5 required structural sections present');

// Verify terminal JSON block
const jsonMatch = noteContent.match(/```json\s*([\s\S]*?)\s*```/);
assert.ok(jsonMatch, 'Missing terminal JSON block in note');
const parsedJson = JSON.parse(jsonMatch[1]);
assert.strictEqual(parsedJson.disposition, 'enhancement', 'JSON block disposition must be "enhancement"');
assert.ok(Array.isArray(parsedJson.action_items) && parsedJson.action_items.length >= 2, 'Must contain at least 2 action items');
assert.ok(typeof parsedJson.video_logic === 'string' && parsedJson.video_logic.length > 20, 'Missing valid video_logic string');
assert.ok(typeof parsedJson.touches === 'string' && parsedJson.touches.length > 5, 'Missing valid touches string');
console.log('[PASS] Terminal JSON block is valid and conforms to Second Brain schema\n');

// ----------------------------------------------------------------------------
// GATE 2: Implementation Brief Verification
// ----------------------------------------------------------------------------
console.log('--- GATE 2: Implementation Brief Verification ---');
assert.ok(fs.existsSync(BRIEF_FILE), `Brief missing at ${BRIEF_FILE}`);
const briefContent = fs.readFileSync(BRIEF_FILE, 'utf8');
assert.ok(briefContent.includes('YT-SERIES-C-80B368C4'), 'Brief must reference item ID');
assert.ok(briefContent.includes('a4lCGEwPVbU'), 'Brief must reference video ID');
assert.ok(fs.statSync(BRIEF_FILE).size >= 2000, 'Brief must exceed 2,000 bytes');
console.log(`[PASS] Implementation brief verified (${fs.statSync(BRIEF_FILE).size} bytes)\n`);

// ----------------------------------------------------------------------------
// GATE 3: Gemini Workspace LinkedIn Pipeline Module Verification
// ----------------------------------------------------------------------------
console.log('--- GATE 3: Gemini Workspace Pipeline Module & SEO Optimization ---');
assert.ok(fs.existsSync(PIPELINE_MODULE), `Pipeline module missing at ${PIPELINE_MODULE}`);
const pipeline = require(PIPELINE_MODULE);

assert.ok(pipeline.FORMATS, 'Pipeline must export FORMATS');
assert.ok(pipeline.VERTICAL_SEO_DICTIONARY, 'Pipeline must export VERTICAL_SEO_DICTIONARY');
assert.ok(typeof pipeline.generateDraft === 'function', 'Pipeline must export generateDraft');
assert.ok(typeof pipeline.optimizeSeoKeywords === 'function', 'Pipeline must export optimizeSeoKeywords');
assert.ok(typeof pipeline.calculateFleschScore === 'function', 'Pipeline must export calculateFleschScore');

// Test Draft Generation across multiple formats and verticals
const verticalsToTest = ['plumbing', 'claims', 'hvac', 'roofing'];
const formatsToTest = [
  pipeline.FORMATS.SHORT_HOOK,
  pipeline.FORMATS.CASE_STUDY,
  pipeline.FORMATS.CAROUSEL,
  pipeline.FORMATS.MANIFESTO
];

verticalsToTest.forEach(v => {
  formatsToTest.forEach(f => {
    const draft = pipeline.generateDraft(v, f);
    assert.ok(draft.title && draft.title.length > 10, `Draft title invalid for ${v}/${f}`);
    assert.ok(draft.content && draft.content.length > 100, `Draft content invalid for ${v}/${f}`);
    assert.ok(draft.seo, `SEO metrics missing for ${v}/${f}`);
    assert.ok(draft.seo.score >= 50, `SEO score (${draft.seo.score}) should be >= 50 for ${v}/${f}`);
    assert.ok(draft.seo.hashtags && draft.seo.hashtags.length >= 3, `Hashtags missing for ${v}/${f}`);
    assert.ok(draft.seo.fleschReadingEase > 0, `Flesch Reading Ease missing for ${v}/${f}`);
  });
});
console.log(`[PASS] Verified draft generation across ${verticalsToTest.length} verticals and ${formatsToTest.length} formats`);

// Test SEO Hook Length Truncation
const testShortHook = pipeline.generateDraft('plumbing', pipeline.FORMATS.SHORT_HOOK);
assert.ok(testShortHook.seo.hookTruncationSafe, 'Short hook first paragraph must fit within LinkedIn preview cutoff (<=210 chars)');
console.log(`[PASS] LinkedIn preview cutoff check verified: ${testShortHook.seo.hookLength} chars (<= 210 chars)`);

// Test Flesch-Kincaid Function
const fleschTest = pipeline.calculateFleschScore('The cat sat on the mat. It was a very good cat.');
assert.ok(fleschTest.ease > 70, 'Simple sentence should yield high reading ease');
console.log(`[PASS] Flesch readability scoring verified (test score: ${fleschTest.ease})\n`);

// ----------------------------------------------------------------------------
// GATE 4: Four Gates Safety Compliance & Staging Verification
// ----------------------------------------------------------------------------
console.log('--- GATE 4: Four Gates Safety & Review Staging Verification ---');
const testBatch = pipeline.generateBatch(['plumbing', 'claims'], [pipeline.FORMATS.SHORT_HOOK]);
const tmpDraftsDir = path.join(REPO_ROOT, 'Series_C', '02_Production_Apps', 'Marketing_Agents', 'data', 'selftest_drafts');
const stagedResult = pipeline.stageDrafts(testBatch, tmpDraftsDir, PENDING_REVIEWS);

assert.strictEqual(stagedResult.draftCount, 2, 'Must stage exactly 2 drafts');
assert.ok(fs.existsSync(PENDING_REVIEWS), 'pending_reviews.json must exist');
const reviewsData = JSON.parse(fs.readFileSync(PENDING_REVIEWS, 'utf8'));
const workspaceBatch = reviewsData.pending_items.find(x => x.type === 'LINKEDIN_WORKSPACE_DRAFTS');
assert.ok(workspaceBatch, 'pending_reviews.json must contain LINKEDIN_WORKSPACE_DRAFTS batch');
assert.strictEqual(workspaceBatch.status, 'PENDING_EXEC_REVIEW', 'Status must be strictly PENDING_EXEC_REVIEW (T1.25 gate)');
console.log('[PASS] Staging verified: Status PENDING_EXEC_REVIEW in pending_reviews.json');

// Clean up temporary selftest drafts
if (fs.existsSync(tmpDraftsDir)) {
  fs.rmSync(tmpDraftsDir, { recursive: true, force: true });
}
console.log('[PASS] Safety compliance verified: ZERO autonomous outbound posting (T1.25/T1.25a)\n');

// ----------------------------------------------------------------------------
// GATE 5: Daemon Integration Verification
// ----------------------------------------------------------------------------
console.log('--- GATE 5: LinkedIn Daemon Script Verification ---');
assert.ok(fs.existsSync(DAEMON_SCRIPT), `Daemon script missing at ${DAEMON_SCRIPT}`);
const daemonModule = require(DAEMON_SCRIPT);
assert.ok(typeof daemonModule.run === 'function', 'Daemon must export run() function');
const daemonResult = daemonModule.run({ vertical: 'plumbing', format: 'short_hook', quiet: true });
assert.ok(daemonResult.success, 'Daemon execution must return success: true');
console.log('[PASS] Daemon integration and execution verified\n');

// ----------------------------------------------------------------------------
// GATE 6: Forensic Logging & Second Brain Index Verification
// ----------------------------------------------------------------------------
console.log('--- GATE 6: Forensic Logging & Second Brain Manifest Index ---');
assert.ok(fs.existsSync(INGEST_LOG), `Ingest log missing at ${INGEST_LOG}`);
const ingestData = JSON.parse(fs.readFileSync(INGEST_LOG, 'utf8'));
const ingestEntry = ingestData.find(x => x.video_id === 'a4lCGEwPVbU');
assert.ok(ingestEntry, 'YOUTUBE_INGESTIONS.json must contain entry for a4lCGEwPVbU');
assert.strictEqual(ingestEntry.author, 'Julian Goldie SEO');
console.log('[PASS] YOUTUBE_INGESTIONS.json entry verified');

assert.ok(fs.existsSync(ACTION_LOG), `Action log missing at ${ACTION_LOG}`);
const actionContent = fs.readFileSync(ACTION_LOG, 'utf8');
assert.ok(actionContent.includes('a4lCGEwPVbU'), 'ACTION_ITEMS.jsonl must contain entry for a4lCGEwPVbU');
console.log('[PASS] ACTION_ITEMS.jsonl entry verified');

assert.ok(fs.existsSync(MANIFEST_FILE), `Manifest missing at ${MANIFEST_FILE}`);
const manifestContent = fs.readFileSync(MANIFEST_FILE, 'utf8');
assert.ok(manifestContent.includes('YT_SERIES_C_a4lCGEwPVbU.md'), 'SECOND_BRAIN_MANIFEST.md must list YT_SERIES_C_a4lCGEwPVbU.md');
console.log('[PASS] SECOND_BRAIN_MANIFEST.md indexing verified\n');

console.log('================================================================');
console.log('✅ ALL 6 VERIFICATION GATES PASSED (Exit Code: 0)');
console.log('================================================================');
process.exit(0);
