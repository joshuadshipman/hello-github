#!/usr/bin/env node
// CHAT-SYNC-11CA6633-2ND-CALL-SET-PARSING-01 — G29 merge-compatibility gate.
//
// Mechanically discovered defect (2026-10-25, lane/claude foreman): validate_specialist.js's
// G29 check does NOT re-derive its pass condition from this holdout suite's actual call
// count. It hard-codes a literal substring match:
//     out.includes('10/10 calls parsed with zero slot corruption') && out.includes('GATE PASSED')
// This worktree's verify_parsing_gate.js has grown the suite to 19 calls and now prints
// "19/19 calls parsed with zero slot corruption." If this worktree's files are ever merged
// into the main checkout as-is, G29 will read "19/19..." instead of "10/10...", the
// substring match will fail, and a currently-green check will flip red on merge — the exact
// shape of the repeat FALSE-GREEN/reopen loop documented on this item.
//
// This gate makes that risk mechanically visible (and automatically self-correcting once
// validate_specialist.js's assertion is ever rewritten to derive the count instead of
// hard-coding it): it extracts the literal substring G29 currently checks for straight out
// of validate_specialist.js's source (so it can never drift out of sync with the real
// check), runs this worktree's own verify_parsing_gate.js, and asserts the extracted
// substring actually appears in that output.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const VALIDATE_SPECIALIST_PATH = 'C:\\Users\\17549\\antigravity\\scripts\\validate_specialist.js';
const LANE_GATE_PATH = path.join(__dirname, 'verify_parsing_gate.js');

console.log('=== CHAT-SYNC-11CA6633-2ND-CALL-SET-PARSING-01 :: G29 Merge-String-Compat Gate ===');

let validateSrc;
try {
  validateSrc = fs.readFileSync(VALIDATE_SPECIALIST_PATH, 'utf8');
} catch (e) {
  console.log(`[SKIP] Cannot read ${VALIDATE_SPECIALIST_PATH} (${e.message}); compat gate not applicable here.`);
  process.exit(0);
}

// Pull the exact literal G29 expects straight from its source: out.includes('<literal>')
// on the line immediately preceding the GATE PASSED check, inside the G29 block.
const g29Block = validateSrc.split('// G29:')[1];
if (!g29Block) {
  console.log('[SKIP] validate_specialist.js has no "// G29:" marker; cannot locate the check to compare against.');
  process.exit(0);
}
const literalMatch = g29Block.match(/out\.includes\('([^']+)'\)\s*&&\s*out\.includes\('GATE PASSED'\)/);
if (!literalMatch) {
  console.log('[SKIP] G29 block found but its out.includes(...) assertion shape has changed; nothing fixed to compare.');
  process.exit(0);
}
const requiredSubstring = literalMatch[1];
console.log(`G29's current hard-coded expectation: out.includes('${requiredSubstring}')`);

let laneOut;
try {
  laneOut = execFileSync(process.execPath, [LANE_GATE_PATH], { encoding: 'utf8' });
} catch (e) {
  laneOut = (e.stdout || '') + (e.stderr || '');
}

const compatible = laneOut.includes(requiredSubstring) && laneOut.includes('GATE PASSED');

if (compatible) {
  console.log(`[PASS] This worktree's verify_parsing_gate.js output is compatible with G29's current hard-coded string match.`);
  process.exit(0);
} else {
  const actualCountLine = (laneOut.match(/Result: .*calls parsed with zero slot corruption\./) || [])[0] || '(no "Result:" line found)';
  console.log(`[FAIL] INCOMPATIBLE: this worktree's call count has diverged from the count G29 hard-codes.`);
  console.log(`       G29 requires the literal substring: "${requiredSubstring}"`);
  console.log(`       This worktree's gate actually prints: "${actualCountLine}"`);
  console.log('       Merging this worktree\'s verify_parsing_gate.js / CALL_SET_02.json into the main checkout');
  console.log('       as-is WILL flip G29 from PASS to FAIL in validate_specialist.js. Before that merge lands,');
  console.log(`       update G29's assertion in ${VALIDATE_SPECIALIST_PATH} to match the new call count (or derive`);
  console.log('       it from the call set instead of hard-coding it) in the SAME change that lands the merge.');
  process.exit(1);
}
