'use strict';
/*
 * Local, network-free self-test for lib/stripe_webhook.js. Drives verifySignature() the same way
 * api/webhook.js does, using signPayload() to build fixtures the same way Stripe's real signer
 * would (not hand-typed hex).
 */

const assert = require('assert');
const http = require('http');
const W = require('./lib/stripe_webhook');
const handler = require('./api/webhook');

const SECRET = 'whsec_test_' + 'f'.repeat(24);
const payload = JSON.stringify({ id: 'evt_test_1', type: 'checkout.session.completed', data: {} });
const now = Math.floor(Date.now() / 1000);

let passed = 0;
function check(name, cond) {
  assert.ok(cond, name);
  passed++;
  console.log('PASS', name);
}

// 1. Valid signature accepted.
const goodHeader = W.signPayload({ payload, secret: SECRET, tSeconds: now });
check('valid signature accepted', W.verifySignature({ payload, sigHeader: goodHeader, secret: SECRET }).ok === true);

// 2. Tampered payload rejected (signature no longer matches the body actually received).
const tamperedPayload = payload.replace('checkout.session.completed', 'payout.paid');
const r2 = W.verifySignature({ payload: tamperedPayload, sigHeader: goodHeader, secret: SECRET });
check('tampered payload rejected', r2.ok === false && r2.reason === 'signature_mismatch');

// 3. Wrong secret rejected.
const r3 = W.verifySignature({ payload, sigHeader: goodHeader, secret: 'whsec_wrong' });
check('wrong secret rejected', r3.ok === false && r3.reason === 'signature_mismatch');

// 4. Expired timestamp rejected (signed 10 minutes ago, default tolerance 300s).
const oldHeader = W.signPayload({ payload, secret: SECRET, tSeconds: now - 600 });
const r4 = W.verifySignature({ payload, sigHeader: oldHeader, secret: SECRET });
check('expired timestamp rejected', r4.ok === false && r4.reason === 'timestamp_too_old');

// 5. Missing header rejected.
const r5 = W.verifySignature({ payload, sigHeader: undefined, secret: SECRET });
check('missing header rejected', r5.ok === false && r5.reason === 'missing_signature_header');

// 6. Missing secret rejected (server misconfiguration must fail closed).
const r6 = W.verifySignature({ payload, sigHeader: goodHeader, secret: '' });
check('missing secret rejected', r6.ok === false && r6.reason === 'no_secret_configured');

// 7. End-to-end through the actual HTTP handler (real bytes over a real socket, not a mock req).
async function e2e() {
  process.env.STRIPE_WEBHOOK_SECRET = SECRET;
  const server = http.createServer((req, res) => handler(req, res));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  function post(body, sig) {
    return new Promise((resolve, reject) => {
      const req = http.request(
        { host: '127.0.0.1', port, method: 'POST', path: '/api/webhook', headers: { 'stripe-signature': sig } },
        (res) => {
          let data = '';
          res.on('data', (c) => (data += c));
          res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(data) }));
        }
      );
      req.on('error', reject);
      req.end(body);
    });
  }

  const okRes = await post(payload, goodHeader);
  check('handler: valid event -> 200 received', okRes.status === 200 && okRes.body.received === true);

  const badHeader = W.signPayload({ payload: 'different body', secret: SECRET, tSeconds: now });
  const badRes = await post(payload, badHeader);
  check('handler: mismatched signature -> 400', badRes.status === 400 && badRes.body.error === 'invalid_signature');

  server.close();
}

e2e().then(() => {
  console.log(`\n${passed}/8 assertions passed`);
  if (passed !== 8) process.exit(1);
}).catch((e) => {
  console.error('FAIL', e);
  process.exit(1);
});
