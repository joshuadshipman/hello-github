'use strict';

const { assertValid } = require('../contracts/validate');
const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { systemClock } = require('../contracts/clock');
const { newId: defaultNewId } = require('../contracts/ids');
const { createReceiptWriter } = require('./receipts');
const { createInMemoryActionRecordsRepo } = require('./executor');

function getNowMs(clk) {
  if (!clk) return Date.now();
  if (typeof clk.now === 'function') {
    const val = clk.now();
    return val instanceof Date ? val.getTime() : (typeof val === 'number' ? val : new Date(val).getTime());
  }
  if (typeof clk.iso === 'function') {
    return new Date(clk.iso()).getTime();
  }
  return Date.now();
}

/**
 * Creates an Approval Manager instance for handling action confirmations,
 * human approvals, denials, and expiration of stale approvals.
 *
 * @param {object} deps
 * @param {object} deps.executor - ActionExecutor instance
 * @param {object} [deps.repos] - Repository container
 * @param {object} [deps.actionRecordsRepo] - Action records repo override
 * @param {object} [deps.rbac] - RBAC service with can(tenantCtx, perm)
 * @param {object} [deps.receipts] - Receipt writer instance
 * @param {object} [deps.clock] - Clock instance
 * @param {object} [deps.ids] - ID generator
 * @returns {object} ApprovalManager
 */
function createApprovalManager(deps = {}) {
  const { executor, rbac } = deps;
  const clock = deps.clock || systemClock;
  const ids = deps.ids || { newId: defaultNewId };

  if (!executor || typeof executor.execute !== 'function') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'executor with execute() function is required for ApprovalManager'
    );
  }

  let actionRecordsRepo = (deps.repos && deps.repos.actionRecords)
    || deps.actionRecordsRepo
    || (executor && executor.actionRecordsRepo)
    || createInMemoryActionRecordsRepo();

  const receiptWriter = deps.receipts || createReceiptWriter({
    repos: deps.repos,
    clock,
    ids
  });

  /**
   * Approves a pending action request and resumes execution.
   *
   * @param {object|string} tenantCtx
   * @param {string} actionId
   * @param {object} approver - Approver identity { id, kind, name }
   * @returns {Promise<object>} Execution result
   */
  async function approve(tenantCtx, actionId, approver) {
    const tenantId = typeof tenantCtx === 'object' && tenantCtx !== null ? tenantCtx.tenantId : tenantCtx;
    if (!tenantId || typeof tenantId !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'tenantCtx.tenantId is required to approve action'
      );
    }

    if (!actionId || typeof actionId !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'actionId is required to approve action'
      );
    }

    if (!approver || typeof approver !== 'object' || !approver.id) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'approver with non-empty id is required'
      );
    }

    // RBAC check: enforce actions.approve permission
    if (rbac && typeof rbac.can === 'function') {
      const allowed = rbac.can(tenantCtx, 'actions.approve');
      if (!allowed) {
        throw new OmniError(
          ERROR_CODES.PERMISSION_DENIED,
          'Permission "actions.approve" required to approve actions'
        );
      }
    }

    // Retrieve action record
    const action = await actionRecordsRepo.get(tenantId, actionId);
    if (!action) {
      throw new OmniError(
        ERROR_CODES.NOT_FOUND,
        `Action "${actionId}" not found`
      );
    }

    if (action.tenant_id !== tenantId) {
      throw new OmniError(
        ERROR_CODES.TENANT_SCOPE_VIOLATION,
        `Access to action "${actionId}" denied for tenant "${tenantId}"`
      );
    }

    if (action.status !== 'APPROVAL_PENDING') {
      throw new OmniError(
        ERROR_CODES.CONFLICT,
        `Action "${actionId}" is not pending approval (status: "${action.status}")`
      );
    }

    // Separation of duties enforcement: requester cannot be approver
    if (action.requested_by && action.requested_by.id && String(action.requested_by.id) === String(approver.id)) {
      throw new OmniError(
        ERROR_CODES.PERMISSION_DENIED,
        'Separation of duties violation: approver cannot approve their own action request'
      );
    }

    // Resume execution with approved: true and confirmed: true
    return await executor.execute(tenantCtx, {
      actionId: action.action_id,
      conversationId: action.conversation_id,
      name: action.name,
      version: action.version,
      input: action.input,
      requestedBy: action.requested_by,
      requestedAt: action.requested_at,
      idempotencyKey: action.idempotency_key,
      receipt_ids: action.receipt_ids,
      attempts: action.attempts,
      approved: true,
      confirmed: true,
      approver: {
        id: approver.id,
        kind: approver.kind || 'AGENT_HUMAN',
        name: approver.name
      }
    });
  }

  /**
   * Denies a pending action request, transitions status to FAILED,
   * and writes a failure receipt with denial reason and approver evidence.
   *
   * @param {object|string} tenantCtx
   * @param {string} actionId
   * @param {object} [details={}]
   * @param {string} [details.reason]
   * @param {object} [details.approver]
   * @returns {Promise<object>} Denial result
   */
  async function deny(tenantCtx, actionId, details = {}) {
    const tenantId = typeof tenantCtx === 'object' && tenantCtx !== null ? tenantCtx.tenantId : tenantCtx;
    if (!tenantId || typeof tenantId !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'tenantCtx.tenantId is required to deny action'
      );
    }

    if (!actionId || typeof actionId !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'actionId is required to deny action'
      );
    }

    const reason = (details && details.reason) || 'Action approval was denied';
    const approver = (details && details.approver) || null;

    const action = await actionRecordsRepo.get(tenantId, actionId);
    if (!action) {
      throw new OmniError(
        ERROR_CODES.NOT_FOUND,
        `Action "${actionId}" not found`
      );
    }

    if (action.tenant_id !== tenantId) {
      throw new OmniError(
        ERROR_CODES.TENANT_SCOPE_VIOLATION,
        `Access to action "${actionId}" denied for tenant "${tenantId}"`
      );
    }

    if (action.status !== 'APPROVAL_PENDING') {
      throw new OmniError(
        ERROR_CODES.CONFLICT,
        `Action "${actionId}" is not pending approval (status: "${action.status}")`
      );
    }

    // Write failure receipt recording reason and approver
    const failureReceipt = receiptWriter.failure({
      action,
      attempt: (action.attempts || 0) + 1,
      externalSystem: action.name,
      request: action.input || {},
      error: {
        code: 'APPROVAL_DENIED',
        message: reason
      },
      evidence: {
        reason,
        approver,
        local_record_id: action.action_id
      }
    });

    const updatedRecord = {
      ...action,
      status: 'FAILED',
      attempts: (action.attempts || 0) + 1,
      completed_at: clock.iso ? clock.iso() : new Date().toISOString(),
      receipt_ids: [...(action.receipt_ids || []), failureReceipt.receipt_id]
    };

    assertValid('action_record', updatedRecord);
    if (typeof actionRecordsRepo.save === 'function') {
      await actionRecordsRepo.save(updatedRecord);
    } else if (typeof actionRecordsRepo.put === 'function') {
      await actionRecordsRepo.put(updatedRecord);
    }

    return {
      ok: false,
      status: 'FAILED',
      actionRecord: updatedRecord,
      receipt: failureReceipt,
      error: {
        code: 'APPROVAL_DENIED',
        message: reason
      }
    };
  }

  /**
   * Confirms customer agreement for CUSTOMER_CONFIRM confirmation policy,
   * resuming execution with confirmed: true.
   *
   * @param {object|string} tenantCtx
   * @param {string} actionId
   * @param {string} [sourceEventId]
   * @returns {Promise<object>} Execution result
   */
  async function customerConfirm(tenantCtx, actionId, sourceEventId) {
    const tenantId = typeof tenantCtx === 'object' && tenantCtx !== null ? tenantCtx.tenantId : tenantCtx;
    if (!tenantId || typeof tenantId !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'tenantCtx.tenantId is required to confirm action'
      );
    }

    if (!actionId || typeof actionId !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'actionId is required to confirm action'
      );
    }

    const action = await actionRecordsRepo.get(tenantId, actionId);
    if (!action) {
      throw new OmniError(
        ERROR_CODES.NOT_FOUND,
        `Action "${actionId}" not found`
      );
    }

    if (action.tenant_id !== tenantId) {
      throw new OmniError(
        ERROR_CODES.TENANT_SCOPE_VIOLATION,
        `Access to action "${actionId}" denied for tenant "${tenantId}"`
      );
    }

    // Journey seam guard: executor.js only ever parks a CUSTOMER_CONFIRM action
    // in status "REQUESTED" while it waits on the <5s SMS link handoff. Any
    // other non-terminal status (APPROVAL_PENDING awaiting a human reviewer,
    // RUNNING mid-execution) means this action was never actually awaiting a
    // customer click, so resuming it here would either bypass the human
    // approval gate or double-fire a downstream side effect (duplicate FNOL /
    // ACORD submission, duplicate dispatch ticket, duplicate Stripe/Gumroad
    // charge). Reject anything but the one real "awaiting confirmation" state.
    if (action.status !== 'REQUESTED') {
      throw new OmniError(
        ERROR_CODES.CONFLICT,
        `Action "${actionId}" is not awaiting customer confirmation (status: "${action.status}")`
      );
    }

    return await executor.execute(tenantCtx, {
      actionId: action.action_id,
      conversationId: action.conversation_id,
      name: action.name,
      version: action.version,
      input: action.input,
      requestedBy: action.requested_by,
      requestedAt: action.requested_at,
      idempotencyKey: action.idempotency_key,
      receipt_ids: action.receipt_ids,
      attempts: action.attempts,
      confirmed: true,
      sourceEventId
    });
  }

  /**
   * Finds pending actions in APPROVAL_PENDING older than ttlMs (24h default),
   * marks them FAILED with error code APPROVAL_EXPIRED, and writes failure receipts.
   *
   * @param {object|string} tenantCtx
   * @param {number} [ttlMs=86400000] - Time-to-live in milliseconds
   * @returns {Promise<Array<object>>} List of expired action records
   */
  async function expireStaleApprovals(tenantCtx, ttlMs = 24 * 60 * 60 * 1000) {
    const tenantId = typeof tenantCtx === 'object' && tenantCtx !== null ? tenantCtx.tenantId : tenantCtx;
    if (!tenantId || typeof tenantId !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'tenantCtx.tenantId is required to expire stale approvals'
      );
    }

    let pendingList = [];
    if (typeof actionRecordsRepo.findByStatus === 'function') {
      pendingList = await actionRecordsRepo.findByStatus(tenantId, 'APPROVAL_PENDING');
    } else if (typeof actionRecordsRepo.findPendingApprovals === 'function') {
      pendingList = await actionRecordsRepo.findPendingApprovals(tenantId);
    } else if (typeof actionRecordsRepo.list === 'function') {
      const all = await actionRecordsRepo.list(tenantId);
      pendingList = (all || []).filter((r) => r.status === 'APPROVAL_PENDING');
    } else if (typeof actionRecordsRepo.getAll === 'function') {
      const all = await actionRecordsRepo.getAll(tenantId);
      pendingList = (all || []).filter((r) => r.status === 'APPROVAL_PENDING');
    } else if (typeof actionRecordsRepo.values === 'function') {
      pendingList = Array.from(actionRecordsRepo.values()).filter(
        (r) => (!tenantId || r.tenant_id === tenantId) && r.status === 'APPROVAL_PENDING'
      );
    }

    const nowMs = getNowMs(clock);
    const expiredList = [];

    for (const action of pendingList) {
      const requestedTime = new Date(action.requested_at).getTime();
      if ((nowMs - requestedTime) >= ttlMs) {
        const failureReceipt = receiptWriter.failure({
          action,
          attempt: (action.attempts || 0) + 1,
          externalSystem: action.name,
          request: action.input || {},
          error: {
            code: 'APPROVAL_EXPIRED',
            message: `Action approval timed out after ${ttlMs}ms`
          },
          evidence: {
            ttl_ms: ttlMs,
            requested_at: action.requested_at,
            expired_at: clock.iso ? clock.iso() : new Date().toISOString(),
            local_record_id: action.action_id
          }
        });

        const updated = {
          ...action,
          status: 'FAILED',
          attempts: (action.attempts || 0) + 1,
          completed_at: clock.iso ? clock.iso() : new Date().toISOString(),
          receipt_ids: [...(action.receipt_ids || []), failureReceipt.receipt_id]
        };

        assertValid('action_record', updated);
        if (typeof actionRecordsRepo.save === 'function') {
          await actionRecordsRepo.save(updated);
        } else if (typeof actionRecordsRepo.put === 'function') {
          await actionRecordsRepo.put(updated);
        }

        expiredList.push({
          actionId: updated.action_id,
          actionRecord: updated,
          receipt: failureReceipt
        });
      }
    }

    expiredList.count = expiredList.length;
    expiredList.expiredCount = expiredList.length;
    return expiredList;
  }

  return {
    approve,
    deny,
    customerConfirm,
    expireStaleApprovals,
    actionRecordsRepo
  };
}

module.exports = {
  createApprovalManager
};
