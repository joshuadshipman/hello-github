'use strict';

const { signToken, verifyToken } = require('../../security/signed_token');

const DEFAULT_TTL_SEC = 3600;
const REQUIRED_KEYS = ['tenantId', 'conversationId', 'sessionId', 'anonId'];

function assertNonEmptyString(value, name) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError(`${name} must be a non-empty string`);
  }
}

function assertSecret(secret) {
  if (typeof secret !== 'string' || secret.length === 0) {
    throw new TypeError('secret must be a non-empty string');
  }
}

function assertTtl(ttlSec) {
  if (!Number.isInteger(ttlSec) || ttlSec <= 0) {
    throw new TypeError('ttlSec must be a positive integer');
  }
}

function mintChatToken(ids, secret, ttlSec = DEFAULT_TTL_SEC) {
  if (ids === null || typeof ids !== 'object') {
    throw new TypeError('ids must be an object');
  }

  assertSecret(secret);
  assertTtl(ttlSec);

  const payload = {};
  for (const key of REQUIRED_KEYS) {
    assertNonEmptyString(ids[key], key);
    payload[key] = ids[key];
  }

  return signToken(payload, secret, ttlSec);
}

function verifyChatToken(token, secret) {
  assertSecret(secret);

  if (typeof token !== 'string' || token.length === 0) {
    const err = new Error('CHAT_TOKEN_INVALID');
    err.code = 'PERMISSION_DENIED';
    err.reason = 'CHAT_TOKEN_INVALID';
    throw err;
  }

  let payload;
  try {
    payload = verifyToken(token, secret);
  } catch (cause) {
    const reason = cause && cause.reason === 'TOKEN_EXPIRED'
      ? 'CHAT_TOKEN_EXPIRED'
      : 'CHAT_TOKEN_INVALID';
    const err = new Error(reason);
    err.code = 'PERMISSION_DENIED';
    err.reason = reason;
    err.cause = cause;
    throw err;
  }

  if (payload === null || typeof payload !== 'object') {
    const err = new Error('CHAT_TOKEN_INVALID');
    err.code = 'PERMISSION_DENIED';
    err.reason = 'CHAT_TOKEN_INVALID';
    throw err;
  }

  const result = {};
  for (const key of REQUIRED_KEYS) {
    const value = payload[key];
    if (typeof value !== 'string' || value.length === 0) {
      const err = new Error('CHAT_TOKEN_INVALID');
      err.code = 'PERMISSION_DENIED';
      err.reason = 'CHAT_TOKEN_INVALID';
      throw err;
    }
    result[key] = value;
  }

  return result;
}

module.exports = {
  mintChatToken,
  verifyChatToken,
  DEFAULT_TTL_SEC,
  REQUIRED_KEYS,
};