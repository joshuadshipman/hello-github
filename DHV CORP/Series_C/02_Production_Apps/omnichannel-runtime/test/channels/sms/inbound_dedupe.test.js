'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const express = require('express');

const {
  createInboundSmsRoute,
  handleInboundSms,
  EMPTY_TWIML_RESPONSE
} = require('../../../src/channels/sms/inbound_route');
const { computeSignature } = require('../../../src/security/twilio_signature');
const { createMemoryRepos } = require('../../../src/persistence/memory');
const { createIdempotency } = require('../../../src/idempotency/idempotency');

/**
 * Helper to start an Express app on an ephemeral port.
 * Returns { server, baseUrl, close }
 */
async function startServer(app) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve({
        server,
        baseUrl,
        close: () => new Promise((res) => server.close(res))
      });
    });
    server.on('error', reject);
  });
}

/**
 * Helper to make a form-urlencoded POST request.
 */
async function postForm(url, bodyParams = {}, headers = {}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(bodyParams)) {
    if (v !== undefined && v !== null) {
      params.append(k, String(v));
    }
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      ...headers
    },
    body: params.toString()
  });

  const text = await res.text();
  return {
    status: res.status,
    headers: Object.fromEntries(res.headers.entries()),
    text
  };
}

test('Inbound SMS Message Deduplication (OMNI-SMS-002)', async (suite) => {
  const AUTH_TOKEN = 'test_twilio_token_dedupe_123';
  const KNOWN_TO = '+15551234567';
  const TENANT_ID = 'ten_trades_plumbing_01';

  await suite.test('Zero ambient environment leaks invariant', () => {
    const routePath = path.resolve(__dirname, '../../../src/channels/sms/inbound_route.js');
    const content = fs.readFileSync(routePath, 'utf8');
    assert.equal(content.includes('process.env'), false, 'inbound_route.js must not contain process.env');
  });

  await suite.test('DoD: Posting same signed payload 3 times yields exactly one onInbound call and three 200 responses', async () => {
    let onInboundCalls = 0;
    const handledMessages = [];
    const capturedIdempotencyKeys = [];

    const repos = createMemoryRepos();
    const idempotencyService = createIdempotency({ repos });

    // Spy on withIdempotency to capture exact key format
    const spyWithIdempotency = async (tenantId, key, fn, opts) => {
      capturedIdempotencyKeys.push({ tenantId, key });
      return idempotencyService.withIdempotency(tenantId, key, fn, opts);
    };

    let serverHandle;
    const placeholderApp = express();
    serverHandle = await startServer(placeholderApp);
    const publicBaseUrl = serverHandle.baseUrl;
    const endpoint = `${publicBaseUrl}/twilio/sms/inbound`;

    const router = createInboundSmsRoute({
      twilioAuthToken: AUTH_TOKEN,
      publicBaseUrl,
      numberRouter: () => TENANT_ID,
      withIdempotency: spyWithIdempotency,
      onInbound: async (tenantId, inbound) => {
        onInboundCalls++;
        handledMessages.push({ tenantId, inbound });
      }
    });

    serverHandle.server.removeAllListeners('request');
    serverHandle.server.on('request', express().use(router));

    try {
      const messageSid = 'SM_REPLAY_TEST_1001';
      const payload = {
        To: KNOWN_TO,
        From: '+15559876543',
        Body: 'Water heater is leaking in the basement',
        MessageSid: messageSid
      };

      const sig = computeSignature(AUTH_TOKEN, endpoint, payload);
      const headers = { 'x-twilio-signature': sig };

      // Delivery 1 (initial delivery)
      const res1 = await postForm(endpoint, payload, headers);
      assert.equal(res1.status, 200, 'Delivery 1 must return 200');
      assert.equal(res1.text, EMPTY_TWIML_RESPONSE);
      assert.equal(onInboundCalls, 1, 'Delivery 1 must trigger onInbound');

      // Delivery 2 (sequential replay 1)
      const res2 = await postForm(endpoint, payload, headers);
      assert.equal(res2.status, 200, 'Delivery 2 must return 200');
      assert.equal(res2.text, EMPTY_TWIML_RESPONSE);
      assert.equal(onInboundCalls, 1, 'Delivery 2 must NOT trigger second onInbound');

      // Delivery 3 (sequential replay 2)
      const res3 = await postForm(endpoint, payload, headers);
      assert.equal(res3.status, 200, 'Delivery 3 must return 200');
      assert.equal(res3.text, EMPTY_TWIML_RESPONSE);
      assert.equal(onInboundCalls, 1, 'Delivery 3 must NOT trigger third onInbound');

      // Invariant: Exactly one message was handled
      assert.equal(handledMessages.length, 1);
      assert.equal(handledMessages[0].inbound.message_id, messageSid);

      // Invariant: The only key format used is "twilio:sms:"+MessageSid
      assert.equal(capturedIdempotencyKeys.length, 3);
      for (const entry of capturedIdempotencyKeys) {
        assert.equal(entry.tenantId, TENANT_ID);
        assert.equal(entry.key, `twilio:sms:${messageSid}`);
      }

      // Invariant: Response bodies are byte-identical across all 3 deliveries
      assert.equal(res1.text, res2.text);
      assert.equal(res2.text, res3.text);
      assert.equal(Buffer.byteLength(res1.text, 'utf8'), 11);
    } finally {
      await serverHandle.close();
    }
  });

  await suite.test('DoD: Three concurrent deliveries of one payload yield exactly one onInbound call and no 5xx', async () => {
    let onInboundCalls = 0;
    const handledMessages = [];

    const repos = createMemoryRepos();
    const idempotencyService = createIdempotency({ repos });

    let serverHandle;
    const placeholderApp = express();
    serverHandle = await startServer(placeholderApp);
    const publicBaseUrl = serverHandle.baseUrl;
    const endpoint = `${publicBaseUrl}/twilio/sms/inbound`;

    const router = createInboundSmsRoute({
      twilioAuthToken: AUTH_TOKEN,
      publicBaseUrl,
      numberRouter: () => TENANT_ID,
      idempotency: idempotencyService,
      onInbound: async (tenantId, inbound) => {
        // Introduce small async delay to widen concurrency window
        await new Promise((res) => setTimeout(res, 25));
        onInboundCalls++;
        handledMessages.push({ tenantId, inbound });
      }
    });

    serverHandle.server.removeAllListeners('request');
    serverHandle.server.on('request', express().use(router));

    try {
      const messageSid = 'SM_CONCURRENT_RACE_2002';
      const payload = {
        To: KNOWN_TO,
        From: '+15559876543',
        Body: 'Burst pipe flooding kitchen',
        MessageSid: messageSid
      };

      const sig = computeSignature(AUTH_TOKEN, endpoint, payload);
      const headers = { 'x-twilio-signature': sig };

      // Dispatch 3 concurrent requests simultaneously
      const [resA, resB, resC] = await Promise.all([
        postForm(endpoint, payload, headers),
        postForm(endpoint, payload, headers),
        postForm(endpoint, payload, headers)
      ]);

      // All 3 responses must be 200 OK (no 5xx)
      assert.equal(resA.status, 200, 'Concurrent response A must be 200');
      assert.equal(resB.status, 200, 'Concurrent response B must be 200');
      assert.equal(resC.status, 200, 'Concurrent response C must be 200');

      assert.notEqual(resA.status, 500, 'Must not return 500 on concurrent delivery');
      assert.notEqual(resB.status, 500, 'Must not return 500 on concurrent delivery');
      assert.notEqual(resC.status, 500, 'Must not return 500 on concurrent delivery');

      // Byte-identical static <Response/>
      assert.equal(resA.text, EMPTY_TWIML_RESPONSE);
      assert.equal(resB.text, EMPTY_TWIML_RESPONSE);
      assert.equal(resC.text, EMPTY_TWIML_RESPONSE);

      // Exactly one onInbound execution
      assert.equal(onInboundCalls, 1, 'Exactly one onInbound call must occur across 3 concurrent deliveries');
      assert.equal(handledMessages.length, 1);
    } finally {
      await serverHandle.close();
    }
  });

  await suite.test('Distinct MessageSid values each execute onInbound once', async () => {
    let onInboundCalls = 0;
    const handledSids = [];

    const repos = createMemoryRepos();
    const idempotencyService = createIdempotency({ repos });

    let serverHandle;
    const placeholderApp = express();
    serverHandle = await startServer(placeholderApp);
    const publicBaseUrl = serverHandle.baseUrl;
    const endpoint = `${publicBaseUrl}/twilio/sms/inbound`;

    const router = createInboundSmsRoute({
      twilioAuthToken: AUTH_TOKEN,
      publicBaseUrl,
      numberRouter: () => TENANT_ID,
      idempotency: idempotencyService,
      onInbound: async (tenantId, inbound) => {
        onInboundCalls++;
        handledSids.push(inbound.message_id);
      }
    });

    serverHandle.server.removeAllListeners('request');
    serverHandle.server.on('request', express().use(router));

    try {
      const payload1 = {
        To: KNOWN_TO,
        From: '+15559876543',
        Body: 'First distinct issue',
        MessageSid: 'SM_DISTINCT_01'
      };
      const sig1 = computeSignature(AUTH_TOKEN, endpoint, payload1);
      const res1 = await postForm(endpoint, payload1, { 'x-twilio-signature': sig1 });
      assert.equal(res1.status, 200);

      const payload2 = {
        To: KNOWN_TO,
        From: '+15559876543',
        Body: 'Second distinct issue',
        MessageSid: 'SM_DISTINCT_02'
      };
      const sig2 = computeSignature(AUTH_TOKEN, endpoint, payload2);
      const res2 = await postForm(endpoint, payload2, { 'x-twilio-signature': sig2 });
      assert.equal(res2.status, 200);

      assert.equal(onInboundCalls, 2);
      assert.deepEqual(handledSids, ['SM_DISTINCT_01', 'SM_DISTINCT_02']);
    } finally {
      await serverHandle.close();
    }
  });

  await suite.test('Idempotency record is persisted in repos.idempotency_keys upon completion', async () => {
    const repos = createMemoryRepos();
    const idempotencyService = createIdempotency({ repos });

    let serverHandle;
    const placeholderApp = express();
    serverHandle = await startServer(placeholderApp);
    const publicBaseUrl = serverHandle.baseUrl;
    const endpoint = `${publicBaseUrl}/twilio/sms/inbound`;

    const router = createInboundSmsRoute({
      twilioAuthToken: AUTH_TOKEN,
      publicBaseUrl,
      numberRouter: () => TENANT_ID,
      idempotency: idempotencyService,
      onInbound: async () => {}
    });

    serverHandle.server.removeAllListeners('request');
    serverHandle.server.on('request', express().use(router));

    try {
      const messageSid = 'SM_PERSISTENCE_CHECK_3003';
      const payload = {
        To: KNOWN_TO,
        From: '+15559876543',
        Body: 'Checking persistence record',
        MessageSid: messageSid
      };

      const sig = computeSignature(AUTH_TOKEN, endpoint, payload);
      const res = await postForm(endpoint, payload, { 'x-twilio-signature': sig });
      assert.equal(res.status, 200);

      // Verify repository record
      const expectedKey = `twilio:sms:${messageSid}`;
      const record = await repos.idempotency_keys.get(TENANT_ID, expectedKey);
      assert.notEqual(record, null);
      assert.equal(record.key, expectedKey);
      assert.equal(record.status, 'DONE');
      assert.equal(record.tenant_id, TENANT_ID);
    } finally {
      await serverHandle.close();
    }
  });
});
