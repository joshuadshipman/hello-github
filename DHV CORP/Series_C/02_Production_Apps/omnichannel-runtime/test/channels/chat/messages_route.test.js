'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const express = require('express');
const http = require('http');

const { createChatRoutes } = require('../../../src/channels/chat/routes');
const { mintChatToken } = require('../../../src/channels/chat/session_token');

const TEST_SECRET = 'test_chat_secret_key_1234567890123456';
const TENANT_ORIGIN = 'https://widget.tenant.com';

function startServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({
        server,
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((res) => server.close(res))
      });
    });
  });
}

describe('POST /chat/messages Endpoint (OMNI-CHAT-007)', () => {
  const defaultSession = Object.freeze({
    tenantId: 'ten_msg_prod',
    conversationId: 'cnv_msg_101',
    sessionId: 'ses_msg_202',
    anonId: 'anon_msg_303'
  });

  const validToken = mintChatToken(defaultSession, TEST_SECRET, 3600);

  function createTestApp(customDeps = {}) {
    const app = express();
    app.use(express.json());

    // Inject mock widget config so originGuard allows TENANT_ORIGIN
    app.use((req, res, next) => {
      req.widget_config = {
        allowed_origins: [TENANT_ORIGIN]
      };
      next();
    });

    const routes = createChatRoutes({
      tokenSecret: TEST_SECRET,
      ...customDeps
    });

    app.use(routes);
    return app;
  }

  describe('Authentication & Authorization', () => {
    it('returns 401 Unauthorized when Bearer header is missing', async () => {
      const app = createTestApp();
      const instance = await startServer(app);
      try {
        const res = await fetch(`${instance.url}/chat/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: TENANT_ORIGIN
          },
          body: JSON.stringify({ text: 'Hello' })
        });

        assert.equal(res.status, 401);
        const data = await res.json();
        assert.equal(data.error, 'unauthorized');
        assert.match(data.message, /Missing or malformed Bearer/);
      } finally {
        await instance.close();
      }
    });

    it('returns 401 Unauthorized when Bearer token is invalid or expired', async () => {
      const app = createTestApp();
      const instance = await startServer(app);
      try {
        const res = await fetch(`${instance.url}/chat/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer invalid_or_corrupt_token',
            Origin: TENANT_ORIGIN
          },
          body: JSON.stringify({ text: 'Hello' })
        });

        assert.equal(res.status, 401);
        const data = await res.json();
        assert.equal(data.error, 'unauthorized');
      } finally {
        await instance.close();
      }
    });
  });

  describe('Input Validation & Server-Side History Invariant', () => {
    it('rejects client-supplied history with 400 Bad Request (strictly server-side)', async () => {
      const app = createTestApp();
      const instance = await startServer(app);
      try {
        const res = await fetch(`${instance.url}/chat/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${validToken}`,
            Origin: TENANT_ORIGIN
          },
          body: JSON.stringify({
            text: 'Hello assistant',
            history: [
              { role: 'user', content: 'previous message' },
              { role: 'assistant', content: 'previous reply' }
            ]
          })
        });

        assert.equal(res.status, 400);
        const data = await res.json();
        assert.equal(data.error, 'history_not_allowed');
        assert.match(data.message, /strictly forbidden/);
      } finally {
        await instance.close();
      }
    });

    it('rejects empty or whitespace-only text with 400 Bad Request', async () => {
      const app = createTestApp();
      const instance = await startServer(app);
      try {
        const res = await fetch(`${instance.url}/chat/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${validToken}`,
            Origin: TENANT_ORIGIN
          },
          body: JSON.stringify({ text: '   ' })
        });

        assert.equal(res.status, 400);
        const data = await res.json();
        assert.equal(data.error, 'invalid_text');
      } finally {
        await instance.close();
      }
    });

    it('rejects text exceeding 2000 characters with 400 Bad Request', async () => {
      const app = createTestApp();
      const instance = await startServer(app);
      try {
        const res = await fetch(`${instance.url}/chat/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${validToken}`,
            Origin: TENANT_ORIGIN
          },
          body: JSON.stringify({ text: 'x'.repeat(2001) })
        });

        assert.equal(res.status, 400);
        const data = await res.json();
        assert.equal(data.error, 'invalid_text');
      } finally {
        await instance.close();
      }
    });
  });

  describe('Happy Path Execution & Orchestrator Integration', () => {
    it('appends message.received event, runs orchestrator turn, and returns messages', async () => {
      const appended = [];
      const fakeEvents = {
        async append(event) {
          appended.push(event);
        }
      };

      const turnCalls = [];
      const fakeOrchestrator = {
        async handleInbound(tenantId, inboundEvent) {
          turnCalls.push({ tenantId, inboundEvent });
          return {
            outbound: [
              {
                event_id: 'evt_reply_1',
                type: 'message.sent',
                payload: { text: 'Hello! How can I help you today?' }
              }
            ]
          };
        }
      };

      const app = createTestApp({
        events: fakeEvents,
        orchestrator: fakeOrchestrator
      });

      const instance = await startServer(app);
      try {
        const res = await fetch(`${instance.url}/chat/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${validToken}`,
            Origin: TENANT_ORIGIN
          },
          body: JSON.stringify({
            text: 'I need to check my policy status.',
            client_message_id: 'clt_msg_001'
          })
        });

        assert.equal(res.status, 200);
        const data = await res.json();
        assert.ok(Array.isArray(data.messages));
        assert.equal(data.messages.length, 1);
        assert.equal(data.messages[0].payload.text, 'Hello! How can I help you today?');

        // Verify event appended to server-side log
        assert.equal(appended.length, 1);
        assert.equal(appended[0].type, 'message.received');
        assert.equal(appended[0].tenant_id, defaultSession.tenantId);
        assert.equal(appended[0].conversation_id, defaultSession.conversationId);
        assert.equal(appended[0].payload.text, 'I need to check my policy status.');
        assert.equal(appended[0].payload.client_message_id, 'clt_msg_001');

        // Verify orchestrator invoked
        assert.equal(turnCalls.length, 1);
        assert.equal(turnCalls[0].tenantId, defaultSession.tenantId);
      } finally {
        await instance.close();
      }
    });
  });

  describe('Idempotency on client_message_id', () => {
    it('returns exact same response body without re-appending event or re-running orchestrator', async () => {
      let appendCalls = 0;
      const fakeEvents = {
        async append() {
          appendCalls += 1;
        }
      };

      let orchestratorCalls = 0;
      const fakeOrchestrator = {
        async handleInbound() {
          orchestratorCalls += 1;
          return {
            outbound: [
              {
                event_id: 'evt_reply_idem',
                type: 'message.sent',
                payload: { text: 'Your claim request has been queued.' }
              }
            ]
          };
        }
      };

      const app = createTestApp({
        events: fakeEvents,
        orchestrator: fakeOrchestrator
      });

      const instance = await startServer(app);
      try {
        const payload = {
          text: 'Submit claim now',
          client_message_id: 'idempotent_key_777'
        };

        // First call
        const res1 = await fetch(`${instance.url}/chat/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${validToken}`,
            Origin: TENANT_ORIGIN
          },
          body: JSON.stringify(payload)
        });

        assert.equal(res1.status, 200);
        const data1 = await res1.json();
        assert.equal(appendCalls, 1);
        assert.equal(orchestratorCalls, 1);

        // Second call with same client_message_id
        const res2 = await fetch(`${instance.url}/chat/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${validToken}`,
            Origin: TENANT_ORIGIN
          },
          body: JSON.stringify(payload)
        });

        assert.equal(res2.status, 200);
        const data2 = await res2.json();

        // Must match exact same body
        assert.deepEqual(data2, data1);

        // Assert NO second events.append and NO second handleInbound call!
        assert.equal(appendCalls, 1, 'events.append must NOT be called a second time');
        assert.equal(orchestratorCalls, 1, 'orchestrator.handleInbound must NOT be called a second time');
      } finally {
        await instance.close();
      }
    });
  });

  describe('CORS and Pre-Flight Options', () => {
    it('responds to OPTIONS /chat/messages with 204 and Allow header', async () => {
      const app = createTestApp();
      const instance = await startServer(app);
      try {
        const res = await fetch(`${instance.url}/chat/messages`, {
          method: 'OPTIONS',
          headers: {
            Origin: TENANT_ORIGIN
          }
        });

        assert.equal(res.status, 204);
        assert.equal(res.headers.get('allow'), 'POST, OPTIONS');
      } finally {
        await instance.close();
      }
    });
  });

  describe('Clean-Room Invariants', () => {
    it('contains zero occurrences of process.env and console.* in routes.js', () => {
      const src = fs.readFileSync(path.resolve(__dirname, '../../../src/channels/chat/routes.js'), 'utf8');
      assert.equal(src.includes('process.env'), false);
      assert.equal(/console\s*\.\s*(log|error|warn|info|debug)/.test(src), false);
    });
  });
});
