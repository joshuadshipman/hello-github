'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  STATES,
  EVENTS,
  DEFAULTS,
  computeBackoffDelay,
  applyJitter,
  computeDelay,
  createEventDeduplicator,
  createReconnectMachine
} = require('../../widget/lib/reconnect.js');

test('Reconnection State Machine & Event Deduplication (OMNI-CHAT-021)', async (t) => {

  await t.test('exports canonical states, events, and default configurations', () => {
    assert.deepEqual(Object.keys(STATES).sort(), ['CLOSED', 'CONNECTING', 'IDLE', 'OFFLINE', 'OPEN', 'RECONNECTING']);
    assert.equal(STATES.IDLE, 'idle');
    assert.equal(STATES.CONNECTING, 'connecting');
    assert.equal(STATES.OPEN, 'open');
    assert.equal(STATES.RECONNECTING, 'reconnecting');
    assert.equal(STATES.OFFLINE, 'offline');
    assert.equal(STATES.CLOSED, 'closed');

    assert.equal(DEFAULTS.baseDelayMs, 1000);
    assert.equal(DEFAULTS.maxDelayMs, 30000);
    assert.equal(DEFAULTS.jitterRatio, 0.2);
  });

  await t.test('computeBackoffDelay calculates exponential backoff capped at maxDelayMs', () => {
    assert.equal(computeBackoffDelay(1), 1000);
    assert.equal(computeBackoffDelay(2), 2000);
    assert.equal(computeBackoffDelay(3), 4000);
    assert.equal(computeBackoffDelay(4), 8000);
    assert.equal(computeBackoffDelay(5), 16000);
    assert.equal(computeBackoffDelay(6), 30000); // capped at 30s
    assert.equal(computeBackoffDelay(10), 30000); // still capped

    // Custom options
    const custom = { baseDelayMs: 500, maxDelayMs: 5000 };
    assert.equal(computeBackoffDelay(1, custom), 500);
    assert.equal(computeBackoffDelay(2, custom), 1000);
    assert.equal(computeBackoffDelay(4, custom), 4000);
    assert.equal(computeBackoffDelay(5, custom), 5000);

    // Range checks
    assert.throws(() => computeBackoffDelay(0), RangeError);
    assert.throws(() => computeBackoffDelay(-1), RangeError);
  });

  await t.test('applyJitter produces bounded symmetric jitter using injected random source', () => {
    const delay = 10000;
    const opts = { jitterRatio: 0.2, maxDelayMs: 30000 };

    // sample = 0.5 -> offset = 0 -> exact delay
    const exact = applyJitter(delay, opts, () => 0.5);
    assert.equal(exact, 10000);

    // sample = 0.0 -> minimum delay = 10000 - 2000 = 8000
    const min = applyJitter(delay, opts, () => 0.0);
    assert.equal(min, 8000);

    // sample = 0.99999 -> maximum delay approaches 12000
    const max = applyJitter(delay, opts, () => 0.99999);
    assert.ok(max > 11990 && max <= 12000);

    // Clamps to maxDelayMs
    const clamped = applyJitter(30000, opts, () => 0.9);
    assert.equal(clamped, 30000);
  });

  await t.test('computeDelay combines exponential backoff with jitter', () => {
    const deterministicMid = () => 0.5;
    assert.equal(computeDelay(1, {}, deterministicMid), 1000);
    assert.equal(computeDelay(2, {}, deterministicMid), 2000);
    assert.equal(computeDelay(3, {}, deterministicMid), 4000);
    assert.equal(computeDelay(6, {}, deterministicMid), 30000);
  });

  await t.test('createEventDeduplicator records seen events and bounds ring capacity', () => {
    const dedup = createEventDeduplicator(3);
    assert.equal(dedup.size(), 0);

    // First appearance: returns true (fresh)
    assert.equal(dedup.track('evt_1'), true);
    assert.equal(dedup.track('evt_2'), true);
    assert.equal(dedup.has('evt_1'), true);
    assert.equal(dedup.has('evt_2'), true);
    assert.equal(dedup.has('evt_3'), false);

    // Duplicate appearance: returns false
    assert.equal(dedup.track('evt_1'), false);
    assert.equal(dedup.size(), 2);

    // Third event
    assert.equal(dedup.track('evt_3'), true);
    assert.equal(dedup.size(), 3);

    // Fourth event exceeds capacity of 3 -> evicts oldest ('evt_1')
    assert.equal(dedup.track('evt_4'), true);
    assert.equal(dedup.size(), 3);
    assert.equal(dedup.has('evt_1'), false); // evicted
    assert.equal(dedup.has('evt_2'), true);
    assert.equal(dedup.has('evt_4'), true);

    // Clear
    dedup.clear();
    assert.equal(dedup.size(), 0);
    assert.equal(dedup.has('evt_2'), false);
  });

  await t.test('createReconnectMachine manages lifecycle and drop/retry transitions', () => {
    let scheduledDelay = null;
    let scheduledFn = null;
    let cancelledId = null;
    let transitionLog = [];

    const machine = createReconnectMachine({
      options: { baseDelayMs: 1000, maxDelayMs: 30000 },
      random: () => 0.5,
      schedule: (fn, delay) => {
        scheduledFn = fn;
        scheduledDelay = delay;
        return 999;
      },
      cancel: (id) => {
        cancelledId = id;
      },
      onStateChange: (change) => {
        transitionLog.push(change);
      }
    });

    assert.equal(machine.getState(), STATES.IDLE);
    assert.equal(machine.getAttempt(), 0);

    // 1. Connect
    machine.dispatch(EVENTS.CONNECT);
    assert.equal(machine.getState(), STATES.CONNECTING);

    // 2. Stream Opened
    machine.dispatch(EVENTS.OPENED);
    assert.equal(machine.getState(), STATES.OPEN);
    assert.equal(machine.getAttempt(), 0);

    // 3. Message received -> tracks lastEventId
    const res1 = machine.dispatch(EVENTS.MESSAGE, { id: 'evt_001', text: 'Hello' });
    assert.equal(res1.lastEventId, 'evt_001');
    assert.equal(res1.isDuplicate, false);
    assert.equal(machine.getLastEventId(), 'evt_001');

    // 4. Duplicate message received -> detected
    const res2 = machine.dispatch(EVENTS.MESSAGE, { id: 'evt_001', text: 'Hello' });
    assert.equal(res2.isDuplicate, true);

    // 5. Connection drop -> transitions to RECONNECTING with backoff attempt 1
    machine.dispatch(EVENTS.DROP);
    assert.equal(machine.getState(), STATES.RECONNECTING);
    assert.equal(machine.getAttempt(), 1);
    assert.equal(scheduledDelay, 1000);
    assert.ok(machine.snapshot().hasPendingTimer);

    // 6. Timer fires -> transitions to CONNECTING
    assert.equal(typeof scheduledFn, 'function');
    scheduledFn();
    assert.equal(machine.getState(), STATES.CONNECTING);
    assert.equal(machine.snapshot().hasPendingTimer, false);

    // 7. Re-connected successfully
    machine.dispatch(EVENTS.OPENED);
    assert.equal(machine.getState(), STATES.OPEN);
    assert.equal(machine.getAttempt(), 0);
  });

  await t.test('createReconnectMachine handles offline and online network transitions', () => {
    let cancelledId = null;

    const machine = createReconnectMachine({
      random: () => 0.5,
      schedule: (fn, delay) => 123,
      cancel: (id) => { cancelledId = id; }
    });

    machine.dispatch(EVENTS.CONNECT);
    machine.dispatch(EVENTS.OPENED);
    assert.equal(machine.getState(), STATES.OPEN);

    // Stream drops -> enters reconnecting
    machine.dispatch(EVENTS.DROP);
    assert.equal(machine.getState(), STATES.RECONNECTING);

    // Browser goes offline -> transitions to OFFLINE and cancels timer
    machine.dispatch(EVENTS.OFFLINE);
    assert.equal(machine.getState(), STATES.OFFLINE);
    assert.equal(cancelledId, 123);
    assert.equal(machine.snapshot().isOffline, true);

    // Dropping while offline does not trigger new schedule
    machine.dispatch(EVENTS.DROP);
    assert.equal(machine.getState(), STATES.OFFLINE);

    // Browser comes back online -> transitions directly to CONNECTING
    machine.dispatch(EVENTS.ONLINE);
    assert.equal(machine.getState(), STATES.CONNECTING);
    assert.equal(machine.getAttempt(), 0);
  });

  await t.test('createReconnectMachine respects maxAttempts limit', () => {
    const machine = createReconnectMachine({
      options: { maxAttempts: 2, baseDelayMs: 500 },
      random: () => 0.5
    });

    machine.dispatch(EVENTS.CONNECT);
    machine.dispatch(EVENTS.DROP); // attempt 1
    assert.equal(machine.getState(), STATES.RECONNECTING);
    assert.equal(machine.getAttempt(), 1);

    machine.dispatch(EVENTS.TIMER_FIRED);
    machine.dispatch(EVENTS.DROP); // attempt 2
    assert.equal(machine.getState(), STATES.RECONNECTING);
    assert.equal(machine.getAttempt(), 2);

    machine.dispatch(EVENTS.TIMER_FIRED);
    machine.dispatch(EVENTS.DROP); // attempt 3 > maxAttempts -> CLOSED
    assert.equal(machine.getState(), STATES.CLOSED);
    assert.equal(machine.isClosed(), true);
  });

  await t.test('createReconnectMachine supports initialLastEventId for transcript restore', () => {
    const machine = createReconnectMachine({
      initialLastEventId: 'evt_restored_999'
    });
    assert.equal(machine.getLastEventId(), 'evt_restored_999');

    machine.setLastEventId('evt_restored_1000');
    assert.equal(machine.getLastEventId(), 'evt_restored_1000');
  });

  await t.test('clean-room compliance: verify zero process.env, zero console, zero Math.random', () => {
    const filePath = path.resolve(__dirname, '../../widget/lib/reconnect.js');
    const source = fs.readFileSync(filePath, 'utf8');

    assert.equal(source.includes('process.env'), false, 'reconnect.js must not contain process.env');
    assert.equal(source.includes('console.'), false, 'reconnect.js must not contain console.*');
    assert.equal(source.includes('Math.random'), false, 'reconnect.js must not contain Math.random');
  });

  await t.test('aa_chat_widget.js streaming client & transcript restore invariants', () => {
    const widgetPath = path.resolve(__dirname, '../../widget/aa_chat_widget.js');
    const source = fs.readFileSync(widgetPath, 'utf8');

    // Streaming client uses ReadableStream and TextDecoder
    assert.ok(source.includes('getReader()'), 'widget must use getReader() for ReadableStream consumption');
    assert.ok(source.includes('TextDecoder'), 'widget must use TextDecoder for SSE chunk decoding');
    assert.ok(source.includes('/chat/stream'), 'widget must connect to /chat/stream');
    assert.ok(source.includes('Last-Event-ID'), 'widget must send Last-Event-ID on resume');

    // Transcript restoration
    assert.ok(source.includes('/chat/transcript'), 'widget must restore transcript via /chat/transcript');

    // Multi-event handling
    assert.ok(source.includes('typing'), 'widget must handle typing events');
    assert.ok(source.includes('message.sent') || source.includes('message'), 'widget must handle message.sent events');
    assert.ok(source.includes('delivery'), 'widget must handle delivery events');
    assert.ok(source.includes('handoff'), 'widget must handle handoff events');

    // UI elements for reconnection and typing
    assert.ok(source.includes('aa-connection-banner'), 'widget must include aa-connection-banner markup');
    assert.ok(source.includes('aa-typing-indicator') || source.includes('aa-typing-bubble'), 'widget must include typing indicator markup');

    // Clean-room on aa_chat_widget.js
    assert.equal(source.includes('process.env'), false, 'widget must not contain process.env');
    assert.equal(source.includes('console.'), false, 'widget must not contain console.*');
    assert.equal(source.includes('Math.random'), false, 'widget must not contain Math.random');
  });
});

