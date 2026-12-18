'use strict';

/**
 * Failed SMS Delivery Policy Handler (OMNI-SMS-010)
 *
 * Classifies failed SMS deliveries and applies fixed policies per class:
 * 1. TRANSIENT (30001, 30002, 30008):
 *    - Schedules bounded retries (up to 2) with backoff through an injected scheduler.
 *    - Uses same idempotency root + attempt suffix (:retry1, :retry2).
 *    - Original failure schedules :retry1 at +60s.
 *    - Failure of :retry1 schedules :retry2.
 *    - Failure of :retry2 is terminal (schedules nothing).
 *
 * 2. OPTED_OUT (21610):
 *    - Revokes SMS consent for both TRANSACTIONAL and MARKETING purposes.
 *    - Provenance evidence source: 'PROVIDER_ERROR'.
 *
 * 3. PERMANENT (30003, 30005, 30006, 30007, 30034):
 *    - Marks destination identifier reachable: false.
 *    - Raises ACTION_FAILURE escalation ONLY if the message belonged to an ACTIVE workflow.
 *
 * 4. UNKNOWN:
 *    - Unlisted codes or null/undefined -> no action.
 *
 * Architectural Invariants:
 * - Clean-room environment: zero ambient environment access.
 * - Zero terminal logging.
 * - Retries route through scheduler and outbound sender, never raw provider send.
 */

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Canonical error classification categories.
 */
const ERROR_CLASSES = Object.freeze({
  PERMANENT: 'PERMANENT',
  OPTED_OUT: 'OPTED_OUT',
  TRANSIENT: 'TRANSIENT',
  UNKNOWN: 'UNKNOWN'
});

/**
 * Provider error code classification mapping.
 */
const CODE_MAP = Object.freeze({
  // PERMANENT errors: non-deliverable, invalid routing or carrier blocks
  30003: ERROR_CLASSES.PERMANENT, // Unreachable destination handset
  30005: ERROR_CLASSES.PERMANENT, // Unknown destination handset
  30006: ERROR_CLASSES.PERMANENT, // Landline or unreachable carrier
  30007: ERROR_CLASSES.PERMANENT, // Carrier violation
  30034: ERROR_CLASSES.PERMANENT, // US A2P 10DLC unregistered number

  // OPTED_OUT errors: carrier or provider-level opt-out
  21610: ERROR_CLASSES.OPTED_OUT, // Recipient opted out

  // TRANSIENT errors: queue or account concurrency issues eligible for retry
  30001: ERROR_CLASSES.TRANSIENT, // Queue overflow
  30002: ERROR_CLASSES.TRANSIENT, // Account suspended
  30008: ERROR_CLASSES.TRANSIENT  // Unknown / transient provider failure
});

/**
 * Classifies an SMS delivery error code into one of four canonical classes:
 * PERMANENT | OPTED_OUT | TRANSIENT | UNKNOWN.
 *
 * @param {string|number|null|undefined} code - Raw error code from provider callback
 * @returns {'PERMANENT'|'OPTED_OUT'|'TRANSIENT'|'UNKNOWN'}
 */
function classifyError(code) {
  if (code === null || code === undefined || code === '') {
    return ERROR_CLASSES.UNKNOWN;
  }
  const numericCode = Number(code);
  if (!Number.isInteger(numericCode)) {
    return ERROR_CLASSES.UNKNOWN;
  }
  return CODE_MAP[numericCode] || ERROR_CLASSES.UNKNOWN;
}

/**
 * Parses an idempotency key to extract the root key and current retry attempt count.
 * E.g.:
 * - 'send_key_123' -> { rootKey: 'send_key_123', attempt: 0 }
 * - 'send_key_123:retry1' -> { rootKey: 'send_key_123', attempt: 1 }
 * - 'send_key_123:retry2' -> { rootKey: 'send_key_123', attempt: 2 }
 *
 * @param {string} key
 * @returns {{ rootKey: string, attempt: number }}
 */
function parseRetryKey(key) {
  if (!key || typeof key !== 'string') {
    return { rootKey: key || '', attempt: 0 };
  }
  const match = key.match(/^(.*?):retry(\d+)$/);
  if (match) {
    return {
      rootKey: match[1],
      attempt: parseInt(match[2], 10)
    };
  }
  return {
    rootKey: key,
    attempt: 0
  };
}

/**
 * Gets current timestamp in milliseconds from clock or system time.
 *
 * @param {object} [clock]
 * @returns {number}
 */
function getClockNowMs(clock) {
  if (clock && typeof clock.now === 'function') {
    const val = clock.now();
    if (val instanceof Date) return val.getTime();
    if (typeof val === 'number') return val;
    if (typeof val === 'string') return new Date(val).getTime();
  }
  return Date.now();
}

/**
 * Generates an identifier conforming to schema prefix patterns.
 *
 * @param {string} prefix
 * @param {object} [ids]
 * @returns {string}
 */
function makeId(prefix, ids) {
  if (ids && typeof ids.newId === 'function') {
    return ids.newId(prefix);
  }
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
}

/**
 * Applies delivery failure policy to a failed SMS transmission.
 *
 * @param {string|object} arg1 - Tenant ID or params object
 * @param {object} [arg2] - Params object or injected dependencies
 * @param {object} [arg3] - Injected dependencies (if tenantId passed as arg1)
 * @returns {Promise<object>} Outcome summary
 */
async function applyFailurePolicy(arg1, arg2, arg3) {
  let params = {};
  let deps = {};

  if (typeof arg1 === 'string') {
    params = { tenantId: arg1, ...(arg2 || {}) };
    deps = arg3 || {};
  } else if (typeof arg1 === 'object' && arg1 !== null) {
    params = arg1;
    deps = arg2 || {};
  }

  const merged = { ...params, ...deps };
  const tenantId = params.tenantId || params.tenant_id || deps.tenantId;

  if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'tenantId must be a non-empty string'
    );
  }

  const rawCode = params.errorCode !== undefined
    ? params.errorCode
    : (params.code !== undefined ? params.code : merged.errorCode);

  const errorClass = classifyError(rawCode);

  const to = params.to || params.recipient || params.identifier || params.message?.to;
  const from = params.from || params.senderNumber || params.message?.from;
  const messageSid = params.messageSid || params.message_sid || params.messageId || params.message?.sid || null;
  const idempotencyKey = params.idempotencyKey || params.idempotency_key || params.message?.idempotencyKey || '';
  const conversationId = params.conversationId || params.conversation_id || params.message?.conversationId || null;

  const clock = deps.clock || merged.clock;
  const ids = deps.ids || merged.ids;
  const repos = deps.repos || merged.repos;
  const consent = deps.consent || merged.consent;
  const scheduler = deps.scheduler || merged.scheduler;
  const events = deps.events || merged.events;

  const nowMs = getClockNowMs(clock);
  const nowIso = new Date(nowMs).toISOString();

  const result = {
    tenantId,
    errorCode: rawCode,
    errorClass,
    action: 'NONE',
    timestamp: nowIso
  };

  // 1. TRANSIENT POLICY (30001, 30002, 30008)
  if (errorClass === ERROR_CLASSES.TRANSIENT) {
    const { rootKey, attempt } = parseRetryKey(idempotencyKey);

    // Bounded retries: failure of :retry2 is terminal (attempt 2 schedules nothing)
    if (attempt >= 2) {
      result.action = 'NONE';
      result.scheduled = false;
      result.retriesExhausted = true;
      return result;
    }

    const nextAttempt = attempt + 1;
    const retryKey = `${rootKey}:retry${nextAttempt}`;
    const delaySeconds = merged.retryDelaySeconds !== undefined ? merged.retryDelaySeconds : 60;
    const runAtIso = new Date(nowMs + delaySeconds * 1000).toISOString();

    const job = {
      job_id: makeId('job', ids),
      tenant_id: tenantId,
      tenantId,
      key: retryKey,
      idempotency_key: retryKey,
      idempotencyKey: retryKey,
      attempt: nextAttempt,
      delay_seconds: delaySeconds,
      delaySeconds,
      run_at: runAtIso,
      runAt: runAtIso,
      scheduled_at: runAtIso,
      payload: {
        to,
        from,
        body: params.body || params.message?.body,
        purpose: params.purpose || params.message?.purpose || 'TRANSACTIONAL',
        conversationId,
        idempotencyKey: retryKey,
        ...(params.payload || {})
      }
    };

    if (scheduler) {
      if (typeof scheduler.schedule === 'function') {
        await scheduler.schedule(tenantId, job);
      } else if (typeof scheduler.scheduleJob === 'function') {
        await scheduler.scheduleJob(job);
      } else if (typeof scheduler.enqueue === 'function') {
        await scheduler.enqueue(tenantId, job);
      } else if (typeof scheduler === 'function') {
        await scheduler(tenantId, job);
      }
    }

    result.action = 'SCHEDULE_RETRY';
    result.scheduled = true;
    result.retryKey = retryKey;
    result.delaySeconds = delaySeconds;
    result.runAt = runAtIso;
    result.job = job;
    return result;
  }

  // 2. OPTED_OUT POLICY (21610)
  if (errorClass === ERROR_CLASSES.OPTED_OUT) {
    if (consent && typeof consent.revoke === 'function') {
      await consent.revoke(tenantId, {
        identifier: to,
        channel: 'SMS',
        evidence: {
          source: 'PROVIDER_ERROR',
          text: `Twilio Error 21610: Recipient opted out`,
          text_version: '1.0',
          provider_message_ref: messageSid || null
        },
        conversationId
      });
    }

    result.action = 'CONSENT_REVOKED';
    result.revoked = true;
    return result;
  }

  // 3. PERMANENT POLICY (30003, 30005, 30006, 30007, 30034)
  if (errorClass === ERROR_CLASSES.PERMANENT) {
    // 3a. Mark destination identifier reachable = false
    result.reachable = false;

    if (deps.identities && typeof deps.identities.setReachable === 'function') {
      await deps.identities.setReachable(tenantId, to, false);
    } else if (deps.contacts && typeof deps.contacts.setReachable === 'function') {
      await deps.contacts.setReachable(tenantId, to, false);
    }

    if (repos?.customer_identifiers && typeof repos.customer_identifiers.query === 'function') {
      const existing = await repos.customer_identifiers.query(tenantId, {
        where: { value: to }
      });
      if (existing && existing.length > 0) {
        for (const record of existing) {
          record.reachable = false;
          record.last_seen_at = nowIso;
          await repos.customer_identifiers.put(tenantId, record);
        }
      } else {
        const identifierId = 'cid_' + crypto.randomUUID().replace(/-/g, '');
        const customerId = 'cus_' + crypto.randomUUID().replace(/-/g, '');
        await repos.customer_identifiers.put(tenantId, {
          identifier_id: identifierId,
          tenant_id: tenantId,
          customer_id: customerId,
          kind: 'PHONE_E164',
          value: to,
          verified: false,
          reachable: false,
          first_seen_at: nowIso,
          last_seen_at: nowIso
        });
      }
    }

    // 3b. Evaluate active workflow state
    let workflow = params.workflow || params.workflowState || params.workflow_state || null;
    const workflowStateId = params.workflowStateId || params.workflow_state_id;

    if (!workflow && workflowStateId && repos?.workflow_states && typeof repos.workflow_states.get === 'function') {
      workflow = await repos.workflow_states.get(tenantId, workflowStateId);
    } else if (!workflow && conversationId && repos?.workflow_states && typeof repos.workflow_states.query === 'function') {
      const states = await repos.workflow_states.query(tenantId, {
        where: { conversation_id: conversationId }
      });
      if (states && states.length > 0) {
        workflow = states[0];
      }
    }

    const workflowStatus = typeof workflow === 'string'
      ? workflow.toUpperCase()
      : (workflow?.status || workflow?.state || '').toUpperCase();

    const isActiveWorkflow = workflowStatus === 'ACTIVE';

    if (isActiveWorkflow) {
      const escalationId = 'esc_' + crypto.randomUUID().replace(/-/g, '');
      const escalationDoc = {
        escalation_id: escalationId,
        tenant_id: tenantId,
        conversation_id: conversationId || 'cnv_default',
        reason_code: 'ACTION_FAILURE',
        severity: params.severity || deps.severity || 'HIGH',
        raised_at: nowIso,
        status: 'OPEN',
        raised_by: {
          kind: 'SYSTEM',
          id: 'failure_policy'
        },
        details: {
          code: String(rawCode),
          error_class: 'PERMANENT',
          identifier: to,
          message_sid: messageSid || null,
          workflow_id: workflow?.workflow_id || null,
          workflow_state_id: workflow?.workflow_state_id || null
        }
      };

      if (repos?.escalations && typeof repos.escalations.put === 'function') {
        await repos.escalations.put(tenantId, escalationDoc);
      }

      if (events && typeof events.append === 'function') {
        await events.append(tenantId, {
          event_id: 'evt_' + crypto.randomUUID().replace(/-/g, ''),
          schema_version: 1,
          tenant_id: tenantId,
          conversation_id: conversationId || 'cnv_default',
          session_id: params.sessionId || null,
          channel: 'SMS',
          type: 'escalation.raised',
          recorded_at: nowIso,
          idempotency_key: `escalation:action_failure:${escalationId}`,
          payload: {
            escalation_id: escalationId,
            reason_code: 'ACTION_FAILURE',
            severity: params.severity || deps.severity || 'HIGH'
          }
        });
      }

      const escalationHook = deps.onEscalation || merged.onEscalation;
      if (typeof escalationHook === 'function') {
        try {
          await escalationHook(escalationDoc);
        } catch (_) {}
      }

      if (deps.escalationService && typeof deps.escalationService.raise === 'function') {
        await deps.escalationService.raise({ tenantId }, escalationDoc);
      }

      result.action = 'PERMANENT_FAILURE_ESCALATED';
      result.escalated = true;
      result.escalation = escalationDoc;
      return result;
    }

    result.action = 'PERMANENT_FAILURE_MARKED_UNREACHABLE';
    result.escalated = false;
    return result;
  }

  // 4. UNKNOWN POLICY
  return result;
}

/**
 * Creates a configured failure policy handler instance.
 *
 * @param {object} [deps={}] - Injected dependencies
 * @returns {object}
 */
function createFailurePolicy(deps = {}) {
  return {
    classifyError,
    parseRetryKey,
    apply: (tenantId, params) => {
      if (typeof tenantId === 'object') {
        return applyFailurePolicy(tenantId, deps);
      }
      return applyFailurePolicy(tenantId, params, deps);
    },
    handleFailedDelivery: (tenantId, params) => {
      if (typeof tenantId === 'object') {
        return applyFailurePolicy(tenantId, deps);
      }
      return applyFailurePolicy(tenantId, params, deps);
    }
  };
}

module.exports = {
  classifyError,
  applyFailurePolicy,
  handleFailedDelivery: applyFailurePolicy,
  createFailurePolicy,
  parseRetryKey,
  ERROR_CLASSES,
  CODE_MAP
};
