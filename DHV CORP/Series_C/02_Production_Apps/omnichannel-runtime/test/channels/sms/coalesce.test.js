'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createMessageCoalescer, DEFAULT_DEBOUNCE_MS, DEFAULT_MAX_WAIT_MS } = require('../../../src/channels/sms/coalesce');
const { ERROR_CODES, OmniError } = require('../../../src/contracts/errors');

const TENANT = 'ten_coalesce_test';
const CONV_A = 'conv_sms_burst_01';
const CONV_B = 'conv_sms_burst_02';

/**
 * Creates a deterministic, manual fake timer object for discrete millisecond advancement.
 *
 * @returns {object} Fake timers harness
 */
function createManualFakeTimers() {
  let currentTime = 0;
  let nextTimerId = 1;
  const scheduled = new Map();

  return {
    now() {
      return currentTime;
    },
    setTimeout(fn, delayMs) {
      const id = nextTimerId++;
      scheduled.set(id, {
        id,
        due: currentTime + delayMs,
        fn
      });
      return id;
    },
    clearTimeout(id) {
      scheduled.delete(id);
    },
    tick(ms) {
      const targetTime = currentTime + ms;
      while (true) {
        let earliest = null;
        for (const item of scheduled.values()) {
          if (item.due <= targetTime) {
            if (!earliest || item.due < earliest.due || (item.due === earliest.due && item.id < earliest.id)) {
              earliest = item;
            }
          }
        }
        if (!earliest) break;
        currentTime = earliest.due;
        scheduled.delete(earliest.id);
        earliest.fn();
      }
      currentTime = targetTime;
    },
    getScheduledCount() {
      return scheduled.size;
    }
  };
}

describe('SMS Burst Message Coalescer (OMNI-SMS-018)', () => {
  describe('Factory validation & Invariants', () => {
    it('throws CONFIG_MISSING when runTurn callback is not provided', () => {
      assert.throws(
        () => createMessageCoalescer(),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONFIG_MISSING
      );
      assert.throws(
        () => createMessageCoalescer({ runTurn: null }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONFIG_MISSING
      );
    });

    it('contains no bare setTimeout calls outside injected timers object', () => {
      const filePath = path.resolve(__dirname, '../../../src/channels/sms/coalesce.js');
      const content = fs.readFileSync(filePath, 'utf8');

      // Assert timers.setTimeout appears 1 or more times
      const timersSetTimeoutMatches = content.match(/timers\.setTimeout/g);
      assert.ok(
        timersSetTimeoutMatches && timersSetTimeoutMatches.length >= 1,
        'Expected at least one timers.setTimeout call'
      );

      // Assert bare setTimeout( is strictly absent
      const bareSetTimeoutMatches = content.match(/(?<!timers\.)(?<!globalThis\.)setTimeout\(/g);
      assert.equal(bareSetTimeoutMatches, null, 'coalesce.js must contain zero bare setTimeout calls');

      // Assert process.env is strictly absent
      const envMatches = content.match(/process\.env/g);
      assert.equal(envMatches, null, 'coalesce.js must contain zero process.env calls');

      // Assert console.* is strictly absent
      const consoleMatches = content.match(/console\./g);
      assert.equal(consoleMatches, null, 'coalesce.js must contain zero console calls');
    });
  });

  describe('DoD Requirement 1: 3 messages at 0s, 1s, 2s produce 1 run call at 6s with body "a\\nb\\nc"', () => {
    it('coalesces 3 rapid messages into one orchestrator turn at 6s with arrival-ordered newline bodies', async () => {
      const timers = createManualFakeTimers();
      const runCalls = [];
      const eventLog = [];

      const runTurn = async (payload) => {
        runCalls.push(payload);
      };

      const events = {
        async append(tenantId, evt) {
          eventLog.push({ tenantId, evt });
        }
      };

      const coalescer = createMessageCoalescer({
        runTurn,
        events,
        timers,
        debounceMs: 4000,
        maxWaitMs: 12000
      });

      // t = 0s: message 1 ('a')
      await coalescer({
        tenantId: TENANT,
        conversation_id: CONV_A,
        from: '+15555550100',
        to: '+15555550200',
        body: 'a'
      });

      assert.equal(runCalls.length, 0);
      assert.equal(eventLog.length, 1);
      assert.equal(eventLog[0].evt.type, 'message.received');

      // Advance to t = 1s: message 2 ('b')
      timers.tick(1000);
      await coalescer({
        tenantId: TENANT,
        conversation_id: CONV_A,
        from: '+15555550100',
        to: '+15555550200',
        body: 'b'
      });

      assert.equal(runCalls.length, 0);
      assert.equal(eventLog.length, 2);

      // Advance to t = 2s: message 3 ('c')
      timers.tick(1000);
      await coalescer({
        tenantId: TENANT,
        conversation_id: CONV_A,
        from: '+15555550100',
        to: '+15555550200',
        body: 'c'
      });

      assert.equal(runCalls.length, 0);
      assert.equal(eventLog.length, 3);

      // Advance to t = 5.999s: should still be quiet/waiting
      timers.tick(3999);
      assert.equal(runCalls.length, 0);

      // Advance 1ms to t = 6s: debounce period expires exactly at 2s + 4s = 6s
      timers.tick(1);
      assert.equal(runCalls.length, 1, 'Exactly one run call should be produced at 6s');

      const call = runCalls[0];
      assert.equal(call.body, 'a\nb\nc');
      assert.equal(call.text, 'a\nb\nc');
      assert.equal(call.conversation_id, CONV_A);
      assert.equal(call.message_count, 3);
      assert.equal(call.coalesced, true);

      // Advance further to t = 12s: maxWait must NOT fire an extra turn
      timers.tick(6000);
      assert.equal(runCalls.length, 1, 'No duplicate run call after maxWait expiration');
    });
  });

  describe('DoD Requirement 2: Steady stream arriving every 3s triggers mandatory flush at 12s', () => {
    it('flushes at 12s maxWait ceiling when debounce is continually reset', async () => {
      const timers = createManualFakeTimers();
      const runCalls = [];

      const runTurn = async (payload) => {
        runCalls.push(payload);
      };

      const coalescer = createMessageCoalescer({
        runTurn,
        timers,
        debounceMs: 4000,
        maxWaitMs: 12000
      });

      // t = 0s: message 0
      await coalescer({
        tenantId: TENANT,
        conversation_id: CONV_A,
        body: 'm0'
      });

      // t = 3s: message 1
      timers.tick(3000);
      await coalescer({
        tenantId: TENANT,
        conversation_id: CONV_A,
        body: 'm1'
      });
      assert.equal(runCalls.length, 0);

      // t = 6s: message 2
      timers.tick(3000);
      await coalescer({
        tenantId: TENANT,
        conversation_id: CONV_A,
        body: 'm2'
      });
      assert.equal(runCalls.length, 0);

      // t = 9s: message 3
      timers.tick(3000);
      await coalescer({
        tenantId: TENANT,
        conversation_id: CONV_A,
        body: 'm3'
      });
      assert.equal(runCalls.length, 0);

      // t = 11.999s: still buffering
      timers.tick(2999);
      assert.equal(runCalls.length, 0);

      // t = 12s: maxWait expires! Must flush regardless of debounce
      timers.tick(1);
      assert.equal(runCalls.length, 1, 'Mandatory flush at 12s must fire');

      const flushed = runCalls[0];
      assert.equal(flushed.body, 'm0\nm1\nm2\nm3');
      assert.equal(flushed.message_count, 4);

      // Messages after 12s start a fresh cycle
      timers.tick(1000); // t = 13s
      await coalescer({
        tenantId: TENANT,
        conversation_id: CONV_A,
        body: 'm4'
      });

      timers.tick(4000); // t = 17s: single message debounce fires
      assert.equal(runCalls.length, 2);
      assert.equal(runCalls[1].body, 'm4');
    });
  });

  describe('Multi-conversation isolation & Manual flush', () => {
    it('isolates buffers and debounce timers across distinct conversations', async () => {
      const timers = createManualFakeTimers();
      const runCalls = [];

      const runTurn = async (payload) => {
        runCalls.push(payload);
      };

      const coalescer = createMessageCoalescer({
        runTurn,
        timers,
        debounceMs: 4000,
        maxWaitMs: 12000
      });

      // Conv A gets message at 0s, 1s, 2s (due at 6s)
      await coalescer({ conversation_id: CONV_A, body: 'convA_1' });

      // Conv B gets single message at 0s (due at 4s)
      await coalescer({ conversation_id: CONV_B, body: 'convB_1' });

      timers.tick(1000); // t = 1s
      await coalescer({ conversation_id: CONV_A, body: 'convA_2' });

      timers.tick(1000); // t = 2s
      await coalescer({ conversation_id: CONV_A, body: 'convA_3' });

      // At t = 4s: Conv B debounces first
      timers.tick(2000);
      assert.equal(runCalls.length, 1);
      assert.equal(runCalls[0].conversation_id, CONV_B);
      assert.equal(runCalls[0].body, 'convB_1');

      // At t = 6s: Conv A debounces
      timers.tick(2000);
      assert.equal(runCalls.length, 2);
      assert.equal(runCalls[1].conversation_id, CONV_A);
      assert.equal(runCalls[1].body, 'convA_1\nconvA_2\nconvA_3');
    });

    it('supports immediate manual flush of active buffers', async () => {
      const timers = createManualFakeTimers();
      const runCalls = [];

      const coalescer = createMessageCoalescer({
        runTurn: async (p) => runCalls.push(p),
        timers
      });

      await coalescer({ conversation_id: CONV_A, body: 'immediate_1' });
      await coalescer({ conversation_id: CONV_A, body: 'immediate_2' });

      assert.equal(runCalls.length, 0);
      await coalescer.flush(CONV_A);

      assert.equal(runCalls.length, 1);
      assert.equal(runCalls[0].body, 'immediate_1\nimmediate_2');
    });

    it('supports two-argument runTurn(tenantId, payload) signature', async () => {
      const timers = createManualFakeTimers();
      let capturedTenant = null;
      let capturedPayload = null;

      const runTurn = async (tenantId, payload) => {
        capturedTenant = tenantId;
        capturedPayload = payload;
      };

      const coalescer = createMessageCoalescer({
        runTurn,
        timers,
        debounceMs: 1000
      });

      await coalescer(TENANT, { conversation_id: CONV_A, body: 'test_two_arg' });
      timers.tick(1000);

      assert.equal(capturedTenant, TENANT);
      assert.equal(capturedPayload.body, 'test_two_arg');
    });
  });
});
