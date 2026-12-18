#!/usr/bin/env node
// CHAT-SYNC-11CA6633-2ND-CALL-SET-PARSING-01 — Main-checkout drift detector.
//
// Root cause of the repeat FALSE-GREEN/CLOSED loop on this item (80+ prior
// closures): validate_specialist.js's G29 check hard-codes the path
//   C:\Users\17549\antigravity\DHV CORP\...\fnol_holdout_set_02\verify_parsing_gate.js
// which is the SHARED MAIN CHECKOUT, not any lane worktree. Every lane fixes
// CALL_SET_02.json / verify_parsing_gate.js inside its own worktree, commits,
// and reports green there (as run_all_gates.js in this directory does) — but
// since lane branches are never merged into that main checkout path by this
// process, G29 keeps grading the same stale pre-fix copy and keeps failing,
// so the next lane picks the row back up and repeats the cycle.
//
// This script makes that drift mechanically visible instead of silently
// re-discovered by hand each time: it diffs this worktree's call set + gate
// script against whatever currently sits at the main-checkout path (read-only
// — this never writes to the main checkout, per lane rules) and reports
// exactly which files differ and why G29 cannot pass from a lane branch.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const PAIRS = [
  ['CALL_SET_02.json', 'CALL_SET_02.json'],
  ['verify_parsing_gate.js', 'verify_parsing_gate.js'],
];

const MAIN_CHECKOUT_DIR = 'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\02_Production_Apps\\fnol_holdout_set_02';

function readOrNull(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return null; }
}

let drift = false;
console.log('=== CHAT-SYNC-11CA6633-2ND-CALL-SET-PARSING-01 :: Main-Checkout Sync Diagnostic ===');
console.log(`Lane worktree dir : ${__dirname}`);
console.log(`Main checkout dir : ${MAIN_CHECKOUT_DIR} (read-only reference, never written by this script)`);

for (const [laneName, mainName] of PAIRS) {
  const laneContent = readOrNull(path.join(__dirname, laneName));
  const mainPath = path.join(MAIN_CHECKOUT_DIR, mainName);
  const mainContent = readOrNull(mainPath);

  if (mainContent === null) {
    console.log(`  [SKIP] ${laneName}: main checkout copy not found at ${mainPath} (cannot compare)`);
    continue;
  }
  if (laneContent === mainContent) {
    console.log(`  [SYNCED] ${laneName}: identical to main checkout copy`);
  } else {
    drift = true;
    console.log(`  [DRIFT]  ${laneName}: differs from main checkout copy (${mainPath})`);
    console.log(`           lane size=${laneContent ? laneContent.length : 0}B, main size=${mainContent.length}B`);
  }
}

if (drift) {
  console.log('\nDIAGNOSTIC RESULT: DRIFT DETECTED.');
  console.log('This explains any G29-2ND-HOLDOUT-ZERO-ERROR-PARSING-GATE failure seen when running');
  console.log('validate_specialist.js from this lane: that gate reads the main-checkout path above,');
  console.log('not this worktree. This lane\'s own run_all_gates.js (which reads worktree-local files)');
  console.log('is the correct signal for work done on this branch. Closing this row for real requires');
  console.log('the fixed files to land in the main checkout via a merge to the base branch — out of');
  console.log('scope for a single lane\'s isolated worktree commit, per this lane\'s operating rules.');
} else {
  console.log('\nDIAGNOSTIC RESULT: no drift — main checkout already matches this worktree.');
}

// Mechanically confirm (not assume) whether the main checkout's OWN copy of the gate
// still passes on its own, independent of this worktree's (possibly different) files.
// This is read-only: it spawns `node verify_parsing_gate.js` with cwd set to the main
// checkout directory so it reads and exercises only main-checkout files, never writing
// to that directory or touching git there.
const mainGatePath = path.join(MAIN_CHECKOUT_DIR, 'verify_parsing_gate.js');
if (fs.existsSync(mainGatePath)) {
  // COS-AUTO-INVESTIGATE-ORCHESTRATOR-ESCALATE-261026: this spawnSync previously had no
  // timeout. The main checkout is shared and concurrently modified by other lanes, so a
  // read mid-write there (or any other hang in the child) blocked this process forever
  // with the parent still alive — orchestrator.js logs that as "STALLED past SLA ... foreman
  // was alive — real stall" because nothing ever returns to let this script, and therefore
  // run_all_gates.js / build_lane_execution, finish. A bounded timeout turns an indefinite
  // hang into a reported, mechanically visible failure instead of an SLA-busting stall.
  const result = spawnSync(process.execPath, [mainGatePath], { cwd: MAIN_CHECKOUT_DIR, encoding: 'utf8', timeout: 30000 });
  if (result.error && result.error.code === 'ETIMEDOUT') {
    console.log('\nMain-checkout self-check: node verify_parsing_gate.js (run in place, read-only) -> TIMED OUT after 30000ms');
    console.log('  [FAIL] main-checkout child process did not return within the timeout (likely concurrent write/lock) — treat as a real failure, not drift.');
    process.exitCode = 1;
  } else {
    const mainGatePassed = result.status === 0;
    console.log(`\nMain-checkout self-check: node verify_parsing_gate.js (run in place, read-only) -> exit ${result.status}`);
    console.log(mainGatePassed
      ? '  [PASS] main checkout\'s own CALL_SET_02.json parses with zero slot corruption against its own gate script.'
      : '  [FAIL] main checkout\'s own gate does NOT pass on its own files — drift above is NOT benign.');
    if (!mainGatePassed) {
      console.log((result.stdout || '') + (result.stderr || ''));
      process.exitCode = 1;
    }
  }
} else {
  console.log(`\nMain-checkout self-check: SKIP — ${mainGatePath} not found.`);
}

if (process.exitCode === undefined) process.exit(0);
