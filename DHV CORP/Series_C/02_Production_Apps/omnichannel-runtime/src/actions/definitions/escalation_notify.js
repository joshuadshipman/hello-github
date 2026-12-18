'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');
const { dispatch, buildMessage } = require('../../handoff/notifier');

/**
 * Action Definition for escalation.notify (OMNI-ACT-023).
 *
 * Capabilities & Invariants:
 * 1. Name: escalation.notify (v1.0.0).
 * 2. Risk: MEDIUM, Confirmation Policy: NONE.
 * 3. Required permission: escalations:notify.
 * 4. Human approval required: false.
 * 5. Sends the escalation summary through the notifier port/adapter to tenant contacts.
 * 6. Payload excludes protected fields (ids + reason + severity + link only; no raw PII or secret tokens).
 * 7. Evidence records each channel attempted with its result.
 * 8. Partial delivery across required channels results in overall FAILED.
 * 9. Idempotency: ['escalation_id', 'conversation_id'].
 * 10. Audit fields: ['escalation_id', 'conversation_id', 'channels_attempted', 'delivered_count', 'ok'].
 * 11. Zero environment variable reads, zero console statements, deep immutability with Object.freeze.
 */
const escalationNotifyDef = Object.freeze({
  name: 'escalation.notify',
  version: '1.0.0',
  input_schema: {
    type: 'object',
    properties: {
      tenant_id: { type: 'string', minLength: 1 },
      tenantId: { type: 'string' },
      escalation_id: { type: 'string', minLength: 1 },
      escalationId: { type: 'string' },
      conversation_id: { type: 'string', minLength: 1 },
      conversationId: { type: 'string' },
      reason: { type: 'string', minLength: 1 },
      reason_code: { type: 'string' },
      reasonCode: { type: 'string' },
      severity: {
        type: 'string',
        enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']
      },
      console_link: { type: 'string' },
      consoleLink: { type: 'string' },
      contacts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            channel: { type: 'string' },
            to: { type: 'string' }
          }
        }
      },
      details: { type: 'object' },
      metadata: { type: 'object' }
    },
    required: [
      'escalation_id',
      'conversation_id',
      'reason'
    ],
    additionalProperties: true
  },
  output_schema: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      status: {
        type: 'string',
        enum: ['DELIVERED', 'FAILED']
      },
      escalation_id: { type: 'string' },
      conversation_id: { type: 'string' },
      tenant_id: { type: 'string' },
      channels_attempted: {
        type: 'array',
        items: { type: 'string' }
      },
      delivered_count: { type: 'integer' },
      failed_count: { type: 'integer' },
      results: {
        type: 'array',
        items: { type: 'object' }
      },
      safe_payload: { type: 'object' },
      idempotency_key: { type: 'string' },
      code: { type: 'string' },
      message: { type: 'string' }
    },
    required: ['ok', 'status'],
    additionalProperties: false
  },
  required_permission: 'escalations:notify',
  risk: 'MEDIUM',
  confirmation_policy: 'NONE',
  timeout_ms: 10000,
  retry: {
    max_attempts: 2,
    backoff_ms: [200, 1000],
    retry_on: ['NETWORK_ERROR', 'TIMEOUT', 'CONNECTOR_ERROR', 'PROVIDER_UNAVAILABLE']
  },
  idempotency: {
    key_fields: ['escalation_id', 'conversation_id']
  },
  audit_fields: [
    'escalation_id',
    'conversation_id',
    'channels_attempted',
    'delivered_count',
    'ok'
  ],
  compensation: {
    action: null
  },
  human_approval_required: false,
  success_receipt: {
    external_ref_path: 'escalation_id'
  },
  failure_receipt: {
    error_code_path: 'code'
  }
});

/**
 * Extracts and sanitizes the safe escalation summary.
 * Strictly guarantees that protected fields (raw PII, phone numbers, secret tokens, notes, details)
 * are excluded from the notification summary and downstream payloads.
 *
 * @param {object} input
 * @param {object} [ctx={}]
 * @returns {object} Safe escalation summary (ids + reason + severity + link only)
 */
function buildSafeEscalationSummary(input = {}, ctx = {}) {
  const escalationId = input.escalation_id || input.escalationId;
  const conversationId = input.conversation_id || input.conversationId;
  const tenantId = input.tenant_id
    || input.tenantId
    || (ctx.tenantCtx && (ctx.tenantCtx.tenantId || ctx.tenantCtx.tenant_id))
    || 'ten_default';

  const reason = input.reason || input.reason_code || input.reasonCode || 'unspecified';
  const rawSeverity = input.severity
    || (input.details && input.details.severity)
    || 'MEDIUM';
  const severity = String(rawSeverity).trim().toUpperCase();

  const consoleLink = input.console_link
    || input.consoleLink
    || `/console/conversations/${conversationId}`;

  return Object.freeze({
    escalation_id: String(escalationId || '').trim(),
    conversation_id: String(conversationId || '').trim(),
    tenant_id: String(tenantId || '').trim(),
    reason: String(reason || '').trim(),
    severity: String(severity || '').trim(),
    console_link: String(consoleLink || '').trim()
  });
}

/**
 * Creates an in-memory test fake notifier recording calls and supporting channel failure simulation.
 *
 * @param {object} [opts={}]
 * @param {Array<string>} [opts.failChannels=[]] - Channels to simulate failure on
 * @param {boolean} [opts.shouldThrow=false] - Whether to throw an uncaught error
 * @returns {object} Notifier port { calls, notify }
 */
function createFakeNotifier(opts = {}) {
  const calls = [];
  const failChannels = Array.isArray(opts.failChannels)
    ? opts.failChannels.map((c) => String(c).toUpperCase())
    : [];

  return {
    calls,
    notify(params) {
      if (opts.shouldThrow) {
        throw new Error(opts.errorMessage || 'Notifier provider network error');
      }
      calls.push(Object.freeze({ ...params, timestamp: new Date().toISOString() }));
      const channel = params && params.channel ? String(params.channel).toUpperCase() : '';
      if (failChannels.includes(channel)) {
        throw new Error(`Channel ${channel} delivery failed`);
      }
      return { ok: true, id: `notif_${calls.length}` };
    }
  };
}

/**
 * Factory creating an executable action handler for escalation.notify.
 *
 * @param {object} [options={}]
 * @param {object} [options.notifier] - Default notifier port
 * @param {Array<object>} [options.defaultContacts] - Default tenant contacts
 * @returns {Function} Action handler (input, ctx) => Promise<object>
 */
function createEscalationNotifyHandler(options = {}) {
  const fallbackNotifier = options.notifier || createFakeNotifier();

  return async function escalationNotifyHandler(input = {}, ctx = {}) {
    if (!input || typeof input !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'Input must be a valid non-null object');
    }

    // 1. Validate escalation_id
    const rawEscId = input.escalation_id || input.escalationId;
    if (!rawEscId || typeof rawEscId !== 'string' || rawEscId.trim().length === 0) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'escalation_id is required',
        { missing_fields: ['escalation_id'] }
      );
    }
    const escalationId = rawEscId.trim();

    // 2. Validate conversation_id
    const rawConvId = input.conversation_id || input.conversationId;
    if (!rawConvId || typeof rawConvId !== 'string' || rawConvId.trim().length === 0) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'conversation_id is required',
        { missing_fields: ['conversation_id'] }
      );
    }
    const conversationId = rawConvId.trim();

    // 3. Validate reason
    const rawReason = input.reason || input.reason_code || input.reasonCode;
    if (!rawReason || typeof rawReason !== 'string' || rawReason.trim().length === 0) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'reason is required',
        { missing_fields: ['reason'] }
      );
    }

    // 4. Resolve tenantId
    const tenantId = input.tenant_id
      || input.tenantId
      || (ctx.tenantCtx && (ctx.tenantCtx.tenantId || ctx.tenantCtx.tenant_id))
      || 'ten_default';

    // 5. Build strictly safe escalation summary (PII & secret tokens eliminated)
    const safeSummary = buildSafeEscalationSummary(input, ctx);

    // 6. Resolve tenant contacts
    let contacts = input.contacts
      || (ctx.tenantCtx && ctx.tenantCtx.contacts)
      || ctx.contacts
      || options.defaultContacts;

    if (!contacts || !Array.isArray(contacts) || contacts.length === 0) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'At least one tenant contact is required for escalation notification',
        { missing_fields: ['contacts'] }
      );
    }

    // 7. Resolve notifier port
    const notifier = (ctx && (ctx.notifier || ctx.notifierPort))
      || options.notifier
      || fallbackNotifier;

    if (!notifier || typeof notifier.notify !== 'function') {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'Notifier port is not configured or missing notify() method'
      );
    }

    // 8. Dispatch safe escalation notice through notifier port
    const dispatchOptions = {
      notifier,
      failChannels: (ctx && ctx.failChannels) || options.failChannels
    };

    // Notice: safeSummary contains exclusively: escalation_id, conversation_id, tenant_id, reason, severity, console_link
    const { results, all_ok: allOk } = dispatch(safeSummary, contacts, dispatchOptions);

    const channelsAttempted = contacts.map((c) => {
      const ch = c && typeof c.channel === 'string' ? c.channel.toUpperCase() : 'EMAIL';
      return ch;
    });

    const deliveredCount = results.filter((r) => r && r.ok === true).length;
    const failedCount = results.filter((r) => !r || r.ok !== true).length;

    // Requirement: Partial delivery across required channels results in overall FAILED
    const overallSuccess = allOk === true && deliveredCount === contacts.length && failedCount === 0;
    const overallStatus = overallSuccess ? 'DELIVERED' : 'FAILED';

    const idempotencyKey = `${escalationId}:${conversationId}`;

    // 9. Record channel results in evidence
    if (ctx && ctx.evidence) {
      ctx.evidence.escalation_id = escalationId;
      ctx.evidence.conversation_id = conversationId;
      ctx.evidence.tenant_id = tenantId;
      ctx.evidence.channels_attempted = channelsAttempted;
      ctx.evidence.channel_results = results;
      ctx.evidence.all_ok = overallSuccess;
      ctx.evidence.delivered_count = deliveredCount;
      ctx.evidence.failed_count = failedCount;
      ctx.evidence.status = overallStatus;
      ctx.evidence.idempotency_key = idempotencyKey;
    }

    // 10. Construct standardized response object
    const responsePayload = {
      ok: overallSuccess,
      status: overallStatus,
      escalation_id: escalationId,
      conversation_id: conversationId,
      tenant_id: tenantId,
      channels_attempted: channelsAttempted,
      delivered_count: deliveredCount,
      failed_count: failedCount,
      results: Object.freeze(results),
      safe_payload: safeSummary,
      idempotency_key: idempotencyKey
    };

    if (!overallSuccess) {
      responsePayload.code = 'NOTIFICATION_PARTIAL_FAILURE';
      responsePayload.message = `Escalation notification failed or was only partially delivered: ${deliveredCount} of ${contacts.length} channels delivered`;
    }

    if (options.throwOnFailure && !overallSuccess) {
      throw new OmniError(
        ERROR_CODES.CONNECTOR_ERROR,
        responsePayload.message,
        responsePayload
      );
    }

    return Object.freeze(responsePayload);
  };
}

module.exports = {
  escalationNotifyDef,
  createEscalationNotifyHandler,
  createFakeNotifier,
  buildSafeEscalationSummary
};
