'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');

const { createActionRegistry } = require('../../src/actions/registry');
const { createActionExecutor } = require('../../src/actions/executor');
const { createReceiptWriter } = require('../../src/actions/receipts');
const { fixedClock } = require('../../src/contracts/clock');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

const baseValidDef = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../fixtures/action_definition.valid.json'), 'utf8')
);

function createMockEventBus() {
  const events = [];
  return {
    events,
    emit(name, payload) {
      events.push({ name, payload });
    }
  };
}

describe('Action Executor', () => {
  const tenantCtx = {
    tenantId: 'ten_tenant_alpha',
    roles: ['admin']
  };

  it('successfully executes action, writes success receipt, and emits events', async () => {
    const registry = createActionRegistry();
    const eventBus = createMockEventBus();
    const clock = fixedClock('2026-10-02T14:00:00.000Z');

    let handlerCalled = false;
    registry.register(baseValidDef, async (input, ctx) => {
      handlerCalled = true;
      assert.ok(ctx.signal);
      assert.equal(ctx.attempt, 1);
      return { booking_id: 'bk_9988', status: 'CONFIRMED' };
    });

    const executor = createActionExecutor({
      registry,
      events: eventBus,
      clock
    });

    const result = await executor.execute(tenantCtx, {
      name: 'book_appointment',
      version: '1.0.0',
      input: { customer_id: 'cust_42', slot_time: '2026-10-02T15:00:00Z' },
      confirmed: true
    });

    assert.equal(handlerCalled, true);
    assert.equal(result.ok, true);
    assert.equal(result.status, 'SUCCEEDED');
    assert.equal(result.attempts, 1);
    assert.equal(result.output.booking_id, 'bk_9988');

    // Verify receipt
    assert.ok(result.receipt);
    assert.equal(result.receipt.outcome, 'SUCCESS');
    assert.equal(result.receipt.external_ref, 'bk_9988');
    assert.equal(result.receipt.attempt, 1);

    // Verify events emitted
    assert.equal(eventBus.events.length, 2);
    assert.equal(eventBus.events[0].name, 'action.requested');
    assert.equal(eventBus.events[0].payload.name, 'book_appointment');
    assert.equal(eventBus.events[1].name, 'action.succeeded');
    assert.equal(eventBus.events[1].payload.receipt_id, result.receipt.receipt_id);

    // Verify actionRecord
    assert.ok(result.actionRecord);
    assert.equal(result.actionRecord.status, 'SUCCEEDED');
    assert.equal(result.actionRecord.attempts, 1);
    assert.deepEqual(result.actionRecord.receipt_ids, [result.receipt.receipt_id]);
  });

  it('fails when action is disabled for the tenant', async () => {
    const registry = createActionRegistry();
    registry.register(baseValidDef, async () => ({ booking_id: 'bk_1', status: 'OK' }));
    registry.setEnabled(tenantCtx.tenantId, 'book_appointment', false);

    const executor = createActionExecutor({ registry });

    const result = await executor.execute(tenantCtx, {
      name: 'book_appointment',
      input: { customer_id: 'cust_1', slot_time: '2026-10-02T15:00:00Z' }
    });

    assert.equal(result.ok, false);
    assert.equal(result.status, 'FAILED');
    assert.equal(result.error.code, ERROR_CODES.PERMISSION_DENIED);
  });

  it('fails when RBAC permission is denied', async () => {
    const registry = createActionRegistry();
    registry.register(baseValidDef, async () => ({ booking_id: 'bk_1', status: 'OK' }));

    const rbac = {
      can(ctx, permission) {
        assert.equal(permission, 'appointments:write');
        return false; // Denied
      }
    };

    const executor = createActionExecutor({ registry, rbac });

    const result = await executor.execute(tenantCtx, {
      name: 'book_appointment',
      input: { customer_id: 'cust_1', slot_time: '2026-10-02T15:00:00Z' }
    });

    assert.equal(result.ok, false);
    assert.equal(result.status, 'FAILED');
    assert.equal(result.error.code, ERROR_CODES.PERMISSION_DENIED);
  });

  it('fails when input fails action input_schema validation', async () => {
    const registry = createActionRegistry();
    registry.register(baseValidDef, async () => ({ booking_id: 'bk_1', status: 'OK' }));

    const executor = createActionExecutor({ registry });

    const result = await executor.execute(tenantCtx, {
      name: 'book_appointment',
      input: { customer_id: 'cust_1' } // missing slot_time
    });

    assert.equal(result.ok, false);
    assert.equal(result.status, 'FAILED');
    assert.equal(result.error.code, ERROR_CODES.VALIDATION_FAILED);
  });

  it('handles HUMAN_APPROVAL confirmation policy by setting APPROVAL_PENDING without running handler', async () => {
    const registry = createActionRegistry();
    let handlerRan = false;

    const approvalDef = {
      ...baseValidDef,
      confirmation_policy: 'HUMAN_APPROVAL',
      human_approval_required: true
    };

    registry.register(approvalDef, async () => {
      handlerRan = true;
      return { booking_id: 'bk_1', status: 'OK' };
    });

    const eventBus = createMockEventBus();
    const executor = createActionExecutor({ registry, events: eventBus });

    const result = await executor.execute(tenantCtx, {
      name: 'book_appointment',
      input: { customer_id: 'cust_1', slot_time: '2026-10-02T15:00:00Z' }
    });

    assert.equal(handlerRan, false);
    assert.equal(result.ok, true);
    assert.equal(result.status, 'APPROVAL_PENDING');
    assert.equal(result.actionRecord.status, 'APPROVAL_PENDING');
    assert.equal(result.receipt, null);
    assert.equal(eventBus.events.length, 1);
    assert.equal(eventBus.events[0].name, 'action.requested');
  });

  it('handles CUSTOMER_CONFIRM policy requiring confirmation', async () => {
    const registry = createActionRegistry();
    let handlerRan = false;

    registry.register(baseValidDef, async () => {
      handlerRan = true;
      return { booking_id: 'bk_1', status: 'OK' };
    });

    const executor = createActionExecutor({ registry });

    // Without confirmed: true
    const unconfirmed = await executor.execute(tenantCtx, {
      name: 'book_appointment',
      input: { customer_id: 'cust_1', slot_time: '2026-10-02T15:00:00Z' },
      confirmed: false
    });

    assert.equal(handlerRan, false);
    assert.equal(unconfirmed.ok, false);
    assert.equal(unconfirmed.status, 'CONFIRMATION_REQUIRED');

    // With confirmed: true
    const confirmed = await executor.execute(tenantCtx, {
      name: 'book_appointment',
      input: { customer_id: 'cust_1', slot_time: '2026-10-02T15:00:00Z' },
      confirmed: true
    });

    assert.equal(handlerRan, true);
    assert.equal(confirmed.ok, true);
    assert.equal(confirmed.status, 'SUCCEEDED');
  });

  it('aborts on handler timeout, writes failure receipt, and never yields SUCCEEDED', async () => {
    const registry = createActionRegistry();
    const eventBus = createMockEventBus();

    const shortTimeoutDef = {
      ...baseValidDef,
      timeout_ms: 30,
      retry: {
        max_attempts: 0,
        backoff_ms: [],
        retry_on: []
      }
    };

    registry.register(shortTimeoutDef, async (input, ctx) => {
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve({ booking_id: 'late', status: 'OK' });
        }, 150);
      });
    });

    const executor = createActionExecutor({ registry, events: eventBus });

    const result = await executor.execute(tenantCtx, {
      name: 'book_appointment',
      input: { customer_id: 'cust_1', slot_time: '2026-10-02T15:00:00Z' },
      confirmed: true
    });

    assert.equal(result.ok, false);
    assert.equal(result.status, 'FAILED');
    assert.equal(result.actionRecord.status, 'FAILED');
    assert.equal(result.receipt.outcome, 'FAILURE');
    assert.equal(result.receipt.error.code, ERROR_CODES.TIMEOUT);
    assert.equal(result.error.code, ERROR_CODES.TIMEOUT);

    // Exactly one failure receipt
    assert.equal(result.actionRecord.receipt_ids.length, 1);
    assert.equal(result.actionRecord.receipt_ids[0], result.receipt.receipt_id);

    // Terminal failed event emitted
    assert.equal(eventBus.events.length, 2);
    assert.equal(eventBus.events[1].name, 'action.failed');
  });

  it('retries per policy on retry_on codes and writes exactly one receipt per attempt', async () => {
    const registry = createActionRegistry();
    let attemptCounter = 0;

    const retryDef = {
      ...baseValidDef,
      retry: {
        max_attempts: 2,
        backoff_ms: [5, 5],
        retry_on: ['TRANSIENT_NET_ERROR']
      }
    };

    registry.register(retryDef, async () => {
      attemptCounter++;
      if (attemptCounter === 1) {
        const err = new Error('Connection reset');
        err.code = 'TRANSIENT_NET_ERROR';
        throw err;
      }
      return { booking_id: 'bk_retry_success', status: 'CONFIRMED' };
    });

    const executor = createActionExecutor({ registry });

    const result = await executor.execute(tenantCtx, {
      name: 'book_appointment',
      input: { customer_id: 'cust_1', slot_time: '2026-10-02T15:00:00Z' },
      confirmed: true
    });

    assert.equal(attemptCounter, 2);
    assert.equal(result.ok, true);
    assert.equal(result.status, 'SUCCEEDED');
    assert.equal(result.attempts, 2);

    // Exactly one receipt per attempt (attempt 1 failed, attempt 2 succeeded)
    assert.equal(result.actionRecord.receipt_ids.length, 2);
    assert.equal(result.receipt.outcome, 'SUCCESS');
    assert.equal(result.receipt.attempt, 2);
  });

  it('does not retry error codes not included in retry_on', async () => {
    const registry = createActionRegistry();
    let attemptCounter = 0;

    const retryDef = {
      ...baseValidDef,
      retry: {
        max_attempts: 3,
        backoff_ms: [5],
        retry_on: ['TRANSIENT_NET_ERROR']
      }
    };

    registry.register(retryDef, async () => {
      attemptCounter++;
      const err = new Error('Invalid account credentials');
      err.code = 'FATAL_AUTH_ERROR';
      throw err;
    });

    const executor = createActionExecutor({ registry });

    const result = await executor.execute(tenantCtx, {
      name: 'book_appointment',
      input: { customer_id: 'cust_1', slot_time: '2026-10-02T15:00:00Z' },
      confirmed: true
    });

    // Stops after attempt 1
    assert.equal(attemptCounter, 1);
    assert.equal(result.ok, false);
    assert.equal(result.status, 'FAILED');
    assert.equal(result.attempts, 1);
    assert.equal(result.actionRecord.receipt_ids.length, 1);
    assert.equal(result.receipt.outcome, 'FAILURE');
    assert.equal(result.receipt.error.code, 'FATAL_AUTH_ERROR');
  });
});
