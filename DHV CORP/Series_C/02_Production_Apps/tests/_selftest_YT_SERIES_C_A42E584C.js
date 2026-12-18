'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '../..');

console.log('=== RUNNING SELF-TEST FOR YT-SERIES-C-A42E584C ===');

// Check 1: Knowledge note exists and has substance
const notePath = path.join(rootDir, 'Series_C/01_Strategy_Docs/brain/YT_SERIES_C_0DotT09Tf0I.md');
if (!fs.existsSync(notePath)) {
  throw new Error(`FAIL: Note does not exist at ${notePath}`);
}
const noteStat = fs.statSync(notePath);
if (noteStat.size < 8000) {
  throw new Error(`FAIL: Note size ${noteStat.size} bytes is below 8000 bytes threshold`);
}
const noteContent = fs.readFileSync(notePath, 'utf8');
if (!noteContent.startsWith('status: active')) {
  throw new Error('FAIL: Note missing "status: active" header on line 1');
}
const requiredSections = [
  '# Executive Strategy Brief:',
  '## 1. Executive Summary',
  '## 2. Core Strategic Concepts',
  '## 3. Dynamic Deliverables',
  '## 4. Actionable Applications',
  '## 5. Recommended Prompt Updates'
];
for (const s of requiredSections) {
  if (!noteContent.includes(s)) {
    throw new Error(`FAIL: Note missing required section: "${s}"`);
  }
}
const jsonBlocks = [...noteContent.matchAll(/```json\s*([\s\S]*?)```/g)];
if (!jsonBlocks.length) {
  throw new Error('FAIL: Note missing JSON disposition footer');
}
const lastJsonBlock = jsonBlocks[jsonBlocks.length - 1];
const parsedJson = JSON.parse(lastJsonBlock[1].trim());
if (!parsedJson.disposition || !parsedJson.action_items || !parsedJson.video_logic || !parsedJson.touches) {
  throw new Error('FAIL: Note JSON footer missing required fields');
}
console.log(`[PASS] Check 1: Second Brain knowledge note verified (${noteStat.size} bytes, valid sections, valid JSON footer).`);

// Check 2: YOUTUBE_INGESTIONS.json contains 0DotT09Tf0I
const ingestLogPath = path.join(rootDir, 'Series_C/04_Infrastructure_Logs/Logs/YOUTUBE_INGESTIONS.json');
if (!fs.existsSync(ingestLogPath)) {
  throw new Error(`FAIL: Ingestions log missing at ${ingestLogPath}`);
}
const ingestions = JSON.parse(fs.readFileSync(ingestLogPath, 'utf8'));
const entry = ingestions.find(i => i.video_id === '0DotT09Tf0I');
if (!entry) {
  throw new Error('FAIL: YOUTUBE_INGESTIONS.json does not contain 0DotT09Tf0I entry');
}
if (entry.status !== 'ok' || entry.scope !== 'series_c') {
  throw new Error(`FAIL: Ingestion entry invalid: status=${entry.status}, scope=${entry.scope}`);
}
console.log('[PASS] Check 2: YOUTUBE_INGESTIONS.json verified with valid entry for 0DotT09Tf0I.');

// Check 3: ACTION_ITEMS.jsonl contains 0DotT09Tf0I
const actionItemsPath = path.join(rootDir, 'Series_C/04_Infrastructure_Logs/Logs/ACTION_ITEMS.jsonl');
if (!fs.existsSync(actionItemsPath)) {
  throw new Error(`FAIL: ACTION_ITEMS.jsonl missing at ${actionItemsPath}`);
}
const actionLines = fs.readFileSync(actionItemsPath, 'utf8').split('\n').filter(Boolean);
const foundAction = actionLines.some(l => {
  try {
    const obj = JSON.parse(l);
    return obj.video_id === '0DotT09Tf0I';
  } catch {
    return false;
  }
});
if (!foundAction) {
  throw new Error('FAIL: ACTION_ITEMS.jsonl does not contain record for 0DotT09Tf0I');
}
console.log('[PASS] Check 3: ACTION_ITEMS.jsonl contains active record for 0DotT09Tf0I.');

// Check 4: Brief file exists
const briefPath = path.join(rootDir, 'Governance/OVERNIGHT_2026-07-17/briefs/queue/YT-SERIES-C-A42E584C_brief.md');
if (!fs.existsSync(briefPath)) {
  throw new Error(`FAIL: Brief file missing at ${briefPath}`);
}
const briefStat = fs.statSync(briefPath);
if (briefStat.size < 1500) {
  throw new Error(`FAIL: Brief file size ${briefStat.size} bytes below 1500 bytes threshold`);
}
console.log(`[PASS] Check 4: Implementation brief verified (${briefStat.size} bytes).`);

// Check 5: source_context_registry.json contains Dream Labs AI entry
const registryPath = path.join(rootDir, 'Series_C/02_Production_Apps/Agents/03_Ingestion_Daemons/source_context_registry.json');
if (!fs.existsSync(registryPath)) {
  throw new Error(`FAIL: source_context_registry.json missing at ${registryPath}`);
}
const registryContent = fs.readFileSync(registryPath, 'utf8');
if (!registryContent.includes('dream labs ai')) {
  throw new Error('FAIL: source_context_registry.json missing "dream labs ai" entry');
}
console.log('[PASS] Check 5: source_context_registry.json contains Dream Labs AI.');

// Check 6: SECOND_BRAIN_MANIFEST.md references the note
const manifestPath = path.join(rootDir, 'Series_C/01_Strategy_Docs/brain/SECOND_BRAIN_MANIFEST.md');
if (!fs.existsSync(manifestPath)) {
  throw new Error(`FAIL: Manifest missing at ${manifestPath}`);
}
const manifestContent = fs.readFileSync(manifestPath, 'utf8');
if (!manifestContent.includes('YT_SERIES_C_0DotT09Tf0I.md')) {
  throw new Error('FAIL: SECOND_BRAIN_MANIFEST.md does not reference YT_SERIES_C_0DotT09Tf0I.md');
}
console.log('[PASS] Check 6: SECOND_BRAIN_MANIFEST.md references YT_SERIES_C_0DotT09Tf0I.md.');

// Check 7: Retrieval query via brain_index.js
const queryOutput = execSync('node C:/Users/17549/scripts/brain_index.js --find "Alex Hormozi"', {
  encoding: 'utf8',
  timeout: 15000
});
if (!queryOutput.includes('YT_SERIES_C_0DotT09Tf0I.md') && !queryOutput.includes('0DotT09Tf0I')) {
  throw new Error(`FAIL: brain_index.js query did not return new note:\n${queryOutput}`);
}
console.log('[PASS] Check 7: brain_index.js query verified successfully.');

console.log('=== ALL 7 CHECKS PASSED: PRODUCTION QUALITY CONFIRMED ===');
process.exit(0);
