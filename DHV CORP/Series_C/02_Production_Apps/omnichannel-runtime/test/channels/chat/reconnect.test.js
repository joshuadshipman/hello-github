'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const express = require('express');
const http = require('http');

const { createChatRoutes } = require('../../../src/channels/chat/routes');
const { mintChatToken } = require('../../../src/channels/chat/session_token');

const TEST_SECRET = 'test_reconnect_secret_key_1234567890123456';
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

describe('Chat Reconnect and Session Recovery (OMNI-CHAT-009)', () => {
  const defaultSession = Object.freeze({
    tenantId: 'ten_recon_prod',
    conversationId: 'cnv_recon_101',
    sessionId: 'ses_recon_202',
    anonId: 'anon_recon_303'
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

  describe('Stream Reconnect & Historical Replay', () => {
    it('connecting with Last-Event-ID set to event N delivers events N+1.. in order, then live events with no duplicates or gaps', async () => {
      const history = [
        {
          id: 'evt_1',
          type: 'message.sent',
          tenantId: defaultSession.tenantId,
          conversationId: defaultSession.conversationId,
          data: { text: 'Message 1' }
        },
        {
          id: 'evt_2',
          type: 'message.sent',
          tenantId: defaultSession.tenantId,
          conversationId: defaultSession.conversationId,
          data: { text: 'Message 2' }
        },
        {
          id: 'evt_3',
          type: 'message.sent',
          tenantId: defaultSession.tenantId,
          conversationId: defaultSession.conversationId,
          data: { text: 'Message 3' }
        }
      ];

      let liveSubscriber = null;
      const mockEventLog = {
        listByConversation: async () => [...history],
        subscribe: (filter, cb) => {
          liveSubscriber = typeof filter === 'function' ? filter : cb;
          return () => {
            liveSubscriber = null;
          };
        }
      };

      const app = createTestApp({
        eventLog: mockEventLog
      });
      const srv = await startServer(app);

      try {
        const res = await fetch(`${srv.url}/chat/stream`, {
          headers: {
            Origin: TENANT_ORIGIN,
            Authorization: `Bearer ${validToken}`,
            'Last-Event-ID': 'evt_1'
          }
        });

        assert.equal(res.status, 200);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();

        // While reader is connected, publish a live event (evt_4)
        assert.ok(typeof liveSubscriber === 'function');
        liveSubscriber({
          id: 'evt_4',
          type: 'message.sent',
          tenantId: defaultSession.tenantId,
          conversationId: defaultSession.conversationId,
          data: { text: 'Message 4 (live)' }
        });

        // Read accumulated chunks
        let receivedText = '';
        while (receivedText.indexOf('evt_4') === -1) {
          const { value, done } = await reader.read();
          if (done) break;
          receivedText += decoder.decode(value);
        }

        // Verify: evt_1 should NOT be present; evt_2, evt_3
        assert.equal(receivedText.indexOf('evt_1'), -1, 'evt_1 must not be replayed');
        assert.ok(receivedText.indexOf('evt_2') !== -1, 'evt_2 must be replayed');
        assert.ok(receivedText.indexOf('evt_3') !== -1, 'evt_3 must be replayed');
        assert.ok(receivedText.indexOf('evt_4') !== -1, 'evt_4 live event must be delivered');

        // Order check: evt_2 before evt_3 before evt_4
        const idx2 = receivedText.indexOf('evt_2');
        const idx3 = receivedText.indexOf('evt_3');
        const idx4 = receivedText.indexOf('evt_4');
        assert.ok(idx2 < idx3, 'evt_2 must precede evt_3');
        assert.ok(idx3 < idx4, 'evt_3 must precede evt_4');

        // No duplicates
        assert.equal(receivedText.split('evt_2').length - 1, 1, 'evt_2 must appear exactly once');
        assert.equal(receivedText.split('evt_3').length - 1, 1, 'evt_3 must appear exactly once');
        assert.equal(receivedText.split('evt_4').length - 1, 1, 'evt_4 must appear exactly once');

        await reader.cancel();
      } finally {
        await srv.close();
      }
    });

    it('supports ?after= query parameter as an alternative cursor', async () => {
      const history = [
        { id: 'evt_1', type: 'message.sent', tenantId: defaultSession.tenantId, conversationId: defaultSession.conversationId, data: { text: 'A' } },
        { id: 'evt_2', type: 'message.sent', tenantId: defaultSession.tenantId, conversationId: defaultSession.conversationId, data: { text: 'B' } },
        { id: 'evt_3', type: 'message.sent', tenantId: defaultSession.tenantId, conversationId: defaultSession.conversationId, data: { text: 'C' } }
      ];

      const mockEventLog = {
        listByConversation: async () => [...history],
        subscribe: () => () => {}
      };

      const app = createTestApp({ eventLog: mockEventLog });
      const srv = await startServer(app);

      try {
        const res = await fetch(`${srv.url}/chat/stream?after=evt_2`, {
          headers: {
            Origin: TENANT_ORIGIN,
            Authorization: `Bearer ${validToken}`
          }
        });

        assert.equal(res.status, 200);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();

        let receivedText = '';
        while (receivedText.indexOf('evt_3') === -1) {
          const { value, done } = await reader.read();
          if (done) break;
          receivedText += decoder.decode(value);
        }

        assert.equal(receivedText.indexOf('evt_1'), -1, 'evt_1 must not be replayed');
        assert.equal(receivedText.indexOf('evt_2'), -1, 'evt_2 must not be replayed');
        assert.ok(receivedText.indexOf('evt_3') !== -1, 'evt_3 must be replayed');

        await reader.cancel();
      } finally {
        await srv.close();
      }
    });

    it('an unknown but well-formed cursor replays the whole conversation', async () => {
      const history = [
        { id: 'evt_1', type: 'message.sent', tenantId: defaultSession.tenantId, conversationId: defaultSession.conversationId, data: { text: 'A' } },
        { id: 'evt_2', type: 'message.sent', tenantId: defaultSession.tenantId, conversationId: defaultSession.conversationId, data: { text: 'B' } }
      ];

      const mockEventLog = {
        listByConversation: async () => [...history],
        subscribe: () => () => {}
      };

      const app = createTestApp({ eventLog: mockEventLog });
      const srv = await startServer(app);

      try {
        const res = await fetch(`${srv.url}/chat/stream`, {
          headers: {
            Origin: TENANT_ORIGIN,
            Authorization: `Bearer ${validToken}`,
            'Last-Event-ID': 'evt_unknown_999'
          }
        });

        assert.equal(res.status, 200);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();

        let receivedText = '';
        while (receivedText.indexOf('evt_2') === -1) {
          const { value, done } = await reader.read();
          if (done) break;
          receivedText += decoder.decode(value);
        }

        assert.ok(receivedText.indexOf('evt_1') !== -1, 'evt_1 must be replayed for unknown cursor');
        assert.ok(receivedText.indexOf('evt_2') !== -1, 'evt_2 must be replayed for unknown cursor');

        await reader.cancel();
      } finally {
        await srv.close();
      }
    });

    it('a malformed cursor gets 400', async () => {
      const mockEventLog = {
        listByConversation: async () => [],
        subscribe: () => () => {}
      };

      const app = createTestApp({ eventLog: mockEventLog });
      const srv = await startServer(app);

      try {
        const res = await fetch(`${srv.url}/chat/stream`, {
          headers: {
            Origin: TENANT_ORIGIN,
            Authorization: `Bearer ${validToken}`,
            'Last-Event-ID': 'not a valid cursor!!!'
          }
        });

        assert.equal(res.status, 400);
      } finally {
        await srv.close();
      }
    });
  });

  describe('GET /chat/transcript', () => {
    it('returns customer and assistant messages in log order and the last_event_id a client can pass as a cursor', async () => {
      const history = [
        {
          id: 'evt_1',
          type: 'message.sent',
          tenantId: defaultSession.tenantId,
          conversationId: defaultSession.conversationId,
          data: { role: 'customer', text: 'Hello' }
        },
        {
          id: 'evt_2',
          type: 'message.sent',
          tenantId: defaultSession.tenantId,
          conversationId: defaultSession.conversationId,
          data: { role: 'assistant', text: 'Hi there' }
        },
        {
          id: 'evt_3',
          type: 'message.sent',
          tenantId: defaultSession.tenantId,
          conversationId: defaultSession.conversationId,
          data: { role: 'customer', text: 'How are you?' }
        }
      ];

      const mockEventLog = {
        listByConversation: async () => [...history],
        subscribe: () => () => {}
      };

      const app = createTestApp({ eventLog: mockEventLog });
      const srv = await startServer(app);

      try {
        const res = await fetch(`${srv.url}/chat/transcript`, {
          headers: {
            Origin: TENANT_ORIGIN,
            Authorization: `Bearer ${validToken}`
          }
        });

        assert.equal(res.status, 200);
        const body = await res.json();

        assert.ok(Array.isArray(body.messages), 'messages must be an array');
        assert.equal(body.messages.length, 3);
        assert.equal(body.messages[0].role, 'customer');
        assert.equal(body.messages[0].text, 'Hello');
        assert.equal(body.messages[1].role, 'assistant');
        assert.equal(body.messages[1].text, 'Hi there');
        assert.equal(body.messages[2].role, 'customer');
        assert.equal(body.messages[2].text, 'How are you?');
        assert.equal(body.last_event_id, 'evt_3');
      } finally {
        await srv.close();
      }
    });

    it('with a token past its expiry the transcript route answers 401 CHAT_TOKEN_EXPIRED', async () => {
      const expiredToken = mintChatToken(defaultSession, TEST_SECRET, -10);

      const mockEventLog = {
        listByConversation: async () => [],
        subscribe: () => () => {}
      };

      const app = createTestApp({ eventLog: mockEventLog });
      const srv = await startServer(app);

      try {
        const res = await fetch(`${srv.url}/chat/transcript`, {
          headers: {
            Origin: TENANT_ORIGIN,
            Authorization: `Bearer ${expiredToken}`
          }
        });

        assert.equal(res.status, 401);
        const body = await res.json();
        assert.equal(body.code, 'CHAT_TOKEN_EXPIRED');
      } finally {
        await srv.close();
      }
    });

    it('after a new session call with the same anon_id (continuation resumed: true) the transcript shows the earlier messages', async () => {
      const history = [
        {
          id: 'evt_1',
          type: 'message.sent',
          tenantId: defaultSession.tenantId,
          conversationId: defaultSession.conversationId,
          data: { role: 'customer', text: 'Earlier message' }
        },
        {
          id: 'evt_2',
          type: 'message.sent',
          tenantId: defaultSession.tenantId,
          conversationId: defaultSession.conversationId,
          data: { role: 'assistant', text: 'Earlier reply' }
        }
      ];

      const mockEventLog = {
        listByConversation: async () => [...history],
        subscribe: () => () => {}
      };

      const mockSessionStore = {
        createSession: async ({ anonId }) => {
          if (anonId === defaultSession.anonId) {
            return {
              resumed: true,
              tenantId: defaultSession.tenantId,
              conversationId: defaultSession.conversationId,
              sessionId: 'ses_recon_new_999',
              anonId: defaultSession.anonId
            };
          }
          return {
            resumed: false,
            tenantId: defaultSession.tenantId,
            conversationId: 'cnv_new',
            sessionId: 'ses_new',
            anonId
          };
        }
      };

      const app = createTestApp({
        eventLog: mockEventLog,
        sessionStore: mockSessionStore
      });
      const srv = await startServer(app);

      try {
        const sessionRes = await fetch(`${srv.url}/chat/sessions`, {
          method: 'POST',
          headers: {
            Origin: TENANT_ORIGIN,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ anon_id: defaultSession.anonId })
        });

        assert.equal(sessionRes.status, 200);
        const sessionBody = await sessionRes.json();
        assert.equal(sessionBody.resumed, true);
        assert.ok(sessionBody.token, 'new session must return a token');

        const transcriptRes = await fetch(`${srv.url}/chat/transcript`, {
          headers: {
            Origin: TENANT_ORIGIN,
            Authorization: `Bearer ${sessionBody.token}`
          }
        });

        assert.equal(transcriptRes.status, 200);
        const transcriptBody = await transcriptRes.json();
        assert.ok(Array.isArray(transcriptBody.messages));
        assert.equal(transcriptBody.messages.length, 2);
        assert.equal(transcriptBody.messages[0].text, 'Earlier message');
        assert.equal(transcriptBody.messages[1].text, 'Earlier reply');
        assert.equal(transcriptBody.last_event_id, 'evt_2');
      } finally {
        await srv.close();
      }
    });
  });
});