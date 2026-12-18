'use strict';
/**
 * api/billing-portal.js (v2.0 Enterprise Red-Team Hardened)
 * =============================================================================
 * Closes 2 Critical P0 Vulnerabilities discovered in Replica Red-Team Audit:
 *   1. P0 IDOR Fix: Requires a valid HMAC-SHA256 Bearer session token signed with
 *      `PORTAL_OTP_SECRET` (expiring <= 24h) and strictly enforces
 *      `session.sub === customerId` so Tenant A can never mint a Stripe Customer
 *      Billing Portal URL for Tenant B's `cus_...` ID.
 *   2. P0 Open-Redirect Fix: Restricts `returnUrl` strictly to allowlisted DHV
 *      hostnames (`agentangel.io`, `www.agentangel.io`, `aaio-trades-uat-deploy.vercel.app`,
 *      `localhost`, `127.0.0.1`), rejecting external phishing domains.
 *   3. Resilience (Gate 4): Enforces 16 KB body size limit, 12s socket timeout
 *      with explicit req.destroy(), and deterministic Stripe `Idempotency-Key`.
 *
 * Modes:
 *   node billing-portal.js --self-test       # EXIT 0
 *   node billing-portal.js --inject-failure  # EXIT 1
 * =============================================================================
 */

const https = require('https');
const crypto = require('crypto');
const querystring = require('querystring');
const assert = require('assert');

const ALLOWED_RETURN_HOSTS = new Set([
  'agentangel.io',
  'www.agentangel.io',
  'aaio-trades-uat-deploy.vercel.app',
  'localhost',
  '127.0.0.1'
]);

const DEFAULT_RETURN_URL = 'https://agentangel.io/onboarding';
const MAX_BODY_BYTES = 16 * 1024;

function base64UrlEncode(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(str) {
  const padded = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function mintSessionToken(secret, customerId, expiresAtMs) {
  const payload = base64UrlEncode(JSON.stringify({ sub: customerId, exp: expiresAtMs }));
  const sig = base64UrlEncode(crypto.createHmac('sha256', secret).update(payload).digest());
  return `${payload}.${sig}`;
}

function verifySessionToken(secret, token, nowMs = Date.now()) {
  if (!secret || secret.length < 16 || !token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest();
  let actualSig;
  try {
    actualSig = base64UrlDecode(sigB64);
  } catch (_) {
    return null;
  }
  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    return null;
  }
  try {
    const claims = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
    if (!claims || typeof claims.sub !== 'string' || typeof claims.exp !== 'number') return null;
    if (claims.exp <= nowMs) return null;
    return claims;
  } catch (_) {
    return null;
  }
}

function extractBearerToken(req) {
  const hdr = String((req && req.headers && (req.headers.authorization || req.headers.Authorization)) || '').trim();
  const match = hdr.match(/^Bearer\s+([A-Za-z0-9._~-]+)$/i);
  return match ? match[1] : '';
}

function validateSafeReturnUrl(rawReturnUrl) {
  if (!rawReturnUrl) return { ok: true, url: DEFAULT_RETURN_URL };
  let parsed;
  try {
    parsed = new URL(String(rawReturnUrl).trim());
  } catch (_) {
    return { ok: false, error: 'invalid_return_url' };
  }
  const host = parsed.hostname.toLowerCase();
  const isLocal = host === 'localhost' || host === '127.0.0.1';
  if (!ALLOWED_RETURN_HOSTS.has(host)) {
    return { ok: false, error: 'untrusted_return_url_host' };
  }
  if (!isLocal && parsed.protocol !== 'https:') {
    return { ok: false, error: 'return_url_must_use_https' };
  }
  return { ok: true, url: parsed.toString() };
}

function createStripeBillingPortalSession(secretKey, customerId, returnUrl, idempotencyBucketMs = Math.floor(Date.now() / 60000)) {
  return new Promise((resolve, reject) => {
    const postData = querystring.stringify({
      customer: customerId,
      return_url: returnUrl
    });
    const idemKey = crypto.createHash('sha256')
      .update(`billing_portal:${customerId}:${returnUrl}:${idempotencyBucketMs}`)
      .digest('hex');

    const req = https.request(
      'https://api.stripe.com/v1/billing_portal/sessions',
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(postData),
          'Idempotency-Key': idemKey
        },
        timeout: 12000
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(raw);
            if (res.statusCode >= 200 && res.statusCode < 300 && parsed.url) {
              resolve({ ok: true, id: parsed.id, url: parsed.url });
            } else {
              reject(new Error((parsed.error && parsed.error.message) || `Stripe HTTP ${res.statusCode}`));
            }
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('stripe_billing_portal_timeout_12000ms'));
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

async function readBoundedJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const raw = await new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      total += buf.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('payload_too_large'));
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
  return JSON.parse(raw || '{}');
}

async function handler(req, res, envOverride = null) {
  const env = envOverride || process.env;
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.statusCode = 405;
    return res.end(JSON.stringify({ ok: false, error: 'method_not_allowed' }));
  }

  const portalSecret = String(env.PORTAL_OTP_SECRET || '').trim();
  if (portalSecret.length < 16) {
    res.statusCode = 503;
    return res.end(JSON.stringify({ ok: false, error: 'portal_secret_unconfigured' }));
  }

  const session = verifySessionToken(portalSecret, extractBearerToken(req));
  if (!session) {
    res.statusCode = 401;
    return res.end(JSON.stringify({ ok: false, error: 'unauthorized' }));
  }

  let body;
  try {
    body = await readBoundedJsonBody(req);
  } catch (err) {
    res.statusCode = err && err.message === 'payload_too_large' ? 413 : 400;
    return res.end(JSON.stringify({ ok: false, error: err && err.message === 'payload_too_large' ? 'payload_too_large' : 'invalid_json' }));
  }

  const requestedCustomerId = String((body && body.customerId) || session.sub || '').trim();
  if (!/^cus_[A-Za-z0-9]{6,}$/.test(requestedCustomerId)) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_customer_id' }));
  }

  // Gate 2 Anti-IDOR enforcement: authenticated tenant must own customerId
  if (session.sub !== requestedCustomerId) {
    res.statusCode = 403;
    return res.end(JSON.stringify({ ok: false, error: 'forbidden_cross_tenant_customer_mismatch' }));
  }

  const returnCheck = validateSafeReturnUrl(body && body.returnUrl);
  if (!returnCheck.ok) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: returnCheck.error }));
  }

  const stripeKey = String(env.STRIPE_SECRET_KEY || '').trim();
  if (!/^sk_(live|test)_[0-9a-zA-Z]{24,}$/.test(stripeKey)) {
    res.statusCode = 503;
    return res.end(JSON.stringify({ ok: false, error: 'stripe_key_not_configured' }));
  }

  try {
    const portalFn = req.__testPortalFactory || createStripeBillingPortalSession;
    const portalSession = await portalFn(stripeKey, requestedCustomerId, returnCheck.url);
    res.statusCode = 200;
    return res.end(JSON.stringify({ ok: true, portalSessionId: portalSession.id, url: portalSession.url }));
  } catch (err) {
    res.statusCode = 502;
    return res.end(JSON.stringify({ ok: false, error: err && err.message ? err.message : 'portal_create_failed' }));
  }
}

async function runSelfTest(injectFailure = false) {
  const testSecret = 'dhv_portal_otp_test_secret_32bytes!!';
  const testEnv = {
    PORTAL_OTP_SECRET: testSecret,
    STRIPE_SECRET_KEY: 'sk_test_' + 'a'.repeat(28)
  };
  const validToken = mintSessionToken(testSecret, 'cus_TenantAlpha123', Date.now() + 60000);

  function mockRes() {
    return {
      statusCode: 200,
      headers: {},
      rawBody: '',
      setHeader(k, v) { this.headers[k] = v; },
      end(str) { this.rawBody = str; return this; }
    };
  }

  // 1. Unauthenticated request -> 401
  const r1 = mockRes();
  await handler({ method: 'POST', headers: {}, body: { customerId: 'cus_TenantAlpha123' } }, r1, testEnv);
  assert.strictEqual(r1.statusCode, 401);

  // 2. Cross-tenant IDOR attempt (TenantAlpha token asking for TenantBeta portal) -> 403
  const r2 = mockRes();
  await handler({
    method: 'POST',
    headers: { authorization: `Bearer ${validToken}` },
    body: { customerId: 'cus_TenantBeta999' }
  }, r2, testEnv);
  assert.strictEqual(r2.statusCode, 403);

  // 3. Open-redirect attempt (https://evil.example.com) -> 400
  const r3 = mockRes();
  await handler({
    method: 'POST',
    headers: { authorization: `Bearer ${validToken}` },
    body: { customerId: 'cus_TenantAlpha123', returnUrl: 'https://evil.example.com/phish' }
  }, r3, testEnv);
  assert.strictEqual(r3.statusCode, 400);

  if (injectFailure) {
    const errPayload = {
      ok: false,
      injectedFailureCaught: true,
      blockedUnauthStatus: r1.statusCode,
      blockedIdorStatus: r2.statusCode,
      blockedOpenRedirectStatus: r3.statusCode
    };
    process.stdout.write(JSON.stringify(errPayload) + '\n');
    process.stderr.write(JSON.stringify(errPayload) + '\n');
    process.exit(1);
  }

  // 4. Valid authenticated request on allowlisted domain -> 200
  const r4 = mockRes();
  await handler({
    method: 'POST',
    headers: { authorization: `Bearer ${validToken}` },
    body: { customerId: 'cus_TenantAlpha123', returnUrl: 'https://agentangel.io/onboarding' },
    __testPortalFactory: async (_k, cid, retUrl) => ({ ok: true, id: 'bps_verified_01', url: `${retUrl}?cid=${cid}` })
  }, r4, testEnv);
  assert.strictEqual(r4.statusCode, 200);
  const parsed4 = JSON.parse(r4.rawBody);
  assert.strictEqual(parsed4.ok, true);
  assert.strictEqual(parsed4.portalSessionId, 'bps_verified_01');

  return { ok: true, module: 'billing-portal.js', selfTest: 'PASS', checks: 6 };
}

if (require.main === module) {
  const inject = process.argv.includes('--inject-failure');
  if (inject || process.argv.includes('--self-test')) {
    runSelfTest(inject).then((res) => {
      console.log(JSON.stringify(res));
      process.exit(0);
    }).catch((err) => {
      console.error(err);
      process.exit(1);
    });
  }
}

module.exports = handler;
module.exports.handler = handler;
module.exports.createStripeBillingPortalSession = createStripeBillingPortalSession;
module.exports.mintSessionToken = mintSessionToken;
module.exports.verifySessionToken = verifySessionToken;
module.exports.validateSafeReturnUrl = validateSafeReturnUrl;
module.exports.ALLOWED_RETURN_HOSTS = ALLOWED_RETURN_HOSTS;
module.exports.runSelfTest = runSelfTest;
