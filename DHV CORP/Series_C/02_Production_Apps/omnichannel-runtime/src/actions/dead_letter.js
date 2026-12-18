'use strict';

const { assertValid } = require('../contracts/validate');
const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { systemClock } = require('../contracts/clock');
const { createInMemoryActionRecordsRepo } = require('./executor');

// Pass 4 hardening: callers/buyers reach this layer through voice/chat transcripts
// that can carry interrupted speech, mid-sentence digit corrections, EN/ES code-switch
// artifacts, and noisy-audio garbage. actionId/tenantId/reason strings must be sanitized
// before use as lookup keys or persisted payload text.
const MAX_SANITIZED_LEN = 256;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function sanitizeIdLike(value) {
  if (typeof value !== 'string') return value;
  const cleaned = value.replace(CONTROL_CHARS, '').trim();
  return cleaned.length > MAX_SANITIZED_LEN ? cleaned.slice(0, MAX_SANITIZED_LEN) : cleaned;
}

function sanitizeReason(value) {
  if (typeof value !== 'string') return value;
  const cleaned = value.replace(CONTROL_CHARS, '').replace(/\s+/g, ' ').trim();
  return cleaned.length > MAX_SANITIZED_LEN ? `${cleaned.slice(0, MAX_SANITIZED_LEN)}...` : cleaned;
}

/**
 * Creates a Dead Letter Queue (DLQ) Manager instance for monitoring failed actions,
 * listing exhausted actions, and safely replaying dead-lettered operations.
 *
 * @param {object} deps
 * @param {object} deps.executor - ActionExecutor instance for executing action replays
 * @param {object} [deps.repos] - Repository container containing actionRecords
 * @param {object} [deps.actionRecordsRepo] - Action records repo override
 * @param {object} [deps.events] - Event bus for publishing action.dead_lettered events
 * @param {Function} [deps.onDeadLetter] - Callback invoked whenever an action is dead-lettered
 * @param {object} [deps.clock] - Clock service
 * @returns {object} DeadLetterManager
 */
function createDeadLetterManager(deps = {}) {
  const { executor, events } = deps;
  const clock = deps.clock || systemClock;

  let deadLetterCallback = typeof deps.onDeadLetter === 'function' ? deps.onDeadLetter : null;

  const actionRecordsRepo = (deps.repos && deps.repos.actionRecords)
    || deps.actionRecordsRepo
    || (executor && executor.actionRecordsRepo)
    || createInMemoryActionRecordsRepo();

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
   * Registers or replaces the onDeadLetter callback handler.
   *
   * @param {Function} callback - Function receiving (actionRecord)
   */
  function setOnDeadLetter(callback) {
    if (typeof callback !== 'function') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'onDeadLetter callback must be a function'
      );
    }
    deadLetterCallback = callback;
  }

  /**
   * Marks an action record as DEAD_LETTERED and triggers associated callbacks and events.
   *
   * @param {object} actionRecord - Target action record to mark as dead letter
   * @param {object} [options={}] - Optional metadata or reason
   * @returns {object} The updated action record
   */
  function markDeadLetter(actionRecord, options = {}) {
    if (!actionRecord || typeof actionRecord !== 'object') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'actionRecord is required to mark as dead letter'
      );
    }

    // Repos such as the in-memory actionRecordsRepo (see executor.js) persist
    // Object.freeze()'d copies, so records returned by list()/get()/findByStatus()
    // are frozen. Mutating in place would throw "Cannot assign to read only
    // property" in this module's strict mode, breaking the list -> re-mark journey.
    // Work on a shallow copy so marking is safe regardless of record provenance.
    const updated = { ...actionRecord };
    updated.status = 'DEAD_LETTERED';
    if (!updated.completed_at) {
      updated.completed_at = clock.iso ? clock.iso() : new Date().toISOString();
    }

    assertValid('action_record', updated);

    if (typeof actionRecordsRepo.put === 'function') {
      actionRecordsRepo.put(updated);
    } else if (typeof actionRecordsRepo.save === 'function') {
      actionRecordsRepo.save(updated);
    }

    const safeReason = sanitizeReason(options.reason) || 'retries_exhausted';

    emitEvent('action.dead_lettered', {
      action_id: updated.action_id,
      tenant_id: updated.tenant_id,
      conversation_id: updated.conversation_id,
      name: updated.name,
      attempts: updated.attempts,
      receipt_ids: updated.receipt_ids,
      reason: safeReason
    });

    if (typeof deadLetterCallback === 'function') {
      try {
        deadLetterCallback(updated);
      } catch (_) {}
    }

    return updated;
  }

  /**
   * Lists all dead-lettered action records for a given tenant.
   *
   * @param {string} tenantId - Tenant identifier
   * @param {object} [options={}] - Query and pagination options
   * @param {string} [options.name] - Filter by action name
   * @param {string|Date} [options.since] - Filter by completion/request timestamp
   * @param {number} [options.limit] - Maximum records to return
   * @param {number} [options.offset] - Offset records for pagination
   * @returns {Array<object>} List of dead-lettered action records
   */
  function list(tenantId, options = {}) {
    // Same noisy-transcript/admin-console seam as replay(): the DLQ list view is
    // reachable from operator tooling fed by voice/chat capture, so tenantId and
    // the name filter must be sanitized the same way before use as lookup keys.
    const safeTenantId = sanitizeIdLike(tenantId);
    if (!safeTenantId || typeof safeTenantId !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'tenantId is required to list dead letter actions'
      );
    }

    let records = [];
    if (typeof actionRecordsRepo.findByStatus === 'function') {
      records = actionRecordsRepo.findByStatus(safeTenantId, 'DEAD_LETTERED');
    } else if (typeof actionRecordsRepo.list === 'function') {
      records = actionRecordsRepo.list(safeTenantId).filter((r) => r.status === 'DEAD_LETTERED');
    }

    const safeName = sanitizeIdLike(options.name);
    if (safeName) {
      records = records.filter((r) => r.name === safeName);
    }

    if (options.since) {
      const sinceMs = new Date(options.since).getTime();
      if (!isNaN(sinceMs)) {
        records = records.filter((r) => {
          const t = new Date(r.completed_at || r.requested_at).getTime();
          return !isNaN(t) && t >= sinceMs;
        });
      }
    }

    if (typeof options.limit === 'number' && options.limit > 0) {
      const offset = typeof options.offset === 'number' && options.offset >= 0 ? options.offset : 0;
      records = records.slice(offset, offset + options.limit);
    }

    return records;
  }

  /**
   * Replays a dead-lettered action using the SAME idempotency key and tracking
   * a continuation attempt number and generating a new receipt.
   *
   * @param {object|string} tenantCtx - Tenant context object or tenantId string
   * @param {string} actionId - Identifier of the action record to replay
   * @param {object} [options={}] - Replay execution options
   * @param {object} [options.input] - Optional input override
   * @param {boolean} [options.force=false] - Allow replaying non-dead-lettered action
   * @param {boolean} [options.throwOnError=false] - Whether to throw on failure
   * @returns {Promise<object>} Replay execution result
   */
  async function replay(tenantCtx, actionId, options = {}) {
    const rawTenantId = typeof tenantCtx === 'object' && tenantCtx !== null ? tenantCtx.tenantId : tenantCtx;
    const tenantId = sanitizeIdLike(rawTenantId);
    if (!tenantId || typeof tenantId !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'tenantCtx with valid tenantId is required to replay action'
      );
    }

    const safeActionId = sanitizeIdLike(actionId);
    if (!safeActionId || typeof safeActionId !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'actionId is required to replay action'
      );
    }

    if (!executor || typeof executor.execute !== 'function') {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'ActionExecutor is required to replay actions'
      );
    }

    const actionRecord = actionRecordsRepo.get(tenantId, safeActionId);
    if (!actionRecord) {
      throw new OmniError(
        ERROR_CODES.NOT_FOUND,
        `Action record "${safeActionId}" not found for tenant "${tenantId}"`
      );
    }

    if (actionRecord.tenant_id !== tenantId) {
      throw new OmniError(
        ERROR_CODES.TENANT_SCOPE_VIOLATION,
        `Tenant mismatch: action belongs to "${actionRecord.tenant_id}", requested by "${tenantId}"`
      );
    }

    const isEligible = actionRecord.status === 'DEAD_LETTERED' || actionRecord.status === 'FAILED' || options.force;
    if (!isEligible) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Cannot replay action in status "${actionRecord.status}". Only DEAD_LETTERED or FAILED actions can be replayed.`
      );
    }

    const replayParams = {
      actionId: actionRecord.action_id,
      conversationId: actionRecord.conversation_id,
      name: actionRecord.name,
      version: actionRecord.version,
      input: options.input || actionRecord.input,
      idempotencyKey: actionRecord.idempotency_key,
      attempts: actionRecord.attempts,
      receipt_ids: Array.isArray(actionRecord.receipt_ids) ? [...actionRecord.receipt_ids] : [],
      requestedBy: options.requestedBy || actionRecord.requested_by,
      confirmed: options.confirmed !== undefined ? options.confirmed : true,
      approved: options.approved !== undefined ? options.approved : true,
      throwOnError: options.throwOnError || false
    };

    return await executor.execute(tenantCtx, replayParams);
  }

  return {
    list,
    listDeadLetters: list,
    replay,
    replayAction: replay,
    markDeadLetter,
    onDeadLetter: setOnDeadLetter,
    actionRecordsRepo
  };
}

/**
 * Convenience helper to list dead letters across manager or direct repo.
 *
 * @param {object} managerOrRepo - DeadLetterManager or ActionRecords repo
 * @param {string} tenantId - Tenant identifier
 * @param {object} [options={}] - Filter and pagination options
 * @returns {Array<object>}
 */
function listDeadLetters(managerOrRepo, tenantId, options = {}) {
  if (managerOrRepo && typeof managerOrRepo.list === 'function') {
    return managerOrRepo.list(tenantId, options);
  }
  if (managerOrRepo && typeof managerOrRepo.findByStatus === 'function') {
    return managerOrRepo.findByStatus(tenantId, 'DEAD_LETTERED');
  }
  throw new OmniError(
    ERROR_CODES.VALIDATION_FAILED,
    'Invalid DeadLetterManager or action records repository passed to listDeadLetters'
  );
}

/**
 * Convenience helper to replay a dead letter action across manager or executor.
 *
 * @param {object} managerOrExecutor - DeadLetterManager or ActionExecutor instance
 * @param {object|string} tenantCtx - Tenant context object or tenantId
 * @param {string} actionId - Action identifier
 * @param {object} [options={}] - Replay options
 * @returns {Promise<object>}
 */
async function replayAction(managerOrExecutor, tenantCtx, actionId, options = {}) {
  if (managerOrExecutor && typeof managerOrExecutor.replay === 'function') {
    return await managerOrExecutor.replay(tenantCtx, actionId, options);
  }
  if (managerOrExecutor && typeof managerOrExecutor.execute === 'function') {
    const manager = createDeadLetterManager({ executor: managerOrExecutor });
    return await manager.replay(tenantCtx, actionId, options);
  }
  throw new OmniError(
    ERROR_CODES.VALIDATION_FAILED,
    'Invalid DeadLetterManager or ActionExecutor passed to replayAction'
  );
}

module.exports = {
  createDeadLetterManager,
  listDeadLetters,
  replayAction,
  sanitizeIdLike,
  sanitizeReason
};
