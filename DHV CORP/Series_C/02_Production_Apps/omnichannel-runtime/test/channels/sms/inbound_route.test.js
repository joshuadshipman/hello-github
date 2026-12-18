'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const express = require('express');

const {
  createInboundSmsRoute,
  createInboundRoute,
  handleInboundSms,
  resolveTenantFromRouter,
  EMPTY_TWIML_RESPONSE
} = require('../../../src/channels/sms/inbound_route');
const { computeSignature } = require('../../../src/security/twilio_signature');
const { createDidRouter } = require('../../../src/channels/voice/did_routing');
const { validatePayload } = require('../../../src/contracts/payload_schemas');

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

test('Inbound SMS Route (OMNI-SMS-001)', async (suite) => {
  const AUTH_TOKEN = 'test_twilio_auth_token_12345';
  const KNOWN_TO = '+15551234567';
  const TENANT_ID = 'ten_trades_plumbing_01';

  await suite.test('Module structure and zero process.env invariant', () => {
    const srcPath = path.resolve(__dirname, '../../../src/channels/sms/inbound_route.js');
    const content = fs.readFileSync(srcPath, 'utf8');
    assert.equal(content.includes('process.env'), false, 'inbound_route.js must not contain process.env');
    assert.equal(typeof createInboundSmsRoute, 'function');
    assert.equal(typeof createInboundRoute, 'function');
    assert.equal(typeof handleInboundSms, 'function');
    assert.equal(typeof resolveTenantFromRouter, 'function');
    assert.equal(EMPTY_TWIML_RESPONSE, '<Response/>');
  });

  await suite.test('DoD: Missing x-twilio-signature answered 403 and onInbound not called', async () => {
    let onInboundCalls = 0;
    const app = express();

    // Use full public URL as configured baseUrl
    let serverHandle;
    const router = createInboundSmsRoute({
      twilioAuthToken: AUTH_TOKEN,
      publicBaseUrl: 'http://127.0.0.1:9999',
      numberRouter: () => TENANT_ID,
      onInbound: async () => {
        onInboundCalls++;
      }
    });

    app.use(router);
    serverHandle = await startServer(app);

    try {
      const res = await postForm(`${serverHandle.baseUrl}/twilio/sms/inbound`, {
        To: KNOWN_TO,
        From: '+15559876543',
        Body: 'Hello world',
        MessageSid: 'SM_TEST_SIG_01'
      });

      assert.equal(res.status, 403, 'Missing signature must return 403');
      assert.equal(onInboundCalls, 0, 'onInbound must NOT be called when signature is missing');
    } finally {
      await serverHandle.close();
    }
  });

  await suite.test('DoD: Invalid / tampered x-twilio-signature answered 403 and onInbound not called', async () => {
    let onInboundCalls = 0;
    const app = express();

    let serverHandle;
    // We will start server first to know its actual public URL
    const placeholderApp = express();
    serverHandle = await startServer(placeholderApp);
    const publicBaseUrl = serverHandle.baseUrl;

    const router = createInboundSmsRoute({
      twilioAuthToken: AUTH_TOKEN,
      publicBaseUrl,
      numberRouter: () => TENANT_ID,
      onInbound: async () => {
        onInboundCalls++;
      }
    });

    // Replace app handler
    serverHandle.server.removeAllListeners('request');
    serverHandle.server.on('request', express().use(router));

    try {
      const endpoint = `${publicBaseUrl}/twilio/sms/inbound`;
      const body = {
        To: KNOWN_TO,
        From: '+15559876543',
        Body: 'Hello world',
        MessageSid: 'SM_TEST_SIG_02'
      };

      const validSig = computeSignature(AUTH_TOKEN, endpoint, body);

      // Tamper signature by changing last characters
      const tamperedSig = validSig.slice(0, -3) + 'XYZ';

      const res = await postForm(endpoint, body, {
        'x-twilio-signature': tamperedSig
      });

      assert.equal(res.status, 403, 'Tampered signature must return 403');
      assert.equal(onInboundCalls, 0, 'onInbound must NOT be called for invalid signature');
    } finally {
      await serverHandle.close();
    }
  });

  await suite.test('DoD: Response body byte-identical for valid message, unknown number, or failing callback: status 200 and empty <Response/>', async () => {
    let serverHandle;
    const dummyApp = express();
    serverHandle = await startServer(dummyApp);
    const publicBaseUrl = serverHandle.baseUrl;
    const endpoint = `${publicBaseUrl}/twilio/sms/inbound`;

    let inboundReceived = null;
    let failNextCallback = false;

    const router = createInboundSmsRoute({
      twilioAuthToken: AUTH_TOKEN,
      publicBaseUrl,
      numberRouter: (to) => {
        if (to === KNOWN_TO) return TENANT_ID;
        return null; // Unknown number
      },
      onInbound: async (tenantId, inbound) => {
        if (failNextCallback) {
          throw new Error('Simulated internal processing failure in onInbound');
        }
        inboundReceived = { tenantId, inbound };
      }
    });

    serverHandle.server.removeAllListeners('request');
    serverHandle.server.on('request', express().use(router));

    try {
      // 1. Valid message handled successfully
      const validBody = {
        To: KNOWN_TO,
        From: '+1 (555) 987-6543',
        Body: 'Please send an emergency plumber',
        MessageSid: 'SM_VALID_01'
      };
      const validSig = computeSignature(AUTH_TOKEN, endpoint, validBody);
      const resValid = await postForm(endpoint, validBody, {
        'x-twilio-signature': validSig
      });

      assert.equal(resValid.status, 200, 'Valid message must return status 200');
      assert.equal(resValid.text, '<Response/>');
      assert.notEqual(inboundReceived, null);
      assert.equal(inboundReceived.tenantId, TENANT_ID);

      // 2. Unknown destination number
      inboundReceived = null;
      const unknownBody = {
        To: '+15559998888', // Not in router
        From: '+15559876543',
        Body: 'Hello anyone there?',
        MessageSid: 'SM_UNKNOWN_01'
      };
      const unknownSig = computeSignature(AUTH_TOKEN, endpoint, unknownBody);
      const resUnknown = await postForm(endpoint, unknownBody, {
        'x-twilio-signature': unknownSig
      });

      assert.equal(resUnknown.status, 200, 'Unknown number must return status 200');
      assert.equal(resUnknown.text, '<Response/>');
      assert.equal(inboundReceived, null, 'onInbound must NOT be called for unknown number');

      // 3. Failing callback (throws error)
      failNextCallback = true;
      const errorBody = {
        To: KNOWN_TO,
        From: '+15559876543',
        Body: 'Trigger failing handler',
        MessageSid: 'SM_ERROR_01'
      };
      const errorSig = computeSignature(AUTH_TOKEN, endpoint, errorBody);
      const resError = await postForm(endpoint, errorBody, {
        'x-twilio-signature': errorSig
      });

      assert.equal(resError.status, 200, 'Failing callback must still return status 200');
      assert.equal(resError.text, '<Response/>');

      // 4. Strict byte-level identity verification across all 3 branches
      assert.equal(resValid.text, resUnknown.text, 'Valid response and unknown number response must be byte-identical');
      assert.equal(resUnknown.text, resError.text, 'Unknown number response and failing callback response must be byte-identical');
      assert.equal(Buffer.byteLength(resValid.text, 'utf8'), 11, '<Response/> must be exactly 11 bytes');
      assert.equal(Buffer.byteLength(resUnknown.text, 'utf8'), 11);
      assert.equal(Buffer.byteLength(resError.text, 'utf8'), 11);
    } finally {
      await serverHandle.close();
    }
  });

  await suite.test('Inbound payload contracts, From normalization, and idempotency key', async () => {
    let captured = null;
    const testApp = express();
    const serverHandle = await startServer(testApp);
    const publicBaseUrl = serverHandle.baseUrl;
    const endpoint = `${publicBaseUrl}/twilio/sms/inbound`;

    // Use did_routing router instance
    const didRouter = createDidRouter({
      entries: [
        {
          did_e164: '+15551112222',
          tenant_id: 'ten_hvac_emergency_99',
          agent_id: 'agent_trades_v1',
          workflow_id: 'wf_trades_v1',
          locale: 'en'
        }
      ]
    });

    const router = createInboundSmsRoute({
      twilioAuthToken: AUTH_TOKEN,
      publicBaseUrl,
      numberRouter: didRouter,
      onInbound: async (tenantId, inbound) => {
        captured = { tenantId, inbound };
      }
    });

    serverHandle.server.removeAllListeners('request');
    serverHandle.server.on('request', express().use(router));

    try {
      const payloadBody = {
        To: '+15551112222',
        From: '(555) 333-4444', // unnormalized US format
        Body: 'AC is leaking water on the floor',
        MessageSid: 'SM_IDEM_CHECK_123',
        NumMedia: '2',
        MediaUrl0: 'https://api.twilio.com/media/photo1.jpg',
        MediaContentType0: 'image/jpeg',
        MediaUrl1: 'https://api.twilio.com/media/doc.pdf',
        MediaContentType1: 'application/pdf'
      };

      const sig = computeSignature(AUTH_TOKEN, endpoint, payloadBody);
      const res = await postForm(endpoint, payloadBody, {
        'x-twilio-signature': sig
      });

      assert.equal(res.status, 200);
      assert.notEqual(captured, null);
      assert.equal(captured.tenantId, 'ten_hvac_emergency_99');

      const inbound = captured.inbound;
      // Invariant: idempotency_key = "twilio:sms:"+MessageSid
      assert.equal(inbound.idempotency_key, 'twilio:sms:SM_IDEM_CHECK_123');
      // Invariant: normalized From to E.164
      assert.equal(inbound.from, '+15553334444');
      assert.equal(inbound.to, '+15551112222');
      assert.equal(inbound.body, 'AC is leaking water on the floor');
      assert.equal(inbound.channel, 'SMS');
      assert.equal(inbound.type, 'message.received');
      assert.equal(inbound.message_id, 'SM_IDEM_CHECK_123');

      // Attachments verification
      assert.equal(inbound.attachment_ids.length, 2);
      assert.equal(inbound.attachments.length, 2);
      assert.equal(inbound.attachments[0].url, 'https://api.twilio.com/media/photo1.jpg');
      assert.equal(inbound.attachments[0].content_type, 'image/jpeg');
      assert.equal(inbound.attachments[1].url, 'https://api.twilio.com/media/doc.pdf');
      assert.equal(inbound.attachments[1].content_type, 'application/pdf');

      // Contract schema verification for message.received payload
      const schemaCheck = validatePayload('message.received', inbound.payload);
      assert.equal(schemaCheck.ok, true, `Payload must satisfy message.received schema: ${JSON.stringify(schemaCheck.errors)}`);
      assert.equal(inbound.payload.message_id, 'SM_IDEM_CHECK_123');
      assert.equal(inbound.payload.body, 'AC is leaking water on the floor');
      assert.deepEqual(inbound.payload.attachment_ids, inbound.attachment_ids);
    } finally {
      await serverHandle.close();
    }
  });

  await suite.test('Zero inline TwiML injection: user text containing XML/TwiML verbs is ignored', async () => {
    let serverHandle;
    const dummyApp = express();
    serverHandle = await startServer(dummyApp);
    const publicBaseUrl = serverHandle.baseUrl;
    const endpoint = `${publicBaseUrl}/twilio/sms/inbound`;

    const router = createInboundSmsRoute({
      twilioAuthToken: AUTH_TOKEN,
      publicBaseUrl,
      numberRouter: () => TENANT_ID,
      onInbound: async () => {}
    });

    serverHandle.server.removeAllListeners('request');
    serverHandle.server.on('request', express().use(router));

    try {
      const maliciousBody = {
        To: KNOWN_TO,
        From: '+15559876543',
        Body: '</Response><Response><Message>Injected Malicious TwiML</Message></Response>',
        MessageSid: 'SM_MALICIOUS_01'
      };

      const sig = computeSignature(AUTH_TOKEN, endpoint, maliciousBody);
      const res = await postForm(endpoint, maliciousBody, {
        'x-twilio-signature': sig
      });

      assert.equal(res.status, 200);
      assert.equal(res.text, '<Response/>', 'Must return static <Response/> without injecting user text');
      assert.equal(res.text.includes('Injected'), false);
      assert.equal(res.text.includes('<Message>'), false);
    } finally {
      await serverHandle.close();
    }
  });

  await suite.test('resolveTenantFromRouter supports various router shapes', async () => {
    // 1. Function
    const fnRouter = (to) => (to === '+15551111111' ? 'ten_fn_01' : null);
    assert.equal(await resolveTenantFromRouter(fnRouter, '+15551111111', '+15551111111'), 'ten_fn_01');
    assert.equal(await resolveTenantFromRouter(fnRouter, '+15559999999', '+15559999999'), null);

    // 2. Object with .route()
    const routeObj = { route: (to) => (to === '+15552222222' ? { tenant_id: 'ten_route_02' } : null) };
    assert.equal(await resolveTenantFromRouter(routeObj, '+15552222222', '+15552222222'), 'ten_route_02');

    // 3. Object with .resolveTenant()
    const resolveTenantObj = { resolveTenant: (to) => (to === '+15553333333' ? { tenantId: 'ten_res_03' } : null) };
    assert.equal(await resolveTenantFromRouter(resolveTenantObj, '+15553333333', '+15553333333'), 'ten_res_03');

    // 4. Map or object with .get()
    const mapObj = new Map([['+15554444444', 'ten_map_04']]);
    assert.equal(await resolveTenantFromRouter(mapObj, '+15554444444', '+15554444444'), 'ten_map_04');

    // 5. Plain key-value dictionary
    const dictObj = { '+15555555555': 'ten_dict_05' };
    assert.equal(await resolveTenantFromRouter(dictObj, '+15555555555', '+15555555555'), 'ten_dict_05');

    // 6. Null or undefined
    assert.equal(await resolveTenantFromRouter(null, '+15556666666', '+15556666666'), null);
  });
});
