'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createScriptedStt } = require('../../../src/channels/voice/stt_scripted');
const { assertSttPort } = require('../../../src/channels/voice/stt_port');

test('assertSttPort returns the same scripted instance', () => {
  const port = createScriptedStt({ script: [] });
  assert.equal(assertSttPort(port), port);
});

test('assertSttPort rejects non-port values', () => {
  assert.throws(() => assertSttPort({}), TypeError);
  assert.throws(() => assertSttPort(null), TypeError);
});

test('emits scripted events in order at mocked times', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const port = createScriptedStt({
    endpointMs: 100,
    script: [
      { type: 'speechStart', delayMs: 50 },
      { type: 'transcript', text: 'hello', confidence: 0.9, delayMs: 200 },
      { type: 'transcript', text: 'hello world' },
    ],
  });
  const seen = [];
  port.on('speechStart', () => seen.push(['speechStart']));
  port.on('transcript', (text, meta) => seen.push(['transcript', text, meta.confidence]));
  port.on('error', (err) => seen.push(['error', err.message]));

  port.write(Buffer.alloc(4));
  assert.deepEqual(seen, []);

  t.mock.timers.tick(49);
  assert.deepEqual(seen, []);
  t.mock.timers.tick(1);
  assert.deepEqual(seen, [['speechStart']]);

  t.mock.timers.tick(200);
  assert.deepEqual(seen, [['speechStart'], ['transcript', 'hello', 0.9]]);

  t.mock.timers.tick(100);
  assert.deepEqual(seen, [
    ['speechStart'],
    ['transcript', 'hello', 0.9],
    ['transcript', 'hello world', 1],
  ]);
});

test('error steps emit an Error event', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const port = createScriptedStt({
    endpointMs: 10,
    script: [{ type: 'error', message: 'decoder fault' }],
  });
  const errors = [];
  port.on('error', (err) => errors.push(err.message));
  port.write(Buffer.alloc(1));
  t.mock.timers.tick(10);
  assert.deepEqual(errors, ['decoder fault']);
});

test('repeated writes do not restart the script', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const port = createScriptedStt({
    endpointMs: 100,
    script: [{ type: 'transcript', text: 'once' }],
  });
  const seen = [];
  port.on('transcript', (text) => seen.push(text));
  port.write(Buffer.alloc(1));
  t.mock.timers.tick(50);
  port.write(Buffer.alloc(1));
  t.mock.timers.tick(50);
  port.write(Buffer.alloc(1));
  assert.deepEqual(seen, ['once']);
});

test('end() cancels pending steps and rejects further writes', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const port = createScriptedStt({
    endpointMs: 100,
    script: [{ type: 'transcript', text: 'never' }],
  });
  const seen = [];
  port.on('transcript', (text) => seen.push(text));
  port.write(Buffer.alloc(1));
  port.end();
  t.mock.timers.tick(1000);
  assert.deepEqual(seen, []);
  assert.throws(() => port.write(Buffer.alloc(1)), /after end/);
});

test('injected timers are used instead of globals', () => {
  const calls = [];
  const timers = {
    setTimeout: (fn, ms) => {
      calls.push(ms);
      fn();
      return 1;
    },
    clearTimeout: () => {},
  };
  const port = createScriptedStt({
    endpointMs: 7,
    timers,
    script: [{ type: 'speechStart' }],
  });
  let started = 0;
  port.on('speechStart', () => (started += 1));
  port.write(Buffer.alloc(1));
  assert.deepEqual(calls, [7]);
  assert.equal(started, 1);
});
