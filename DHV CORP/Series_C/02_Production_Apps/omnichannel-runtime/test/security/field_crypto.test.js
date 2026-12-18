'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const {
  encryptField,
  decryptField,
  reencrypt,
  envKeyProvider
} = require('../../src/security/field_crypto');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

function staticKeys(entries) {
  const map = new Map(Object.entries(entries));
  return {
    getKey(keyId) {
      if (!map.has(keyId)) throw new OmniError(ERROR_CODES.NOT_FOUND, `no key ${keyId}`);
      return map.get(keyId);
    }
  };
}

function flipChar(text) {
  return text.startsWith('A') ? `B${text.slice(1)}` : `A${text.slice(1)}`;
}

describe('Security: field_crypto (OMNI-SEC-009)', () => {
  const keyA = crypto.randomBytes(32);
  const keyB = crypto.randomBytes(32);
  const keys = staticKeys({ k1: keyA, k2: keyB });

  it('round-trips plaintext, including empty and non-ASCII strings', () => {
    for (const plaintext of ['123 Main St, Apt 4', '', 'José — ¿Sí? 🔒']) {
      const enc = encryptField(plaintext, { keyId: 'k1', keys });
      assert.equal(decryptField(enc, { keys }), plaintext);
    }
  });

  it('produces the v1:<keyId>:<iv>:<tag>:<ct> envelope with a 12-byte iv and 16-byte tag', () => {
    const enc = encryptField('hello', { keyId: 'k1', keys });
    const parts = enc.split(':');
    assert.equal(parts.length, 5);
    assert.equal(parts[0], 'v1');
    assert.equal(parts[1], 'k1');
    assert.equal(Buffer.from(parts[2], 'base64').length, 12);
    assert.equal(Buffer.from(parts[3], 'base64').length, 16);
  });

  it('two encryptions of the same plaintext under the same key differ', () => {
    const a = encryptField('same input', { keyId: 'k1', keys });
    const b = encryptField('same input', { keyId: 'k1', keys });
    assert.notEqual(a, b);
    assert.equal(decryptField(a, { keys }), 'same input');
    assert.equal(decryptField(b, { keys }), 'same input');
  });

  it('rejects a change to any single character of the iv, tag or ciphertext with VALIDATION_FAILED', () => {
    const enc = encryptField('tamper target 555-0100', { keyId: 'k1', keys });
    const parts = enc.split(':');
    for (const index of [2, 3, 4]) {
      for (let pos = 0; pos < parts[index].length; pos++) {
        const mutated = parts.slice();
        mutated[index] = parts[index].slice(0, pos) + flipChar(parts[index].slice(pos, pos + 1)) + parts[index].slice(pos + 1);
        assert.notEqual(mutated[index], parts[index]);
        assert.throws(
          () => decryptField(mutated.join(':'), { keys }),
          (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED,
          `part ${index} position ${pos} should be rejected`
        );
      }
    }
  });

  it('rejects a wrong key with VALIDATION_FAILED', () => {
    const enc = encryptField('secret', { keyId: 'k1', keys });
    const wrongKeys = staticKeys({ k1: keyB });
    assert.throws(
      () => decryptField(enc, { keys: wrongKeys }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });

  it('rejects malformed envelopes with VALIDATION_FAILED', () => {
    for (const bad of [null, 42, 'v2:k1:a:b:c', 'v1:k1:only-three', 'v1:bad id:AAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAA==:AA==']) {
      assert.throws(
        () => decryptField(bad, { keys }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    }
  });

  it('reencrypt moves a value to a new key id and still decrypts to the same plaintext', () => {
    const enc = encryptField('rotate me', { keyId: 'k1', keys });
    const rotated = reencrypt(enc, 'k2', { keys });
    assert.equal(rotated.split(':')[1], 'k2');
    assert.equal(decryptField(rotated, { keys }), 'rotate me');
  });

  it('envKeyProvider returns the configured key for its keyId and refuses others', () => {
    const fieldKeyB64 = keyA.toString('base64');
    const provider = envKeyProvider({ profile: 'development', fieldKeyB64, keyId: 'dev-1' });
    assert.deepEqual(provider.getKey('dev-1'), keyA);
    assert.throws(
      () => provider.getKey('other'),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.NOT_FOUND
    );
    const enc = encryptField('dev value', { keyId: 'dev-1', keys: provider });
    assert.equal(decryptField(enc, { keys: provider }), 'dev value');
  });

  it('envKeyProvider throws UNSUPPORTED for production', () => {
    assert.throws(
      () => envKeyProvider({ profile: 'production', fieldKeyB64: keyA.toString('base64') }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.UNSUPPORTED
    );
  });

  it('envKeyProvider rejects a key that is not 32 bytes of canonical base64', () => {
    assert.throws(
      () => envKeyProvider({ profile: 'test', fieldKeyB64: crypto.randomBytes(16).toString('base64') }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
    assert.throws(
      () => envKeyProvider({ profile: 'test' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.CONFIG_MISSING
    );
  });

  it('field_crypto.js never reads process.env', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../src/security/field_crypto.js'), 'utf8');
    assert.equal(src.match(/process\.env/g), null);
  });
});
