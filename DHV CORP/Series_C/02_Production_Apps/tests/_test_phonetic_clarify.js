// Self-test for 2ND-LISTENER-PHONETIC-01 (CHAT-SYNC-A1180EB6 item 1): run with
// `node _test_phonetic_clarify.js`, exits 1 on any assertion failure.
const engine = require('./claims_intake_engine.js');

function assert(cond, msg) {
  if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; }
  else console.log('PASS:', msg);
}

// 1. Unit: detector fires on the near-homophone, not on the real word.
assert(engine.detectPhoneticAmbiguity('I think it was a hair claim').meant === 'hail',
  'detectPhoneticAmbiguity("hair") -> hail');
assert(engine.detectPhoneticAmbiguity('hailstorm hit my car') === null,
  'clean "hailstorm" text does not trigger phonetic fallback');
assert(engine.detectLossType('hailstorm hit my car') === 'hail',
  'detectLossType still wins outright on a clean peril word');

// 2. Integration: a full session turn where the narrative contains the
// ambiguous word and nothing else peril-shaped must produce the EN
// clarification prompt "I heard ... did you mean hail".
const session = {
  fnolData: engine.L10N ? { } : {},
  askedSlots: [],
  turnCount: 1,
  language: 'en',
};
session.narrativeHeard = true; // skip the narrative-reopen branch
session.fnolData = {};
const result = engine.evaluateTurn(session, 'There was a hair claim on my car yesterday', { language: 'en' });
const said = (result.speechChunks || []).map(c => c.text).join(' ');
assert(/heard "hair"/i.test(said) && /hail/i.test(said), 'live evaluateTurn turn asks the phonetic clarification: ' + JSON.stringify(said));
assert(session.phoneticClarifyAsked === true, 'phoneticClarifyAsked flag set so it never asks twice');

// 3. ES parity check: template exists and substitutes cleanly through t()
assert(/entendí un reclamo/.test(engine.L10N.es.qPhoneticClarify), 'ES phonetic clarify template present');

process.exit(process.exitCode || 0);
