#!/usr/bin/env node
// Consolidated mechanical gate for CHAT-SYNC-11CA6633-2ND-CALL-SET-PARSING-01:
// runs the zero-error parsing gate and its negative control as one command and
// exits non-zero unless both report exit 0.
const { spawnSync } = require('child_process');
const path = require('path');

const scripts = [
  'verify_parsing_gate.js',
  'verify_parsing_gate_negative_control.js',
  'known_gap_parkinglot_losstype.js',
];
let allPassed = true;

for (const script of scripts) {
  const full = path.join(__dirname, script);
  console.log(`\n--- running ${script} ---`);
  const res = spawnSync(process.execPath, [full], { stdio: 'inherit' });
  if (res.status !== 0) {
    allPassed = false;
    console.error(`[FAIL] ${script} exited ${res.status}`);
  }
}

console.log('\n=== run_all_gates.js summary ===');
console.log(allPassed ? 'ALL GATES PASSED (exit=0)' : 'GATE FAILURE DETECTED (exit=1)');
process.exit(allPassed ? 0 : 1);
