'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('http');

const { createChatRoutes, GREETING_NEW, GREETING_RESUMED } = require('../../../src/channels/chat/routes');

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

describe('POST /chat/sessions Endpoint', () => {
  function createTestApp(customDeps = {}) {
    const app = express();
    app.use(express.json());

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

  it('returns 400 when tenant_id is missing', async () => {
    const app = createTestApp();
    const instance = await startServer(app);
    try {
      const res = await fetch(`${instance.url}/chat/sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: TENANT_ORIGIN
        },
        body: JSON.stringify({ anon_id: 'anon_test' })
      });

      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.error, 'tenant_id_required');
    } finally {
      await instance.close();
    }
  });

  it('creates session, mints token, and returns 201 with greeting', async () => {
    const app = createTestApp();
    const instance = await startServer(app);
    try {
      const res = await fetch(`${instance.url}/chat/sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: TENANT_ORIGIN
        },
        body: JSON.stringify({
          tenant_id: 'ten_sessions_test',
          anon_id: 'anon_123'
        })
      });

      assert.equal(res.status, 201);
      const data = await res.json();
      assert.ok(typeof data.token === 'string');
      assert.ok(data.conversation_id.startsWith('cnv_'));
      assert.ok(data.session_id.startsWith('ses_'));
      assert.equal(data.anon_id, 'anon_123');
      assert.equal(data.greeting, GREETING_NEW);
    } finally {
      await instance.close();
    }
  });

  it('responds to OPTIONS /chat/sessions with 204 and Allow header', async () => {
    const app = createTestApp();
    const instance = await startServer(app);
    try {
      const res = await fetch(`${instance.url}/chat/sessions`, {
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
