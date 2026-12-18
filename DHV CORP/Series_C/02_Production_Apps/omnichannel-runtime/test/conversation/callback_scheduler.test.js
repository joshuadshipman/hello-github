'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { createCallbackScheduler } = require('../../src/conversation/callback_scheduler');
const { createMemoryRepos } = require('../../src/persistence/memory');
const { fixedClock } = require('../../src/contracts/clock');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

const TENANT = 'ten_cb_test';
const CONV_ID = 'cnv_cb_100';
const TO_NUMBER = '+15559998888';
const BASE_TIME = '2026-10-05T12:00:00.000Z';

/**
 * Creates an in-memory test harness with fixed clock and recording fake placeCall.
 *
 * @param {object} [opts={}]
 * @param {string} [opts.startIso=BASE_TIME]
 * @param {Function} [opts.callBehavior] - Custom mock implementation for placeCall
 * @returns {object} Test context
 */
function createHarness(opts = {}) {
  const clock = fixedClock(opts.startIso || BASE_TIME);
  const repos = createMemoryRepos();
  const placedCalls = [];

  const placeCall = async (params) => {
    placedCalls.push({ ...params });
    if (typeof opts.callBehavior === 'function') {
      return await opts.callBehavior(params);
    }
    return {
      call_sid: `CA_test_${placedCalls.length}`
    };
  };

  const scheduler = createCallbackScheduler({
    repos,
    placeCall,
    clock
  });

  return {
    clock,
    repos,
    placeCall,
    placedCalls,
    scheduler
  };
}

describe('SMS-to-Voice Callback Scheduler (OMNI-SMS-021)', () => {
  describe('Factory & dependency validation', () => {
    it('throws CONFIG_MISSING when repos or callbacks repository is missing', () => {
      assert.throws(
        () => createCallbackScheduler({ placeCall: () => {} }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONFIG_MISSING
      );
    });

    it('throws CONFIG_MISSING when placeCall is missing or not a function', () => {
      const repos = createMemoryRepos();
      assert.throws(
        () => createCallbackScheduler({ repos }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONFIG_MISSING
      );
    });
  });

  describe('Input validation in schedule()', () => {
    it('throws VALIDATION_FAILED on missing or empty tenantId', async () => {
      const { scheduler } = createHarness();
      await assert.rejects(
        () => scheduler.schedule('', { conversationId: CONV_ID, toNumber: TO_NUMBER, notBefore: BASE_TIME, notAfter: BASE_TIME }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });

    it('throws VALIDATION_FAILED when notBefore is after notAfter', async () => {
      const { scheduler } = createHarness();
      await assert.rejects(
        () => scheduler.schedule(TENANT, {
          conversationId: CONV_ID,
          toNumber: TO_NUMBER,
          notBefore: '2026-10-05T14:00:00.000Z',
          notAfter: '2026-10-05T13:00:00.000Z'
        }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });
  });

  describe('DoD Requirement 1: Window enforcement (before not_before vs inside window)', () => {
    it('dials only when clock is inside window; before not_before zero calls placed', async () => {
      const { clock, scheduler, placedCalls, repos } = createHarness();

      // Window is from 13:00 to 14:00 (1h to 2h from BASE_TIME 12:00)
      const notBefore = '2026-10-05T13:00:00.000Z';
      const notAfter = '2026-10-05T14:00:00.000Z';

      const scheduledDoc = await scheduler.schedule(TENANT, {
        conversationId: CONV_ID,
        toNumber: TO_NUMBER,
        notBefore,
        notAfter
      });

      assert.equal(scheduledDoc.status, 'PENDING');
      assert.equal(scheduledDoc.attempts, 0);

      // Tick at 12:30 (before not_before)
      clock.advance(30 * 60 * 1000); // 12:30
      await scheduler.tick(clock.now());

      // Assert zero calls placed
      assert.equal(placedCalls.length, 0);
      const pendingDoc = await repos.callbacks.get(TENANT, scheduledDoc.callback_id);
      assert.equal(pendingDoc.status, 'PENDING');

      // Advance clock into window: 13:15
      clock.advance(45 * 60 * 1000); // 13:15
      await scheduler.tick(clock.now());

      // Assert call was placed once
      assert.equal(placedCalls.length, 1);
      assert.equal(placedCalls[0].tenantId, TENANT);
      assert.equal(placedCalls[0].toNumber, TO_NUMBER);
      assert.equal(placedCalls[0].conversationId, CONV_ID);

      // Assert document transitioned to DONE
      const doneDoc = await repos.callbacks.get(TENANT, scheduledDoc.callback_id);
      assert.equal(doneDoc.status, 'DONE');
      assert.equal(doneDoc.attempts, 1);
      assert.ok(doneDoc.completed_at);
      assert.equal(doneDoc.call_sid, 'CA_test_1');
    });
  });

  describe('DoD Requirement 2: Expired window failure', () => {
    it('marks document FAILED with zero calls when clock moves past not_after before dialing', async () => {
      const { clock, scheduler, placedCalls, repos } = createHarness();

      const notBefore = '2026-10-05T13:00:00.000Z';
      const notAfter = '2026-10-05T14:00:00.000Z';

      const scheduledDoc = await scheduler.schedule(TENANT, {
        conversationId: CONV_ID,
        toNumber: TO_NUMBER,
        notBefore,
        notAfter
      });

      // Advance clock directly past not_after to 14:05 without previous ticks
      clock.advance(125 * 60 * 1000); // 12:00 -> 14:05
      await scheduler.tick(clock.now());

      // Assert ZERO calls placed
      assert.equal(placedCalls.length, 0);

      // Assert document is FAILED with expired reason
      const failedDoc = await repos.callbacks.get(TENANT, scheduledDoc.callback_id);
      assert.equal(failedDoc.status, 'FAILED');
      assert.equal(failedDoc.failure_reason, 'EXPIRED_WINDOW');
    });
  });

  describe('DoD Requirement 3: Max 2 attempts retry policy', () => {
    it('retries on PROVIDER_UNAVAILABLE and ends FAILED after exactly 2 invocations', async () => {
      let callCount = 0;
      const { clock, scheduler, placedCalls, repos } = createHarness({
        callBehavior: async () => {
          callCount++;
          throw new OmniError(ERROR_CODES.PROVIDER_UNAVAILABLE, 'Telephony trunk unreachable');
        }
      });

      const notBefore = '2026-10-05T12:00:00.000Z';
      const notAfter = '2026-10-05T13:00:00.000Z';

      const scheduledDoc = await scheduler.schedule(TENANT, {
        conversationId: CONV_ID,
        toNumber: TO_NUMBER,
        notBefore,
        notAfter
      });

      // Tick 1 at 12:10: Attempt 1 fails
      clock.advance(10 * 60 * 1000); // 12:10
      await scheduler.tick(clock.now());

      assert.equal(placedCalls.length, 1);
      let doc1 = await repos.callbacks.get(TENANT, scheduledDoc.callback_id);
      assert.equal(doc1.attempts, 1);
      assert.equal(doc1.status, 'PENDING'); // still pending after 1 failure

      // Tick 2 at 12:20: Attempt 2 fails
      clock.advance(10 * 60 * 1000); // 12:20
      await scheduler.tick(clock.now());

      assert.equal(placedCalls.length, 2);
      let doc2 = await repos.callbacks.get(TENANT, scheduledDoc.callback_id);
      assert.equal(doc2.attempts, 2);
      assert.equal(doc2.status, 'FAILED'); // transitions to FAILED after 2 failures
      assert.equal(doc2.failure_reason, 'MAX_ATTEMPTS_EXCEEDED');

      // Tick 3 at 12:30: Document is already FAILED, zero further calls
      clock.advance(10 * 60 * 1000); // 12:30
      await scheduler.tick(clock.now());

      // Assert total calls placed remains strictly 2
      assert.equal(placedCalls.length, 2);
    });
  });

  describe('DoD Requirement 4: Static code invariants', () => {
    it('contains no createCall and no setTimeout in callback_scheduler.js', () => {
      const filePath = path.resolve(__dirname, '../../src/conversation/callback_scheduler.js');
      const content = fs.readFileSync(filePath, 'utf8');

      const matches = content.match(/createCall|setTimeout/g) || [];
      assert.equal(
        matches.length,
        0,
        `callback_scheduler.js must contain zero createCall and zero setTimeout (found ${matches.length})`
      );
    });

    it('contains zero process.env references', () => {
      const filePath = path.resolve(__dirname, '../../src/conversation/callback_scheduler.js');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.equal(content.includes('process.env'), false);
    });

    it('contains zero console.* statements', () => {
      const filePath = path.resolve(__dirname, '../../src/conversation/callback_scheduler.js');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.equal(/console\s*\.\s*(log|error|warn|info|debug)/.test(content), false);
    });
  });
});
