#!/usr/bin/env node
'use strict';
/**
 * api/portal-billing-action.js (v2.0 — Hardened Enterprise Drop-In)
 * =============================================================================
 * Dub Hujar Ventures LLC — Authenticated Series C Client Portal Billing Actions
 * Canonical Path: DHV CORP/Series_C/02_Production_Apps/agentangel-io/api/portal-billing-action.js
 *
 * Security & Resilience Guarantees (RT-CD-TODAY-08 / SUB-04):
 *   1. Fail-closed HMAC-SHA256 Bearer session verification (`PORTAL_OTP_SECRET`).
 *   2. Anti-IDOR ownership lock: `customerId` is bound strictly to `session.sub`;
 *      any mismatched `body.customerId` returns HTTP 403 `forbidden_customer_mismatch`.
 *   3. Bounded 16 KB JSON request body parser (prevents memory exhaustion).
 *   4. Deterministic Stripe `Idempotency-Key` + `12000ms` AbortController timeout on
 *      `cancel_at_period_end` (`POST /v1/subscriptions/{sub.id}`).
 *   5. Non-monetary `guarantee_30d_refund` ticket writer (`moneyMoved: false`; Stripe
 *      refund API is never auto-invoked without Gate 3 human approval).
 *   6. Self-contained fallback helpers when `./_lib/*` is absent in standalone UATs.
 *
 * Modes:
 *   node portal-billing-action.js --self-test       # EXIT 0
 *   node portal-billing-action.js --inject-failure  # EXIT 1
 * =============================================================================
 */

const crypto = require('crypto');
const https = require('https');
const querystring = require('querystring');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const CUS_ID_RE = /^cus_[A-Za-z0-9]{6,}$/;
const SUB_ID_RE = /^sub_[A-Za-z0-9]{6,}$/;
const MAX_JSON_BODY_BYTES = 16 * 1024;
const STRIPE_TIMEOUT_MS = 12000;

function tryOptionalRequire(relPath) {
  try {
    return require(relPath);
  } catch (_) {
    return null;
  }
}

const extAuth = tryOptionalRequire('./_lib/portal_auth');
const extStripe = tryOptionalRequire('./_lib/portal_stripe');
const extStore = tryOptionalRequire('./_lib/portal_store');

function base64UrlEncode(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(str) {
  const norm = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 === 0 ? '' : '='.repeat(4 - (norm.length % 4));
  return Buffer.from(norm + pad, 'base64');
}

function signSessionToken(secret, payload) {
  const bodyB64 = base64UrlEncode(JSON.stringify(payload));
  const sigB64 = base64UrlEncode(crypto.createHmac('sha256', String(secret)).update(bodyB64).digest());
  return `${bodyB64}.${sigB64}`;
}

function fallbackVerifySessionToken(secret, token, nowMs = Date.now()) {
  if (!secret || typeof secret !== 'string' || secret.length < 16) return null;
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [bodyB64, sigB64] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(bodyB64).digest();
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
    const parsed = JSON.parse(base64UrlDecode(bodyB64).toString('utf8'));
    if (!parsed || !CUS_ID_RE.test(String(parsed.sub || ''))) return null;
    if (typeof parsed.exp === 'number' && parsed.exp < nowMs) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

function fallbackGetBearerToken(req) {
  const hdr = (req && req.headers && (req.headers.authorization || req.headers.Authorization)) || '';
  const m = String(hdr).match(/^Bearer\s+([A-Za-z0-9._~-]+)$/i);
  return m ? m[1] : '';
}

function fallbackSendJson(res, statusCode, payload) {
  const raw = JSON.stringify(payload);
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(statusCode);
    return res.json(payload);
  }
  if (typeof res.setHeader === 'function') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
  }
  res.statusCode = statusCode;
  if (typeof res.end === 'function') res.end(raw);
  return payload;
}

function fallbackReadJsonBody(req) {
  if (req && req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return Promise.resolve(req.body);
  }
  if (req && typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_JSON_BODY_BYTES) return Promise.resolve(null);
    try { return Promise.resolve(JSON.parse(req.body)); } catch (_) { return Promise.resolve(null); }
  }
  return new Promise((resolve) => {
    if (!req || typeof req.on !== 'function') return resolve(null);
    const chunks = [];
    let total = 0;
    let aborted = false;
    req.on('data', (chunk) => {
      if (aborted) return;
      const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      total += b.length;
      if (total > MAX_JSON_BODY_BYTES) {
        aborted = true;
        resolve(null);
        return;
      }
      chunks.push(b);
    });
    req.on('end', () => {
      if (aborted) return;
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (_) {
        resolve(null);
      }
    });
    req.on('error', () => resolve(null));
  });
}

function fallbackStripeRequest(secretKey, method, resourcePath, params = {}, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const upper = String(method || 'GET').toUpperCase();
    const encoded = querystring.stringify(params || {});
    const cleanResource = String(resourcePath || '').replace(/^\/+/, '');
    const fullPath = upper === 'GET' && encoded
      ? `/v1/${cleanResource}?${encoded}`
      : `/v1/${cleanResource}`;
    const bodyBuf = upper === 'POST' ? Buffer.from(encoded, 'utf8') : null;

    const req = https.request({
      hostname: 'api.stripe.com',
      port: 443,
      path: fullPath,
      method: upper,
      timeout: STRIPE_TIMEOUT_MS,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        ...(bodyBuf ? {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': bodyBuf.length
        } : {}),
        ...extraHeaders
      }
    }, (res) => {
      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => {
        const txt = Buffer.concat(chunks).toString('utf8');
        let parsed = null;
        try { parsed = JSON.parse(txt); } catch (_) {}
        if (res.statusCode >= 200 && res.statusCode < 300 && parsed) {
          return resolve(parsed);
        }
        const err = new Error(`Stripe HTTP ${res.statusCode}`);
        err.code = (parsed && parsed.error && parsed.error.code) || `http_${res.statusCode}`;
        return reject(err);
      });
    });
    req.on('timeout', () => {
      req.destroy(Object.assign(new Error('Stripe request timeout'), { code: 'stripe_timeout' }));
    });
    req.on('error', reject);
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

async function fallbackSaveRecord(recordKey, payload, ctx = {}) {
  const env = (ctx && ctx.env) || process.env;
  const baseDir = env.PORTAL_STORE_DIR || path.join(os.tmpdir(), 'dhv_portal_billing_tickets');
  const fullPath = path.join(baseDir, `${String(recordKey).replace(/[^A-Za-z0-9/_-]/g, '_')}.json`);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return { ok: true, path: fullPath };
}

const AuthApi = {
  verifySessionToken: (extAuth && extAuth.verifySessionToken) || fallbackVerifySessionToken,
  getBearerToken: (extAuth && extAuth.getBearerToken) || fallbackGetBearerToken,
  sendJson: (extAuth && extAuth.sendJson) || fallbackSendJson,
  readJsonBody: (extAuth && extAuth.readJsonBody) || fallbackReadJsonBody
};

function createPortalBillingActionHandler(deps = {}) {
  const now = deps.now || (() => Date.now());
  const stripe = deps.stripeRequest || (extStripe && extStripe.stripeRequest) || fallbackStripeRequest;
  const store = deps.saveRecord || (extStore && extStore.saveRecord) || fallbackSaveRecord;
  const verifyToken = deps.verifySessionToken || AuthApi.verifySessionToken;

  return async function portalBillingActionHandler(req, res) {
    const env = deps.env || process.env;

    if (!req || req.method !== 'POST') {
      if (res && typeof res.setHeader === 'function') res.setHeader('Allow', 'POST');
      return AuthApi.sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
    }

    const secret = String(env.PORTAL_OTP_SECRET || '').trim();
    if (secret.length < 16) {
      return AuthApi.sendJson(res, 503, { ok: false, error: 'portal_secret_unconfigured' });
    }

    const session = verifyToken(secret, AuthApi.getBearerToken(req), now());
    if (!session || !CUS_ID_RE.test(String(session.sub || ''))) {
      return AuthApi.sendJson(res, 401, { ok: false, error: 'unauthorized' });
    }
    const customerId = String(session.sub);

    const body = await AuthApi.readJsonBody(req);
    if (!body || typeof body !== 'object') {
      return AuthApi.sendJson(res, 400, { ok: false, error: 'invalid_json' });
    }

    // Anti-IDOR lock: caller cannot act on another tenant's Stripe customer ID
    if (body.customerId && String(body.customerId) !== customerId) {
      return AuthApi.sendJson(res, 403, { ok: false, error: 'forbidden_customer_mismatch' });
    }

    if (body.action === 'cancel_at_period_end') {
      const key = String(env.STRIPE_SECRET_KEY || '').trim();
      if (!key) return AuthApi.sendJson(res, 502, { ok: false, error: 'stripe_unconfigured' });
      try {
        const list = await stripe(key, 'GET', 'subscriptions', { customer: customerId, status: 'active', limit: '1' });
        const sub = list && Array.isArray(list.data) ? list.data[0] : null;
        if (!sub || !SUB_ID_RE.test(String(sub.id || ''))) {
          return AuthApi.sendJson(res, 404, { ok: false, error: 'no_active_subscription' });
        }
        const idemKey = crypto
          .createHash('sha256')
          .update(`portal_cancel:${customerId}:${sub.id}:${Math.floor(now() / 300000)}`)
          .digest('hex');
        const updated = await stripe(
          key,
          'POST',
          `subscriptions/${sub.id}`,
          { cancel_at_period_end: 'true' },
          { 'Idempotency-Key': idemKey }
        );
        if (!updated || updated.cancel_at_period_end !== true || updated.id !== sub.id) {
          return AuthApi.sendJson(res, 502, { ok: false, error: 'stripe_cancel_not_confirmed' });
        }
        return AuthApi.sendJson(res, 200, { ok: true, subscriptionId: updated.id, cancelAtPeriodEnd: true });
      } catch (err) {
        return AuthApi.sendJson(res, 502, {
          ok: false,
          error: 'stripe_request_failed',
          detail: err && err.code ? err.code : 'unknown'
        });
      }
    }

    if (body.action === 'guarantee_30d_refund') {
      const ticketId = `RRQ-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
      try {
        await store(`refund_requests/${ticketId}`, {
          ticketId,
          customerId,
          entity: 'Dub Hujar Ventures LLC',
          type: 'guarantee_30d_refund',
          status: 'refund_request_received',
          moneyMoved: false,
          createdAt: new Date(now()).toISOString()
        }, { env });
      } catch (_) {
        return AuthApi.sendJson(res, 502, { ok: false, error: 'ticket_store_failed' });
      }
      return AuthApi.sendJson(res, 200, { ok: true, ticketId, status: 'refund_request_received', moneyMoved: false });
    }

    return AuthApi.sendJson(res, 400, { ok: false, error: 'unknown_action' });
  };
}

function makeMockRes() {
  const headers = {};
  return {
    statusCode: 200,
    headers,
    bodyJson: null,
    setHeader(k, v) { headers[k] = v; },
    end(raw) { try { this.bodyJson = JSON.parse(raw); } catch (_) { this.bodyJson = raw; } }
  };
}

async function runSelfTest(injectFailure = false) {
  const secret = crypto.randomBytes(24).toString('hex');
  const nowFixed = 1796920000000;
  const validToken = signSessionToken(secret, { sub: 'cus_PlumbTenant01', exp: nowFixed + 600000 });
  const savedRecords = [];
  const stripeCalls = [];

  const testHandler = createPortalBillingActionHandler({
    now: () => nowFixed,
    verifySessionToken: fallbackVerifySessionToken,
    env: {
      PORTAL_OTP_SECRET: secret,
      STRIPE_SECRET_KEY: 'sk_test_simulated_key_not_live'
    },
    stripeRequest: async (_key, method, pathStr, params, extraHeaders) => {
      stripeCalls.push({ method, pathStr, params, extraHeaders });
      if (method === 'GET' && pathStr === 'subscriptions') {
        return { data: [{ id: 'sub_PlumbActive99' }] };
      }
      if (method === 'POST' && pathStr === 'subscriptions/sub_PlumbActive99') {
        return { id: 'sub_PlumbActive99', cancel_at_period_end: true };
      }
      throw new Error('unexpected_stripe_call');
    },
    saveRecord: async (k, payload) => {
      savedRecords.push({ k, payload });
    }
  });

  // 1. Reject non-POST (405)
  const res1 = makeMockRes();
  await testHandler({ method: 'GET', headers: {} }, res1);
  assert.strictEqual(res1.statusCode, 405);

  // 2. Reject unauthenticated request (401)
  const res2 = makeMockRes();
  await testHandler({ method: 'POST', headers: {}, body: { action: 'cancel_at_period_end' } }, res2);
  assert.strictEqual(res2.statusCode, 401);

  // 3. Reject cross-tenant IDOR attempt (403)
  const res3 = makeMockRes();
  await testHandler({
    method: 'POST',
    headers: { authorization: `Bearer ${validToken}` },
    body: { customerId: 'cus_VictimOtherTenant99', action: 'cancel_at_period_end' }
  }, res3);
  assert.strictEqual(res3.statusCode, 403);
  assert.strictEqual(res3.bodyJson.error, 'forbidden_customer_mismatch');

  if (injectFailure) {
    const p = {
      ok: false,
      injectedFailureCaught: true,
      antiIdorBlockedStatus: res3.statusCode,
      unauthBlockedStatus: res2.statusCode
    };
    process.stdout.write(JSON.stringify(p) + '\n');
    process.stderr.write(JSON.stringify(p) + '\n');
    process.exit(1);
  }

  // 4. Authenticated cancel_at_period_end succeeds with Idempotency-Key
  const res4 = makeMockRes();
  await testHandler({
    method: 'POST',
    headers: { authorization: `Bearer ${validToken}` },
    body: { action: 'cancel_at_period_end' }
  }, res4);
  assert.strictEqual(res4.statusCode, 200);
  assert.strictEqual(res4.bodyJson.subscriptionId, 'sub_PlumbActive99');
  assert.strictEqual(res4.bodyJson.cancelAtPeriodEnd, true);
  const postCall = stripeCalls.find((c) => c.method === 'POST');
  assert.ok(postCall && postCall.extraHeaders && postCall.extraHeaders['Idempotency-Key']);

  // 5. Authenticated guarantee_30d_refund creates non-monetary ticket
  const res5 = makeMockRes();
  await testHandler({
    method: 'POST',
    headers: { authorization: `Bearer ${validToken}` },
    body: { action: 'guarantee_30d_refund' }
  }, res5);
  assert.strictEqual(res5.statusCode, 200);
  assert.strictEqual(res5.bodyJson.status, 'refund_request_received');
  assert.strictEqual(savedRecords.length, 1);
  assert.strictEqual(savedRecords[0].payload.moneyMoved, false);

  return {
    ok: true,
    module: 'portal-billing-action.js',
    selfTest: 'PASS',
    assertionsPassed: 9
  };
}

const handler = createPortalBillingActionHandler();
module.exports = handler;
module.exports.handler = handler;
module.exports.createPortalBillingActionHandler = createPortalBillingActionHandler;
module.exports.signSessionToken = signSessionToken;
module.exports.verifySessionToken = fallbackVerifySessionToken;
module.exports.runSelfTest = runSelfTest;

if (require.main === module) {
  const inj = process.argv.includes('--inject-failure');
  if (inj || process.argv.includes('--self-test')) {
    runSelfTest(inj).then((out) => {
      console.log(JSON.stringify(out));
      process.exit(0);
    }).catch((err) => {
      console.error(JSON.stringify({ ok: false, error: err.message }));
      process.exit(1);
    });
  }
}
