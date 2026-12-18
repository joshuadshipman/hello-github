'use strict';

const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Action definition for customer lookup.
 *
 * Capabilities & Invariants:
 * 1. Search parameters: phone, email, name, dob (all optional).
 * 2. Risk: LOW, confirmation_policy: NONE.
 * 3. Output: { matches: integer, customer_ref: string | null }.
 * 4. Multi-match Invariant: If matches > 1, NEVER auto-select; customer_ref must be null.
 * 5. Privacy Invariant: Audit fields & receipt evidence hold match count only; NO PII.
 */
const customerLookupDef = Object.freeze({
  name: 'customer.lookup',
  version: '1.0.0',
  input_schema: {
    type: 'object',
    properties: {
      phone: { type: 'string' },
      email: { type: 'string' },
      name: { type: 'string' },
      dob: { type: 'string' }
    },
    additionalProperties: false
  },
  output_schema: {
    type: 'object',
    properties: {
      matches: { type: 'integer', minimum: 0 },
      customer_ref: {
        oneOf: [{ type: 'string' }, { type: 'null' }]
      }
    },
    required: ['matches', 'customer_ref'],
    additionalProperties: false
  },
  required_permission: 'customers:read',
  risk: 'LOW',
  confirmation_policy: 'NONE',
  timeout_ms: 5000,
  retry: {
    max_attempts: 2,
    backoff_ms: [100, 500],
    retry_on: ['NETWORK_ERROR', 'TIMEOUT', 'PROVIDER_UNAVAILABLE', 'CONNECTOR_ERROR']
  },
  idempotency: {
    key_fields: ['phone', 'email', 'name', 'dob']
  },
  audit_fields: ['matches'],
  compensation: {
    action: null
  },
  human_approval_required: false,
  success_receipt: {
    external_ref_path: 'customer_ref'
  },
  failure_receipt: {
    error_code_path: 'error.code'
  }
});

/**
 * Factory creating an executable action handler for customer lookup.
 *
 * @param {object} [options={}]
 * @param {object} [options.connector] - Pre-configured SystemOfRecord connector
 * @param {Function} [options.getConnector] - Resolver for dynamic connector injection
 * @returns {Function} Action handler function (input, ctx) => Promise<{ matches, customer_ref }>
 */
function createCustomerLookupHandler(options = {}) {
  const defaultConnector = options.connector || null;

  return async function customerLookupHandler(input = {}, ctx = {}) {
    const connector = ctx.connector
      || defaultConnector
      || (typeof options.getConnector === 'function' ? options.getConnector(ctx) : null);

    if (!connector) {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'No SystemOfRecord connector configured for customer.lookup'
      );
    }

    if (typeof connector.findCustomer !== 'function') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Connector does not implement required findCustomer method'
      );
    }

    const query = {};
    if (input.phone) query.phone = input.phone;
    if (input.email) query.email = input.email;
    if (input.name) query.name = input.name;
    if (input.dob) query.dob = input.dob;

    const res = await connector.findCustomer(query, ctx.tenantCtx);
    let matchCount = 0;
    let singleCustomerRef = null;

    if (res && res.data) {
      if (typeof res.data.matches === 'number') {
        matchCount = res.data.matches;
      } else if (Array.isArray(res.data.customers)) {
        matchCount = res.data.customers.length;
      } else if (res.data.customer) {
        matchCount = 1;
      } else if (Array.isArray(res.data)) {
        matchCount = res.data.length;
      }
    } else if (res && typeof res.matches === 'number') {
      matchCount = res.matches;
    }

    // Invariant: If matches > 1, never auto-select; customer_ref must be null
    if (matchCount === 1) {
      const resolvedRef = (res.data && res.data.customer && res.data.customer.id)
        || (res.data && res.data.customers && res.data.customers[0] && res.data.customers[0].id)
        || res.external_ref;

      singleCustomerRef = resolvedRef ? String(resolvedRef) : null;
    } else {
      singleCustomerRef = null;
    }

    // Invariant: Receipt evidence holds the match count only, NO PII
    if (ctx.evidence) {
      ctx.evidence.matches = matchCount;
    }

    return {
      matches: matchCount,
      customer_ref: singleCustomerRef
    };
  };
}

module.exports = {
  customerLookupDef,
  createCustomerLookupHandler
};
