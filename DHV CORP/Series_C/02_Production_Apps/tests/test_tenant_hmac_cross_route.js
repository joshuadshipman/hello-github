#!/usr/bin/env node
'use strict';
/**
 * tests/test_tenant_hmac_cross_route.js
 * Entity: Dub Hujar Ventures LLC
 *
 * Verifies canonical HMAC signing (method + canonicalPath + tenant + timestamp + nonce + sha256(body)),
 * shared durable nonce replay rejection, cross-route signature reuse rejection, and stale timestamp rejection.
 */

const assert = require('assert');
const http = require('http');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

process.env.FIRESTORE_TEST_MODE = process.env.FIRESTORE_TEST_MODE || 'memory';
process.env.TENANT_HMAC_MASTER_SECRET = process.env.TENANT_HMAC_MASTER_SECRET || 'dhv_reaudit_test_hmac_master_secret_2026_long_key';

function resolveServerDir() {
  const cands = [path.resolve(__dirname, '..'), __dirname];
  for (const d of cands) {
    if (fs.existsSync(path.join(d, 'voice_webhook_server.js'))) return d;
  }
  throw new Error('Cannot locate voice_webhook_server.js');
}

function signCanonicalHmac(masterSecret, { method, canonicalPath, tenantId, timestamp, nonce, rawBody }) {
  const tenantSecret = crypto.createHmac('sha256', masterSecret).update(String(tenantId)).digest('hex');
  const bodySha = crypto.createHash('sha256').update(String(rawBody || ''), 'utf8').digest('hex');
  const canonical = `${String(method).toUpperCase()}\n${canonicalPath}\n${tenantId}\n${timestamp}\n${nonce}\n${bodySha}`;
  return crypto.createHmac('sha256', tenantSecret).update(canonical, 'utf8').digest('hex');
}

function sendHttp(port, method, urlPath, rawBody, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: urlPath,
      method,
      headers: Object.assign({
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(rawBody || '')
      }, headers)
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({
        statusCode: res.statusCode,
        body: Buffer.concat(chunks).toString('utf8')
      }));
    });
    req.on('error', reject);
    if (rawBody) req.write(rawBody);
    req.end();
  });
}

async function runTests() {
  const serverDir = resolveServerDir();
  const vws = require(path.join(serverDir, 'voice_webhook_server.js'));
  const masterSecret = process.env.TENANT_HMAC_MASTER_SECRET;

  const testServer = http.createServer((req, res) => vws.server.emit('request', req, res));
  await new Promise((resolve) => testServer.listen(0, '127.0.0.1', resolve));
  const port = testServer.address().port;

  try {
    const tenantId = 'carrier_pilot_tx_01';
    const ts = String(Date.now());
    const nonce = 'nonce-' + crypto.randomBytes(8).toString('hex');
    const bodyStr = JSON.stringify({ claimId: 'CLM-100', policyNumber: 'Not captured' });

    const sigRouteA = signCanonicalHmac(masterSecret, {
      method: 'POST',
      canonicalPath: '/api/dispatch/coaching/create',
      tenantId,
      timestamp: ts,
      nonce,
      rawBody: bodyStr
    });

    // 1. Valid request on Route A succeeds
    const r1 = await sendHttp(port, 'POST', '/api/dispatch/coaching/create', bodyStr, {
      'x-tenant-id': tenantId,
      'x-tenant-timestamp': ts,
      'x-tenant-nonce': nonce,
      'x-tenant-signature': sigRouteA
    });
    assert.strictEqual(r1.statusCode, 200, `Valid HMAC request should return 200, got ${r1.statusCode}: ${r1.body}`);

    // 2. Exact replay on Route A is rejected (nonce already claimed in durable store)
    const r2 = await sendHttp(port, 'POST', '/api/dispatch/coaching/create', bodyStr, {
      'x-tenant-id': tenantId,
      'x-tenant-timestamp': ts,
      'x-tenant-nonce': nonce,
      'x-tenant-signature': sigRouteA
    });
    assert.ok(r2.statusCode === 401 || r2.statusCode === 403, 'Replay must return 401/403');
    assert.ok(/ERR_TENANT_HMAC_NONCE_REPLAYED/.test(r2.body), `Replay must report ERR_TENANT_HMAC_NONCE_REPLAYED, got ${r2.body}`);

    // 3. Cross-route reuse with a fresh nonce signed for Route A but sent to Route B is rejected
    const nonce2 = 'nonce-' + crypto.randomBytes(8).toString('hex');
    const sigForAWithNonce2 = signCanonicalHmac(masterSecret, {
      method: 'POST',
      canonicalPath: '/api/dispatch/coaching/create',
      tenantId,
      timestamp: ts,
      nonce: nonce2,
      rawBody: bodyStr
    });
    const r3 = await sendHttp(port, 'POST', '/api/claims/export-acord140', bodyStr, {
      'x-tenant-id': tenantId,
      'x-tenant-timestamp': ts,
      'x-tenant-nonce': nonce2,
      'x-tenant-signature': sigForAWithNonce2
    });
    assert.ok(r3.statusCode === 401 || r3.statusCode === 403, 'Cross-route signature reuse must return 401/403');
    assert.ok(/ERR_TENANT_HMAC_SIGNATURE_MISMATCH/.test(r3.body), `Cross-route reuse must report ERR_TENANT_HMAC_SIGNATURE_MISMATCH, got ${r3.body}`);

    // 4. Stale timestamp rejected
    const staleTs = String(Date.now() - 15 * 60 * 1000);
    const nonce3 = 'nonce-' + crypto.randomBytes(8).toString('hex');
    const sigStale = signCanonicalHmac(masterSecret, {
      method: 'POST',
      canonicalPath: '/api/dispatch/coaching/create',
      tenantId,
      timestamp: staleTs,
      nonce: nonce3,
      rawBody: bodyStr
    });
    const r4 = await sendHttp(port, 'POST', '/api/dispatch/coaching/create', bodyStr, {
      'x-tenant-id': tenantId,
      'x-tenant-timestamp': staleTs,
      'x-tenant-nonce': nonce3,
      'x-tenant-signature': sigStale
    });
    assert.strictEqual(r4.statusCode, 401, 'Stale timestamp must return 401');
    assert.ok(/ERR_TENANT_HMAC_TIMESTAMP/.test(r4.body), `Stale timestamp must report ERR_TENANT_HMAC_TIMESTAMP_*, got ${r4.body}`);

    console.log(JSON.stringify({
      suite: 'test_tenant_hmac_cross_route',
      executedAtUtc: new Date().toISOString(),
      checks: [
        'valid_canonical_hmac_accepted',
        'nonce_replay_rejected',
        'cross_route_signature_reuse_rejected',
        'stale_timestamp_rejected'
      ]
    }, null, 2));
  } finally {
    testServer.close();
    try { vws.server.close(); } catch (_) {}
  }
}

if (require.main === module) {
  runTests()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('test_tenant_hmac_cross_route FAILED:', err && err.stack ? err.stack : err);
      process.exit(1);
    });
}

module.exports = { runTests, signCanonicalHmac };
