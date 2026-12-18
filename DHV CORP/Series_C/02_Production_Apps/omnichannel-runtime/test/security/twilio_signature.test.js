'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const {
  computeSignature,
  verifyTwilioRequest,
  requireTwilioSignature
} = require('../../src/security/twilio_signature');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

/**
 * Creates a mock Express request and response pair.
 */
function createMockHttp({
  method = 'POST',
  url = '/twilio/voice/inbound',
  originalUrl,
  headers = {},
  body = {}
} = {}) {
  const req = {
    method,
    url,
    originalUrl: originalUrl || url,
    headers: { ...headers },
    body: { ...body }
  };

  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    send(content) {
      this.body = content;
      return this;
    },
    json(content) {
      this.body = content;
      return this;
    },
    end(content) {
      if (content !== undefined) {
        this.body = content;
      }
      return this;
    }
  };

  return { req, res };
}

test('Twilio Signature Validation (OMNI-SEC-002)', async (suite) => {
  const authToken = '12345';
  const publicBaseUrl = 'https://mycompany.com';
  const fullUrl = 'https://mycompany.com/myapp.php?foo=1&bar=2';
  const canonicalParams = {
    CallSid: 'CA1234567890ABCDE',
    Caller: '+14158675310',
    Digits: '1234',
    From: '+14158675310',
    To: '+18005551212'
  };
  const canonicalExpectedSig = 'GvWf1cFY/Q7PnoempGyD5oXAezc=';

  await suite.test('Module structure and invariants', async (t) => {
    await t.test('twilio_signature.js does not contain process.env', () => {
      const filePath = path.join(__dirname, '../../src/security/twilio_signature.js');
      const content = fs.readFileSync(filePath, 'utf8');
      const matches = content.match(/process\.env/g);
      assert.equal(matches, null, 'Expected zero occurrences of process.env');
    });

    await t.test('twilio_signature.js contains timingSafeEqual', () => {
      const filePath = path.join(__dirname, '../../src/security/twilio_signature.js');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.ok(content.includes('timingSafeEqual'), 'Expected timingSafeEqual to be used');
    });
  });

  await suite.test('computeSignature', async (t) => {
    await t.test('matches Twilio canonical test vector', () => {
      const sig = computeSignature(authToken, fullUrl, canonicalParams);
      assert.equal(sig, canonicalExpectedSig);
    });

    await t.test('sorts parameter keys alphabetically', () => {
      const params1 = { z: 'last', a: 'first', m: 'middle' };
      const params2 = { a: 'first', m: 'middle', z: 'last' };
      const sig1 = computeSignature(authToken, 'https://example.com/webhook', params1);
      const sig2 = computeSignature(authToken, 'https://example.com/webhook', params2);
      assert.equal(sig1, sig2);
    });

    await t.test('handles empty or missing params', () => {
      const sig1 = computeSignature(authToken, 'https://example.com/webhook');
      const sig2 = computeSignature(authToken, 'https://example.com/webhook', {});
      assert.equal(sig1, sig2);
      assert.ok(typeof sig1 === 'string' && sig1.length > 0);
    });

    await t.test('handles numeric and empty string param values', () => {
      const sig = computeSignature(authToken, 'https://example.com/webhook', {
        count: 42,
        empty: ''
      });
      assert.ok(typeof sig === 'string' && sig.length > 0);
    });

    await t.test('throws if authToken is missing or invalid', () => {
      assert.throws(() => computeSignature('', 'https://example.com'), /authToken is required/);
      assert.throws(() => computeSignature(null, 'https://example.com'), /authToken is required/);
    });

    await t.test('throws if url is missing or invalid', () => {
      assert.throws(() => computeSignature('secret', ''), /url is required/);
      assert.throws(() => computeSignature('secret', null), /url is required/);
    });
  });

  await suite.test('verifyTwilioRequest', async (t) => {
    await t.test('returns true for valid signature with exact parameters', () => {
      const valid = verifyTwilioRequest({
        authToken,
        publicUrl: fullUrl,
        headers: { 'x-twilio-signature': canonicalExpectedSig },
        body: canonicalParams
      });
      assert.equal(valid, true);
    });

    await t.test('supports case-insensitive x-twilio-signature header', () => {
      const valid = verifyTwilioRequest({
        authToken,
        publicUrl: fullUrl,
        headers: { 'X-Twilio-Signature': canonicalExpectedSig },
        body: canonicalParams
      });
      assert.equal(valid, true);
    });

    await t.test('supports array-formatted signature header', () => {
      const valid = verifyTwilioRequest({
        authToken,
        publicUrl: fullUrl,
        headers: { 'x-twilio-signature': [canonicalExpectedSig] },
        body: canonicalParams
      });
      assert.equal(valid, true);
    });

    await t.test('returns false if signature header is missing', () => {
      const valid = verifyTwilioRequest({
        authToken,
        publicUrl: fullUrl,
        headers: {},
        body: canonicalParams
      });
      assert.equal(valid, false);
    });

    await t.test('returns false if body differs by 1 character (tampered)', () => {
      const tamperedParams = { ...canonicalParams, Digits: '1235' };
      const valid = verifyTwilioRequest({
        authToken,
        publicUrl: fullUrl,
        headers: { 'x-twilio-signature': canonicalExpectedSig },
        body: tamperedParams
      });
      assert.equal(valid, false);
    });

    await t.test('returns false if url differs', () => {
      const valid = verifyTwilioRequest({
        authToken,
        publicUrl: 'https://mycompany.com/other.php',
        headers: { 'x-twilio-signature': canonicalExpectedSig },
        body: canonicalParams
      });
      assert.equal(valid, false);
    });

    await t.test('returns false if signature length differs or malformed', () => {
      const valid = verifyTwilioRequest({
        authToken,
        publicUrl: fullUrl,
        headers: { 'x-twilio-signature': 'short_sig' },
        body: canonicalParams
      });
      assert.equal(valid, false);
    });

    await t.test('returns false if authToken or targetUrl is missing', () => {
      assert.equal(verifyTwilioRequest({ publicUrl: fullUrl }), false);
      assert.equal(verifyTwilioRequest({ authToken }), false);
    });
  });

  await suite.test('requireTwilioSignature middleware', async (t) => {
    await t.test('throws CONFIG_MISSING on production profile missing twilioAuthToken', () => {
      assert.throws(() => {
        requireTwilioSignature({
          profile: 'production',
          publicBaseUrl: 'https://voice.example.com'
        });
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, ERROR_CODES.CONFIG_MISSING);
        assert.ok(err.details.missing.includes('twilioAuthToken'));
        return true;
      });
    });

    await t.test('throws CONFIG_MISSING on production profile missing publicBaseUrl', () => {
      assert.throws(() => {
        requireTwilioSignature({
          profile: 'production',
          twilioAuthToken: 'secret_token'
        });
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, ERROR_CODES.CONFIG_MISSING);
        assert.ok(err.details.missing.includes('publicBaseUrl'));
        return true;
      });
    });

    await t.test('throws CONFIG_MISSING on staging profile missing config', () => {
      assert.throws(() => {
        requireTwilioSignature({
          profile: 'staging'
        });
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, ERROR_CODES.CONFIG_MISSING);
        return true;
      });
    });

    await t.test('throws PERMISSION_DENIED if allowUnsigned is set in production or staging', () => {
      assert.throws(() => {
        requireTwilioSignature({
          profile: 'production',
          twilioAuthToken: 'secret_token',
          publicBaseUrl: 'https://voice.example.com',
          allowUnsigned: true
        });
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, ERROR_CODES.PERMISSION_DENIED);
        return true;
      });

      assert.throws(() => {
        requireTwilioSignature({
          profile: 'staging',
          twilioAuthToken: 'secret_token',
          publicBaseUrl: 'https://voice.example.com',
          allowUnsigned: true
        });
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, ERROR_CODES.PERMISSION_DENIED);
        return true;
      });
    });

    await t.test('allows allowUnsigned=true in dev profile and calls next()', () => {
      const mw = requireTwilioSignature({
        profile: 'dev',
        allowUnsigned: true
      });

      const { req, res } = createMockHttp();
      let nextCalled = false;
      mw(req, res, () => {
        nextCalled = true;
      });

      assert.equal(nextCalled, true);
      assert.equal(res.statusCode, 200);
    });

    await t.test('fails closed with 403 when dev has allowUnsigned=false and missing credentials', () => {
      const mw = requireTwilioSignature({
        profile: 'dev',
        allowUnsigned: false
      });

      const { req, res } = createMockHttp();
      let nextCalled = false;
      mw(req, res, () => {
        nextCalled = true;
      });

      assert.equal(nextCalled, false);
      assert.equal(res.statusCode, 403);
      assert.ok(res.body.includes('Incomplete Twilio signature validation configuration'));
    });

    await t.test('valid signed request passes middleware and calls next()', () => {
      const mw = requireTwilioSignature({
        profile: 'production',
        twilioAuthToken: authToken,
        publicBaseUrl: publicBaseUrl
      });

      const { req, res } = createMockHttp({
        url: '/myapp.php?foo=1&bar=2',
        headers: { 'x-twilio-signature': canonicalExpectedSig },
        body: canonicalParams
      });

      let nextCalled = false;
      mw(req, res, () => {
        nextCalled = true;
      });

      assert.equal(nextCalled, true);
      assert.equal(res.statusCode, 200);
    });

    await t.test('request whose body differs by one character receives 403', () => {
      const mw = requireTwilioSignature({
        profile: 'production',
        twilioAuthToken: authToken,
        publicBaseUrl: publicBaseUrl
      });

      // Digits '1234' changed by one character to '1235'
      const tamperedParams = { ...canonicalParams, Digits: '1235' };
      const { req, res } = createMockHttp({
        url: '/myapp.php?foo=1&bar=2',
        headers: { 'x-twilio-signature': canonicalExpectedSig },
        body: tamperedParams
      });

      let nextCalled = false;
      mw(req, res, () => {
        nextCalled = true;
      });

      assert.equal(nextCalled, false);
      assert.equal(res.statusCode, 403);
      assert.ok(res.body.includes('Invalid Twilio signature'));
    });

    await t.test('request with missing x-twilio-signature receives 403', () => {
      const mw = requireTwilioSignature({
        profile: 'production',
        twilioAuthToken: authToken,
        publicBaseUrl: publicBaseUrl
      });

      const { req, res } = createMockHttp({
        url: '/myapp.php?foo=1&bar=2',
        headers: {},
        body: canonicalParams
      });

      let nextCalled = false;
      mw(req, res, () => {
        nextCalled = true;
      });

      assert.equal(nextCalled, false);
      assert.equal(res.statusCode, 403);
      assert.ok(res.body.includes('Invalid Twilio signature'));
    });

    await t.test('request with malformed url receives 403', () => {
      const mw = requireTwilioSignature({
        profile: 'test',
        twilioAuthToken: authToken,
        publicBaseUrl: 'not a valid url://'
      });

      const { req, res } = createMockHttp({
        url: 'http://[::1]:namedport',
        headers: { 'x-twilio-signature': canonicalExpectedSig },
        body: canonicalParams
      });

      let nextCalled = false;
      mw(req, res, () => {
        nextCalled = true;
      });

      assert.equal(nextCalled, false);
      assert.equal(res.statusCode, 403);
      assert.ok(res.body.includes('Malformed request URL'));
    });
  });
});
