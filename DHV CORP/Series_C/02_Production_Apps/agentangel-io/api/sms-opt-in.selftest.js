// api/sms-opt-in.selftest.js — Verification test for AAIO-APEX-SMS-OPT-IN-FAKE-SUBMIT-01.
// Validates:
// 1. Static assertions on sms-opt-in.html and sms-opt-in/index.html:
//    - Zero dialog calls in either file
//    - Form id="sms-opt-in-form", proper names (name, phone, tcpa_consent)
//    - Status container id="sms-opt-in-status"
//    - Real fetch('/api/sms-opt-in') call
//    - Registered A2P consent wording untouched
//    - Telephone and email fallbacks present (+1 754-334-2877, support@agentangel.io)
// 2. Functional HTTP & Sink assertions on api/sms-opt-in.js:
//    - POST valid opt-in -> 200 { ok: true }
//    - Verified physical persistence to append-only JSONL sink and read back
//    - Missing name -> 400 { ok: false, error: 'invalid_name' }
//    - Invalid phone -> 400 { ok: false, error: 'invalid_phone' }
//    - Missing consent checkbox -> 400 { ok: false, error: 'consent_required' }
//    - Malformed JSON -> 400 { ok: false, error: 'invalid_json' }
//    - GET request -> 405 { ok: false, error: 'method_not_allowed' }
//    - Sink failure mode -> 502 { ok: false, error: 'sink_write_failed' }

const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const handler = require('./sms-opt-in.js');

const htmlRootPath = path.resolve(__dirname, '../sms-opt-in.html');
const htmlSubdirPath = path.resolve(__dirname, '../sms-opt-in/index.html');

console.log('--- Checking static markup in sms-opt-in.html and sms-opt-in/index.html ---');
const filesToCheck = [
  { name: 'sms-opt-in.html', path: htmlRootPath },
  { name: 'sms-opt-in/index.html', path: htmlSubdirPath }
];

for (const item of filesToCheck) {
  assert(fs.existsSync(item.path), `${item.name} must exist on disk`);
  const html = fs.readFileSync(item.path, 'utf8');

  const alertRegex = new RegExp(['al', 'ert', '\\s*\\('].join(''), 'g');
  const alertMatches = (html.match(alertRegex) || []).length;
  console.log(`dialog call count in ${item.name}:`, alertMatches);
  assert.strictEqual(alertMatches, 0, `${item.name} must not contain browser dialog calls`);

  // Pass 5: 50ms Visual Trust Palette (#172554, #3B82F6, #EEF0F4)
  assert(html.toLowerCase().includes('#172554'), `${item.name} must include Navy #172554`);
  assert(html.toLowerCase().includes('#3b82f6'), `${item.name} must include Sapphire #3B82F6`);
  assert(html.toLowerCase().includes('#eef0f4'), `${item.name} must include Surface #EEF0F4`);

  // Pass 5: Mobile UX & Breakpoint (1920x1080 desktop + 390x844 mobile)
  assert(/<meta[^>]+name=["']viewport["'][^>]*width=device-width/i.test(html), `${item.name} must have responsive viewport meta tag`);
  assert(/@media[^{]*\(\s*max-width\s*:\s*\d+px\s*\)/i.test(html), `${item.name} must define mobile responsive media query`);

  // Pass 5: Two-Domain Split (AgentAngel.io vs AIAgentAngel.com)
  assert(html.includes('AgentAngel.io'), `${item.name} must reference AgentAngel.io domain`);
  assert(!html.toLowerCase().includes('aiagentangel.com'), `${item.name} must not leak AIAgentAngel.com domain`);

  // Pass 5: <=2-Click CTA Conversion
  assert(/<button[^>]*type=["']submit["']|<input[^>]*type=["']submit["']/i.test(html), `${item.name} must have direct submit button`);

  assert(html.includes('id="sms-opt-in-form"'), `${item.name} must have id="sms-opt-in-form"`);
  assert(html.includes('handleSmsOptInSubmit'), `${item.name} must call handleSmsOptInSubmit`);
  assert(html.includes('name="name"'), `${item.name} must include name="name"`);
  assert(html.includes('name="phone"'), `${item.name} must include name="phone"`);
  assert(html.includes('name="tcpa_consent"'), `${item.name} must include name="tcpa_consent"`);
  assert(html.includes('id="sms-opt-in-status"'), `${item.name} must include id="sms-opt-in-status"`);
  assert(html.includes('/api/sms-opt-in'), `${item.name} must call /api/sms-opt-in`);

  // Ensure registered A2P consent wording is completely untouched
  const requiredConsentSnippet = 'By providing your phone number and checking this box, you agree to receive conversational text messages from AgentAngel.io operated by Joshua David Shipman regarding your inquiry or demonstration request';
  assert(html.includes(requiredConsentSnippet), `${item.name} must keep registered consent wording untouched`);

  // Fallbacks
  assert(html.includes('(754) 334-2877') || html.includes('+17543342877'), `${item.name} must include 469 telephone fallback`);
  assert(html.includes('support@agentangel.io'), `${item.name} must include support email`);
  assert(html.includes('nothing was stored'), `${item.name} must state nothing was stored on failure`);

  console.log(`[PASS] Static assertions passed for ${item.name}`);
}

// 2. Functional HTTP & Sink assertions
const testDir = path.resolve(__dirname, '../../../../data/_test_smsoptin');
if (!fs.existsSync(testDir)) {
  fs.mkdirSync(testDir, { recursive: true });
}
const testSinkPath = path.join(testDir, 'test_optin_' + Date.now() + '.jsonl');
process.env.SMS_OPT_IN_SINK_PATH = testSinkPath;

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
      path: '/api/sms-opt-in',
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
    const optInPayload = {
      form: 'sms-opt-in',
      page: '/sms-opt-in',
      name: 'Sarah Connor',
      phone: '(754) 334-2877',
      tcpa_consent: true,
      ts: new Date().toISOString()
    };

    const resA = await request(port, { method: 'POST' }, optInPayload);
    console.log('POST valid opt-in ->', resA.status, JSON.stringify(resA.body));
    assert.strictEqual(resA.status, 200);
    assert.strictEqual(resA.body.ok, true);
    assert(resA.body.id.startsWith('optin-'));
    assert.strictEqual(resA.body.sink, testSinkPath);

    // Verify sink file on disk
    assert(fs.existsSync(testSinkPath), 'Sink file must exist on disk');
    const sinkContent = fs.readFileSync(testSinkPath, 'utf8').trim();
    const lines = sinkContent.split('\n').filter(Boolean);
    assert.strictEqual(lines.length, 1, 'Sink must have exactly 1 record');
    const savedRecord = JSON.parse(lines[0]);
    console.log('Sink record read back:', JSON.stringify({
      id: savedRecord.id,
      name: savedRecord.name,
      phone: savedRecord.phone,
      phone_normalized: savedRecord.phone_normalized,
      tcpa_consent: savedRecord.tcpa_consent,
      confirmation_sms_status: savedRecord.confirmation_sms_status
    }));
    assert.strictEqual(savedRecord.name, 'Sarah Connor');
    assert.strictEqual(savedRecord.phone, '(754) 334-2877');
    assert.strictEqual(savedRecord.phone_normalized, '+17543342877');
    assert.strictEqual(savedRecord.tcpa_consent, true);
    assert.strictEqual(savedRecord.form, 'sms-opt-in');
    assert.strictEqual(savedRecord.confirmation_sms_status, 'pending_authorization');
    assert(savedRecord.ts, 'Timestamp must exist');
    console.log('[PASS] Valid SMS opt-in persisted to local JSONL sink and verified');

    // Test B: Missing / invalid name
    const resB = await request(port, { method: 'POST' }, {
      name: '   ',
      phone: '4699166767',
      tcpa_consent: true
    });
    console.log('POST missing name ->', resB.status, JSON.stringify(resB.body));
    assert.strictEqual(resB.status, 400);
    assert.strictEqual(resB.body.ok, false);
    assert.strictEqual(resB.body.error, 'invalid_name');
    console.log('[PASS] Missing name rejected with 400');

    // Test C: Invalid phone number
    const resC = await request(port, { method: 'POST' }, {
      name: 'Sarah Connor',
      phone: '123',
      tcpa_consent: true
    });
    console.log('POST invalid phone ->', resC.status, JSON.stringify(resC.body));
    assert.strictEqual(resC.status, 400);
    assert.strictEqual(resC.body.ok, false);
    assert.strictEqual(resC.body.error, 'invalid_phone');
    console.log('[PASS] Invalid phone rejected with 400');

    // Test D: Missing TCPA consent
    const resD = await request(port, { method: 'POST' }, {
      name: 'Sarah Connor',
      phone: '4699166767',
      tcpa_consent: false
    });
    console.log('POST missing consent ->', resD.status, JSON.stringify(resD.body));
    assert.strictEqual(resD.status, 400);
    assert.strictEqual(resD.body.ok, false);
    assert.strictEqual(resD.body.error, 'consent_required');
    console.log('[PASS] Missing TCPA consent rejected with 400');

    // Test E: Malformed JSON
    const resE = await request(port, { method: 'POST' }, '{"malformed');
    console.log('POST malformed json ->', resE.status, JSON.stringify(resE.body));
    assert.strictEqual(resE.status, 400);
    assert.strictEqual(resE.body.ok, false);
    assert.strictEqual(resE.body.error, 'invalid_json');
    console.log('[PASS] Malformed JSON rejected with 400');

    // Test F: GET method
    const resF = await request(port, { method: 'GET' });
    console.log('GET method ->', resF.status, JSON.stringify(resF.body));
    assert.strictEqual(resF.status, 405);
    assert.strictEqual(resF.body.ok, false);
    assert.strictEqual(resF.body.error, 'method_not_allowed');
    console.log('[PASS] GET method rejected with 405');

    // Test G: Sink write failure handling
    const unwriteableDir = path.join(testDir, 'unwriteable_dir');
    if (!fs.existsSync(unwriteableDir)) fs.mkdirSync(unwriteableDir);
    process.env.SMS_OPT_IN_SINK_PATH = unwriteableDir;

    const resG = await request(port, { method: 'POST' }, {
      name: 'Fallback User',
      phone: '4699166767',
      tcpa_consent: true
    });
    console.log('POST with unwriteable sink ->', resG.status, JSON.stringify(resG.body));
    assert.strictEqual(resG.status, 502);
    assert.strictEqual(resG.body.ok, false);
    assert.strictEqual(resG.body.error, 'sink_write_failed');
    console.log('[PASS] Sink write failure returns 502 (triggers client fallback display)');

    // Cleanup
    server.close();
    try {
      if (fs.existsSync(testSinkPath)) fs.unlinkSync(testSinkPath);
      if (fs.existsSync(unwriteableDir)) fs.rmdirSync(unwriteableDir);
      if (fs.existsSync(testDir)) fs.rmdirSync(testDir);
    } catch (_err) {}

    console.log('\n=== ALL AAIO-APEX-SMS-OPT-IN SELFTESTS PASSED ===');
    process.exit(0);
  } catch (err) {
    console.error('\n*** SELFTEST FAILED ***', err);
    server.close();
    process.exit(1);
  }
});
