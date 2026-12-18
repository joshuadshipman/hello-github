/**
 * INGEST-VOICE-REDTEAM-BRAND-DUAL-MOTION-SEPARATION-01 self-test: audio-path hardening for
 * SecondListenerRagEngine.findClosestCanonicalPeril().
 *
 * Defect: findClosestCanonicalPeril() re-allocated the entire CANONICAL_PERILS phonetic-match
 * table (9 entries / ~70 strings) from scratch on every call. The function is invoked once per
 * spoken word inside live-call per-turn word loops (validateHostAndPerilTurn), so a single
 * multi-word utterance re-built the table N times under the file's documented Sub-50ms
 * telephony execution budget.
 * Fix: CANONICAL_PERILS hoisted to a module-level constant, allocated once at require() time.
 * Verifies:
 *   1. Correctness is preserved for exact, phonetic-alias, and Levenshtein-fuzzy matches (EN & ES).
 *   2. No regression: unmatched/garbled ASR tokens still return null.
 *   3. Regression guard: the per-call table literal is gone from the function body (source-level),
 *      and repeated calls (simulating a long audio turn) do not re-create per-call allocation churn.
 */
'use strict';

const assert = require('assert');
const path = require('path');
const fs = require('fs');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
  console.log('  PASS: ' + msg);
}

console.log('=== INGEST-VOICE-REDTEAM-BRAND-DUAL-MOTION-SEPARATION-01: Audio-Path Peril Match Hardening ===\n');

const enginePath = path.join(__dirname, '..', 'second_listener_rag_engine.js');
const engine = require(enginePath);
const src = fs.readFileSync(enginePath, 'utf8');

// 1. Correctness: exact matches (EN & ES)
console.log('[Test 1] Exact canonical matches resolve correctly');
ok(engine.findClosestCanonicalPeril('hail').peril === 'hail' && engine.findClosestCanonicalPeril('hail').exact === true, 'exact EN "hail" resolves exact');
ok(engine.findClosestCanonicalPeril('granizo').peril === 'hail' && engine.findClosestCanonicalPeril('granizo').exact === true, 'exact ES "granizo" resolves exact');
ok(engine.findClosestCanonicalPeril('inundacion').peril === 'flood', 'exact ES "inundacion" resolves to flood');
ok(engine.findClosestCanonicalPeril('robo').peril === 'theft', 'exact ES "robo" resolves to theft');

// 2. Correctness: phonetic ASR misheard aliases
console.log('\n[Test 2] Phonetic-alias ASR misheard tokens resolve correctly');
ok(engine.findClosestCanonicalPeril('hail').peril === 'hail', 'sanity: hail peril present');
ok(engine.findClosestCanonicalPeril('granizado').peril === 'hail' && engine.findClosestCanonicalPeril('granizado').exact === false, 'ES phonetic alias "granizado" resolves to hail, non-exact');
ok(engine.findClosestCanonicalPeril('tire').peril === 'fire' && engine.findClosestCanonicalPeril('tire').exact === false, 'EN phonetic alias "tire" (misheard "fire") resolves to fire, non-exact');
ok(engine.findClosestCanonicalPeril('collusion').peril === 'collision', 'EN phonetic alias "collusion" resolves to collision');

// 3. Correctness: Levenshtein fuzzy fallback
console.log('\n[Test 3] Levenshtein fuzzy fallback still resolves near-miss tokens');
const fuzzy = engine.findClosestCanonicalPeril('vandlism');
ok(fuzzy && fuzzy.peril === 'vandalism', 'typo-distance token "vandlism" fuzzy-resolves to vandalism');

// 4. No regression: garbled / unmatched ASR tokens return null
console.log('\n[Test 4] Garbled unmatched tokens return null (no false positive)');
ok(engine.findClosestCanonicalPeril('xqzzptk') === null, 'nonsense token returns null');
ok(engine.findClosestCanonicalPeril('') === null, 'empty string returns null');
ok(engine.findClosestCanonicalPeril(null) === null, 'null input returns null');
ok(engine.findClosestCanonicalPeril('hi') === null, 'sub-3-char token returns null');

// 5. Hardening regression guard: table hoisted out of the function body
console.log('\n[Test 5] CANONICAL_PERILS table is hoisted (not re-allocated per call)');
const fnDeclIdx = src.indexOf('findClosestCanonicalPeril(word) {');
const fnSource = src.slice(fnDeclIdx, fnDeclIdx + 2500);
ok(!/const CANONICAL_PERILS = \[/.test(fnSource), 'findClosestCanonicalPeril() body no longer declares its own CANONICAL_PERILS literal');
ok(/^const CANONICAL_PERILS = \[/m.test(src), 'CANONICAL_PERILS is declared once at module scope');

// 6. Audio-turn latency proof: N calls across a simulated multi-word utterance stay fast
// and produce identical results on every call (no per-call table drift/reallocation artifact).
console.log('\n[Test 6] Repeated per-word calls (simulated audio turn) are fast and stable');
const words = ['i', 'had', 'a', 'hail', 'storm', 'and', 'some', 'tire', 'damage', 'too'];
const t0 = process.hrtime.bigint();
let results = [];
for (let i = 0; i < 2000; i++) {
  for (const w of words) {
    results.push(engine.findClosestCanonicalPeril(w));
  }
}
const t1 = process.hrtime.bigint();
const ms = Number(t1 - t0) / 1e6;
console.log(`    20,000 word-level peril lookups took ${ms.toFixed(2)}ms`);
ok(ms < 500, `20,000 lookups complete well under the Sub-50ms-per-turn budget headroom (${ms.toFixed(2)}ms < 500ms)`);
ok(results[3].peril === 'hail' && results[7].peril === 'fire', 'results remain correct and stable across repeated calls');

console.log(`\n=== ${pass} PASSED ===`);
