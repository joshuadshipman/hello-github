'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  formatReadback,
  buildConfirmationPrompt,
  interpretConfirmation,
  applyConfirmation,
  SPANISH_DIGITS,
  ENGLISH_DIGITS
} = require('../../../src/channels/voice/readback');

test('formatReadback formats 10-digit phone with 3-3-4 digit grouping in English and Spanish', () => {
  const enPhone = formatReadback('phone', '+15550100123', 'en');
  assert.equal(enPhone, 'five five five, zero one zero, zero one two three');

  const esPhone = formatReadback('phone', '+15550100123', 'es');
  assert.equal(esPhone, 'cinco cinco cinco, cero uno cero, cero uno dos tres');

  // Local phone without +1
  const esPhonePlain = formatReadback('phone', '5550100123', 'es');
  assert.equal(esPhonePlain, 'cinco cinco cinco, cero uno cero, cero uno dos tres');

  // 7-digit phone
  const en7 = formatReadback('phone', '5550123', 'en');
  assert.equal(en7, 'five five five, zero one two three');
});

test('formatReadback handles policy numbers with capitalized letters and spoken digits', () => {
  const enPolicy = formatReadback('policy_number', 'PA-98765-X', 'en');
  assert.equal(enPolicy, 'P A nine eight seven six five X');

  const esPolicy = formatReadback('policy_number', 'POL-1234', 'es');
  assert.equal(esPolicy, 'P O L uno dos tres cuatro');
});

test('formatReadback formats ISO and US dates into spoken words', () => {
  const esIso = formatReadback('date', '2026-10-05', 'es');
  assert.equal(esIso, '5 de octubre de 2026');

  const enIso = formatReadback('date', '2026-10-05', 'en');
  assert.equal(enIso, 'October 5, 2026');

  const enUs = formatReadback('date', '10/05/2026', 'en');
  assert.equal(enUs, 'October 5, 2026');
});

test('formatReadback returns address and handles empty or unknown types gracefully', () => {
  assert.equal(formatReadback('address', '123 Main St, Suite 400', 'en'), '123 Main St, Suite 400');
  assert.equal(formatReadback('phone', null), '');
  assert.equal(formatReadback('phone', ''), '');
  assert.equal(formatReadback('custom_type', 'random-value'), 'random-value');
});

test('buildConfirmationPrompt matches exact Spanish DoD requirement', () => {
  const prompt = buildConfirmationPrompt(
    { field: 'callback_phone', type: 'phone' },
    '+15550100123',
    'es'
  );
  assert.equal(
    prompt,
    'Tengo su número de teléfono como cinco cinco cinco, cero uno cero, cero uno dos tres. ¿Es correcto?'
  );
});

test('buildConfirmationPrompt generates accurate prompts for English and various field types', () => {
  const phoneEn = buildConfirmationPrompt(
    { field: 'callback_phone', type: 'phone' },
    '+15550100123',
    'en'
  );
  assert.equal(
    phoneEn,
    'I have your phone number as five five five, zero one zero, zero one two three. Is that correct?'
  );

  const policyEs = buildConfirmationPrompt(
    { field: 'policy_number', type: 'policy_number' },
    'POL-1234',
    'es'
  );
  assert.equal(
    policyEs,
    'Tengo su número de póliza como P O L uno dos tres cuatro. ¿Es correcto?'
  );

  const dateEn = buildConfirmationPrompt('date_of_loss', '2026-10-05', 'en');
  assert.equal(
    dateEn,
    'I have the date of the incident as October 5, 2026. Is that correct?'
  );
});

test('interpretConfirmation resolves English affirmative, negative, and unclear phrases', () => {
  assert.equal(interpretConfirmation('that is not right', 'en'), 'NO');
  assert.equal(interpretConfirmation('thats not right', 'en'), 'NO');
  assert.equal(interpretConfirmation('that is not correct', 'en'), 'NO');
  assert.equal(interpretConfirmation('no', 'en'), 'NO');
  assert.equal(interpretConfirmation('nope, wrong number', 'en'), 'NO');

  assert.equal(interpretConfirmation('yes', 'en'), 'YES');
  assert.equal(interpretConfirmation('that is correct', 'en'), 'YES');
  assert.equal(interpretConfirmation('thats right', 'en'), 'YES');
  assert.equal(interpretConfirmation('yeah', 'en'), 'YES');
  assert.equal(interpretConfirmation('correct', 'en'), 'YES');

  assert.equal(interpretConfirmation('I am not sure maybe tomorrow', 'en'), 'UNCLEAR');
  assert.equal(interpretConfirmation('', 'en'), 'UNCLEAR');
  assert.equal(interpretConfirmation(null, 'en'), 'UNCLEAR');
});

test('interpretConfirmation resolves Spanish affirmative, negative, and unclear phrases', () => {
  assert.equal(interpretConfirmation('no es correcto', 'es'), 'NO');
  assert.equal(interpretConfirmation('no', 'es'), 'NO');
  assert.equal(interpretConfirmation('está mal', 'es'), 'NO');
  assert.equal(interpretConfirmation('para nada', 'es'), 'NO');

  assert.equal(interpretConfirmation('Sí, es correcto.', 'es'), 'YES');
  assert.equal(interpretConfirmation('si es correcto', 'es'), 'YES');
  assert.equal(interpretConfirmation('así es', 'es'), 'YES');
  assert.equal(interpretConfirmation('está bien', 'es'), 'YES');
  assert.equal(interpretConfirmation('claro que sí', 'es'), 'YES');
  assert.equal(interpretConfirmation('sí', 'es'), 'YES');

  assert.equal(interpretConfirmation('tal vez luego', 'es'), 'UNCLEAR');
});

test('applyConfirmation invokes confirmField on YES and recollectedField on NO', () => {
  let confirmedField = null;
  let recollected = null;

  const onConfirm = (f) => { confirmedField = f; };
  const onRecollect = (f) => { recollected = f; };

  // 1. YES case with text
  const res1 = applyConfirmation({
    field: 'callback_phone',
    answer: 'Sí, es correcto.',
    locale: 'es',
    confirmField: onConfirm,
    recollectedField: onRecollect
  });
  assert.equal(res1.resolution, 'YES');
  assert.equal(res1.confirmed, true);
  assert.equal(confirmedField, 'callback_phone');
  assert.equal(recollected, null);

  // 2. NO case with text
  confirmedField = null;
  recollected = null;
  const res2 = applyConfirmation({
    field: 'callback_phone',
    answer: 'that is not right',
    locale: 'en',
    confirmField: onConfirm,
    recollectedField: onRecollect
  });
  assert.equal(res2.resolution, 'NO');
  assert.equal(res2.confirmed, false);
  assert.equal(confirmedField, null);
  assert.equal(recollected, 'callback_phone');

  // 3. UNCLEAR case
  confirmedField = null;
  recollected = null;
  const res3 = applyConfirmation({
    field: 'callback_phone',
    answer: 'banana',
    confirmField: onConfirm,
    recollectedField: onRecollect
  });
  assert.equal(res3.resolution, 'UNCLEAR');
  assert.equal(res3.confirmed, false);
  assert.equal(confirmedField, null);
  assert.equal(recollected, null);

  // 4. Pre-resolved resolution
  confirmedField = null;
  const res4 = applyConfirmation({
    field: 'policy_number',
    answer: 'YES',
    confirmField: onConfirm
  });
  assert.equal(res4.resolution, 'YES');
  assert.equal(res4.confirmed, true);
  assert.equal(confirmedField, 'policy_number');
});

test('readback.js contains zero console.* and zero process.env occurrences', () => {
  const srcPath = path.resolve(__dirname, '../../../src/channels/voice/readback.js');
  const content = fs.readFileSync(srcPath, 'utf8');

  assert.doesNotMatch(content, /\bconsole\.(log|warn|error|info|debug|trace)\b/);
  assert.doesNotMatch(content, /\bprocess\.env\b/);
});
