'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const express = require('express');
const http = require('http');

const { createChatRoutes } = require('../../../src/channels/chat/routes');
const {
  deriveQuickReplies,
  createQuickReplyRegistry
} = require('../../../src/channels/chat/quick_replies');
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

describe('Chat Quick Replies (OMNI-CHAT-011)', () => {
  const defaultSession = Object.freeze({
    tenantId: 'ten_qr_prod',
    conversationId: 'cnv_qr_101',
    sessionId: 'ses_qr_202',
    anonId: 'anon_qr_303'
  });

  const validToken = mintChatToken(defaultSession, TEST_SECRET, 3600);

  function createTestApp(customDeps = {}) {
    const app = express();
    app.use(express.json());

    // Allow TENANT_ORIGIN through origin guard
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

  describe('Outbound Quick Replies Derivation & Attachment', () => {
    it('step collecting an enum field with 3 values attaches 3 quick replies to the last response message', async () => {
      const step = {
        name: 'triage_step',
        collects: [
          {
            field: 'urgency',
            type: 'enum',
            enum_values: ['routine', 'urgent', 'emergency']
          }
        ]
      };

      const fakeOrchestrator = {
        async handleInbound() {
          return {
            outbound: [
              {
                event_id: 'evt_1',
                type: 'message.sent',
                payload: { text: 'Welcome to dispatch.' }
              },
              {
                event_id: 'evt_2',
                type: 'message.sent',
                payload: { text: 'What is the urgency level of your issue?' }
              }
            ],
            currentStep: step
          };
        }
      };

      const app = createTestApp({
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
          body: JSON.stringify({ text: 'Hello' })
        });

        assert.equal(res.status, 200);
        const data = await res.json();
        assert.ok(Array.isArray(data.messages));
        assert.equal(data.messages.length, 2);

        // First message does NOT carry quick replies
        assert.equal(data.messages[0].quick_replies, undefined);
        assert.equal(data.messages[0].payload.quick_replies, undefined);

        // Last message carries 3 quick replies
        const lastMsg = data.messages[1];
        assert.ok(Array.isArray(lastMsg.quick_replies));
        assert.equal(lastMsg.quick_replies.length, 3);
        assert.deepEqual(lastMsg.quick_replies, [
          { id: 'qr_urgency_0', label: 'routine' },
          { id: 'qr_urgency_1', label: 'urgent' },
          { id: 'qr_urgency_2', label: 'emergency' }
        ]);
        assert.deepEqual(lastMsg.payload.quick_replies, lastMsg.quick_replies);
      } finally {
        await instance.close();
      }
    });

    it('seven enum values produce NO quick replies (empty/omitted)', async () => {
      const step = {
        field: 'day_of_week',
        enum_values: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
      };

      const fakeOrchestrator = {
        async handleInbound() {
          return {
            outbound: [
              {
                event_id: 'evt_1',
                type: 'message.sent',
                payload: { text: 'Please pick a day.' }
              }
            ],
            currentStep: step
          };
        }
      };

      const app = createTestApp({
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
          body: JSON.stringify({ text: 'Pick day' })
        });

        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.messages.length, 1);
        assert.equal(data.messages[0].quick_replies, undefined);
        assert.equal(data.messages[0].payload.quick_replies, undefined);
      } finally {
        await instance.close();
      }
    });

    it('one 41-character value produces NO quick replies (empty/omitted)', async () => {
      const longLabel = 'a'.repeat(41);
      const step = {
        field: 'plan',
        enum_values: ['standard', longLabel]
      };

      const fakeOrchestrator = {
        async handleInbound() {
          return {
            outbound: [
              {
                event_id: 'evt_1',
                type: 'message.sent',
                payload: { text: 'Choose your plan.' }
              }
            ],
            currentStep: step
          };
        }
      };

      const app = createTestApp({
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
          body: JSON.stringify({ text: 'Choose plan' })
        });

        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.messages.length, 1);
        assert.equal(data.messages[0].quick_replies, undefined);
        assert.equal(data.messages[0].payload.quick_replies, undefined);
      } finally {
        await instance.close();
      }
    });
  });

  describe('Inbound Quick Reply Handling', () => {
    it('posting quick_reply_id resolves to label text and appends message.received event whose body is the label of the second value', async () => {
      const appended = [];
      const fakeEvents = {
        async append(event) {
          appended.push(event);
        }
      };

      const step = {
        field: 'urgency',
        enum_values: ['routine', 'urgent', 'emergency']
      };

      let inboundCaptured = null;
      const fakeOrchestrator = {
        async handleInbound(tenantId, inboundEvent) {
          inboundCaptured = inboundEvent;
          return {
            outbound: [
              {
                event_id: 'evt_reply_1',
                type: 'message.sent',
                payload: { text: 'Acknowledged: urgent urgency level.' }
              }
            ],
            currentStep: step
          };
        }
      };

      const app = createTestApp({
        events: fakeEvents,
        orchestrator: fakeOrchestrator,
        currentStep: step
      });

      const instance = await startServer(app);
      try {
        // Step 1: Initial call to populate quick replies in the registry
        const initialRes = await fetch(`${instance.url}/chat/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${validToken}`,
            Origin: TENANT_ORIGIN
          },
          body: JSON.stringify({ text: 'Start triage' })
        });
        assert.equal(initialRes.status, 200);
        const initialData = await initialRes.json();
        assert.equal(initialData.messages[0].quick_replies.length, 3);
        assert.equal(initialData.messages[0].quick_replies[1].id, 'qr_urgency_1');
        assert.equal(initialData.messages[0].quick_replies[1].label, 'urgent');

        // Step 2: Post quick_reply_id: 'qr_urgency_1'
        const qrRes = await fetch(`${instance.url}/chat/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${validToken}`,
            Origin: TENANT_ORIGIN
          },
          body: JSON.stringify({
            quick_reply_id: 'qr_urgency_1',
            client_message_id: 'clt_qr_002'
          })
        });

        assert.equal(qrRes.status, 200);
        const qrData = await qrRes.json();
        assert.ok(Array.isArray(qrData.messages));

        // Verify event appended to server-side event log
        assert.equal(appended.length, 2); // 1 from initial, 1 from quick_reply
        const qrAppendedEvent = appended[1];
        assert.equal(qrAppendedEvent.type, 'message.received');
        assert.equal(qrAppendedEvent.body, 'urgent');
        assert.equal(qrAppendedEvent.payload.body, 'urgent');
        assert.equal(qrAppendedEvent.payload.text, 'urgent');
        assert.equal(qrAppendedEvent.payload.client_message_id, 'clt_qr_002');
        assert.equal(qrAppendedEvent.payload.quick_reply_id, 'qr_urgency_1');

        // Verify orchestrator received event with resolved text
        assert.ok(inboundCaptured);
        assert.equal(inboundCaptured.payload.body, 'urgent');
      } finally {
        await instance.close();
      }
    });

    it('posting an unknown quick reply id returns 400 Bad Request and appends nothing', async () => {
      const appended = [];
      const fakeEvents = {
        async append(event) {
          appended.push(event);
        }
      };

      const step = {
        field: 'urgency',
        enum_values: ['routine', 'urgent', 'emergency']
      };

      const app = createTestApp({
        events: fakeEvents,
        currentStep: step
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
            quick_reply_id: 'qr_unknown_nonexistent',
            client_message_id: 'clt_qr_fail'
          })
        });

        assert.equal(res.status, 400);
        const data = await res.json();
        assert.equal(data.error, 'unknown_quick_reply');
        assert.match(data.message, /Unknown quick reply id/);

        // Appends NOTHING
        assert.equal(appended.length, 0, 'No event must be appended for unknown quick reply id');
      } finally {
        await instance.close();
      }
    });
  });

  describe('deriveQuickReplies Unit Testing', () => {
    it('returns null for missing, non-object, or empty steps', () => {
      assert.equal(deriveQuickReplies(null), null);
      assert.equal(deriveQuickReplies(undefined), null);
      assert.equal(deriveQuickReplies('invalid'), null);
      assert.equal(deriveQuickReplies({}), null);
      assert.equal(deriveQuickReplies({ enum_values: [] }), null);
    });

    it('supports step.collects array with enum definition', () => {
      const step = {
        collects: [
          {
            field: 'severity',
            type: 'enum',
            enum_values: ['low', 'medium', 'high']
          }
        ]
      };
      const res = deriveQuickReplies(step);
      assert.deepEqual(res, [
        { id: 'qr_severity_0', label: 'low' },
        { id: 'qr_severity_1', label: 'medium' },
        { id: 'qr_severity_2', label: 'high' }
      ]);
    });

    it('supports step.collects as an object', () => {
      const step = {
        collects: {
          field: 'action',
          type: 'enum',
          enum_values: ['accept', 'decline']
        }
      };
      const res = deriveQuickReplies(step);
      assert.deepEqual(res, [
        { id: 'qr_action_0', label: 'accept' },
        { id: 'qr_action_1', label: 'decline' }
      ]);
    });

    it('supports direct step.enum_values and step.field', () => {
      const step = {
        field: 'preferred_time',
        enum_values: ['morning', 'afternoon']
      };
      const res = deriveQuickReplies(step);
      assert.deepEqual(res, [
        { id: 'qr_preferred_time_0', label: 'morning' },
        { id: 'qr_preferred_time_1', label: 'afternoon' }
      ]);
    });

    it('enforces maximum 6 enum values constraint', () => {
      const six = ['1', '2', '3', '4', '5', '6'];
      assert.equal(deriveQuickReplies({ field: 'count', enum_values: six })?.length, 6);

      const seven = ['1', '2', '3', '4', '5', '6', '7'];
      assert.equal(deriveQuickReplies({ field: 'count', enum_values: seven }), null);
    });

    it('enforces maximum 40 character label constraint', () => {
      const exactly40 = 'x'.repeat(40);
      assert.equal(deriveQuickReplies({ field: 'text', enum_values: [exactly40] })?.length, 1);

      const over40 = 'x'.repeat(41);
      assert.equal(deriveQuickReplies({ field: 'text', enum_values: [over40] }), null);
    });
  });

  describe('createQuickReplyRegistry Unit Testing', () => {
    it('registers, resolves, and clears conversation quick replies', () => {
      const registry = createQuickReplyRegistry();
      const qrs = [
        { id: 'qr_choice_0', label: 'Yes' },
        { id: 'qr_choice_1', label: 'No' }
      ];

      registry.register('conv_1', qrs);

      assert.equal(registry.resolve('conv_1', 'qr_choice_0'), 'Yes');
      assert.equal(registry.resolve('conv_1', 'qr_choice_1'), 'No');
      assert.equal(registry.resolve('conv_1', 'qr_choice_999'), null);
      assert.equal(registry.resolve('conv_2', 'qr_choice_0'), null);

      // Resolves via fallbackStep if conversationId not in registry
      const fallbackStep = { field: 'choice', enum_values: ['Yes', 'No'] };
      assert.equal(registry.resolve('conv_2', 'qr_choice_0', fallbackStep), 'Yes');

      // Clear specific conversation
      registry.clear('conv_1');
      assert.equal(registry.resolve('conv_1', 'qr_choice_0'), null);
    });
  });

  describe('Clean-Room Invariants', () => {
    it('contains zero occurrences of process.env and console.* in quick_replies.js', () => {
      const src = fs.readFileSync(
        path.resolve(__dirname, '../../../src/channels/chat/quick_replies.js'),
        'utf8'
      );
      assert.equal(src.includes('process.env'), false);
      assert.equal(/console\s*\.\s*(log|error|warn|info|debug)/.test(src), false);
    });

    it('contains zero occurrences of process.env and console.* in routes.js', () => {
      const src = fs.readFileSync(
        path.resolve(__dirname, '../../../src/channels/chat/routes.js'),
        'utf8'
      );
      assert.equal(src.includes('process.env'), false);
      assert.equal(/console\s*\.\s*(log|error|warn|info|debug)/.test(src), false);
    });

    it('contains zero occurrences of process.env and console.* in chat_adapter.js', () => {
      const src = fs.readFileSync(
        path.resolve(__dirname, '../../../src/channels/chat/chat_adapter.js'),
        'utf8'
      );
      assert.equal(src.includes('process.env'), false);
      assert.equal(/console\s*\.\s*(log|error|warn|info|debug)/.test(src), false);
    });
  });
});
