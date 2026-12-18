// VOICE-DEFECT-42187817-DR-17 — r3 mechanical verification gate.
//
// Confirms the summaryConfirm-before-close/photo-dispatch fix (committed uncredited as
// 1c390b1f50d634faf5b3c2a4b462dbb8742ce2ed and its lane/claude2 follow-ups) is present in
// THIS branch's claims_intake_engine.js and that the targeted regression suite passes.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

let enginePath = path.join(__dirname, 'claims_intake_engine.js');
if (!fs.existsSync(enginePath)) {
  const parentCandidate = path.join(__dirname, '..', 'claims_intake_engine.js');
  if (fs.existsSync(parentCandidate)) {
    enginePath = parentCandidate;
  }
}

let engineSrc = '';
let fail = false;

try {
  engineSrc = fs.readFileSync(enginePath, 'utf8');
} catch (err) {
  console.log('FAIL: could not read engine source: ' + err.message);
  fail = true;
}

const FLOWS = ['collision', 'hail', 'theft', 'flood', 'glass', 'vandalism', 'fire', 'fallingobject', 'towing_roadside'];

for (const flow of FLOWS) {
  const re = new RegExp(flow + ':\\s*\\[[^\\]]*\\bsummaryConfirm\\b[^\\]]*\\bphotos\\b');
  if (!re.test(engineSrc)) {
    console.log(`FAIL: flow "${flow}" does not gate summaryConfirm before photos`);
    fail = true;
  } else {
    console.log(`PASS: flow "${flow}" gates summaryConfirm before photos`);
  }
}

if (!/GENERIC_FLOW\s*=\s*\[[^\]]*\bsummaryConfirm\b[^\]]*\bphotos\b/.test(engineSrc)) {
  console.log('FAIL: GENERIC_FLOW does not gate summaryConfirm before photos');
  fail = true;
} else {
  console.log('PASS: GENERIC_FLOW gates summaryConfirm before photos');
}

if (!/needsSummaryConfirm\s*\(/.test(engineSrc) || !/buildSummaryConfirmVars\s*\(/.test(engineSrc)) {
  console.log('FAIL: needsSummaryConfirm/buildSummaryConfirmVars helpers missing');
  fail = true;
} else {
  console.log('PASS: needsSummaryConfirm/buildSummaryConfirmVars helpers present');
}

try {
  const out = execFileSync(process.execPath, [path.join(__dirname, '_test_voice_defect_42187817_dr17.js')], { encoding: 'utf8' });
  if (!/All 13 assertions PASSED\. exit=0/.test(out)) {
    console.log('FAIL: regression suite did not report all-pass');
    fail = true;
  } else {
    console.log('PASS: _test_voice_defect_42187817_dr17.js -> All 13 assertions PASSED. exit=0');
  }
} catch (e) {
  console.log('FAIL: regression suite threw/exited non-zero: ' + e.message);
  fail = true;
}

if (fail) {
  console.log('RESULT=FAIL');
  process.exit(1);
} else {
  console.log('RESULT=PASS');
  process.exit(0);
}
