'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createServer } = require('./server');

function makeRequest(server, options, bodyData) {
  return new Promise((resolve, reject) => {
    const port = server.address().port;
    const req = http.request({
      hostname: '127.0.0.1',
      port: port,
      path: options.path || '/api/invoice/send',
      method: options.method || 'POST',
      headers: Object.assign({ 'connection': 'close' }, options.headers || {}),
      agent: false
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, body: json !== null ? json : data });
      });
    });
    req.on('error', reject);
    if (bodyData !== undefined && bodyData !== null) {
      req.write(typeof bodyData === 'string' ? bodyData : JSON.stringify(bodyData));
    }
    req.end();
  });
}

test('HVAC Invoice SMS Endpoint - Auth & E.164 verification suite', async (t) => {
  let sentCalls = [];
  let shouldFailSms = false;

  const fakeSmsSender = async (to, body) => {
    if (shouldFailSms) {
      throw new Error('Twilio upstream network gateway timeout');
    }
    sentCalls.push({ to, body });
    return { success: true, messageId: 'msg_test_123' };
  };

  const app = createServer({ smsSender: fakeSmsSender });
  const server = http.createServer(app);

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

  t.after(() => {
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
    server.close();
    server.unref();
  });

  t.beforeEach(() => {
    sentCalls = [];
    shouldFailSms = false;
  });

  // 1. Unconfigured API key returns 503
  await t.test('returns 503 when INVOICE_API_KEY is not set', async () => {
    const origKey = process.env.INVOICE_API_KEY;
    delete process.env.INVOICE_API_KEY;
    try {
      const res = await makeRequest(server, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': 'any' }
      }, { to: '+14699166767' });
      assert.equal(res.status, 503);
      assert.match(res.body.error, /INVOICE_API_KEY unconfigured/);
    } finally {
      if (origKey) process.env.INVOICE_API_KEY = origKey;
    }
  });

  // 2. Authentication failure via x-api-key (missing and wrong keys)
  await t.test('returns 401 when x-api-key is missing or invalid', async () => {
    process.env.INVOICE_API_KEY = 'secret-hvac-key-12345'; // secret-scanner:ignore
    try {
      const noKeyRes = await makeRequest(server, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      }, { to: '+14699166767' });
      assert.equal(noKeyRes.status, 401);
      assert.match(noKeyRes.body.error, /missing API key/);

      // Wrong key with same length
      const sameLenWrongKey = await makeRequest(server, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': 'secret-hvac-key-99999' }
      }, { to: '+14699166767' });
      assert.equal(sameLenWrongKey.status, 401);
      assert.match(sameLenWrongKey.body.error, /invalid API key/);

      // Wrong key with different length
      const diffLenWrongKey = await makeRequest(server, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': 'short' }
      }, { to: '+14699166767' });
      assert.equal(diffLenWrongKey.status, 401);
      assert.match(diffLenWrongKey.body.error, /invalid API key/);
    } finally {
      delete process.env.INVOICE_API_KEY;
    }
  });

  // 3. Authentication via Authorization: Bearer token
  await t.test('accepts Authorization: Bearer header and rejects invalid Bearer tokens', async () => {
    process.env.INVOICE_API_KEY = 'secret-hvac-key-12345'; // secret-scanner:ignore
    try {
      // Invalid Bearer token
      const invalidBearer = await makeRequest(server, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer wrong-bearer-token'
        }
      }, { to: '+14699166767' });
      assert.equal(invalidBearer.status, 401);

      // Valid Bearer token
      const validBearer = await makeRequest(server, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer secret-hvac-key-12345'
        }
      }, { to: '+14699166767', invoiceId: 'INV-BEARER-1' });
      assert.equal(validBearer.status, 200);
      assert.equal(validBearer.body.success, true);
      assert.equal(sentCalls.length, 1);
    } finally {
      delete process.env.INVOICE_API_KEY;
    }
  });

  // 4. Edge-case phone number verification (E.164 boundary enforcement)
  await t.test('returns 400 when destination phone is not valid E.164', async () => {
    process.env.INVOICE_API_KEY = 'secret-hvac-key-12345'; // secret-scanner:ignore
    const invalidPhones = [
      '',                     // Empty string
      '4699166767',           // Missing leading +
      '+0123456789',          // Leading 0 after + (E.164 requires [1-9])
      '+',                    // Just plus sign
      '+1 (469) 916-6767',    // Formatting symbols / spaces
      '+1469916CALL',         // Alphabetic letters
      '+12345678901234567',   // Over 15 digits (E.164 max length is 15)
      null,                   // Missing to property entirely
      14699166767,            // Number instead of string
      true,                   // Boolean
      {},                     // Object
      ['+14699166767']        // Array
    ];

    try {
      for (const phone of invalidPhones) {
        const payload = phone === null ? { amount: '100' } : { to: phone, amount: '100' };
        const res = await makeRequest(server, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': 'secret-hvac-key-12345'
          }
        }, payload);
        assert.equal(res.status, 400, `Expected 400 for phone: ${JSON.stringify(phone)}`);
        assert.match(res.body.error, /E\.164/, `Expected E.164 error message for phone: ${JSON.stringify(phone)}`);
      }
    } finally {
      delete process.env.INVOICE_API_KEY;
    }
  });

  // 5. Successful dispatch with complete payload
  await t.test('succeeds with 200 and dispatches SMS with full payload', async () => {
    process.env.INVOICE_API_KEY = 'secret-hvac-key-12345'; // secret-scanner:ignore
    try {
      const successRes = await makeRequest(server, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': 'secret-hvac-key-12345'
        }
      }, {
        to: '+14699166767',
        invoiceId: 'INV-2026-001',
        amount: '225.50',
        customerName: 'John Doe'
      });

      assert.equal(successRes.status, 200);
      assert.equal(successRes.body.success, true);
      assert.equal(successRes.body.to, '+14699166767');
      assert.equal(successRes.body.messageId, 'msg_test_123');
      assert.equal(sentCalls.length, 1);
      assert.equal(sentCalls[0].to, '+14699166767');
      assert.match(sentCalls[0].body, /John Doe/);
      assert.match(sentCalls[0].body, /INV-2026-001/);
      assert.match(sentCalls[0].body, /\$225\.50/);
      assert.match(sentCalls[0].body, /https:\/\/agentangel\.io\/invoice\/INV-2026-001/);
    } finally {
      delete process.env.INVOICE_API_KEY;
    }
  });

  // 6. Default fallback values for optional payload fields
  await t.test('falls back to default customerName, invoiceId, and amount when omitted', async () => {
    process.env.INVOICE_API_KEY = 'secret-hvac-key-12345'; // secret-scanner:ignore
    try {
      const res = await makeRequest(server, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': 'secret-hvac-key-12345'
        }
      }, {
        to: '+14699166767'
      });

      assert.equal(res.status, 200);
      assert.equal(sentCalls.length, 1);
      assert.match(sentCalls[0].body, /Hi Customer/);
      assert.match(sentCalls[0].body, /invoice #N\/A/);
      assert.match(sentCalls[0].body, /\$0\.00/);
    } finally {
      delete process.env.INVOICE_API_KEY;
    }
  });

  // 7. International E.164 phone support
  await t.test('supports international E.164 phone numbers (e.g. UK +44)', async () => {
    process.env.INVOICE_API_KEY = 'secret-hvac-key-12345'; // secret-scanner:ignore
    try {
      const res = await makeRequest(server, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': 'secret-hvac-key-12345'
        }
      }, {
        to: '+442071838750',
        invoiceId: 'INV-UK-99'
      });

      assert.equal(res.status, 200);
      assert.equal(sentCalls.length, 1);
      assert.equal(sentCalls[0].to, '+442071838750');
    } finally {
      delete process.env.INVOICE_API_KEY;
    }
  });

  // 8. SMS sender upstream failure returns 500
  await t.test('returns 500 when smsSender throws upstream dispatch error', async () => {
    process.env.INVOICE_API_KEY = 'secret-hvac-key-12345'; // secret-scanner:ignore
    shouldFailSms = true;
    try {
      const res = await makeRequest(server, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': 'secret-hvac-key-12345'
        }
      }, {
        to: '+14699166767',
        invoiceId: 'INV-ERR-500'
      });

      assert.equal(res.status, 500);
      assert.match(res.body.error, /SMS dispatch failed/);
      assert.match(res.body.error, /Twilio upstream network gateway timeout/);
    } finally {
      delete process.env.INVOICE_API_KEY;
    }
  });

  // 9. CORS preflight OPTIONS request
  await t.test('handles CORS preflight OPTIONS request with 204 and allowed headers', async () => {
    const res = await makeRequest(server, {
      method: 'OPTIONS',
      headers: {
        'Origin': 'https://agentangel.io',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'X-API-Key,Content-Type'
      }
    });

    assert.equal(res.status, 204);
    assert.equal(res.headers['access-control-allow-origin'], 'https://agentangel.io');
    assert.equal(res.headers['access-control-allow-methods'], 'GET,POST,OPTIONS');
    assert.match(res.headers['access-control-allow-headers'], /X-API-Key/i);
  });

  // 10. CORS origin filtering when ALLOWED_ORIGINS is configured
  await t.test('restricts CORS origin when ALLOWED_ORIGINS env is set', async () => {
    const origAllowed = process.env.ALLOWED_ORIGINS;
    process.env.ALLOWED_ORIGINS = 'https://agentangel.io,https://admin.agentangel.io';
    try {
      // Disallowed origin
      const disRes = await makeRequest(server, {
        method: 'OPTIONS',
        headers: { 'Origin': 'https://malicious-site.example.com' }
      });
      assert.equal(disRes.status, 204);
      assert.equal(disRes.headers['access-control-allow-origin'], undefined);

      // Allowed origin
      const okRes = await makeRequest(server, {
        method: 'OPTIONS',
        headers: { 'Origin': 'https://agentangel.io' }
      });
      assert.equal(okRes.status, 204);
      assert.equal(okRes.headers['access-control-allow-origin'], 'https://agentangel.io');
    } finally {
      if (origAllowed !== undefined) {
        process.env.ALLOWED_ORIGINS = origAllowed;
      } else {
        delete process.env.ALLOWED_ORIGINS;
      }
    }
  });

  // 11. Edge-case: Malformed JSON body in POST request returns 400
  await t.test('returns 400 when body contains malformed JSON', async () => {
    process.env.INVOICE_API_KEY = 'secret-hvac-key-12345'; // secret-scanner:ignore
    try {
      const res = await makeRequest(server, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': 'secret-hvac-key-12345'
        }
      }, '{malformed json syntax: invalid}');

      assert.equal(res.status, 400);
    } finally {
      delete process.env.INVOICE_API_KEY;
    }
  });

  // 12. Edge-case: Case-insensitive Bearer prefix in Authorization header
  await t.test('accepts lowercase bearer authorization header', async () => {
    process.env.INVOICE_API_KEY = 'secret-hvac-key-12345'; // secret-scanner:ignore
    try {
      const res = await makeRequest(server, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'bearer secret-hvac-key-12345'
        }
      }, { to: '+14699166767', invoiceId: 'INV-CASE-1' });

      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
    } finally {
      delete process.env.INVOICE_API_KEY;
    }
  });

  // 13. Edge-case: Unicode and special characters in customer name
  await t.test('handles unicode, quotes, and ampersands in customerName and invoiceId', async () => {
    process.env.INVOICE_API_KEY = 'secret-hvac-key-12345'; // secret-scanner:ignore
    try {
      const res = await makeRequest(server, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': 'secret-hvac-key-12345'
        }
      }, {
        to: '+14699166767',
        customerName: 'Renée O\'Connor & Sons ❄️',
        invoiceId: 'INV-2026-SPECIAL#42',
        amount: '1,250.00'
      });

      assert.equal(res.status, 200);
      assert.equal(sentCalls.length, 1);
      assert.match(sentCalls[0].body, /Renée O'Connor & Sons ❄️/);
      assert.match(sentCalls[0].body, /INV-2026-SPECIAL#42/);
    } finally {
      delete process.env.INVOICE_API_KEY;
    }
  });

  // 14. Edge-case: Default createServer options (instantiation and execution without explicit options)
  await t.test('createServer instantiates with default built-in smsSender', async () => {
    const defaultApp = createServer();
    const defaultServer = http.createServer(defaultApp);
    await new Promise(resolve => defaultServer.listen(0, '127.0.0.1', resolve));

    process.env.INVOICE_API_KEY = 'default-test-key'; // secret-scanner:ignore
    try {
      const res = await makeRequest(defaultServer, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': 'default-test-key'
        }
      }, { to: '+14699166767', invoiceId: 'INV-DEF-01' });

      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.match(res.body.messageId, /^msg_\d+/);
    } finally {
      delete process.env.INVOICE_API_KEY;
      if (typeof defaultServer.closeAllConnections === 'function') {
        defaultServer.closeAllConnections();
      }
      defaultServer.close();
      defaultServer.unref();
    }
  });

  // 15. Edge-case: Unhandled / non-existent routes return 404
  await t.test('returns 404 for unknown routes', async () => {
    const res = await makeRequest(server, {
      path: '/api/nonexistent/endpoint',
      method: 'GET'
    });
    assert.equal(res.status, 404);
  });

  // 16. Edge-case: Rejects non-POST HTTP methods on /api/invoice/send (GET, PUT, DELETE)
  await t.test('rejects unsupported HTTP methods on /api/invoice/send with 404', async () => {
    process.env.INVOICE_API_KEY = 'secret-hvac-key-12345'; // secret-scanner:ignore
    try {
      for (const method of ['GET', 'PUT', 'DELETE']) {
        const res = await makeRequest(server, {
          path: '/api/invoice/send',
          method: method,
          headers: { 'x-api-key': 'secret-hvac-key-12345' }
        });
        assert.equal(res.status, 404, `Expected 404 for method ${method}`);
      }
    } finally {
      delete process.env.INVOICE_API_KEY;
    }
  });

  // 17. Edge-case: Rejects empty Authorization headers with 401
  await t.test('rejects empty or whitespace-only Authorization header with 401', async () => {
    process.env.INVOICE_API_KEY = 'secret-hvac-key-12345'; // secret-scanner:ignore
    try {
      const resEmpty = await makeRequest(server, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': ''
        }
      }, { to: '+14699166767' });
      assert.equal(resEmpty.status, 401);
      assert.match(resEmpty.body.error, /missing API key/);

      const resBearerOnly = await makeRequest(server, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer   '
        }
      }, { to: '+14699166767' });
      assert.equal(resBearerOnly.status, 401);
      assert.match(resBearerOnly.body.error, /missing API key/);
    } finally {
      delete process.env.INVOICE_API_KEY;
    }
  });
});
