'use strict';

/**
 * [Compliance Anchor]: file:///C:/Users/17549/antigravity/DHV%20CORP/Series_C/02_Production_Apps/LeadRecall/d1/test_d1_auth.js
 * [PASS 7] OSINT/Mirofish Live Integration & Zero-Slop Stress Verification
 * Jarvis/JEV Non-LLM Deterministic Signal Routing, Bilingual EN/ES Parity, High-Concurrency Stress
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const {
  createApp,
  timingSafeEqualStrings,
  TELEMETRY_CONTRACT_VERSION,
  buildD1TelemetryContract,
  validateD1TelemetryContract,
  JEV_DETERMINISTIC_ROUTES,
  routeDeterministicSignal,
  validateBilingualParity,
  BILINGUAL_TRIGGERS,
  buildJourneySignal,
  detectCodeSwitch,
  extractDigitsWithCorrections,
  assessAudioQuality,
  detectPriceObjection,
} = require('./engine');

/**
 * Helper to make HTTP requests against an active test server.
 */
function makeRequest(server, { method = 'GET', path = '/', headers = {} }, body = null) {
  return new Promise((resolve, reject) => {
    const address = server.address();
    const port = address.port;
    const reqHeaders = { ...headers };
    let payload = null;

    if (body !== null && body !== undefined) {
      if (typeof body === 'object') {
        payload = JSON.stringify(body);
        if (!reqHeaders['content-type'] && !reqHeaders['Content-Type']) {
          reqHeaders['content-type'] = 'application/json';
        }
      } else {
        payload = String(body);
      }
      reqHeaders['content-length'] = Buffer.byteLength(payload);
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers: reqHeaders,
      },
      (res) => {
        let rawBody = '';
        res.on('data', (chunk) => {
          rawBody += chunk;
        });
        res.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(rawBody);
          } catch (_) {}
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            rawBody,
            json,
          });
        });
      }
    );

    req.on('error', reject);
    if (payload) {
      req.write(payload);
    }
    req.end();
  });
}

test('timingSafeEqualStrings unit tests', () => {
  assert.equal(timingSafeEqualStrings('hello', 'hello'), true);
  assert.equal(timingSafeEqualStrings('hello', 'world'), false);
  assert.equal(timingSafeEqualStrings('short', 'longer_string'), false);
  assert.equal(timingSafeEqualStrings('secret-key-12345', 'secret-key-12345'), true);
  assert.equal(timingSafeEqualStrings('secret-key-12345', 'secret-key-12346'), false);
  assert.equal(timingSafeEqualStrings(null, 'test'), false);
  assert.equal(timingSafeEqualStrings('test', undefined), false);
  assert.equal(timingSafeEqualStrings(123, 123), false);
});

test('D1 Webhook & API Auth Integration Suite', async (t) => {
  const app = createApp();
  const server = http.createServer(app);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  const originalEnv = {
    TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
    D1_SKIP_WEBHOOK_AUTH: process.env.D1_SKIP_WEBHOOK_AUTH,
    NODE_ENV: process.env.NODE_ENV,
    D1_API_KEY: process.env.D1_API_KEY,
  };

  t.after(() => {
    // Restore environment
    for (const [key, val] of Object.entries(originalEnv)) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
    server.close();
  });

  await t.test('Webhook: fails closed (503) when TWILIO_AUTH_TOKEN is unset and skip unset', async () => {
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.D1_SKIP_WEBHOOK_AUTH;
    process.env.NODE_ENV = 'test';

    const res = await makeRequest(server, { method: 'POST', path: '/webhook/twilio' });
    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.json, { error: 'webhook auth unavailable' });
  });

  await t.test('Webhook: fails closed (503) when TWILIO_AUTH_TOKEN is unset even if skip=1 when NODE_ENV=production', async () => {
    delete process.env.TWILIO_AUTH_TOKEN;
    process.env.D1_SKIP_WEBHOOK_AUTH = '1';
    process.env.NODE_ENV = 'production';

    const res = await makeRequest(server, { method: 'POST', path: '/webhook/twilio' });
    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.json, { error: 'webhook auth unavailable' });
  });

  await t.test('Webhook: bypasses (200) when TWILIO_AUTH_TOKEN is unset IF skip=1 AND NODE_ENV != production', async () => {
    delete process.env.TWILIO_AUTH_TOKEN;
    process.env.D1_SKIP_WEBHOOK_AUTH = '1';
    process.env.NODE_ENV = 'development';

    const res = await makeRequest(server, { method: 'POST', path: '/webhook/twilio' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json.ok, true);
    assert.ok(res.json.journeySignal, 'Must return journeySignal');
  });

  await t.test('Webhook: rejects (403) when TWILIO_AUTH_TOKEN is set but signature header is missing', async () => {
    process.env.TWILIO_AUTH_TOKEN = 'test-auth-token-123';
    delete process.env.D1_SKIP_WEBHOOK_AUTH;

    const res = await makeRequest(server, { method: 'POST', path: '/webhook/twilio' });
    assert.equal(res.statusCode, 403);
    assert.deepEqual(res.json, { error: 'invalid signature' });
  });

  await t.test('Webhook: rejects (403) when signature does not match token', async () => {
    process.env.TWILIO_AUTH_TOKEN = 'test-auth-token-123';
    delete process.env.D1_SKIP_WEBHOOK_AUTH;

    const res = await makeRequest(server, {
      method: 'POST',
      path: '/webhook/twilio',
      headers: { 'X-Twilio-Signature': 'bogus-signature-abc' },
    });
    assert.equal(res.statusCode, 403);
    assert.deepEqual(res.json, { error: 'invalid signature' });
  });

  await t.test('Webhook: accepts (200) when signature matches valid HMAC-SHA1', async () => {
    const token = 'test-auth-token-123';
    process.env.TWILIO_AUTH_TOKEN = token;
    delete process.env.D1_SKIP_WEBHOOK_AUTH;

    const fullUrl = `http://127.0.0.1:${port}/webhook/twilio`;
    const signature = crypto
      .createHmac('sha1', token)
      .update(Buffer.from(fullUrl, 'utf8'))
      .digest('base64');

    const res = await makeRequest(server, {
      method: 'POST',
      path: '/webhook/twilio',
      headers: {
        'X-Twilio-Signature': signature,
        host: `127.0.0.1:${port}`,
      },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json.ok, true);
    assert.ok(res.json.journeySignal, 'Must return journeySignal');
    assert.ok(res.json.telemetry, 'Must return telemetry contract');
    assert.equal(res.json.telemetry.contractVersion, TELEMETRY_CONTRACT_VERSION);
  });

  await t.test('Webhook: accepts (200) when signature matches raw path fallback HMAC-SHA1', async () => {
    const token = 'test-auth-token-123';
    process.env.TWILIO_AUTH_TOKEN = token;
    delete process.env.D1_SKIP_WEBHOOK_AUTH;

    const rawPath = '/webhook/twilio';
    const signature = crypto
      .createHmac('sha1', token)
      .update(Buffer.from(rawPath, 'utf8'))
      .digest('base64');

    const res = await makeRequest(server, {
      method: 'POST',
      path: '/webhook/twilio',
      headers: {
        'X-Twilio-Signature': signature,
      },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json.ok, true);
    assert.ok(res.json.journeySignal, 'Must return journeySignal');
  });

  await t.test('API: fails closed (503) when D1_API_KEY is missing in environment', async () => {
    delete process.env.D1_API_KEY;

    const res1 = await makeRequest(server, { method: 'GET', path: '/api/customers' });
    assert.equal(res1.statusCode, 503);
    assert.deepEqual(res1.json, { error: 'api auth unavailable' });

    const res2 = await makeRequest(server, { method: 'GET', path: '/api/customers/cust-123' });
    assert.equal(res2.statusCode, 503);

    const res3 = await makeRequest(server, { method: 'POST', path: '/api/customers/cust-123/send' });
    assert.equal(res3.statusCode, 503);
  });

  await t.test('API: rejects (401) when x-api-key is missing or invalid', async () => {
    process.env.D1_API_KEY = 'correct-super-secret-key-999';

    // Missing header
    const resNoHeader = await makeRequest(server, { method: 'GET', path: '/api/customers' });
    assert.equal(resNoHeader.statusCode, 401);
    assert.deepEqual(resNoHeader.json, { error: 'unauthorized' });

    // Invalid header
    const resBadHeader = await makeRequest(server, {
      method: 'GET',
      path: '/api/customers',
      headers: { 'x-api-key': 'wrong-key-000' },
    });
    assert.equal(resBadHeader.statusCode, 401);
    assert.deepEqual(resBadHeader.json, { error: 'unauthorized' });
  });

  await t.test('API: accepts (200) on all /api routes when valid x-api-key is provided', async () => {
    process.env.D1_API_KEY = 'correct-super-secret-key-999';
    const authHeaders = { 'x-api-key': 'correct-super-secret-key-999' };

    // GET /api/customers
    const resList = await makeRequest(server, {
      method: 'GET',
      path: '/api/customers',
      headers: authHeaders,
    });
    assert.equal(resList.statusCode, 200);
    assert.deepEqual(resList.json, { customers: [] });

    // GET /api/customers/:id
    const resGet = await makeRequest(server, {
      method: 'GET',
      path: '/api/customers/cust-xyz-888',
      headers: authHeaders,
    });
    assert.equal(resGet.statusCode, 200);
    assert.deepEqual(resGet.json, { id: 'cust-xyz-888' });

    // POST /api/customers/:id/send
    const resSend = await makeRequest(server, {
      method: 'POST',
      path: '/api/customers/cust-xyz-888/send',
      headers: authHeaders,
      body: { message: 'hello world' },
    });
    assert.equal(resSend.statusCode, 200);
    assert.deepEqual(resSend.json, { ok: true, id: 'cust-xyz-888' });
  });

  await t.test('API: accepts (200) with X-D1-API-Key header alias', async () => {
    process.env.D1_API_KEY = 'correct-super-secret-key-999';
    const res = await makeRequest(server, {
      method: 'GET',
      path: '/api/customers',
      headers: { 'X-D1-API-Key': 'correct-super-secret-key-999' },
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json, { customers: [] });
  });
});

// =========================================================================
// [PASS 7] OSINT/Mirofish Live Integration & Zero-Slop Stress Verification
// =========================================================================

test('Pass 7: Cross-module telemetry contract generation & validation', () => {
  assert.equal(typeof TELEMETRY_CONTRACT_VERSION, 'string');
  assert.equal(TELEMETRY_CONTRACT_VERSION, 'd1-leadrecall-telemetry-v1');

  const contract = buildD1TelemetryContract({
    traceId: 'tr_test_leadrecall_001',
    tenant: 'tenant-leadrecall-alpha',
    latencyMs: 15,
    mirofishFrictionScore: 0.05,
    osintRiskLevel: 'LOW',
    journeySignal: {
      codeSwitched: false,
      digitsCorrected: false,
      lowConfidenceAudio: false,
      priceObjection: false,
    },
    jevRouting: {
      action: 'JEV_FAST_HEALTH',
      deterministic: true,
      llmInvoked: false,
    },
  });

  assert.ok(contract && typeof contract === 'object');
  assert.ok(Object.isFrozen(contract));
  assert.equal(contract.contractVersion, 'd1-leadrecall-telemetry-v1');
  assert.equal(contract.traceId, 'tr_test_leadrecall_001');
  assert.equal(contract.tenant, 'tenant-leadrecall-alpha');
  assert.equal(contract.latencyMs, 15);
  assert.equal(contract.degraded, false);
  assert.equal(contract.mirofish.pass, true);
  assert.equal(contract.mirofish.frictionScore, 0.05);
  assert.equal(contract.osint.riskLevel, 'LOW');

  assert.equal(validateD1TelemetryContract(contract), true);

  // Negative validation tests
  assert.equal(validateD1TelemetryContract(null), false);
  assert.equal(validateD1TelemetryContract({}), false);
  assert.equal(validateD1TelemetryContract({ ...contract, contractVersion: 'invalid-v9' }), false);
  assert.equal(validateD1TelemetryContract({ ...contract, traceId: 'invalid_no_prefix' }), false);
  assert.equal(validateD1TelemetryContract({ ...contract, latencyMs: '15' }), false);
  assert.equal(validateD1TelemetryContract({ ...contract, osint: { riskLevel: 'EXTREME' } }), false);
});

test('Pass 7: Jarvis/JEV non-LLM deterministic signal routing table', () => {
  assert.ok(JEV_DETERMINISTIC_ROUTES && typeof JEV_DETERMINISTIC_ROUTES === 'object');
  assert.ok(Object.isFrozen(JEV_DETERMINISTIC_ROUTES));

  const expectedSignals = [
    'HEALTH_CHECK',
    'PING',
    'EMERGENCY_STOP',
    'STATUTORY_DISCLOSURE',
    'LOCALE_SWITCH_ES',
    'LOCALE_SWITCH_EN',
    'PRICE_OBJECTION_RETENTION',
    'UNKNOWN',
  ];

  for (const sig of expectedSignals) {
    assert.ok(Object.prototype.hasOwnProperty.call(JEV_DETERMINISTIC_ROUTES, sig), `Missing route for signal: ${sig}`);
    const r = JEV_DETERMINISTIC_ROUTES[sig];
    assert.equal(r.llmInvoked, false, `Signal ${sig} must NOT invoke LLM`);
    assert.equal(r.deterministic, true, `Signal ${sig} must be deterministic`);
    assert.ok(r.action.startsWith('JEV_'), `Signal ${sig} action must start with JEV_`);
  }

  // Routing lookups
  assert.equal(routeDeterministicSignal('health').action, 'JEV_FAST_HEALTH');
  assert.equal(routeDeterministicSignal('ping').action, 'JEV_FAST_HEALTH');
  assert.equal(routeDeterministicSignal('emergency').action, 'JEV_HALT_CALL');
  assert.equal(routeDeterministicSignal('alto').action, 'JEV_HALT_CALL');
  assert.equal(routeDeterministicSignal('disclosure').action, 'JEV_SERVE_STATUTORY');
  assert.equal(routeDeterministicSignal('aviso legal').action, 'JEV_SERVE_STATUTORY');
  assert.equal(routeDeterministicSignal('spanish').action, 'JEV_SET_LOCALE_ES');
  assert.equal(routeDeterministicSignal('español').action, 'JEV_SET_LOCALE_ES');
  assert.equal(routeDeterministicSignal('english').action, 'JEV_SET_LOCALE_EN');
  assert.equal(routeDeterministicSignal('too expensive').action, 'JEV_PRICE_RETENTION_SCRIPT');
  assert.equal(routeDeterministicSignal('muy caro').action, 'JEV_PRICE_RETENTION_SCRIPT');
  assert.equal(routeDeterministicSignal('gibberish unknown').action, 'JEV_UNKNOWN_SIGNAL_NOOP');
});

test('Pass 7: Bilingual EN/ES parity & journey signal extraction', () => {
  assert.equal(typeof validateBilingualParity, 'function');
  const parity = validateBilingualParity();
  assert.equal(parity.ok, true, `Bilingual parity check failed: ${JSON.stringify(parity.mismatches)}`);
  assert.ok(parity.enCount >= 8, 'EN triggers must be >= 8');
  assert.ok(parity.esCount >= 8, 'ES triggers must be >= 8');

  // Multi-turn bilingual journey signal extraction
  const enSignals = buildJourneySignal({
    Digits: '555 556',
    SpeechResult: 'I need help, it is urgent and too expensive',
    Confidence: '0.85',
  });
  assert.equal(enSignals.digitsCorrected, true);
  assert.equal(enSignals.finalDigits, '556');
  assert.equal(enSignals.priceObjection, true);
  assert.equal(enSignals.lowConfidenceAudio, false);

  const esSignals = buildJourneySignal({
    Digits: '123 456',
    SpeechResult: 'Hola necesito ayuda urgente pero es muy caro por favor',
    Confidence: '0.92',
  });
  assert.equal(esSignals.digitsCorrected, true);
  assert.equal(esSignals.finalDigits, '456');
  assert.equal(esSignals.priceObjection, true);
  assert.ok(esSignals.matchedSpanishTerms.length >= 3);

  // Roadside noisy audio assessment
  const noisySignals = buildJourneySignal({
    SpeechResult: 'garbled static roadside noise',
    Confidence: '0.22',
  });
  assert.equal(noisySignals.lowConfidenceAudio, true);
});

test('Pass 7: High-concurrency stress resilience', async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  const originalEnv = {
    TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
    D1_SKIP_WEBHOOK_AUTH: process.env.D1_SKIP_WEBHOOK_AUTH,
    D1_API_KEY: process.env.D1_API_KEY,
  };

  const token = 'stress-secret-token-pass7';
  process.env.TWILIO_AUTH_TOKEN = token;
  delete process.env.D1_SKIP_WEBHOOK_AUTH;
  process.env.D1_API_KEY = 'stress-api-key-pass7';

  try {
    const N = 100;
    const requests = [];
    const fullUrl = `http://127.0.0.1:${port}/webhook/twilio`;

    const start = Date.now();
    for (let i = 0; i < N; i++) {
      const isEs = i % 2 === 0;
      const speech = isEs ? 'necesito ayuda urgente' : 'urgent help needed';
      const body = {
        Confidence: '0.88',
        Digits: `100${i}`,
        SpeechResult: speech,
      };
      let data = fullUrl;
      for (const k of Object.keys(body).sort()) {
        data += k + body[k];
      }
      const signature = crypto
        .createHmac('sha1', token)
        .update(Buffer.from(data, 'utf8'))
        .digest('base64');

      requests.push(
        makeRequest(
          server,
          {
            method: 'POST',
            path: '/webhook/twilio',
            headers: {
              'X-Twilio-Signature': signature,
              host: `127.0.0.1:${port}`,
            },
          },
          body
        )
      );
    }

    const responses = await Promise.all(requests);
    const duration = Date.now() - start;

    assert.equal(responses.length, N);
    for (const res of responses) {
      assert.equal(res.statusCode, 200);
      assert.equal(res.json.ok, true);
      assert.ok(res.json.journeySignal);
      assert.ok(res.json.telemetry);
      assert.equal(validateD1TelemetryContract(res.json.telemetry), true);
    }
    assert.ok(duration < 10000, `100 requests must complete in <10s (took ${duration}ms)`);
  } finally {
    for (const [k, v] of Object.entries(originalEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Pass 7: Malformed input safety and error recovery', () => {
  const malformedInputs = [
    null,
    undefined,
    42,
    true,
    false,
    {},
    [],
    [null, undefined],
    'A'.repeat(50000),
  ];

  for (const input of malformedInputs) {
    assert.doesNotThrow(() => routeDeterministicSignal(input));
    assert.doesNotThrow(() => buildJourneySignal(input));
    assert.doesNotThrow(() => buildD1TelemetryContract({ journeySignal: input }));
    assert.doesNotThrow(() => validateD1TelemetryContract(input));
  }
});
