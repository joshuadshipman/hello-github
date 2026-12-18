'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');

const { createActionRegistry } = require('../../src/actions/registry');
const { createActionExecutor, createInMemoryActionRecordsRepo } = require('../../src/actions/executor');
const { createReceiptWriter } = require('../../src/actions/receipts');
const { createApprovalManager } = require('../../src/actions/approval');
const { fixedClock } = require('../../src/contracts/clock');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

const baseValidDef = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../fixtures/action_definition.valid.json'), 'utf8')
);

function createMockRBAC(allowedPermissions = []) {
  const allowed = new Set(allowedPermissions);
  return {
    can(ctx, permission) {
      if (ctx && ctx.roles && ctx.roles.includes('admin')) return true;
      if (ctx && ctx.permissions && ctx.permissions.includes(permission)) return true;
      return allowed.has(permission);
    }
  };
}

describe('Approval Manager (OMNI-ACT-004)', () => {
  const tenantCtx = {
    tenantId: 'ten_approval_alpha',
    roles: ['operator'],
    permissions: ['actions.approve']
  };

  const humanApprovalDef = {
    ...baseValidDef,
    name: 'issue_refund',
    confirmation_policy: 'HUMAN_APPROVAL',
    human_approval_required: true
  };

  const customerConfirmDef = {
    ...baseValidDef,
    name: 'cancel_subscription',
    confirmation_policy: 'CUSTOMER_CONFIRM',
    human_approval_required: false
  };

  it('successfully approves pending action, enforces separation of duties, and executes to completion', async () => {
    const registry = createActionRegistry();
    let handlerCalled = false;

    registry.register(humanApprovalDef, async (input, ctx) => {
      handlerCalled = true;
      assert.equal(ctx.attempt, 1);
      return { booking_id: 'ref_9911', status: 'REFUNDED' };
    });

    const clock = fixedClock('2026-10-02T10:00:00.000Z');
    const repo = createInMemoryActionRecordsRepo();
    const executor = createActionExecutor({
      registry,
      clock,
      repos: { actionRecords: repo }
    });
    const rbac = createMockRBAC(['actions.approve']);
    const approvalManager = createApprovalManager({
      executor,
      repos: { actionRecords: repo },
      rbac,
      clock
    });

    // 1. Initial request pauses in APPROVAL_PENDING
    const initRes = await executor.execute(tenantCtx, {
      name: 'issue_refund',
      input: { customer_id: 'cust_99', slot_time: '2026-10-02T10:00:00Z' },
      requestedBy: { kind: 'AGENT_AI', id: 'ai_agent_42' }
    });

    assert.equal(handlerCalled, false);
    assert.equal(initRes.ok, true);
    assert.equal(initRes.status, 'APPROVAL_PENDING');
    const actionId = initRes.actionRecord.action_id;
    assert.ok(actionId);

    // 2. Approver with different ID approves
    const approver = { id: 'usr_supervisor_77', kind: 'AGENT_HUMAN', name: 'Supervisor Dave' };
    const approveRes = await approvalManager.approve(tenantCtx, actionId, approver);

    assert.equal(handlerCalled, true);
    assert.equal(approveRes.ok, true);
    assert.equal(approveRes.status, 'SUCCEEDED');
    assert.equal(approveRes.output.booking_id, 'ref_9911');
    assert.ok(approveRes.receipt);
    assert.equal(approveRes.receipt.outcome, 'SUCCESS');

    // Verify record in repo is updated to SUCCEEDED
    const finalRecord = repo.get(tenantCtx.tenantId, actionId);
    assert.equal(finalRecord.status, 'SUCCEEDED');
    assert.deepEqual(finalRecord.receipt_ids, [approveRes.receipt.receipt_id]);
  });

  it('rejects self-approval with separation of duties violation', async () => {
    const registry = createActionRegistry();
    registry.register(humanApprovalDef, async () => ({ booking_id: 'ref_1', status: 'OK' }));

    const repo = createInMemoryActionRecordsRepo();
    const executor = createActionExecutor({
      registry,
      repos: { actionRecords: repo }
    });
    const rbac = createMockRBAC(['actions.approve']);
    const approvalManager = createApprovalManager({
      executor,
      repos: { actionRecords: repo },
      rbac
    });

    // Request initiated by usr_agent_jack
    const initRes = await executor.execute(tenantCtx, {
      name: 'issue_refund',
      input: { customer_id: 'cust_1', slot_time: '2026-10-02T10:00:00Z' },
      requestedBy: { kind: 'AGENT_HUMAN', id: 'usr_agent_jack' }
    });

    const actionId = initRes.actionRecord.action_id;

    // Self-approval attempt by usr_agent_jack
    await assert.rejects(
      async () => {
        await approvalManager.approve(tenantCtx, actionId, { id: 'usr_agent_jack' });
      },
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, ERROR_CODES.PERMISSION_DENIED);
        assert.match(err.message, /Separation of duties/i);
        return true;
      }
    );

    // Status remains APPROVAL_PENDING
    const record = repo.get(tenantCtx.tenantId, actionId);
    assert.equal(record.status, 'APPROVAL_PENDING');
  });

  it('rejects approval when approver lacks actions.approve RBAC permission', async () => {
    const registry = createActionRegistry();
    registry.register(humanApprovalDef, async () => ({ booking_id: 'ref_1', status: 'OK' }));

    const repo = createInMemoryActionRecordsRepo();
    const executor = createActionExecutor({
      registry,
      repos: { actionRecords: repo }
    });
    // RBAC with no permissions
    const rbac = createMockRBAC([]);
    const approvalManager = createApprovalManager({
      executor,
      repos: { actionRecords: repo },
      rbac
    });

    const unprivilegedCtx = {
      tenantId: 'ten_approval_alpha',
      roles: ['readonly'],
      permissions: []
    };

    const initRes = await executor.execute(tenantCtx, {
      name: 'issue_refund',
      input: { customer_id: 'cust_1', slot_time: '2026-10-02T10:00:00Z' },
      requestedBy: { kind: 'AGENT_AI', id: 'ai_1' }
    });

    await assert.rejects(
      async () => {
        await approvalManager.approve(unprivilegedCtx, initRes.actionRecord.action_id, { id: 'usr_2' });
      },
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, ERROR_CODES.PERMISSION_DENIED);
        assert.match(err.message, /actions\.approve/i);
        return true;
      }
    );
  });

  it('denies action, transitions status to FAILED, and writes failure receipt with reason & approver', async () => {
    const registry = createActionRegistry();
    registry.register(humanApprovalDef, async () => ({ booking_id: 'ref_1', status: 'OK' }));

    const clock = fixedClock('2026-10-02T11:00:00.000Z');
    const repo = createInMemoryActionRecordsRepo();
    const executor = createActionExecutor({
      registry,
      clock,
      repos: { actionRecords: repo }
    });
    const approvalManager = createApprovalManager({
      executor,
      repos: { actionRecords: repo },
      clock
    });

    const initRes = await executor.execute(tenantCtx, {
      name: 'issue_refund',
      input: { customer_id: 'cust_10', slot_time: '2026-10-02T10:00:00Z' },
      requestedBy: { kind: 'AGENT_AI', id: 'ai_1' }
    });

    const actionId = initRes.actionRecord.action_id;

    // Deny action
    const denyRes = await approvalManager.deny(tenantCtx, actionId, {
      reason: 'Refund amount exceeds maximum single-transaction threshold',
      approver: { id: 'usr_compliance_lead', name: 'Compliance Lead' }
    });

    assert.equal(denyRes.ok, false);
    assert.equal(denyRes.status, 'FAILED');
    assert.equal(denyRes.actionRecord.status, 'FAILED');
    assert.ok(denyRes.receipt);
    assert.equal(denyRes.receipt.outcome, 'FAILURE');
    assert.equal(denyRes.receipt.error.code, 'APPROVAL_DENIED');
    assert.match(denyRes.receipt.error.message, /threshold/i);
    assert.equal(denyRes.receipt.evidence.reason, 'Refund amount exceeds maximum single-transaction threshold');
    assert.deepEqual(denyRes.receipt.evidence.approver, { id: 'usr_compliance_lead', name: 'Compliance Lead' });

    // Subsequent approval throws CONFLICT
    await assert.rejects(
      async () => {
        await approvalManager.approve(tenantCtx, actionId, { id: 'usr_mgr' });
      },
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, ERROR_CODES.CONFLICT);
        return true;
      }
    );
  });

  it('handles customer confirmation via customerConfirm and resumes execution', async () => {
    const registry = createActionRegistry();
    let handlerExecuted = false;

    registry.register(customerConfirmDef, async (input) => {
      handlerExecuted = true;
      return { booking_id: 'sub_canc_1', status: 'CANCELLED' };
    });

    const repo = createInMemoryActionRecordsRepo();
    const executor = createActionExecutor({
      registry,
      repos: { actionRecords: repo }
    });
    const approvalManager = createApprovalManager({
      executor,
      repos: { actionRecords: repo }
    });

    // Unconfirmed request
    const initRes = await executor.execute(tenantCtx, {
      name: 'cancel_subscription',
      input: { customer_id: 'cust_100', slot_time: '2026-10-02T12:00:00Z' },
      confirmed: false
    });

    assert.equal(handlerExecuted, false);
    assert.equal(initRes.status, 'CONFIRMATION_REQUIRED');
    const actionId = initRes.actionRecord.action_id;

    // Call customerConfirm
    const confirmRes = await approvalManager.customerConfirm(tenantCtx, actionId, 'evt_customer_signed');

    assert.equal(handlerExecuted, true);
    assert.equal(confirmRes.ok, true);
    assert.equal(confirmRes.status, 'SUCCEEDED');
    assert.equal(confirmRes.output.booking_id, 'sub_canc_1');
    assert.ok(confirmRes.receipt);
    assert.equal(confirmRes.receipt.outcome, 'SUCCESS');
  });

  it('expires stale approvals older than ttlMs and writes failure receipts', async () => {
    const registry = createActionRegistry();
    registry.register(humanApprovalDef, async () => ({ booking_id: 'ref_1', status: 'OK' }));

    const clock = fixedClock('2026-10-02T00:00:00.000Z');
    const repo = createInMemoryActionRecordsRepo();
    const executor = createActionExecutor({
      registry,
      clock,
      repos: { actionRecords: repo }
    });
    const approvalManager = createApprovalManager({
      executor,
      repos: { actionRecords: repo },
      clock
    });

    // 1. Create first action at T=0 (will be stale)
    const staleActionRes = await executor.execute(tenantCtx, {
      name: 'issue_refund',
      input: { customer_id: 'cust_old', slot_time: '2026-10-02T00:00:00Z' },
      requestedBy: { kind: 'AGENT_AI', id: 'ai_1' }
    });
    const staleActionId = staleActionRes.actionRecord.action_id;

    // 2. Advance clock 20 hours
    clock.advance(20 * 60 * 60 * 1000);

    // 3. Create second action at T=20h (fresh, not stale yet)
    const freshActionRes = await executor.execute(tenantCtx, {
      name: 'issue_refund',
      input: { customer_id: 'cust_new', slot_time: '2026-10-02T20:00:00Z' },
      requestedBy: { kind: 'AGENT_AI', id: 'ai_1' }
    });
    const freshActionId = freshActionRes.actionRecord.action_id;

    // 4. Advance clock 5 more hours (total 25 hours from T=0)
    clock.advance(5 * 60 * 60 * 1000);

    // Default ttlMs is 24h (86400000ms)
    // Stale action age is 25h -> EXPIRED
    // Fresh action age is 5h -> NOT EXPIRED
    const expired = await approvalManager.expireStaleApprovals(tenantCtx);

    assert.equal(expired.length, 1);
    assert.equal(expired[0].actionId, staleActionId);
    assert.equal(expired[0].actionRecord.status, 'FAILED');
    assert.equal(expired[0].receipt.error.code, 'APPROVAL_EXPIRED');
    assert.equal(expired[0].receipt.outcome, 'FAILURE');

    // Verify repository records
    const staleInRepo = repo.get(tenantCtx.tenantId, staleActionId);
    assert.equal(staleInRepo.status, 'FAILED');
    assert.equal(staleInRepo.receipt_ids.length, 1);

    const freshInRepo = repo.get(tenantCtx.tenantId, freshActionId);
    assert.equal(freshInRepo.status, 'APPROVAL_PENDING');
  });

  it('validates tenant scope and input parameters', async () => {
    const registry = createActionRegistry();
    const repo = createInMemoryActionRecordsRepo();
    const executor = createActionExecutor({ registry, repos: { actionRecords: repo } });
    const approvalManager = createApprovalManager({ executor, repos: { actionRecords: repo } });

    // Missing tenantCtx
    await assert.rejects(
      () => approvalManager.approve(null, 'act_1', { id: 'u1' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Missing actionId
    await assert.rejects(
      () => approvalManager.approve(tenantCtx, null, { id: 'u1' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Missing approver
    await assert.rejects(
      () => approvalManager.approve(tenantCtx, 'act_1', null),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Action not found
    await assert.rejects(
      () => approvalManager.approve(tenantCtx, 'act_nonexistent', { id: 'u1' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.NOT_FOUND
    );
  });
});
