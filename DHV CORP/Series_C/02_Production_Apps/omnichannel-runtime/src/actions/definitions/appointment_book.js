'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Action Definition for appointment.book (OMNI-ACT-017).
 *
 * Capabilities & Invariants:
 * 1. Name: appointment.book (v1.0.0).
 * 2. Risk: MEDIUM, Confirmation Policy: CUSTOMER_CONFIRM.
 * 3. Compensation Action: appointment.cancel.
 * 4. Input validation:
 *    - service: string minLength 1
 *    - window_start: ISO 8601 string (cannot be in the past relative to clock.now())
 *    - window_end: ISO 8601 string (> window_start)
 *    - timezone: valid IANA timezone string
 *    - contact: object with name, phone, or email
 *    - conversation_id: string minLength 1
 *    - Business hours: verifies appointment window falls within tenant business_hours
 * 5. Idempotency: ['conversation_id', 'window_start'] deriving `${conversation_id}:${window_start}`.
 * 6. Success receipt: external_ref = appointment confirmation ID.
 * 7. Zero environment variable reads, deep immutability with Object.freeze.
 */
const appointmentBookDef = Object.freeze({
  name: 'appointment.book',
  version: '1.0.0',
  input_schema: {
    type: 'object',
    properties: {
      service: { type: 'string', minLength: 1 },
      window_start: { type: 'string', minLength: 1 },
      window_end: { type: 'string', minLength: 1 },
      timezone: { type: 'string', minLength: 1 },
      contact: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          phone: { type: 'string' },
          email: { type: 'string' }
        },
        additionalProperties: true
      },
      conversation_id: { type: 'string', minLength: 1 },
      conversationId: { type: 'string' },
      tenant_id: { type: 'string' },
      tenantId: { type: 'string' },
      business_hours: { type: 'object' },
      metadata: { type: 'object' }
    },
    required: ['service', 'window_start', 'window_end', 'timezone', 'contact', 'conversation_id'],
    additionalProperties: true
  },
  output_schema: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      appointment_id: { type: 'string' },
      external_ref: { type: 'string' },
      service: { type: 'string' },
      window_start: { type: 'string' },
      window_end: { type: 'string' },
      timezone: { type: 'string' },
      idempotency_key: { type: 'string' },
      data: { type: 'object' },
      code: { type: 'string' },
      message: { type: 'string' }
    },
    required: ['ok'],
    additionalProperties: false
  },
  required_permission: 'appointments:create',
  risk: 'MEDIUM',
  confirmation_policy: 'CUSTOMER_CONFIRM',
  timeout_ms: 10000,
  retry: {
    max_attempts: 2,
    backoff_ms: [100, 500],
    retry_on: ['NETWORK_ERROR', 'TIMEOUT', 'CONNECTOR_ERROR', 'PROVIDER_UNAVAILABLE']
  },
  idempotency: {
    key_fields: ['conversation_id', 'window_start']
  },
  audit_fields: ['appointment_id', 'service', 'window_start', 'window_end', 'ok'],
  compensation: {
    action: 'appointment.cancel'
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
 * Creates an in-memory test appointment connector.
 *
 * @param {object} [opts={}]
 * @returns {object} Appointment connector
 */
function createFakeAppointmentConnector(opts = {}) {
  const appointments = new Map();

  return {
    async bookAppointment(payload, tenantCtx) {
      const tenantId = (tenantCtx && (tenantCtx.tenantId || tenantCtx.tenant_id))
        || payload.tenant_id
        || 'ten_default';
      const appointmentId = payload.id || `apt_${crypto.randomUUID().slice(0, 12)}`;

      const record = {
        id: appointmentId,
        tenant_id: tenantId,
        status: 'CONFIRMED',
        created_at: new Date().toISOString(),
        ...payload
      };

      appointments.set(appointmentId, record);
      return {
        external_ref: appointmentId,
        data: record
      };
    },
    getAppointment(id) {
      return appointments.get(id) || null;
    }
  };
}

/**
 * Factory creating an executable action handler for appointment booking.
 *
 * @param {object} [options={}]
 * @param {object} [options.connector] - Pre-configured SystemOfRecord connector
 * @param {object} [options.clock] - Injected clock instance { now: () => Date }
 * @param {object} [options.business_hours] - Default business hours
 * @returns {Function} Action handler (input, ctx) => Promise<object>
 */
function createAppointmentBookHandler(options = {}) {
  const defaultConnector = options.connector || options.sor || createFakeAppointmentConnector(options);
  const defaultClock = options.clock || { now: () => new Date() };

  return async function appointmentBookHandler(input = {}, ctx = {}) {
    if (!input || typeof input !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'Input must be an object');
    }

    // 1. Service validation
    if (!input.service || typeof input.service !== 'string' || input.service.trim().length === 0) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'service is required');
    }

    // 2. Timezone validation
    if (!input.timezone || typeof input.timezone !== 'string' || !isValidIanaTimezone(input.timezone)) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Invalid or unsupported IANA timezone: ${input.timezone}`
      );
    }

    // 3. Window timestamp parsing & validation
    if (!input.window_start || typeof input.window_start !== 'string') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'window_start is required');
    }
    if (!input.window_end || typeof input.window_end !== 'string') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'window_end is required');
    }

    const startDate = new Date(input.window_start);
    const endDate = new Date(input.window_end);

    if (isNaN(startDate.getTime())) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'window_start is not a valid ISO 8601 date');
    }
    if (isNaN(endDate.getTime())) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'window_end is not a valid ISO 8601 date');
    }

    // 4. Past time check against injected clock
    const clock = (ctx && ctx.clock) || defaultClock;
    const currentTime = typeof clock.now === 'function' ? new Date(clock.now()) : new Date();

    if (startDate.getTime() < currentTime.getTime()) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `window_start (${sanitizedWindowStart}) cannot be in the past relative to current time (${currentTime.toISOString()})`
      );
    }

    // 5. Window ordering (end > start)
    if (endDate.getTime() <= startDate.getTime()) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `window_end (${sanitizedWindowEnd}) must be strictly after window_start (${sanitizedWindowStart})`
      );
    }

    // 6. Contact validation (sanitize each sub-field so whitespace-only or
    // control-character-laden ASR captures don't masquerade as provided data)
    if (!input.contact || typeof input.contact !== 'object' || Array.isArray(input.contact)) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'contact must be an object');
    }
    const sanitizedContactName = sanitizeVoiceText(input.contact.name);
    const sanitizedContactPhone = sanitizeVoiceText(input.contact.phone);
    const sanitizedContactEmail = sanitizeVoiceText(input.contact.email);
    if (!sanitizedContactName && !sanitizedContactPhone && !sanitizedContactEmail) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'contact must contain at least name, phone, or email'
      );
    }
    const sanitizedContact = {
      ...input.contact,
      ...(sanitizedContactName ? { name: sanitizedContactName } : {}),
      ...(sanitizedContactPhone ? { phone: sanitizedContactPhone } : {}),
      ...(sanitizedContactEmail ? { email: sanitizedContactEmail } : {})
    };

    // 7. Conversation ID validation
    const rawConvId = input.conversation_id !== undefined ? input.conversation_id : input.conversationId;
    if (!rawConvId || typeof rawConvId !== 'string' || rawConvId.trim().length === 0) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'conversation_id is required');
    }
    const conversationId = rawConvId.trim();

    // 8. Business hours validation (reject non-object overrides instead of
    // letting a garbled transcript/config field blow up the spread below)
    const isPlainObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
    const rawBusinessHours = input.business_hours
      || (ctx.tenant_config && ctx.tenant_config.business_hours)
      || ctx.business_hours
      || (ctx.tenantCtx && ctx.tenantCtx.business_hours)
      || options.business_hours;
    const businessHours = isPlainObject(rawBusinessHours) ? rawBusinessHours : undefined;

    const bhCheck = checkBusinessHours(startDate, endDate, sanitizedTimezone, businessHours);
    if (!bhCheck.ok) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Appointment window outside business hours: ${bhCheck.reason}`
      );
    }

    // 9. Derive tenantId and idempotency key
    const tenantId = input.tenant_id
      || input.tenantId
      || (ctx.tenantCtx && (ctx.tenantCtx.tenantId || ctx.tenantCtx.tenant_id))
      || 'ten_default';

    const idempotencyKey = `${conversationId}:${sanitizedWindowStart}`;

    // 10. Connector dispatch
    const connector = (ctx && (ctx.connector || ctx.sor || ctx.systemOfRecord))
      || defaultConnector;

    if (!connector) {
      throw new OmniError(ERROR_CODES.CONFIG_MISSING, 'No connector configured for appointment.book');
    }

    const payload = {
      service: sanitizedService,
      window_start: sanitizedWindowStart,
      window_end: sanitizedWindowEnd,
      timezone: sanitizedTimezone,
      contact: sanitizedContact,
      conversation_id: conversationId,
      tenant_id: tenantId,
      idempotency_key: idempotencyKey,
      metadata: isPlainObject(input.metadata) ? input.metadata : {}
    };

    let result;
    if (typeof connector.bookAppointment === 'function') {
      result = await connector.bookAppointment(payload, ctx.tenantCtx || { tenantId });
    } else if (typeof connector === 'function') {
      result = await connector(payload, ctx.tenantCtx || { tenantId });
    } else {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'Connector does not implement bookAppointment method'
      );
    }

    const appointmentId = (result && (result.external_ref || (result.data && result.data.id) || (result.appointment && result.appointment.id) || result.id))
      || `apt_${crypto.randomUUID().slice(0, 12)}`;

    if (ctx.evidence) {
      ctx.evidence.appointment_id = appointmentId;
      ctx.evidence.external_ref = appointmentId;
      ctx.evidence.service = sanitizedService;
      ctx.evidence.window_start = sanitizedWindowStart;
      ctx.evidence.window_end = sanitizedWindowEnd;
      ctx.evidence.idempotency_key = idempotencyKey;
    }

    return Object.freeze({
      ok: true,
      appointment_id: appointmentId,
      external_ref: appointmentId,
      service: sanitizedService,
      window_start: sanitizedWindowStart,
      window_end: sanitizedWindowEnd,
      timezone: sanitizedTimezone,
      idempotency_key: idempotencyKey,
      data: (result && result.data) || (result && result.appointment) || {}
    });
  };
}

module.exports = {
  appointmentBookDef,
  createAppointmentBookHandler,
  createFakeAppointmentConnector,
  isValidIanaTimezone,
  checkBusinessHours,
  sanitizeVoiceText
};
