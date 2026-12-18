'use strict';
/**
 * webhook-stripe.selftest.js
 * ==========================
 * Verification test for Series C & D bundled Stripe webhook handler:
 *   - Fail-closed env verification (unset/empty/prod/staging)
 *   - Valid HMAC signature verification via bundled _lib/stripe_signature.js
 *   - All 4 lifecycle event routes (checkout.session.completed, invoice.paid,
 *     invoice.payment_failed, customer.subscription.deleted)
 *   - Idempotent duplicate event.id dedupe
 *   - Law T1.32 frozen estate DID guard
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const handler = require('./webhook-stripe.js');

const testDir = path.resolve(__dirname, '../../../../data/_test_webhook_trades');
fs.mkdirSync(testDir, { recursive: true });

function mockRequest(options, body) {
  const { EventEmitter } = require('events');
  const req = new EventEmitter();
  req.method = options.method || 'POST';
  req.headers = options.headers || {};
  req.url = options.url || '/api/webhook-stripe';

  const res = {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.statusCode = code; return this; },
    send(data) { this.body = data; return this; },
    json(data) { this.body = JSON.stringify(data); return this; },
    end(data) { if (data) this.body = data; return this; }
  };

  const promise = handler(req, res);
  process.nextTick(() => {
    if (body !== undefined) {
      const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
      req.emit('data', buf);
    }
    req.emit('end');
  });

  return promise.then(() => res);
}

function signStripeBody(rawBody, secret, tsEpoch = Math.floor(Date.now() / 1000)) {
  const sig = crypto.createHmac('sha256', secret).update(`${tsEpoch}.${rawBody}`, 'utf8').digest('hex');
  return `t=${tsEpoch},v1=${sig}`;
}

async function runTests() {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalVercelEnv = process.env.VERCEL_ENV;
  const originalSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const originalLeadsDir = process.env.LEADS_LOCAL_DIR;

  process.env.LEADS_LOCAL_DIR = testDir;

  let passed = 0;
  let total = 0;
  function check(name, condition) {
    total++;
    if (!condition) throw new Error(`Assertion failed: ${name}`);
    passed++;
    console.log(`[PASS] ${name}`);
  }

  try {
    // 1. Method guard
    {
      const res = await mockRequest({ method: 'GET' });
      check('GET returns HTTP 405', res.statusCode === 405);
      check('Allow header set to POST', res.headers['allow'] === 'POST');
    }

    // 2. Fail-closed checks in unset / empty / production / staging
    for (const [label, envCfg] of [
      ['unset', { n: undefined, v: undefined }],
      ['empty', { n: '   ', v: undefined }],
      ['prod_node', { n: 'production', v: undefined }],
      ['prod_vercel', { n: undefined, v: 'production' }],
      ['staging', { n: 'staging', v: undefined }]
    ]) {
      if (envCfg.n === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = envCfg.n;
      if (envCfg.v === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = envCfg.v;
      delete process.env.STRIPE_WEBHOOK_SECRET;
      const res = await mockRequest({ method: 'POST' }, { id: `evt_${label}`, type: 'invoice.paid' });
      check(`${label} env fails closed with 400`, res.statusCode === 400 && String(res.body).includes('Verification required (failing closed)'));
    }

    // 3. Malformed payloads in test env
    process.env.NODE_ENV = 'test';
    delete process.env.VERCEL_ENV;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    {
      const rNoType = await mockRequest({ method: 'POST' }, { id: 'evt_no_type' });
      check('Missing type returns 400', rNoType.statusCode === 400 && String(rNoType.body).includes("missing or invalid 'type'"));
      const rArray = await mockRequest({ method: 'POST' }, [1, 2, 3]);
      check('Array payload returns 400', rArray.statusCode === 400 && String(rArray.body).includes('expected a JSON object'));
    }

    // 4. Signed Production Lifecycle Events (Checkout, Invoice Paid, Dunning Failed, Churn Deleted, Idempotent Replay)
    process.env.NODE_ENV = 'production';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_series_c_bundle';
    const secret = process.env.STRIPE_WEBHOOK_SECRET;

    // 4a. checkout.session.completed (Series C + Law T1.32 frozen DID protection)
    const evtCheckout = {
      id: `evt_checkout_${Date.now()}`,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_live_plumb_901',
          customer: 'cus_plumb_901',
          subscription: 'sub_plumb_901',
          metadata: {
            series: 'Series_C',
            trade: 'plumbing',
            tier: 'standard_249',
            businessName: 'Brazos Valley Plumbing',
            escalationPhone: '+1-979-555-0199',
            serviceZips: '77801,77802',
            assignedDid: '+1-754-334-2877' // Attempting to hijack demo line MUST be blocked
          }
        }
      }
    };
    const rawCheckout = JSON.stringify(evtCheckout);
    const resCheckout = await mockRequest({
      method: 'POST',
      headers: { 'stripe-signature': signStripeBody(rawCheckout, secret) }
    }, rawCheckout);
    const parsedCheckout = JSON.parse(resCheckout.body);
    check('Signed Series C checkout returns 200', resCheckout.statusCode === 200 && parsedCheckout.success === true);
    check('Law T1.32 blocks reusing +17543342877 demo DID', parsedCheckout.result.didViolationBlocked === true);

    // 4b. Duplicate replay is idempotent
    const resReplay = await mockRequest({
      method: 'POST',
      headers: { 'stripe-signature': signStripeBody(rawCheckout, secret) }
    }, rawCheckout);
    check('Duplicate event.id short-circuits idempotently', JSON.parse(resReplay.body).duplicate === true);

    // 4c. invoice.paid
    const evtPaid = {
      id: `evt_paid_${Date.now()}`,
      type: 'invoice.paid',
      data: { object: { id: 'in_plumb_901', customer: 'cus_plumb_901', subscription: 'sub_plumb_901', amount_paid: 19900, currency: 'usd' } }
    };
    const rawPaid = JSON.stringify(evtPaid);
    const resPaid = await mockRequest({
      method: 'POST',
      headers: { 'stripe-signature': signStripeBody(rawPaid, secret) }
    }, rawPaid);
    check('Signed invoice.paid clears dunning', resPaid.statusCode === 200 && JSON.parse(resPaid.body).result.action === 'INVOICE_PAID_DUNNING_CLEARED');

    // 4d. invoice.payment_failed -> Gate 3 Dunning
    const evtFailed = {
      id: `evt_failed_${Date.now()}`,
      type: 'invoice.payment_failed',
      data: { object: { id: 'in_plumb_902', customer: 'cus_plumb_901', amount_due: 19900, metadata: { daysPastDue: '7', businessName: 'Brazos Valley Plumbing' } } }
    };
    const rawFailed = JSON.stringify(evtFailed);
    const resFailed = await mockRequest({
      method: 'POST',
      headers: { 'stripe-signature': signStripeBody(rawFailed, secret) }
    }, rawFailed);
    const parsedFailed = JSON.parse(resFailed.body);
    check('Signed invoice.payment_failed stages Day-7 Gate-3 dunning', resFailed.statusCode === 200 && parsedFailed.result.dunning.stage === 'DUNNING_DAY_7_PAUSE_WARNING' && parsedFailed.result.dunning.gateStatus === 'DRAFT_ONLY_GATE_3_HOLD');

    // 4e. customer.subscription.deleted -> Churn Recovery
    const evtSubDel = {
      id: `evt_subdel_${Date.now()}`,
      type: 'customer.subscription.deleted',
      data: { object: { id: 'sub_plumb_901', customer: 'cus_plumb_901', status: 'canceled' } }
    };
    const rawSubDel = JSON.stringify(evtSubDel);
    const resSubDel = await mockRequest({
      method: 'POST',
      headers: { 'stripe-signature': signStripeBody(rawSubDel, secret) }
    }, rawSubDel);
    check('Signed customer.subscription.deleted stages churn recovery', resSubDel.statusCode === 200 && JSON.parse(resSubDel.body).result.action === 'CHURN_RECOVERY_STAGED');

    console.log(`\n=== ALL ${passed}/${total} ASSERTIONS PASSED ===`);
  } finally {
    if (originalNodeEnv !== undefined) process.env.NODE_ENV = originalNodeEnv; else delete process.env.NODE_ENV;
    if (originalVercelEnv !== undefined) process.env.VERCEL_ENV = originalVercelEnv; else delete process.env.VERCEL_ENV;
    if (originalSecret !== undefined) process.env.STRIPE_WEBHOOK_SECRET = originalSecret; else delete process.env.STRIPE_WEBHOOK_SECRET;
    if (originalLeadsDir !== undefined) process.env.LEADS_LOCAL_DIR = originalLeadsDir; else delete process.env.LEADS_LOCAL_DIR;
  }
}

if (require.main === module || process.argv.includes('--self-test')) {
  runTests().then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1); });
}
