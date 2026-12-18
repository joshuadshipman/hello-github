'use strict';

/**
 * Standard frozen enum of canonical runtime error codes.
 */
const ERROR_CODES = Object.freeze({
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  NOT_FOUND: 'NOT_FOUND',
  TENANT_SCOPE_VIOLATION: 'TENANT_SCOPE_VIOLATION',
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  CONSENT_REQUIRED: 'CONSENT_REQUIRED',
  RATE_LIMITED: 'RATE_LIMITED',
  PROVIDER_UNAVAILABLE: 'PROVIDER_UNAVAILABLE',
  TIMEOUT: 'TIMEOUT',
  CONFIG_MISSING: 'CONFIG_MISSING',
  UNSUPPORTED: 'UNSUPPORTED'
});

/**
 * Canonical domain error class for the omnichannel runtime.
 */
class OmniError extends Error {
  /**
   * @param {string} code - Canonical error code from ERROR_CODES
   * @param {string} message - Human-readable error description
   * @param {Record<string, any>} [details={}] - Structured metadata context
   */
  constructor(code, message, details = {}) {
    super(message || code);
    this.name = 'OmniError';
    this.code = code;
    this.details = details;

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, OmniError);
    }
  }
}

module.exports = {
  ERROR_CODES,
  OmniError
};
