'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { createBargeIn, createTurnGuard } = require('../../../RT/src/channels/voice/barge_in.js');

function scriptedNow(values) {
  let i = 0;
  return () => {
    if (i >= values.length) throw new Error('now() called more times than scripted');
    return values[i++];
  };
}

function makeFakes({ playing, nowValues = [] }) {
  const calls = [];
  const pump = {
    isPlaying: () => playing,
    cancel: () => calls.push('pump.cancel'),
  };
  const session = {
    clear: () => calls.push('session.clear'),
  };
  const appended = [];
  const events = {
    append: (evt) => {
      calls.push('events.append');
      appended.push(evt);
    },
  };
  const now = scriptedNow(nowValues);
  return { pump, session, events, now, calls, appended };
}

test('turnGuard: bump invalidates earlier turn ids', () => {
  const guard = createTurnGuard();
  const first = guard.current();
  assert.equal(guard.isStale(first), false);
  guard.bump();
  assert.equal(guard.isStale(first), true);
  assert.equal(guard.isStale(guard.current()), false);
});

test('stale reply is discarded after barge-in bumps the turn', () => {
  const { pump, session, events, now } = makeFakes({ playing: true, nowValues: [100, 142] });
  const barge = createBargeIn({ session, pump, events, now });
  const replyTurn = barge.turnGuard.current();
  barge.onSpeechStart();
  assert.equal(barge.turnGuard.isStale(replyTurn), true, 'reply from old turn must be stale');
});

test('playing pump: cancel, then clear, then one speech.barge_in with latency_ms', () => {
  const { pump, session, events, now, calls, appended } = makeFakes({
    playing: true,
    nowValues: [1000, 1037],
  });
  const barge = createBargeIn({ session, pump, events, now });
  const result = barge.onSpeechStart();

  assert.deepEqual(calls, ['pump.cancel', 'session.clear', 'events.append']);
  assert.equal(appended.length, 1);
  assert.equal(appended[0].type, 'speech.barge_in');
  assert.equal(appended[0].payload.latency_ms, 1037 - 1000);
  assert.deepEqual(result, { latency_ms: 37 });
});

test('silent pump: no clear, no cancel, no event', () => {
  const { pump, session, events, now, calls, appended } = makeFakes({ playing: false });
  const barge = createBargeIn({ session, pump, events, now });
  const before = barge.turnGuard.current();
  const result = barge.onSpeechStart();

  assert.equal(result, null);
  assert.deepEqual(calls, []);
  assert.equal(appended.length, 0);
  assert.equal(barge.turnGuard.current(), before, 'turn must not bump when bot is silent');
});

test('source contains neither Date.now nor setTimeout', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '../../../RT/src/channels/voice/barge_in.js'),
    'utf8'
  );
  assert.equal(/Date\.now/.test(src), false);
  assert.equal(/setTimeout/.test(src), false);
});
