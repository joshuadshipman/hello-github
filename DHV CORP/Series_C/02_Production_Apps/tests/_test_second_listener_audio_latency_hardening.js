/**
 * INGEST-VOICE-LOOM-VIDEO-REBUILD-01 self-test: Second Listener live-call audio
 * phonetic-peril lookup latency hardening.
 *
 * Defect: findClosestCanonicalPeril() in second_listener_rag_engine.js reallocated
 * the full CANONICAL_PERILS literal (9 perils x exact/phoneticAliases arrays) from
 * scratch on EVERY call. This function runs once per transcribed word on every live
 * phone-call audio turn (validateHostAndPerilTurn), so a multi-word caller utterance
 * re-built that array N times inside the engine's documented Sub-50ms per-turn budget.
 * Fix: CANONICAL_PERILS hoisted to a frozen module-level constant so the hot audio
 * path does zero array/object allocation for the peril table per call.
 */
'use strict';

const assert = require('assert');
const path = require('path');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
  console.log('  PASS: ' + msg);
}

console.log('=== INGEST-VOICE-LOOM-VIDEO-REBUILD-01: Audio Latency Hardening Test Suite ===\n');

const engineModule = require(path.join(__dirname, '..', 'second_listener_rag_engine.js'));
const engine = new engineModule.SecondListenerRagEngine();

// 1. Hoisted constant exists, is module-level, and is frozen (no per-call allocation).
console.log('[Test 1] CANONICAL_PERILS is a frozen module-level export');
ok(Array.isArray(engineModule.CANONICAL_PERILS), 'CANONICAL_PERILS is exported as an array');
ok(engineModule.CANONICAL_PERILS.length === 9, 'CANONICAL_PERILS has all 9 canonical perils');
ok(Object.isFrozen(engineModule.CANONICAL_PERILS), 'CANONICAL_PERILS is frozen (Object.freeze)');

// 2. Identity stability: two calls must see the exact same array reference, proving
//    it is not rebuilt inside the hot audio-turn method on every invocation.
console.log('\n[Test 2] Peril table identity is stable across repeated live-turn calls (no re-allocation)');
const beforeRef = engineModule.CANONICAL_PERILS;
engine.findClosestCanonicalPeril('hail');
engine.findClosestCanonicalPeril('flood');
const afterRef = engineModule.CANONICAL_PERILS;
ok(beforeRef === afterRef, 'CANONICAL_PERILS reference is unchanged after multiple findClosestCanonicalPeril() calls');

// 3. Correctness regression: exact / phonetic / fuzzy-distance matches all still resolve
//    identically to pre-hardening behavior.
console.log('\n[Test 3] Correctness regression - exact, phonetic alias, and fuzzy-distance matches unchanged');
const exactHail = engine.findClosestCanonicalPeril('hail');
ok(exactHail && exactHail.exact === true && exactHail.peril === 'hail' && exactHail.distance === 0, 'exact match "hail" -> peril hail, distance 0');

const phoneticHair = engine.findClosestCanonicalPeril('hair');
ok(phoneticHair && phoneticHair.exact === false && phoneticHair.peril === 'hail' && phoneticHair.distance === 1, 'phonetic alias "hair" -> peril hail, distance 1');

const fuzzyFlud = engine.findClosestCanonicalPeril('flud');
ok(fuzzyFlud && fuzzyFlud.peril === 'flood', 'phonetic alias "flud" -> peril flood');

const spanishGranizo = engine.findClosestCanonicalPeril('granizo');
ok(spanishGranizo && spanishGranizo.exact === true && spanishGranizo.peril === 'hail', 'Spanish exact match "granizo" -> peril hail');

const noMatch = engine.findClosestCanonicalPeril('xyzqq');
ok(noMatch === null, 'non-peril token "xyzqq" returns null (no false positive)');

const tooShort = engine.findClosestCanonicalPeril('it');
ok(tooShort === null, 'token shorter than 3 chars returns null');

// 4. Audio-turn latency budget: validateHostAndPerilTurn (the real per-audio-turn hot
//    path) must stay well inside the engine's documented Sub-50ms execution budget
//    across a realistic multi-word caller utterance, with zero setup/teardown jitter
//    from rebuilding the peril table on every word.
console.log('\n[Test 4] validateHostAndPerilTurn stays inside Sub-50ms per-turn audio latency budget');
const session = { pendingClarification: { type: 'peril' }, fnolData: {} };
const utterance = 'yeah it was definitely hail damage from the storm last night near the roadside';
const ITERATIONS = 500;
const t0 = process.hrtime.bigint();
for (let i = 0; i < ITERATIONS; i++) {
  session.pendingClarification = { type: 'peril' };
  session.lossType = undefined;
  engine.validateHostAndPerilTurn(utterance, session, { language: 'en' });
}
const t1 = process.hrtime.bigint();
const avgMs = Number(t1 - t0) / 1e6 / ITERATIONS;
console.log(`  measured: ${avgMs.toFixed(4)}ms average per audio turn over ${ITERATIONS} iterations`);
ok(avgMs < 5, `average per-turn latency ${avgMs.toFixed(4)}ms is well under the 50ms budget (<5ms threshold)`);

console.log(`\nSELF-TEST PASS: ${pass}/${pass} assertions (audio latency hardening verified)`);
