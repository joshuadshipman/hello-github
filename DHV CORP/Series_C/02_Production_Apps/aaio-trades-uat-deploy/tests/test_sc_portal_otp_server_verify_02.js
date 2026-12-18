'use strict';
/**
 * SC-PORTAL-OTP-SERVER-VERIFY-02
 * Verifies api/portal-otp.js: server-side code issuance, HMAC storage, 5-minute TTL,
 * 5-attempt lockout, signed 30-minute session tokens, and 503 when SMS is not configured.
 * No network: SMS delivery and the clock are injected. Exits non-zero on any failure.
 */

const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const { createPortalOtpHandler } = require(path.join(ROOT, 'api', 'portal-otp.js'));
const A = require(path.join(ROOT, 'api', '_lib', 'portal_auth.js'));

const SECRET = 'test_portal_secret_0123456789abcdef';
const SMS_ENV = {
  PORTAL_OTP_SECRET: SECRET,
  TWILIO_ACCOUNT_SID: 'ACtestsid000000000000000000000000',
  TWILIO_AUTH_TOKEN: 'testtoken',
  TWILIO_FROM_NUMBER: '+15550001111'
};
const CUS = 'cus_TradesDemoShop01';

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    end(s) { this.body = s; return s; }
  };
}

function call(handler, body, method = 'POST') {
  const res = mockRes();
  return Promise.resolve(handler({ method, body, headers: {} }, res)).then(() => ({
    status: res.statusCode,
    json: JSON.parse(res.body)
  }));
}

function makeHarness(opts = {}) {
  let clock = 1_800_000_000_000;
  const sent = [];
  const handler = createPortalOtpHandler({
    env: opts.env || SMS_ENV,
    now: () => clock,
    randomCode: () => '123456',
    challenges: new Map(),
    sendSms: opts.sendSms || (async (to, body) => { sent.push({ to, body }); return true; })
  });
  return {
    handler,
    sent,
    advance(ms) { clock += ms; },
    send: () => call(handler, { action: 'send', customerId: CUS, phone: '(555) 010-0144' }),
    verify: (code) => call(handler, { action: 'verify', customerId: CUS, code })
  };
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
  await test('send without Twilio env returns 503 sms_unconfigured and sends nothing', async () => {
    const sent = [];
    const h = makeHarness({ env: { PORTAL_OTP_SECRET: SECRET }, sendSms: async (t, b) => { sent.push(t); return true; } });
    const r = await h.send();
    assert.equal(r.status, 503);
    assert.equal(r.json.error, 'sms_unconfigured');
    assert.equal(sent.length, 0);
  });

  await test('send rejects AgentAngel AI line as the destination phone', async () => {
    const h = makeHarness();
    const r = await call(h.handler, { action: 'send', customerId: CUS, phone: '+1 (972) 309-9156' });
    assert.equal(r.status, 400);
    assert.equal(r.json.error, 'phone_is_agentangel_line');
    assert.equal(h.sent.length, 0);
  });

  await test('send with valid config delivers a 6-digit code and never echoes it', async () => {
    const h = makeHarness();
    const r = await h.send();
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.equal(h.sent.length, 1);
    assert.equal(h.sent[0].to, '+15550100144');
    assert.match(h.sent[0].body, /123456/);
    assert.ok(!JSON.stringify(r.json).includes('123456'), 'response must not contain the code');
  });

  await test('wrong OTP returns 401 invalid_code', async () => {
    const h = makeHarness();
    await h.send();
    const r = await h.verify('000000');
    assert.equal(r.status, 401);
    assert.equal(r.json.error, 'invalid_code');
    assert.equal(r.json.token, undefined);
  });

  await test('correct OTP returns a signed 30-minute session token', async () => {
    const h = makeHarness();
    await h.send();
    const r = await h.verify('123456');
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.equal(typeof r.json.token, 'string');
    const payload = A.verifySessionToken(SECRET, r.json.token, 1_800_000_000_000);
    assert.ok(payload, 'token must verify with the server secret');
    assert.equal(payload.sub, CUS);
    assert.equal(r.json.expiresInSeconds, 1800);
  });

  await test('session token is rejected after 30 minutes', async () => {
    const h = makeHarness();
    await h.send();
    const r = await h.verify('123456');
    const issuedAt = 1_800_000_000_000;
    assert.ok(A.verifySessionToken(SECRET, r.json.token, issuedAt + 29 * 60 * 1000));
    assert.equal(A.verifySessionToken(SECRET, r.json.token, issuedAt + 31 * 60 * 1000), null);
  });

  await test('expired OTP (after 5 minutes) returns 401 otp_expired', async () => {
    const h = makeHarness();
    await h.send();
    h.advance(5 * 60 * 1000 + 1);
    const r = await h.verify('123456');
    assert.equal(r.status, 401);
    assert.equal(r.json.error, 'otp_expired');
  });

  await test('five wrong attempts lock out with 429, even for the correct code', async () => {
    const h = makeHarness();
    await h.send();
    for (let i = 1; i <= 4; i += 1) {
      const r = await h.verify('000000');
      assert.equal(r.status, 401, `attempt ${i} should be 401`);
    }
    const fifth = await h.verify('000000');
    assert.equal(fifth.status, 429, 'fifth wrong attempt must be 429');
    assert.equal(fifth.json.error, 'too_many_attempts');
    const correct = await h.verify('123456');
    assert.equal(correct.status, 429, 'correct code after lockout must still be 429');
    assert.equal(correct.json.token, undefined);
  });

  await test('malformed code is rejected with 400 and no token', async () => {
    const h = makeHarness();
    await h.send();
    const r = await h.verify('12ab');
    assert.equal(r.status, 400);
    assert.equal(r.json.token, undefined);
  });

  await test('verify without an active challenge returns 401', async () => {
    const h = makeHarness();
    const r = await h.verify('123456');
    assert.equal(r.status, 401);
    assert.equal(r.json.error, 'no_active_challenge');
  });

  await test('SMS provider failure returns 502 and no challenge is left usable', async () => {
    const h = makeHarness({ sendSms: async () => { throw new Error('twilio down'); } });
    const r = await h.send();
    assert.equal(r.status, 502);
    assert.equal(r.json.ok, false);
    const v = await h.verify('123456');
    assert.equal(v.status, 401);
  });

  await test('invalid customer id is rejected with 400', async () => {
    const h = makeHarness();
    const r = await call(h.handler, { action: 'send', customerId: 'bad id', phone: '+15550100144' });
    assert.equal(r.status, 400);
    assert.equal(r.json.error, 'invalid_customer_id');
  });

  const passed = results.filter(Boolean).length;
  const failed = results.length - passed;
  console.log(`SUMMARY ${passed} passed, ${failed} failed`);
  process.exitCode = failed === 0 ? 0 : 1;
})();
