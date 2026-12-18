'use strict';

const crypto = require('crypto');

const API_KEY_PREFIX = 'aak_';
const SECRET_HEX_LENGTH = 64;
const SCRYPT_KEYLEN = 64;
const SCRYPT_SALT_BYTES = 16;

const UNAUTHORIZED_BODY = Object.freeze({ error: 'unauthorized' });

function unauthorized(res) {
  res.status(401).json({ error: 'unauthorized' });
}

function parseApiKey(raw) {
  if (typeof raw !== 'string') return null;
  if (!raw.startsWith(API_KEY_PREFIX)) return null;
  const rest = raw.slice(API_KEY_PREFIX.length);
  const sep = rest.indexOf('_');
  if (sep <= 0) return null;
  const keyId = rest.slice(0, sep);
  const secret = rest.slice(sep + 1);
  if (!keyId || !secret) return null;
  if (!/^[0-9a-f]{64}$/i.test(secret)) return null;
  return { keyId, secret };
}

function scryptHash(secret, salt) {
  return crypto.scryptSync(secret, salt, SCRYPT_KEYLEN);
}

function constantTimeEqual(a, b) {
  const bufA = Buffer.isBuffer(a) ? a : Buffer.from(String(a), 'utf8');
  const bufB = Buffer.isBuffer(b) ? b : Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) {
    const padded = Buffer.alloc(bufA.length);
    crypto.timingSafeEqual(bufA, padded);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifySecret(secret, doc) {
  if (!doc || typeof doc !== 'object') return false;
  const salt = doc.secret_salt;
  const expected = doc.secret_hash;
  if (!salt || !expected) return false;
  let saltBuf;
  let expectedBuf;
  try {
    saltBuf = Buffer.from(salt, 'hex');
    expectedBuf = Buffer.from(expected, 'hex');
  } catch (err) {
    return false;
  }
  if (saltBuf.length === 0 || expectedBuf.length === 0) return false;
  let derived;
  try {
    derived = scryptHash(secret, saltBuf);
  } catch (err) {
    return false;
  }
  return constantTimeEqual(derived, expectedBuf);
}

function extractBearer(req) {
  const header = req && req.headers ? req.headers.authorization : undefined;
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return null;
  return match[1].trim();
}

function createAuthenticateMiddleware(options) {
  const opts = options || {};
  const store = opts.store;
  if (!store || typeof store.findOne !== 'function') {
    throw new TypeError('createAuthenticateMiddleware requires a store with findOne()');
  }

  return async function authenticate(req, res, next) {
    const raw = extractBearer(req);
    if (!raw) {
      unauthorized(res);
      return;
    }

    const parsed = parseApiKey(raw);
    if (!parsed) {
      unauthorized(res);
      return;
    }

    let doc;
    try {
      doc = await store.findOne({ key_id: parsed.keyId });
    } catch (err) {
      unauthorized(res);
      return;
    }

    if (!doc || doc.status !== 'active') {
      unauthorized(res);
      return;
    }

    if (!verifySecret(parsed.secret, doc)) {
      unauthorized(res);
      return;
    }

    const roles = Array.isArray(doc.roles) ? doc.roles.slice() : [];
    req.principal = {
      keyId: doc.key_id,
      tenantId: doc.tenant_id,
      roles,
    };

    if (typeof next === 'function') next();
  };
}

function generateSecret() {
  return crypto.randomBytes(SECRET_HEX_LENGTH / 2).toString('hex');
}

function generateKeyId() {
  return crypto.randomBytes(12).toString('hex');
}

function createKey(input) {
  const opts = input || {};
  const tenantId = opts.tenantId;
  if (typeof tenantId !== 'string' || tenantId.length === 0) {
    throw new TypeError('createKey requires a tenantId');
  }
  const roles = Array.isArray(opts.roles) ? opts.roles.slice() : [];
  const keyId = typeof opts.keyId === 'string' && opts.keyId.length > 0
    ? opts.keyId
    : generateKeyId();
  const secret = generateSecret();
  const salt = crypto.randomBytes(SCRYPT_SALT_BYTES);
  const secretHash = scryptHash(secret, salt);

  const doc = {
    key_id: keyId,
    tenant_id: tenantId,
    roles,
    secret_hash: secretHash.toString('hex'),
    secret_salt: salt.toString('hex'),
    status: 'active',
    created_at: new Date().toISOString(),
  };

  const plaintext = `${API_KEY_PREFIX}${keyId}_${secret}`;

  return { doc, plaintext };
}

module.exports = {
  API_KEY_PREFIX,
  UNAUTHORIZED_BODY,
  parseApiKey,
  verifySecret,
  extractBearer,
  createAuthenticateMiddleware,
  createKey,
};