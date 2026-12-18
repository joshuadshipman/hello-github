'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Action Definition for lead.create (OMNI-ACT-014).
 *
 * Capabilities & Invariants:
 * 1. Name: lead.create (v1.0.0).
 * 2. Mandatory parameters: name, phone (10-15 digits), email (valid pattern), conversation_id.
 * 3. Idempotency key_fields: ['phone', 'conversation_id'].
 * 4. Success receipt external_ref = lead ID returned by connector.
 * 5. Input validation: returns structured error { ok: false, code: '...', message: '...' } on malformed inputs.
 * 6. Zero environment variable reads, deep immutability with Object.freeze.
 */
const leadCreateDef = Object.freeze({
  name: 'lead.create',
  version: '1.0.0',
  input_schema: {
    type: 'object',
    properties: {
      name: { type: 'string', minLength: 1 },
      businessName: { type: 'string' },
      phone: { type: 'string', minLength: 1 },
      email: { type: 'string', minLength: 1 },
      conversation_id: { type: 'string', minLength: 1 },
      conversationId: { type: 'string' },
      tenant_id: { type: 'string' },
      tenantId: { type: 'string' },
      metadata: { type: 'object' },
      notes: { type: 'string' },
      source: { type: 'string' }
    },
    required: ['name', 'phone', 'email', 'conversation_id'],
    additionalProperties: true
  },
  output_schema: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      lead_id: { type: 'string' },
      external_ref: { type: 'string' },
      data: { type: 'object' },
      code: { type: 'string' },
      message: { type: 'string' },
      idempotency_key: { type: 'string' }
    },
    required: ['ok'],
    additionalProperties: false
  },
  required_permission: 'leads:create',
  risk: 'LOW',
  confirmation_policy: 'NONE',
  timeout_ms: 10000,
  retry: {
    max_attempts: 2,
    backoff_ms: [100, 500],
    retry_on: ['NETWORK_ERROR', 'TIMEOUT', 'CONNECTOR_ERROR', 'PROVIDER_UNAVAILABLE']
  },
  idempotency: {
    key_fields: ['phone', 'conversation_id']
  },
  audit_fields: ['lead_id', 'phone', 'conversation_id', 'ok'],
  compensation: {
    action: null
  },
  human_approval_required: false,
  success_receipt: {
    external_ref_path: 'lead_id'
  },
  failure_receipt: {
    error_code_path: 'code'
  }
});

/**
 * Creates an in-memory test lead connector preserving test isolation.
 *
 * @param {object} [opts={}]
 * @returns {object} Lead connector
 */
function createFakeLeadConnector(opts = {}) {
  const leads = new Map();

  return {
    async createLead(payload, tenantCtx) {
      const tenantId = (tenantCtx && (tenantCtx.tenantId || tenantCtx.tenant_id))
        || payload.tenant_id
        || 'ten_default';
      const leadId = payload.id || `lead_${crypto.randomUUID().slice(0, 12)}`;

      const record = {
        id: leadId,
        tenant_id: tenantId,
        status: 'NEW',
        created_at: new Date().toISOString(),
        ...payload
      };

      leads.set(leadId, record);
      return {
        external_ref: leadId,
        data: record
      };
    },
    getLead(id) {
      return leads.get(id) || null;
    }
  };
}

/**
 * Factory creating an executable action handler for lead creation.
 *
 * Cross-system seam notes (Pass 3):
 * - Function-style connectors follow the webhook_connector.js contract: second
 *   argument is `callOptions` ({ idempotencyKey, headers }), NOT tenantCtx. Tenant
 *   scoping must travel as an explicit `x-aa-tenant-id` header for downstream
 *   verify_prospect_gate / Second Brain routing, since the connector's own
 *   `payload.tenant_id` field is not guaranteed to survive HTTP transport unparsed.
 * - Object-style connectors (SystemOfRecord adapters, e.g. createFakeLeadConnector)
 *   keep the `createLead(payload, tenantCtx)` shape.
 * - A connector response missing a resolvable external_ref is a contract violation,
 *   not a success: fabricating a lead_id here would silently desync the Second
 *   Brain sync and the post-call Groq/AxiRate defect flywheel from the real system
 *   of record. It is surfaced as CONNECTOR_ERROR (already in retry_on) so the
 *   retry/dead-letter path can handle it instead of masking it as ok:true.
 *
 * @param {object} [options={}]
 * @param {object} [options.connector] - Lead connector / SystemOfRecord adapter
 * @returns {Function} Action handler (input, ctx) => Promise<object>
 */
function createLeadCreateHandler(options = {}) {
  const defaultConnector = options.connector || options.sor || createFakeLeadConnector(options);

  return async function leadCreateHandler(input = {}, ctx = {}) {
    // 1. Structured Input Validation
    if (!input || typeof input !== 'object') {
      return Object.freeze({
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Input must be an object'
      });
    }

    // Validate name
    const rawName = input.name !== undefined ? input.name : input.businessName;
    if (rawName === undefined || rawName === null || typeof rawName !== 'string' || rawName.trim().length === 0) {
      return Object.freeze({
        ok: false,
        code: 'MISSING_NAME',
        message: 'name is required and must be a non-empty string'
      });
    }
    const name = rawName.trim();

    // Validate phone (10-15 digits)
    if (input.phone === undefined || input.phone === null) {
      return Object.freeze({
        ok: false,
        code: 'MISSING_PHONE',
        message: 'phone is required'
      });
    }
    const phoneStr = String(input.phone).trim();
    const digits = phoneStr.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) {
      return Object.freeze({
        ok: false,
        code: 'INVALID_PHONE',
        message: 'phone must contain between 10 and 15 digits'
      });
    }

    // Validate email pattern
    if (!input.email || typeof input.email !== 'string') {
      return Object.freeze({
        ok: false,
        code: 'MISSING_EMAIL',
        message: 'email is required'
      });
    }
    const emailStr = input.email.trim();
    if (!EMAIL_RE.test(emailStr)) {
      return Object.freeze({
        ok: false,
        code: 'INVALID_EMAIL',
        message: 'valid email address is required'
      });
    }

    // Validate conversation_id
    const rawConvId = input.conversation_id !== undefined ? input.conversation_id : input.conversationId;
    if (rawConvId === undefined || rawConvId === null || typeof rawConvId !== 'string' || rawConvId.trim().length === 0) {
      return Object.freeze({
        ok: false,
        code: 'MISSING_CONVERSATION_ID',
        message: 'conversation_id is required'
      });
    }
    const conversationId = rawConvId.trim();

    // 2. Resolve tenantId and canonical idempotency key
    const tenantId = input.tenant_id
      || input.tenantId
      || (ctx.tenantCtx && (ctx.tenantCtx.tenantId || ctx.tenantCtx.tenant_id))
      || 'ten_default';

    const idempotencyKey = `${digits}:${conversationId}`;

    // 3. Resolve connector
    const connector = (ctx && (ctx.connector || ctx.sor || ctx.systemOfRecord))
      || defaultConnector;

    if (!connector) {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'No connector configured for lead.create'
      );
    }

    const payload = {
      name,
      phone: phoneStr,
      phone_digits: digits,
      email: emailStr,
      conversation_id: conversationId,
      tenant_id: tenantId,
      idempotency_key: idempotencyKey,
      metadata: input.metadata || {},
      notes: input.notes || '',
      source: input.source || 'omnichannel_runtime'
    };

    let result;
    if (typeof connector.createLead === 'function') {
      // Object-style SystemOfRecord adapter: preserve (payload, tenantCtx) shape.
      result = await connector.createLead(payload, ctx.tenantCtx || { tenantId });
    } else if (typeof connector === 'function') {
      // Function-style connector (e.g. webhook_connector.js sendWebhook):
      // second arg is callOptions, not tenantCtx. Tenant must be forwarded as a
      // header so cross-service handoffs (verify_prospect_gate, Second Brain)
      // can scope on it without parsing the body.
      result = await connector(payload, {
        idempotencyKey,
        headers: { 'x-aa-tenant-id': tenantId }
      });
    } else {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'Connector does not implement createLead method'
      );
    }

    const leadId = (result && (result.external_ref || (result.data && result.data.id) || (result.lead && result.lead.id) || result.id))
      || null;

    if (!leadId) {
      // Contract violation: never fabricate an ID. A phantom lead_id would
      // desync the Second Brain sync and the Groq/AxiRate 12-defect flywheel
      // from the real system of record.
      throw new OmniError(
        'CONNECTOR_ERROR',
        'Lead connector response missing resolvable external_ref/id',
        { conversation_id: conversationId, idempotency_key: idempotencyKey }
      );
    }

    if (ctx.evidence) {
      ctx.evidence.lead_id = leadId;
      ctx.evidence.external_ref = leadId;
      ctx.evidence.phone = digits;
      ctx.evidence.conversation_id = conversationId;
      ctx.evidence.tenant_id = tenantId;
      ctx.evidence.idempotency_key = idempotencyKey;
    }

    return Object.freeze({
      ok: true,
      lead_id: leadId,
      external_ref: leadId,
      data: (result && result.data) || (result && result.lead) || {},
      idempotency_key: idempotencyKey
    });
  };
}

module.exports = {
  leadCreateDef,
  createLeadCreateHandler,
  createFakeLeadConnector
};
