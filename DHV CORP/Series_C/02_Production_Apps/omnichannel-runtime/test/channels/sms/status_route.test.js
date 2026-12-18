'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const express = require('express');

const {
  attachSmsStatusRoute,
  createSmsStatusRoute,
  handleSmsStatus,
  resolveDeliveryState,
  STATUS_RANK,
  EMPTY_TWIML_RESPONSE
} = require('../../../src/channels/sms/status_route');
const { computeSignature } = require('../../../src/security/twilio_signature');
const { createMemoryRepos } = require('../../../src/persistence/memory');
const { validatePayload } = require('../../../src/contracts/payload_schemas');
const { createSmsSender } = require('../../../src/channels/sms/outbound');
const { createFakeTwilio } = require('../../../src/channels/twilio/fake_twilio');

/**
 * Starts an Express app on an ephemeral port.
 *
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
        close: () => new Promise((res) => server.close(res))
      });
    });
    server.on('error', reject);
  });
}

/**
 * Sends a form-urlencoded POST request.
 *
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

test('SMS Delivery Status Callback Route (OMNI-SMS-009)', async (suite) => {
  const AUTH_TOKEN = 'test_twilio_secret_token_12345';
  const TENANT_ID = 'ten_trades_hvac_01';

  await suite.test('Module structure, exports, and zero process.env invariant', () => {
    const srcPath = path.resolve(__dirname, '../../../src/channels/sms/status_route.js');
    const content = fs.readFileSync(srcPath, 'utf8');

    assert.equal(
      content.match(/process\.env|console\./g),
      null,
      'status_route.js must contain zero process.env and zero console.* occurrences'
    );

    assert.equal(typeof attachSmsStatusRoute, 'function');
    assert.equal(typeof createSmsStatusRoute, 'function');
    assert.equal(typeof handleSmsStatus, 'function');
    assert.equal(typeof resolveDeliveryState, 'function');
    assert.ok(STATUS_RANK);
    assert.equal(EMPTY_TWIML_RESPONSE, '<Response/>');
  });

  await suite.test('Twilio signature validation: accepts valid signature, rejects tampered request with 403', async () => {
    const repos = createMemoryRepos();
    const app = express();
    const srv = await startServer(app);

    attachSmsStatusRoute(app, {
      repos,
      config: {
        profile: 'test',
        twilioAuthToken: AUTH_TOKEN,
        publicBaseUrl: srv.baseUrl
      }
    });

    try {
      const targetUrl = `${srv.baseUrl}/twilio/sms/status?t=${TENANT_ID}`;
      const body = {
        MessageSid: 'SM_sig_test_001',
        MessageStatus: 'delivered',
        To: '+15551234567',
        From: '+15559876543'
      };

      // 1. Valid signature
      const validSig = computeSignature(AUTH_TOKEN, targetUrl, body);
      const okRes = await postForm(targetUrl, body, {
        'X-Twilio-Signature': validSig
      });

      assert.equal(okRes.status, 200);
      assert.equal(okRes.text, '<Response/>');

      // 2. Tampered signature -> 403
      const badRes = await postForm(targetUrl, body, {
        'X-Twilio-Signature': 'invalid_signature_hash'
      });

      assert.equal(badRes.status, 403);
    } finally {
      await srv.close();
    }
  });

  await suite.test('DoD: The same MessageSid + status posted twice leaves exactly one message.delivery_updated event', async () => {
    const repos = createMemoryRepos();
    const appendedEvents = [];
    const events = {
      async append(tenantId, event) {
        appendedEvents.push({ tenantId, event });
        return repos.events.append(tenantId, event);
      }
    };

    const app = express();
    attachSmsStatusRoute(app, {
      events,
      repos,
      config: {
        profile: 'test',
        allowUnsigned: true
      }
    });

    const srv = await startServer(app);

    try {
      const url = `${srv.baseUrl}/twilio/sms/status?t=${TENANT_ID}`;
      const payload = {
        MessageSid: 'SM_idempotent_test_01',
        MessageStatus: 'sent',
        To: '+15551112233',
        From: '+15554445566'
      };

      // First delivery
      const res1 = await postForm(url, payload);
      assert.equal(res1.status, 200);
      assert.equal(appendedEvents.length, 1);
      assert.equal(appendedEvents[0].event.type, 'message.delivery_updated');
      assert.equal(appendedEvents[0].event.payload.delivery_state, 'SENT');

      // Second delivery of same MessageSid + status
      const res2 = await postForm(url, payload);
      assert.equal(res2.status, 200);

      // Exactly ONE event appended
      assert.equal(
        appendedEvents.length,
        1,
        'Duplicate status callback must append exactly one message.delivery_updated event'
      );
    } finally {
      await srv.close();
    }
  });

  await suite.test('DoD: A "sent" callback arriving after "delivered" for the same message adds no event (non-regressing)', async () => {
    const repos = createMemoryRepos();
    const appendedEvents = [];
    const events = {
      async append(tenantId, event) {
        appendedEvents.push({ tenantId, event });
        return repos.events.append(tenantId, event);
      }
    };

    const app = express();
    attachSmsStatusRoute(app, {
      events,
      repos,
      config: {
        profile: 'test',
        allowUnsigned: true
      }
    });

    const srv = await startServer(app);

    try {
      const url = `${srv.baseUrl}/twilio/sms/status?t=${TENANT_ID}`;
      const messageSid = 'SM_regression_test_01';

      // 1. "delivered" arrives first
      const deliveredRes = await postForm(url, {
        MessageSid: messageSid,
        MessageStatus: 'delivered',
        To: '+15553334455'
      });
      assert.equal(deliveredRes.status, 200);
      assert.equal(appendedEvents.length, 1);
      assert.equal(appendedEvents[0].event.payload.delivery_state, 'DELIVERED');

      // 2. Delayed "sent" arrives after "delivered"
      const sentRes = await postForm(url, {
        MessageSid: messageSid,
        MessageStatus: 'sent',
        To: '+15553334455'
      });
      assert.equal(sentRes.status, 200);

      // No second event added
      assert.equal(
        appendedEvents.length,
        1,
        'Late-arriving sent callback must be ignored when message is already delivered'
      );

      // 3. Delayed "queued" also ignored
      const queuedRes = await postForm(url, {
        MessageSid: messageSid,
        MessageStatus: 'queued',
        To: '+15553334455'
      });
      assert.equal(queuedRes.status, 200);
      assert.equal(appendedEvents.length, 1);
    } finally {
      await srv.close();
    }
  });

  await suite.test('DoD: An "undelivered" callback with ErrorCode 30003 stores delivery_state:"FAILED" and provider_error_code:"30003"', async () => {
    const repos = createMemoryRepos();
    const appendedEvents = [];
    const events = {
      async append(tenantId, event) {
        appendedEvents.push({ tenantId, event });
        return repos.events.append(tenantId, event);
      }
    };

    const app = express();
    attachSmsStatusRoute(app, {
      events,
      repos,
      config: {
        profile: 'test',
        allowUnsigned: true
      }
    });

    const srv = await startServer(app);

    try {
      const url = `${srv.baseUrl}/twilio/sms/status?t=${TENANT_ID}`;
      const res = await postForm(url, {
        MessageSid: 'SM_err_30003_test',
        MessageStatus: 'undelivered',
        ErrorCode: 30003,
        ErrorMessage: 'Handset is unreachable',
        To: '+15558889900'
      });

      assert.equal(res.status, 200);
      assert.equal(appendedEvents.length, 1);

      const evt = appendedEvents[0].event;
      assert.equal(evt.type, 'message.delivery_updated');
      assert.equal(evt.channel, 'SMS');
      assert.equal(evt.tenant_id, TENANT_ID);
      assert.equal(evt.payload.message_id, 'SM_err_30003_test');
      assert.equal(evt.payload.delivery_state, 'FAILED');
      assert.equal(evt.payload.provider_error_code, '30003');

      // Validates payload schema
      const schemaCheck = validatePayload('message.delivery_updated', evt.payload);
      assert.deepEqual(schemaCheck, { ok: true });
    } finally {
      await srv.close();
    }
  });

  await suite.test('DoD: Every createMessage call recorded by the fake has a statusCallback that starts with the configured base URL followed by "/twilio/sms/status?t="', async () => {
    const fakeTwilio = createFakeTwilio();
    const repos = createMemoryRepos();
    const publicBaseUrl = 'https://api.agentangel.io';

    const consent = {
      async state() {
        return 'GRANTED';
      }
    };

    const idempotency = {
      async withIdempotency(tenantId, key, fn) {
        return fn();
      }
    };

    const sender = createSmsSender({
      twilio: fakeTwilio,
      consent,
      idempotency,
      events: repos.events,
      config: { publicBaseUrl }
    });

    await sender.send('ten_roofing_pro', {
      to: '+15559998877',
      from: '+15552223344',
      body: 'Your roof repair inspection is scheduled.',
      purpose: 'TRANSACTIONAL',
      idempotencyKey: 'key_status_cb_check_01'
    });

    const createMessageCalls = fakeTwilio.calls.filter((c) => c.method === 'createMessage');
    assert.equal(createMessageCalls.length, 1);
    const recordedCall = createMessageCalls[0].args[0];

    assert.ok(recordedCall.statusCallback, 'statusCallback must be present on recorded createMessage call');
    assert.ok(
      recordedCall.statusCallback.startsWith(`${publicBaseUrl}/twilio/sms/status?t=`),
      `statusCallback "${recordedCall.statusCallback}" must start with "${publicBaseUrl}/twilio/sms/status?t="`
    );
    assert.equal(
      recordedCall.statusCallback,
      'https://api.agentangel.io/twilio/sms/status?t=ten_roofing_pro'
    );
  });
});
