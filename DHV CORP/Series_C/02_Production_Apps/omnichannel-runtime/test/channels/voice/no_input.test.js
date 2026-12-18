'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { createNoInputMonitor } = require('../../../src/channels/voice/no_input');

test('Module structure and invariants', () => {
  const filePath = path.resolve(__dirname, '../../../src/channels/voice/no_input.js');
  const content = fs.readFileSync(filePath, 'utf8');

  assert.equal(typeof createNoInputMonitor, 'function');
  assert.equal(/Date\.now/.test(content), false, 'no_input.js must not contain Date.now');
  assert.equal(/console\./.test(content), false, 'no_input.js must not contain console.*');
  assert.equal(/process\.env/.test(content), false, 'no_input.js must not contain process.env');
});

test('DoD: arm, 7000ms, arm, 7000ms, arm, 7000ms produces callback sequence onReprompt(1), onReprompt(2), onGiveUp()', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const events = [];
  const monitor = createNoInputMonitor({
    onReprompt: (n) => events.push(['reprompt', n]),
    onGiveUp: () => events.push(['giveUp']),
    silenceMs: 7000,
    maxReprompts: 2,
  });

  // First arm & tick 7000ms -> onReprompt(1)
  monitor.arm();
  assert.equal(monitor.isArmed(), true);
  assert.deepEqual(events, []);

  t.mock.timers.tick(7000);
  assert.equal(monitor.isArmed(), false);
  assert.deepEqual(events, [['reprompt', 1]]);
  assert.equal(monitor.getRepromptCount(), 1);

  // Second arm & tick 7000ms -> onReprompt(2)
  monitor.arm();
  assert.equal(monitor.isArmed(), true);

  t.mock.timers.tick(7000);
  assert.equal(monitor.isArmed(), false);
  assert.deepEqual(events, [
    ['reprompt', 1],
    ['reprompt', 2],
  ]);
  assert.equal(monitor.getRepromptCount(), 2);

  // Third arm & tick 7000ms -> onGiveUp()
  monitor.arm();
  assert.equal(monitor.isArmed(), true);

  t.mock.timers.tick(7000);
  assert.equal(monitor.isArmed(), false);
  assert.deepEqual(events, [
    ['reprompt', 1],
    ['reprompt', 2],
    ['giveUp'],
  ]);
  assert.equal(monitor.getRepromptCount(), 3);

  // Once given up, arm() does not schedule further timeouts
  monitor.arm();
  assert.equal(monitor.isArmed(), false);
  t.mock.timers.tick(10000);
  assert.equal(events.length, 3);
});

test('DoD: At 6999ms after arm() no callback has been called', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const events = [];
  const monitor = createNoInputMonitor({
    onReprompt: (n) => events.push(['reprompt', n]),
    onGiveUp: () => events.push(['giveUp']),
    silenceMs: 7000,
  });

  monitor.arm();
  assert.equal(monitor.isArmed(), true);

  t.mock.timers.tick(6999);
  assert.equal(events.length, 0, 'No callback should be called before 7000ms');
  assert.equal(monitor.isArmed(), true);

  t.mock.timers.tick(1);
  assert.deepEqual(events, [['reprompt', 1]]);
  assert.equal(monitor.isArmed(), false);
});

test('disarm() cancels pending timeout and prevents reprompt', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const events = [];
  const monitor = createNoInputMonitor({
    onReprompt: (n) => events.push(['reprompt', n]),
    onGiveUp: () => events.push(['giveUp']),
    silenceMs: 7000,
  });

  monitor.arm();
  assert.equal(monitor.isArmed(), true);

  t.mock.timers.tick(3000);
  // Caller speaks (speechStart or DTMF received)
  monitor.disarm();
  assert.equal(monitor.isArmed(), false);

  t.mock.timers.tick(10000);
  assert.deepEqual(events, [], 'No event should be emitted after disarm()');
});

test('reset() clears reprompt count and allows clean restart', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const events = [];
  const monitor = createNoInputMonitor({
    onReprompt: (n) => events.push(['reprompt', n]),
    onGiveUp: () => events.push(['giveUp']),
    silenceMs: 7000,
    maxReprompts: 2,
  });

  monitor.arm();
  t.mock.timers.tick(7000);
  assert.equal(monitor.getRepromptCount(), 1);

  // User speaks and provides answer, resetting monitor
  monitor.reset();
  assert.equal(monitor.getRepromptCount(), 0);
  assert.equal(monitor.isArmed(), false);

  // Next arm restarts from 1
  monitor.arm();
  t.mock.timers.tick(7000);
  assert.deepEqual(events, [
    ['reprompt', 1],
    ['reprompt', 1],
  ]);
  assert.equal(monitor.getRepromptCount(), 1);
});

test('supports explicitly injected timers object', () => {
  let scheduledCallback = null;
  let scheduledDelay = null;
  let cleared = false;

  const mockTimers = {
    setTimeout: (fn, ms) => {
      scheduledCallback = fn;
      scheduledDelay = ms;
      return 12345;
    },
    clearTimeout: (id) => {
      if (id === 12345) cleared = true;
    },
  };

  const events = [];
  const monitor = createNoInputMonitor({
    timers: mockTimers,
    onReprompt: (n) => events.push(['reprompt', n]),
    onGiveUp: () => events.push(['giveUp']),
    silenceMs: 5000,
  });

  monitor.arm();
  assert.equal(scheduledDelay, 5000);
  assert.equal(typeof scheduledCallback, 'function');

  monitor.disarm();
  assert.equal(cleared, true);
});
