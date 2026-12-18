'use strict';
/**
 * webhook_stripe_module.test.js
 * =============================
 * Verifies the serverless Stripe webhook is a loadable CommonJS module that
 * answers a wrong method with 405 and fails closed in production without a signature.
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { Readable } = require('node:stream');

const HANDLER_PATH = path.join(__dirname, '..', 'api', 'webhook-stripe.js');
const TRIGGER_PATH = path.resolve(__dirname, '..', '..', 'config', 'sms_intake_trigger.js');

// Remove Twilio/Stripe env so the module must load without them
const CLEARED_ENV = ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'];

function withEnv(overrides, fn) {
  const saved = {};
  for (const key of [...CLEARED_ENV, 'NODE_ENV', 'VERCEL_ENV']) saved[key] = process.env[key];
  for (const key of CLEARED_ENV) delete process.env[key];
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
}

function loadHandler() {
  delete require.cache[require.resolve(HANDLER_PATH)];
  return require(HANDLER_PATH);
}

function mockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    end(body) { this.body = body; this.finished = true; return this; },
    send(body) { this.body = body; this.finished = true; return this; },
    json(body) { this.body = JSON.stringify(body); this.finished = true; return this; },
  };
  return res;
}

function mockReq(method, headers = {}, body = '') {
  const req = Readable.from(body ? [Buffer.from(body)] : []);
  req.method = method;
  req.headers = headers;
  return req;
}

test('require() succeeds with Twilio/Stripe env unset and exports bodyParser:false', async () => {
  await withEnv({}, () => {
    const handler = loadHandler();
    assert.equal(typeof handler, 'function');
    assert.equal(handler.config.api.bodyParser, false);
  });
});

test('GET returns 405 with Allow: POST', async () => {
  await withEnv({}, async () => {
    const handler = loadHandler();
    const res = mockRes();
    await handler(mockReq('GET'), res);
    assert.equal(res.statusCode, 405);
    assert.equal(res.headers['allow'], 'POST');
  });
});

test('production with missing stripe-signature returns 400 and does not load sms_intake_trigger', async () => {
  await withEnv({ NODE_ENV: 'production', VERCEL_ENV: 'production' }, async () => {
    const handler = loadHandler();
    delete require.cache[TRIGGER_PATH];
    const res = mockRes();
    await handler(mockReq('POST', {}, '{"id":"evt_test"}'), res);
    assert.equal(res.statusCode, 400);
    assert.equal(require.cache[TRIGGER_PATH], undefined, 'sms_intake_trigger.js must not be loaded');
  });
});
