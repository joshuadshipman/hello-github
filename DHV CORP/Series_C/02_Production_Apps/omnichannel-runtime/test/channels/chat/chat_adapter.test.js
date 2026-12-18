'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  createChatAdapter,
  assertChannelAdapter,
  SUPPORTED_CHANNELS
} = require('../../../src/channels/chat/chat_adapter');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

/**
 * Runs channel adapter conformance suite on the given adapter.
 *
 * @param {object} adapter
 */
function runAdapterConformance(adapter) {
  assert.ok(adapter, 'Adapter must be provided');
  assert.equal(typeof adapter, 'object', 'Adapter must be an object');
  assert.equal(adapter.channel, 'CHAT', 'Adapter channel must be CHAT');
  assert.ok(SUPPORTED_CHANNELS.includes(adapter.channel), 'Channel must be supported');
  assert.equal(typeof adapter.toInboundEvent, 'function', 'toInboundEvent must be a function');
  assert.equal(typeof adapter.deliver, 'function', 'deliver must be a function');
  assert.equal(typeof adapter.handleInbound, 'function', 'handleInbound must be a function');
  assert.equal(typeof adapter.onInbound, 'function', 'onInbound must be a function');

  // Verify assertChannelAdapter succeeds and returns the adapter
  const verified = assertChannelAdapter(adapter);
  assert.equal(verified, adapter, 'assertChannelAdapter must return the verified adapter');
}

describe('Chat Channel Adapter (OMNI-CHAT-007)', () => {
  describe('Interface & Contract Conformance', () => {
    it('satisfies the ChannelAdapter interface requirements via runAdapterConformance', () => {
      const adapter = createChatAdapter();
      runAdapterConformance(adapter);
    });

    it('rejects invalid adapter objects in assertChannelAdapter', () => {
      assert.throws(
        () => assertChannelAdapter(null),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          return true;
        }
      );

      assert.throws(
        () => assertChannelAdapter({ channel: 'INVALID' }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          return true;
        }
      );
    });
  });

  describe('toInboundEvent Normalization', () => {
    it('normalizes inbound chat message into canonical message.received event', () => {
      const adapter = createChatAdapter();
      const rawPayload = {
        text: 'Hello, I need help with my appointment.',
        client_message_id: 'clt_msg_001'
      };
      const ctx = {
        tenantId: 'ten_chat_1',
        conversationId: 'cnv_chat_100',
        sessionId: 'ses_chat_200',
        anonId: 'anon_user_1',
        customerId: 'cus_user_1'
      };

      const event = adapter.toInboundEvent(rawPayload, ctx);

      assert.ok(event.event_id.startsWith('evt_'));
      assert.equal(event.type, 'message.received');
      assert.equal(event.tenant_id, 'ten_chat_1');
      assert.equal(event.conversation_id, 'cnv_chat_100');
      assert.equal(event.session_id, 'ses_chat_200');
      assert.equal(event.channel, 'CHAT');
      assert.equal(event.actor.type, 'customer');
      assert.equal(event.actor.id, 'cus_user_1');
      assert.equal(event.payload.text, 'Hello, I need help with my appointment.');
      assert.equal(event.payload.client_message_id, 'clt_msg_001');
      assert.ok(typeof event.timestamp === 'string');
      assert.equal(Object.isFrozen(event), true);
    });

    it('refuses empty text or text exceeding 2000 characters', () => {
      const adapter = createChatAdapter();

      assert.throws(
        () => adapter.toInboundEvent({ text: '' }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          return true;
        }
      );

      const longText = 'a'.repeat(2001);
      assert.throws(
        () => adapter.toInboundEvent({ text: longText }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          return true;
        }
      );
    });
  });

  describe('Turn Execution & Outbound Delivery', () => {
    it('orchestrates turn: appends event, calls orchestrator, delivers outbound replies', async () => {
      const appended = [];
      const fakeEvents = {
        async append(event) {
          appended.push(event);
        }
      };

      const delivered = [];
      const fakeSender = {
        async send(event, ctx) {
          delivered.push({ event, ctx });
        }
      };

      const fakeOrchestrator = {
        async handleInbound(tenantId, inboundEvent) {
          assert.equal(tenantId, 'ten_chat_1');
          assert.equal(inboundEvent.type, 'message.received');
          return {
            outbound: [
              { type: 'message.sent', body: 'Reply 1: We received your message.' },
              { type: 'message.sent', body: 'Reply 2: An agent will assist you.' }
            ]
          };
        }
      };

      const adapter = createChatAdapter({
        events: fakeEvents,
        sender: fakeSender,
        orchestrator: fakeOrchestrator
      });

      const rawPayload = { text: 'Need quote for service', client_message_id: 'msg_q_1' };
      const ctx = { tenantId: 'ten_chat_1', conversationId: 'cnv_q_1', customerId: 'cus_1' };

      const result = await adapter.handleInbound(rawPayload, ctx);

      assert.equal(appended.length, 1);
      assert.equal(appended[0].payload.text, 'Need quote for service');
      assert.equal(result.outbound.length, 2);
      assert.equal(delivered.length, 2);
      assert.equal(delivered[0].event.body, 'Reply 1: We received your message.');
    });
  });

  describe('Clean-Room Invariants', () => {
    it('contains zero occurrences of process.env and console.*', () => {
      const src = fs.readFileSync(path.resolve(__dirname, '../../../src/channels/chat/chat_adapter.js'), 'utf8');
      assert.equal(src.includes('process.env'), false);
      assert.equal(/console\s*\.\s*(log|error|warn|info|debug)/.test(src), false);
    });
  });
});

module.exports = {
  runAdapterConformance
};
