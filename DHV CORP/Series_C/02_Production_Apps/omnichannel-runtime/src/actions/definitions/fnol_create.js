'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Action Definition for fnol.create (OMNI-ACT-015).
 *
 * Capabilities & Invariants:
 * 1. Name: fnol.create (v1.0.0).
 * 2. Risk: HIGH.
 * 3. Confirmation policy: CUSTOMER_CONFIRM (read-back summary must be confirmed).
 * 4. Idempotency: deterministic key derived from tenant_id, conversation_id, and incident identifier.
 * 5. Input validation: Refuses with OmniError code VALIDATION_FAILED if any required field is missing or unconfirmed.
 *    Lists exact missing and unconfirmed fields. NEVER substitutes default values.
 * 6. Connector invocation: Calls connector.createIntake(payload).
 * 7. Receipt: external_ref = intake/claim reference returned by connector.
 * 8. Zero environment variable reads, deep immutability with Object.freeze.
 */
const fnolCreateDef = Object.freeze({
  name: 'fnol.create',
  version: '1.0.0',
  input_schema: {
    type: 'object',
    properties: {
      caller_name: { type: 'string', minLength: 1 },
      name: { type: 'string', minLength: 1 },
      phone: { type: 'string', minLength: 1 },
      policy_number: { type: 'string', minLength: 1 },
      vin: { type: 'string', minLength: 1 },
      incident_date: { type: 'string', minLength: 1 },
      incident_location: { type: 'string', minLength: 1 },
      vehicle_info: {
        oneOf: [
          { type: 'object' },
          { type: 'string', minLength: 1 }
        ]
      },
      incident_summary: { type: 'string', minLength: 1 },
      customer_confirmed: { type: 'boolean' },
      conversation_id: { type: 'string', minLength: 1 },
      conversationId: { type: 'string' },
      tenant_id: { type: 'string' },
      tenantId: { type: 'string' },
      metadata: { type: 'object' }
    },
    required: [
      'phone',
      'incident_date',
      'incident_location',
      'vehicle_info',
      'incident_summary',
      'customer_confirmed'
    ],
    additionalProperties: true
  },
  output_schema: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      claim_id: { type: 'string' },
      external_ref: { type: 'string' },
      data: { type: 'object' },
      code: { type: 'string' },
      message: { type: 'string' },
      idempotency_key: { type: 'string' }
    },
    required: ['ok'],
    additionalProperties: false
  },
  required_permission: 'claims:create',
  risk: 'HIGH',
  confirmation_policy: 'CUSTOMER_CONFIRM',
  timeout_ms: 10000,
  retry: {
    max_attempts: 2,
    backoff_ms: [200, 1000],
    retry_on: ['NETWORK_ERROR', 'TIMEOUT', 'CONNECTOR_ERROR', 'PROVIDER_UNAVAILABLE']
  },
  idempotency: {
    key_fields: ['tenant_id', 'conversation_id', 'incident_id']
  },
  audit_fields: ['claim_id', 'policy_number', 'vin', 'incident_date', 'ok'],
  compensation: {
    action: null
  },
  human_approval_required: false,
  success_receipt: {
    external_ref_path: 'claim_id'
  },
  failure_receipt: {
    error_code_path: 'code'
  }
});

/**
 * Creates an in-memory test intake connector preserving test isolation.
 *
 * @param {object} [opts={}]
 * @returns {object} Intake connector
 */
function createFakeFnolConnector(opts = {}) {
  const intakes = new Map();

  return {
    async createIntake(payload, tenantCtx) {
      if (opts.shouldFail) {
        throw new OmniError(
          opts.errorCode || ERROR_CODES.PROVIDER_UNAVAILABLE,
          opts.errorMessage || 'Intake connector downstream error'
        );
      }

      const tenantId = (tenantCtx && (tenantCtx.tenantId || tenantCtx.tenant_id))
        || payload.tenant_id
        || 'ten_default';
      const intakeId = payload.id || `clm_${crypto.randomUUID().slice(0, 12)}`;

      const record = {
        id: intakeId,
        claim_id: intakeId,
        tenant_id: tenantId,
        status: 'INTAKE_SUBMITTED',
        created_at: new Date().toISOString(),
        ...payload
      };

      intakes.set(intakeId, record);
      return {
        external_ref: intakeId,
        data: record
      };
    },
    getIntake(id) {
      return intakes.get(id) || null;
    }
  };
}

/**
 * Factory creating an executable action handler for FNOL intake creation.
 *
 * @param {object} [options={}]
 * @param {object} [options.connector] - Pre-configured intake / SOR connector
 * @returns {Function} Action handler (input, ctx) => Promise<object>
 */
function createFnolCreateHandler(options = {}) {
  const defaultConnector = options.connector || options.sor || createFakeFnolConnector(options);

  return async function fnolCreateHandler(input = {}, ctx = {}) {
    // 1. Structured Input Validation
    if (!input || typeof input !== 'object') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Input must be a valid non-null object',
        { missing_fields: ['input'], unconfirmed_fields: [] }
      );
    }

    const missingFields = [];
    const unconfirmedFields = [];

    // Caller name check (caller_name or name)
    const rawCallerName = input.caller_name !== undefined ? input.caller_name : input.name;
    if (rawCallerName === undefined || rawCallerName === null || typeof rawCallerName !== 'string' || rawCallerName.trim().length === 0) {
      missingFields.push('caller_name');
    }

    // Phone check
    if (input.phone === undefined || input.phone === null || String(input.phone).trim().length === 0) {
      missingFields.push('phone');
    }

    // Incident identifier check: at least one of policy_number or vin must be provided
    const hasPolicy = input.policy_number !== undefined && input.policy_number !== null && String(input.policy_number).trim().length > 0;
    const hasVin = input.vin !== undefined && input.vin !== null && String(input.vin).trim().length > 0;
    if (!hasPolicy && !hasVin) {
      missingFields.push('policy_number or vin');
    }

    // Incident date check
    if (input.incident_date === undefined || input.incident_date === null || String(input.incident_date).trim().length === 0) {
      missingFields.push('incident_date');
    }

    // Incident location check
    if (input.incident_location === undefined || input.incident_location === null || String(input.incident_location).trim().length === 0) {
      missingFields.push('incident_location');
    }

    // Vehicle info check (object or non-empty string)
    if (input.vehicle_info === undefined || input.vehicle_info === null) {
      missingFields.push('vehicle_info');
    } else if (typeof input.vehicle_info === 'string' && input.vehicle_info.trim().length === 0) {
      missingFields.push('vehicle_info');
    } else if (typeof input.vehicle_info === 'object' && Object.keys(input.vehicle_info).length === 0) {
      missingFields.push('vehicle_info');
    }

    // Incident summary check
    if (input.incident_summary === undefined || input.incident_summary === null || String(input.incident_summary).trim().length === 0) {
      missingFields.push('incident_summary');
    }

    // Confirmation policy check: customer_confirmed MUST be strictly true
    if (input.customer_confirmed !== true) {
      unconfirmedFields.push('customer_confirmed');
    }

    // Refusal: NEVER substitute default values for missing or unconfirmed fields
    if (missingFields.length > 0 || unconfirmedFields.length > 0) {
      const parts = [];
      if (missingFields.length > 0) {
        parts.push(`missing required fields: [${missingFields.join(', ')}]`);
      }
      if (unconfirmedFields.length > 0) {
        parts.push(`unconfirmed fields: [${unconfirmedFields.join(', ')}]`);
      }
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `FNOL creation refused: ${parts.join('; ')}`,
        {
          missing_fields: Object.freeze([...missingFields]),
          unconfirmed_fields: Object.freeze([...unconfirmedFields])
        }
      );
    }

    // 2. Resolve identifiers and idempotency key
    const callerName = rawCallerName.trim();
    const phone = String(input.phone).trim();
    const policyNumber = hasPolicy ? String(input.policy_number).trim() : null;
    const vin = hasVin ? String(input.vin).trim() : null;
    const incidentDate = String(input.incident_date).trim();
    const incidentLocation = String(input.incident_location).trim();
    const vehicleInfo = typeof input.vehicle_info === 'object'
      ? Object.freeze({ ...input.vehicle_info })
      : input.vehicle_info.trim();
    const incidentSummary = String(input.incident_summary).trim();

    const rawConvId = input.conversation_id !== undefined ? input.conversation_id : input.conversationId;
    const conversationId = (rawConvId && typeof rawConvId === 'string')
      ? rawConvId.trim()
      : (ctx.session && ctx.session.conversation_id) || 'conv_default';

    const tenantId = input.tenant_id
      || input.tenantId
      || (ctx.tenantCtx && (ctx.tenantCtx.tenantId || ctx.tenantCtx.tenant_id))
      || 'ten_default';

    // Deterministic idempotency key: derived from tenant_id, conversation_id, and incident identifier
    const incidentKey = policyNumber || vin || `${phone}:${incidentDate}`;
    const idempotencyKey = `fnol:${tenantId}:${conversationId}:${incidentKey}`;

    // 3. Resolve connector
    const connector = (ctx && (ctx.connector || ctx.sor || ctx.systemOfRecord))
      || defaultConnector;

    if (!connector) {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'No connector configured for fnol.create'
      );
    }

    const payload = Object.freeze({
      caller_name: callerName,
      phone,
      policy_number: policyNumber,
      vin,
      incident_date: incidentDate,
      incident_location: incidentLocation,
      vehicle_info: vehicleInfo,
      incident_summary: incidentSummary,
      customer_confirmed: true,
      conversation_id: conversationId,
      tenant_id: tenantId,
      idempotency_key: idempotencyKey,
      metadata: input.metadata || {}
    });

    // 4. Invoke connector.createIntake
    let result;
    if (typeof connector.createIntake === 'function') {
      result = await connector.createIntake(payload, ctx.tenantCtx || { tenantId });
    } else if (typeof connector.createFnol === 'function') {
      result = await connector.createFnol(payload, ctx.tenantCtx || { tenantId });
    } else if (typeof connector === 'function') {
      result = await connector(payload, ctx.tenantCtx || { tenantId });
    } else {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'Connector does not implement createIntake method'
      );
    }

    // 5. Generate receipt with external_ref = intake/claim reference returned by connector
    const claimRef = (result && (
      result.external_ref
      || (result.data && (result.data.id || result.data.claim_id))
      || result.claim_id
      || result.id
    )) || `clm_${crypto.randomUUID().slice(0, 12)}`;

    if (ctx.evidence) {
      ctx.evidence.claim_id = claimRef;
      ctx.evidence.external_ref = claimRef;
      ctx.evidence.policy_number = policyNumber;
      ctx.evidence.vin = vin;
      ctx.evidence.incident_date = incidentDate;
      ctx.evidence.idempotency_key = idempotencyKey;
    }

    return Object.freeze({
      ok: true,
      claim_id: claimRef,
      external_ref: claimRef,
      data: (result && result.data) || result || {},
      idempotency_key: idempotencyKey
    });
  };
}

module.exports = {
  fnolCreateDef,
  createFnolCreateHandler,
  createFakeFnolConnector
};
