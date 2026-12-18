'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { createFramePump } = require('../../../src/channels/voice/frame_pump');

test('frame_pump: source module contains zero process.env', () => {
  const sourcePath = path.resolve(__dirname, '../../../src/channels/voice/frame_pump.js');
  const source = fs.readFileSync(sourcePath, 'utf8');
  assert.equal(source.includes('process.env'), false, 'frame_pump.js must not contain process.env');
});

test('frame_pump: input validation', () => {
  assert.throws(() => createFramePump({}), /send must be a function/);
  assert.throws(() => createFramePump({ send: null }), /send must be a function/);
});

test('frame_pump: empty buffer resolves completed immediately', async () => {
  const pump = createFramePump({ send: () => {} });
  const res1 = await pump.play(null);
  assert.deepStrictEqual(res1, { completed: true });
  const res2 = await pump.play(Buffer.alloc(0));
  assert.deepStrictEqual(res2, { completed: true });
});

test('frame_pump: DoD assertion - 1600-byte buffer produces 10 send calls of 160 bytes and resolves completed: true', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

  const sendCalls = [];
  const pump = createFramePump({
    send: (frame) => sendCalls.push(frame)
  });

  const buf = Buffer.alloc(1600, 0xaa);
  assert.equal(pump.isPlaying(), false);

  const playPromise = pump.play(buf);
  assert.equal(pump.isPlaying(), true);

  // Tick through 10 frames (200 ms total)
  t.mock.timers.tick(200);

  const result = await playPromise;
  assert.deepStrictEqual(result, { completed: true });
  assert.equal(pump.isPlaying(), false);

  assert.equal(sendCalls.length, 10, 'must have exactly 10 send calls');
  for (let i = 0; i < sendCalls.length; i++) {
    assert.equal(sendCalls[i].length, 160, `frame ${i} must be 160 bytes`);
    assert.equal(sendCalls[i][0], 0xaa);
  }
});

test('frame_pump: DoD assertion - after cancel() send calls do not increase however far mock clock advances', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

  const sendCalls = [];
  const pump = createFramePump({
    send: (frame) => sendCalls.push(frame)
  });

  const buf = Buffer.alloc(1600, 0xbb);
  const playPromise = pump.play(buf);

  // Advance 60 ms -> 3 frames dispatched
  t.mock.timers.tick(60);
  assert.equal(sendCalls.length, 3);
  assert.equal(pump.isPlaying(), true);

  // Cancel playback
  pump.cancel();
  assert.equal(pump.isPlaying(), false);

  const result = await playPromise;
  assert.deepStrictEqual(result, { completed: false });

  // Advance mock clock far into the future (100,000 ms)
  t.mock.timers.tick(100000);

  // Assert send calls did not increase
  assert.equal(sendCalls.length, 3, 'no further frames must be sent after cancel');
  assert.equal(pump.isPlaying(), false);
});

test('frame_pump: drift correction compensates for timer delay', async () => {
  let virtualTime = 1000;
  const scheduledTimeouts = [];

  const fakeTimers = {
    setTimeout: (fn, delay) => {
      const handle = { fn, delay, due: virtualTime + delay, active: true };
      scheduledTimeouts.push(handle);
      return handle;
    },
    clearTimeout: (handle) => {
      if (handle) handle.active = false;
    }
  };

  const fakeNow = () => virtualTime;
  const sendCalls = [];

  const pump = createFramePump({
    send: (frame) => sendCalls.push(frame),
    timers: fakeTimers,
    now: fakeNow
  });

  const buf = Buffer.alloc(320); // 2 frames
  const playPromise = pump.play(buf);

  // First timer scheduled for 20 ms
  assert.equal(scheduledTimeouts.length, 1);
  assert.equal(scheduledTimeouts[0].delay, 20);

  // Simulate 5 ms drift (virtual time advances to 1025 instead of 1020)
  virtualTime = 1025;
  scheduledTimeouts[0].fn();
  assert.equal(sendCalls.length, 1);

  // Second timer should compensate for 5 ms drift: 20 - 5 = 15 ms delay
  assert.equal(scheduledTimeouts.length, 2);
  assert.equal(scheduledTimeouts[1].delay, 15);

  // Advance virtual time to 1040 (on time) and trigger
  virtualTime = 1040;
  scheduledTimeouts[1].fn();
  assert.equal(sendCalls.length, 2);

  const result = await playPromise;
  assert.deepStrictEqual(result, { completed: true });
});

test('frame_pump: playing a new buffer cancels existing playback', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

  const sendCalls = [];
  const pump = createFramePump({
    send: (f) => sendCalls.push(f)
  });

  const p1 = pump.play(Buffer.alloc(1600));
  t.mock.timers.tick(40); // 2 frames sent
  assert.equal(sendCalls.length, 2);

  // Start new play
  const p2 = pump.play(Buffer.alloc(320));
  const r1 = await p1;
  assert.deepStrictEqual(r1, { completed: false }, 'first play should be cancelled');

  t.mock.timers.tick(40); // 2 frames sent for p2
  const r2 = await p2;
  assert.deepStrictEqual(r2, { completed: true }, 'second play should complete');
  assert.equal(sendCalls.length, 4);
});
