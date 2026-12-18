'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const express = require('express');

const {
  createVoiceStatusRoute,
  createStatusRoute,
  handleVoiceStatus,
  STATUS_TO_REASON,
} = require('../../../src/channels/voice/status_route');
const { computeSignature } = require('../../../src/security/twilio_signature');
const { loadFixture } = require('../../helpers/fixtures');
const { createMemoryRepos } = require('../../../src/persistence/memory');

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

test('Voice Status Route (OMNI-VOX-007)', async (suite) => {
  const AUTH_TOKEN = 'test_twilio_secret_token_12345';
  const TENANT_ID = 'ten_voice_trades_01';

  await suite.test('Module structure and zero process.env invariant', () => {
    const srcPath = path.resolve(__dirname, '../../../src/channels/voice/status_route.js');
    const content = fs.readFileSync(srcPath, 'utf8');
    assert.equal(content.includes('process.env'), false, 'status_route.js must not contain process.env');
    assert.equal(/console\./.test(content), false, 'status_route.js must not contain console.*');
    assert.equal(typeof createVoiceStatusRoute, 'function');
    assert.equal(typeof createStatusRoute, 'function');
    assert.equal(typeof handleVoiceStatus, 'function');
    assert.equal(STATUS_TO_REASON.completed, 'CALL_COMPLETED');
    assert.equal(STATUS_TO_REASON.busy, 'CALL_BUSY');
    assert.equal(STATUS_TO_REASON['no-answer'], 'CALL_NO_ANSWER');
    assert.equal(STATUS_TO_REASON.failed, 'CALL_FAILED');
    assert.equal(STATUS_TO_REASON.canceled, 'CALL_CANCELED');
  });

  await suite.test('DoD: Posting same signed "completed" fixture twice results in exactly one endSession call with reason "CALL_COMPLETED"', async () => {
    const fixture = loadFixture('voice_status_completed');
    const endSessionCalls = [];

    const mockConversations = {
      endSession: async (reason, session) => {
        endSessionCalls.push({ reason, session });
      },
    };

    const app = express();
    let serverHandle;

    try {
      // Temporarily start server to determine port
      serverHandle = await startServer(app);
      const targetUrl = `${serverHandle.baseUrl}/twilio/voice/status`;

      const router = createVoiceStatusRoute({
        twilioAuthToken: AUTH_TOKEN,
        publicBaseUrl: serverHandle.baseUrl,
        conversations: mockConversations,
      });

      app.use(router);

      // Sign fixture
      const signature = computeSignature(AUTH_TOKEN, targetUrl, fixture);

      // 1. First post
      const res1 = await postForm(targetUrl, fixture, {
        'x-twilio-signature': signature,
      });

      assert.equal(res1.status, 200);
      assert.equal(endSessionCalls.length, 1);
      assert.equal(endSessionCalls[0].reason, 'CALL_COMPLETED');

      // 2. Second post with exact same fixture (replay / duplicate webhook)
      const res2 = await postForm(targetUrl, fixture, {
        'x-twilio-signature': signature,
      });

      assert.equal(res2.status, 200);
      assert.equal(endSessionCalls.length, 1, 'Duplicate webhook must not trigger a second endSession call');
    } finally {
      if (serverHandle) await serverHandle.close();
    }
  });

  await suite.test('DoD: Tampered fixture is rejected with 403 by signature middleware and causes no repository write', async () => {
    const fixture = loadFixture('voice_status_completed');
    let repoWrites = 0;

    const mockRepo = {
      get: async () => null,
      put: async () => {
        repoWrites++;
      },
      query: async () => [],
    };

    const mockConversations = {
      endSession: async () => {
        repoWrites++;
      },
    };

    const app = express();
    let serverHandle;

    try {
      serverHandle = await startServer(app);
      const targetUrl = `${serverHandle.baseUrl}/twilio/voice/status`;

      const router = createVoiceStatusRoute({
        twilioAuthToken: AUTH_TOKEN,
        publicBaseUrl: serverHandle.baseUrl,
        conversations: mockConversations,
        sessionRepo: mockRepo,
      });

      app.use(router);

      // Sign the original fixture
      const signature = computeSignature(AUTH_TOKEN, targetUrl, fixture);

      // Tamper with fixture payload after signing
      const tamperedFixture = {
        ...fixture,
        CallDuration: '99999', // altered parameter
      };

      const res = await postForm(targetUrl, tamperedFixture, {
        'x-twilio-signature': signature,
      });

      assert.equal(res.status, 403, 'Tampered request must be rejected with 403');
      assert.equal(repoWrites, 0, 'Tampered request must cause zero repository writes');
    } finally {
      if (serverHandle) await serverHandle.close();
    }
  });

  await suite.test('DoD: Fixture carrying AnsweredBy=machine_start leaves metadata.answered_by === "machine_start" on stored session', async () => {
    const fixture = loadFixture('voice_status_completed');
    const fixtureWithAmd = {
      ...fixture,
      CallSid: 'CA_amd_test_123',
      AnsweredBy: 'machine_start',
    };

    const initialSession = {
      session_id: 'ses_voice_001',
      tenant_id: TENANT_ID,
      conversation_id: 'conv_voice_001',
      provider_session_ref: 'CA_amd_test_123',
      status: 'ACTIVE',
      metadata: {},
    };

    const repos = createMemoryRepos();
    const sessionRepo = repos.channel_sessions;
    await sessionRepo.put(TENANT_ID, initialSession);

    const endSessionCalls = [];
    const mockConversations = {
      endSession: async (reason, session) => {
        endSessionCalls.push({ reason, session });
      },
    };

    const app = express();
    let serverHandle;

    try {
      serverHandle = await startServer(app);
      const targetUrl = `${serverHandle.baseUrl}/twilio/voice/status`;

      const router = createVoiceStatusRoute({
        twilioAuthToken: AUTH_TOKEN,
        publicBaseUrl: serverHandle.baseUrl,
        conversations: mockConversations,
        sessionRepo,
        tenantId: TENANT_ID,
      });

      app.use(router);

      const signature = computeSignature(AUTH_TOKEN, targetUrl, fixtureWithAmd);

      const res = await postForm(targetUrl, fixtureWithAmd, {
        'x-twilio-signature': signature,
      });

      assert.equal(res.status, 200);
      assert.equal(endSessionCalls.length, 1);
      assert.equal(endSessionCalls[0].reason, 'CALL_COMPLETED');

      // Verify the stored session in repository
      const storedSession = await sessionRepo.get(TENANT_ID, 'ses_voice_001');
      assert.ok(storedSession, 'Stored session must exist');
      assert.equal(
        storedSession.metadata.answered_by,
        'machine_start',
        'metadata.answered_by must equal machine_start on stored session'
      );
    } finally {
      if (serverHandle) await serverHandle.close();
    }
  });

  await suite.test('Maps all terminal call statuses correctly', async () => {
    const terminalStatuses = [
      { status: 'busy', expectedReason: 'CALL_BUSY' },
      { status: 'no-answer', expectedReason: 'CALL_NO_ANSWER' },
      { status: 'failed', expectedReason: 'CALL_FAILED' },
      { status: 'canceled', expectedReason: 'CALL_CANCELED' },
    ];

    for (const { status, expectedReason } of terminalStatuses) {
      const calls = [];
      const mockConversations = {
        endSession: async (reason) => {
          calls.push(reason);
        },
      };

      const app = express();
      let serverHandle;

      try {
        serverHandle = await startServer(app);
        const targetUrl = `${serverHandle.baseUrl}/twilio/voice/status`;

        const router = createVoiceStatusRoute({
          twilioAuthToken: AUTH_TOKEN,
          publicBaseUrl: serverHandle.baseUrl,
          conversations: mockConversations,
        });

        app.use(router);

        const payload = {
          CallSid: `CA_${status}_test`,
          CallStatus: status,
        };

        const signature = computeSignature(AUTH_TOKEN, targetUrl, payload);
        const res = await postForm(targetUrl, payload, {
          'x-twilio-signature': signature,
        });

        assert.equal(res.status, 200);
        assert.equal(calls.length, 1);
        assert.equal(calls[0], expectedReason);
      } finally {
        if (serverHandle) await serverHandle.close();
      }
    }
  });

  await suite.test('Non-terminal CallStatus (e.g. in-progress, ringing) does not call endSession', async () => {
    const endSessionCalls = [];
    const mockConversations = {
      endSession: async (reason) => {
        endSessionCalls.push(reason);
      },
    };

    const app = express();
    let serverHandle;

    try {
      serverHandle = await startServer(app);
      const targetUrl = `${serverHandle.baseUrl}/twilio/voice/status`;

      const router = createVoiceStatusRoute({
        twilioAuthToken: AUTH_TOKEN,
        publicBaseUrl: serverHandle.baseUrl,
        conversations: mockConversations,
      });

      app.use(router);

      const payload = {
        CallSid: 'CA_inprogress_test',
        CallStatus: 'in-progress',
      };

      const signature = computeSignature(AUTH_TOKEN, targetUrl, payload);
      const res = await postForm(targetUrl, payload, {
        'x-twilio-signature': signature,
      });

      assert.equal(res.status, 200);
      assert.equal(endSessionCalls.length, 0, 'Non-terminal status must not call endSession');
    } finally {
      if (serverHandle) await serverHandle.close();
    }
  });
});
