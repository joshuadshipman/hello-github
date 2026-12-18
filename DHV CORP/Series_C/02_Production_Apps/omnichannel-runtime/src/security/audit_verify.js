// RT/src/security/audit_verify.js
'use strict';

const crypto = require('crypto');

const MAX_CANONICALIZE_DEPTH = 64;

/**
 * Canonical JSON serialization with sorted keys for deterministic hashing.
 * Hardened (Pass 6) against adversarial payloads coming from revenue
 * webhooks (Stripe/Gumroad/Twilio) that may carry circular refs, BigInt,
 * or pathological nesting depth -- throws a controlled Error instead of
 * letting the Node process crash on an unhandled TypeError/RangeError.
 * @param {*} value
 * @param {number} [depth]
 * @returns {string}
 */
function canonicalize(value, depth) {
  const d = depth === undefined ? 0 : depth;
  if (d > MAX_CANONICALIZE_DEPTH) {
    throw new Error('canonicalize: max depth exceeded');
  }
  if (value === null || typeof value === 'undefined') {
    return 'null';
  }
  if (typeof value === 'bigint') {
    throw new Error('canonicalize: bigint is not hashable');
  }
  if (typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map((v) => canonicalize(v, d + 1)).join(',') + ']';
  }
  const keys = Object.keys(value).sort();
  const parts = keys.map((k) => JSON.stringify(k) + ':' + canonicalize(value[k], d + 1));
  return '{' + parts.join(',') + '}';
}

/**
 * Compute the hash of a record's payload (all fields except `hash`).
 * Never throws: adversarial/malformed payloads yield `null` so callers
 * (verifyChain) can treat them as a verification failure rather than a
 * process crash.
 * @param {object} record
 * @returns {string|null}
 */
function computeRecordHash(record) {
  try {
    const payload = {};
    for (const key of Object.keys(record)) {
      if (key === 'hash') continue;
      payload[key] = record[key];
    }
    return crypto.createHash('sha256').update(canonicalize(payload)).digest('hex');
  } catch (_err) {
    return null;
  }
}

/**
 * Verify an audit chain of records.
 *
 * Each record is expected to have:
 *   - `hash`: the record's own hash (sha256 hex of canonical payload)
 *   - `prev_hash`: the hash of the previous record (or null/undefined for the first)
 *
 * @param {Array<object>} records
 * @returns {{ok: boolean, broken_at: number|null}}
 */
function verifyChain(records) {
  if (!Array.isArray(records)) {
    return { ok: false, broken_at: 0 };
  }

  let expectedPrev = null;

  for (let i = 0; i < records.length; i++) {
    const record = records[i];

    if (record === null || typeof record !== 'object' || Array.isArray(record)) {
      return { ok: false, broken_at: i };
    }

    const prevHash = record.prev_hash === undefined ? null : record.prev_hash;
    if (prevHash !== expectedPrev) {
      return { ok: false, broken_at: i };
    }

    if (typeof record.hash !== 'string' || record.hash.length === 0) {
      return { ok: false, broken_at: i };
    }

    const computed = computeRecordHash(record);
    if (computed === null || computed !== record.hash) {
      return { ok: false, broken_at: i };
    }

    expectedPrev = record.hash;
  }

  return { ok: true, broken_at: null };
}

module.exports = {
  verifyChain,
  computeRecordHash,
  canonicalize,
};
