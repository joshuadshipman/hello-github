'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { createDtmfCollector } = require('../../../src/channels/voice/dtmf');

function makeMockTimers() {
  let currentTime = 0;
  let nextId = 1;
  const timers = new Map();

  return {
    setTimeout: (fn, delay) => {
      const id = nextId++;
      timers.set(id, { fn, at: currentTime + delay });
      return id;
    },
    clearTimeout: (id) => {
      timers.delete(id);
    },
    tick: (ms) => {
      currentTime += ms;
      for (const [id, timer] of Array.from(timers.entries())) {
        if (timer.at <= currentTime) {
          timers.delete(id);
          timer.fn();
        }
      }
    },
    now: () => currentTime,
    pendingCount: () => timers.size
  };
}

test('pressing 1, 2, 3, # during collect({maxDigits: 10}) resolves 123 and appends 4 dtmf.received events', async () => {
  const events = [];
  const session = new EventEmitter();
  const collector = createDtmfCollector({ session, events });

  const collectPromise = collector.collect({ maxDigits: 10 });

  session.emit('dtmf', '1');
  session.emit('dtmf', '2');
  session.emit('dtmf', '3');
  session.emit('dtmf', '#');

  const result = await collectPromise;
  assert.equal(result, '123');

  assert.equal(events.length, 4);
  for (let i = 0; i < 4; i++) {
    assert.equal(events[i].type, 'dtmf.received');
    assert.ok(
      events[i].idempotency_key.endsWith(`:${i + 1}`),
      `key ${events[i].idempotency_key} must end with :${i + 1}`
    );
  }
  assert.equal(events[0].payload.digits, '1');
  assert.equal(events[1].payload.digits, '2');
  assert.equal(events[2].payload.digits, '3');
  assert.equal(events[3].payload.digits, '#');
});

test('with no key pressed, resolves null exactly when mock clock reaches timeoutMs', async () => {
  const mockTimers = makeMockTimers();
  const collector = createDtmfCollector({ timers: mockTimers });

  let resolved = false;
  let value = undefined;

  const p = collector.collect({ maxDigits: 10, timeoutMs: 3000 }).then((val) => {
    resolved = true;
    value = val;
  });

  mockTimers.tick(2999);
  await new Promise((r) => setImmediate(r));
  assert.equal(resolved, false, 'must not resolve before timeoutMs');

  mockTimers.tick(1);
  await p;
  assert.equal(resolved, true, 'must resolve when reaching timeoutMs');
  assert.equal(value, null, 'must resolve null when no key pressed');
});

test('reaches maxDigits without terminator and resolves immediately', async () => {
  const events = [];
  const session = {};
  const collector = createDtmfCollector({ session, events });

  const p = collector.collect({ maxDigits: 4, terminator: '#' });

  session.dtmf('5');
  session.dtmf('6');
  session.dtmf('7');
  session.dtmf('8');

  const result = await p;
  assert.equal(result, '5678');
  assert.equal(events.length, 4);
  assert.ok(events[3].idempotency_key.endsWith(':4'));
});

test('keys pressed without terminator resolve accumulated digits on timeout', async () => {
  const mockTimers = makeMockTimers();
  const collector = createDtmfCollector({ timers: mockTimers });

  const p = collector.collect({ maxDigits: 10, timeoutMs: 5000 });

  collector.handleDigit('9');
  collector.handleDigit('8');

  mockTimers.tick(5000);
  const result = await p;
  assert.equal(result, '98');
});

test('digits received outside collect append dtmf.received events with sequential keys', () => {
  const events = [];
  const collector = createDtmfCollector({ events });

  collector.handleDigit('4');
  collector.handleDigit('5');

  assert.equal(events.length, 2);
  assert.equal(events[0].idempotency_key, 'dtmf:1');
  assert.equal(events[1].idempotency_key, 'dtmf:2');
});

test('early resolution on terminator clears pending timeout timer', async () => {
  const mockTimers = makeMockTimers();
  const collector = createDtmfCollector({ timers: mockTimers });

  const p = collector.collect({ maxDigits: 5, terminator: '#', timeoutMs: 10000 });
  assert.equal(mockTimers.pendingCount(), 1);

  collector.handleDigit('1');
  collector.handleDigit('#');

  const result = await p;
  assert.equal(result, '1');
  assert.equal(mockTimers.pendingCount(), 0, 'timer must be cleared');
});

test('abort signal cancels active collection and resolves null', async () => {
  const mockTimers = makeMockTimers();
  const collector = createDtmfCollector({ timers: mockTimers });
  const ac = new AbortController();

  const p = collector.collect({ timeoutMs: 5000, signal: ac.signal });
  assert.equal(mockTimers.pendingCount(), 1);

  ac.abort();
  const result = await p;
  assert.equal(result, null);
  assert.equal(mockTimers.pendingCount(), 0);
});

test('source module contains zero console.* and zero process.env', () => {
  const srcPath = path.resolve(__dirname, '../../../src/channels/voice/dtmf.js');
  const content = fs.readFileSync(srcPath, 'utf8');

  assert.equal(/console\./.test(content), false, 'zero console.*');
  assert.equal(/process\.env/.test(content), false, 'zero process.env');
});
