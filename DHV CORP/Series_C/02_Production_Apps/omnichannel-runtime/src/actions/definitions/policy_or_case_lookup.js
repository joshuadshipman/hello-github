'use strict';

const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Action Definition for policy_or_case.lookup (OMNI-ACT-012).
 *
 * Capabilities & Invariants:
 * 1. Required permission: records.read.
 * 2. Refuses unless the customer is VERIFIED (PERMISSION_DENIED).
 * 3. Returns allowlisted fields only (status, effective dates, assigned contact, coverage, etc.).
 * 4. Strictly redacts SSN, credit card, bank routing, and sensitive financial fields before returning.
 * 5. Marked protected: true in output and receipt evidence.
 * 6. Receipt external_ref = record.id.
 */
const policyOrCaseLookupDef = Object.freeze({
  name: 'policy_or_case.lookup',
  version: '1.0.0',
  input_schema: {
    type: 'object',
    properties: {
      tenant_id: { type: 'string', minLength: 1 },
      tenantId: { type: 'string' },
      search_kind: { type: 'string', enum: ['POLICY', 'CLAIM', 'CUSTOMER_REF'] },
      query: { type: 'string', minLength: 1 },
      customer: { type: 'object' },
      verified: { type: 'boolean' }
    },
    required: ['search_kind', 'query'],
    additionalProperties: true
  },
  output_schema: {
    type: 'object',
    properties: {
      found: { type: 'boolean' },
      record: {
        oneOf: [{ type: 'object' }, { type: 'null' }]
      },
      protected: { type: 'boolean' }
    },
    required: ['found'],
    additionalProperties: false
  },
  required_permission: 'records.read',
  risk: 'LOW',
  confirmation_policy: 'NONE',
  timeout_ms: 5000,
  retry: {
    max_attempts: 2,
    backoff_ms: [100, 500],
    retry_on: ['NETWORK_ERROR', 'TIMEOUT', 'PROVIDER_UNAVAILABLE', 'CONNECTOR_ERROR']
  },
  idempotency: {
    key_fields: ['search_kind', 'query']
  },
  audit_fields: ['search_kind', 'found', 'protected'],
  compensation: {
    action: null
  },
  human_approval_required: false,
  success_receipt: {
    external_ref_path: 'record.id'
  },
  failure_receipt: {
    error_code_path: 'error.code'
  }
});

/**
 * Checks whether customer is verified across input and execution context.
 */
function isCustomerVerified(input = {}, ctx = {}) {
  if (input.verified === true) return true;
  if (input.customer && input.customer.verification_state === 'VERIFIED') return true;
  if (ctx.verified === true) return true;
  if (ctx.customer && ctx.customer.verification_state === 'VERIFIED') return true;
  if (ctx.tenantCtx && ctx.tenantCtx.customer && ctx.tenantCtx.customer.verification_state === 'VERIFIED') return true;
  if (ctx.session && ctx.session.customer && ctx.session.customer.verification_state === 'VERIFIED') return true;
  return false;
}

/**
 * Redacts SSN, credit cards, bank account, and sensitive patterns in strings.
 */
function redactPiiValue(value) {
  if (typeof value !== 'string') return value;
  // SSN pattern: 000-00-0000 -> ***-**-0000
  let res = value.replace(/\b\d{3}-\d{2}-(\d{4})\b/g, '***-**-$1');
  // Credit card pattern: 0000-0000-0000-0000 or 0000000000000000 -> **** **** **** 0000
  res = res.replace(/\b(?:\d{4}[- ]){3}(\d{4})\b/g, '**** **** **** $1');
  return res;
}

/**
 * Allowlisted fields on policy/case/claim records.
 */
const ALLOWED_RECORD_FIELDS = new Set([
  'id',
  'policy_id',
  'claim_id',
  'case_id',
  'policy_number',
  'claim_number',
  'case_number',
  'status',
  'state',
  'effective_date',
  'effective_dates',
  'expiration_date',
  'coverage',
  'coverage_type',
  'plan',
  'assigned_contact',
  'contact',
  'agent',
  'adjuster',
  'incident_date',
  'description',
  'notes',
  'customer_id',
  'customer_ref',
  'record_type',
  'protected'
]);

const SENSITIVE_KEY_PATTERNS = [
  'ssn',
  'social_security',
  'credit_card',
  'card_number',
  'bank_routing',
  'routing_number',
  'bank_account',
  'account_number',
  'cvv',
  'pin',
  'password',
  'secret'
];

/**
 * Sanitizes and redacts sensitive PII and financial fields from record.
 *
 * @param {object|null} rawRecord
 * @returns {object|null}
 */
function sanitizeAndRedactRecord(rawRecord) {
  if (!rawRecord || typeof rawRecord !== 'object') return null;

  const sanitized = {};

  for (const [key, val] of Object.entries(rawRecord)) {
    const keyLower = key.toLowerCase();
    const isSensitive = SENSITIVE_KEY_PATTERNS.some((pat) => keyLower.includes(pat));

    if (isSensitive) {
      if (typeof val === 'string') {
        const digits = val.replace(/[^0-9]/g, '');
        const last4 = digits.slice(-4) || '****';
        if (keyLower.includes('ssn') || keyLower.includes('social')) {
          sanitized[key] = `***-**-${last4}`;
        } else if (keyLower.includes('card')) {
          sanitized[key] = `**** **** **** ${last4}`;
        } else {
          sanitized[key] = `*****${last4}`;
        }
      } else {
        sanitized[key] = '***REDACTED***';
      }
      continue;
    }

    if (ALLOWED_RECORD_FIELDS.has(key) || ALLOWED_RECORD_FIELDS.has(keyLower)) {
      if (typeof val === 'string') {
        sanitized[key] = redactPiiValue(val);
      } else if (typeof val === 'object' && val !== null) {
        if (Array.isArray(val)) {
          sanitized[key] = val.map((item) =>
            typeof item === 'object' ? sanitizeAndRedactRecord(item) : redactPiiValue(item)
          );
        } else {
          sanitized[key] = sanitizeAndRedactRecord(val);
        }
      } else {
        sanitized[key] = val;
      }
    }
  }

  // Preserve record identifier
  if (!sanitized.id && rawRecord.id) {
    sanitized.id = String(rawRecord.id);
  }

  // Invariant: Mark output record protected: true
  sanitized.protected = true;

  return sanitized;
}

/**
 * Factory creating an executable action handler for policy or case lookup.
 *
 * @param {object} [options={}]
 * @param {object} [options.connector] - Pre-configured SystemOfRecord connector
 * @param {Function} [options.getConnector] - Dynamic connector resolver
 * @returns {Function} Action handler (input, ctx) => Promise<{ found, record, protected }>
 */
function createPolicyOrCaseLookupHandler(options = {}) {
  const defaultConnector = options.connector || null;

  return async function policyOrCaseLookupHandler(input = {}, ctx = {}) {
    // 1. Mandatory Invariant: Refuses unless the customer is VERIFIED (PERMISSION_DENIED)
    if (!isCustomerVerified(input, ctx)) {
      throw new OmniError(
        ERROR_CODES.PERMISSION_DENIED,
        'Customer must be VERIFIED to access policy or case records'
      );
    }

    // 2. Validate input parameters
    const query = input.query !== undefined ? String(input.query).trim() : '';
    if (!query) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'query is required for policy or case lookup'
      );
    }

    const rawKind = input.search_kind ? String(input.search_kind).toUpperCase().trim() : '';
    if (!['POLICY', 'CLAIM', 'CUSTOMER_REF'].includes(rawKind)) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'search_kind must be POLICY, CLAIM, or CUSTOMER_REF'
      );
    }

    // 3. Resolve connector
    const connector = ctx.connector
      || defaultConnector
      || (typeof options.getConnector === 'function' ? options.getConnector(ctx) : null);

    if (!connector) {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'No SystemOfRecord connector configured for policy_or_case.lookup'
      );
    }

    let foundEntity = null;

    try {
      if (rawKind === 'POLICY') {
        if (typeof connector.getPolicyOrCase === 'function') {
          const res = await connector.getPolicyOrCase(query, ctx.tenantCtx);
          foundEntity = (res && res.data) || res || null;
        }
      } else if (rawKind === 'CLAIM') {
        if (typeof connector.getClaimOrServiceStatus === 'function') {
          const res = await connector.getClaimOrServiceStatus(query, ctx.tenantCtx);
          foundEntity = (res && res.data) || res || null;
        }
      } else if (rawKind === 'CUSTOMER_REF') {
        // First try finding policy matching customer reference
        if (typeof connector.getPolicyOrCase === 'function') {
          try {
            const res = await connector.getPolicyOrCase(query, ctx.tenantCtx);
            foundEntity = (res && res.data) || res || null;
          } catch (err) {
            if (err.code !== ERROR_CODES.NOT_FOUND) throw err;
          }
        }
        // If not found, try claim matching customer reference
        if (!foundEntity && typeof connector.getClaimOrServiceStatus === 'function') {
          try {
            const res = await connector.getClaimOrServiceStatus(query, ctx.tenantCtx);
            foundEntity = (res && res.data) || res || null;
          } catch (err) {
            if (err.code !== ERROR_CODES.NOT_FOUND) throw err;
          }
        }
      }
    } catch (err) {
      if (err.code === ERROR_CODES.NOT_FOUND) {
        foundEntity = null;
      } else {
        throw err;
      }
    }

    if (!foundEntity) {
      if (ctx.evidence) {
        ctx.evidence.search_kind = rawKind;
        ctx.evidence.found = false;
        ctx.evidence.protected = true;
      }
      return {
        found: false,
        record: null,
        protected: true
      };
    }

    // Sanitize, filter allowlisted fields, and redact sensitive PII/financial data
    const sanitizedRecord = sanitizeAndRedactRecord(foundEntity);

    // Record non-PII receipt evidence
    if (ctx.evidence) {
      ctx.evidence.search_kind = rawKind;
      ctx.evidence.found = true;
      ctx.evidence.record_id = sanitizedRecord ? sanitizedRecord.id : null;
      ctx.evidence.protected = true;
    }

    return {
      found: true,
      record: sanitizedRecord,
      protected: true
    };
  };
}

module.exports = {
  policyOrCaseLookupDef,
  createPolicyOrCaseLookupHandler,
  sanitizeAndRedactRecord,
  redactPiiValue,
  isCustomerVerified
};
