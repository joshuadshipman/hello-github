#!/usr/bin/env node
// Mechanical gate for VOICE-DEFECT-42187817-DR-17: fails the build if
// claims_intake_engine.js regresses the summaryConfirm-before-close/photos
// invariant, or if the dedicated regression test stops passing.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

let failures = 0;
function check(label, ok) {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}`);
  if (!ok) failures++;
}

// Resilient path discovery for claims_intake_engine.js
const engineCandidates = [
  path.join(__dirname, 'claims_intake_engine.js'),
  path.join(__dirname, '..', 'claims_intake_engine.js'),
  path.join(__dirname, '..', '02_Production_Apps', 'claims_intake_engine.js'),
  path.join(__dirname, 'Series_C', '02_Production_Apps', 'claims_intake_engine.js'),
  path.join(__dirname, '..', '..', 'Series_C', '02_Production_Apps', 'claims_intake_engine.js')
];
let ENGINE_PATH = engineCandidates.find(p => fs.existsSync(p));
check('claims_intake_engine.js found on disk', !!ENGINE_PATH);

if (!ENGINE_PATH) {
  console.error('GATE FAILED: claims_intake_engine.js not found in candidate paths');
  process.exit(1);
}

// Resilient path discovery for _test_voice_defect_42187817_dr17.js
const testCandidates = [
  path.join(__dirname, '_test_voice_defect_42187817_dr17.js'),
  path.join(__dirname, 'tests', '_test_voice_defect_42187817_dr17.js'),
  path.join(__dirname, '..', '_test_voice_defect_42187817_dr17.js'),
  path.join(__dirname, '..', 'tests', '_test_voice_defect_42187817_dr17.js'),
  path.join(__dirname, '..', '..', 'Series_C', '02_Production_Apps', 'tests', '_test_voice_defect_42187817_dr17.js')
];
let TEST_PATH = testCandidates.find(p => fs.existsSync(p));
check('_test_voice_defect_42187817_dr17.js found on disk', !!TEST_PATH);

const src = fs.readFileSync(ENGINE_PATH, 'utf8');

const flowBlockMatch = src.match(/LOSS_TYPE_FLOWS\s*=\s*\{([\s\S]*?)\n\};/);
check('LOSS_TYPE_FLOWS block found', !!flowBlockMatch);
if (flowBlockMatch) {
  const flowLines = flowBlockMatch[1]
    .split('\n')
    .filter(l => /:\s*\[/.test(l));
  check('LOSS_TYPE_FLOWS has at least one loss-type flow', flowLines.length > 0);
  for (const line of flowLines) {
    const name = (line.match(/^\s*([A-Za-z_]+)\s*:/) || [])[1] || '(unknown)';
    const hasSummaryConfirm = /'summaryConfirm'/.test(line);
    check(`flow "${name}" includes summaryConfirm`, hasSummaryConfirm);
    if (hasSummaryConfirm) {
      const orderOk = /'summaryConfirm'\s*,\s*'photos'/.test(line);
      check(`flow "${name}" asks summaryConfirm immediately before photos`, orderOk);
    }
  }
}

const genericFlowMatch = src.match(/GENERIC_FLOW\s*=\s*\[([^\]]*)\]/);
check('GENERIC_FLOW found', !!genericFlowMatch);
if (genericFlowMatch) {
  check('GENERIC_FLOW includes summaryConfirm before photos',
    /'summaryConfirm'\s*,\s*'photos'/.test(genericFlowMatch[1]));
}

check('needsSummaryConfirm() gate present', /needsSummaryConfirm\s*\(session\)\s*\{/.test(src));
check('buildSummaryConfirmVars() present', /buildSummaryConfirmVars\s*\(session,\s*lang\)\s*\{/.test(src));
check('summaryConfirmed flag is settable', /session\.summaryConfirmed\s*=\s*true/.test(src));

// L10N verification
check('qSummaryConfirm prompt defined in L10N table', /qSummaryConfirm:\s*`/.test(src));

let testOut = '';
let testOk = false;
if (TEST_PATH) {
  try {
    testOut = execFileSync(process.execPath, [TEST_PATH], {
      encoding: 'utf8',
      cwd: path.dirname(TEST_PATH),
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 15000
    });
    testOk = /All \d+ assertions PASSED\. exit=0/.test(testOut);
  } catch (e) {
    testOut = (e.stdout || '') + (e.stderr || String(e));
    testOk = false;
  }
}
check('_test_voice_defect_42187817_dr17.js passes end to end', testOk);
if (!testOk && testOut) console.log(testOut);

console.log(`\n${failures === 0 ? 'GATE PASSED' : `GATE FAILED (${failures} check(s))`}: exit=${failures === 0 ? 0 : 1}`);
process.exit(failures === 0 ? 0 : 1);
