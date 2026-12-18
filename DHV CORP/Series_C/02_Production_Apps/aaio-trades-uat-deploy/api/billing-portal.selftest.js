#!/usr/bin/env node
'use strict';

const assert = require('assert');
const { EventEmitter } = require('events');
const handler = require('./billing-portal');

function invoke(options = {}, body = undefined, extra = {}) {
  const req = new EventEmitter();
  req.method = options.method || 'POST';
  req.headers = options.headers || {};
  req.__testPortalFactory = extra.portalFactory;

  const res = {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    end(d) { this.body = d ? JSON.parse(d) : null; }
  };

  const p = handler(req, res);
  process.nextTick(() => {
    if (body !== undefined) {
      req.emit('data', Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)));
    }
    req.emit('end');
  });
  return p.then(() => res);
}

async function runTests() {
  const origKey = process.env.STRIPE_SECRET_KEY;
  try {
    // 1. GET rejected with 405
    const r405 = await invoke({ method: 'GET' });
    assert.strictEqual(r405.statusCode, 405);

    // 2. Invalid customerId rejected with 400
    const r400 = await invoke({ method: 'POST' }, { customerId: 'bad_id' });
    assert.strictEqual(r400.statusCode, 400);
    assert.strictEqual(r400.body.error, 'invalid_customer_id');

    // 3. Missing Stripe key fails closed with 503
    delete process.env.STRIPE_SECRET_KEY;
    const r503 = await invoke({ method: 'POST' }, { customerId: 'cus_test123456' });
    assert.strictEqual(r503.statusCode, 503);
    assert.strictEqual(r503.body.error, 'stripe_key_not_configured');

    // 4. Valid customerId + injected portal factory returns 200 URL
    process.env.STRIPE_SECRET_KEY = 'sk_test_' + 'a'.repeat(24);
    const r200 = await invoke(
      { method: 'POST' },
      { customerId: 'cus_test123456', returnUrl: 'https://aaio-trades-uat-deploy.vercel.app/onboarding' },
      {
        portalFactory: async (_k, cid, ret) => ({
          id: 'bps_test_01',
          url: `https://billing.stripe.com/session/${cid}?return=${encodeURIComponent(ret)}`
        })
      }
    );
    assert.strictEqual(r200.statusCode, 200);
    assert.strictEqual(r200.body.ok, true);
    assert.ok(r200.body.url.includes('billing.stripe.com/session/cus_test123456'));

    console.log('[PASS] billing-portal.selftest.js verified (4/4 assertions passed).');
  } finally {
    if (origKey !== undefined) process.env.STRIPE_SECRET_KEY = origKey;
    else delete process.env.STRIPE_SECRET_KEY;
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
