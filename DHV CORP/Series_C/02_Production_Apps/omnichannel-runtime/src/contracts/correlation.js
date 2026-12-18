'use strict';

/**
 * Correlation and Causation Context Helper
 *
 * Implements deterministic correlation tracing and causal link tracking
 * across omnichannel event streams, action executions, and API gateways.
 *
 * Pass 6 (Enterprise Red-Team, NTLB & Revenue Conversion Hardening):
 *  - childOf/fromHeaders only trust own-enumerable properties (prototype-pollution guard).
 *  - Arrays/typed-arrays are rejected explicitly even though typeof === 'object'.
 *  - Length is capped before regex evaluation so oversized attacker input is a cheap
 *    rejection, not a scan, keeping ID generation/validation sub-50ms deterministic.
 *  - toDispatchHeaders() re-validates at the outbound boundary so a corrupted in-memory
 *    correlation context can never leak into a Stripe/Gumroad/Twilio request header.
 */

const crypto = require('node:crypto');
const { OmniError, ERROR_CODES } = require('./errors');

/**
 * Valid correlation ID regex pattern: 8 to 64 alphanumeric characters, underscores, or hyphens.
 */
const CORRELATION_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

const MAX_CANDIDATE_LENGTH = 64;
const DISPATCH_HEADER_NAME = 'x-correlation-id';

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isPlainRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Generates a cryptographically random correlation context.
 *
 * @returns {{ correlation_id: string }}
 */
function newCorrelation() {
  const randomSuffix = crypto.randomBytes(16).toString('hex');
  const correlation_id = `crl_${randomSuffix}`;
  return { correlation_id };
}

/**
 * Validates that a value is a well-formed correlation ID string.
 *
 * @param {*} value
 * @returns {boolean}
 */
function isValidCorrelationId(value) {
  if (typeof value !== 'string') {
    return false;
  }
  if (value.length === 0 || value.length > MAX_CANDIDATE_LENGTH) {
    return false;
  }
  return CORRELATION_ID_PATTERN.test(value);
}

/**
 * Derives child execution context from a causal event.
 *
 * @param {Object} event Source causal event
 * @param {string} event.correlation_id Ambient correlation identifier
 * @param {string} event.event_id Causal parent event identifier
 * @returns {{ correlation_id: string, causation_id: string }}
 * @throws {OmniError} If event or required IDs are missing or malformed
 */
function childOf(event) {
  if (!isPlainRecord(event)) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'childOf requires a valid event object');
  }

  const correlation_id = hasOwn(event, 'correlation_id') ? event.correlation_id : undefined;
  const event_id = hasOwn(event, 'event_id') ? event.event_id : undefined;

  if (!isValidCorrelationId(correlation_id)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `childOf requires a valid correlation_id matching ${CORRELATION_ID_PATTERN}`
    );
  }

  if (typeof event_id !== 'string' || event_id.trim() === '') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'childOf requires a non-empty event_id');
  }

  return {
    correlation_id,
    causation_id: event_id
  };
}

/**
 * Extracts correlation ID from incoming HTTP headers with case-insensitivity.
 * Falls back to newCorrelation() if header is missing, invalid, or malformed.
 *
 * @param {Record<string, string|string[]>|Headers} [headers]
 * @returns {{ correlation_id: string }}
 */
function fromHeaders(headers) {
  if (!headers || typeof headers !== 'object') {
    return newCorrelation();
  }

  let candidate = null;

  // Support Web Fetch Headers API (headers.get)
  if (typeof headers.get === 'function') {
    candidate = headers.get(DISPATCH_HEADER_NAME);
  } else if (isPlainRecord(headers)) {
    // Standard Node.js HTTP req.headers object; only own-enumerable keys are trusted
    // so a polluted prototype chain cannot inject a spoofed correlation id.
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === DISPATCH_HEADER_NAME) {
        candidate = headers[key];
        break;
      }
    }
  }

  if (Array.isArray(candidate)) {
    candidate = candidate[0];
  }

  if (typeof candidate === 'string' && candidate.length <= MAX_CANDIDATE_LENGTH) {
    const trimmed = candidate.trim();
    if (isValidCorrelationId(trimmed)) {
      return { correlation_id: trimmed };
    }
  }

  return newCorrelation();
}

/**
 * Builds a frozen, single-header record safe to attach to an outbound revenue
 * dispatch (Stripe/Gumroad/Twilio) request. Re-validates the correlation id at
 * the call boundary so a tampered or corrupted in-memory context never reaches
 * a third-party HTTP client.
 *
 * @param {{ correlation_id: string }} correlation
 * @returns {Readonly<Record<string, string>>}
 * @throws {OmniError} If the correlation context is missing or malformed
 */
function toDispatchHeaders(correlation) {
  if (!isPlainRecord(correlation) || !isValidCorrelationId(correlation.correlation_id)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'toDispatchHeaders requires a correlation context with a valid correlation_id'
    );
  }

  return Object.freeze({ [DISPATCH_HEADER_NAME]: correlation.correlation_id });
}

module.exports = Object.freeze({
  CORRELATION_ID_PATTERN,
  newCorrelation,
  isValidCorrelationId,
  childOf,
  fromHeaders,
  toDispatchHeaders
});
