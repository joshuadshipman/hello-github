// api/confirm.selftest.js — Fail-closed verification test for Series C Trades Confirm API
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const handler = require('./confirm.js');

const testDir = path.resolve(__dirname, '../../../../data/_test_confirmcap');
if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });
process.env.LEADS_LOCAL_DIR = testDir;
const origKey = process.env.STRIPE_SECRET_KEY;
const origNodeEnv = process.env.NODE_ENV;
const origMock = process.env.ALLOW_MOCK_CONFIRM;

const server = http.createServer((req, res) => {
  handler(req, res).catch(err => {
    res.statusCode = 500;
    res.end(JSON.stringify({ ok: false, error: err.message }));
  });
});

function request(port, p, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({ port, path: p, method }, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let body;
        try { body = JSON.parse(data); } catch (_e) { body = data; }
        resolve({ status: res.statusCode, headers: res.headers, body });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  console.log('--- Running Fail-Closed Confirm API tests on http://127.0.0.1:' + port + ' ---');

  try {
    const validUrl = '/api/confirm?sid=plumbing&session_id=cs_test_a1b2c3d4e5f6g7h8i9j0';

    // 1. Production / missing key MUST fail closed (503), never mock-confirm
    delete process.env.STRIPE_SECRET_KEY;
    process.env.NODE_ENV = 'production';
    delete process.env.ALLOW_MOCK_CONFIRM;
    const resFailClosed = await request(port, validUrl);
    assert.strictEqual(resFailClosed.status, 503);
    assert.strictEqual(resFailClosed.body.error, 'stripe_key_not_configured');

    // 2. Explicit local/test + ALLOW_MOCK_CONFIRM=true succeeds and enforces Law T1.32 DID isolation
    process.env.NODE_ENV = 'test';
    process.env.ALLOW_MOCK_CONFIRM = 'true';
    const res1 = await request(port, validUrl);
    assert.strictEqual(res1.status, 200);
    assert.strictEqual(res1.body.ok, true);
    assert.strictEqual(res1.body.status, 'confirmed');
    assert.strictEqual(res1.body.provisioning_status, 'DEDICATED_DID_PENDING_PROVISIONING');
    assert.ok(res1.body.tenant_id.startsWith('tnt_plumbing_'));

    const saved = fs.readdirSync(testDir).filter(f => f.startsWith('confirm_'));
    assert.ok(saved.length > 0, 'confirmation record must be persisted to disk');
    const readback = JSON.parse(fs.readFileSync(path.join(testDir, saved[saved.length - 1]), 'utf8'));
    assert.strictEqual(readback.event, 'trades-checkout-confirmed');
    assert.strictEqual(readback.session_id, 'cs_test_a1b2c3d4e5f6g7h8i9j0');

    // 3. Invalid & missing session IDs rejected with 400
    const res2 = await request(port, '/api/confirm?sid=plumbing&session_id=fake_session_123');
    assert.strictEqual(res2.status, 400);
    const res3 = await request(port, '/api/confirm?sid=plumbing');
    assert.strictEqual(res3.status, 400);

    // 4. POST rejected with 405
    const res4 = await request(port, validUrl, 'POST');
    assert.strictEqual(res4.status, 405);

    console.log('\n=== ALL AAIO-CONFIRM SELFTESTS PASSED ===');
  } catch (err) {
    console.error('Test failed:', err);
    process.exitCode = 1;
  } finally {
    if (origKey !== undefined) process.env.STRIPE_SECRET_KEY = origKey; else delete process.env.STRIPE_SECRET_KEY;
    if (origNodeEnv !== undefined) process.env.NODE_ENV = origNodeEnv; else delete process.env.NODE_ENV;
    if (origMock !== undefined) process.env.ALLOW_MOCK_CONFIRM = origMock; else delete process.env.ALLOW_MOCK_CONFIRM;
    server.close();
  }
});
