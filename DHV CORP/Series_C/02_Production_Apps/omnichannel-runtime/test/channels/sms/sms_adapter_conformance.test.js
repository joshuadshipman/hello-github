'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  createSmsAdapter,
  assertChannelAdapter,
  SUPPORTED_CHANNELS
} = require('../../../src/channels/sms/sms_adapter');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

describe('SMS Channel Adapter Conformance Kit (OMNI-SMS-019)', () => {
  describe('Interface & Contract Conformance', () => {
    it('satisfies the ChannelAdapter interface requirements', () => {
      const adapter = createSmsAdapter();

      assert.equal(adapter.channel, 'SMS');
      assert.ok(SUPPORTED_CHANNELS.includes(adapter.channel));
      assert.equal(typeof adapter.toInboundEvent, 'function');
      assert.equal(typeof adapter.deliver, 'function');
      assert.equal(typeof adapter.onInbound, 'function');
      assert.equal(typeof adapter.handleInbound, 'function');

      const verified = assertChannelAdapter(adapter);
      assert.equal(verified, adapter);
    });

    it('assertChannelAdapter rejects malformed or incomplete adapters', () => {
      assert.throws(
        () => assertChannelAdapter(null),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );

      assert.throws(
        () => assertChannelAdapter({ channel: 'INVALID_CHANNEL' }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );

      assert.throws(
        () => assertChannelAdapter({ channel: 'SMS', toInboundEvent: () => {} }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });
  });

  describe('toInboundEvent contract conformance', () => {
    it('normalizes raw incoming payload into canonical message.received envelope', () => {
      const adapter = createSmsAdapter();

      const rawPayload = {
        from: '+15551234567',
        to: '+15559876543',
        body: 'Hello conformance test',
        messageSid: 'SM_conf_123',
        mediaUrl: ['https://example.com/image.jpg']
      };

      const event = adapter.toInboundEvent(rawPayload, {
        tenantId: 'ten_conf',
        conversationId: 'cnv_conf_1',
        sessionId: 'ses_conf_1'
      });

      assert.equal(event.schema_version, 1);
      assert.ok(event.event_id.startsWith('evt_'));
      assert.equal(event.type, 'message.received');
      assert.equal(event.channel, 'SMS');
      assert.equal(event.tenant_id, 'ten_conf');
      assert.equal(event.conversation_id, 'cnv_conf_1');
      assert.equal(event.session_id, 'ses_conf_1');
      assert.equal(event.actor.kind, 'USER');
      assert.equal(event.actor.id, '+15551234567');
      assert.equal(event.payload.body, 'Hello conformance test');
      assert.equal(event.payload.from, '+15551234567');
      assert.equal(event.payload.to, '+15559876543');
      assert.equal(event.payload.provider_message_ref, 'SM_conf_123');
      assert.deepEqual(event.payload.mediaUrl, ['https://example.com/image.jpg']);
      assert.ok(typeof event.occurred_at === 'string');
      assert.ok(typeof event.recorded_at === 'string');
    });

    it('rejects invalid non-object providerPayload', () => {
      const adapter = createSmsAdapter();
      assert.throws(
        () => adapter.toInboundEvent('not-an-object'),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });
  });

  describe('deliver contract conformance', () => {
    it('throws CONFIG_MISSING if sender is not provided on deliver', async () => {
      const adapter = createSmsAdapter(); // no sender
      await assert.rejects(
        () => adapter.deliver('ten_conf', { payload: { body: 'test' } }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONFIG_MISSING
      );
    });

    it('delivers outbound event through sender.send with expected properties', async () => {
      const sentCalls = [];
      const sender = {
        async send(tenantId, params) {
          sentCalls.push({ tenantId, params });
          return { provider_message_ref: 'SM_out_999' };
        }
      };

      const adapter = createSmsAdapter({ sender });

      const outboundEvent = {
        event_id: 'evt_out_1',
        conversation_id: 'cnv_1',
        session_id: 'ses_1',
        payload: {
          to: '+15551112222',
          from: '+15553334444',
          body: 'Delivered response',
          purpose: 'TRANSACTIONAL'
        }
      };

      const receipt = await adapter.deliver('ten_conf', outboundEvent);

      assert.equal(receipt.provider_message_ref, 'SM_out_999');
      assert.equal(sentCalls.length, 1);
      assert.equal(sentCalls[0].tenantId, 'ten_conf');
      assert.equal(sentCalls[0].params.to, '+15551112222');
      assert.equal(sentCalls[0].params.from, '+15553334444');
      assert.equal(sentCalls[0].params.body, 'Delivered response');
      assert.equal(sentCalls[0].params.purpose, 'TRANSACTIONAL');
    });
  });

  describe('onInbound input validation', () => {
    it('throws VALIDATION_FAILED when called with invalid input', async () => {
      const adapter = createSmsAdapter();
      await assert.rejects(
        () => adapter.onInbound(null),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });
  });
});
