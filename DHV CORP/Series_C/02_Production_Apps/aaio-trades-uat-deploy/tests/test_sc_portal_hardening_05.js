'use strict';
/**
 * SC-PORTAL-HARDENING-05
 * 1. OTP send ignores any body phone; the destination is the tenant's bound owner phone.
 *    Unknown tenant or unbound owner phone sends nothing.
 * 2. OTP challenge state is a shared store: two handler instances on one store keep the lockout.
 * 3. billing-portal requires a valid portal session Bearer token (no token -> 401).
 * 4. The onboarding portal call log shows no rows unless an authenticated server response supplies them.
 * No network: SMS, Stripe and fetch are stubbed. Exits non-zero on any failure.
 */

const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { EventEmitter } = require('events');

const ROOT = path.join(__dirname, '..');
const { createPortalOtpHandler } = require(path.join(ROOT, 'api', 'portal-otp.js'));
const billingHandler = require(path.join(ROOT, 'api', 'billing-portal.js'));
const A = require(path.join(ROOT, 'api', '_lib', 'portal_auth.js'));

const SECRET = 'test_portal_secret_0123456789abcdef';
const SMS_ENV = {
  PORTAL_OTP_SECRET: SECRET,
  TWILIO_ACCOUNT_SID: 'ACtestsid000000000000000000000000',
  TWILIO_AUTH_TOKEN: 'testtoken',
  TWILIO_FROM_NUMBER: '+15550001111'
};
const CUS = 'cus_TradesDemoShop01';
const OWNER = '+15550100144';
const NOW = 1_800_000_000_000;

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    end(s) { this.body = s; return s; }
  };
}

async function call(handler, body, headers = {}, method = 'POST') {
  const res = mockRes();
  await handler({ method, body, headers }, res);
  return { status: res.statusCode, json: JSON.parse(res.body) };
}

/** Shared async store: one object handed to several handler instances. */
function makeSharedStore() {
  const data = new Map();
  return {
    get: async (k) => (data.has(k) ? JSON.parse(data.get(k)) : null),
    set: async (k, v) => { data.set(k, JSON.stringify(v)); return true; },
    delete: async (k) => { data.delete(k); return true; }
  };
}

function otpInstance({ store, tenant, sent, clock }) {
  return createPortalOtpHandler({
    env: SMS_ENV,
    now: () => clock.t,
    randomCode: () => '123456',
    challengeStore: store,
    getTenantOwner: async (id) => (tenant === undefined ? { ownerPhone: OWNER } : tenant),
    sendSms: async (to) => { sent.push(to); return true; }
  });
}

/** Loads the onboarding portal script into a VM with a stub DOM and fetch. */
function loadPortalScript(fetchImpl) {
  const html = fs.readFileSync(path.join(ROOT, 'onboarding_portal.html'), 'utf8');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const code = scripts.find((s) => s.includes('loadPortalCallLog'));
  assert.ok(code, 'onboarding_portal.html must contain the call-log script');

  class StubEl {
    constructor(id) { this.id = id || ''; this.children = []; this._text = ''; this.className = ''; this.style = {}; this.value = ''; this.options = []; this.dataset = {}; }
    get textContent() { return this._text; }
    set textContent(v) { this.children = []; this._text = String(v); }
    appendChild(c) { this.children.push(c); this._text = ''; return c; }
    setAttribute() {} getAttribute() { return null; } addEventListener() {} removeEventListener() {}
    querySelector() { return null; } querySelectorAll() { return []; } hasAttribute() { return false; } removeAttribute() {}
    getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 }; }
    get classList() { return { add() {}, remove() {}, toggle() {}, contains() { return false; } }; }
    get disabled() { return false; } set disabled(_) {}
    get checked() { return false; } set checked(_) {}
  }
  const elements = new Map();
  const byId = (id) => {
    if (!elements.has(id)) elements.set(id, new StubEl(id));
    return elements.get(id);
  };
  const document = {
    getElementById: byId,
    createElement: (tag) => { const el = new StubEl(''); el.tagName = tag; return el; },
    querySelectorAll: () => [],
    querySelector: () => null,
    body: new StubEl('body'),
    documentElement: new StubEl('html'),
    addEventListener() {}
  };
  const sandbox = {
    document,
    window: { location: { href: 'https://example.test/onboarding' }, addEventListener() {} },
    fetch: fetchImpl,
    console,
    setTimeout,
    clearTimeout,
    URL,
    URLSearchParams
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return { ctx: sandbox, byId: (id) => byId(id) };
}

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

(async () => {
  await test('OTP send ignores a phone supplied in the request body', async () => {
    const sent = [];
    const h = otpInstance({ store: makeSharedStore(), sent, clock: { t: NOW } });
    const r = await call(h, { action: 'send', customerId: CUS, phone: '+15550199999' });
    assert.equal(r.status, 200);
    assert.deepEqual(sent, [OWNER], 'SMS must go to the tenant owner phone, not the body phone');
  });

  await test('OTP send for an unknown tenant returns 404 and sends nothing', async () => {
    const sent = [];
    const h = otpInstance({ store: makeSharedStore(), sent, clock: { t: NOW }, tenant: null });
    const r = await call(h, { action: 'send', customerId: CUS, phone: OWNER });
    assert.equal(r.status, 404);
    assert.equal(r.json.error, 'tenant_not_found');
    assert.equal(sent.length, 0);
  });

  await test('OTP send for a tenant with no owner phone returns 409 and sends nothing', async () => {
    const sent = [];
    const h = otpInstance({ store: makeSharedStore(), sent, clock: { t: NOW }, tenant: { ownerPhone: '' } });
    const r = await call(h, { action: 'send', customerId: CUS });
    assert.equal(r.status, 409);
    assert.equal(r.json.error, 'owner_phone_unbound');
    assert.equal(sent.length, 0);
  });

  await test('two handler instances on one shared store keep the 5-attempt lockout', async () => {
    const store = makeSharedStore();
    const sentA = [];
    const sentB = [];
    const clock = { t: NOW };
    const a = otpInstance({ store, sent: sentA, clock });
    const b = otpInstance({ store, sent: sentB, clock });
    await call(a, { action: 'send', customerId: CUS });
    for (let i = 0; i < 3; i += 1) {
      const r = await call(a, { action: 'verify', customerId: CUS, code: '000000' });
      assert.equal(r.status, 401);
    }
    const r4 = await call(b, { action: 'verify', customerId: CUS, code: '000000' });
    assert.equal(r4.status, 401, 'fourth wrong attempt on the second instance is still 401');
    const r5 = await call(b, { action: 'verify', customerId: CUS, code: '000000' });
    assert.equal(r5.status, 429, 'fifth wrong attempt on the second instance locks out');
    const correct = await call(a, { action: 'verify', customerId: CUS, code: '123456' });
    assert.equal(correct.status, 429, 'correct code on the first instance is still locked');
    assert.equal(correct.json.token, undefined);
  });

  await test('OTP challenge expiry holds across instances on the shared store', async () => {
    const store = makeSharedStore();
    const clock = { t: NOW };
    const a = otpInstance({ store, sent: [], clock });
    const b = otpInstance({ store, sent: [], clock });
    await call(a, { action: 'send', customerId: CUS });
    clock.t += 5 * 60 * 1000 + 1;
    const r = await call(b, { action: 'verify', customerId: CUS, code: '123456' });
    assert.equal(r.status, 401);
    assert.equal(r.json.error, 'otp_expired');
  });

  await test('billing-portal with no Bearer token returns 401 and never reaches Stripe', async () => {
    process.env.PORTAL_OTP_SECRET = SECRET;
    process.env.STRIPE_SECRET_KEY = 'sk_test_' + 'a'.repeat(30);
    let stripeCalls = 0;
    const req = new EventEmitter();
    req.method = 'POST';
    req.headers = {};
    req.__testPortalFactory = async () => { stripeCalls += 1; return { id: 'x', url: 'https://billing.stripe.com/x' }; };
    const res = mockRes();
    const p = billingHandler(req, res);
    process.nextTick(() => {
      req.emit('data', Buffer.from(JSON.stringify({ customerId: CUS })));
      req.emit('end');
    });
    await p;
    assert.equal(res.statusCode, 401);
    assert.equal(JSON.parse(res.body).error, 'unauthorized');
    assert.equal(stripeCalls, 0);
  });

  await test('billing-portal rejects a token for a different customer (403)', async () => {
    const token = A.signSessionToken(SECRET, CUS, Date.now());
    const req = new EventEmitter();
    req.method = 'POST';
    req.headers = { authorization: `Bearer ${token}` };
    req.__testPortalFactory = async () => ({ id: 'x', url: 'https://billing.stripe.com/x' });
    const res = mockRes();
    const p = billingHandler(req, res);
    process.nextTick(() => {
      req.emit('data', Buffer.from(JSON.stringify({ customerId: 'cus_SomeoneElse99' })));
      req.emit('end');
    });
    await p;
    assert.equal(res.statusCode, 403);
    assert.equal(JSON.parse(res.body).error, 'customer_mismatch');
  });

  await test('call log shows no rows when fetch rejects (no server response)', async () => {
    const { ctx, byId } = loadPortalScript(async () => { throw new Error('network blocked'); });
    await ctx.loadPortalCallLog('tok');
    const box = byId('portal-call-log');
    assert.equal(box.children.filter((c) => c.className === 'call-log-item').length, 0);
    assert.equal(box.children.length, 1);
    assert.equal(box.children[0].textContent, 'No calls yet.');
  });

  await test('call log shows no rows on a non-OK or empty server response', async () => {
    for (const resp of [
      { ok: false, status: 404, json: async () => ({}) },
      { ok: true, status: 200, json: async () => ({ ok: true, calls: [] }) },
      { ok: true, status: 200, json: async () => ({ invented: [{ title: 'Fake' }] }) }
    ]) {
      const { ctx, byId } = loadPortalScript(async () => resp);
      await ctx.loadPortalCallLog('tok');
      const box = byId('portal-call-log');
      assert.equal(box.children.filter((c) => c.className === 'call-log-item').length, 0);
      assert.equal(box.children[0].textContent, 'No calls yet.');
    }
  });

  await test('call log renders rows only from an authenticated server response (positive control)', async () => {
    const { ctx, byId } = loadPortalScript(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, calls: [{ title: 'Server call', summary: 'from server' }] })
    }));
    await ctx.loadPortalCallLog('tok');
    const rows = byId('portal-call-log').children.filter((c) => c.className === 'call-log-item');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].children[0].textContent, 'Server call');
  });

  const passed = results.filter(Boolean).length;
  const failed = results.length - passed;
  console.log(`SUMMARY ${passed} passed, ${failed} failed`);
  process.exitCode = failed === 0 ? 0 : 1;
})();
