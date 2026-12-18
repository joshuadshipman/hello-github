/**
 * DHV CORP/Series_C/tests/test_call_ingest_api.js
 * =============================================================================
 * Authority: Dub Hujar Ventures LLC / Law T0.1, Law T1.25d, Law T3.1
 * Unit & Integration Test for Universal External Call Ingest API (SC-UNIVERSAL-CALL-INGEST-API-01)
 * =============================================================================
 */

'use strict';

const assert = require('assert');
const http = require('http');
const { UniversalCallIngestEngine } = require('../02_Production_Apps/omnichannel-runtime/src/routes/ingest');

async function runTests() {
  console.log('========================================================================');
  console.log('🧪 TEST: Universal Call Ingest API Endpoint (SC-UNIVERSAL-CALL-INGEST-API-01)');
  console.log('========================================================================\n');

  const engine = new UniversalCallIngestEngine();

  // Test 1: Direct engine ingest with Strada payload
  console.log('[TEST 1/5] Ingesting valid Strada FNOL payload...');
  const stradaPayload = {
    call_id: 'strada_call_992014_fnol',
    platform: 'strada',
    audio_url: 'https://storage.googleapis.com/agentangel-calls/strada_fnol_sample_01.wav',
    transcript: 'Caller reports rear-end collision on I-35 North near exit 242. Moderate bumper damage, airbags did not deploy, driver shaken up with neck soreness.',
    timestamp: '2026-10-07T12:30:00Z',
    carrier_metadata: {
      carrier_id: 'TEXAS_FARM_BUREAU',
      claim_number: 'CLM-2026-88192'
    }
  };

  const res1 = engine.processIngest(stradaPayload);
  assert.strictEqual(res1.status, 'ACCEPTED');
  assert.strictEqual(res1.platform, 'strada');
  assert.strictEqual(res1.call_id, 'strada_call_992014_fnol');
  assert.strictEqual(res1.statutory_compliance, 'TIC_4101_CONDUIT_APPROVED');
  assert.strictEqual(engine.getQueueLength(), 1);
  console.log('  ✅ [PASS] Strada payload ingested with queue position: ' + res1.audit_queue_position);

  // Test 2: Ingest Genesys Cloud payload
  console.log('[TEST 2/5] Ingesting valid Genesys Cloud payload...');
  const genesysPayload = {
    call_id: 'genesys_call_884920',
    platform: 'genesys',
    transcript: 'Insured reports kitchen pipe burst under the sink causing water damage to hardwood floor.',
    carrier_metadata: {
      carrier_id: 'TRAVELERS_COMMERCIAL'
    }
  };

  const res2 = engine.processIngest(genesysPayload);
  assert.strictEqual(res2.status, 'ACCEPTED');
  assert.strictEqual(res2.platform, 'genesys');
  assert.strictEqual(engine.getQueueLength(), 2);
  console.log('  ✅ [PASS] Genesys payload accepted, total queue: ' + engine.getQueueLength());

  // Test 3: Rejection on missing call_id
  console.log('[TEST 3/5] Testing validation rejection on missing call_id...');
  assert.throws(() => {
    engine.processIngest({ platform: 'five9', transcript: 'Valid transcript' });
  }, /VALIDATION_ERROR: Missing or empty call_id/);
  console.log('  ✅ [PASS] Missing call_id rejected with validation error.');

  // Test 4: Rejection on unsupported platform
  console.log('[TEST 4/5] Testing validation rejection on unsupported platform...');
  assert.throws(() => {
    engine.processIngest({ call_id: 'c1', platform: 'unsupported_pbx_99', transcript: 'Some text' });
  }, /Unsupported platform/);
  console.log('  ✅ [PASS] Unsupported platform rejected cleanly.');

  // Test 5: HTTP Server Integration test
  console.log('[TEST 5/5] Testing HTTP server request handling...');
  const server = http.createServer((req, res) => {
    if (req.url === '/v1/calls/ingest') {
      engine.handleHttpRequest(req, res);
    } else {
      res.writeHead(404);
      res.end();
    }
  });

  await new Promise(resolve => server.listen(0, resolve));
  const port = server.address().port;

  const postData = JSON.stringify({
    call_id: 'five9_http_call_102',
    platform: 'five9',
    transcript: 'Roofing claim report following hail storm in Plano, TX.',
    carrier_metadata: { carrier_id: 'STATE_FARM_TEXAS' }
  });

  const httpRes = await new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: '/v1/calls/ingest',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    }, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ statusCode: res.statusCode, body: JSON.parse(data) }));
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });

  server.close();
  assert.strictEqual(httpRes.statusCode, 200);
  assert.strictEqual(httpRes.body.status, 'ACCEPTED');
  assert.strictEqual(httpRes.body.platform, 'five9');
  console.log('  ✅ [PASS] HTTP POST /v1/calls/ingest returned 200 OK: ' + JSON.stringify(httpRes.body));

  console.log('\n========================================================================');
  console.log('🎉 ALL 5 TESTS PASSED WITH EXIT 0 (Universal Call Ingest API Verified)');
  console.log('========================================================================\n');
}

runTests().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
