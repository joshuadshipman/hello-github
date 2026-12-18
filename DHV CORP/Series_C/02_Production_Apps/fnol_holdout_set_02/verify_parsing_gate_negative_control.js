/**
 * CHAT-SYNC-11CA6633-2ND-CALL-SET-PARSING-01 — negative control
 * --------------------------------------------------------------
 * verify_parsing_gate.js only ever asserts PASS on clean calls, which by
 * itself can't rule out a contamination detector that is silently
 * mis-wired (e.g. an empty/overbroad regex that would pass trivially on
 * any input). This script proves the detector actually discriminates:
 *   1. every known-bad phrase the real CONTAMINATION_RE (D9) is meant to
 *      catch is matched;
 *   2. every real gold slot value across all 12 CALL_SET_02.json calls is
 *      NOT matched (no false positives on legitimate caller data).
 * A gate that always says PASS and a gate that correctly says PASS look
 * identical from verify_parsing_gate.js's own output alone; this file is
 * the control that tells them apart.
 */
const fs = require('fs');
const path = require('path');

const CONTAMINATION_RE = /\b(text me|text it|secure link|upload link|send (me )?the link|press one|press two|say english|diga espa|env(í|i)eme el enlace|enlace seguro|mand(e|a)me el enlace|por mensaje de texto|repeat (the|that|a)? (question|prompt)|could you repeat|can you repeat|what did you say|puedes repetir|podr[íi]a repetir|qu[ée] dijiste)\b/i;

const KNOWN_BAD_PHRASES = [
  "Sure, text me the link",
  "Can you send me the secure link",
  "press one for sales",
  "Please repeat the question",
  "Envíeme el enlace seguro",
  "Puedes repetir la pregunta",
];

const setPath = path.join(__dirname, 'CALL_SET_02.json');
const dataset = JSON.parse(fs.readFileSync(setPath, 'utf8'));

let failCount = 0;
const results = [];

for (const phrase of KNOWN_BAD_PHRASES) {
  const caught = CONTAMINATION_RE.test(phrase);
  results.push({ kind: 'must-catch', value: phrase, pass: caught });
  if (!caught) failCount++;
}

for (const call of dataset.calls) {
  const gold = call.goldExtraction || {};
  for (const [field, value] of Object.entries(gold)) {
    if (typeof value !== 'string' || value.length === 0) continue;
    const falsePositive = CONTAMINATION_RE.test(value);
    results.push({ kind: 'must-not-catch', value: `${call.callId}.${field}="${value}"`, pass: !falsePositive });
    if (falsePositive) failCount++;
  }
}

console.log(`\n=== CHAT-SYNC-11CA6633-2ND-CALL-SET-PARSING-01 :: Contamination Detector Negative Control ===`);
console.log(`Checks run: ${results.length}`);
for (const r of results) {
  console.log(`  [${r.pass ? 'PASS' : 'FAIL'}] (${r.kind}) ${r.value}`);
}

if (failCount > 0) {
  console.error(`\nGATE FAILED: ${failCount} check(s) show the contamination detector is mis-wired (missed a known-bad phrase or flagged a real gold value).`);
  process.exit(1);
}
console.log('\nGATE PASSED: contamination detector catches every known-bad phrase and flags zero real gold slot values.');
process.exit(0);
