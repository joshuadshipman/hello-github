// api/lead.selftest.js — Verification test for AAIO-APEX-BETA-FORM-FALSE-GREEN-REOPEN-01.
// Validates:
// 1. POST valid lead -> 200 { ok: true }
// 2. Lead data physically persisted to append-only JSONL sink and verified by read-back
// 3. POST invalid email -> 400 { ok: false, error: 'invalid_email' }
// 4. POST malformed JSON -> 400 { ok: false, error: 'invalid_json' }
// 5. GET request -> 405 { ok: false, error: 'method_not_allowed' }
// 6. Sink failure mode -> 502 { ok: false, error: 'sink_write_failed' }
// 7. agentangel-io/index.html assertions: zero alert() handlers, proper form fields, tel: fallbacks

const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const handler = require('./lead.js');

const htmlPath = path.resolve(__dirname, '../index.html');
const indexHtml = fs.readFileSync(htmlPath, 'utf8');

// 1. Static assertions on index.html and beta_form.js
console.log('--- Checking agentangel-io/index.html & assets/js/beta_form.js ---');
const alertMatches = (indexHtml.match(/alert\s*\(/g) || []).length;
console.log('alert() count in index.html:', alertMatches);
assert.strictEqual(alertMatches, 0, 'index.html must not contain alert() calls');

const betaFormPath = path.resolve(__dirname, '../assets/js/beta_form.js');
const betaFormJs = fs.existsSync(betaFormPath) ? fs.readFileSync(betaFormPath, 'utf8') : '';
const combined = indexHtml + '\n' + betaFormJs;

assert(indexHtml.includes('id="beta-request-form"'), 'form must have id="beta-request-form"');
assert(combined.includes("addEventListener('submit'") || combined.includes('sendBetaRequest'), 'form must handle submit');
assert(indexHtml.includes('name="email"'), 'form must include name="email"');
assert(indexHtml.includes('name="company"'), 'form must include name="company"');
assert(indexHtml.includes('name="call_volume"'), 'form must include name="call_volume"');
assert(indexHtml.includes('id="beta-request-status"'), 'status container must exist');
assert(combined.includes('/api/lead'), 'script must call /api/lead');
assert(combined.includes('+1 (754) 334-2877') || combined.includes('+1 (754) 334-2877'), 'fallback must include trade phone number');
assert(combined.includes('+1 (754) 334-2877'), 'fallback must include 469 telephone number');
console.log('[PASS] index.html & beta_form.js static assertions passed');

// 2. Functional HTTP & Sink assertions
const testDir = path.resolve(__dirname, '../../../../data/_test_leadcap');
if (!fs.existsSync(testDir)) {
  fs.mkdirSync(testDir, { recursive: true });
}
const testSinkPath = path.join(testDir, 'test_leads_' + Date.now() + '.jsonl');
process.env.LEADS_SINK_PATH = testSinkPath;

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
      path: '/api/lead',
      method: options.method || 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, options.headers || {})
    }, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let body;
        try {
          body = JSON.parse(data);
        } catch (_e) {
          body = data;
        }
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
  console.log('--- Running API tests on http://127.0.0.1:' + port + ' ---');

  try {
    // Test A: Valid POST
    const leadPayload = {
      form: 'apex-beta-access',
      page: '/#beta-form',
      email: 'chief.claims@nationalcarrier.com',
      company: 'National Carrier Corp',
      call_volume: '10,000 – 50,000 calls',
      language: 'en',
      ts: new Date().toISOString()
    };

    const resA = await request(port, { method: 'POST' }, leadPayload);
    console.log('POST valid lead ->', resA.status, JSON.stringify(resA.body));
    assert.strictEqual(resA.status, 200);
    assert.strictEqual(resA.body.ok, true);
    assert(resA.body.id.startsWith('lead-'));
    assert.strictEqual(resA.body.sink, testSinkPath);

    // Verify sink file on disk
    assert(fs.existsSync(testSinkPath), 'Sink file must exist on disk');
    const sinkContent = fs.readFileSync(testSinkPath, 'utf8').trim();
    const lines = sinkContent.split('\n').filter(Boolean);
    assert.strictEqual(lines.length, 1, 'Sink must have exactly 1 record');
    const savedRecord = JSON.parse(lines[0]);
    console.log('Sink record read back:', JSON.stringify({
      id: savedRecord.id,
      email: savedRecord.email,
      company: savedRecord.company,
      call_volume: savedRecord.call_volume,
      form: savedRecord.form
    }));
    assert.strictEqual(savedRecord.email, 'chief.claims@nationalcarrier.com');
    assert.strictEqual(savedRecord.company, 'National Carrier Corp');
    assert.strictEqual(savedRecord.call_volume, '10,000 – 50,000 calls');
    assert.strictEqual(savedRecord.form, 'apex-beta-access');
    assert(savedRecord.ts, 'Timestamp must exist');
    console.log('[PASS] Valid lead persisted to local JSONL sink and verified');

    // Test B: Invalid email
    const resB = await request(port, { method: 'POST' }, { email: 'invalid-email-address' });
    console.log('POST invalid email ->', resB.status, JSON.stringify(resB.body));
    assert.strictEqual(resB.status, 400);
    assert.strictEqual(resB.body.ok, false);
    assert.strictEqual(resB.body.error, 'invalid_email');
    console.log('[PASS] Invalid email rejected with 400');

    // Test C: Malformed JSON
    const resC = await request(port, { method: 'POST' }, '{"malformed');
    console.log('POST malformed json ->', resC.status, JSON.stringify(resC.body));
    assert.strictEqual(resC.status, 400);
    assert.strictEqual(resC.body.ok, false);
    assert.strictEqual(resC.body.error, 'invalid_json');
    console.log('[PASS] Malformed JSON rejected with 400');

    // Test D: GET method
    const resD = await request(port, { method: 'GET' });
    console.log('GET method ->', resD.status, JSON.stringify(resD.body));
    assert.strictEqual(resD.status, 405);
    assert.strictEqual(resD.body.ok, false);
    assert.strictEqual(resD.body.error, 'method_not_allowed');
    console.log('[PASS] GET method rejected with 405');

    // Test E: Sink write failure handling
    // Make sink path point to an existing directory so appendFileSync throws EISDIR
    const unwriteableDir = path.join(testDir, 'unwriteable_dir');
    if (!fs.existsSync(unwriteableDir)) fs.mkdirSync(unwriteableDir);
    process.env.LEADS_SINK_PATH = unwriteableDir;

    const resE = await request(port, { method: 'POST' }, {
      email: 'fallback.test@carrier.com',
      company: 'Fallback Carrier'
    });
    console.log('POST with unwriteable sink ->', resE.status, JSON.stringify(resE.body));
    assert.strictEqual(resE.status, 502);
    assert.strictEqual(resE.body.ok, false);
    assert.strictEqual(resE.body.error, 'sink_write_failed');
    console.log('[PASS] Sink write failure returns 502 (triggers client fallback display)');

    // Cleanup
    server.close();
    try {
      if (fs.existsSync(testSinkPath)) fs.unlinkSync(testSinkPath);
      if (fs.existsSync(unwriteableDir)) fs.rmdirSync(unwriteableDir);
      if (fs.existsSync(testDir)) fs.rmdirSync(testDir);
    } catch (_err) {}

    console.log('\n=== ALL AAIO-APEX-BETA-FORM SELFTESTS PASSED ===');
    process.exit(0);
  } catch (err) {
    console.error('\n*** SELFTEST FAILED ***', err);
    server.close();
    process.exit(1);
  }
});
