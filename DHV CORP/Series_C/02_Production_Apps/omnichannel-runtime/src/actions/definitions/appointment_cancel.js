'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Action Definition for appointment.cancel (OMNI-ACT-019).
 *
 * Capabilities & Invariants:
 * 1. Name: appointment.cancel (v1.0.0).
 * 2. Risk: MEDIUM, Confirmation Policy: CUSTOMER_CONFIRM.
 * 3. Required permission: appointments:cancel.
 * 4. Human approval required: false.
 * 5. Idempotency: ['appointment_id', 'conversation_id'] deriving `${appointment_id}:${conversation_id}`.
 * 6. Audit fields: ['appointment_id', 'reason', 'ok'].
 * 7. Compensation Action: null (non-reversible action; once cancelled in system of record, customer must re-book).
 * 8. Input validation:
 *    - appointment_id: string minLength 1 (external_ref from prior appointment.book or appointment.reschedule receipt)
 *    - customer_confirmed: boolean (strictly true)
 *    - conversation_id: string minLength 1
 *    - reason: optional string explaining the cancellation
 * 9. Success receipt: external_ref = appointment ID.
 * 10. Zero environment variable reads, deep immutability with Object.freeze.
 *
 * Pass 2 (End-to-End Customer Journey) seam: cancellation is a fan-out point for
 * downstream fulfillment systems (SMS handoff, preliminary ACORD/dispatch ticket,
 * Stripe/Gumroad payment link) that were opened earlier in the same conversation.
 * `buildCancellationJourneySignals` emits a deterministic, side-effect-free contract
 * describing what those systems must do in response; this module never calls them
 * directly (no network calls), matching the render/compute-only architecture used
 * elsewhere in the action registry.
 *
 * Pass 7 (OSINT/Mirofish Live Integration & Zero-Slop Stress Verification) seam:
 * - `buildCancellationTelemetryContract` emits a versioned, deterministic telemetry
 *   envelope so OSINT/Mirofish ingestion and any analytics consumer can key off a
 *   stable event shape instead of parsing the success receipt.
 * - `routeJarvisSignal` performs non-LLM, table-driven classification of the
 *   cancellation reason into a Jarvis/JEV routing channel. Purely deterministic
 *   string matching; never calls a model or network.
 * - `getCancellationMessage` carries EN/ES parity for every customer-facing
 *   message key (`CANCELLATION_MESSAGES`), so bilingual output never silently
 *   falls back to English for a missing key.
 * - The handler holds no shared mutable module-level state, so concurrent
 *   invocations (high-concurrency stress) never interleave data between calls;
 *   each call's connector/clock/evidence are scoped to that call's ctx/options.
 */
const SMS_HANDOFF_MAX_LATENCY_MS = 5000;
const TELEMETRY_EVENT_VERSION = '1.0.0';

/**
 * EN/ES parity table for customer-facing cancellation messages. Every locale
 * object must declare the exact same set of keys; parity is enforced by the
 * deterministic test suite, not at runtime, to keep this module side-effect-free.
 */
const CANCELLATION_MESSAGES = Object.freeze({
  en: Object.freeze({
    confirmed: 'Your appointment has been cancelled.',
    rebook_prompt: 'Would you like to rebook a new appointment?'
  }),
  es: Object.freeze({
    confirmed: 'Su cita ha sido cancelada.',
    rebook_prompt: '¿Desea reprogramar una nueva cita?'
  })
});

/**
 * Looks up a customer-facing cancellation message by key/locale with EN parity
 * fallback for unsupported locales. Pure, deterministic, no I/O.
 *
 * @param {string} key - One of the keys in CANCELLATION_MESSAGES.en
 * @param {string} [locale='en']
 * @returns {string}
 */
function getCancellationMessage(key, locale = 'en') {
  const normalizedLocale = typeof locale === 'string' && CANCELLATION_MESSAGES[locale.toLowerCase()]
    ? locale.toLowerCase()
    : 'en';
  const bundle = CANCELLATION_MESSAGES[normalizedLocale];
  const message = bundle[key];
  if (typeof message !== 'string') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Unknown cancellation message key "${key}"`,
      { key, locale: normalizedLocale }
    );
  }
  return message;
}

/**
 * Non-LLM, table-driven classification of a cancellation reason into a
 * Jarvis/JEV routing channel. Deterministic string matching only; this is the
 * "non-LLM deterministic signal routing" seam from Pass 7 -- no model call,
 * no network call, same input always yields the same output.
 *
 * @param {string} reason
 * @returns {object} Frozen routing signal
 */
const JEV_ROUTING_TABLE = Object.freeze([
  Object.freeze({ match: /no[\s-]?show/i, reasonKey: 'NO_SHOW', channel: 'jev.appointments.cancel.noshow' }),
  Object.freeze({ match: /provider|staff|clinician/i, reasonKey: 'PROVIDER_REQUESTED', channel: 'jev.appointments.cancel.provider' }),
  Object.freeze({ match: /reschedul/i, reasonKey: 'RESCHEDULE_INTENT', channel: 'jev.appointments.cancel.reschedule_intent' })
]);
const JEV_DEFAULT_CHANNEL = Object.freeze({ reasonKey: 'CUSTOMER_REQUESTED', channel: 'jev.appointments.cancel.customer' });

function routeJarvisSignal(reason) {
  const text = typeof reason === 'string' ? reason : '';
  const matched = JEV_ROUTING_TABLE.find((rule) => rule.match.test(text));
  const { reasonKey, channel } = matched || JEV_DEFAULT_CHANNEL;
  return Object.freeze({
    channel,
    reason_key: reasonKey,
    deterministic: true,
    llm_invoked: false,
    network_call: false
  });
}

/**
 * Builds a versioned, deterministic telemetry envelope describing a completed
 * cancellation for OSINT/Mirofish and other cross-module analytics consumers.
 * Pure function: computed entirely from inputs already resolved by the handler.
 *
 * @param {object} params
 * @returns {object} Frozen telemetry contract
 */
function buildCancellationTelemetryContract({ appointmentId, conversationId, tenantId, idempotencyKey, reason }) {
  return Object.freeze({
    event: 'appointment.cancel.completed',
    event_version: TELEMETRY_EVENT_VERSION,
    appointment_id: appointmentId,
    conversation_id: conversationId,
    tenant_id: tenantId,
    idempotency_key: idempotencyKey,
    jarvis_signal: routeJarvisSignal(reason),
    emitted_fields: Object.freeze(['appointment_id', 'conversation_id', 'tenant_id', 'idempotency_key', 'jarvis_signal'])
  });
}

const appointmentCancelDef = Object.freeze({
  name: 'appointment.cancel',
  version: '1.0.0',
  input_schema: {
    type: 'object',
    properties: {
      appointment_id: { type: 'string', minLength: 1 },
      reason: { type: 'string' },
      customer_confirmed: { type: 'boolean' },
      conversation_id: { type: 'string', minLength: 1 },
      conversationId: { type: 'string' },
      tenant_id: { type: 'string' },
      tenantId: { type: 'string' },
      locale: { type: 'string' },
      language: { type: 'string' },
      metadata: { type: 'object' }
    },
    required: [
      'appointment_id',
      'customer_confirmed',
      'conversation_id'
    ],
    additionalProperties: true
  },
  output_schema: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      appointment_id: { type: 'string' },
      external_ref: { type: 'string' },
      status: { type: 'string' },
      reason: { type: 'string' },
      cancelled_at: { type: 'string' },
      idempotency_key: { type: 'string' },
      data: { type: 'object' },
      journey_signals: { type: 'object' },
      telemetry: { type: 'object' },
      locale: { type: 'string' },
      customer_message: { type: 'string' },
      code: { type: 'string' },
      message: { type: 'string' }
    },
    required: ['ok'],
    additionalProperties: false
  },
  required_permission: 'appointments:cancel',
  risk: 'MEDIUM',
  confirmation_policy: 'CUSTOMER_CONFIRM',
  timeout_ms: 10000,
  retry: {
    max_attempts: 2,
    backoff_ms: [200, 1000],
    retry_on: ['NETWORK_ERROR', 'TIMEOUT', 'CONNECTOR_ERROR', 'PROVIDER_UNAVAILABLE']
  },
  idempotency: {
    key_fields: ['appointment_id', 'conversation_id']
  },
  audit_fields: ['appointment_id', 'reason', 'ok'],
  compensation: {
    action: null
  },
  human_approval_required: false,
  success_receipt: {
    external_ref_path: 'appointment_id'
  },
  failure_receipt: {
    error_code_path: 'code'
  }
});

/**
 * Builds the deterministic downstream-journey contract for a completed cancellation.
 * Pure function: no network/IO. Consumed by the SMS handoff dispatcher, dispatch-ticket
 * closer, and Stripe/Gumroad payment-link voider that sit after appointment.cancel in
 * the Pass 2 customer journey graph.
 *
 * @param {object} params
 * @param {string} params.appointmentId
 * @param {string} params.conversationId
 * @param {string} params.tenantId
 * @param {string} params.idempotencyKey
 * @returns {object} Frozen journey signal contract
 */
function buildCancellationJourneySignals({ appointmentId, conversationId, tenantId, idempotencyKey }) {
  return Object.freeze({
    appointment_id: appointmentId,
    conversation_id: conversationId,
    tenant_id: tenantId,
    idempotency_key: idempotencyKey,
    sms_handoff: Object.freeze({
      required: true,
      max_latency_ms: SMS_HANDOFF_MAX_LATENCY_MS,
      template: 'appointment_cancelled_confirmation'
    }),
    void_payment_link: true,
    close_dispatch_ticket: true,
    requires_rebooking_prompt: true
  });
}

/**
 * Creates an in-memory test appointment connector for cancel operations.
 *
 * @param {object} [opts={}]
 * @returns {object} Cancel connector
 */
function createFakeAppointmentCancelConnector(opts = {}) {
  const appointments = new Map(opts.seedAppointments || []);

  return {
    async cancelAppointment(idOrPayload, maybeCtx) {
      if (opts.shouldFail) {
        throw new OmniError(
          opts.errorCode || ERROR_CODES.PROVIDER_UNAVAILABLE,
          opts.errorMessage || 'Upstream calendar provider unavailable'
        );
      }

      let appointmentId;
      let reason = 'Requested by customer';
      let tenantCtx;

      if (typeof idOrPayload === 'string') {
        appointmentId = idOrPayload;
        tenantCtx = maybeCtx;
      } else if (idOrPayload && typeof idOrPayload === 'object') {
        appointmentId = idOrPayload.appointment_id || idOrPayload.id;
        if (idOrPayload.reason) reason = idOrPayload.reason;
        tenantCtx = maybeCtx || idOrPayload;
      }

      if (!appointmentId || typeof appointmentId !== 'string' || appointmentId.trim().length === 0) {
        throw new OmniError(
          ERROR_CODES.VALIDATION_FAILED,
          'Appointment ID is required for cancelAppointment',
          { reason: 'missing_appointment_id' }
        );
      }

      appointmentId = appointmentId.trim();

      const tenantId = (tenantCtx && (tenantCtx.tenantId || tenantCtx.tenant_id))
        || 'ten_default';

      const existing = appointments.get(appointmentId) || {
        id: appointmentId,
        tenant_id: tenantId,
        status: 'CONFIRMED'
      };

      const cancelled = {
        ...existing,
        id: appointmentId,
        status: 'CANCELLED',
        reason,
        cancelled_at: new Date().toISOString()
      };

      appointments.set(appointmentId, cancelled);

      return {
        external_ref: appointmentId,
        data: cancelled
      };
    },
    getAppointment(id) {
      return appointments.get(id) || null;
    }
  };
}

/**
 * Factory creating an executable action handler for appointment cancellation.
 *
 * @param {object} [options={}]
 * @param {object} [options.connector] - Pre-configured SystemOfRecord connector
 * @param {object} [options.clock] - Injected clock instance { now: () => Date }
 * @returns {Function} Action handler (input, ctx) => Promise<object>
 */
function createAppointmentCancelHandler(options = {}) {
  const defaultConnector = options.connector || options.sor || createFakeAppointmentCancelConnector(options);
  const defaultClock = options.clock || { now: () => new Date() };

  return async function appointmentCancelHandler(input = {}, ctx = {}) {
    if (!input || typeof input !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'Input must be a valid non-null object');
    }

    // 1. Mandatory customer confirmation check
    if (input.customer_confirmed !== true) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Customer confirmation is required to cancel appointment',
        { unconfirmed_fields: ['customer_confirmed'] }
      );
    }

    // 2. Appointment identifier validation
    if (!input.appointment_id || typeof input.appointment_id !== 'string' || input.appointment_id.trim().length === 0) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'appointment_id is required',
        { missing_fields: ['appointment_id'] }
      );
    }
    const appointmentId = input.appointment_id.trim();

    // 3. Conversation identifier validation
    const rawConvId = input.conversation_id || input.conversationId;
    if (!rawConvId || typeof rawConvId !== 'string' || rawConvId.trim().length === 0) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'conversation_id is required',
        { missing_fields: ['conversation_id'] }
      );
    }
    const conversationId = rawConvId.trim();

    // 4. Resolve tenantId and idempotency key
    const requestedTenantId = input.tenant_id || input.tenantId || null;
    const ctxTenantId = (ctx.tenantCtx && (ctx.tenantCtx.tenantId || ctx.tenantCtx.tenant_id)) || null;

    // Cross-tenant forgery guard: if the trusted session context carries a tenant
    // and the caller-supplied payload names a *different* tenant, this is a seam
    // where a compromised/misrouted webchat or voice session could otherwise
    // cancel another tenant's appointment. Reject rather than silently preferring
    // caller input.
    if (requestedTenantId && ctxTenantId && requestedTenantId !== ctxTenantId) {
      throw new OmniError(
        ERROR_CODES.TENANT_SCOPE_VIOLATION,
        `tenant_id "${requestedTenantId}" does not match session tenant "${ctxTenantId}"`,
        { requested_tenant_id: requestedTenantId, session_tenant_id: ctxTenantId }
      );
    }

    const tenantId = ctxTenantId || requestedTenantId || 'ten_default';

    const idempotencyKey = `${appointmentId}:${conversationId}`;

    // 5. Resolve connector
    const connector = (ctx && (ctx.connector || ctx.sor || ctx.systemOfRecord))
      || defaultConnector;

    if (!connector) {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'No connector configured for appointment.cancel'
      );
    }

    const clock = options.clock || (ctx && ctx.clock) || defaultClock;
    const nowIso = clock.now().toISOString();
    const reason = typeof input.reason === 'string' && input.reason.trim().length > 0
      ? input.reason.trim()
      : 'Requested by customer';

    const payload = {
      appointment_id: appointmentId,
      reason,
      customer_confirmed: true,
      conversation_id: conversationId,
      tenant_id: tenantId,
      idempotency_key: idempotencyKey,
      metadata: input.metadata || {}
    };

    const tenantCtx = ctx.tenantCtx || { tenantId };

    // 6. Invoke connector cancelAppointment
    let connectorResult;
    try {
      if (typeof connector.cancelAppointment === 'function') {
        try {
          connectorResult = await connector.cancelAppointment(payload, tenantCtx);
        } catch (callErr) {
          // Fall back if connector expects (id, tenantCtx) signature (e.g. fake_sor).
          // Matched on the structured error reason, not free-text message copy,
          // so a connector's wording can change without silently breaking this seam.
          const isMissingIdShape = callErr instanceof OmniError
            && callErr.code === ERROR_CODES.VALIDATION_FAILED
            && callErr.details
            && callErr.details.reason === 'missing_appointment_id';
          if (isMissingIdShape) {
            connectorResult = await connector.cancelAppointment(appointmentId, tenantCtx);
          } else {
            throw callErr;
          }
        }
      } else if (typeof connector === 'function') {
        connectorResult = await connector(payload, tenantCtx);
      } else {
        throw new OmniError(
          ERROR_CODES.CONFIG_MISSING,
          'Connector does not implement cancelAppointment method'
        );
      }
    } catch (err) {
      if (err instanceof OmniError) {
        throw err;
      }
      throw new OmniError(
        ERROR_CODES.CONNECTOR_ERROR,
        `Connector failed to cancel appointment "${appointmentId}": ${err.message}`,
        { original_error: err.message }
      );
    }

    const externalRef = (connectorResult && (connectorResult.external_ref || (connectorResult.data && connectorResult.data.id) || connectorResult.id))
      || appointmentId;

    if (ctx.evidence) {
      ctx.evidence.appointment_id = appointmentId;
      ctx.evidence.cancellation_reason = reason;
      ctx.evidence.cancelled_at = nowIso;
    }

    const journeySignals = buildCancellationJourneySignals({
      appointmentId,
      conversationId,
      tenantId,
      idempotencyKey
    });

    const telemetry = buildCancellationTelemetryContract({
      appointmentId,
      conversationId,
      tenantId,
      idempotencyKey,
      reason
    });

    const rawLocale = input.locale || input.language;
    const locale = (typeof rawLocale === 'string' && CANCELLATION_MESSAGES[rawLocale.toLowerCase()])
      ? rawLocale.toLowerCase()
      : 'en';

    return Object.freeze({
      ok: true,
      appointment_id: appointmentId,
      external_ref: externalRef,
      status: 'CANCELLED',
      reason,
      cancelled_at: (connectorResult && connectorResult.data && connectorResult.data.cancelled_at) || nowIso,
      idempotency_key: idempotencyKey,
      data: (connectorResult && connectorResult.data) || connectorResult || {},
      journey_signals: journeySignals,
      telemetry,
      locale,
      customer_message: getCancellationMessage('confirmed', locale)
    });
  };
}

module.exports = {
  appointmentCancelDef,
  createAppointmentCancelHandler,
  createFakeAppointmentCancelConnector,
  buildCancellationJourneySignals,
  buildCancellationTelemetryContract,
  routeJarvisSignal,
  getCancellationMessage,
  CANCELLATION_MESSAGES,
  SMS_HANDOFF_MAX_LATENCY_MS,
  TELEMETRY_EVENT_VERSION
};
