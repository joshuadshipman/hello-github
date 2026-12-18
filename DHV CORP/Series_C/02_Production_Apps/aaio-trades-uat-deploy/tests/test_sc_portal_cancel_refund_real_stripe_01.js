'use strict';
/**
 * SC-PORTAL-CANCEL-REFUND-REAL-STRIPE-01
 * Verifies api/portal-billing-action.js (token gate, real cancel_at_period_end through an
 * injected Stripe client, refund REQUEST ticket only) and the portal HTML: no fake success
 * text, and the agentangel-io mirror is byte-identical. No network: Stripe is stubbed.
 */

const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const { createPortalBillingActionHandler } = require(path.join(ROOT, 'api', 'portal-billing-action.js'));
const A = require(path.join(ROOT, 'api', '_lib', 'portal_auth.js'));

const SECRET = 'test_portal_secret_0123456789abcdef';
const CUS = 'cus_TradesDemoShop01';
const SUB = 'sub_TestSubscription01';
const STRIPE_KEY = 'sk_test_' + 'a'.repeat(30);
const NOW = 1_800_000_000_000;

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    end(s) { this.body = s; return s; }
  };
}

async function call(handler, body, token) {
  const res = mockRes();
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  await handler({ method: 'POST', body, headers }, res);
  return { status: res.statusCode, json: JSON.parse(res.body) };
}

function stripeStub(behavior = {}) {
  const calls = [];
  const fn = async (key, method, pathname, params) => {
    calls.push({ key, method, pathname, params });
    if (behavior.throws) throw Object.assign(new Error('stripe_http_500'), { code: 'stripe_failed', status: 500 });
    if (method === 'GET') {
      return { object: 'list', data: behavior.noSub ? [] : [{ id: SUB, status: 'active' }] };
    }
    return { id: pathname.split('/').pop(), cancel_at_period_end: behavior.cancelFlag === undefined ? true : behavior.cancelFlag };
  };
  return { fn, calls };
}

function makeHandler(opts = {}) {
  const stripe = stripeStub(opts.stripe);
  const writes = [];
  const handler = createPortalBillingActionHandler({
    env: { PORTAL_OTP_SECRET: SECRET, STRIPE_SECRET_KEY: opts.noKey ? '' : STRIPE_KEY },
    now: () => NOW,
    stripeRequest: stripe.fn,
    saveRecord: opts.storeFails
      ? async () => { throw new Error('store_unconfigured'); }
      : async (key, record) => { writes.push({ key, record }); return { stored: true }; }
  });
  return { handler, stripe, writes };
}

const token = () => A.signSessionToken(SECRET, CUS, NOW);

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push(true);
    console.log(`PASS ${name}`);
  } catch (err) {
    results.push(false);
    console.log(`FAIL ${name} :: ${err && err.message ? err.message : err}`);
  }
}

const ROOT_HTML = path.join(ROOT, 'onboarding_portal.html');
const MIRROR_HTML = path.join(ROOT, '..', 'agentangel-io', 'onboarding_portal.html');

(async () => {
  await test('no token returns 401 and Stripe is never called', async () => {
    const { handler, stripe } = makeHandler();
    const r = await call(handler, { action: 'cancel_at_period_end' }, null);
    assert.equal(r.status, 401);
    assert.equal(stripe.calls.length, 0);
  });

  await test('expired token returns 401', async () => {
    const { handler, stripe } = makeHandler();
    const old = A.signSessionToken(SECRET, CUS, NOW - 60 * 60 * 1000);
    const r = await call(handler, { action: 'cancel_at_period_end' }, old);
    assert.equal(r.status, 401);
    assert.equal(stripe.calls.length, 0);
  });

  await test('cancel: Stripe ok returns subscriptionId and cancelAtPeriodEnd true', async () => {
    const { handler, stripe } = makeHandler();
    const r = await call(handler, { action: 'cancel_at_period_end' }, token());
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { ok: true, subscriptionId: SUB, cancelAtPeriodEnd: true });
    const post = stripe.calls.find((c) => c.method === 'POST');
    assert.ok(post, 'subscriptions.update must be called');
    assert.equal(post.pathname, `subscriptions/${SUB}`);
    assert.equal(post.params.cancel_at_period_end, 'true');
    assert.equal(post.key, STRIPE_KEY);
  });

  await test('cancel: Stripe failure returns 502 and no success fields', async () => {
    const { handler } = makeHandler({ stripe: { throws: true } });
    const r = await call(handler, { action: 'cancel_at_period_end' }, token());
    assert.equal(r.status, 502);
    assert.equal(r.json.ok, false);
    assert.equal(r.json.subscriptionId, undefined);
  });

  await test('cancel: Stripe not confirming cancel_at_period_end returns 502', async () => {
    const { handler } = makeHandler({ stripe: { cancelFlag: false } });
    const r = await call(handler, { action: 'cancel_at_period_end' }, token());
    assert.equal(r.status, 502);
    assert.equal(r.json.ok, false);
  });

  await test('cancel: missing STRIPE_SECRET_KEY returns 502 and Stripe is not called', async () => {
    const { handler, stripe } = makeHandler({ noKey: true });
    const r = await call(handler, { action: 'cancel_at_period_end' }, token());
    assert.equal(r.status, 502);
    assert.equal(stripe.calls.length, 0);
  });

  await test('cancel: no active subscription returns 404, no success', async () => {
    const { handler } = makeHandler({ stripe: { noSub: true } });
    const r = await call(handler, { action: 'cancel_at_period_end' }, token());
    assert.equal(r.status, 404);
    assert.equal(r.json.ok, false);
  });

  await test('refund: returns a request ticket and never calls Stripe refunds', async () => {
    const { handler, stripe, writes } = makeHandler();
    const r = await call(handler, { action: 'guarantee_30d_refund' }, token());
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.match(r.json.ticketId, /^RRQ-[0-9A-F]{12}$/);
    assert.equal(r.json.status, 'refund_request_received');
    assert.equal(writes.length, 1);
    assert.equal(writes[0].record.moneyMoved, false);
    assert.equal(stripe.calls.length, 0, 'no Stripe call of any kind for refund requests');
    assert.ok(!stripe.calls.some((c) => /refund/i.test(c.pathname)), 'refunds endpoint must never be called');
  });

  await test('refund: ticket store failure returns 502 with no ticketId', async () => {
    const { handler, stripe } = makeHandler({ storeFails: true });
    const r = await call(handler, { action: 'guarantee_30d_refund' }, token());
    assert.equal(r.status, 502);
    assert.equal(r.json.ticketId, undefined);
    assert.equal(stripe.calls.length, 0);
  });

  await test('unknown action returns 400', async () => {
    const { handler, stripe } = makeHandler();
    const r = await call(handler, { action: 'issue_refund' }, token());
    assert.equal(r.status, 400);
    assert.equal(stripe.calls.length, 0);
  });

  await test('portal HTML has no fake success strings or client-side /api/lead billing fakes', async () => {
    const html = fs.readFileSync(ROOT_HTML, 'utf8');
    for (const fake of ['OTP Verified (', 'Saved Live Container Receipt', 'endpoint verified', "fetch('/api/lead'", 'Dial *73', 'Auto-renewal disabled (cancel_at_period_end=true)']) {
      assert.ok(!html.includes(fake), `fake string still present: ${fake}`);
    }
    assert.ok(html.includes("fetch('/api/portal-billing-action'") || html.includes("portalPost('/api/portal-billing-action'"), 'billing action must call the server route');
  });

  await test('agentangel-io mirror is byte-identical to the Aaio portal HTML', async () => {
    const a = fs.readFileSync(ROOT_HTML);
    const b = fs.readFileSync(MIRROR_HTML);
    assert.ok(a.equals(b), 'HTML mirrors differ');
  });

  const passed = results.filter(Boolean).length;
  const failed = results.length - passed;
  console.log(`SUMMARY ${passed} passed, ${failed} failed`);
  process.exitCode = failed === 0 ? 0 : 1;
})();
