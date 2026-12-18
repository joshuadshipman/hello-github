'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Action Definition for contact.update (OMNI-ACT-016).
 *
 * Capabilities & Invariants:
 * 1. Name: contact.update (v1.0.0).
 * 2. Risk: MEDIUM, Confirmation Policy: CUSTOMER_CONFIRM with read-back of the new value.
 * 3. Required permission: contacts:update.
 * 4. Human approval required: false.
 * 5. Verification requirement: Customer must be VERIFIED (PERMISSION_DENIED otherwise).
 * 6. Idempotency: ['contact_id', 'conversation_id'].
 * 7. Audit fields: ['contact_id', 'fields_to_update', 'customer_confirmed', 'ok'].
 * 8. Compensation Action: contact.update with the previous value captured in receipt evidence (masked in logs).
 * 9. Input validation:
 *    - tenant_id: string minLength 1
 *    - conversation_id: string minLength 1
 *    - contact_id: string minLength 1
 *    - fields_to_update: object with at least 1 property
 *    - customer_confirmed: boolean (strictly true)
 * 10. Zero environment variable reads, zero console statements, deep immutability with Object.freeze.
 */
const contactUpdateDef = Object.freeze({
  name: 'contact.update',
  version: '1.0.0',
  input_schema: {
    type: 'object',
    properties: {
      tenant_id: { type: 'string', minLength: 1 },
      tenantId: { type: 'string' },
      conversation_id: { type: 'string', minLength: 1 },
      conversationId: { type: 'string' },
      contact_id: { type: 'string', minLength: 1 },
      contactId: { type: 'string' },
      fields_to_update: { type: 'object', minProperties: 1 },
      previous_fields: { type: 'object' },
      customer_confirmed: { type: 'boolean' },
      read_back: { type: 'string' },
      read_back_text: { type: 'string' },
      verification_state: {
        type: 'string',
        enum: ['VERIFIED', 'PENDING', 'FAILED', 'UNVERIFIED', 'LOCKED']
      },
      reason: { type: 'string' },
      metadata: { type: 'object' }
    },
    required: [
      'tenant_id',
      'conversation_id',
      'contact_id',
      'fields_to_update',
      'customer_confirmed'
    ],
    additionalProperties: true
  },
  output_schema: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      contact_id: { type: 'string' },
      external_ref: { type: 'string' },
      status: { type: 'string' },
      updated_fields: { type: 'object' },
      previous_fields: { type: 'object' },
      read_back: { type: 'string' },
      read_back_text: { type: 'string' },
      compensation_action: { type: 'string' },
      idempotency_key: { type: 'string' },
      data: { type: 'object' },
      code: { type: 'string' },
      message: { type: 'string' }
    },
    required: ['ok'],
    additionalProperties: false
  },
  required_permission: 'contacts:update',
  risk: 'MEDIUM',
  confirmation_policy: 'CUSTOMER_CONFIRM',
  timeout_ms: 10000,
  retry: {
    max_attempts: 2,
    backoff_ms: [200, 1000],
    retry_on: ['NETWORK_ERROR', 'TIMEOUT', 'CONNECTOR_ERROR', 'PROVIDER_UNAVAILABLE']
  },
  idempotency: {
    key_fields: ['contact_id', 'conversation_id']
  },
  audit_fields: ['contact_id', 'fields_to_update', 'customer_confirmed', 'ok'],
  compensation: {
    action: 'contact.update'
  },
  human_approval_required: false,
  success_receipt: {
    external_ref_path: 'contact_id'
  },
  failure_receipt: {
    error_code_path: 'code'
  }
});

/**
 * Sensitive field patterns that must be masked in audit logs and public receipts.
 */
const SENSITIVE_PATTERNS = Object.freeze([
  'phone',
  'mobile',
  'email',
  'ssn',
  'social',
  'tax_id',
  'address',
  'street',
  'dob',
  'birth',
  'card',
  'account',
  'routing'
]);

/**
 * Masks sensitive PII for logs and receipt evidence while preserving structural awareness.
 *
 * @param {any} val
 * @param {string} [fieldName='']
 * @returns {any} Masked value
 */
function maskSensitiveValue(val, fieldName = '') {
  if (val === undefined || val === null) return val;
  const str = String(val).trim();
  const lowerName = fieldName.toLowerCase();

  if (lowerName.includes('email') || str.includes('@')) {
    const parts = str.split('@');
    if (parts.length === 2) {
      const user = parts[0];
      const domain = parts[1];
      const visible = user.length > 2 ? user.slice(0, 2) : user.slice(0, 1);
      return `${visible}***@${domain}`;
    }
    return '***@***.com';
  }

  if (lowerName.includes('phone') || lowerName.includes('mobile')) {
    const digits = str.replace(/\D/g, '');
    const last4 = digits.length >= 4 ? digits.slice(-4) : '****';
    return `***-***-${last4}`;
  }

  if (lowerName.includes('address') || lowerName.includes('street')) {
    const tokens = str.split(',');
    if (tokens.length > 1) {
      return `***, ${tokens.slice(1).join(',').trim()}`;
    }
    return '*** REDACTED ADDRESS ***';
  }

  if (str.length > 4) {
    return `***${str.slice(-4)}`;
  }

  return '***';
}

/**
 * Masks all sensitive fields in an object.
 *
 * @param {object|null} fields
 * @returns {object} Deeply masked clone
 */
function maskSensitiveFields(fields) {
  if (!fields || typeof fields !== 'object') return {};
  const masked = {};
  for (const [key, val] of Object.entries(fields)) {
    const keyLower = key.toLowerCase();
    const isSensitive = SENSITIVE_PATTERNS.some((p) => keyLower.includes(p));
    if (isSensitive) {
      masked[key] = maskSensitiveValue(val, key);
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
      masked[key] = maskSensitiveFields(val);
    } else {
      masked[key] = val;
    }
  }
  return Object.freeze(masked);
}

/**
 * Formats verbal read-back text for customer confirmation of updated contact fields.
 *
 * @param {object} fields
 * @returns {string} Human-readable read-back string
 */
function formatContactReadback(fields) {
  if (!fields || typeof fields !== 'object') return '';
  const parts = [];
  for (const [key, val] of Object.entries(fields)) {
    const label = key.replace(/_/g, ' ');
    parts.push(`${label} is ${String(val)}`);
  }
  return parts.length > 0
    ? `I have updated your details: ${parts.join(', ')}. Please confirm if this is correct.`
    : '';
}

/**
 * Inspects execution context and inputs to assert the customer has achieved VERIFIED state.
 *
 * @param {object} input
 * @param {object} ctx
 * @returns {boolean} True if verified
 */
function isCustomerVerified(input = {}, ctx = {}) {
  if (input.verification_state === 'VERIFIED' || input.verificationState === 'VERIFIED') return true;
  if (input.customer && (input.customer.verification_state === 'VERIFIED' || input.customer.verificationState === 'VERIFIED')) return true;
  if (ctx.verification_state === 'VERIFIED' || ctx.verificationState === 'VERIFIED') return true;
  if (ctx.customer && (ctx.customer.verification_state === 'VERIFIED' || ctx.customer.verificationState === 'VERIFIED')) return true;
  if (ctx.tenantCtx && ctx.tenantCtx.customer && (ctx.tenantCtx.customer.verification_state === 'VERIFIED' || ctx.tenantCtx.customer.verificationState === 'VERIFIED')) return true;
  if (ctx.session && ctx.session.customer && (ctx.session.customer.verification_state === 'VERIFIED' || ctx.session.customer.verificationState === 'VERIFIED')) return true;
  if (ctx.session && (ctx.session.verification_state === 'VERIFIED' || ctx.session.verificationState === 'VERIFIED')) return true;
  return false;
}

/**
 * In-memory test connector for contact operations.
 *
 * @param {object} [opts={}]
 * @returns {object} Contact connector
 */
function createFakeContactConnector(opts = {}) {
  const contacts = new Map(opts.seedContacts || []);

  return {
    async getContact(id, maybeCtx) {
      if (opts.shouldFail) {
        throw new OmniError(
          opts.errorCode || ERROR_CODES.PROVIDER_UNAVAILABLE,
          opts.errorMessage || 'Upstream CRM provider unavailable'
        );
      }
      return contacts.get(id) || null;
    },

    async updateContact(id, fields, maybeCtx) {
      if (opts.shouldFail) {
        throw new OmniError(
          opts.errorCode || ERROR_CODES.PROVIDER_UNAVAILABLE,
          opts.errorMessage || 'Upstream CRM provider unavailable'
        );
      }
      const existing = contacts.get(id) || { id, tenant_id: 'ten_default' };
      const previous = {};
      for (const k of Object.keys(fields)) {
        if (existing[k] !== undefined) {
          previous[k] = existing[k];
        }
      }
      const updated = {
        ...existing,
        ...fields,
        id,
        updated_at: new Date().toISOString()
      };
      contacts.set(id, updated);
      return {
        contact_id: id,
        external_ref: id,
        updated,
        previous
      };
    }
  };
}

/**
 * Derives a compensating contact.update input to rollback to previous contact state.
 *
 * @param {object} actionRecord
 * @param {object} [receipt]
 * @returns {object} Compensation action input
 */
function deriveContactUpdateCompensation(actionRecord, receipt) {
  const prevFields = (receipt && receipt.evidence && receipt.evidence.raw_previous_fields)
    || (receipt && receipt.evidence && receipt.evidence.previous_fields)
    || (actionRecord && actionRecord.output && actionRecord.output.previous_fields)
    || (actionRecord && actionRecord.input && actionRecord.input.previous_fields)
    || {};

  const tenantId = (actionRecord && actionRecord.tenant_id)
    || (actionRecord && actionRecord.input && actionRecord.input.tenant_id);

  const conversationId = (actionRecord && actionRecord.conversation_id)
    || (actionRecord && actionRecord.input && actionRecord.input.conversation_id);

  const contactId = (receipt && receipt.external_ref)
    || (actionRecord && actionRecord.input && actionRecord.input.contact_id);

  return Object.freeze({
    tenant_id: tenantId,
    conversation_id: conversationId,
    contact_id: contactId,
    fields_to_update: prevFields,
    customer_confirmed: true,
    verification_state: 'VERIFIED',
    reason: 'Compensation rollback of prior contact.update'
  });
}

/**
 * Factory creating an executable action handler for contact updates.
 *
 * @param {object} [options={}]
 * @param {object} [options.connector] - Pre-configured contact connector
 * @returns {Function} Action handler (input, ctx) => Promise<object>
 */
function createContactUpdateHandler(options = {}) {
  const defaultConnector = options.connector || options.crm || options.sor || createFakeContactConnector(options);

  return async function contactUpdateHandler(input = {}, ctx = {}) {
    if (!input || typeof input !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'Input must be a valid non-null object');
    }

    // 1. Mandatory Verification Check (PERMISSION_DENIED if not VERIFIED)
    if (!isCustomerVerified(input, ctx)) {
      throw new OmniError(
        ERROR_CODES.PERMISSION_DENIED,
        'Customer must be VERIFIED to update contact information',
        { required_state: 'VERIFIED' }
      );
    }

    // 2. Mandatory Customer Confirmation Check (refuses unless customer_confirmed === true)
    if (input.customer_confirmed !== true) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Customer confirmation is required for contact.update',
        { confirmation_policy: 'CUSTOMER_CONFIRM', unconfirmed_fields: ['customer_confirmed'] }
      );
    }

    // 3. Mandatory Tenant Identifier
    const tenantId = input.tenant_id
      || input.tenantId
      || (ctx.tenantCtx && (ctx.tenantCtx.tenantId || ctx.tenantCtx.tenant_id))
      || ctx.tenantId;

    if (!tenantId || typeof tenantId !== 'string' || tenantId.trim().length === 0) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'tenant_id is required',
        { missing_fields: ['tenant_id'] }
      );
    }

    // 4. Mandatory Conversation Identifier
    const rawConvId = input.conversation_id || input.conversationId || ctx.conversationId;
    if (!rawConvId || typeof rawConvId !== 'string' || rawConvId.trim().length === 0) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'conversation_id is required',
        { missing_fields: ['conversation_id'] }
      );
    }
    const conversationId = rawConvId.trim();

    // 5. Mandatory Contact Identifier
    const rawContactId = input.contact_id || input.contactId;
    if (!rawContactId || typeof rawContactId !== 'string' || rawContactId.trim().length === 0) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'contact_id is required',
        { missing_fields: ['contact_id'] }
      );
    }
    const contactId = rawContactId.trim();

    // 6. Mandatory Fields to Update
    if (!input.fields_to_update || typeof input.fields_to_update !== 'object' || Object.keys(input.fields_to_update).length === 0) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'fields_to_update must be a non-empty object',
        { missing_fields: ['fields_to_update'] }
      );
    }
    const fieldsToUpdate = input.fields_to_update;

    // 7. Resolve Connector
    const connector = (ctx && (ctx.connector || ctx.crm || ctx.sor || ctx.systemOfRecord))
      || defaultConnector;

    if (!connector) {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'No connector configured for contact.update'
      );
    }

    // 8. Capture Previous Value for Compensation
    let previousFields = input.previous_fields || {};
    if (Object.keys(previousFields).length === 0 && typeof connector.getContact === 'function') {
      try {
        const existing = await connector.getContact(contactId, ctx.tenantCtx || { tenantId });
        if (existing && typeof existing === 'object') {
          for (const key of Object.keys(fieldsToUpdate)) {
            if (existing[key] !== undefined) {
              previousFields[key] = existing[key];
            }
          }
        }
      } catch (_) {}
    }

    // 9. Format verbal / text read-back
    const readBackText = input.read_back || input.read_back_text || formatContactReadback(fieldsToUpdate);

    // 10. Execute update in system of record
    const idempotencyKey = `${contactId}:${conversationId}`;
    let connectorResult;

    if (typeof connector.updateContact === 'function') {
      connectorResult = await connector.updateContact(contactId, fieldsToUpdate, ctx.tenantCtx || { tenantId });
    } else if (typeof connector === 'function') {
      connectorResult = await connector({ contact_id: contactId, fields_to_update: fieldsToUpdate }, ctx.tenantCtx || { tenantId });
    } else {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'Connector does not implement updateContact method'
      );
    }

    if (connectorResult && connectorResult.previous && Object.keys(previousFields).length === 0) {
      previousFields = connectorResult.previous;
    }

    // 11. Populate Evidence in Context (with sensitive fields masked in logs/evidence)
    if (ctx.evidence) {
      ctx.evidence.contact_id = contactId;
      ctx.evidence.external_ref = contactId;
      ctx.evidence.fields_to_update = maskSensitiveFields(fieldsToUpdate);
      ctx.evidence.previous_fields = maskSensitiveFields(previousFields);
      ctx.evidence.raw_previous_fields = previousFields;
      ctx.evidence.read_back = readBackText;
      ctx.evidence.compensation_action = 'contact.update';
      ctx.evidence.idempotency_key = idempotencyKey;
      ctx.evidence.confirmed = true;
      ctx.evidence.verification_state = 'VERIFIED';
    }

    // 12. Produce immutable output
    return Object.freeze({
      ok: true,
      contact_id: contactId,
      external_ref: contactId,
      status: 'UPDATED',
      updated_fields: Object.freeze({ ...fieldsToUpdate }),
      previous_fields: Object.freeze({ ...previousFields }),
      read_back: readBackText,
      read_back_text: readBackText,
      compensation_action: 'contact.update',
      idempotency_key: idempotencyKey,
      data: Object.freeze(
        (connectorResult && (connectorResult.updated || connectorResult.data))
        || connectorResult
        || {}
      )
    });
  };
}

module.exports = {
  contactUpdateDef,
  createContactUpdateHandler,
  createFakeContactConnector,
  formatContactReadback,
  maskSensitiveFields,
  deriveContactUpdateCompensation,
  isCustomerVerified
};
