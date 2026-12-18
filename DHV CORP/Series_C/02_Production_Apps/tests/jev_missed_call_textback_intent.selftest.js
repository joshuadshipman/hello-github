'use strict';
// Self-test for jev_missed_call_textback_intent.js — SC-JEV-MISSED-CALL-TEXTBACK-INTENT-01
// Run: node jev_missed_call_textback_intent.selftest.js  (exits 0 on pass, 1 on fail)

const assert = require('assert');
const { classifyUrgency, draftTextBack } = require('./jev_missed_call_textback_intent');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('PASS - ' + name);
  } catch (err) {
    console.error('FAIL - ' + name);
    console.error(err);
    process.exitCode = 1;
  }
}

test('emergency language in voicemail -> EMERGENCY', () => {
  const r = classifyUrgency({ voicemailText: 'Hi, we have a burst pipe flooding the basement, please help right away' });
  assert.strictEqual(r.tier, 'EMERGENCY');
  assert.ok(r.reasons.includes('voicemail_emergency_language'));
});

test('quote/estimate language -> QUOTE', () => {
  const r = classifyUrgency({ voicemailText: 'Hey I wanted to get a quote on a new roof, how much would that cost' });
  assert.strictEqual(r.tier, 'QUOTE');
});

test('no signal -> UNKNOWN', () => {
  const r = classifyUrgency({ voicemailText: 'Hi, just give me a call back when you get a chance' });
  assert.strictEqual(r.tier, 'UNKNOWN');
});

test('empty input -> UNKNOWN, no reasons', () => {
  const r = classifyUrgency({});
  assert.strictEqual(r.tier, 'UNKNOWN');
  assert.deepStrictEqual(r.reasons, []);
});

test('3+ repeat calls with no text escalates to EMERGENCY', () => {
  const r = classifyUrgency({ repeatCallCount: 3 });
  assert.strictEqual(r.tier, 'EMERGENCY');
  assert.ok(r.reasons.includes('repeat_caller:3'));
});

test('2 repeat calls alone does not escalate past UNKNOWN', () => {
  const r = classifyUrgency({ repeatCallCount: 2 });
  assert.strictEqual(r.tier, 'UNKNOWN');
  assert.ok(r.reasons.includes('repeat_caller:2'));
});

test('after-hours emergency call flags escalation reason', () => {
  const r = classifyUrgency({ voicemailText: 'no heat in the house, its freezing', hourOfDay: 23 });
  assert.strictEqual(r.tier, 'EMERGENCY');
  assert.ok(r.reasons.includes('after_hours_escalation'));
});

test('daytime non-emergency does not flag after-hours escalation', () => {
  const r = classifyUrgency({ voicemailText: 'wanted an estimate', hourOfDay: 14 });
  assert.ok(!r.reasons.includes('after_hours_escalation'));
});

test('draftTextBack EMERGENCY includes dispatch copy and business name', () => {
  const r = draftTextBack({ voicemailText: 'gas smell in the kitchen', businessName: 'Acme Roofing' });
  assert.strictEqual(r.tier, 'EMERGENCY');
  assert.ok(r.message.includes('Acme Roofing'));
  assert.ok(/dispatch/i.test(r.message));
});

test('draftTextBack QUOTE includes estimate copy', () => {
  const r = draftTextBack({ voicemailText: 'just looking for pricing', businessName: 'Acme Roofing' });
  assert.strictEqual(r.tier, 'QUOTE');
  assert.ok(/estimate/i.test(r.message));
});

test('draftTextBack UNKNOWN asks the open-ended question', () => {
  const r = draftTextBack({ voicemailText: 'call me back please' });
  assert.strictEqual(r.tier, 'UNKNOWN');
  assert.ok(/DISPATCH/.test(r.message) && /ESTIMATE/.test(r.message));
});

test('draftTextBack falls back to generic business name when missing', () => {
  const r = draftTextBack({ voicemailText: '' });
  assert.ok(r.message.includes('our team'));
});

console.log(passed + ' passed');
if (process.exitCode === 1) {
  console.error('SELFTEST FAILED');
} else {
  console.log('SELFTEST OK');
}
