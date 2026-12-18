'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const Ajv2020 = require('ajv/dist/2020');
const addFormats = require('ajv-formats');

const {
  buildRecordingCallbackUrl,
  createRecordingRoute,
  createVoiceRecordingRoute,
  handleRecordingStatus,
  sendOk,
} = require('../../../src/channels/voice/recording_route');
const { computeSignature } = require('../../../src/security/twilio_signature');
const { validatePayload } = require('../../../src/contracts/payload_schemas');
const { OmniError } = require('../../../src/contracts/errors');

/**
 * Starts an Express app on an ephemeral port.
 * @param {express.Express} app
 * @returns {Promise<{ server: http.Server, baseUrl: string, close: () => Promise<void> }>}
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
        close: () => new Promise((res) => server.close(res)),
      });
    });
    server.on('error', reject);
  });
}

/**
 * Sends a form-urlencoded POST request.
 * @param {string} url
 * @param {Record<string, any>} bodyParams
 * @param {Record<string, string>} headers
 * @returns {Promise<{ status: number, headers: Record<string, string>, text: string }>}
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
      ...headers,
    },
    body: params.toString(),
  });

  const text = await res.text();
  return {
    status: res.status,
    headers: Object.fromEntries(res.headers.entries()),
    text,
  };
}

test('Voice Recording Status Route (OMNI-VOX-031)', async (suite) => {
  const AUTH_TOKEN = 'test_twilio_secret_token_recording_98765';
  const TENANT_ID = 'ten_voice_trades_01';
  const CONVERSATION_ID = 'cnv_01H8X123ABCDEF';

  // Load canonical attachment schema for strict schema validation
  const attachmentSchemaPath = path.resolve(__dirname, '../../../schemas/attachment.schema.json');
  const attachmentSchema = JSON.parse(fs.readFileSync(attachmentSchemaPath, 'utf8'));
  const ajv = new Ajv2020({ allErrors: true });
  addFormats(ajv);
  const validateAttachmentSchema = ajv.compile(attachmentSchema);

  await suite.test('Module structure and clean-room invariants', () => {
    const srcPath = path.resolve(__dirname, '../../../src/channels/voice/recording_route.js');
    const content = fs.readFileSync(srcPath, 'utf8');
    assert.equal(content.includes('process.env'), false, 'recording_route.js must not contain process.env');
    assert.equal(/console\./.test(content), false, 'recording_route.js must not contain console.*');
    assert.equal(content.includes('Math.random'), false, 'recording_route.js must not contain Math.random');
    assert.equal(typeof buildRecordingCallbackUrl, 'function');
    assert.equal(typeof createRecordingRoute, 'function');
    assert.equal(typeof createVoiceRecordingRoute, 'function');
    assert.equal(typeof handleRecordingStatus, 'function');
    assert.equal(typeof sendOk, 'function');
  });

  await suite.test('buildRecordingCallbackUrl: constructs absolute URL and rejects relative URLs', () => {
    // 1. Valid absolute URL from object
    const url1 = buildRecordingCallbackUrl({ publicBaseUrl: 'https://api.agentangel.io' });
    assert.equal(url1, 'https://api.agentangel.io/twilio/voice/recording-status');

    // 2. Valid absolute URL with subpath
    const url2 = buildRecordingCallbackUrl({ publicBaseUrl: 'https://api.agentangel.io/v1/' });
    assert.equal(url2, 'https://api.agentangel.io/v1/twilio/voice/recording-status');

    // 3. Valid absolute URL from string directly
    const url3 = buildRecordingCallbackUrl('http://127.0.0.1:8080');
    assert.equal(url3, 'http://127.0.0.1:8080/twilio/voice/recording-status');

    // 4. Rejects relative URL
    assert.throws(
      () => buildRecordingCallbackUrl({ publicBaseUrl: '/relative/path' }),
      (err) => err instanceof OmniError && err.code === 'VALIDATION_FAILED'
    );

    // 5. Rejects missing or empty publicBaseUrl
    assert.throws(
      () => buildRecordingCallbackUrl({}),
      (err) => err instanceof OmniError && err.code === 'CONFIG_MISSING'
    );
    assert.throws(
      () => buildRecordingCallbackUrl(''),
      (err) => err instanceof OmniError && err.code === 'CONFIG_MISSING'
    );
    assert.throws(
      () => buildRecordingCallbackUrl(null),
      (err) => err instanceof OmniError && err.code === 'CONFIG_MISSING'
    );

    // 6. Rejects unsupported protocols
    assert.throws(
      () => buildRecordingCallbackUrl('ftp://example.com'),
      (err) => err instanceof OmniError && err.code === 'VALIDATION_FAILED'
    );
  });

  await suite.test('Signature validation: accepts signed requests and rejects tampered requests with 403', async () => {
    const fixture = {
      AccountSid: 'AC00000000000000000000000000000000',
      CallSid: 'CA11111111111111111111111111111111',
      RecordingSid: 'RE0123456789abcdef0123456789abcdef',
      RecordingUrl: 'https://api.twilio.com/2010-04-01/Accounts/AC.../Recordings/RE0123456789abcdef0123456789abcdef',
      RecordingStatus: 'completed',
      RecordingDuration: '32',
      RecordingChannels: '1',
    };

    let storedCount = 0;
    const mockAttachmentRepo = {
      put: async () => {
        storedCount++;
      },
    };

    const app = express();
    let serverHandle;

    try {
      serverHandle = await startServer(app);
      const targetUrl = `${serverHandle.baseUrl}/twilio/voice/recording-status`;

      const router = createRecordingRoute({
        twilioAuthToken: AUTH_TOKEN,
        publicBaseUrl: serverHandle.baseUrl,
        attachmentRepo: mockAttachmentRepo,
      });

      app.use(router);

      // 1. Valid signature
      const validSig = computeSignature(AUTH_TOKEN, targetUrl, fixture);
      const resOk = await postForm(targetUrl, fixture, {
        'x-twilio-signature': validSig,
      });
      assert.equal(resOk.status, 200);
      assert.equal(resOk.text, '<Response/>');
      assert.equal(storedCount, 1);

      // 2. Tampered body after signature calculation
      const tamperedBody = { ...fixture, RecordingDuration: '999' };
      const resTampered = await postForm(targetUrl, tamperedBody, {
        'x-twilio-signature': validSig,
      });
      assert.equal(resTampered.status, 403);
      assert.equal(storedCount, 1, 'Tampered request must not perform storage operations');

      // 3. Missing signature
      const resNoSig = await postForm(targetUrl, fixture, {});
      assert.equal(resNoSig.status, 403);
      assert.equal(storedCount, 1, 'Missing signature must not perform storage operations');
    } finally {
      if (serverHandle) await serverHandle.close();
    }
  });

  await suite.test('DoD: Stores attachment metadata (storage_ref = RecordingSid, no audio download) and appends attachment.received', async () => {
    const fixture = {
      AccountSid: 'AC00000000000000000000000000000000',
      CallSid: 'CA11111111111111111111111111111111',
      RecordingSid: 'RE88888888888888888888888888888888',
      RecordingUrl: 'https://api.twilio.com/2010-04-01/Accounts/AC.../Recordings/RE88888888888888888888888888888888',
      RecordingStatus: 'completed',
      RecordingDuration: '55',
      RecordingChannels: '1',
    };

    const storedAttachments = [];
    const appendedEvents = [];

    const mockAttachmentRepo = {
      put: async (tenant, doc) => {
        storedAttachments.push({ tenant, doc });
      },
    };

    const mockEvents = {
      append: async (tenant, event) => {
        appendedEvents.push({ tenant, event });
      },
    };

    const mockSession = {
      session_id: 'cses_01H8X_TEST_VOICE',
      callSid: fixture.CallSid,
      provider_session_ref: fixture.CallSid,
      tenant_id: TENANT_ID,
      conversation_id: CONVERSATION_ID,
      metadata: {},
    };

    const app = express();
    let serverHandle;

    try {
      serverHandle = await startServer(app);
      const targetUrl = `${serverHandle.baseUrl}/twilio/voice/recording-status`;

      const router = createRecordingRoute({
        twilioAuthToken: AUTH_TOKEN,
        publicBaseUrl: serverHandle.baseUrl,
        attachmentRepo: mockAttachmentRepo,
        events: mockEvents,
        session: mockSession,
      });

      app.use(router);

      const signature = computeSignature(AUTH_TOKEN, targetUrl, fixture);
      const res = await postForm(targetUrl, fixture, {
        'x-twilio-signature': signature,
      });

      assert.equal(res.status, 200);
      assert.equal(res.text, '<Response/>');

      // Assert attachment metadata storage
      assert.equal(storedAttachments.length, 1);
      const { tenant, doc } = storedAttachments[0];
      assert.equal(tenant, TENANT_ID);
      assert.equal(doc.storage_ref, fixture.RecordingSid, 'storage_ref must equal RecordingSid');
      assert.match(doc.attachment_id, /^att_[a-zA-Z0-9]+$/);
      assert.equal(doc.tenant_id, TENANT_ID);
      assert.equal(doc.conversation_id, CONVERSATION_ID);
      assert.equal(doc.content_type, 'audio/wav');
      assert.equal(doc.size_bytes, 55);
      assert.match(doc.sha256, /^[a-f0-9]{64}$/);
      assert.equal(doc.scan_status, 'CLEAN');

      // Assert attachment document matches canonical attachment schema
      const validDoc = validateAttachmentSchema(doc);
      assert.equal(validDoc, true, `Attachment document schema error: ${JSON.stringify(validateAttachmentSchema.errors)}`);

      // Assert session updated with recording metadata
      assert.equal(mockSession.metadata.recording_sid, fixture.RecordingSid);
      assert.equal(mockSession.metadata.recording_duration, 55);

      // Assert attachment.received event
      assert.equal(appendedEvents.length, 1);
      const { tenant: evtTenant, event } = appendedEvents[0];
      assert.equal(evtTenant, TENANT_ID);
      assert.equal(event.type, 'attachment.received');
      assert.equal(event.conversation_id, CONVERSATION_ID);
      assert.equal(event.session_id, mockSession.session_id);
      assert.match(event.idempotency_key, /^attachment:rcv:att_[a-zA-Z0-9]+$/);

      // Assert event payload matches attachment.received payload schema
      const payloadValidation = validatePayload('attachment.received', event.payload);
      assert.deepEqual(payloadValidation, { ok: true });
      assert.equal(event.payload.attachment_id, doc.attachment_id);
      assert.equal(event.payload.storage_uri, fixture.RecordingSid);
      assert.equal(event.payload.size_bytes, 55);
      assert.equal(event.payload.content_type, 'audio/wav');
    } finally {
      if (serverHandle) await serverHandle.close();
    }
  });

  await suite.test('DoD: Duplicate webhook delivery is idempotent (zero duplicate attachments or events)', async () => {
    const fixture = {
      AccountSid: 'AC00000000000000000000000000000000',
      CallSid: 'CA22222222222222222222222222222222',
      RecordingSid: 'RE99999999999999999999999999999999',
      RecordingUrl: 'https://api.twilio.com/2010-04-01/Accounts/AC.../Recordings/RE99999999999999999999999999999999.mp3',
      RecordingStatus: 'completed',
      RecordingDuration: '12',
    };

    let attachmentPuts = 0;
    let eventAppends = 0;

    const mockAttachmentRepo = {
      put: async () => {
        attachmentPuts++;
      },
    };

    const mockEvents = {
      append: async () => {
        eventAppends++;
      },
    };

    const app = express();
    let serverHandle;

    try {
      serverHandle = await startServer(app);
      const targetUrl = `${serverHandle.baseUrl}/twilio/voice/recording-status`;

      const router = createRecordingRoute({
        twilioAuthToken: AUTH_TOKEN,
        publicBaseUrl: serverHandle.baseUrl,
        attachmentRepo: mockAttachmentRepo,
        events: mockEvents,
        tenantId: 'ten_duplicate_test',
        conversationId: 'cnv_duplicate_test',
      });

      app.use(router);

      const signature = computeSignature(AUTH_TOKEN, targetUrl, fixture);

      // Post 1
      const res1 = await postForm(targetUrl, fixture, {
        'x-twilio-signature': signature,
      });
      assert.equal(res1.status, 200);
      assert.equal(attachmentPuts, 1);
      assert.equal(eventAppends, 1);

      // Post 2 (replay)
      const res2 = await postForm(targetUrl, fixture, {
        'x-twilio-signature': signature,
      });
      assert.equal(res2.status, 200);
      assert.equal(attachmentPuts, 1, 'Duplicate webhook must not put duplicate attachment');
      assert.equal(eventAppends, 1, 'Duplicate webhook must not append duplicate event');

      // Post 3 (concurrent or immediate 3rd replay)
      const res3 = await postForm(targetUrl, fixture, {
        'x-twilio-signature': signature,
      });
      assert.equal(res3.status, 200);
      assert.equal(attachmentPuts, 1);
      assert.equal(eventAppends, 1);
    } finally {
      if (serverHandle) await serverHandle.close();
    }
  });
});
