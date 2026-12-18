'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Computes the HMAC-SHA256 signature for an outbound webhook request.
 * Specification: HMAC-SHA256(secret, timestamp + "." + body)
 *
 * @param {string} secret - Secret key for signing
 * @param {string|number} timestamp - Request timestamp (e.g. ISO 8601 string or epoch)
 * @param {string|object} body - Request payload (serialized JSON or string)
 * @returns {string} Hex-encoded HMAC-SHA256 signature
 */
function computeWebhookSignature(secret, timestamp, body) {
  if (!secret || typeof secret !== 'string') {
    throw new OmniError(
      ERROR_CODES.CONFIG_MISSING,
      'Webhook secret must be a non-empty string for signature computation'
    );
  }
  const bodyString = typeof body === 'string' ? body : JSON.stringify(body ?? {});
  const payloadToSign = `${timestamp}.${bodyString}`;
  return crypto.createHmac('sha256', secret).update(payloadToSign).digest('hex');
}

/**
 * Verifies an incoming or roundtrip webhook signature using constant-time comparison.
 *
 * @param {string} secret - Secret key used for signing
 * @param {string|number} timestamp - Request timestamp
 * @param {string|object} body - Request payload
 * @param {string} signature - Hex-encoded signature to verify
 * @returns {boolean} True if signature matches, false otherwise
 */
function verifyWebhookSignature(secret, timestamp, body, signature) {
  if (!secret || !signature || typeof signature !== 'string') {
    return false;
  }
  try {
    const expected = computeWebhookSignature(secret, timestamp, body);
    const expectedBuf = Buffer.from(expected, 'hex');
    const actualBuf = Buffer.from(signature, 'hex');
    if (expectedBuf.length !== actualBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  } catch (_) {
    return false;
  }
}

/**
 * Creates a signed outbound webhook connector.
 *
 * Invariants:
 * 1. Enforces https:// only (throws unless allowInsecureHttp is explicitly enabled).
 * 2. Injects headers: x-aa-timestamp, x-aa-signature, x-aa-idempotency-key, content-type: application/json.
 * 3. Returns { external_ref: id, data } on 2xx with JSON containing { id }.
 * 4. Throws OmniError with code CONNECTOR_ERROR or TIMEOUT on failure.
 * 5. Security/Privacy: Response body is NEVER logged raw.
 *
 * @param {object} options
 * @param {string} options.url - Target webhook URL (https required)
 * @param {string} options.secret - Shared signing secret
 * @param {Function} [options.fetchImpl] - Fetch implementation (defaults to global fetch)
 * @param {number} [options.timeoutMs=5000] - Timeout in milliseconds
 * @param {Function} [options.now] - Clock function returning Date or ISO string
 * @param {boolean} [options.allowInsecureHttp=false] - Explicit flag to allow http:// in test environments
 * @returns {Function} Callable connector function with .send, .post, .invoke methods
 */
function createWebhookConnector(options = {}) {
  const {
    url,
    secret,
    fetchImpl = (typeof fetch !== 'undefined' ? fetch : null),
    timeoutMs = 5000,
    now = () => new Date(),
    allowInsecureHttp = false
  } = options;

  if (!url || typeof url !== 'string') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'Webhook URL must be a non-empty string'
    );
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch (err) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Invalid webhook URL format: ${url}`
    );
  }

  const isHttps = parsedUrl.protocol === 'https:';
  const isHttp = parsedUrl.protocol === 'http:';

  if (!isHttps) {
    if (!isHttp || !allowInsecureHttp) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Insecure webhook URL: protocol must be https:// (got ${parsedUrl.protocol})`,
        { url }
      );
    }
  }

  if (!secret || typeof secret !== 'string') {
    throw new OmniError(
      ERROR_CODES.CONFIG_MISSING,
      'Webhook secret must be a non-empty string'
    );
  }

  if (!fetchImpl || typeof fetchImpl !== 'function') {
    throw new OmniError(
      ERROR_CODES.CONFIG_MISSING,
      'A valid fetch implementation is required'
    );
  }

  if (typeof timeoutMs !== 'number' || timeoutMs <= 0) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'timeoutMs must be a positive number'
    );
  }

  /**
   * Executes an outbound signed webhook request.
   *
   * @param {object|string} payload - JSON payload or serialized string
   * @param {object} [callOptions={}] - Per-call options
   * @param {string} [callOptions.idempotencyKey] - Custom idempotency key
   * @param {Record<string, string>} [callOptions.headers] - Additional request headers
   * @param {number} [callOptions.timeoutMs] - Override timeout
   * @returns {Promise<{ external_ref: string, data: object }>}
   */
  async function sendWebhook(payload, callOptions = {}) {
    const effectiveTimeoutMs = callOptions.timeoutMs || timeoutMs;

    const clockVal = typeof now === 'function' ? now() : new Date();
    const timestampStr = typeof clockVal === 'string'
      ? clockVal
      : (clockVal instanceof Date ? clockVal.toISOString() : new Date(clockVal).toISOString());

    const bodyString = typeof payload === 'string'
      ? payload
      : JSON.stringify(payload ?? {});

    const signature = computeWebhookSignature(secret, timestampStr, bodyString);

    const idempotencyKey = callOptions.idempotencyKey
      || callOptions.idempotency_key
      || (payload && typeof payload === 'object' && (payload.idempotency_key || payload.idempotencyKey))
      || crypto.randomUUID();

    const headers = {
      'content-type': 'application/json',
      'x-aa-timestamp': timestampStr,
      'x-aa-signature': signature,
      'x-aa-idempotency-key': String(idempotencyKey),
      ...(callOptions.headers || {})
    };

    const controller = new AbortController();
    let isTimedOut = false;
    const timer = setTimeout(() => {
      isTimedOut = true;
      controller.abort();
    }, effectiveTimeoutMs);

    let response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers,
        body: bodyString,
        signal: controller.signal
      });
    } catch (fetchErr) {
      if (isTimedOut || fetchErr.name === 'AbortError' || controller.signal.aborted) {
        throw new OmniError(
          ERROR_CODES.TIMEOUT,
          `Webhook request to ${url} timed out after ${effectiveTimeoutMs}ms`,
          { url, timeoutMs: effectiveTimeoutMs }
        );
      }
      throw new OmniError(
        'CONNECTOR_ERROR',
        `Webhook network error: ${fetchErr.message || 'fetch failed'}`,
        { url }
      );
    } finally {
      clearTimeout(timer);
    }

    if (!response || typeof response.status !== 'number') {
      throw new OmniError(
        'CONNECTOR_ERROR',
        'Webhook connector received invalid response object',
        { url }
      );
    }

    const is2xx = response.status >= 200 && response.status < 300;
    if (!is2xx) {
      // INVARIANT: Response body is NEVER logged raw.
      // We do not log response.text() or dump response payload into console or error message.
      throw new OmniError(
        'CONNECTOR_ERROR',
        `Webhook call failed with HTTP status ${response.status}`,
        {
          status: response.status,
          statusText: response.statusText || null,
          url
        }
      );
    }

    let parsedBody;
    try {
      parsedBody = await response.json();
    } catch (parseErr) {
      throw new OmniError(
        'CONNECTOR_ERROR',
        'Webhook response is not valid JSON',
        { status: response.status, url }
      );
    }

    if (!parsedBody || typeof parsedBody !== 'object') {
      throw new OmniError(
        'CONNECTOR_ERROR',
        'Webhook response body must be a JSON object',
        { status: response.status, url }
      );
    }

    const externalRef = parsedBody.id !== undefined
      ? String(parsedBody.id)
      : (parsedBody.external_ref !== undefined ? String(parsedBody.external_ref) : null);

    if (!externalRef) {
      throw new OmniError(
        'CONNECTOR_ERROR',
        'Webhook response missing required id or external_ref field',
        { status: response.status, url }
      );
    }

    return {
      external_ref: externalRef,
      data: parsedBody
    };
  }

  // Convenience aliases and metadata
  sendWebhook.send = sendWebhook;
  sendWebhook.post = sendWebhook;
  sendWebhook.invoke = sendWebhook;
  sendWebhook.dispatch = sendWebhook;
  sendWebhook.getUrl = () => url;
  sendWebhook.getTimeoutMs = () => timeoutMs;

  return sendWebhook;
}

module.exports = {
  createWebhookConnector,
  computeWebhookSignature,
  verifyWebhookSignature
};
