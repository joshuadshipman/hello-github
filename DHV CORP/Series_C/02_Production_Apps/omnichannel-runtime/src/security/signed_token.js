'use strict';

const crypto = require('crypto');

const MAX_TOKEN_LENGTH = 8192;
const MIN_SECRET_LENGTH = 16;
const MAX_CLOCK_SKEW_SEC = 5;

function base64UrlEncode(str) {
  return Buffer.from(str)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]*$/.test(str)) {
    throw new Error('MALFORMED_SEGMENT');
  }
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  return Buffer.from(base64, 'base64').toString('utf8');
}

function assertValidSecret(secret) {
  if (!secret || typeof secret !== 'string') {
    throw new TypeError('secret must be a non-empty string');
  }
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new TypeError(`secret must be at least ${MIN_SECRET_LENGTH} characters`);
  }
}

function assertSignablePayload(payload) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new TypeError('payload must be a plain object');
  }
  if (Object.prototype.hasOwnProperty.call(payload, '__proto__') ||
      Object.prototype.hasOwnProperty.call(payload, 'constructor') ||
      Object.prototype.hasOwnProperty.call(payload, 'prototype')) {
    throw new TypeError('payload contains forbidden key');
  }
}

function invalidTokenError(detail) {
  const err = new Error('TOKEN_INVALID');
  err.reason = 'TOKEN_INVALID';
  if (detail) err.detail = detail;
  return err;
}

function signToken(payload, secret, ttlSec = 3600) {
  assertValidSecret(secret);
  assertSignablePayload(payload);
  if (typeof ttlSec !== 'number' || !Number.isFinite(ttlSec)) {
    throw new TypeError('ttlSec must be a finite number');
  }
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = Object.assign(
    Object.create(null),
    payload,
    { iat: now, exp: now + Math.trunc(ttlSec) }
  );
  const header = { alg: 'HS256', typ: 'JWT' };
  const headerEnc = base64UrlEncode(JSON.stringify(header));
  const payloadEnc = base64UrlEncode(JSON.stringify(fullPayload));
  const dataToSign = `${headerEnc}.${payloadEnc}`;
  const sig = crypto.createHmac('sha256', secret).update(dataToSign).digest('base64url');
  return `${dataToSign}.${sig}`;
}

function verifyToken(token, secret) {
  assertValidSecret(secret);

  if (!token || typeof token !== 'string') {
    throw invalidTokenError('not_a_string');
  }
  if (token.length > MAX_TOKEN_LENGTH) {
    throw invalidTokenError('too_long');
  }
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((p) => p.length === 0)) {
    throw invalidTokenError('bad_shape');
  }
  const [headerEnc, payloadEnc, sig] = parts;
  if (!/^[A-Za-z0-9_-]+$/.test(sig)) {
    throw invalidTokenError('bad_sig_charset');
  }

  let header;
  try {
    header = JSON.parse(base64UrlDecode(headerEnc));
  } catch (_) {
    throw invalidTokenError('bad_header');
  }
  if (!header || typeof header !== 'object' || Array.isArray(header)) {
    throw invalidTokenError('bad_header_shape');
  }
  if (header.alg !== 'HS256') {
    throw invalidTokenError('alg_mismatch');
  }

  const dataToSign = `${headerEnc}.${payloadEnc}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(dataToSign).digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    throw invalidTokenError('sig_mismatch');
  }

  let payload;
  try {
    payload = JSON.parse(base64UrlDecode(payloadEnc));
  } catch (_) {
    throw invalidTokenError('bad_payload_json');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw invalidTokenError('bad_payload_shape');
  }

  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.nbf === 'number' && now + MAX_CLOCK_SKEW_SEC < payload.nbf) {
    const err = new Error('TOKEN_NOT_YET_VALID');
    err.reason = 'TOKEN_NOT_YET_VALID';
    throw err;
  }
  if (typeof payload.exp === 'number' && now > payload.exp + 0) {
    const err = new Error('TOKEN_EXPIRED');
    err.reason = 'TOKEN_EXPIRED';
    throw err;
  }

  return payload;
}

module.exports = {
  signToken,
  verifyToken,
  base64UrlEncode,
  base64UrlDecode,
  MAX_TOKEN_LENGTH,
  MIN_SECRET_LENGTH
};
