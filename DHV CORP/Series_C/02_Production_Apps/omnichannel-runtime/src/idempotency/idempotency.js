'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { assertRepository } = require('../persistence/ports');

const DEFAULT_TTL_MS = 86400000; // 24 hours

/**
 * Returns current timestamp in milliseconds from a clock instance.
 * @param {any} [clock]
 * @returns {number}
 */
function getClockNowMs(clock) {
  if (!clock || typeof clock.now !== 'function') {
    return Date.now();
  }
  const val = clock.now();
  if (val instanceof Date) {
    return val.getTime();
  }
  return typeof val === 'number' ? val : Number(val);
}

/**
 * Generates a deterministic SHA-256 hex digest from variable input parts.
 * @param {...any} parts
 * @returns {string} Hex string (64 characters)
 */
function buildKey(...parts) {
  if (!parts.length) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'buildKey requires at least one part'
    );
  }

  const serialized = parts.map((part) => {
    if (typeof part === 'string') return part;
    if (part === null || part === undefined) return String(part);
    if (typeof part === 'object') return JSON.stringify(part);
    return String(part);
  }).join(':');

  return crypto.createHash('sha256').update(serialized).digest('hex');
}

/**
 * Creates an idempotency service backed by repos.idempotency_keys and clock.
 * @param {Object} params
 * @param {Record<string, any>} params.repos
 * @param {any} [params.clock]
 * @returns {{ withIdempotency: Function, buildKey: Function }}
 */
function createIdempotency({ repos, clock }) {
  if (!repos || !repos.idempotency_keys) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'createIdempotency requires repos.idempotency_keys repository'
    );
  }

  assertRepository(repos.idempotency_keys, 'repos.idempotency_keys');

  /**
   * Tracks in-flight operations per composite key `${tenantId}:${key}`.
   * @type {Map<string, { state: string, checkPromise?: Promise<any> }>}
   */
  const inFlight = new Map();

  /**
   * Executes fn with idempotency protection.
   * @param {string} tenantId
   * @param {string} key
   * @param {() => Promise<any> | any} fn
   * @param {{ ttlMs?: number }} [options={}]
   * @returns {Promise<any>}
   */
  async function withIdempotency(tenantId, key, fn, options = {}) {
    if (typeof tenantId !== 'string' || tenantId.trim() === '') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `tenantId must be a non-empty string, got: ${typeof tenantId}`
      );
    }

    if (typeof key !== 'string' || key.trim() === '') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Idempotency key must be a non-empty string, got: ${typeof key}`
      );
    }

    if (typeof fn !== 'function') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `fn must be a function, got: ${typeof fn}`
      );
    }

    const ttlMs = typeof options?.ttlMs === 'number' && options.ttlMs >= 0
      ? options.ttlMs
      : DEFAULT_TTL_MS;

    const compositeKey = `${tenantId}:${key}`;
    const existingFlight = inFlight.get(compositeKey);

    if (existingFlight) {
      if (existingFlight.state === 'EXECUTING') {
        throw new OmniError(
          ERROR_CODES.IDEMPOTENCY_CONFLICT,
          `Concurrent operation in flight for idempotency key "${key}"`
        );
      }

      if (existingFlight.state === 'CHECKING' && existingFlight.checkPromise) {
        const checkResult = await existingFlight.checkPromise;
        if (checkResult.found && !checkResult.isExpired) {
          return checkResult.result;
        }
        throw new OmniError(
          ERROR_CODES.IDEMPOTENCY_CONFLICT,
          `Concurrent operation in flight for idempotency key "${key}"`
        );
      }
    }

    // Register CHECKING state to arbitrate concurrent callers
    let resolveCheck;
    const checkPromise = new Promise((resolve) => {
      resolveCheck = resolve;
    });

    const flightEntry = {
      state: 'CHECKING',
      checkPromise
    };
    inFlight.set(compositeKey, flightEntry);

    let existingDoc = null;
    try {
      existingDoc = await repos.idempotency_keys.get(tenantId, key);
    } catch (err) {
      inFlight.delete(compositeKey);
      resolveCheck({ found: false, isExpired: false });
      throw err;
    }

    const nowMs = getClockNowMs(clock);

    if (existingDoc && existingDoc.status === 'DONE') {
      const expiresAtMs = typeof existingDoc.expires_at === 'number'
        ? existingDoc.expires_at
        : (existingDoc.expires_at ? new Date(existingDoc.expires_at).getTime() : 0);

      const isExpired = expiresAtMs <= nowMs;

      if (!isExpired) {
        inFlight.delete(compositeKey);
        resolveCheck({ found: true, isExpired: false, result: existingDoc.result });
        return existingDoc.result;
      }
    }

    // Key is either not present or expired -> advance to EXECUTING
    flightEntry.state = 'EXECUTING';
    resolveCheck({ found: false, isExpired: true });

    let result;
    try {
      result = await fn();
    } catch (fnErr) {
      // On failure, remove in-flight marker without persisting anything
      inFlight.delete(compositeKey);
      throw fnErr;
    }

    // On success, persist to repos.idempotency_keys
    const expiresAt = getClockNowMs(clock) + ttlMs;
    const record = {
      key,
      status: 'DONE',
      result,
      expires_at: expiresAt,
      tenant_id: tenantId
    };

    try {
      await repos.idempotency_keys.put(tenantId, record);
    } finally {
      inFlight.delete(compositeKey);
    }

    return result;
  }

  return {
    withIdempotency,
    buildKey
  };
}

module.exports = {
  createIdempotency,
  buildKey,
  DEFAULT_TTL_MS
};
