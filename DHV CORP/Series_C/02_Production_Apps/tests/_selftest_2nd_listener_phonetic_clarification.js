#!/usr/bin/env node
/**
 * _selftest_2nd_listener_phonetic_clarification.js
 *
 * Verifies CHAT-SYNC-A1180EB6-2NDLISTENER-300CALL-WEBCHAT-01:
 * (1) 2nd Listener actively prompts phonetic clarification when ASR hears ambiguous perils
 *     e.g., "Sorry, I didn't catch that, I heard 'hair' claim..."
 * (2) Full bilingual (EN/ES) support for peril phonetic confusion disambiguation
 * (3) Unambiguous speech passes cleanly without prompting
 */

const assert = require('assert');
const path = require('path');
const {
  phoneticPerilClarification,
  PERIL_PHONETIC_CONFUSION
} = require('./voice_webhook_server');

console.log('=== CHAT-SYNC-A1180EB6-2NDLISTENER-300CALL-WEBCHAT-01: 2nd Listener Phonetic Clarification Self-Test ===');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL: ${name} -> ${err.message}`);
    failed++;
  }
}

// 1. Verify PERIL_PHONETIC_CONFUSION map contains key ambiguous perils
test('PERIL_PHONETIC_CONFUSION covers hair/hail, flu/flood, deaf/theft, tire/fire, wire/fire, mole/mold, toe/tow, rent/dent', () => {
  assert(Array.isArray(PERIL_PHONETIC_CONFUSION), 'PERIL_PHONETIC_CONFUSION should be an array');
  assert(PERIL_PHONETIC_CONFUSION.length >= 8, `Expected >= 8 confusion rules, got ${PERIL_PHONETIC_CONFUSION.length}`);
  const perils = PERIL_PHONETIC_CONFUSION.map(c => c.peril);
  assert(perils.includes('hail'), 'Missing hail peril mapping');
  assert(perils.includes('flood'), 'Missing flood peril mapping');
  assert(perils.includes('theft'), 'Missing theft peril mapping');
  assert(perils.includes('fire'), 'Missing fire peril mapping');
  assert(perils.includes('mold'), 'Missing mold peril mapping');
  assert(perils.includes('tow'), 'Missing tow peril mapping');
  assert(perils.includes('dent'), 'Missing dent peril mapping');
});

// 2. English prompt verification
test('English phonetic clarification for "I think it was a hair claim" prompts hail', () => {
  const prompt = phoneticPerilClarification('I think it was a hair claim', 'en');
  assert(prompt, 'Expected clarification prompt, got null');
  assert(prompt.includes("Sorry, I didn't catch that clearly."), 'Expected standard polite intro');
  assert(prompt.includes('did you mean a hail claim?'), 'Expected hail clarification prompt');
  assert(prompt.includes('Press 1 if that\'s right, or 2 to correct it.'), 'Expected keypad options');
});

test('English phonetic clarification for "flu damage" prompts flood', () => {
  const prompt = phoneticPerilClarification('we had flu damage in basement', 'en');
  assert(prompt, 'Expected clarification prompt, got null');
  assert(prompt.includes('did you mean a flood claim?'), 'Expected flood clarification');
});

test('English phonetic clarification for "car tire" homophone prompts fire', () => {
  const prompt = phoneticPerilClarification('there was a tire incident', 'en');
  assert(prompt, 'Expected clarification prompt, got null');
  assert(prompt.includes('did you mean a fire claim?'), 'Expected fire clarification');
});

// 3. Spanish prompt verification
test('Spanish phonetic clarification for "hair" prompts granizo', () => {
  const prompt = phoneticPerilClarification('daño por hair en el techo', 'es');
  assert(prompt, 'Expected clarification prompt, got null');
  assert(prompt.includes('Disculpe, no le escuché bien.'), 'Expected Spanish intro');
  assert(prompt.includes('se refiere a un reclamo de granizo?'), 'Expected granizo clarification');
  assert(prompt.includes('Presione 1 si es correcto, o 2 para corregirlo.'), 'Expected Spanish keypad instructions');
});

test('Spanish phonetic clarification for "flu" prompts inundación', () => {
  const prompt = phoneticPerilClarification('flu en el sótano', 'es');
  assert(prompt, 'Expected clarification prompt, got null');
  assert(prompt.includes('inundación'), 'Expected inundación in Spanish prompt');
});

// 4. Non-ambiguous speech returns null
test('Unambiguous speech does not trigger phonetic clarification', () => {
  assert.strictEqual(phoneticPerilClarification('tree fell on the roof', 'en'), null);
  assert.strictEqual(phoneticPerilClarification('hail damage on the hood and windshield', 'en'), null);
  assert.strictEqual(phoneticPerilClarification('rear-ended on Interstate 35', 'en'), null);
  assert.strictEqual(phoneticPerilClarification('', 'en'), null);
  assert.strictEqual(phoneticPerilClarification(null, 'en'), null);
});

console.log(`\n${passed} passed, ${failed} failed. exit=${failed === 0 ? 0 : 1}`);
if (failed > 0) process.exit(1);
