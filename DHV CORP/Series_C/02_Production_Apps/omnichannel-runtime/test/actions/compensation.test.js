'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');

const { createActionRegistry } = require('../../src/actions/registry');
const { createActionExecutor, createInMemoryActionRecordsRepo } = require('../../src/actions/executor');
const { createReceiptWriter } = require('../../src/actions/receipts');
const { createCompensationRunner, compensate } = require('../../src/actions/compensation');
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

describe('Compensation Runner (OMNI-ACT-005)', () => {
  const tenantCtx = {
    tenantId: 'ten_comp_alpha',
    roles: ['admin']
  };

  const primaryDef = {
    ...baseValidDef,
    name: 'book_room',
    compensation: {
      action: 'cancel_room'
    }
  };

  const compensationDef = {
    ...baseValidDef,
    name: 'cancel_room',
    input_schema: {
      type: 'object',
      properties: {
        original_action_id: { type: 'string' },
        reason: { type: 'string' }
      },
      required: ['original_action_id', 'reason']
    },
    output_schema: {
      type: 'object',
      properties: {
        refund_id: { type: 'string' },
        status: { type: 'string' }
      },
      required: ['refund_id', 'status']
    },
    compensation: {
      action: null
    }
  };

  it('successfully compensates a SUCCEEDED action, updates status to COMPENSATED, and writes receipt', async () => {
    const registry = createActionRegistry();
    const eventBus = createMockEventBus();
    const clock = fixedClock('2026-10-02T12:00:00.000Z');
    const repo = createInMemoryActionRecordsRepo();

    // Register primary action
    registry.register(primaryDef, async (input) => {
      return { booking_id: 'bk_7712', status: 'CONFIRMED' };
    });

    // Register compensation action
    let compInputReceived = null;
    registry.register(compensationDef, async (input) => {
      compInputReceived = input;
      return { refund_id: 'ref_3344', status: 'REFUNDED' };
    });

    const executor = createActionExecutor({
      registry,
      events: eventBus,
      clock,
      repos: { actionRecords: repo }
    });

    const runner = createCompensationRunner({
      executor,
      registry,
      repos: { actionRecords: repo },
      events: eventBus,
      clock
    });

    // 1. Run primary action to success
    const primaryRes = await executor.execute(tenantCtx, {
      name: 'book_room',
      input: { customer_id: 'cust_5', slot_time: '2026-10-02T14:00:00Z' },
      confirmed: true
    });

    assert.equal(primaryRes.ok, true);
    assert.equal(primaryRes.status, 'SUCCEEDED');
    const actionId = primaryRes.actionRecord.action_id;

    // 2. Compensate the action
    const compRes = await runner.compensate(tenantCtx, actionId, 'Customer called to cancel reservation');

    assert.equal(compRes.ok, true);
    assert.equal(compRes.status, 'COMPENSATED');
    assert.equal(compRes.actionRecord.status, 'COMPENSATED');
    assert.ok(compRes.compensationReceipt);
    assert.equal(compRes.compensationReceipt.outcome, 'SUCCESS');

    // Verify derived input passed to compensation handler
    assert.ok(compInputReceived);
    assert.equal(compInputReceived.original_action_id, actionId);
    assert.equal(compInputReceived.original_action_name, 'book_room');
    assert.equal(compInputReceived.reason, 'Customer called to cancel reservation');
    assert.equal(compInputReceived.customer_id, 'cust_5');

    // Verify repository state
    const savedRecord = repo.get(tenantCtx.tenantId, actionId);
    assert.equal(savedRecord.status, 'COMPENSATED');
    assert.ok(savedRecord.receipt_ids.includes(compRes.compensationReceipt.receipt_id));

    // Verify event bus received action.compensated
    const compEvents = eventBus.events.filter((e) => e.name === 'action.compensated');
    assert.equal(compEvents.length, 1);
    assert.equal(compEvents[0].payload.action_id, actionId);
    assert.equal(compEvents[0].payload.reason, 'Customer called to cancel reservation');
  });

  it('rejects compensation for actions not in SUCCEEDED status', async () => {
    const registry = createActionRegistry();
    registry.register(primaryDef, async () => ({ booking_id: 'bk_1', status: 'OK' }));
    registry.register(compensationDef, async () => ({ refund_id: 'r_1', status: 'OK' }));

    const repo = createInMemoryActionRecordsRepo();
    const executor = createActionExecutor({ registry, repos: { actionRecords: repo } });
    const runner = createCompensationRunner({ executor, registry, repos: { actionRecords: repo } });

    // Create an action with FAILED status
    repo.put({
      action_id: 'act_failed_1',
      tenant_id: tenantCtx.tenantId,
      conversation_id: 'cnv_1',
      name: 'book_room',
      version: '1.0.0',
      input: {},
      status: 'FAILED',
      idempotency_key: 'key_failed',
      attempts: 1,
      requested_by: { kind: 'AGENT_AI', id: null },
      requested_at: '2026-10-02T10:00:00Z',
      completed_at: '2026-10-02T10:01:00Z',
      receipt_ids: []
    });

    await assert.rejects(
      async () => {
        await runner.compensate(tenantCtx, 'act_failed_1', 'Testing rejection');
      },
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, ERROR_CODES.CONFLICT);
        assert.match(err.message, /must be "SUCCEEDED"/i);
        return true;
      }
    );

    // Create an action that is already COMPENSATED
    repo.put({
      action_id: 'act_already_comp',
      tenant_id: tenantCtx.tenantId,
      conversation_id: 'cnv_2',
      name: 'book_room',
      version: '1.0.0',
      input: {},
      status: 'COMPENSATED',
      idempotency_key: 'key_comp',
      attempts: 1,
      requested_by: { kind: 'AGENT_AI', id: null },
      requested_at: '2026-10-02T10:00:00Z',
      completed_at: '2026-10-02T10:01:00Z',
      receipt_ids: []
    });

    await assert.rejects(
      async () => {
        await runner.compensate(tenantCtx, 'act_already_comp', 'Testing duplicate compensation');
      },
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, ERROR_CODES.CONFLICT);
        assert.match(err.message, /already compensated/i);
        return true;
      }
    );
  });

  it('rejects compensation when action definition has no compensation action', async () => {
    const uncompensableDef = {
      ...baseValidDef,
      name: 'send_sms',
      confirmation_policy: 'NONE',
      compensation: {
        action: null
      }
    };

    const registry = createActionRegistry();
    registry.register(uncompensableDef, async () => ({ booking_id: 'bk_sms_1', status: 'SENT' }));

    const repo = createInMemoryActionRecordsRepo();
    const executor = createActionExecutor({ registry, repos: { actionRecords: repo } });
    const runner = createCompensationRunner({ executor, registry, repos: { actionRecords: repo } });

    const primaryRes = await executor.execute(tenantCtx, {
      name: 'send_sms',
      input: { customer_id: 'cust_1', slot_time: '2026-10-02T10:00:00Z' },
      confirmed: true
    });

    assert.equal(primaryRes.ok, true);

    await assert.rejects(
      async () => {
        await runner.compensate(tenantCtx, primaryRes.actionRecord.action_id, 'Cannot undo SMS');
      },
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, ERROR_CODES.UNSUPPORTED);
        assert.match(err.message, /does not define a compensation action/i);
        return true;
      }
    );
  });

  it('handles compensation execution failure by invoking escalation callback, emitting escalation event, and preserving SUCCEEDED status', async () => {
    const registry = createActionRegistry();
    const eventBus = createMockEventBus();
    const repo = createInMemoryActionRecordsRepo();

    registry.register(primaryDef, async () => ({ booking_id: 'bk_fail_test', status: 'CONFIRMED' }));

    // Compensation handler that intentionally fails
    registry.register(compensationDef, async () => {
      const err = new Error('Remote payment gateway unavailable during refund');
      err.code = 'GATEWAY_ERROR';
      throw err;
    });

    const executor = createActionExecutor({ registry, repos: { actionRecords: repo } });

    let escalationReceived = null;
    const runner = createCompensationRunner({
      executor,
      registry,
      repos: { actionRecords: repo },
      events: eventBus,
      onEscalation: (esc) => {
        escalationReceived = esc;
      }
    });

    const primaryRes = await executor.execute(tenantCtx, {
      name: 'book_room',
      input: { customer_id: 'c_fail', slot_time: '2026-10-02T10:00:00Z' },
      confirmed: true
    });

    const actionId = primaryRes.actionRecord.action_id;

    // Run compensation
    const compRes = await runner.compensate(tenantCtx, actionId, 'Dispute refund required');

    assert.equal(compRes.ok, false);
    assert.equal(compRes.status, 'COMPENSATION_FAILED');

    // Original action record must NOT be transitioned to COMPENSATED
    const currentRecord = repo.get(tenantCtx.tenantId, actionId);
    assert.equal(currentRecord.status, 'SUCCEEDED');

    // Escalation callback invoked with ACTION_FAILURE
    assert.ok(escalationReceived);
    assert.equal(escalationReceived.action_id, actionId);
    assert.equal(escalationReceived.reason, 'ACTION_FAILURE');
    assert.equal(escalationReceived.compensation_action, 'cancel_room');

    // Escalation event emitted
    const escEvents = eventBus.events.filter((e) => e.name === 'escalation.raised');
    assert.equal(escEvents.length, 1);
    assert.equal(escEvents[0].payload.reason, 'ACTION_FAILURE');
  });

  it('supports custom input derivation and explicit options.input', async () => {
    const registry = createActionRegistry();
    registry.register(primaryDef, async () => ({ booking_id: 'bk_custom', status: 'CONFIRMED' }));

    let receivedInput = null;
    registry.register(compensationDef, async (input) => {
      receivedInput = input;
      return { refund_id: 'ref_custom', status: 'REFUNDED' };
    });

    const repo = createInMemoryActionRecordsRepo();
    const executor = createActionExecutor({ registry, repos: { actionRecords: repo } });
    const runner = createCompensationRunner({ executor, registry, repos: { actionRecords: repo } });

    const primaryRes = await executor.execute(tenantCtx, {
      name: 'book_room',
      input: { customer_id: 'cust_custom', slot_time: '2026-10-02T10:00:00Z' },
      confirmed: true
    });

    const actionId = primaryRes.actionRecord.action_id;

    // Provide custom input override
    await runner.compensate(tenantCtx, actionId, 'Administrative cancellation', {
      input: { custom_note: 'VIP customer courtesy refund' }
    });

    assert.ok(receivedInput);
    assert.equal(receivedInput.custom_note, 'VIP customer courtesy refund');
    assert.equal(receivedInput.reason, 'Administrative cancellation');
  });

  it('works via standalone compensate function', async () => {
    const registry = createActionRegistry();
    registry.register(primaryDef, async () => ({ booking_id: 'bk_sa', status: 'CONFIRMED' }));
    registry.register(compensationDef, async () => ({ refund_id: 'ref_sa', status: 'REFUNDED' }));

    const repo = createInMemoryActionRecordsRepo();
    const executor = createActionExecutor({ registry, repos: { actionRecords: repo } });

    const primaryRes = await executor.execute(tenantCtx, {
      name: 'book_room',
      input: { customer_id: 'cust_sa', slot_time: '2026-10-02T10:00:00Z' },
      confirmed: true
    });

    const actionId = primaryRes.actionRecord.action_id;

    const res = await compensate(tenantCtx, actionId, 'Standalone call', {
      executor,
      registry,
      repos: { actionRecords: repo }
    });

    assert.equal(res.ok, true);
    assert.equal(res.status, 'COMPENSATED');
  });

  it('validates tenant scope and missing arguments', async () => {
    const registry = createActionRegistry();
    const repo = createInMemoryActionRecordsRepo();
    const executor = createActionExecutor({ registry, repos: { actionRecords: repo } });
    const runner = createCompensationRunner({ executor, registry, repos: { actionRecords: repo } });

    // Missing tenantCtx
    await assert.rejects(
      () => runner.compensate(null, 'act_1', 'Reason'),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Missing actionId
    await assert.rejects(
      () => runner.compensate(tenantCtx, null, 'Reason'),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Missing reason
    await assert.rejects(
      () => runner.compensate(tenantCtx, 'act_1', ''),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Action not found
    await assert.rejects(
      () => runner.compensate(tenantCtx, 'act_nonexistent', 'Reason'),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.NOT_FOUND
    );
  });
});
