'use strict';
/**
 * api/_lib/portal_auth.js
 * =======================
 * Shared helpers for the Series C client portal routes (portal-otp, portal-billing-action,
 * portal-settings): HMAC code hashing, signed session tokens, JSON body + bearer parsing.
 * No network calls. Secrets come from the caller (PORTAL_OTP_SECRET).
 */

const crypto = require('crypto');

const AGENTANGEL_LINES = new Set(['+17543342877', '+19723099156', '+14699166767']);
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const SESSION_TTL_SECONDS = 30 * 60;

function isValidCustomerId(value) {
  return /^cus_[A-Za-z0-9]{6,}$/.test(String(value || ''));
}

function normalizePhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  let e164 = '';
  if (digits.length === 10) e164 = `+1${digits}`;
  else if (digits.length === 11 && digits.startsWith('1')) e164 = `+${digits}`;
  else if (digits.length >= 8 && digits.length <= 15) e164 = `+${digits}`;
  return /^\+[1-9]\d{7,14}$/.test(e164) ? e164 : '';
}

function isAgentAngelLine(e164) {
  return AGENTANGEL_LINES.has(e164);
}

function hmacHex(secret, data) {
  return crypto.createHmac('sha256', secret).update(data).digest('hex');
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a), 'utf8');
  const bb = Buffer.from(String(b), 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function signSessionToken(secret, customerId, nowMs) {
  const iat = Math.floor(nowMs / 1000);
  const payload = { sub: customerId, typ: 'portal_session', iat, exp: iat + SESSION_TTL_SECONDS };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

/** Returns the payload when the token is authentic and unexpired, otherwise null. */
function verifySessionToken(secret, token, nowMs) {
  if (!secret || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (!safeEqual(sig, expected)) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch (_) {
    return null;
  }
  if (!payload || payload.typ !== 'portal_session' || !isValidCustomerId(payload.sub)) return null;
  if (!(Number(payload.exp) * 1000 > nowMs)) return null;
  return payload;
}

function getBearerToken(req) {
  const header = String((req.headers && (req.headers.authorization || req.headers.Authorization)) || '');
  const match = /^Bearer\s+(\S+)$/.exec(header.trim());
  return match ? match[1] : null;
}

async function readJsonBody(req) {
  let body = req.body;
  if (body == null) {
    try {
      const raw = await new Promise((resolve, reject) => {
        let buf = '';
        req.on('data', (chunk) => { buf += chunk; });
        req.on('end', () => resolve(buf));
        req.on('error', reject);
      });
      body = JSON.parse(raw || '{}');
    } catch (_) {
      body = null;
    }
  } else if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (_) { body = null; }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  return body;
}

function sendJson(res, status, obj) {
  res.setHeader('Content-Type', 'application/json');
  res.statusCode = status;
  return res.end(JSON.stringify(obj));
}

module.exports = {
  AGENTANGEL_LINES,
  OTP_TTL_MS,
  OTP_MAX_ATTEMPTS,
  SESSION_TTL_SECONDS,
  isValidCustomerId,
  normalizePhone,
  isAgentAngelLine,
  hmacHex,
  safeEqual,
  signSessionToken,
  verifySessionToken,
  getBearerToken,
  readJsonBody,
  sendJson
};
