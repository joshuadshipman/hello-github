'use strict';

const crypto = require('node:crypto');

const MAX_EXP_SECONDS = 300;

function base64UrlDecode(input) {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(normalized, 'base64');
}

function base64UrlEncode(buf) {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function signHs256(headerB64, payloadB64, secret) {
  const data = `${headerB64}.${payloadB64}`;
  return base64UrlEncode(
    crypto.createHmac('sha256', secret).update(data).digest()
  );
}

function createIdentityAssertion(payload, secret, opts = {}) {
  const alg = opts.alg || 'HS256';
  const header = { alg, typ: 'JWT' };
  const headerB64 = base64UrlEncode(JSON.stringify(header));
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));

  if (alg === 'none') {
    return `${headerB64}.${payloadB64}.`;
  }

  if (alg === 'HS256') {
    const sig = signHs256(headerB64, payloadB64, secret);
    return `${headerB64}.${payloadB64}.${sig}`;
  }

  if (alg === 'HS512') {
    const data = `${headerB64}.${payloadB64}`;
    const sig = base64UrlEncode(
      crypto.createHmac('sha512', secret).update(data).digest()
    );
    return `${headerB64}.${payloadB64}.${sig}`;
  }

  if (alg === 'RS256') {
    const { privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048
    });
    const data = `${headerB64}.${payloadB64}`;
    const sig = base64UrlEncode(
      crypto.sign('sha256', Buffer.from(data), privateKey)
    );
    return `${headerB64}.${payloadB64}.${sig}`;
  }

  throw new Error(`Unsupported alg for test helper: ${alg}`);
}

function verifyIdentityAssertion(token, secret, expectedAud) {
  if (typeof token !== 'string' || token.length === 0) {
    return { ok: false, reason: 'malformed' };
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, reason: 'malformed' };
  }

  const [headerB64, payloadB64, signatureB64] = parts;

  let header;
  try {
    header = JSON.parse(base64UrlDecode(headerB64).toString('utf8'));
  } catch (err) {
    return { ok: false, reason: 'malformed' };
  }

  if (!header || typeof header !== 'object') {
    return { ok: false, reason: 'malformed' };
  }

  if (header.alg !== 'HS256') {
    return { ok: false, reason: 'bad_alg' };
  }

  if (typeof signatureB64 !== 'string' || signatureB64.length === 0) {
    return { ok: false, reason: 'bad_signature' };
  }

  const expectedSig = signHs256(headerB64, payloadB64, secret);
  const expectedBuf = Buffer.from(expectedSig);
  const actualBuf = Buffer.from(signatureB64);

  if (expectedBuf.length !== actualBuf.length) {
    return { ok: false, reason: 'bad_signature' };
  }

  if (!crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return { ok: false, reason: 'bad_signature' };
  }

  let payload;
  try {
    payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
  } catch (err) {
    return { ok: false, reason: 'malformed' };
  }

  if (!payload || typeof payload !== 'object') {
    return { ok: false, reason: 'malformed' };
  }

  if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
    return { ok: false, reason: 'missing_sub' };
  }

  if (payload.aud !== expectedAud) {
    return { ok: false, reason: 'bad_aud' };
  }

  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    return { ok: false, reason: 'bad_exp' };
  }

  const nowSec = Math.floor(Date.now() / 1000);

  if (payload.exp <= nowSec) {
    return { ok: false, reason: 'expired' };
  }

  if (payload.exp > nowSec + MAX_EXP_SECONDS) {
    return { ok: false, reason: 'exp_too_far' };
  }

  return { ok: true, payload };
}

module.exports = {
  createIdentityAssertion,
  verifyIdentityAssertion,
  MAX_EXP_SECONDS
};