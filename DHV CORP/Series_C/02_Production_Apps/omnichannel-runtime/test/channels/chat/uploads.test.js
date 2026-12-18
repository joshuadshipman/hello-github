'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');

const {
  createChatUploadsHandler,
  MAX_UPLOAD_BYTES
} = require('../../../src/channels/chat/uploads');

const PNG_1KB = (() => {
  const buf = Buffer.alloc(1024, 0);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  return buf;
})();

const PDF_BODY = Buffer.concat([
  Buffer.from('%PDF-1.7\n'),
  Buffer.alloc(64, 0x20)
]);

const JPEG_BODY = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(64, 0x00)
]);

function makeStore() {
  const calls = [];
  return {
    calls,
    put(id, body, meta) {
      calls.push({ id, body, meta });
      return Promise.resolve();
    }
  };
}

function makeEventBus() {
  const events = [];
  return {
    events,
    emit(name, payload) {
      events.push({ name, payload });
    }
  };
}

function startServer(handler) {
  const server = http.createServer((req, res) => {
    handler(req, res).catch(() => {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end();
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve(server);
    });
  });
}

function post(server, path, contentType, body) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method: 'POST',
        path,
        headers: {
          'Content-Type': contentType,
          'Content-Length': Buffer.byteLength(body)
        }
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8')
          });
        });
      }
    );
    req.on('error', reject);
    req.end(body);
  });
}

test('stores a 1 KB PNG with image/png header and returns 201 PENDING', async () => {
  const store = makeStore();
  const bus = makeEventBus();
  const handler = createChatUploadsHandler({
    attachmentStore: store,
    eventBus: bus,
    widgetConfig: { features: { uploads: true } }
  });
  const server = await startServer(handler);
  try {
    const res = await post(server, '/chat/uploads', 'image/png', PNG_1KB);
    assert.equal(res.statusCode, 201);
    const payload = JSON.parse(res.body);
    assert.equal(payload.scan_status, 'PENDING');
    assert.equal(payload.content_type, 'image/png');
    assert.equal(payload.size, PNG_1KB.length);
    assert.equal(store.calls.length, 1);
    assert.equal(store.calls[0].body.length, PNG_1KB.length);
    assert.equal(bus.events.length, 1);
    assert.equal(bus.events[0].name, 'attachment.received');
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('refuses a body one byte over the cap with 413 and never calls put', async () => {
  const store = makeStore();
  const handler = createChatUploadsHandler({
    attachmentStore: store,
    eventBus: makeEventBus(),
    widgetConfig: { features: { uploads: true } }
  });
  const server = await startServer(handler);
  try {
    const oversize = Buffer.alloc(MAX_UPLOAD_BYTES + 1, 0x41);
    const res = await post(server, '/chat/uploads', 'application/pdf', oversize);
    assert.equal(res.statusCode, 413);
    assert.equal(store.calls.length, 0);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('refuses a PDF body sent as image/png with 415 and stores nothing', async () => {
  const store = makeStore();
  const handler = createChatUploadsHandler({
    attachmentStore: store,
    eventBus: makeEventBus(),
    widgetConfig: { features: { uploads: true } }
  });
  const server = await startServer(handler);
  try {
    const res = await post(server, '/chat/uploads', 'image/png', PDF_BODY);
    assert.equal(res.statusCode, 415);
    assert.equal(store.calls.length, 0);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('refuses a text body sent as image/jpeg with 415 and stores nothing', async () => {
  const store = makeStore();
  const handler = createChatUploadsHandler({
    attachmentStore: store,
    eventBus: makeEventBus(),
    widgetConfig: { features: { uploads: true } }
  });
  const server = await startServer(handler);
  try {
    const res = await post(server, '/chat/uploads', 'image/jpeg', Buffer.from('hello world'));
    assert.equal(res.statusCode, 415);
    assert.equal(store.calls.length, 0);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('refuses with 403 before reading the body when uploads feature is disabled', async () => {
  const store = makeStore();
  const handler = createChatUploadsHandler({
    attachmentStore: store,
    eventBus: makeEventBus(),
    widgetConfig: { features: { uploads: false } }
  });
  const server = await startServer(handler);
  try {
    const res = await post(server, '/chat/uploads', 'image/png', PNG_1KB);
    assert.equal(res.statusCode, 403);
    assert.equal(store.calls.length, 0);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('accepts a valid JPEG body with image/jpeg header', async () => {
  const store = makeStore();
  const handler = createChatUploadsHandler({
    attachmentStore: store,
    eventBus: makeEventBus(),
    widgetConfig: { features: { uploads: true } }
  });
  const server = await startServer(handler);
  try {
    const res = await post(server, '/chat/uploads', 'image/jpeg', JPEG_BODY);
    assert.equal(res.statusCode, 201);
    assert.equal(store.calls.length, 1);
  } finally {
    server.close();
    await once(server, 'close');
  }
});