'use strict';

const CODES = Object.freeze(['PROVIDER_UNAVAILABLE', 'TIMEOUT']);

const REVENUE_PROVIDERS = Object.freeze(['stripe', 'gumroad', 'twilio']);
const RETRYABLE_CODES = Object.freeze(['PROVIDER_UNAVAILABLE', 'TIMEOUT']);

/**
 * Safe stringification for error messages. A bare `${code}` throws when code
 * is a Symbol (TypeError: Cannot convert a Symbol value to a string), which
 * would mask the intended "unknown OmniError code" guard behind an unrelated
 * crash -- a real adversarial red-team gap fixed in this pass.
 */
function describeBadCode(code) {
  if (typeof code === 'symbol') return code.toString();
  try {
    return String(code);
  } catch (e) {
    return Object.prototype.toString.call(code);
  }
}

/**
 * Typed error for the omnichannel runtime. `code` is one of CODES.
 */
class OmniError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {{cause?: unknown}} [opts]
   */
  constructor(code, message, opts = {}) {
    if (!opts || typeof opts !== 'object') opts = {};
    super(message, opts);
    if (typeof code !== 'string' || !CODES.includes(code)) {
      throw new Error(`unknown OmniError code: ${describeBadCode(code)}`);
    }
    this.name = 'OmniError';
    this.code = code;
  }

  /**
   * Whether a checkout/dispatch caller (Stripe, Gumroad, Twilio) may safely
   * retry the operation that produced this error.
   * @returns {boolean}
   */
  isRetryable() {
    return RETRYABLE_CODES.includes(this.code);
  }

  /**
   * Redacted JSON view. Deliberately omits `cause`, which may wrap a raw
   * provider payload (Stripe/Gumroad/Twilio responses can embed tokens or
   * card data in free-text fields) -- adversarial-safe for logging.
   * @returns {{name: string, code: string, message: string, retryable: boolean}}
   */
  toJSON() {
    return { name: this.name, code: this.code, message: this.message, retryable: this.isRetryable() };
  }

  /**
   * Classifies a raw revenue-provider failure into an OmniError without ever
   * attaching the raw provider payload as `cause`.
   * @param {'stripe'|'gumroad'|'twilio'} provider
   * @param {{status?: number}} [providerError]
   * @returns {OmniError}
   */
  static fromProviderError(provider, providerError) {
    if (typeof provider !== 'string' || !REVENUE_PROVIDERS.includes(provider)) {
      throw new Error(`unknown revenue provider: ${provider}`);
    }
    const status = providerError && typeof providerError === 'object' ? providerError.status : undefined;
    const code = status === 408 || status === 504 ? 'TIMEOUT' : 'PROVIDER_UNAVAILABLE';
    const detail = code === 'TIMEOUT' ? 'request timed out' : 'checkout/dispatch unavailable';
    return new OmniError(code, `${provider} ${detail}`);
  }
}

module.exports = { OmniError, CODES };
