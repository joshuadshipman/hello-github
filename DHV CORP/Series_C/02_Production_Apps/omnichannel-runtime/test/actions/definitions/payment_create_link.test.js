'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  paymentCreateLinkDef,
  createPaymentCreateLinkHandler,
  createFakePaymentGateway
} = require('../../../src/actions/definitions/payment_create_link');
const { createActionRegistry } = require('../../../src/actions/registry');
const { createActionExecutor } = require('../../../src/actions/executor');
const { assertValid } = require('../../../src/contracts/validate');

describe('Action: payment_create_link (OMNI-ACT-013)', () => {
  const tenantCtx = {
    tenantId: 'ten_payment_test',
    roles: ['agent']
  };

  describe('Contract and Schema Compliance', () => {
    it('passes canonical action_definition schema validation', () => {
      assertValid('action_definition', paymentCreateLinkDef);
      assert.equal(paymentCreateLinkDef.name, 'payment_create_link');
      assert.equal(paymentCreateLinkDef.version, '1.0.0');
      assert.equal(paymentCreateLinkDef.risk, 'MEDIUM');
      assert.equal(paymentCreateLinkDef.confirmation_policy, 'NONE');
      assert.equal(paymentCreateLinkDef.required_permission, 'payments:create');
      assert.equal(paymentCreateLinkDef.human_approval_required, false);
      assert.deepEqual(paymentCreateLinkDef.audit_fields, [
        'amount_cents',
        'currency',
        'order_id',
        'payment_link_id',
        'ok'
      ]);
    });

    it('contains zero occurrences of process.env', () => {
      const srcPath = path.resolve(__dirname, '../../../src/actions/definitions/payment_create_link.js');
      const src = fs.readFileSync(srcPath, 'utf8');
      assert.equal(src.includes('process.env'), false);
    });
  });

  describe('Structured Input Validation', () => {
    const validBase = {
      amount_cents: 2500,
      currency: 'USD',
      customer_id: 'cus_test_101',
      order_id: 'ord_9001'
    };

    it('returns INVALID_AMOUNT on missing amount_cents', async () => {
      const handler = createPaymentCreateLinkHandler();
      const res = await handler({ ...validBase, amount_cents: undefined }, { tenantCtx });
      assert.equal(res.ok, false);
      assert.equal(res.code, 'INVALID_AMOUNT');
      assert.match(res.message, /amount_cents is required/);
    });

    it('returns INVALID_AMOUNT on zero or negative amount_cents', async () => {
      const handler = createPaymentCreateLinkHandler();
      const resZero = await handler({ ...validBase, amount_cents: 0 }, { tenantCtx });
      assert.equal(resZero.ok, false);
      assert.equal(resZero.code, 'INVALID_AMOUNT');

      const resNeg = await handler({ ...validBase, amount_cents: -500 }, { tenantCtx });
      assert.equal(resNeg.ok, false);
      assert.equal(resNeg.code, 'INVALID_AMOUNT');
    });

    it('returns INVALID_AMOUNT on non-integer amount_cents', async () => {
      const handler = createPaymentCreateLinkHandler();
      const res = await handler({ ...validBase, amount_cents: 19.99 }, { tenantCtx });
      assert.equal(res.ok, false);
      assert.equal(res.code, 'INVALID_AMOUNT');
    });

    it('returns INVALID_CURRENCY on non-USD currency', async () => {
      const handler = createPaymentCreateLinkHandler();
      const res = await handler({ ...validBase, currency: 'EUR' }, { tenantCtx });
      assert.equal(res.ok, false);
      assert.equal(res.code, 'INVALID_CURRENCY');
      assert.match(res.message, /currency must be USD/);
    });

    it('returns MISSING_CUSTOMER_ID on missing customer_id', async () => {
      const handler = createPaymentCreateLinkHandler();
      const res = await handler({ ...validBase, customer_id: '' }, { tenantCtx });
      assert.equal(res.ok, false);
      assert.equal(res.code, 'MISSING_CUSTOMER_ID');
    });

    it('returns MISSING_ORDER_ID on missing order_id', async () => {
      const handler = createPaymentCreateLinkHandler();
      const res = await handler({ ...validBase, order_id: '   ' }, { tenantCtx });
      assert.equal(res.ok, false);
      assert.equal(res.code, 'MISSING_ORDER_ID');
    });
  });

  describe('Payment Gateway Mock Connector Contract', () => {
    it('creates payment link with valid parameters and $0 test isolation', async () => {
      const gateway = createFakePaymentGateway({ environment: 'test' });
      const handler = createPaymentCreateLinkHandler({ gateway });

      const ctx = { tenantCtx, evidence: {} };
      const res = await handler(
        {
          amount_cents: 4900,
          currency: 'USD',
          customer_id: 'cus_alice_77',
          order_id: 'ord_inv_4401'
        },
        ctx
      );

      assert.equal(res.ok, true);
      assert.ok(res.payment_link_id.startsWith('plink_'));
      assert.ok(res.url.includes('checkout.test.agentangel.io'));
      assert.ok(res.url.includes(res.payment_link_id));
      assert.ok(res.expires_at);

      // Verify idempotency key derivation
      assert.equal(res.idempotency_key, 'ten_payment_test:ord_inv_4401:payment');

      // Verify evidence population
      assert.equal(ctx.evidence.payment_link_id, res.payment_link_id);
      assert.equal(ctx.evidence.amount_cents, 4900);
      assert.equal(ctx.evidence.currency, 'USD');
      assert.equal(ctx.evidence.idempotency_key, 'ten_payment_test:ord_inv_4401:payment');

      // Verify stored link in mock gateway
      const stored = gateway.getLink(res.payment_link_id);
      assert.ok(stored);
      assert.equal(stored.amount_cents, 4900);
      assert.equal(stored.environment, 'test');
    });

    it('preserves deterministic idempotency key across multiple invocations', async () => {
      const gateway = createFakePaymentGateway({ environment: 'test' });
      const handler = createPaymentCreateLinkHandler({ gateway });

      const payload = {
        amount_cents: 10000,
        currency: 'USD',
        customer_id: 'cus_bob_22',
        order_id: 'ord_unique_88'
      };

      const res1 = await handler(payload, { tenantCtx });
      const res2 = await handler(payload, { tenantCtx });

      assert.equal(res1.idempotency_key, 'ten_payment_test:ord_unique_88:payment');
      assert.equal(res2.idempotency_key, 'ten_payment_test:ord_unique_88:payment');
      assert.equal(res1.payment_link_id, res2.payment_link_id);
    });
  });

  describe('Executor Integration', () => {
    it('executes payment_create_link through createActionExecutor', async () => {
      const gateway = createFakePaymentGateway({ environment: 'test' });
      const handler = createPaymentCreateLinkHandler({ gateway });

      const registry = createActionRegistry();
      registry.register(paymentCreateLinkDef, handler);

      const executor = createActionExecutor({
        registry,
        connector: gateway
      });

      const result = await executor.execute(tenantCtx, {
        name: 'payment_create_link',
        input: {
          amount_cents: 7500,
          currency: 'USD',
          customer_id: 'cus_exec_99',
          order_id: 'ord_exec_123'
        }
      });

      assert.equal(result.ok, true);
      assert.equal(result.output.ok, true);
      assert.ok(result.output.payment_link_id);
      assert.ok(result.output.url);

      // Verify receipt external_ref is payment_link_id
      assert.ok(result.receipt);
      assert.equal(result.receipt.outcome, 'SUCCESS');
      assert.equal(result.receipt.external_ref, result.output.payment_link_id);
    });
  });
});
