// T10 — Trades /api/lead end-to-end form→store→confirm test (GL-FORM-01, B8).
//
// Uses the handler's documented LOCAL TEST MAILBOX (LEADS_LOCAL_DIR) to exercise the
// exact same validation + persistence code path as production, with zero network
// calls and $0 spend. Proves a submitted lead is durably written to disk (the local
// stand-in for the dhv-leads GitHub repo) before ok:true is returned, and that
// invalid submissions are rejected without any stored file.
//
// Run: node api/lead.t10.test.js

const fs = require('fs');
const path = require('path');
const os = require('os');
const assert = require('assert');

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dhv-leads-t10-'));
process.env.LEADS_LOCAL_DIR = testDir;
delete process.env.LEADS_GITHUB_TOKEN;

const handler = require('./lead.js');

function mockReq(bodyObj) {
  return { method: 'POST', body: bodyObj, headers: { 'x-forwarded-for': '203.0.113.5', 'user-agent': 'T10-test-agent' } };
}

function mockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    _body: null,
    end(body) { this._body = body; }
  };
  return res;
}

async function run() {
  // 1. Valid submission -> 200 ok:true + a JSON file lands in the store dir
  const res1 = mockRes();
  await handler(mockReq({
    form: 'trades-early-access',
    trade: 'plumber',
    page: '/plumbing.html',
    email: 't10-test@example.com',
    phone: '555-0100',
    sms_consent: true
  }), res1);

  assert.strictEqual(res1.statusCode, 200, 'valid lead should return 200');
  const parsed1 = JSON.parse(res1._body);
  assert.strictEqual(parsed1.ok, true, 'valid lead should return ok:true');

  const files = fs.readdirSync(testDir);
  assert.strictEqual(files.length, 1, 'exactly one lead file should be written');
  const stored = JSON.parse(fs.readFileSync(path.join(testDir, files[0]), 'utf8'));
  assert.strictEqual(stored.email, 't10-test@example.com');
  assert.strictEqual(stored.trade, 'plumber');
  assert.strictEqual(stored.sms_consent, true);
  assert.ok(stored.ts, 'stored lead must carry a timestamp');

  // 2. Invalid email -> 400, no file written for this request
  const res2 = mockRes();
  await handler(mockReq({ form: 'trades-early-access', email: 'not-an-email' }), res2);
  assert.strictEqual(res2.statusCode, 400, 'invalid email should return 400');
  assert.strictEqual(JSON.parse(res2._body).ok, false);
  assert.strictEqual(fs.readdirSync(testDir).length, 1, 'invalid submission must not persist a new file');

  // 3. Wrong method -> 405
  const res3 = mockRes();
  await handler({ method: 'GET', headers: {} }, res3);
  assert.strictEqual(res3.statusCode, 405);

  console.log('[T10 PASS] ' + new Date().toISOString() + ' surface=Trades area=Forms endpoint=/api/lead');
  console.log('[T10 PASS] lead landed at ' + path.join(testDir, files[0]));
  console.log('[T10 PASS] stored lead: ' + JSON.stringify(stored));

  fs.rmSync(testDir, { recursive: true, force: true });
}

run().catch((e) => {
  console.error('[T10 FAIL] ' + e.message);
  process.exit(1);
});
