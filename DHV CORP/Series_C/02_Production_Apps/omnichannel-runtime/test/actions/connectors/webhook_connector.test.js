'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const {
  createWebhookConnector,
  computeWebhookSignature,
  verifyWebhookSignature
} = require('../../../src/actions/connectors/webhook_connector');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

describe('Signed Outbound Webhook Connector (OMNI-ACT-007)', () => {
  const secretKey = 'test-webhook-secret-key-007';
  const defaultUrl = 'https://api.partner.example.com/v1/webhook';
  const fixedIsoTime = '2026-10-02T12:00:00.000Z';
  const fixedClock = () => fixedIsoTime;

  describe('Configuration & Protocol Validation', () => {
    it('throws VALIDATION_FAILED when url is missing or not a string', () => {
      assert.throws(() => {
        createWebhookConnector({ secret: secretKey, fetchImpl: async () => {} });
      }, (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED);

      assert.throws(() => {
        createWebhookConnector({ url: '', secret: secretKey, fetchImpl: async () => {} });
      }, (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED);
    });

    it('enforces https:// protocol and rejects insecure http:// by default', () => {
      assert.throws(() => {
        createWebhookConnector({
          url: 'http://insecure.partner.example.com/webhook',
          secret: secretKey,
          fetchImpl: async () => {}
        });
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
        assert.match(err.message, /must be https:\/\//i);
        return true;
      });
    });

    it('allows http:// only when allowInsecureHttp is explicitly enabled', () => {
      const connector = createWebhookConnector({
        url: 'http://localhost:8080/webhook',
        secret: secretKey,
        fetchImpl: async () => ({
          status: 200,
          ok: true,
          json: async () => ({ id: 'ok-1' })
        }),
        allowInsecureHttp: true
      });
      assert.equal(typeof connector, 'function');
    });

    it('throws CONFIG_MISSING when secret is missing or empty', () => {
      assert.throws(() => {
        createWebhookConnector({
          url: defaultUrl,
          fetchImpl: async () => {}
        });
      }, (err) => err instanceof OmniError && err.code === ERROR_CODES.CONFIG_MISSING);
    });

    it('throws CONFIG_MISSING when fetchImpl is not a function and fetch is undefined', () => {
      assert.throws(() => {
        createWebhookConnector({
          url: defaultUrl,
          secret: secretKey,
          fetchImpl: null
        });
      }, (err) => err instanceof OmniError && err.code === ERROR_CODES.CONFIG_MISSING);
    });

    it('throws VALIDATION_FAILED when timeoutMs is non-positive or invalid', () => {
      assert.throws(() => {
        createWebhookConnector({
          url: defaultUrl,
          secret: secretKey,
          fetchImpl: async () => {},
          timeoutMs: -100
        });
      }, (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED);
    });
  });

  describe('Signature Computation and Verification Helpers', () => {
    it('computes deterministic HMAC-SHA256 signature for string and object payloads', () => {
      const payload = { action: 'lead.create', customer: 'Alice' };
      const sig1 = computeWebhookSignature(secretKey, fixedIsoTime, payload);
      const expectedSig = crypto
        .createHmac('sha256', secretKey)
        .update(`${fixedIsoTime}.${JSON.stringify(payload)}`)
        .digest('hex');

      assert.equal(sig1, expectedSig);
      assert.equal(typeof sig1, 'string');
      assert.equal(sig1.length, 64);
    });

    it('verifies signatures correctly and fails on invalid or tampered inputs', () => {
      const payload = { test: true };
      const sig = computeWebhookSignature(secretKey, fixedIsoTime, payload);

      assert.equal(verifyWebhookSignature(secretKey, fixedIsoTime, payload, sig), true);
      assert.equal(verifyWebhookSignature('wrong-secret', fixedIsoTime, payload, sig), false);
      assert.equal(verifyWebhookSignature(secretKey, '2026-10-02T13:00:00.000Z', payload, sig), false);
      assert.equal(verifyWebhookSignature(secretKey, fixedIsoTime, { test: false }, sig), false);
      assert.equal(verifyWebhookSignature(secretKey, fixedIsoTime, payload, 'invalid-hex'), false);
    });
  });

  describe('Outbound Request Dispatch & Headers', () => {
    it('sends POST request with exact headers: timestamp, signature, idempotency key', async () => {
      let capturedUrl = null;
      let capturedOptions = null;

      const mockFetch = async (url, options) => {
        capturedUrl = url;
        capturedOptions = options;
        return {
          status: 200,
          ok: true,
          json: async () => ({ id: 'lead_007', status: 'received' })
        };
      };

      const connector = createWebhookConnector({
        url: defaultUrl,
        secret: secretKey,
        fetchImpl: mockFetch,
        now: fixedClock
      });

      const payload = { customer_id: 'cust_99', event: 'contact.updated' };
      const result = await connector(payload, {
        idempotencyKey: 'idemp-custom-key-1'
      });

      assert.equal(capturedUrl, defaultUrl);
      assert.equal(capturedOptions.method, 'POST');
      assert.equal(capturedOptions.headers['content-type'], 'application/json');
      assert.equal(capturedOptions.headers['x-aa-timestamp'], fixedIsoTime);
      assert.equal(capturedOptions.headers['x-aa-idempotency-key'], 'idemp-custom-key-1');

      const expectedSig = computeWebhookSignature(secretKey, fixedIsoTime, payload);
      assert.equal(capturedOptions.headers['x-aa-signature'], expectedSig);
      assert.equal(capturedOptions.body, JSON.stringify(payload));

      assert.deepEqual(result, {
        external_ref: 'lead_007',
        data: { id: 'lead_007', status: 'received' }
      });
    });

    it('supports alias methods: .send(), .post(), .invoke(), and .dispatch()', async () => {
      const mockFetch = async () => ({
        status: 201,
        ok: true,
        json: async () => ({ id: 'ticket_44' })
      });

      const connector = createWebhookConnector({
        url: defaultUrl,
        secret: secretKey,
        fetchImpl: mockFetch
      });

      const res1 = await connector.send({ title: 'Task 1' });
      const res2 = await connector.post({ title: 'Task 2' });
      const res3 = await connector.invoke({ title: 'Task 3' });
      const res4 = await connector.dispatch({ title: 'Task 4' });

      assert.equal(res1.external_ref, 'ticket_44');
      assert.equal(res2.external_ref, 'ticket_44');
      assert.equal(res3.external_ref, 'ticket_44');
      assert.equal(res4.external_ref, 'ticket_44');
    });

    it('extracts external_ref when response contains external_ref instead of id', async () => {
      const mockFetch = async () => ({
        status: 200,
        ok: true,
        json: async () => ({ external_ref: 'claim_ref_99', details: 'processed' })
      });

      const connector = createWebhookConnector({
        url: defaultUrl,
        secret: secretKey,
        fetchImpl: mockFetch
      });

      const result = await connector({ test: true });
      assert.equal(result.external_ref, 'claim_ref_99');
      assert.deepEqual(result.data, { external_ref: 'claim_ref_99', details: 'processed' });
    });
  });

  describe('Error Handling & Invariants', () => {
    it('throws CONNECTOR_ERROR when HTTP status is non-2xx (e.g. 400, 404, 500)', async () => {
      const mockFetch = async () => ({
        status: 502,
        statusText: 'Bad Gateway',
        ok: false,
        json: async () => ({ error: 'upstream down' })
      });

      const connector = createWebhookConnector({
        url: defaultUrl,
        secret: secretKey,
        fetchImpl: mockFetch
      });

      await assert.rejects(async () => {
        await connector({ action: 'test' });
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, 'CONNECTOR_ERROR');
        assert.equal(err.details.status, 502);
        assert.match(err.message, /502/);
        return true;
      });
    });

    it('throws CONNECTOR_ERROR when 2xx response has invalid or non-JSON body', async () => {
      const mockFetch = async () => ({
        status: 200,
        ok: true,
        json: async () => {
          throw new SyntaxError('Unexpected token < in JSON at position 0');
        }
      });

      const connector = createWebhookConnector({
        url: defaultUrl,
        secret: secretKey,
        fetchImpl: mockFetch
      });

      await assert.rejects(async () => {
        await connector({ test: true });
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, 'CONNECTOR_ERROR');
        assert.match(err.message, /not valid JSON/i);
        return true;
      });
    });

    it('throws CONNECTOR_ERROR when 2xx JSON body misses both id and external_ref', async () => {
      const mockFetch = async () => ({
        status: 200,
        ok: true,
        json: async () => ({ status: 'pending', missing: 'id' })
      });

      const connector = createWebhookConnector({
        url: defaultUrl,
        secret: secretKey,
        fetchImpl: mockFetch
      });

      await assert.rejects(async () => {
        await connector({ test: true });
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, 'CONNECTOR_ERROR');
        assert.match(err.message, /missing required id/i);
        return true;
      });
    });

    it('throws TIMEOUT error when request exceeds timeoutMs and aborts fetch', async () => {
      const mockHangingFetch = async (url, options) => {
        return new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => {
            const err = new Error('The operation was aborted');
            err.name = 'AbortError';
            reject(err);
          });
        });
      };

      const connector = createWebhookConnector({
        url: defaultUrl,
        secret: secretKey,
        fetchImpl: mockHangingFetch,
        timeoutMs: 30
      });

      await assert.rejects(async () => {
        await connector({ test: true });
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, ERROR_CODES.TIMEOUT);
        assert.match(err.message, /timed out after 30ms/i);
        assert.equal(err.details.timeoutMs, 30);
        return true;
      });
    });

    it('INVARIANT: Response body is never logged raw to console', async () => {
      const sensitiveToken = 'SUPER_SECRET_PII_SSN_999_88_7777';
      const logs = [];
      const origLog = console.log;
      const origError = console.error;
      const origWarn = console.warn;

      console.log = (...args) => { logs.push(args.join(' ')); };
      console.error = (...args) => { logs.push(args.join(' ')); };
      console.warn = (...args) => { logs.push(args.join(' ')); };

      try {
        const mockFetchError = async () => ({
          status: 400,
          statusText: 'Bad Request',
          ok: false,
          json: async () => ({ secret_token: sensitiveToken })
        });

        const connector = createWebhookConnector({
          url: defaultUrl,
          secret: secretKey,
          fetchImpl: mockFetchError
        });

        await assert.rejects(async () => {
          await connector({ sensitive: true });
        });

        for (const logLine of logs) {
          assert.equal(
            logLine.includes(sensitiveToken),
            false,
            `Invariant violation: sensitive body logged raw in "${logLine}"`
          );
        }
      } finally {
        console.log = origLog;
        console.error = origError;
        console.warn = origWarn;
      }
    });
  });
});
