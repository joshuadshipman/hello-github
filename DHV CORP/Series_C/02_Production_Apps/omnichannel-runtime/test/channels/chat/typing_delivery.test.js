'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const { EventEmitter } = require('events');

const {
  ChatAdapter,
  createChatAdapter,
  TYPING_SAFETY_TIMEOUT_MS
} = require('../../../src/channels/chat/chat_adapter');
const { createChatRoutes } = require('../../../src/channels/chat/routes');
const { createChatStreamHandler } = require('../../../src/channels/chat/stream');
const { mintChatToken } = require('../../../src/channels/chat/session_token');

const TEST_SECRET = 'test_typing_delivery_secret_key_12345';
const TENANT_ORIGIN = 'https://widget.tenant.com';

function createEventBus() {
  const events = [];
  const subscribers = [];
  return {
    events,
    subscribers,
    publish(type, payload) {
      events.push({ type, payload });
      for (const fn of subscribers) {
        fn({ type, ...payload });
      }
    },
    emit(type, payload) {
      events.push({ type, payload });
      for (const fn of subscribers) {
        fn({ type, ...payload });
      }
    },
    subscribe(fn) {
      subscribers.push(fn);
      return () => {
        const idx = subscribers.indexOf(fn);
        if (idx >= 0) subscribers.splice(idx, 1);
      };
    }
  };
}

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

function createMockReqRes(session) {
  const req = new EventEmitter();
  req.headers = { authorization: 'Bearer mock_token' };
  req.chatSession = session;
  const res = new EventEmitter();
  res.written = [];
  res.headers = {};
  res.statusCode = 200;
  res.setHeader = (k, v) => {
    res.headers[k.toLowerCase()] = v;
  };
  res.flushHeaders = () => {};
  res.write = (chunk) => {
    res.written.push(chunk);
    return true;
  };
  res.end = () => {
    res.ended = true;
  };
  return { req, res };
}

// ---------------------------------------------------------------------------
// 1. Typing Lifecycle Tests (OMNI-CHAT-010)
// ---------------------------------------------------------------------------

test('one turn publishes typing started before orchestrator and stopped after', async () => {
  const bus = createEventBus();
  const order = [];
  const adapter = new ChatAdapter({
    eventBus: bus,
    orchestrator: async () => {
      order.push('orchestrator');
      return { ok: true };
    }
  });

  await adapter.runTurn({ conversationId: 'c1', message: 'hi', eventId: 'e1' });

  const startedIdx = bus.events.findIndex((e) => e.type === 'typing.started');
  const stoppedIdx = bus.events.findIndex((e) => e.type === 'typing.stopped');
  assert.ok(startedIdx >= 0, 'typing.started emitted');
  assert.ok(stoppedIdx >= 0, 'typing.stopped emitted');
  assert.ok(startedIdx < stoppedIdx, 'started before stopped');
  assert.deepStrictEqual(order, ['orchestrator']);
});

test('typing stopped is published when orchestrator throws', async () => {
  const bus = createEventBus();
  const adapter = new ChatAdapter({
    eventBus: bus,
    orchestrator: async () => {
      throw new Error('boom');
    }
  });

  await assert.rejects(() => adapter.runTurn({ conversationId: 'c1', message: 'hi', eventId: 'e2' }));

  const stopped = bus.events.filter((e) => e.type === 'typing.stopped');
  assert.strictEqual(stopped.length, 1);
});

test('typing stopped published at 30000ms of injected timer time and not again later', async () => {
  const bus = createEventBus();
  let scheduled = null;
  let cleared = false;
  const adapter = new ChatAdapter({
    eventBus: bus,
    orchestrator: () => new Promise(() => {}),
    setTimeoutFn: (fn, ms) => {
      scheduled = { fn, ms };
      return 1;
    },
    clearTimeoutFn: () => {
      cleared = true;
    }
  });

  adapter.runTurn({ conversationId: 'c1', message: 'hi', eventId: 'e3' });

  assert.ok(scheduled, 'timer scheduled');
  assert.strictEqual(scheduled.ms, TYPING_SAFETY_TIMEOUT_MS);

  scheduled.fn();

  const stopped = bus.events.filter((e) => e.type === 'typing.stopped');
  assert.strictEqual(stopped.length, 1);

  scheduled.fn();
  const stoppedAgain = bus.events.filter((e) => e.type === 'typing.stopped');
  assert.strictEqual(stoppedAgain.length, 1);
  assert.strictEqual(cleared, false);
});

// ---------------------------------------------------------------------------
// 2. Stream Delivery State & Deduplication Tests
// ---------------------------------------------------------------------------

test('streamed assistant message results in exactly one DELIVERED event across two connected streams', async () => {
  const bus = createEventBus();
  const deliveryEvents = [];
  bus.subscribe((evt) => {
    if (evt.type === 'delivery') {
      deliveryEvents.push(evt);
    }
  });

  const adapter = createChatAdapter({ eventBus: bus });
  const deliveryTracker = new Set();

  const handler = createChatStreamHandler({
    eventLog: { subscribe: (fn) => bus.subscribe(fn), listByConversation: async () => [] },
    bus,
    chatAdapter: adapter,
    deliveryTracker
  });

  const session = {
    tenantId: 'ten_stream_1',
    conversationId: 'cnv_stream_1',
    sessionId: 'ses_1',
    anonId: 'anon_1'
  };

  const stream1 = createMockReqRes(session);
  const stream2 = createMockReqRes(session);

  await handler(stream1.req, stream1.res);
  await handler(stream2.req, stream2.res);

  // Dispatch an assistant message event to both streams
  const assistantEvent = {
    id: 'evt_assistant_msg_99',
    type: 'message.sent',
    tenant_id: 'ten_stream_1',
    conversation_id: 'cnv_stream_1',
    body: 'Hello from assistant!'
  };

  bus.publish('message.sent', assistantEvent);

  // Both streams received the frame
  assert.ok(stream1.res.written.some((w) => w.includes('Hello from assistant!')));
  assert.ok(stream2.res.written.some((w) => w.includes('Hello from assistant!')));

  // But delivery event DELIVERED was published exactly once
  const delivered = deliveryEvents.filter((d) => d.status === 'DELIVERED' && d.eventId === 'evt_assistant_msg_99');
  assert.strictEqual(delivered.length, 1);

  // Clean up streams
  stream1.req.emit('close');
  stream2.req.emit('close');
});

// ---------------------------------------------------------------------------
// 3. Authenticated POST /chat/ack Tests
// ---------------------------------------------------------------------------

test('ack for event of another conversation returns 404 and appends nothing', () => {
  const bus = createEventBus();
  const adapter = new ChatAdapter({ eventBus: bus, orchestrator: async () => ({}) });

  adapter.recordDelivered({ conversationId: 'c1', eventId: 'e4', tenantId: 't1' });
  const before = bus.events.length;

  const result = adapter.recordReceived({ conversationId: 'c2', eventId: 'e4', tenantId: 't1' });

  assert.strictEqual(result.status, 404);
  assert.strictEqual(bus.events.length, before);
});

test('ack for event of another tenant returns 404 and appends nothing', () => {
  const bus = createEventBus();
  const adapter = new ChatAdapter({ eventBus: bus, orchestrator: async () => ({}) });

  adapter.recordDelivered({ conversationId: 'c1', eventId: 'e5', tenantId: 't1' });
  const before = bus.events.length;

  const result = adapter.recordReceived({ conversationId: 'c1', eventId: 'e5', tenantId: 't2' });

  assert.strictEqual(result.status, 404);
  assert.strictEqual(bus.events.length, before);
});

test('POST /chat/ack endpoint full lifecycle (auth, success, 404 mismatch, 400 bad request, 401 unauth)', async () => {
  const bus = createEventBus();
  const appendedEvents = [];
  const fakeEvents = {
    async append(evt) {
      appendedEvents.push(evt);
    },
    subscribe: () => () => {},
    listByConversation: async () => []
  };

  const adapter = createChatAdapter({ eventBus: bus, events: fakeEvents });

  const session1 = {
    tenantId: 'ten_ack_test',
    conversationId: 'cnv_ack_101',
    sessionId: 'ses_ack_1',
    anonId: 'anon_ack_1'
  };

  const session2 = {
    tenantId: 'ten_ack_test',
    conversationId: 'cnv_ack_202',
    sessionId: 'ses_ack_2',
    anonId: 'anon_ack_2'
  };

  const token1 = mintChatToken(session1, TEST_SECRET, 3600);
  const token2 = mintChatToken(session2, TEST_SECRET, 3600);

  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.widget_config = { allowed_origins: [TENANT_ORIGIN] };
    next();
  });

  const routes = createChatRoutes({
    tokenSecret: TEST_SECRET,
    chatAdapter: adapter,
    events: fakeEvents,
    bus
  });
  app.use(routes);

  const srv = await startServer(app);

  try {
    // 1. Missing Authorization header -> 401
    const unauthRes = await fetch(`${srv.url}/chat/ack`, {
      method: 'POST',
      headers: {
        Origin: TENANT_ORIGIN,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ event_id: 'evt_delivered_1' })
    });
    assert.strictEqual(unauthRes.status, 401);

    // 2. Invalid token -> 401
    const badTokenRes = await fetch(`${srv.url}/chat/ack`, {
      method: 'POST',
      headers: {
        Origin: TENANT_ORIGIN,
        Authorization: 'Bearer bad.token.value',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ event_id: 'evt_delivered_1' })
    });
    assert.strictEqual(badTokenRes.status, 401);

    // 3. Missing event_id -> 400
    const missingEventRes = await fetch(`${srv.url}/chat/ack`, {
      method: 'POST',
      headers: {
        Origin: TENANT_ORIGIN,
        Authorization: `Bearer ${token1}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({})
    });
    assert.strictEqual(missingEventRes.status, 400);

    // 4. Record DELIVERED state for session 1
    adapter.recordDelivered({
      conversationId: session1.conversationId,
      tenantId: session1.tenantId,
      eventId: 'evt_delivered_1'
    });

    // 5. Ack with session 2 (different conversation) -> 404 Not Found & no event appended
    const countBeforeMismatch = appendedEvents.length;
    const mismatchRes = await fetch(`${srv.url}/chat/ack`, {
      method: 'POST',
      headers: {
        Origin: TENANT_ORIGIN,
        Authorization: `Bearer ${token2}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ event_id: 'evt_delivered_1' })
    });
    assert.strictEqual(mismatchRes.status, 404);
    assert.strictEqual(appendedEvents.length, countBeforeMismatch);

    // 6. Ack with session 1 (matching conversation) -> 200 OK & RECEIVED state recorded
    const successRes = await fetch(`${srv.url}/chat/ack`, {
      method: 'POST',
      headers: {
        Origin: TENANT_ORIGIN,
        Authorization: `Bearer ${token1}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ event_id: 'evt_delivered_1' })
    });
    assert.strictEqual(successRes.status, 200);
    const body = await successRes.json();
    assert.strictEqual(body.ok, true);
    assert.strictEqual(body.status, 'RECEIVED');
    assert.strictEqual(body.event_id, 'evt_delivered_1');

    // 7. Verify event log has appended delivery event with RECEIVED
    const appendedDelivery = appendedEvents.find(
      (e) => e.type === 'delivery' && e.event_id === 'evt_delivered_1' && e.status === 'RECEIVED'
    );
    assert.ok(appendedDelivery, 'RECEIVED delivery event appended to event log');
    assert.strictEqual(appendedDelivery.conversation_id, session1.conversationId);
  } finally {
    await srv.close();
  }
});

// ---------------------------------------------------------------------------
// 4. Clean-Room Invariants & Deep Freeze
// ---------------------------------------------------------------------------

test('clean-room check: zero process.env access and zero console.* logging in chat_adapter.js', () => {
  const filePath = path.resolve(__dirname, '../../../src/channels/chat/chat_adapter.js');
  const content = fs.readFileSync(filePath, 'utf8');

  assert.strictEqual(
    content.includes('process.env'),
    false,
    'chat_adapter.js must not contain process.env'
  );
  assert.strictEqual(
    /\bconsole\.(log|warn|error|info|debug)\b/.test(content),
    false,
    'chat_adapter.js must not contain console.* calls'
  );
});

test('exports are deeply frozen in chat_adapter.js', () => {
  const chatAdapterModule = require('../../../src/channels/chat/chat_adapter');
  assert.ok(Object.isFrozen(chatAdapterModule), 'chat_adapter module exports must be frozen');
  assert.ok(
    Object.isFrozen(chatAdapterModule.SUPPORTED_CHANNELS),
    'SUPPORTED_CHANNELS must be frozen'
  );
});