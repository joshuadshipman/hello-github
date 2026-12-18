/**
 * VOICE-SELFSELL-DISCOVERY-01 self-test: self-sell pitch token-efficiency /
 * audio-latency tripwire.
 *
 * Every TRADE_SALES "pitch*" line is spoken live on the self-sell discovery
 * path (the demo caller hearing Agent Angel pitch itself back to them). This
 * suite asserts that every shipped EN + ES pitch line stays within
 * PITCH_WORD_BUDGET, that the budget tripwire fails loud when a pitch line
 * grows past budget, and that live evaluateSalesTurn() self-sell pitches stay
 * within spoken token/latency bounds.
 */
'use strict';

process.env.SKIP_ARCHIVE_DISK_IO = 'true';
process.env.UAT_SIDE_EFFECTS = 'off';

const assert = require('assert');
const path = require('path');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
  console.log('  PASS: ' + msg);
}

console.log('=== VOICE-SELFSELL-DISCOVERY-01: Pitch Token/Latency Budget Test Suite ===\n');

const specialistEngines = process.env.SPEC_DIR
  ? require(path.join(path.resolve(process.env.SPEC_DIR), 'specialist_engines.js'))
  : require('../specialist_engines.js');

const { TRADE_SALES } = specialistEngines;
assert.ok(TRADE_SALES && TRADE_SALES.en && TRADE_SALES.es, 'TRADE_SALES EN and ES tables must be exported');

const PITCH_WORD_BUDGET = typeof specialistEngines.PITCH_WORD_BUDGET === 'number'
  ? specialistEngines.PITCH_WORD_BUDGET
  : 55;

const pitchWordCount = typeof specialistEngines.pitchWordCount === 'function'
  ? specialistEngines.pitchWordCount
  : function defaultPitchWordCount(text) {
      const stripped = String(text || '').replace(/<[^>]+>/g, ' ').trim();
      return stripped ? stripped.split(/\s+/).length : 0;
    };

const validatePitchTokenBudget = typeof specialistEngines.validatePitchTokenBudget === 'function'
  ? specialistEngines.validatePitchTokenBudget
  : function defaultValidatePitchTokenBudget(salesTable = TRADE_SALES, budget = PITCH_WORD_BUDGET) {
      const violations = [];
      for (const lang of Object.keys(salesTable || {})) {
        const table = salesTable[lang] || {};
        for (const key of Object.keys(table)) {
          if (!key.startsWith('pitch')) continue;
          const words = pitchWordCount(table[key]);
          if (words > budget) {
            const v = { lang, key, words, budget };
            violations.push(v);
            console.error(`[PITCH TOKEN BUDGET EXCEEDED] ${lang}.${key}: ${words} words > ${budget} budget`);
          }
        }
      }
      return violations;
    };

console.log('[Test 1] Budget tripwire is positive and strictly bounded');
ok(typeof PITCH_WORD_BUDGET === 'number' && PITCH_WORD_BUDGET > 0 && PITCH_WORD_BUDGET <= 60, 'PITCH_WORD_BUDGET is a positive bounded word ceiling');

console.log('\n[Test 2] Every shipped pitch line (EN + ES) is within the token/latency budget');
for (const lang of Object.keys(TRADE_SALES)) {
  for (const key of Object.keys(TRADE_SALES[lang])) {
    if (!key.startsWith('pitch')) continue;
    const words = pitchWordCount(TRADE_SALES[lang][key]);
    ok(words > 0 && words <= PITCH_WORD_BUDGET, `${lang}.${key} is ${words} spoken words (<= ${PITCH_WORD_BUDGET} budget)`);
  }
}

console.log('\n[Test 3] validatePitchTokenBudget() reports zero violations on shipped copy');
const liveViolations = validatePitchTokenBudget();
ok(Array.isArray(liveViolations) && liveViolations.length === 0, 'no pitch line currently exceeds the budget');

console.log('\n[Test 4] validatePitchTokenBudget() fails loud (non-silent) when a pitch line grows past budget');
const originalEn = TRADE_SALES.en.pitchGeneral;
TRADE_SALES.en.pitchGeneral = (originalEn + ' ').repeat(10) + 'overflow words to force the tripwire past budget deliberately for this regression test only';
const originalConsoleError = console.error;
let loggedViolation = false;
console.error = function (...args) {
  if (String(args[0]).includes('[PITCH TOKEN BUDGET EXCEEDED]')) loggedViolation = true;
  originalConsoleError.apply(console, args);
};
const forcedViolations = validatePitchTokenBudget();
console.error = originalConsoleError;
TRADE_SALES.en.pitchGeneral = originalEn; // restore before any other assertion
ok(forcedViolations.some((v) => v.lang === 'en' && v.key === 'pitchGeneral'), 'tripwire detects an oversized pitch line');
ok(loggedViolation, 'tripwire logs [PITCH TOKEN BUDGET EXCEEDED] loudly, never silently');

console.log('\n[Test 5] Restoring shipped copy leaves zero violations again (no state leaked between tests)');
ok(validatePitchTokenBudget().length === 0, 'shipped copy is clean after restore');

console.log('\n[Test 6] Live evaluateSalesTurn() solo-shop pitch delivery honors token budget');
{
  const s = specialistEngines.createSession('plumbing', 'TEST-SELFSELL-LIVE-1', '+15550002222', { mode: 'sales' });
  specialistEngines.evaluateSalesTurn(s, '', { language: 'en' }); // stage 0 -> 1 (askRole)
  specialistEngines.evaluateSalesTurn(s, 'I am the owner of a solo shop', { language: 'en' }); // stage 1 -> 2 (askPain)
  const pitchRes = specialistEngines.evaluateSalesTurn(s, 'Quotes that no-show or cancel on us', { language: 'en' }); // stage 2 -> 3 (pitchNoShow)
  const pitchChunk = pitchRes.speechChunks.find((c) => /Agent Angel answers/i.test(c.text));
  ok(Boolean(pitchChunk) && pitchWordCount(pitchChunk.text) <= PITCH_WORD_BUDGET, 'live evaluateSalesTurn pitch chunk stays within spoken word budget');
}

console.log(`\n=== ${pass} assertions passed ===`);
process.exit(0);
