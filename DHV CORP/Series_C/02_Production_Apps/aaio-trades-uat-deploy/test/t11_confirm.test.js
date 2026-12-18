// T11 (surface: Trades, area: Forms) — GL-FORM-03 verification harness.
// Invokes the REAL production handler (api/confirm.js) in-process with a mock
// req/res, exercising the actual post-checkout confirmation persistence path
// (not a reimplementation). $0 spend: local disk write, no paid services, no
// live Stripe call (STRIPE_SECRET_KEY unset -> mock-verified path).
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const handler = require('../api/confirm.js');

const testDir = path.resolve(__dirname, '../../../../../data/_test_confirm_t11');
if (fs.existsSync(testDir)) fs.rmSync(testDir, { recursive: true, force: true });
fs.mkdirSync(testDir, { recursive: true });
process.env.LEADS_LOCAL_DIR = testDir;
delete process.env.STRIPE_SECRET_KEY;

function mockReqRes(method, url) {
  const req = {
    method,
    url,
    headers: { 'user-agent': 'GL-FORM-03-T11', 'x-forwarded-for': '203.0.113.9' }
  };
  let statusCode = 200;
  const headers = {};
  let ended = '';
  const res = {
    setHeader: (k, v) => { headers[k] = v; },
    get statusCode() { return statusCode; },
    set statusCode(v) { statusCode = v; },
    end: (s) => { ended = s; }
  };
  return { req, res, get: () => ({ statusCode, headers, body: ended }) };
}

(async () => {
  try {
    // 1. Real post-checkout confirm GET, real handler, real disk persistence
    const { req, res, get } = mockReqRes('GET', '/api/confirm?sid=plumbing&session_id=cs_test_t11a1b2c3d4e5f6g7');
    await handler(req, res);
    const r1 = get();
    console.log('STATUS=' + r1.statusCode);
    console.log('BODY=' + r1.body);
    assert.strictEqual(r1.statusCode, 200);
    const body1 = JSON.parse(r1.body);
    assert.strictEqual(body1.ok, true);
    assert.strictEqual(body1.status, 'confirmed');

    const saved = fs.readdirSync(testDir).filter(f => f.startsWith('confirm_'));
    assert.ok(saved.length === 1, 'confirmation record must be persisted to disk exactly once');
    const onDisk = JSON.parse(fs.readFileSync(path.join(testDir, saved[0]), 'utf8'));
    assert.strictEqual(onDisk.event, 'trades-checkout-confirmed');
    assert.strictEqual(onDisk.session_id, 'cs_test_t11a1b2c3d4e5f6g7');
    console.log('[PASS] Real handler confirmed session and persisted record to disk');

    // 2. Malformed session_id rejected
    const { req: req2, res: res2, get: get2 } = mockReqRes('GET', '/api/confirm?sid=plumbing&session_id=not-a-real-session');
    await handler(req2, res2);
    const r2 = get2();
    assert.strictEqual(r2.statusCode, 400);
    console.log('[PASS] Malformed session_id rejected with 400');

    // 3. POST rejected
    const { req: req3, res: res3, get: get3 } = mockReqRes('POST', '/api/confirm?sid=plumbing&session_id=cs_test_t11a1b2c3d4e5f6g7');
    await handler(req3, res3);
    const r3 = get3();
    assert.strictEqual(r3.statusCode, 405);
    console.log('[PASS] POST method rejected with 405');

    fs.rmSync(testDir, { recursive: true, force: true });
    console.log('\n=== T11 GL-FORM-03 CONFIRM VERIFICATION PASSED ===');
    process.exit(0);
  } catch (err) {
    console.error('T11 test failed:', err);
    process.exit(1);
  }
})();
