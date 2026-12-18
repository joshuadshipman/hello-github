// api/signup.selftest.js — Verification test for Series C Trades Signup API
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const handler = require('./signup.js');

const testDir = path.resolve(__dirname, '../../../../data/_test_signupcap');
if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });
process.env.LEADS_LOCAL_DIR = testDir;
const origStripeKey = process.env.STRIPE_SECRET_KEY;
delete process.env.STRIPE_SECRET_KEY;

const server = http.createServer((req, res) => {
  handler(req, res).catch(err => {
    res.statusCode = 500;
    res.end(JSON.stringify({ ok: false, error: err.message }));
  });
});

function request(port, options, payload) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      port,
      path: '/api/signup',
      method: options.method || 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, options.headers || {})
    }, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let body;
        try { body = JSON.parse(data); } catch (_e) { body = data; }
        resolve({ status: res.statusCode, headers: res.headers, body });
      });
    });
    req.on('error', reject);
    if (payload !== undefined) {
      req.write(typeof payload === 'string' ? payload : JSON.stringify(payload));
    }
    req.end();
  });
}

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  console.log('--- Running Series C Trades Signup API tests on http://127.0.0.1:' + port + ' ---');

  try {
    // 1. Valid POST routes to Series C onboarding/subscription (never Series D digital link)
    const valid = {
      business: 'Apex Plumbing Pros',
      trade: 'plumbing',
      tier: 'standard_249',
      contact: 'John Doe',
      email: 'john@apexplumbing.com',
      phone: '+1 (940) 322-1100',
      serviceZips: ['76301', '76302'],
      webchatMode: 'signon_bonus_website',
      websiteUrl: '',
      diagnosticFeeUsd: 89,
      precallDossierId: 'DOSSIER-001',
      consent: {
        tosAccepted: true,
        b2bMsaAccepted: true,
        roscaAutoRenewAccepted: true,
        twoPartyRecordingAccepted: true
      },
      language: 'en',
      page: '/onboarding'
    };
    const res1 = await request(port, { method: 'POST' }, valid);
    assert.strictEqual(res1.status, 200);
    assert.strictEqual(res1.body.ok, true);
    assert.strictEqual(res1.body.series, 'Series_C');
    assert.strictEqual(res1.body.amountCents, 24900);
    assert.strictEqual(res1.body.trialDays, 14);
    assert.strictEqual(res1.body.webchatMode, 'signon_bonus_website');
    assert.strictEqual(res1.body.signOnBonusWebsite, true);
    assert.strictEqual(res1.body.diagnosticFeeUsd, 89);
    assert.ok(res1.body.checkout_url && res1.body.checkout_url.startsWith('/onboarding?'));
    assert.ok(!res1.body.checkout_url.includes('00w14pfwT91y58QfZF8IW3z'), 'Must never cross-wire to Series D SKU link');

    const saved = fs.readdirSync(testDir).filter(f => f.startsWith('signup_'));
    assert.ok(saved.length > 0, 'signup record must be persisted to disk');
    const readback = JSON.parse(fs.readFileSync(path.join(testDir, saved[saved.length - 1]), 'utf8'));
    assert.strictEqual(readback.business, 'Apex Plumbing Pros');
    assert.strictEqual(readback.trade, 'plumbing');
    assert.strictEqual(readback.tier, 'standard_249');
    assert.strictEqual(readback.webchatMode, 'signon_bonus_website');
    assert.strictEqual(readback.signOnBonusWebsite, true);
    assert.strictEqual(readback.diagnosticFeeUsd, 89);
    assert.strictEqual(readback.precallDossierId, 'DOSSIER-001');
    assert.deepStrictEqual(readback.serviceZips, ['76301', '76302']);

    // 2. Missing business
    const res2 = await request(port, { method: 'POST' }, { trade: 'plumbing', email: 'j@a.com' });
    assert.strictEqual(res2.status, 400);
    assert.strictEqual(res2.body.error, 'missing_business');

    // 3. Invalid trade
    const res3 = await request(port, { method: 'POST' }, { business: 'Biz', trade: 'gardening', email: 'j@a.com' });
    assert.strictEqual(res3.status, 400);
    assert.strictEqual(res3.body.error, 'invalid_trade');

    // 4. Invalid email
    const res4 = await request(port, { method: 'POST' }, { business: 'Biz', trade: 'hvac', email: 'bad-email' });
    assert.strictEqual(res4.status, 400);
    assert.strictEqual(res4.body.error, 'invalid_email');

    // 5. GET rejected
    const res5 = await request(port, { method: 'GET' });
    assert.strictEqual(res5.status, 405);

    // 6. Missing statutory consent rejected with 400
    const res6 = await request(port, { method: 'POST' }, {
      business: 'Apex Plumbing Pros',
      trade: 'plumbing',
      tier: 'standard_249',
      email: 'john@apexplumbing.com'
    });
    assert.strictEqual(res6.status, 400);
    assert.strictEqual(res6.body.code, 'STATUTORY_CONSENT_REQUIRED');

    console.log('\n=== ALL AAIO-SIGNUP SELFTESTS PASSED ===');
    if (origStripeKey !== undefined) process.env.STRIPE_SECRET_KEY = origStripeKey;
    server.close();
    process.exit(0);
  } catch (err) {
    console.error('Test failed:', err);
    if (origStripeKey !== undefined) process.env.STRIPE_SECRET_KEY = origStripeKey;
    server.close();
    process.exit(1);
  }
});
