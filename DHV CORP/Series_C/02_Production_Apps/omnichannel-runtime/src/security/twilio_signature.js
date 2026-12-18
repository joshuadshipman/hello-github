'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../contracts/errors');

/**
 * Computes standard Twilio HMAC-SHA1 signature.
 *
 * @param {string} authToken - Twilio Auth Token
 * @param {string} url - Full public URL of the webhook endpoint
 * @param {Record<string, any>} [params={}] - POST body or query parameter key-value pairs
 * @returns {string} Base64 encoded HMAC-SHA1 signature
 */
function computeSignature(authToken, url, params = {}) {
  if (!authToken || typeof authToken !== 'string') {
    throw new Error('authToken is required to compute Twilio signature');
  }
  if (!url || typeof url !== 'string') {
    throw new Error('url is required to compute Twilio signature');
  }

  let data = url;
  if (params && typeof params === 'object') {
    const keys = Object.keys(params).sort();
    for (const key of keys) {
      const val = params[key];
      data += key + (val !== undefined && val !== null ? String(val) : '');
    }
  }

  return crypto
    .createHmac('sha1', authToken)
    .update(Buffer.from(data, 'utf8'))
    .digest('base64');
}

/**
 * Verifies that a request originated from Twilio using constant-time comparison.
 *
 * @param {object} opts
 * @param {string} opts.authToken - Twilio Auth Token
 * @param {string} [opts.publicUrl] - Full public webhook URL
 * @param {string} [opts.url] - Alternate URL parameter
 * @param {Record<string, string>} [opts.headers={}] - HTTP request headers
 * @param {Record<string, any>} [opts.body={}] - HTTP request body / parameters
 * @param {Record<string, any>} [opts.params] - Alternate params object
 * @returns {boolean} True if signature is present and matches
 */
function verifyTwilioRequest(opts = {}) {
  const authToken = opts.authToken || opts.twilioAuthToken;
  const targetUrl = opts.publicUrl || opts.url || opts.publicBaseUrl;
  const headers = opts.headers || {};
  const params = opts.params !== undefined ? opts.params : (opts.body || {});

  if (!authToken || !targetUrl) {
    return false;
  }

  // Extract signature header (case-insensitive)
  let receivedSig = headers['x-twilio-signature'];
  if (!receivedSig) {
    for (const h of Object.keys(headers)) {
      if (h.toLowerCase() === 'x-twilio-signature') {
        receivedSig = headers[h];
        break;
      }
    }
  }

  if (Array.isArray(receivedSig)) {
    receivedSig = receivedSig[0];
  }

  if (!receivedSig || typeof receivedSig !== 'string') {
    return false;
  }

  const expectedSig = computeSignature(authToken, targetUrl, params);

  const receivedBuf = Buffer.from(receivedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  if (receivedBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(receivedBuf, expectedBuf);
}

/**
 * Responds with HTTP 403 in Express or standard HTTP response context.
 *
 * @param {object} res
 * @param {string} message
 */
function sendForbidden(res, message) {
  if (typeof res.status === 'function') {
    const chained = res.status(403);
    if (chained && typeof chained.send === 'function') {
      return chained.send(message);
    }
  }
  res.statusCode = 403;
  if (typeof res.send === 'function') {
    return res.send(message);
  }
  if (typeof res.end === 'function') {
    return res.end(message);
  }
}

/**
 * Express middleware for fail-closed Twilio request signature validation.
 *
 * @param {object} config - Configuration object (injected, zero external environment access)
 * @param {string} [config.profile] - Environment profile ('dev' | 'test' | 'staging' | 'production')
 * @param {string} [config.env] - Alternate environment indicator
 * @param {string} [config.twilioAuthToken] - Twilio Auth Token
 * @param {string} [config.authToken] - Alternate Twilio Auth Token property
 * @param {string} [config.publicBaseUrl] - Base public URL (e.g. 'https://voice.example.com')
 * @param {string} [config.publicUrl] - Alternate base public URL property
 * @param {boolean} [config.allowUnsigned] - Explicit bypass allowed only in dev/test
 * @returns {Function} Express middleware (req, res, next)
 */
function requireTwilioSignature(config = {}) {
  const rawProfile = config.profile || config.env || 'development';
  const profile = rawProfile.toLowerCase();
  const isProductionOrStaging = profile === 'production' || profile === 'prod' || profile === 'staging';

  const authToken = config.twilioAuthToken || config.authToken;
  const publicBaseUrl = config.publicBaseUrl || config.publicUrl;

  // Disallow allowUnsigned in staging / production
  if (isProductionOrStaging && config.allowUnsigned === true) {
    throw new OmniError(
      ERROR_CODES.PERMISSION_DENIED,
      `allowUnsigned=true is strictly forbidden in ${profile} profile`,
      { profile }
    );
  }

  // Startup fail-closed invariant
  if (isProductionOrStaging) {
    const missing = [];
    if (!authToken || typeof authToken !== 'string' || !authToken.trim()) {
      missing.push('twilioAuthToken');
    }
    if (!publicBaseUrl || typeof publicBaseUrl !== 'string' || !publicBaseUrl.trim()) {
      missing.push('publicBaseUrl');
    }

    if (missing.length > 0) {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        `Missing required Twilio configuration in ${profile} profile: ${missing.join(', ')}`,
        { missing, profile }
      );
    }
  }

  const isDevOrTest = ['dev', 'development', 'test'].includes(profile);
  const allowUnsigned = config.allowUnsigned === true && isDevOrTest;

  return function twilioSignatureMiddleware(req, res, next) {
    if (allowUnsigned) {
      return next();
    }

    if (!authToken || !publicBaseUrl) {
      return sendForbidden(res, 'Forbidden: Incomplete Twilio signature validation configuration');
    }

    let fullUrl;
    try {
      const relUrl = req.originalUrl || req.url || '';
      fullUrl = new URL(relUrl, publicBaseUrl).toString();
    } catch (_) {
      return sendForbidden(res, 'Forbidden: Malformed request URL');
    }

    const isValid = verifyTwilioRequest({
      authToken,
      publicUrl: fullUrl,
      headers: req.headers,
      body: req.body || {}
    });

    if (!isValid) {
      return sendForbidden(res, 'Forbidden: Invalid Twilio signature');
    }

    next();
  };
}

module.exports = {
  computeSignature,
  verifyTwilioRequest,
  requireTwilioSignature
};
