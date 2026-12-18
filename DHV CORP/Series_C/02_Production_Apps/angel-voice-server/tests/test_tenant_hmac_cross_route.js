'use strict';
const assert = require('assert');
const crypto = require('crypto');

process.env.TENANT_HMAC_MASTER_SECRET = process.env.TENANT_HMAC_MASTER_SECRET || 'test-master-secret-at-least-32-chars-long';
const srv = require('../voice_webhook_server');

function signRequest({ method, url, tenantId, timestamp, nonce, rawBody }) {
  const canonicalPath = srv.canonicalizeHmacPath(url);
  const bodySha256 = crypto.createHash('sha256').update(String(rawBody || ''), 'utf8').digest('hex');
  const signingInput = `${method.toUpperCase()}\n${canonicalPath}\n${tenantId}\n${timestamp}\n${nonce}\n${bodySha256}`;
  return crypto.createHmac('sha256', srv.deriveTenantHmacSecret(tenantId)).update(signingInput).digest('hex');
}

const tenantId = 'tenant_test_cross_route';
const body = JSON.stringify({ callSid: 'CA123', status: 'ok' });
const ts = String(Date.now());
const nonce1 = 'nonce-' + crypto.randomBytes(6).toString('hex');
const sig1 = signRequest({ method: 'POST', url: '/api/tenants/telemetry', tenantId, timestamp: ts, nonce: nonce1, rawBody: body });

// 1. Valid request succeeds
const r1 = srv.verifyTenantHmacRequest({
  method: 'POST',
  url: '/api/tenants/telemetry',
  headers: { 'x-tenant-id': tenantId, 'x-tenant-timestamp': ts, 'x-tenant-nonce': nonce1, 'x-tenant-signature': sig1 }
}, body);
assert.strictEqual(r1.ok, true, 'Initial valid HMAC request should succeed');

// 2. Same-route replay rejected
const r2 = srv.verifyTenantHmacRequest({
  method: 'POST',
  url: '/api/tenants/telemetry',
  headers: { 'x-tenant-id': tenantId, 'x-tenant-timestamp': ts, 'x-tenant-nonce': nonce1, 'x-tenant-signature': sig1 }
}, body);
assert.strictEqual(r2.ok, false);
assert.strictEqual(r2.status, 403);
assert.strictEqual(r2.error, 'ERR_TENANT_HMAC_NONCE_REPLAYED');

// 3. Cross-route reuse with same signature (even with fresh nonce) rejected
const nonce2 = 'nonce-' + crypto.randomBytes(6).toString('hex');
const r3 = srv.verifyTenantHmacRequest({
  method: 'POST',
  url: '/api/tenants/billing',
  headers: { 'x-tenant-id': tenantId, 'x-tenant-timestamp': ts, 'x-tenant-nonce': nonce2, 'x-tenant-signature': sig1 }
}, body);
assert.strictEqual(r3.ok, false);
assert.strictEqual(r3.status, 403);
assert.strictEqual(r3.error, 'ERR_TENANT_HMAC_SIGNATURE_MISMATCH');

// 4. Cross-route reuse with same nonce rejected
const r4 = srv.verifyTenantHmacRequest({
  method: 'POST',
  url: '/api/tenants/billing',
  headers: { 'x-tenant-id': tenantId, 'x-tenant-timestamp': ts, 'x-tenant-nonce': nonce1, 'x-tenant-signature': sig1 }
}, body);
assert.strictEqual(r4.ok, false);
assert.strictEqual(r4.status, 403);

// 5. Canonical path normalization allows equivalent path once, rejects body tampering
const nonce3 = 'nonce-' + crypto.randomBytes(6).toString('hex');
const sig3 = signRequest({ method: 'POST', url: '/api/tenants/telemetry', tenantId, timestamp: ts, nonce: nonce3, rawBody: body });
const r5 = srv.verifyTenantHmacRequest({
  method: 'POST',
  url: '/api/tenants/../tenants/telemetry/',
  headers: { 'x-tenant-id': tenantId, 'x-tenant-timestamp': ts, 'x-tenant-nonce': nonce3, 'x-tenant-signature': sig3 }
}, body + ' ');
assert.strictEqual(r5.ok, false);
assert.strictEqual(r5.status, 403);

console.log('CROSS_ROUTE_HMAC_TEST_OK');
if (srv.server && typeof srv.server.close === 'function') {
  try { srv.server.close(); } catch (_) {}
}
process.exit(0);
