'use strict';

// INGEST-VOICE-SYS-ARCHIVE-DEEP-VALIDATION-LANE-01
// Regression test: SecondListenerRagEngine.query() must bound caller utterance
// length so the Tier 0/Tier 1 regex matcher stays inside the sub-50ms live-call
// telephony latency budget even when STT hands it an oversized/garbled transcript.

const assert = require('assert');
const engine = require('../second_listener_rag_engine');
const { MAX_UTTERANCE_CHARS } = require('../second_listener_rag_engine');

console.log('=== INGEST-VOICE-SYS-ARCHIVE-DEEP-VALIDATION-LANE-01: Utterance Latency Bound Test Suite ===\n');

let failures = 0;

function check(label, condition) {
  if (condition) {
    console.log(`[PASS] ${label}`);
  } else {
    console.log(`[FAIL] ${label}`);
    failures++;
  }
}

// 1. Oversized adversarial utterance (intent up front, garbled STT noise trailing) must
//    still resolve well within the 50ms budget.
const oversized = 'how much does it cost ' + ('um er static noise '.repeat(2000));
const t0 = process.hrtime.bigint();
const result = engine.query(oversized, { language: 'en', specialist: 'plumbing', stage: 'sales' });
const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
check(`oversized ${oversized.length}-char utterance resolves in <50ms (actual: ${elapsedMs.toFixed(3)}ms)`, elapsedMs < 50);
check('oversized utterance still returns a matched result', result && result.matched === true);

// 2. The matcher must only ever scan a bounded prefix, not the full oversized string.
check(`MAX_UTTERANCE_CHARS is a sane positive bound (${MAX_UTTERANCE_CHARS})`, MAX_UTTERANCE_CHARS > 0 && MAX_UTTERANCE_CHARS < 5000);

// 3. Normal, short real-world utterances are completely unaffected by the bound.
const normal = engine.query('How much does it cost?', { language: 'en', specialist: 'plumbing', stage: 'sales' });
check('normal pricing question still matches Q-PRICE', normal && normal.id === 'Q-PRICE');

// 4. A pricing match embedded right at the edge of the bound still matches
//    (confirms truncation keeps the leading MAX_UTTERANCE_CHARS, not a random slice).
const edgeText = 'how much does it cost ' + 'x'.repeat(MAX_UTTERANCE_CHARS * 3);
const edgeResult = engine.query(edgeText, { language: 'en', specialist: 'plumbing', stage: 'sales' });
check('leading-edge content within bound still matches after truncation', edgeResult && edgeResult.matched === true);

console.log(`\n${failures === 0 ? 'ALL TESTS PASSED' : failures + ' TEST(S) FAILED'}`);
process.exit(failures === 0 ? 0 : 1);
