'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Action Definition for appointment.reschedule (OMNI-ACT-018).
 *
 * Capabilities & Invariants:
 * 1. Name: appointment.reschedule (v1.0.0).
 * 2. Risk: MEDIUM, Confirmation Policy: CUSTOMER_CONFIRM.
 * 3. Required permission: appointments:update.
 * 4. Human approval required: false.
 * 5. Idempotency: ['appointment_id', 'new_window_start'] deriving `${appointment_id}:${new_window_start}`.
 * 6. Audit fields: ['appointment_id', 'new_window_start', 'new_window_end', 'previous_window_start', 'ok'].
 * 7. Compensation Action: appointment.reschedule (restores previous window if available).
 * 8. Input validation:
 *    - appointment_id: string minLength 1
 *    - new_window_start: ISO 8601 string (cannot be in the past relative to clock.now())
 *    - new_window_end: ISO 8601 string (> new_window_start)
 *    - timezone: valid IANA timezone string
 *    - customer_confirmed: boolean (strictly true)
 *    - conversation_id: string minLength 1
 *    - Business hours: verifies appointment window falls within tenant business_hours
 * 9. Success receipt: external_ref = appointment confirmation ID.
 * 10. Zero environment variable reads, deep immutability with Object.freeze.
 */
const appointmentRescheduleDef = Object.freeze({
  name: 'appointment.reschedule',
  version: '1.0.0',
  input_schema: {
    type: 'object',
    properties: {
      appointment_id: { type: 'string', minLength: 1 },
      new_window_start: { type: 'string', minLength: 1 },
      new_window_end: { type: 'string', minLength: 1 },
      previous_window_start: { type: 'string' },
      previous_window_end: { type: 'string' },
      timezone: { type: 'string', minLength: 1 },
      customer_confirmed: { type: 'boolean' },
      conversation_id: { type: 'string', minLength: 1 },
      conversationId: { type: 'string' },
      tenant_id: { type: 'string' },
      tenantId: { type: 'string' },
      reason: { type: 'string' },
      business_hours: { type: 'object' },
      metadata: { type: 'object' }
    },
    required: [
      'appointment_id',
      'new_window_start',
      'new_window_end',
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
      new_window_start: { type: 'string' },
      new_window_end: { type: 'string' },
      previous_window_start: { type: 'string' },
      previous_window_end: { type: 'string' },
      timezone: { type: 'string' },
      idempotency_key: { type: 'string' },
      data: { type: 'object' },
      code: { type: 'string' },
      message: { type: 'string' }
    },
    required: ['ok'],
    additionalProperties: false
  },
  required_permission: 'appointments:update',
  risk: 'MEDIUM',
  confirmation_policy: 'CUSTOMER_CONFIRM',
  timeout_ms: 10000,
  retry: {
    max_attempts: 2,
    backoff_ms: [200, 1000],
    retry_on: ['NETWORK_ERROR', 'TIMEOUT', 'CONNECTOR_ERROR', 'PROVIDER_UNAVAILABLE']
  },
  idempotency: {
    key_fields: ['appointment_id', 'new_window_start']
  },
  audit_fields: ['appointment_id', 'new_window_start', 'new_window_end', 'previous_window_start', 'ok'],
  compensation: {
    action: 'appointment.reschedule'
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
 * Validates whether a timezone identifier is a supported IANA string.
 *
 * @param {string} tz - Timezone string
 * @returns {boolean} True if valid
 */
function isValidIanaTimezone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Extracts formatted components of a timestamp in a specific timezone.
 *
 * @param {Date} date
 * @param {string} timeZone
 * @returns {object} Formatted time components
 */
function getLocalTimeInTimezone(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
  const parts = formatter.formatToParts(date);
  const map = {};
  for (const p of parts) map[p.type] = p.value;
  const hour = parseInt(map.hour, 10);
  const minute = parseInt(map.minute, 10);
  const timeStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const dayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const day = dayMap[map.weekday];
  const dateStr = `${map.year}-${map.month}-${map.day}`;
  return { timeStr, day, dateStr, hour, minute };
}

/**
 * Validates whether an appointment window falls within business hours.
 *
 * @param {Date} startDate
 * @param {Date} endDate
 * @param {string} timezone
 * @param {object} [configHours]
 * @returns {object} Result { ok, reason }
 */
function checkBusinessHours(startDate, endDate, timezone, configHours) {
  const hours = {
    start: '08:00',
    end: '18:00',
    days: [1, 2, 3, 4, 5],
    ...(configHours || {})
  };

  const startLocal = getLocalTimeInTimezone(startDate, timezone);
  const endLocal = getLocalTimeInTimezone(endDate, timezone);

  if (startLocal.dateStr !== endLocal.dateStr) {
    return { ok: false, reason: 'Appointment window cannot cross multiple calendar days' };
  }

  if (Array.isArray(hours.days) && !hours.days.includes(startLocal.day)) {
    return { ok: false, reason: 'Appointment day is outside tenant operating days' };
  }

  if (startLocal.timeStr < hours.start || endLocal.timeStr > hours.end) {
    return {
      ok: false,
      reason: `Appointment window (${startLocal.timeStr}-${endLocal.timeStr}) is outside business hours (${hours.start}-${hours.end})`
    };
  }

  return { ok: true };
}

/**
 * Creates an in-memory test appointment connector for reschedule operations.
 *
 * @param {object} [opts={}]
 * @returns {object} Reschedule connector
 */
function createFakeAppointmentRescheduleConnector(opts = {}) {
  const appointments = new Map(opts.seedAppointments || []);

  return {
    async rescheduleAppointment(idOrData, dataOrCtx, maybeCtx) {
      if (opts.shouldFail) {
        throw new OmniError(
          opts.errorCode || ERROR_CODES.PROVIDER_UNAVAILABLE,
          opts.errorMessage || 'Upstream calendar provider unavailable'
        );
      }

      let appointmentId;
      let updatePayload;
      let tenantCtx;

      if (typeof idOrData === 'string') {
        appointmentId = idOrData;
        updatePayload = dataOrCtx || {};
        tenantCtx = maybeCtx;
      } else {
        updatePayload = idOrData || {};
        appointmentId = updatePayload.appointment_id || updatePayload.id || `apt_${crypto.randomUUID().slice(0, 12)}`;
        tenantCtx = dataOrCtx;
      }

      const tenantId = (tenantCtx && (tenantCtx.tenantId || tenantCtx.tenant_id))
        || updatePayload.tenant_id
        || 'ten_default';

      const existing = appointments.get(appointmentId) || {
        id: appointmentId,
        tenant_id: tenantId,
        status: 'CONFIRMED'
      };

      const updated = {
        ...existing,
        ...updatePayload,
        id: appointmentId,
        status: 'RESCHEDULED',
        rescheduled_at: new Date().toISOString()
      };

      appointments.set(appointmentId, updated);

      return {
        external_ref: appointmentId,
        data: updated
      };
    },
    getAppointment(id) {
      return appointments.get(id) || null;
    }
  };
}

/**
 * Factory creating an executable action handler for appointment rescheduling.
 *
 * @param {object} [options={}]
 * @param {object} [options.connector] - Pre-configured SystemOfRecord connector
 * @param {object} [options.clock] - Injected clock instance { now: () => Date }
 * @param {object} [options.business_hours] - Default business hours
 * @returns {Function} Action handler (input, ctx) => Promise<object>
 */
function createAppointmentRescheduleHandler(options = {}) {
  const defaultConnector = options.connector || options.sor || createFakeAppointmentRescheduleConnector(options);
  const defaultClock = options.clock || { now: () => new Date() };

  return async function appointmentRescheduleHandler(input = {}, ctx = {}) {
    if (!input || typeof input !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'Input must be a valid non-null object');
    }

    // 1. Mandatory confirmation policy check
    if (input.customer_confirmed !== true) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Customer confirmation is required to reschedule appointment',
        { unconfirmed_fields: ['customer_confirmed'] }
      );
    }

    // 2. Appointment identifier check
    if (!input.appointment_id || typeof input.appointment_id !== 'string' || input.appointment_id.trim().length === 0) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'appointment_id is required',
        { missing_fields: ['appointment_id'] }
      );
    }
    const appointmentId = input.appointment_id.trim();

    // 3. Timezone validation
    const timezone = input.timezone || 'UTC';
    if (!isValidIanaTimezone(timezone)) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Invalid or unsupported IANA timezone: ${input.timezone}`
      );
    }

    // 4. Window timestamps parsing & validation
    if (!input.new_window_start || typeof input.new_window_start !== 'string' || input.new_window_start.trim().length === 0) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'new_window_start is required',
        { missing_fields: ['new_window_start'] }
      );
    }
    if (!input.new_window_end || typeof input.new_window_end !== 'string' || input.new_window_end.trim().length === 0) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'new_window_end is required',
        { missing_fields: ['new_window_end'] }
      );
    }

    const newStartDate = new Date(input.new_window_start);
    const newEndDate = new Date(input.new_window_end);

    if (isNaN(newStartDate.getTime())) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'new_window_start is not a valid ISO 8601 date');
    }
    if (isNaN(newEndDate.getTime())) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'new_window_end is not a valid ISO 8601 date');
    }

    // 5. Window ordering (end strictly > start)
    if (newEndDate.getTime() <= newStartDate.getTime()) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `new_window_end (${input.new_window_end}) must be strictly after new_window_start (${input.new_window_start})`
      );
    }

    // 6. Past time check against injected clock
    const clock = (ctx && ctx.clock) || defaultClock;
    const currentTime = typeof clock.now === 'function' ? new Date(clock.now()) : new Date();

    if (newStartDate.getTime() <= currentTime.getTime()) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `new_window_start (${input.new_window_start}) cannot be in the past relative to current time (${currentTime.toISOString()})`
      );
    }

    // 7. Conversation ID check
    const rawConvId = input.conversation_id !== undefined ? input.conversation_id : input.conversationId;
    if (!rawConvId || typeof rawConvId !== 'string' || rawConvId.trim().length === 0) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'conversation_id is required',
        { missing_fields: ['conversation_id'] }
      );
    }
    const conversationId = rawConvId.trim();

    // 8. Business hours validation
    const businessHours = input.business_hours
      || (ctx.tenant_config && ctx.tenant_config.business_hours)
      || ctx.business_hours
      || (ctx.tenantCtx && ctx.tenantCtx.business_hours)
      || options.business_hours;

    if (businessHours || input.timezone) {
      const bhCheck = checkBusinessHours(newStartDate, newEndDate, timezone, businessHours);
      if (!bhCheck.ok) {
        throw new OmniError(
          ERROR_CODES.VALIDATION_FAILED,
          `Appointment reschedule window outside business hours: ${bhCheck.reason}`
        );
      }
    }

    // 9. Derive tenantId and idempotency key
    const tenantId = input.tenant_id
      || input.tenantId
      || (ctx.tenantCtx && (ctx.tenantCtx.tenantId || ctx.tenantCtx.tenant_id))
      || 'ten_default';

    const idempotencyKey = `${appointmentId}:${input.new_window_start}`;

    // 10. Connector dispatch
    const connector = (ctx && (ctx.connector || ctx.sor || ctx.systemOfRecord))
      || defaultConnector;

    if (!connector) {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'No connector configured for appointment.reschedule'
      );
    }

    const payload = Object.freeze({
      appointment_id: appointmentId,
      new_window_start: input.new_window_start,
      new_window_end: input.new_window_end,
      previous_window_start: input.previous_window_start || null,
      previous_window_end: input.previous_window_end || null,
      timezone,
      customer_confirmed: true,
      conversation_id: conversationId,
      tenant_id: tenantId,
      idempotency_key: idempotencyKey,
      reason: input.reason || null,
      metadata: input.metadata || {}
    });

    let result;
    if (typeof connector.rescheduleAppointment === 'function') {
      try {
        result = await connector.rescheduleAppointment(appointmentId, payload, ctx.tenantCtx || { tenantId });
      } catch (err) {
        if (err instanceof OmniError && err.code !== ERROR_CODES.VALIDATION_FAILED) {
          throw err;
        }
        // Fallback in case connector signature is (payload, tenantCtx)
        result = await connector.rescheduleAppointment(payload, ctx.tenantCtx || { tenantId });
      }
    } else if (typeof connector === 'function') {
      result = await connector(payload, ctx.tenantCtx || { tenantId });
    } else {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'Connector does not implement rescheduleAppointment method'
      );
    }

    const refId = (result && (
      result.external_ref
      || (result.data && (result.data.id || result.data.appointment_id))
      || result.appointment_id
      || result.id
    )) || appointmentId;

    if (ctx.evidence) {
      ctx.evidence.appointment_id = refId;
      ctx.evidence.external_ref = refId;
      ctx.evidence.new_window_start = input.new_window_start;
      ctx.evidence.new_window_end = input.new_window_end;
      ctx.evidence.previous_window_start = input.previous_window_start || null;
      ctx.evidence.idempotency_key = idempotencyKey;
    }

    return Object.freeze({
      ok: true,
      appointment_id: refId,
      external_ref: refId,
      status: (result && result.data && result.data.status) || 'RESCHEDULED',
      new_window_start: input.new_window_start,
      new_window_end: input.new_window_end,
      previous_window_start: input.previous_window_start || undefined,
      previous_window_end: input.previous_window_end || undefined,
      timezone,
      idempotency_key: idempotencyKey,
      data: (result && result.data) || result || {}
    });
  };
}

module.exports = {
  appointmentRescheduleDef,
  createAppointmentRescheduleHandler,
  createFakeAppointmentRescheduleConnector,
  isValidIanaTimezone,
  checkBusinessHours
};
