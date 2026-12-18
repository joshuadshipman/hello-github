'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { createBatchDispatcher, createRateLimiter } = require('../../../src/channels/sms/batch_dispatcher');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');
const { fixedClock } = require('../../../src/contracts/clock');

const TENANT = 'ten_batch_test';
const FROM_A = '+15551110001';
const FROM_B = '+15552220002';
const TO_1 = '+15553330001';
const TO_2 = '+15553330002';
const TO_3 = '+15553330003';

/**
 * Creates a mock sender that records calls and supports simulated rejections.
 *
 * @param {Record<string, Error>} [rejections={}] - Map of idempotencyKey or to-number to Error
 * @returns {object} Mock sender
 */
function createMockSender(rejections = {}) {
  const calls = [];
  return {
    calls,
    async send(tenantId, params) {
      calls.push({ tenantId, params: { ...params } });

      const rejectKey = params.idempotencyKey || params.to;
      if (rejections[rejectKey]) {
        throw rejections[rejectKey];
      }

      return {
        message_id: `msg_${calls.length}`,
        event_id: `evt_${calls.length}`,
        provider_message_ref: `SM_prov_${calls.length}`,
        sid: `SM_prov_${calls.length}`,
        status: 'queued'
      };
    }
  };
}

describe('SMS: Batch Dispatcher with Rate Limiter (OMNI-SMS-017)', () => {
  describe('Factory validation', () => {
    it('throws CONFIG_MISSING when sender is missing or has no send method', () => {
      assert.throws(
        () => createBatchDispatcher(),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONFIG_MISSING
      );
      assert.throws(
        () => createBatchDispatcher({ sender: {} }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONFIG_MISSING
      );
    });
  });

  describe('Input validation', () => {
    it('throws VALIDATION_FAILED when tenantId is missing or empty', async () => {
      const sender = createMockSender();
      const dispatcher = createBatchDispatcher({ sender });

      await assert.rejects(
        () => dispatcher.dispatchBatch('', []),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
      await assert.rejects(
        () => dispatcher.dispatchBatch(null, []),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });

    it('throws VALIDATION_FAILED when messages is not an array', async () => {
      const sender = createMockSender();
      const dispatcher = createBatchDispatcher({ sender });

      await assert.rejects(
        () => dispatcher.dispatchBatch(TENANT, null),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
      await assert.rejects(
        () => dispatcher.dispatchBatch(TENANT, 'not-an-array'),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });

    it('returns empty result summary when messages array is empty', async () => {
      const sender = createMockSender();
      const dispatcher = createBatchDispatcher({ sender });

      const result = await dispatcher.dispatchBatch(TENANT, []);
      assert.deepEqual(result, {
        results: [],
        total: 0,
        sentCount: 0,
        failedCount: 0
      });
      assert.equal(sender.calls.length, 0);
    });
  });

  describe('Successful batch dispatch & idempotency preservation', () => {
    it('dispatches each message through sender.send and preserves idempotency keys', async () => {
      const sender = createMockSender();
      const dispatcher = createBatchDispatcher({
        sender,
        limiter: { intervalMs: 0 }
      });

      const messages = [
        {
          id: 'item_1',
          to: TO_1,
          from: FROM_A,
          body: 'Hello 1',
          idempotencyKey: 'idem_custom_key_1',
          purpose: 'MARKETING'
        },
        {
          id: 'item_2',
          to: TO_2,
          from: FROM_A,
          body: 'Hello 2',
          idempotencyKey: 'idem_custom_key_2',
          purpose: 'TRANSACTIONAL'
        },
        {
          id: 'item_3',
          to: TO_3,
          from: FROM_B,
          body: 'Hello 3',
          purpose: 'MARKETING'
        }
      ];

      const batchResult = await dispatcher.dispatchBatch(TENANT, messages);

      assert.equal(batchResult.total, 3);
      assert.equal(batchResult.sentCount, 3);
      assert.equal(batchResult.failedCount, 0);
      assert.equal(batchResult.results.length, 3);

      assert.equal(batchResult.results[0].id, 'item_1');
      assert.equal(batchResult.results[0].status, 'SENT');
      assert.equal(batchResult.results[0].error, null);
      assert.equal(batchResult.results[0].provider_message_ref, 'SM_prov_1');

      assert.equal(batchResult.results[1].id, 'item_2');
      assert.equal(batchResult.results[1].status, 'SENT');
      assert.equal(batchResult.results[1].error, null);
      assert.equal(batchResult.results[1].provider_message_ref, 'SM_prov_2');

      assert.equal(batchResult.results[2].id, 'item_3');
      assert.equal(batchResult.results[2].status, 'SENT');
      assert.equal(batchResult.results[2].error, null);
      assert.equal(batchResult.results[2].provider_message_ref, 'SM_prov_3');

      assert.equal(sender.calls.length, 3);
      assert.equal(sender.calls[0].params.idempotencyKey, 'idem_custom_key_1');
      assert.equal(sender.calls[1].params.idempotencyKey, 'idem_custom_key_2');
      assert.ok(sender.calls[2].params.idempotencyKey.includes('item_3'));
      assert.equal(sender.calls[0].params.to, TO_1);
      assert.equal(sender.calls[1].params.to, TO_2);
      assert.equal(sender.calls[2].params.to, TO_3);
    });
  });

  describe('Failure isolation', () => {
    it('isolates failures: individual rejection does not abort the remainder of the batch', async () => {
      const consentError = new OmniError(ERROR_CODES.CONSENT_REQUIRED, 'Consent revoked for recipient');
      const sender = createMockSender({
        idem_reject_2: consentError
      });

      const dispatcher = createBatchDispatcher({
        sender,
        limiter: { intervalMs: 0 }
      });

      const messages = [
        { id: 'msg_ok_1', to: TO_1, from: FROM_A, body: 'Msg 1', idempotencyKey: 'idem_ok_1' },
        { id: 'msg_fail_2', to: TO_2, from: FROM_A, body: 'Msg 2', idempotencyKey: 'idem_reject_2' },
        { id: 'msg_ok_3', to: TO_3, from: FROM_A, body: 'Msg 3', idempotencyKey: 'idem_ok_3' }
      ];

      const batchResult = await dispatcher.dispatchBatch(TENANT, messages);

      assert.equal(batchResult.total, 3);
      assert.equal(batchResult.sentCount, 2);
      assert.equal(batchResult.failedCount, 1);

      assert.equal(batchResult.results[0].id, 'msg_ok_1');
      assert.equal(batchResult.results[0].status, 'SENT');
      assert.equal(batchResult.results[0].error, null);

      assert.equal(batchResult.results[1].id, 'msg_fail_2');
      assert.equal(batchResult.results[1].status, 'FAILED');
      assert.equal(batchResult.results[1].error.code, ERROR_CODES.CONSENT_REQUIRED);
      assert.equal(batchResult.results[1].error.message, 'Consent revoked for recipient');
      assert.equal(batchResult.results[1].provider_message_ref, null);

      assert.equal(batchResult.results[2].id, 'msg_ok_3');
      assert.equal(batchResult.results[2].status, 'SENT');
      assert.equal(batchResult.results[2].error, null);
      assert.equal(batchResult.results[2].provider_message_ref, 'SM_prov_3');

      assert.equal(sender.calls.length, 3);
    });

    it('captures item validation failures (missing from) without aborting other messages', async () => {
      const sender = createMockSender();
      const dispatcher = createBatchDispatcher({
        sender,
        limiter: { intervalMs: 0 }
      });

      const messages = [
        { id: 'valid_1', to: TO_1, from: FROM_A, body: 'Valid message' },
        { id: 'bad_item_2', to: TO_2, body: 'Missing from' },
        null,
        { id: 'valid_3', to: TO_3, from: FROM_A, body: 'Another valid message' }
      ];

      const batchResult = await dispatcher.dispatchBatch(TENANT, messages);

      assert.equal(batchResult.total, 4);
      assert.equal(batchResult.sentCount, 2);
      assert.equal(batchResult.failedCount, 2);

      assert.equal(batchResult.results[0].status, 'SENT');
      assert.equal(batchResult.results[1].status, 'FAILED');
      assert.equal(batchResult.results[1].error.code, ERROR_CODES.VALIDATION_FAILED);
      assert.equal(batchResult.results[2].status, 'FAILED');
      assert.equal(batchResult.results[2].error.code, ERROR_CODES.VALIDATION_FAILED);
      assert.equal(batchResult.results[3].status, 'SENT');
    });
  });

  describe('Rate limiting per tenant number', () => {
    it('invokes injected limiter.acquire per originating tenant number with message context', async () => {
      const sender = createMockSender();
      const acquiredKeys = [];
      const limiter = {
        async acquire(key, meta) {
          acquiredKeys.push({ key, meta });
        }
      };

      const dispatcher = createBatchDispatcher({ sender, limiter });

      const messages = [
        { id: 'item_1', to: TO_1, from: FROM_A, body: 'Msg 1' },
        { id: 'item_2', to: TO_2, from: FROM_B, body: 'Msg 2' },
        { id: 'item_3', to: TO_3, from: FROM_A, body: 'Msg 3' }
      ];

      await dispatcher.dispatchBatch(TENANT, messages);

      assert.equal(acquiredKeys.length, 3);
      assert.equal(acquiredKeys[0].key, `${TENANT}:${FROM_A}`);
      assert.equal(acquiredKeys[0].meta.from, FROM_A);
      assert.equal(acquiredKeys[1].key, `${TENANT}:${FROM_B}`);
      assert.equal(acquiredKeys[1].meta.from, FROM_B);
      assert.equal(acquiredKeys[2].key, `${TENANT}:${FROM_A}`);
      assert.equal(acquiredKeys[2].meta.from, FROM_A);
    });

    it('built-in rate limiter throttles sends from the same number and isolates independent numbers', async () => {
      const clock = fixedClock('2026-10-05T12:00:00.000Z');
      const sleepDelays = [];
      const customSleep = async (ms) => {
        sleepDelays.push(ms);
        clock.advance(ms);
      };

      const limiter = createRateLimiter({
        intervalMs: 1000,
        clock,
        sleep: customSleep
      });

      const w1 = await limiter.acquire(FROM_A);
      assert.equal(w1, 0);

      const w2 = await limiter.acquire(FROM_B);
      assert.equal(w2, 0);

      clock.advance(400);

      const w3 = await limiter.acquire(FROM_A);
      assert.equal(w3, 600);

      clock.advance(1000);
      const w4 = await limiter.acquire(FROM_A);
      assert.equal(w4, 0);

      assert.deepEqual(sleepDelays, [600]);
    });
  });

  describe('Clean-room invariants', () => {
    it('contains zero process.env references', () => {
      const filePath = path.resolve(__dirname, '../../../src/channels/sms/batch_dispatcher.js');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.equal(content.includes('process.env'), false);
    });

    it('contains zero console.* statements', () => {
      const filePath = path.resolve(__dirname, '../../../src/channels/sms/batch_dispatcher.js');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.equal(/console\s*\.\s*(log|error|warn|info|debug)/.test(content), false);
    });
  });
});
