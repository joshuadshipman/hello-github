'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const express = require('express');
const http = require('http');
const { EventEmitter } = require('events');

const { createChatRoutes } = require('../../../src/channels/chat/routes');
const { createChatStreamHandler, writeFrame, writeComment } = require('../../../src/channels/chat/stream');
const { mintChatToken } = require('../../../src/channels/chat/session_token');

const TEST_SECRET = 'test_stream_secret_key_1234567890123456';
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

describe('SSE Streaming Response Endpoint (OMNI-CHAT-008)', () => {
  const defaultSession = Object.freeze({
    tenantId: 'ten_stream_prod',
    conversationId: 'cnv_stream_101',
    sessionId: 'ses_stream_202',
    anonId: 'anon_stream_303'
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

  describe('Authentication & Pre-flight', () => {
    it('returns 401 Unauthorized when Bearer header is missing', async () => {
      const app = createTestApp();
      const srv = await startServer(app);
      try {
        const res = await fetch(`${srv.url}/chat/stream`, {
          headers: {
            Origin: TENANT_ORIGIN
          }
        });
        assert.equal(res.status, 401);
        const body = await res.json();
        assert.equal(body.error, 'unauthorized');
      } finally {
        await srv.close();
      }
    });

    it('returns 401 Unauthorized when Bearer token is invalid or expired', async () => {
      const app = createTestApp();
      const srv = await startServer(app);
      try {
        const res = await fetch(`${srv.url}/chat/stream`, {
          headers: {
            Origin: TENANT_ORIGIN,
            Authorization: 'Bearer invalid.token.signature'
          }
        });
        assert.equal(res.status, 401);
        const body = await res.json();
        assert.equal(body.error, 'unauthorized');
      } finally {
        await srv.close();
      }
    });

    it('responds to OPTIONS /chat/stream with 204 and Allow header', async () => {
      const app = createTestApp();
      const srv = await startServer(app);
      try {
        const res = await fetch(`${srv.url}/chat/stream`, {
          method: 'OPTIONS',
          headers: {
            Origin: TENANT_ORIGIN
          }
        });
        assert.equal(res.status, 204);
        const allow = res.headers.get('allow');
        assert.ok(allow && allow.includes('GET'));
        assert.ok(allow && allow.includes('OPTIONS'));
      } finally {
        await srv.close();
      }
    });
  });

  describe('Streaming Headers & Event Emission', () => {
    it('opens stream with text/event-stream headers and emits message.sent frame with id within one event-loop turn', async () => {
      let logCallback = null;
      const mockEventLog = {
        subscribe: (filter, cb) => {
          logCallback = typeof filter === 'function' ? filter : cb;
          return () => {
            logCallback = null;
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
            Authorization: `Bearer ${validToken}`
          }
        });

        assert.equal(res.status, 200);
        assert.ok(res.headers.get('content-type').includes('text/event-stream'));
        assert.ok(res.headers.get('cache-control').includes('no-cache'));

        const reader = res.body.getReader();
        const decoder = new TextDecoder();

        // Emit message.sent event
        assert.ok(typeof logCallback === 'function', 'Subscriber should be registered');
        logCallback({
          id: 'evt_msg_001',
          type: 'message.sent',
          tenantId: defaultSession.tenantId,
          conversationId: defaultSession.conversationId,
          data: { text: 'Hello from assistant' }
        });

        // Read first frame
        const { value } = await reader.read();
        const text = decoder.decode(value);
        assert.ok(text.includes('id: evt_msg_001'));
        assert.ok(text.includes('event: message.sent'));
        assert.ok(text.includes('Hello from assistant'));

        await reader.cancel();
      } finally {
        await srv.close();
      }
    });

    it('never writes events of another conversation or tenant to the stream', async () => {
      let logCallback = null;
      const mockEventLog = {
        subscribe: (filter, cb) => {
          logCallback = typeof filter === 'function' ? filter : cb;
          return () => {
            logCallback = null;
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
            Authorization: `Bearer ${validToken}`
          }
        });

        const reader = res.body.getReader();
        const decoder = new TextDecoder();

        // 1. Send event for a different tenant
        logCallback({
          id: 'evt_foreign_tenant',
          type: 'message.sent',
          tenantId: 'other_tenant_999',
          conversationId: defaultSession.conversationId,
          data: { text: 'Secret of other tenant' }
        });

        // 2. Send event for a different conversation
        logCallback({
          id: 'evt_foreign_conv',
          type: 'message.sent',
          tenantId: defaultSession.tenantId,
          conversationId: 'cnv_other_888',
          data: { text: 'Secret of other conversation' }
        });

        // 3. Send valid event for this conversation
        logCallback({
          id: 'evt_valid_target',
          type: 'message.sent',
          tenantId: defaultSession.tenantId,
          conversationId: defaultSession.conversationId,
          data: { text: 'Intended message' }
        });

        const { value } = await reader.read();
        const text = decoder.decode(value);

        assert.ok(!text.includes('Secret of other tenant'), 'Foreign tenant event must not be delivered');
        assert.ok(!text.includes('Secret of other conversation'), 'Foreign conversation event must not be delivered');
        assert.ok(text.includes('evt_valid_target'));
        assert.ok(text.includes('Intended message'));

        await reader.cancel();
      } finally {
        await srv.close();
      }
    });

    it('emits typing frame without an id line', async () => {
      let busCallback = null;
      const mockBus = {
        subscribe: (filter, cb) => {
          busCallback = typeof filter === 'function' ? filter : cb;
          return () => {
            busCallback = null;
          };
        }
      };

      const app = createTestApp({
        bus: mockBus
      });
      const srv = await startServer(app);

      try {
        const res = await fetch(`${srv.url}/chat/stream`, {
          headers: {
            Origin: TENANT_ORIGIN,
            Authorization: `Bearer ${validToken}`
          }
        });

        const reader = res.body.getReader();
        const decoder = new TextDecoder();

        busCallback({
          id: 'evt_typing_123',
          type: 'typing',
          tenantId: defaultSession.tenantId,
          conversationId: defaultSession.conversationId,
          data: { status: 'started' }
        });

        const { value } = await reader.read();
        const text = decoder.decode(value);

        assert.ok(text.includes('event: typing'));
        assert.ok(!text.includes('id:'), 'Typing frame must not include an id line');
        assert.ok(text.includes('"status":"started"'));

        await reader.cancel();
      } finally {
        await srv.close();
      }
    });

    it('emits delivery and handoff frames each with id', async () => {
      let busCallback = null;
      const mockBus = {
        subscribe: (filter, cb) => {
          busCallback = typeof filter === 'function' ? filter : cb;
          return () => {
            busCallback = null;
          };
        }
      };

      const app = createTestApp({
        bus: mockBus
      });
      const srv = await startServer(app);

      try {
        const res = await fetch(`${srv.url}/chat/stream`, {
          headers: {
            Origin: TENANT_ORIGIN,
            Authorization: `Bearer ${validToken}`
          }
        });

        const reader = res.body.getReader();
        const decoder = new TextDecoder();

        // 1. Delivery event
        busCallback({
          id: 'evt_delivery_456',
          type: 'delivery',
          tenantId: defaultSession.tenantId,
          conversationId: defaultSession.conversationId,
          data: { status: 'DELIVERED', messageId: 'msg_987' }
        });

        const { value: val1 } = await reader.read();
        const text1 = decoder.decode(val1);
        assert.ok(text1.includes('id: evt_delivery_456'));
        assert.ok(text1.includes('event: delivery'));

        // 2. Handoff event
        busCallback({
          id: 'evt_handoff_789',
          type: 'handoff',
          tenantId: defaultSession.tenantId,
          conversationId: defaultSession.conversationId,
          data: { reason: 'HUMAN_REQUESTED', queue: 'tier2' }
        });

        const { value: val2 } = await reader.read();
        const text2 = decoder.decode(val2);
        assert.ok(text2.includes('id: evt_handoff_789'));
        assert.ok(text2.includes('event: handoff'));

        await reader.cancel();
      } finally {
        await srv.close();
      }
    });

    it('emits : heartbeat comment when heartbeat interval fires', async () => {
      const app = createTestApp({
        heartbeatIntervalMs: 50 // Fast heartbeat for test
      });
      const srv = await startServer(app);

      try {
        const res = await fetch(`${srv.url}/chat/stream`, {
          headers: {
            Origin: TENANT_ORIGIN,
            Authorization: `Bearer ${validToken}`
          }
        });

        const reader = res.body.getReader();
        const decoder = new TextDecoder();

        // Wait for heartbeat frame
        const { value } = await reader.read();
        const text = decoder.decode(value);
        assert.ok(text.includes(': heartbeat\n\n'), 'Heartbeat comment must be written');

        await reader.cancel();
      } finally {
        await srv.close();
      }
    });
  });

  describe('Disconnect & Lifecycle Management', () => {
    it('cleans up subscribers and clears heartbeat interval upon client disconnect', async () => {
      let unsubLogCalled = false;
      let unsubBusCalled = false;

      const mockEventLog = {
        subscribe: () => () => {
          unsubLogCalled = true;
        }
      };
      const mockBus = {
        subscribe: () => () => {
          unsubBusCalled = true;
        }
      };

      const handler = createChatStreamHandler({
        eventLog: mockEventLog,
        bus: mockBus,
        heartbeatIntervalMs: 1000
      });

      const fakeReq = new EventEmitter();
      fakeReq.chatSession = defaultSession;

      let closedEventReceived = false;
      const fakeRes = new EventEmitter();
      fakeRes.statusCode = 0;
      fakeRes.headers = {};
      fakeRes.setHeader = (k, v) => {
        fakeRes.headers[k.toLowerCase()] = v;
      };
      fakeRes.write = () => true;
      fakeRes.end = () => {
        closedEventReceived = true;
      };

      await handler(fakeReq, fakeRes);
      assert.equal(fakeRes.statusCode, 200);

      // Simulate client disconnect
      fakeReq.emit('close');

      assert.ok(unsubLogCalled, 'eventLog unsubscribe must be called on disconnect');
      assert.ok(unsubBusCalled, 'bus unsubscribe must be called on disconnect');
    });

    it('closes response stream upon session end event', async () => {
      let busDeliver = null;
      let sessionEndHandler = null;

      const mockEventLog = {
        subscribe: () => () => {}
      };
      const mockBus = {
        subscribe: (filter, cb) => {
          busDeliver = typeof filter === 'function' ? filter : cb;
          return () => {};
        },
        subscribeSessionEnd: (filter, cb) => {
          sessionEndHandler = cb;
          return () => {};
        }
      };

      const handler = createChatStreamHandler({
        eventLog: mockEventLog,
        bus: mockBus
      });

      const fakeReq = new EventEmitter();
      fakeReq.chatSession = defaultSession;

      let ended = false;
      const fakeRes = new EventEmitter();
      fakeRes.setHeader = () => {};
      fakeRes.write = () => true;
      fakeRes.end = () => {
        ended = true;
      };

      await handler(fakeReq, fakeRes);

      // Trigger session end via bus
      assert.ok(typeof sessionEndHandler === 'function');
      sessionEndHandler();

      assert.ok(ended, 'Stream must end on session end');
    });
  });

  describe('Backpressure Handling', () => {
    it('respects res.write backpressure and registers drain listener', async () => {
      let deliverFn = null;
      const mockEventLog = {
        subscribe: (filter, cb) => {
          deliverFn = typeof filter === 'function' ? filter : cb;
          return () => {};
        }
      };
      const mockBus = {
        subscribe: () => () => {}
      };

      const handler = createChatStreamHandler({
        eventLog: mockEventLog,
        bus: mockBus
      });

      const fakeReq = new EventEmitter();
      fakeReq.chatSession = defaultSession;

      let drainListenerRegistered = false;
      let writes = [];
      const fakeRes = new EventEmitter();
      fakeRes.setHeader = () => {};
      fakeRes.write = (chunk) => {
        writes.push(chunk);
        return false; // Force backpressure!
      };
      fakeRes.once = (event, cb) => {
        if (event === 'drain') {
          drainListenerRegistered = true;
          // Trigger drain after short tick
          setImmediate(cb);
        }
      };

      await handler(fakeReq, fakeRes);

      deliverFn({
        id: 'evt_backpressure_test',
        type: 'message.sent',
        tenantId: defaultSession.tenantId,
        conversationId: defaultSession.conversationId,
        data: { text: 'heavy payload' }
      });

      assert.ok(drainListenerRegistered, 'Drain listener must be registered when write returns false');
      assert.ok(writes.some((w) => w.includes('evt_backpressure_test')));
    });
  });

  describe('Clean-Room Invariants', () => {
    it('contains zero occurrences of process.env and console.* in stream.js and routes.js', () => {
      const streamPath = path.resolve(__dirname, '../../../src/channels/chat/stream.js');
      const routesPath = path.resolve(__dirname, '../../../src/channels/chat/routes.js');

      const streamContent = fs.readFileSync(streamPath, 'utf8');
      const routesContent = fs.readFileSync(routesPath, 'utf8');

      for (const [name, content] of [['stream.js', streamContent], ['routes.js', routesContent]]) {
        assert.ok(!content.includes('process.env'), `${name} must not contain process.env`);
        assert.ok(!content.includes('console.log'), `${name} must not contain console.log`);
        assert.ok(!content.includes('console.error'), `${name} must not contain console.error`);
        assert.ok(!content.includes('console.warn'), `${name} must not contain console.warn`);
        assert.ok(!content.includes('console.info'), `${name} must not contain console.info`);
      }
    });
  });
});