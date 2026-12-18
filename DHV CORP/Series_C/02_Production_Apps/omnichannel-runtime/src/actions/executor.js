'use strict';

const crypto = require('crypto');
const { assertValid } = require('../contracts/validate');
const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { systemClock } = require('../contracts/clock');
const { newId: defaultNewId } = require('../contracts/ids');
const { createReceiptWriter } = require('./receipts');

/**
 * Creates an in-memory action records repository if none is passed in deps.
 */
function createInMemoryActionRecordsRepo() {
  const store = new Map();
  return {
    get(tenantId, actionId) {
      const rec = store.get(actionId);
      if (!rec) return null;
      if (tenantId && rec.tenant_id !== tenantId) {
        throw new OmniError(
          ERROR_CODES.TENANT_SCOPE_VIOLATION,
          `Access to action "${actionId}" denied for tenant "${tenantId}"`
        );
      }
      return rec;
    },
    put(record) {
      store.set(record.action_id, Object.freeze({ ...record }));
    },
    save(record) {
      store.set(record.action_id, Object.freeze({ ...record }));
    },
    findByStatus(tenantId, status) {
      const results = [];
      for (const rec of store.values()) {
        if ((!tenantId || rec.tenant_id === tenantId) && rec.status === status) {
          results.push(rec);
        }
      }
      return results;
    },
    list(tenantId) {
      const results = [];
      for (const rec of store.values()) {
        if (!tenantId || rec.tenant_id === tenantId) {
          results.push(rec);
        }
      }
      return results;
    }
  };
}

/**
 * Creates an Action Executor instance for orchestrating action runs.
 *
 * @param {object} deps
 * @param {object} deps.registry - Action registry
 * @param {object} [deps.repos] - Repository container
 * @param {object} [deps.events] - Event bus / emitter
 * @param {object} [deps.receipts] - Receipt writer instance
 * @param {object} [deps.idempotency] - Idempotency service
 * @param {object} [deps.rbac] - RBAC service with can(tenantCtx, perm)
 * @param {object} [deps.clock] - Clock instance
 * @param {object} [deps.ids] - ID generator
 * @returns {object} ActionExecutor
 */
function createActionExecutor(deps = {}) {
  const { registry, events, idempotency, rbac, onDeadLetter } = deps;
  const clock = deps.clock || systemClock;
  const ids = deps.ids || { newId: defaultNewId };

  let actionRecordsRepo = (deps.repos && deps.repos.actionRecords) || deps.actionRecordsRepo;
  if (!actionRecordsRepo) {
    actionRecordsRepo = createInMemoryActionRecordsRepo();
  }

  const receiptWriter = deps.receipts || createReceiptWriter({
    repos: deps.repos,
    clock,
    ids
  });

  function emitEvent(name, payload) {
    if (!events) return;
    try {
      let result;
      if (typeof events.emit === 'function') {
        result = events.emit(name, payload);
      } else if (typeof events.publish === 'function') {
        result = events.publish(name, payload);
      }
      // Cross-system listeners (post-call defect flywheel triggers, verify_prospect_gate
      // handoffs, Second Brain sync) are frequently async; an unhandled rejection here
      // would otherwise crash the process well after this function has returned.
      if (result && typeof result.catch === 'function') {
        result.catch(() => {});
      }
    } catch (_) {}
  }

  /**
   * Invokes a cross-system handoff hook (e.g. dead-letter notifier) and waits for it,
   * swallowing both synchronous throws and asynchronous rejections so a failing
   * downstream handoff never surfaces as an unhandled rejection or blocks the executor.
   */
  async function invokeHandoffHook(fn, actionRecord) {
    if (typeof fn !== 'function') return;
    try {
      await fn(actionRecord);
    } catch (_) {}
  }

  /**
   * Executes an action within a tenant context.
   *
   * @param {object|string} tenantCtx - Tenant context object { tenantId, ... } or tenantId string
   * @param {object} params - Execution parameters
   * @param {string} [params.conversationId] - Conversation identifier
   * @param {string} params.name - Action name
   * @param {string} [params.version] - Action version
   * @param {object} [params.input={}] - Input payload
   * @param {object} [params.requestedBy] - Actor { kind, id }
   * @param {boolean} [params.confirmed=false] - Customer confirmation flag
   * @param {string} [params.idempotencyKey] - Explicit idempotency key
   * @param {boolean} [params.throwOnError=false] - Whether to throw on execution failure
   * @returns {Promise<object>} Execution result
   */
  async function execute(tenantCtx, params = {}) {
    const tenantId = typeof tenantCtx === 'object' && tenantCtx !== null ? tenantCtx.tenantId : tenantCtx;
    if (!tenantId || typeof tenantId !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'tenantCtx.tenantId is required to execute action'
      );
    }

    const {
      name,
      version,
      input = {},
      confirmed = false,
      throwOnError = false
    } = params;

    if (!name || typeof name !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Action name is required'
      );
    }

    // Step 1: Validate tenant enablement
    if (registry && typeof registry.isEnabled === 'function' && !registry.isEnabled(tenantId, name)) {
      const err = new OmniError(
        ERROR_CODES.PERMISSION_DENIED,
        `Action "${name}" is disabled for tenant "${tenantId}"`
      );
      if (throwOnError) throw err;
      return {
        ok: false,
        status: 'FAILED',
        error: { code: ERROR_CODES.PERMISSION_DENIED, message: err.message },
        actionRecord: null,
        receipt: null,
        output: null,
        attempts: 0
      };
    }

    // Retrieve registered action definition and handler
    const actionEntry = registry ? registry.get(name, version) : null;
    if (!actionEntry) {
      const err = new OmniError(
        ERROR_CODES.NOT_FOUND,
        `Action "${name}"${version ? ` (v${version})` : ''} is not registered`
      );
      if (throwOnError) throw err;
      return {
        ok: false,
        status: 'FAILED',
        error: { code: ERROR_CODES.NOT_FOUND, message: err.message },
        actionRecord: null,
        receipt: null,
        output: null,
        attempts: 0
      };
    }

    const actionDef = actionEntry.def;
    const handler = actionEntry.handler;

    // Step 2: Validate permission via RBAC
    if (rbac && typeof rbac.can === 'function' && actionDef.required_permission) {
      const allowed = rbac.can(tenantCtx, actionDef.required_permission);
      if (!allowed) {
        const err = new OmniError(
          ERROR_CODES.PERMISSION_DENIED,
          `Permission "${actionDef.required_permission}" denied for action "${name}"`
        );
        if (throwOnError) throw err;
        return {
          ok: false,
          status: 'FAILED',
          error: { code: ERROR_CODES.PERMISSION_DENIED, message: err.message },
          actionRecord: null,
          receipt: null,
          output: null,
          attempts: 0
        };
      }
    }

    // Step 3: Validate input schema
    if (actionEntry.validateInput) {
      const isInputValid = actionEntry.validateInput(input);
      if (!isInputValid) {
        const errors = actionEntry.validateInput.errors || [];
        const msg = errors.map((e) => `${e.instancePath || '/'}: ${e.message}`).join('; ');
        const err = new OmniError(
          ERROR_CODES.VALIDATION_FAILED,
          `Input validation failed for action "${name}": ${msg}`
        );
        if (throwOnError) throw err;
        return {
          ok: false,
          status: 'FAILED',
          error: { code: ERROR_CODES.VALIDATION_FAILED, message: err.message },
          actionRecord: null,
          receipt: null,
          output: null,
          attempts: 0
        };
      }
    }

    const conversationId = params.conversationId || (ids.newId ? ids.newId('cnv') : `cnv_${crypto.randomUUID()}`);
    const actionId = params.actionId || (ids.newId ? ids.newId('act') : `act_${crypto.randomUUID()}`);
    const requestedAt = params.requestedAt || (clock.iso ? clock.iso() : new Date().toISOString());

    const requestedBy = (params.requestedBy && typeof params.requestedBy === 'object')
      ? {
          kind: params.requestedBy.kind || 'AGENT_AI',
          id: params.requestedBy.id !== undefined ? params.requestedBy.id : null
        }
      : { kind: 'AGENT_AI', id: null };

    // Step 5: Compute idempotency key
    let idempotencyKey = params.idempotencyKey;
    if (!idempotencyKey) {
      const keyFields = (actionDef.idempotency && actionDef.idempotency.key_fields) || [];
      const keyPayload = keyFields.map((f) => `${f}:${input[f] !== undefined ? JSON.stringify(input[f]) : ''}`).join('|');
      const hash = crypto.createHash('sha256').update(keyPayload || JSON.stringify(input)).digest('hex').slice(0, 32);
      idempotencyKey = `${actionDef.name}_${hash}`;
    }

    // Initialize action record
    const actionRecord = {
      action_id: actionId,
      tenant_id: tenantId,
      conversation_id: conversationId,
      name: actionDef.name,
      version: actionDef.version,
      input,
      status: 'REQUESTED',
      idempotency_key: idempotencyKey,
      attempts: typeof params.attempts === 'number' ? params.attempts : 0,
      requested_by: requestedBy,
      requested_at: requestedAt,
      completed_at: null,
      receipt_ids: Array.isArray(params.receipt_ids)
        ? [...params.receipt_ids]
        : (Array.isArray(params.receiptIds) ? [...params.receiptIds] : [])
    };

    // Emit action.requested event
    emitEvent('action.requested', {
      action_id: actionId,
      tenant_id: tenantId,
      conversation_id: conversationId,
      name: actionDef.name,
      version: actionDef.version,
      input,
      requested_by: requestedBy
    });

    // Step 4: Check confirmation policy
    if (actionDef.confirmation_policy === 'HUMAN_APPROVAL' && !params.approved) {
      actionRecord.status = 'APPROVAL_PENDING';
      assertValid('action_record', actionRecord);
      if (typeof actionRecordsRepo.put === 'function') {
        actionRecordsRepo.put(actionRecord);
      }
      return {
        ok: true,
        status: 'APPROVAL_PENDING',
        actionRecord,
        receipt: null,
        output: null,
        error: null,
        attempts: 0
      };
    }

    if (actionDef.confirmation_policy === 'CUSTOMER_CONFIRM' && !confirmed) {
      actionRecord.status = 'REQUESTED';
      assertValid('action_record', actionRecord);
      if (typeof actionRecordsRepo.put === 'function') {
        actionRecordsRepo.put(actionRecord);
      }
      return {
        ok: false,
        status: 'CONFIRMATION_REQUIRED',
        actionRecord,
        receipt: null,
        output: null,
        error: {
          code: 'CONFIRMATION_REQUIRED',
          message: 'Action execution requires explicit customer confirmation'
        },
        attempts: 0
      };
    }

    // Execution phase
    actionRecord.status = 'RUNNING';

    const maxRetries = Math.max(0, actionDef.retry && Number.isInteger(actionDef.retry.max_attempts) ? actionDef.retry.max_attempts : 0);
    const retryOn = new Set((actionDef.retry && actionDef.retry.retry_on) || []);
    const maxTotalAttempts = 1 + maxRetries;
    const timeoutMs = actionDef.timeout_ms || 30000;
    const baseAttempts = typeof params.attempts === 'number' && params.attempts > 0 ? params.attempts : 0;

    // Runs the attempt/retry loop and returns its outcome. Wrapped below in
    // idempotency.withIdempotency (when injected) so that duplicate webhook
    // redeliveries sharing the same idempotencyKey dedupe onto a single
    // in-flight execution instead of double-firing side effects downstream
    // (double FNOL creation, double payment link, etc.).
    async function runAttempts() {
    let loopAttemptCount = 0;

    let succeeded = false;
    let finalOutput = null;
    let finalError = null;
    let lastReceipt = null;

    for (let attempt = 1; attempt <= maxTotalAttempts; attempt++) {
      loopAttemptCount = attempt;
      const effectiveAttempt = baseAttempts + attempt;
      actionRecord.attempts = effectiveAttempt;

      const abortController = new AbortController();
      let timerId = null;

      const timeoutPromise = new Promise((_, reject) => {
        timerId = setTimeout(() => {
          abortController.abort(new OmniError(ERROR_CODES.TIMEOUT, `Action timed out after ${timeoutMs}ms`));
          reject(new OmniError(ERROR_CODES.TIMEOUT, `Action execution timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      });

      let attemptError = null;
      let attemptOutput = null;

      const handlerCtx = {
        signal: abortController.signal,
        attempt: effectiveAttempt,
        actionRecord,
        tenantCtx,
        evidence: {},
        connector: params.connector || deps.connector || null
      };

      try {
        const handlerPromise = Promise.resolve().then(() =>
          handler(input, handlerCtx)
        );

        attemptOutput = await Promise.race([handlerPromise, timeoutPromise]);

        // Validate output schema
        if (actionEntry.validateOutput) {
          const isOutputValid = actionEntry.validateOutput(attemptOutput);
          if (!isOutputValid) {
            const outErrors = actionEntry.validateOutput.errors || [];
            const outMsg = outErrors.map((e) => `${e.instancePath || '/'}: ${e.message}`).join('; ');
            throw new OmniError(
              ERROR_CODES.VALIDATION_FAILED,
              `Output schema validation failed: ${outMsg}`
            );
          }
        }
      } catch (err) {
        attemptError = err;
      } finally {
        if (timerId) clearTimeout(timerId);
      }

      // Step 9: Write EXACTLY ONE receipt per attempt
      if (!attemptError) {
        // Successful attempt: resolve externalRef
        let externalRef = null;
        if (actionDef.success_receipt && actionDef.success_receipt.external_ref_path) {
          const pathParts = actionDef.success_receipt.external_ref_path.split('.');
          let refVal = attemptOutput;
          for (const part of pathParts) {
            refVal = refVal && refVal[part];
          }
          if (refVal) externalRef = String(refVal);
        } else if (attemptOutput && attemptOutput.external_ref) {
          externalRef = String(attemptOutput.external_ref);
        }

        const evidence = {
          attempt: effectiveAttempt,
          local_record_id: !externalRef ? actionId : undefined,
          ...(handlerCtx.evidence || {})
        };
        if (attemptOutput && typeof attemptOutput.matches === 'number') {
          evidence.matches = attemptOutput.matches;
        }

        const successReceipt = receiptWriter.success({
          action: actionRecord,
          attempt: effectiveAttempt,
          externalSystem: actionDef.name,
          externalRef,
          request: input,
          response: attemptOutput,
          evidence
        });

        lastReceipt = successReceipt;
        actionRecord.receipt_ids.push(successReceipt.receipt_id);
        succeeded = true;
        finalOutput = attemptOutput;
        break;
      } else {
        // Failed attempt: record failure receipt
        const errCode = attemptError.code || 'ACTION_EXECUTION_ERROR';
        const failureReceipt = receiptWriter.failure({
          action: actionRecord,
          attempt: effectiveAttempt,
          externalSystem: actionDef.name,
          request: input,
          error: {
            code: errCode,
            message: attemptError.message || 'Execution error'
          },
          evidence: {
            attempt: effectiveAttempt,
            error_code: errCode
          }
        });

        lastReceipt = failureReceipt;
        actionRecord.receipt_ids.push(failureReceipt.receipt_id);
        finalError = attemptError;

        // Step 7: Check retry eligibility
        const canRetry = attempt < maxTotalAttempts && retryOn.has(errCode);
        if (!canRetry) {
          break;
        }

        // Optional backoff sleep if provided
        if (actionDef.retry && Array.isArray(actionDef.retry.backoff_ms)) {
          const delay = actionDef.retry.backoff_ms[attempt - 1] || 0;
          if (delay > 0) {
            await new Promise((r) => setTimeout(r, delay));
          }
        }
      }
    }

    return { succeeded, finalOutput, finalError, lastReceipt, loopAttemptCount };
    }

    const attemptResult = (idempotency && typeof idempotency.withIdempotency === 'function')
      ? await idempotency.withIdempotency(tenantId, idempotencyKey, runAttempts)
      : await runAttempts();

    const { succeeded, finalOutput, finalError, lastReceipt, loopAttemptCount } = attemptResult;

    actionRecord.completed_at = clock.iso ? clock.iso() : new Date().toISOString();

    // Step 10 & 11: Set final status and emit terminal event
    if (succeeded) {
      actionRecord.status = 'SUCCEEDED';
      emitEvent('action.succeeded', {
        action_id: actionId,
        receipt_id: lastReceipt ? lastReceipt.receipt_id : null,
        tenant_id: tenantId,
        conversation_id: conversationId,
        output: finalOutput
      });
    } else {
      const retriesExhausted = maxRetries > 0 && loopAttemptCount >= maxTotalAttempts;
      const isDeadLetter = retriesExhausted || params.deadLetter === true;

      if (isDeadLetter) {
        actionRecord.status = 'DEAD_LETTERED';
        emitEvent('action.dead_lettered', {
          action_id: actionId,
          receipt_id: lastReceipt ? lastReceipt.receipt_id : null,
          tenant_id: tenantId,
          conversation_id: conversationId,
          error_code: finalError ? (finalError.code || 'ACTION_EXECUTION_ERROR') : 'UNKNOWN',
          error_message: finalError ? finalError.message : '',
          attempts: actionRecord.attempts
        });
        // Awaited so dead-letter handoffs to downstream systems (Groq/AxiRate flywheel
        // trigger, Second Brain sync) complete deterministically before this call
        // resolves, instead of racing the caller as an unawaited fire-and-forget promise.
        await invokeHandoffHook(onDeadLetter, actionRecord);
        await invokeHandoffHook(params.onDeadLetter, actionRecord);
      } else {
        actionRecord.status = 'FAILED';
        emitEvent('action.failed', {
          action_id: actionId,
          receipt_id: lastReceipt ? lastReceipt.receipt_id : null,
          tenant_id: tenantId,
          conversation_id: conversationId,
          error_code: finalError ? (finalError.code || 'ACTION_EXECUTION_ERROR') : 'UNKNOWN',
          error_message: finalError ? finalError.message : ''
        });
      }
    }

    // Persist final action record
    assertValid('action_record', actionRecord);
    if (typeof actionRecordsRepo.put === 'function') {
      actionRecordsRepo.put(actionRecord);
    } else if (typeof actionRecordsRepo.save === 'function') {
      actionRecordsRepo.save(actionRecord);
    }

    if (!succeeded && throwOnError) {
      throw finalError || new OmniError(ERROR_CODES.PROVIDER_UNAVAILABLE, 'Action execution failed');
    }

    return {
      ok: succeeded,
      status: actionRecord.status,
      actionRecord,
      receipt: lastReceipt,
      output: finalOutput,
      error: finalError
        ? {
            code: finalError.code || 'ACTION_EXECUTION_ERROR',
            message: finalError.message
          }
        : null,
      attempts: actionRecord.attempts
    };
  }

  return {
    execute,
    actionRecordsRepo
  };
}

module.exports = {
  createActionExecutor,
  createInMemoryActionRecordsRepo
};
