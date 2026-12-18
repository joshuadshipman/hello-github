'use strict';

const { assertValid } = require('../contracts/validate');
const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { systemClock } = require('../contracts/clock');
const { newId: defaultNewId } = require('../contracts/ids');
const { createInMemoryActionRecordsRepo } = require('./executor');

/**
 * Creates a Compensation Runner instance for executing compensating actions
 * for previously succeeded actions.
 *
 * @param {object} deps
 * @param {object} deps.executor - ActionExecutor instance
 * @param {object} [deps.registry] - ActionRegistry instance
 * @param {object} [deps.repos] - Repository container { actionRecords, receipts }
 * @param {object} [deps.actionRecordsRepo] - Direct action records repo
 * @param {object} [deps.receiptsRepo] - Direct receipts repo
 * @param {object} [deps.events] - Event bus / emitter
 * @param {Function} [deps.onEscalation] - Escalation callback function
 * @param {object} [deps.clock] - Clock instance
 * @param {object} [deps.ids] - ID generator
 * @returns {object} CompensationRunner { compensate }
 */
function createCompensationRunner(deps = {}) {
  const { executor, registry, events } = deps;
  const clock = deps.clock || systemClock;
  const ids = deps.ids || { newId: defaultNewId };

  if (!executor || typeof executor.execute !== 'function') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'executor with execute() function is required for CompensationRunner'
    );
  }

  const actionRecordsRepo = (deps.repos && deps.repos.actionRecords)
    || deps.actionRecordsRepo
    || (executor && executor.actionRecordsRepo)
    || createInMemoryActionRecordsRepo();

  const receiptsRepo = (deps.repos && deps.repos.receipts) || deps.receiptsRepo || null;

  function emitEvent(name, payload) {
    if (!events) return;
    if (typeof events.emit === 'function') {
      try {
        events.emit(name, payload);
      } catch (_) {}
    } else if (typeof events.publish === 'function') {
      try {
        events.publish(name, payload);
      } catch (_) {}
    }
  }

  /**
   * Executes compensation for a succeeded action.
   *
   * @param {object|string} tenantCtx - Tenant context object or tenantId string
   * @param {string} actionId - Target action identifier to compensate
   * @param {string} reason - Justification for compensation
   * @param {object} [options={}] - Optional overrides and callbacks
   * @param {object} [options.input] - Explicit compensation input overrides
   * @param {Function} [options.deriveInput] - Custom input derivation function (actionRecord, receipt) => input
   * @param {Function} [options.onEscalation] - Per-call escalation handler
   * @param {boolean} [options.throwOnError=false] - Whether to throw on compensation failure
   * @returns {Promise<object>} Compensation result
   */
  const MAX_REASON_LENGTH = 4000;
  const DEFAULT_COMPENSATION_TIMEOUT_MS = 15000;

  async function compensate(tenantCtx, actionId, reason, options = {}) {
    const tenantId = typeof tenantCtx === 'object' && tenantCtx !== null ? tenantCtx.tenantId : tenantCtx;
    if (!tenantId || typeof tenantId !== 'string' || tenantId.trim() === '') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'tenantCtx.tenantId is required to compensate action'
      );
    }

    if (!actionId || typeof actionId !== 'string' || actionId.trim() === '') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'actionId is required to compensate action'
      );
    }

    if (!reason || typeof reason !== 'string' || reason.trim() === '') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'reason is required to compensate action'
      );
    }

    // Red-team: cap unbounded reason strings so a hostile/malformed caller
    // cannot bloat events, receipts, or downstream log sinks.
    if (reason.length > MAX_REASON_LENGTH) {
      reason = reason.slice(0, MAX_REASON_LENGTH);
    }

    // Retrieve original action record
    const actionRecord = await actionRecordsRepo.get(tenantId, actionId);
    if (!actionRecord) {
      throw new OmniError(
        ERROR_CODES.NOT_FOUND,
        `Action "${actionId}" not found`
      );
    }

    if (actionRecord.tenant_id !== tenantId) {
      throw new OmniError(
        ERROR_CODES.TENANT_SCOPE_VIOLATION,
        `Access to action "${actionId}" denied for tenant "${tenantId}"`
      );
    }

    // Rule 1: Only allowed for actions with status SUCCEEDED
    if (actionRecord.status === 'COMPENSATED') {
      throw new OmniError(
        ERROR_CODES.CONFLICT,
        `Action "${actionId}" is already compensated`
      );
    }

    if (actionRecord.status !== 'SUCCEEDED') {
      throw new OmniError(
        ERROR_CODES.CONFLICT,
        `Action "${actionId}" cannot be compensated because status is "${actionRecord.status}" (must be "SUCCEEDED")`
      );
    }

    // Rule 2: Lookup action definition and check compensation action name
    let actionDef = null;
    if (registry && typeof registry.get === 'function') {
      const entry = registry.get(actionRecord.name, actionRecord.version);
      if (entry && entry.def) {
        actionDef = entry.def;
      }
    } else if (options.actionDef) {
      actionDef = options.actionDef;
    }

    const compensationActionName = (actionDef && actionDef.compensation && actionDef.compensation.action)
      || (actionDef && actionDef.compensation_action)
      || (options.compensationActionName)
      || null;

    if (!compensationActionName) {
      throw new OmniError(
        ERROR_CODES.UNSUPPORTED,
        `Action "${actionRecord.name}" does not define a compensation action`
      );
    }

    // Rule 3: Retrieve original receipt if available
    let originalReceipt = null;
    if (receiptsRepo && typeof receiptsRepo.get === 'function' && Array.isArray(actionRecord.receipt_ids) && actionRecord.receipt_ids.length > 0) {
      const lastReceiptId = actionRecord.receipt_ids[actionRecord.receipt_ids.length - 1];
      try {
        originalReceipt = await receiptsRepo.get(tenantId, lastReceiptId);
      } catch (_) {}
    }

    // Rule 4: Derive compensation input from original action record / receipt / options
    let derivedInput;
    if (typeof options.deriveInput === 'function') {
      // Red-team: deriveInput may be async; await so a Promise is never
      // forwarded to the executor as literal input.
      derivedInput = await options.deriveInput(actionRecord, originalReceipt);
      if (!derivedInput || typeof derivedInput !== 'object') {
        throw new OmniError(
          ERROR_CODES.VALIDATION_FAILED,
          'options.deriveInput must resolve to an object'
        );
      }
    } else {
      derivedInput = {
        original_action_id: actionRecord.action_id,
        original_action_name: actionRecord.name,
        reason,
        ...(actionRecord.input || {})
      };
      if (originalReceipt && originalReceipt.external_ref) {
        derivedInput.external_ref = originalReceipt.external_ref;
      }
      if (originalReceipt && originalReceipt.receipt_id) {
        derivedInput.original_receipt_id = originalReceipt.receipt_id;
      }
      if (options.input && typeof options.input === 'object') {
        Object.assign(derivedInput, options.input);
      }
    }

    // Emit action.compensating event
    emitEvent('action.compensating', {
      action_id: actionRecord.action_id,
      tenant_id: tenantId,
      conversation_id: actionRecord.conversation_id,
      compensation_action: compensationActionName,
      reason
    });

    // Rule 5: Execute compensation action through executor
    const compensationParams = {
      name: compensationActionName,
      conversationId: actionRecord.conversation_id,
      input: derivedInput,
      requestedBy: {
        kind: 'SYSTEM',
        id: 'compensation_runner'
      },
      confirmed: true,
      throwOnError: false
    };

    // Revenue dispatch resilience: a hung downstream provider call (e.g. a
    // Stripe/Gumroad/Twilio-backed compensation action) must not block this
    // runner forever. Race the executor call against a bounded timeout and
    // always clear the timer so the event loop/tests stay deterministic.
    const timeoutMs = Number.isFinite(options.timeoutMs)
      ? options.timeoutMs
      : (Number.isFinite(deps.compensationTimeoutMs) ? deps.compensationTimeoutMs : DEFAULT_COMPENSATION_TIMEOUT_MS);

    let compResult;
    let timeoutHandle;
    try {
      compResult = await Promise.race([
        Promise.resolve(executor.execute(tenantCtx, compensationParams)),
        new Promise((_, reject) => {
          timeoutHandle = setTimeout(() => {
            reject(new OmniError(
              ERROR_CODES.PROVIDER_UNAVAILABLE,
              `Compensation action "${compensationActionName}" timed out after ${timeoutMs}ms`
            ));
          }, timeoutMs);
        })
      ]);
    } catch (dispatchErr) {
      compResult = {
        ok: false,
        error: {
          code: (dispatchErr && dispatchErr.code) || 'ACTION_FAILURE',
          message: (dispatchErr && dispatchErr.message) || 'Compensation execution failed'
        }
      };
    } finally {
      clearTimeout(timeoutHandle);
    }

    // Red-team: a non-conformant executor could resolve with null/undefined
    // or a non-object. Treat that as a controlled failure, not a crash.
    if (!compResult || typeof compResult !== 'object') {
      compResult = {
        ok: false,
        error: { code: 'ACTION_FAILURE', message: 'Executor returned a malformed result' }
      };
    }

    // Rule 6: Transition original action record status to COMPENSATED only on success
    if (compResult.ok && compResult.status === 'SUCCEEDED') {
      const updatedRecord = {
        ...actionRecord,
        status: 'COMPENSATED',
        completed_at: clock.iso ? clock.iso() : new Date().toISOString(),
        receipt_ids: compResult.receipt
          ? [...(actionRecord.receipt_ids || []), compResult.receipt.receipt_id]
          : [...(actionRecord.receipt_ids || [])]
      };

      assertValid('action_record', updatedRecord);
      if (typeof actionRecordsRepo.save === 'function') {
        await actionRecordsRepo.save(updatedRecord);
      } else if (typeof actionRecordsRepo.put === 'function') {
        await actionRecordsRepo.put(updatedRecord);
      }

      emitEvent('action.compensated', {
        action_id: updatedRecord.action_id,
        compensation_action_id: compResult.actionRecord ? compResult.actionRecord.action_id : null,
        compensation_receipt_id: compResult.receipt ? compResult.receipt.receipt_id : null,
        tenant_id: tenantId,
        conversation_id: updatedRecord.conversation_id,
        reason
      });

      return {
        ok: true,
        status: 'COMPENSATED',
        actionRecord: updatedRecord,
        compensationRecord: compResult.actionRecord,
        compensationReceipt: compResult.receipt,
        compensationResult: compResult
      };
    }

    // Rule 7: If compensation fails, invoke escalation callback & emit escalation event
    const escalationPayload = {
      action_id: actionRecord.action_id,
      tenant_id: tenantId,
      conversation_id: actionRecord.conversation_id,
      reason: 'ACTION_FAILURE',
      error: compResult.error || {
        code: 'ACTION_FAILURE',
        message: 'Compensation execution failed'
      },
      compensation_action: compensationActionName,
      compensation_action_id: compResult.actionRecord ? compResult.actionRecord.action_id : null,
      compensation_error: compResult.error
    };

    // Invoke per-call or default escalation callback
    const escalationHandler = options.onEscalation || deps.onEscalation;
    if (typeof escalationHandler === 'function') {
      try {
        escalationHandler(escalationPayload);
      } catch (_) {}
    }

    // Emit escalation.raised event
    emitEvent('escalation.raised', escalationPayload);

    if (options.throwOnError) {
      throw new OmniError(
        ERROR_CODES.PROVIDER_UNAVAILABLE,
        `Compensation action "${compensationActionName}" failed for action "${actionId}": ${(compResult.error && compResult.error.message) || 'Unknown error'}`
      );
    }

    return {
      ok: false,
      status: 'COMPENSATION_FAILED',
      actionRecord,
      compensationRecord: compResult.actionRecord,
      error: compResult.error || {
        code: 'ACTION_FAILURE',
        message: 'Compensation execution failed'
      },
      compensationResult: compResult
    };
  }

  return {
    compensate,
    actionRecordsRepo
  };
}

/**
 * Standalone compensate function delegating to createCompensationRunner if options provides deps.
 *
 * @param {object|string} tenantCtx
 * @param {string} actionId
 * @param {string} reason
 * @param {object} [options={}]
 * @returns {Promise<object>}
 */
async function compensate(tenantCtx, actionId, reason, options = {}) {
  const runner = createCompensationRunner(options);
  return await runner.compensate(tenantCtx, actionId, reason, options);
}

module.exports = {
  createCompensationRunner,
  createCompensationManager: createCompensationRunner,
  compensate
};
