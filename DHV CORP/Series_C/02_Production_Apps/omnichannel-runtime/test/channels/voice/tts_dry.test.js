'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { createDryTts } = require('../../../src/channels/voice/tts_dry');
const { assertTtsPort } = require('../../../src/channels/voice/tts_port');

test('tts_dry: source module contains zero process.env', () => {
  const sourcePath = path.resolve(__dirname, '../../../src/channels/voice/tts_dry.js');
  const source = fs.readFileSync(sourcePath, 'utf8');
  assert.equal(source.includes('process.env'), false, 'tts_dry.js must not contain process.env');
});

test('tts_port: assertTtsPort validates interface contract', () => {
  assert.throws(() => assertTtsPort(null), /TtsPort must be an object/);
  assert.throws(() => assertTtsPort({}), /TtsPort must implement synthesize/);
  const dry = createDryTts();
  assert.strictEqual(assertTtsPort(dry), dry);
});

test('tts_dry: DoD assertion - hello world resolves 3520-byte Buffer of 0xff and records text', async () => {
  const dry = createDryTts();
  const buf = await dry.synthesize('hello world', { locale: 'es' });

  assert.ok(Buffer.isBuffer(buf), 'result must be a Buffer');
  assert.equal(buf.length, 3520, 'buffer must be exactly 3520 bytes');

  for (let i = 0; i < buf.length; i++) {
    assert.equal(buf[i], 0xff, `byte at index ${i} must be 0xff`);
  }

  assert.equal(dry.texts.length, 1);
  assert.equal(dry.texts[0], 'hello world');
  assert.equal(dry.records.length, 1);
  assert.equal(dry.records[0].text, 'hello world');
  assert.equal(dry.records[0].locale, 'es');
  assert.equal(dry.records[0].bytes, 3520);
});

test('tts_dry: single word and multi-word duration calculation', async () => {
  const dry = createDryTts();
  // 1 word: 1 * 220 = 220 ms -> 11 frames of 160 = 1760 bytes
  const buf1 = await dry.synthesize('hello');
  assert.equal(buf1.length, 1760);

  // 3 words: 3 * 220 = 660 ms -> 33 frames of 160 = 5280 bytes
  const buf3 = await dry.synthesize('one two three');
  assert.equal(buf3.length, 5280);
});

test('tts_dry: respects maxMs duration cap', async () => {
  const dry = createDryTts({ maxMs: 1000 });
  // 10 words would be 2200 ms, capped at 1000 ms -> 50 frames of 160 = 8000 bytes
  const buf = await dry.synthesize('one two three four five six seven eight nine ten');
  assert.equal(buf.length, 8000);
});

test('tts_dry: abort signal support', async () => {
  const dry = createDryTts();
  const controller = new AbortController();
  controller.abort();

  await assert.rejects(
    async () => {
      await dry.synthesize('test message', { signal: controller.signal });
    },
    /Synthesis aborted/
  );
});
