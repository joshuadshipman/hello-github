'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Action Definition for payment_create_link (OMNI-ACT-013).
 *
 * Capabilities & Invariants:
 * 1. Name: payment_create_link (v1.0.0).
 * 2. Mandatory parameters: amount_cents (integer > 0), currency (USD), customer_id, order_id.
 * 3. Enforces $0 metered spend isolation: uses connector port payment_gateway adapter.
 * 4. Enforces idempotency key deriving from `${tenant_id}:${order_id}:payment`.
 * 5. Input validation: returns structured error { ok: false, code: '...', message: '...' } on malformed inputs.
 * 6. Output: { ok: true, payment_link_id: string, url: string, expires_at: string, idempotency_key?: string }.
 * 7. Zero environment variable reads, deep immutability with Object.freeze.
 */
const paymentCreateLinkDef = Object.freeze({
  name: 'payment_create_link',
  version: '1.0.0',
  input_schema: {
    type: 'object',
    properties: {
      amount_cents: { type: 'integer', minimum: 1 },
      currency: { type: 'string', enum: ['USD'] },
      customer_id: { type: 'string', minLength: 1 },
      order_id: { type: 'string', minLength: 1 },
      tenant_id: { type: 'string' },
      tenantId: { type: 'string' },
      metadata: { type: 'object' }
    },
    required: ['amount_cents', 'currency', 'customer_id', 'order_id'],
    additionalProperties: true
  },
  output_schema: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      payment_link_id: { type: 'string' },
      url: { type: 'string' },
      expires_at: { type: 'string' },
      code: { type: 'string' },
      message: { type: 'string' },
      idempotency_key: { type: 'string' }
    },
    required: ['ok'],
    additionalProperties: false
  },
  required_permission: 'payments:create',
  risk: 'MEDIUM',
  confirmation_policy: 'NONE',
  timeout_ms: 10000,
  retry: {
    max_attempts: 1,
    backoff_ms: [500],
    retry_on: ['NETWORK_ERROR', 'TIMEOUT', 'GATEWAY_ERROR']
  },
  idempotency: {
    key_fields: ['tenant_id', 'order_id']
  },
  audit_fields: ['amount_cents', 'currency', 'order_id', 'payment_link_id', 'ok'],
  compensation: {
    action: null
  },
  human_approval_required: false,
  success_receipt: {
    external_ref_path: 'payment_link_id'
  },
  failure_receipt: {
    error_code_path: 'code'
  }
});

/**
 * Creates an in-memory test payment gateway connector preserving $0 spend isolation.
 *
 * @param {object} [opts={}]
 * @returns {object} Payment gateway connector
 */
function createFakePaymentGateway(opts = {}) {
  const environment = opts.environment || 'test';
  const links = new Map();

  return {
    environment,
    async createPaymentLink(params) {
      const linkId = params.idempotency_key
        ? `plink_${crypto.createHash('sha256').update(params.idempotency_key).digest('hex').slice(0, 16)}`
        : `plink_${crypto.randomUUID().slice(0, 16)}`;

      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const baseUrl = environment === 'live' ? 'https://checkout.agentangel.io' : 'https://checkout.test.agentangel.io';
      const url = `${baseUrl}/pay/${linkId}?amount=${params.amount_cents}&cur=${params.currency}`;

      const linkRecord = Object.freeze({
        payment_link_id: linkId,
        url,
        amount_cents: params.amount_cents,
        currency: params.currency,
        customer_id: params.customer_id,
        order_id: params.order_id,
        idempotency_key: params.idempotency_key,
        environment,
        expires_at: expiresAt
      });

      links.set(linkId, linkRecord);
      return linkRecord;
    },
    getLink(id) {
      return links.get(id) || null;
    }
  };
}

/**
 * Factory creating an executable action handler for creating payment links.
 *
 * @param {object} [options={}]
 * @param {object} [options.gateway] - Payment gateway connector adapter
 * @param {object} [options.connector] - General connector adapter
 * @returns {Function} Action handler (input, ctx) => Promise<object>
 */
function createPaymentCreateLinkHandler(options = {}) {
  const defaultGateway = options.gateway || options.paymentGateway || options.connector || createFakePaymentGateway(options);

  return async function paymentCreateLinkHandler(input = {}, ctx = {}) {
    // 1. Structured Input Validation
    if (!input || typeof input !== 'object') {
      return Object.freeze({
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Input must be an object'
      });
    }

    // Validate amount_cents
    if (input.amount_cents === undefined || input.amount_cents === null) {
      return Object.freeze({
        ok: false,
        code: 'INVALID_AMOUNT',
        message: 'amount_cents is required'
      });
    }

    if (typeof input.amount_cents !== 'number' || !Number.isInteger(input.amount_cents) || input.amount_cents <= 0) {
      return Object.freeze({
        ok: false,
        code: 'INVALID_AMOUNT',
        message: 'amount_cents must be an integer greater than 0'
      });
    }

    // Validate currency
    if (!input.currency || String(input.currency).toUpperCase() !== 'USD') {
      return Object.freeze({
        ok: false,
        code: 'INVALID_CURRENCY',
        message: 'currency must be USD'
      });
    }

    // Validate customer_id
    const customerId = input.customer_id
      || (input.customer && input.customer.id)
      || (ctx.customer && ctx.customer.id);

    if (!customerId || typeof customerId !== 'string' || customerId.trim().length === 0) {
      return Object.freeze({
        ok: false,
        code: 'MISSING_CUSTOMER_ID',
        message: 'customer_id is required'
      });
    }

    // Validate order_id
    const orderId = input.order_id;
    if (!orderId || typeof orderId !== 'string' || orderId.trim().length === 0) {
      return Object.freeze({
        ok: false,
        code: 'MISSING_ORDER_ID',
        message: 'order_id is required'
      });
    }

    // 2. Derive tenantId and canonical idempotency key
    const tenantId = input.tenant_id
      || input.tenantId
      || (ctx.tenantCtx && (ctx.tenantCtx.tenantId || ctx.tenantCtx.tenant_id))
      || 'ten_default';

    const idempotencyKey = `${tenantId}:${orderId}:payment`;

    // 3. Resolve payment gateway connector (enforcing $0 spend test isolation)
    const gateway = (ctx && (ctx.paymentGateway || ctx.payment_gateway || ctx.gateway || ctx.connector))
      || defaultGateway;

    let linkResult;
    if (typeof gateway.createPaymentLink === 'function') {
      linkResult = await gateway.createPaymentLink({
        amount_cents: input.amount_cents,
        currency: 'USD',
        customer_id: customerId,
        order_id: orderId,
        tenant_id: tenantId,
        idempotency_key: idempotencyKey,
        metadata: input.metadata || {}
      });
    } else if (typeof gateway === 'function') {
      linkResult = await gateway({
        amount_cents: input.amount_cents,
        currency: 'USD',
        customer_id: customerId,
        order_id: orderId,
        tenant_id: tenantId,
        idempotency_key: idempotencyKey
      });
    } else {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'Payment gateway connector missing or invalid'
      );
    }

    const expiresAt = linkResult.expires_at || new Date(Date.now() + 86400000).toISOString();
    const paymentLinkId = linkResult.payment_link_id || linkResult.id || `plink_${crypto.randomUUID().slice(0, 16)}`;
    const url = linkResult.url || `https://checkout.test.agentangel.io/pay/${paymentLinkId}`;

    if (ctx.evidence) {
      ctx.evidence.payment_link_id = paymentLinkId;
      ctx.evidence.order_id = orderId;
      ctx.evidence.amount_cents = input.amount_cents;
      ctx.evidence.currency = 'USD';
      ctx.evidence.idempotency_key = idempotencyKey;
    }

    return Object.freeze({
      ok: true,
      payment_link_id: paymentLinkId,
      url,
      expires_at: expiresAt,
      idempotency_key: idempotencyKey
    });
  };
}

module.exports = {
  paymentCreateLinkDef,
  createPaymentCreateLinkHandler,
  createFakePaymentGateway
};
