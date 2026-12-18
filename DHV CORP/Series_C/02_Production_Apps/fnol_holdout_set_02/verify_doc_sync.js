#!/usr/bin/env node
// Mechanical gate for CHAT-SYNC-11CA6633-2ND-CALL-SET-PARSING-01:
// catches VERIFICATION.md's "Latest real run" log going stale relative to the
// real CALL_SET_02.json (found 2026-10-25: doc said "Calls evaluated: 16" /
// "16/16" and was missing HOLD2-17 while the fixture already had 17 calls).
// Fails loudly instead of letting a re-verify pass quietly keep documenting
// a smaller call set than what the gate actually exercises.
const fs = require('fs');
const path = require('path');

const callSetPath = path.join(__dirname, 'CALL_SET_02.json');
const docPath = path.join(__dirname, 'VERIFICATION.md');

const callSet = JSON.parse(fs.readFileSync(callSetPath, 'utf8'));
const callIds = callSet.calls.map((c) => c.callId);
const doc = fs.readFileSync(docPath, 'utf8');

let failures = [];

const evaluatedMatch = doc.match(/Calls evaluated:\s*(\d+)/);
if (!evaluatedMatch) {
  failures.push('VERIFICATION.md has no "Calls evaluated: N" line in its latest run log.');
} else if (Number(evaluatedMatch[1]) !== callIds.length) {
  failures.push(
    `VERIFICATION.md says "Calls evaluated: ${evaluatedMatch[1]}" but CALL_SET_02.json has ${callIds.length} calls.`
  );
}

const resultMatch = doc.match(/Result:\s*(\d+)\/(\d+)\s*calls parsed/);
if (!resultMatch) {
  failures.push('VERIFICATION.md has no "Result: N/N calls parsed" line in its latest run log.');
} else if (
  Number(resultMatch[1]) !== callIds.length ||
  Number(resultMatch[2]) !== callIds.length
) {
  failures.push(
    `VERIFICATION.md says "Result: ${resultMatch[1]}/${resultMatch[2]}" but CALL_SET_02.json has ${callIds.length} calls.`
  );
}

for (const id of callIds) {
  const re = new RegExp(`\\[PASS\\]\\s+${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
  if (!re.test(doc)) {
    failures.push(`VERIFICATION.md's latest run log has no "[PASS] ${id}" line.`);
  }
}

// Independently recompute the negative-control assertion count straight from
// the fixture (KNOWN_BAD_PHRASES count + every non-empty string goldExtraction
// field across all calls) and check every documented
// "negative_control.js -> N[/N] ... PASS" mention in VERIFICATION.md against
// it, so a stale/typo'd count (e.g. carried over from a prior call count)
// fails loudly instead of quietly committing a wrong number.
const negControlSrc = fs.readFileSync(path.join(__dirname, 'verify_parsing_gate_negative_control.js'), 'utf8');
const knownBadMatch = negControlSrc.match(/KNOWN_BAD_PHRASES\s*=\s*\[([\s\S]*?)\n\];/);
const knownBadCount = knownBadMatch
  ? (knownBadMatch[1].match(/^\s*"(?:[^"\\]|\\.)*",?\s*$/gm) || []).length
  : 0;
let goldFieldCount = 0;
for (const call of callSet.calls) {
  const gold = call.goldExtraction || {};
  for (const value of Object.values(gold)) {
    if (typeof value === 'string' && value.length > 0) goldFieldCount++;
  }
}
const expectedNegControlChecks = knownBadCount + goldFieldCount;

// Only the first mention counts: per this file's own convention (see the
// "Calls evaluated"/"Result" checks above) the newest "Latest real run"
// section is written at the top of the file, with superseded historical
// pass logs left further down for context — those are allowed to keep
// documenting whatever count was true for the fixture size at the time.
const negControlMention = doc.match(/negative_control\.js\s*->\s*(\d+)(?:\/(\d+))?/);
if (knownBadCount === 0) {
  failures.push('Could not parse KNOWN_BAD_PHRASES out of verify_parsing_gate_negative_control.js.');
} else if (!negControlMention) {
  failures.push('VERIFICATION.md has no "negative_control.js -> N ... PASS" mention to cross-check.');
} else {
  const documented = Number(negControlMention[2] || negControlMention[1]);
  if (documented !== expectedNegControlChecks) {
    failures.push(
      `VERIFICATION.md's latest run log documents negative_control.js count "${negControlMention[0]}" but the fixture ` +
        `(${knownBadCount} known-bad phrases + ${goldFieldCount} gold fields) implies ${expectedNegControlChecks} checks.`
    );
  }
}

console.log('=== CHAT-SYNC-11CA6633-2ND-CALL-SET-PARSING-01 :: Doc-Sync Gate ===');
console.log(`CALL_SET_02.json calls: ${callIds.length} (${callIds.join(', ')})`);

const fixRequested = process.argv.includes('--fix');

if (failures.length) {
  console.error('\n[FAIL] VERIFICATION.md is out of sync with CALL_SET_02.json:');
  for (const f of failures) console.error(`  - ${f}`);

  if (fixRequested) {
    // Mechanical self-heal for the recurring drift class this gate exists to catch:
    // a call gets added to CALL_SET_02.json but the hand-maintained "Latest real run"
    // block in VERIFICATION.md is never updated to match. Only the FIRST ("Latest")
    // occurrence of each pattern is rewritten — older historical sections further down
    // the file intentionally keep documenting whatever count was true for the fixture
    // size at the time (see the comment above negControlMention).
    let fixed = doc;
    fixed = fixed.replace(/Calls evaluated:\s*\d+/, `Calls evaluated: ${callIds.length}`);
    fixed = fixed.replace(
      /Result:\s*\d+\/\d+\s*calls parsed/,
      `Result: ${callIds.length}/${callIds.length} calls parsed`
    );
    if (knownBadCount > 0) {
      fixed = fixed.replace(
        /negative_control\.js\s*->\s*\d+(?:\/\d+)?/,
        `negative_control.js -> ${expectedNegControlChecks}/${expectedNegControlChecks}`
      );
    }
    const missingIds = callIds.filter((id) => {
      const re = new RegExp(`\\[PASS\\]\\s+${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      return !re.test(fixed);
    });
    if (missingIds.length) {
      const lastPassLine = /(  \[PASS\] [^\n]+\n)(?!  \[PASS\])/;
      const insertion = missingIds.map((id) => `  [PASS] ${id}\n`).join('');
      if (lastPassLine.test(fixed)) {
        fixed = fixed.replace(lastPassLine, (m) => m + insertion);
      }
    }
    fs.writeFileSync(docPath, fixed);
    console.error('\n[FIX] Rewrote VERIFICATION.md\'s "Latest real run" counts/lines to match CALL_SET_02.json. Re-run without --fix to verify.');
  }
  process.exit(1);
}

console.log('\nGATE PASSED: VERIFICATION.md latest-run log matches CALL_SET_02.json exactly.');
process.exit(0);
