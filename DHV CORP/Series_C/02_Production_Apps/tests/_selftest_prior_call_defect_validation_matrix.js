#!/usr/bin/env node
// Self-test for prior_call_defect_validation_matrix.js (CHAT-SYNC-A1180EB6-2NDLISTENER-300CALL-WEBCHAT-01 part 2).
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const scriptPath = path.join(__dirname, 'prior_call_defect_validation_matrix.js');
const reportPath = path.join(__dirname, 'prior_call_defect_validation_matrix_report.json');

let pass = 0, fail = 0;
function check(label, cond) {
  if (cond) { console.log(`  PASS: ${label}`); pass++; }
  else { console.log(`  FAIL: ${label}`); fail++; }
}

const out = execFileSync('node', [scriptPath], { encoding: 'utf8' });
check('script runs and prints scan summary', /Scanned \d+ VOICE-DEFECT verification files/.test(out));
check('script reports the 7-bot matrix (all Demo/Purchased verticals)', out.includes('PLUMBING, HVAC, ROOFING, ELECTRICAL, DENTAL, LEGAL_PI, CLAIMS'));

check('report JSON was written', fs.existsSync(reportPath));
const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
check('report has >0 defect verification files scanned', report.defectVerificationFilesScanned > 0);
check('report has >0 defects with checkable markers', report.defectsWithMarkers > 0);
check('matrix has one row per defect', report.matrix.length === report.defectsWithMarkers);
check('every matrix row has all 7 bot columns', report.matrix.every(r => Object.keys(r.bots).length === 7));

const dr17Row = report.matrix.find(r => r.markers.includes('summaryConfirm'));
check('DR-17 summaryConfirm marker row exists and is PASS across bots (fix still present)',
  !!dr17Row && Object.values(dr17Row.bots).every(v => v === 'PASS'));

console.log(`\n${pass} passed, ${fail} failed. exit=${fail > 0 ? 1 : 0}`);
process.exit(fail > 0 ? 1 : 0);
