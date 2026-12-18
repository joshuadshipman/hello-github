#!/usr/bin/env node
// Mechanical gate for CHAT-SYNC-11CA6633-2ND-CALL-SET-PARSING-01:
// a generated holdout call-set is only a valid zero-corruption test fixture if
// each call's "real" identifiers (policy number, police report number) are
// actually unique across the set. A duplicate here would mean the fixture
// generator accidentally cloned identifiers across two unrelated calls, which
// would silently mask slot-corruption bugs (a wrong-call's value could match
// by coincidence instead of because parsing is correct).
const fs = require('fs');
const path = require('path');

const callSetPath = path.join(__dirname, 'CALL_SET_02.json');
const data = JSON.parse(fs.readFileSync(callSetPath, 'utf8'));
const calls = Array.isArray(data) ? data : data.calls;

console.log('=== CHAT-SYNC-11CA6633-2ND-CALL-SET-PARSING-01 :: Duplicate-Identifier Gate ===');
console.log(`CALL_SET_02.json calls: ${calls.length}`);

const fields = ['policyNumber', 'policeReportNumber'];
let dupes = 0;

for (const field of fields) {
  const seen = new Map();
  for (const call of calls) {
    const value = call.gold && call.gold[field];
    if (!value) continue;
    if (seen.has(value)) {
      console.error(`[FAIL] duplicate ${field}="${value}" on ${seen.get(value)} and ${call.id}`);
      dupes++;
    } else {
      seen.set(value, call.id);
    }
  }
}

if (dupes > 0) {
  console.error(`\nGATE FAILED: ${dupes} duplicate identifier(s) found across the holdout set.`);
  process.exit(1);
}

console.log('\nGATE PASSED: every policyNumber and policeReportNumber in CALL_SET_02.json is unique.');
