'use strict';

/**
 * Field-level encryption helper for omnichannel-runtime.
 *
 * Envelope format (one string per encrypted field):
 *   v1:<keyId>:<iv b64>:<tag b64>:<ciphertext b64>
 *
 * - AES-256-GCM with a random 12-byte IV per encryption.
 * - The envelope prefix and keyId are bound as additional authenticated data,
 *   so tampering with any part of the envelope fails authentication.
 * - Keys are never read from the environment here. Callers supply a KeyProvider.
 *
 * KeyProvider port: { getKey(keyId) -> Buffer(32) }
 */

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../contracts/errors');

const FORMAT_PREFIX = 'v1';
const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const KEY_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
const DEFAULT_ENV_KEY_ID = 'env-dev';
const DEV_PROFILES = Object.freeze(['development', 'dev', 'test']);
// Field-level values are small, structured data (names, emails, tokens, etc.), never bulk
// payloads. These caps bound memory allocation for untrusted input and catch misuse where a
// caller accidentally routes a large blob through field-level crypto.
const MAX_FIELD_PLAINTEXT_BYTES = 256 * 1024;
const MAX_ENVELOPE_LENGTH = 1024 * 1024;

function invalid(message, details = {}) {
  return new OmniError(ERROR_CODES.VALIDATION_FAILED, message, details);
}

/**
 * Decodes base64 only when it is canonical (re-encoding yields the same text).
 * This rejects edits to unused trailing bits that would otherwise decode to the same bytes.
 * @returns {Buffer|null}
 */
function decodeCanonicalBase64(text) {
  if (typeof text !== 'string' || !BASE64_RE.test(text)) return null;
  const buf = Buffer.from(text, 'base64');
  return buf.toString('base64') === text ? buf : null;
}

function assertKeyId(keyId) {
  if (typeof keyId !== 'string' || !KEY_ID_RE.test(keyId)) {
    throw invalid('keyId must match /^[A-Za-z0-9_-]{1,64}$/', { keyId });
  }
}

function aadFor(keyId) {
  return Buffer.from(`${FORMAT_PREFIX}:${keyId}`, 'utf8');
}

function resolveKey(keys, keyId) {
  if (!keys || typeof keys.getKey !== 'function') {
    throw invalid('keys must implement getKey(keyId)');
  }
  const key = keys.getKey(keyId);
  if (!Buffer.isBuffer(key) || key.length !== KEY_BYTES) {
    throw invalid('key provider must return a 32-byte Buffer', { keyId });
  }
  return key;
}

function parseEnvelope(value) {
  if (typeof value !== 'string') throw invalid('encrypted value must be a string');
  if (value.length > MAX_ENVELOPE_LENGTH) {
    throw invalid('encrypted value exceeds maximum length', {
      length: value.length,
      maxLength: MAX_ENVELOPE_LENGTH
    });
  }
  const parts = value.split(':');
  if (parts.length !== 5 || parts[0] !== FORMAT_PREFIX) {
    throw invalid('encrypted value must have the form v1:<keyId>:<iv>:<tag>:<ciphertext>');
  }
  const [, keyId, ivB64, tagB64, ctB64] = parts;
  if (!KEY_ID_RE.test(keyId)) throw invalid('encrypted value has an invalid keyId');

  const iv = decodeCanonicalBase64(ivB64);
  if (!iv || iv.length !== IV_BYTES) throw invalid('encrypted value has an invalid iv');

  const tag = decodeCanonicalBase64(tagB64);
  if (!tag || tag.length !== TAG_BYTES) throw invalid('encrypted value has an invalid tag');

  const ciphertext = decodeCanonicalBase64(ctB64);
  if (!ciphertext) throw invalid('encrypted value has an invalid ciphertext');

  return { keyId, iv, tag, ciphertext };
}

/**
 * Encrypts a UTF-8 string field.
 * @param {string} plaintext
 * @param {{keyId: string, keys: {getKey(keyId: string): Buffer}}} options
 * @returns {string} envelope string
 */
function encryptField(plaintext, { keyId, keys } = {}) {
  if (typeof plaintext !== 'string') throw invalid('plaintext must be a string');
  if (Buffer.byteLength(plaintext, 'utf8') > MAX_FIELD_PLAINTEXT_BYTES) {
    throw invalid('plaintext exceeds maximum field size', {
      maxBytes: MAX_FIELD_PLAINTEXT_BYTES
    });
  }
  assertKeyId(keyId);
  const key = resolveKey(keys, keyId);

  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(aadFor(keyId));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    FORMAT_PREFIX,
    keyId,
    iv.toString('base64'),
    tag.toString('base64'),
    ciphertext.toString('base64')
  ].join(':');
}

/**
 * Decrypts an envelope produced by encryptField.
 * Any malformed part, wrong key or tampering raises OmniError VALIDATION_FAILED.
 * @param {string} value
 * @param {{keys: {getKey(keyId: string): Buffer}}} options
 * @returns {string} plaintext
 */
function decryptField(value, { keys } = {}) {
  const { keyId, iv, tag, ciphertext } = parseEnvelope(value);
  const key = resolveKey(keys, keyId);

  try {
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(aadFor(keyId));
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plaintext.toString('utf8');
  } catch (err) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'encrypted field failed authentication',
      { keyId, cause: err.message }
    );
  }
}

/**
 * Decrypts a value and re-encrypts it under newKeyId.
 * @param {string} value
 * @param {string} newKeyId
 * @param {{keys: {getKey(keyId: string): Buffer}}} options
 * @returns {string} envelope string under newKeyId
 */
function reencrypt(value, newKeyId, { keys } = {}) {
  const plaintext = decryptField(value, { keys });
  return encryptField(plaintext, { keyId: newKeyId, keys });
}

/**
 * Single-key KeyProvider for dev and test only. Takes the key from config, never from the environment.
 * @param {{profile: string, fieldKeyB64: string, keyId?: string}} config
 * @returns {{getKey(keyId: string): Buffer}}
 */
function envKeyProvider(config) {
  if (!config || typeof config !== 'object') {
    throw invalid('envKeyProvider config must be an object');
  }
  const profile = typeof config.profile === 'string' ? config.profile.toLowerCase() : '';
  if (!DEV_PROFILES.includes(profile)) {
    throw new OmniError(
      ERROR_CODES.UNSUPPORTED,
      `envKeyProvider is dev/test only; refused for profile "${config.profile}"`,
      { profile: config.profile }
    );
  }
  if (!config.fieldKeyB64) {
    throw new OmniError(ERROR_CODES.CONFIG_MISSING, 'envKeyProvider requires fieldKeyB64', {
      missing: ['fieldKeyB64']
    });
  }
  const key = decodeCanonicalBase64(config.fieldKeyB64);
  if (!key || key.length !== KEY_BYTES) {
    throw invalid('fieldKeyB64 must be canonical base64 for exactly 32 bytes');
  }
  const keyId = config.keyId === undefined ? DEFAULT_ENV_KEY_ID : config.keyId;
  assertKeyId(keyId);

  return Object.freeze({
    getKey(requested) {
      if (requested !== keyId) {
        throw new OmniError(ERROR_CODES.NOT_FOUND, `no field key for id "${requested}"`, {
          keyId: requested
        });
      }
      return Buffer.from(key);
    }
  });
}

module.exports = {
  FORMAT_PREFIX,
  KEY_BYTES,
  MAX_FIELD_PLAINTEXT_BYTES,
  MAX_ENVELOPE_LENGTH,
  encryptField,
  decryptField,
  reencrypt,
  envKeyProvider
};
