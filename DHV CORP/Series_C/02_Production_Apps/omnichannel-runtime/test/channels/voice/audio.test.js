'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const audio = require('../../../src/channels/voice/audio.js');
const { FRAME_BYTES, FRAME_MS, SILENCE_BYTE, makeSilence, toFrames, isVoiced } = audio;

test('audio constants match G.711 mu-law Twilio framing specs', () => {
  assert.equal(FRAME_BYTES, 160);
  assert.equal(FRAME_MS, 20);
  assert.equal(SILENCE_BYTE, 0xff);
  assert.equal(SILENCE_BYTE, 255);
});

test('makeSilence: creates correct frame counts and pads with mu-law digital silence', () => {
  const s20 = makeSilence(20);
  assert.equal(s20.length, 160);
  assert.ok(s20.every(b => b === 0xff));

  const s40 = makeSilence(40);
  assert.equal(s40.length, 320);
  assert.ok(s40.every(b => b === 0xff));

  const s10 = makeSilence(10);
  assert.equal(s10.length, 160);
  assert.ok(s10.every(b => b === 0xff));

  const s0 = makeSilence(0);
  assert.equal(s0.length, 160);
  assert.ok(s0.every(b => b === 0xff));
});

test('toFrames: splits exact frame multiples without padding', () => {
  assert.deepEqual(toFrames(Buffer.alloc(0)), []);

  const input160 = Buffer.alloc(160, 0x12);
  const frames1 = toFrames(input160);
  assert.equal(frames1.length, 1);
  assert.equal(frames1[0].length, 160);
  assert.ok(frames1[0].every(b => b === 0x12));

  const input320 = Buffer.concat([Buffer.alloc(160, 0x12), Buffer.alloc(160, 0x34)]);
  const frames2 = toFrames(input320);
  assert.equal(frames2.length, 2);
  assert.equal(frames2[0].length, 160);
  assert.equal(frames2[1].length, 160);
  assert.ok(frames2[0].every(b => b === 0x12));
  assert.ok(frames2[1].every(b => b === 0x34));
});

test('toFrames: pads partial last frame with mu-law digital silence (0xff)', () => {
  const partial100 = Buffer.alloc(100, 0x55);
  const framesPartial = toFrames(partial100);
  assert.equal(framesPartial.length, 1);
  assert.equal(framesPartial[0].length, 160);
  assert.equal(framesPartial[0].subarray(0, 100).every(b => b === 0x55), true);
  assert.equal(framesPartial[0].subarray(100).every(b => b === 0xff), true);

  const partial200 = Buffer.concat([Buffer.alloc(160, 0x77), Buffer.alloc(40, 0x88)]);
  const frames200 = toFrames(partial200);
  assert.equal(frames200.length, 2);
  assert.equal(frames200[0].length, 160);
  assert.equal(frames200[1].length, 160);
  assert.ok(frames200[0].every(b => b === 0x77));
  assert.equal(frames200[1].subarray(0, 40).every(b => b === 0x88), true);
  assert.equal(frames200[1].subarray(40).every(b => b === 0xff), true);
});

test('isVoiced: detects voiced audio above 20% non-silent energy threshold', () => {
  assert.equal(isVoiced(null), false);
  assert.equal(isVoiced(Buffer.alloc(0)), false);

  const silent0xff = Buffer.alloc(160, 0xff);
  assert.equal(isVoiced(silent0xff), false);

  const silent0x7f = Buffer.alloc(160, 0x7f);
  assert.equal(isVoiced(silent0x7f), false);

  // 15% non-silent -> false (threshold is >20%)
  const lowEnergy = Buffer.alloc(100, 0xff);
  lowEnergy.fill(0x10, 0, 15);
  assert.equal(isVoiced(lowEnergy), false);

  // 25% non-silent -> true
  const voicedEnergy = Buffer.alloc(100, 0xff);
  voicedEnergy.fill(0x10, 0, 25);
  assert.equal(isVoiced(voicedEnergy), true);
});

test('audio.js is pure: contains 0 occurrences of require(', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '../../../src/channels/voice/audio.js'),
    'utf8'
  );
  assert.equal(/require\(/.test(src), false);
});
