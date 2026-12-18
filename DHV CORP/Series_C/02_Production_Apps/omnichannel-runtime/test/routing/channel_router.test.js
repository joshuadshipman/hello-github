'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const {
  createChannelRouter,
  CHANNELS,
  SUPPORTED_CHANNELS
} = require('../../src/routing/channel_router');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

test('Channel Router Contract & Factory (OMNI-FND-027)', async (suite) => {
  await suite.test('Module structure, constants, and zero process.env invariant', () => {
    assert.deepEqual(SUPPORTED_CHANNELS, ['VOICE', 'SMS', 'WEB_CHAT', 'EMAIL']);
    assert.equal(CHANNELS.VOICE, 'VOICE');
    assert.equal(CHANNELS.SMS, 'SMS');
    assert.equal(CHANNELS.WEB_CHAT, 'WEB_CHAT');
    assert.equal(CHANNELS.EMAIL, 'EMAIL');

    const sourcePath = path.join(__dirname, '../../src/routing/channel_router.js');
    const sourceContent = fs.readFileSync(sourcePath, 'utf8');
    assert.equal(sourceContent.includes('process.env'), false, 'Module must contain zero process.env');
  });

  await suite.test('Rejection of invalid channel types in router factory and registration', () => {
    // Invalid fallback channel in options
    assert.throws(
      () => createChannelRouter({ fallbackChannel: 'CARRIER_PIGEON' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    const router = createChannelRouter();

    // Invalid channel registration
    assert.throws(
      () => router.register('FAX', () => {}),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Invalid channel resolution
    assert.throws(
      () => router.resolve('TELEPATHY'),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Invalid handler type
    assert.throws(
      () => router.register('SMS', null),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });

  await suite.test('Channel registration and resolution (case-insensitive)', () => {
    const voiceHandler = {
      handle: async (msg) => ({ status: 'CALL_CONNECTED', to: msg.to }),
      isHealthy: async () => true
    };
    const smsHandler = async (msg) => ({ status: 'SMS_SENT', id: 'sms_123' });

    const router = createChannelRouter({
      registry: {
        voice: voiceHandler
      }
    });

    assert.equal(router.hasChannel('VOICE'), true);
    assert.equal(router.hasChannel('voice'), true);
    assert.equal(router.hasChannel('SMS'), false);

    router.register('sms', smsHandler);

    assert.equal(router.hasChannel('SMS'), true);
    assert.deepEqual(router.getRegisteredChannels().sort(), ['SMS', 'VOICE']);

    const resolvedVoice = router.resolve('VOICE');
    assert.ok(resolvedVoice && typeof resolvedVoice.handle === 'function');
  });

  await suite.test('Routing to primary channel handler with message object or explicit channel', async () => {
    const received = [];
    const smsHandler = async (msg, ctx) => {
      received.push({ msg, ctx });
      return { messageId: 'sms_999', delivered: true };
    };

    const router = createChannelRouter({
      registry: {
        SMS: smsHandler
      }
    });

    // 1. Invocation with message object containing channel property
    const res1 = await router.route({
      channel: 'SMS',
      to: '+19725550100',
      text: 'Verification Code: 4421'
    }, { traceId: 'trc_1' });

    assert.equal(res1.channel, 'SMS');
    assert.equal(res1.isFallback, false);
    assert.equal(res1.messageId, 'sms_999');
    assert.equal(res1.delivered, true);

    // 2. Invocation with explicit channel argument
    const res2 = await router.route('SMS', {
      to: '+19725550200',
      text: 'Second Message'
    }, { traceId: 'trc_2' });

    assert.equal(res2.channel, 'SMS');
    assert.equal(res2.isFallback, false);
    assert.equal(res2.messageId, 'sms_999');

    assert.equal(received.length, 2);
    assert.equal(received[0].ctx.traceId, 'trc_1');
    assert.equal(received[1].ctx.traceId, 'trc_2');
  });

  await suite.test('Fallback routing when primary channel handler is unregistered', async () => {
    const voiceFallbackCalled = [];
    const voiceFallback = async (msg, ctx) => {
      voiceFallbackCalled.push({ msg, ctx });
      return { callSid: 'ca_fallback_001', spoken: 'Fallback voice announcement' };
    };

    const router = createChannelRouter({
      fallbackChannel: 'VOICE',
      registry: {
        VOICE: voiceFallback
      }
    });

    // Request EMAIL (which is unregistered)
    const res = await router.route('EMAIL', {
      to: 'client@example.org',
      subject: 'Critical Alert'
    });

    assert.equal(res.channel, 'VOICE', 'Must fallback to VOICE');
    assert.equal(res.primaryChannel, 'EMAIL', 'Must record requested primary channel');
    assert.equal(res.isFallback, true, 'isFallback flag must be true');
    assert.equal(res.callSid, 'ca_fallback_001');

    assert.equal(voiceFallbackCalled.length, 1);
    assert.equal(voiceFallbackCalled[0].ctx.primaryChannel, 'EMAIL');
    assert.equal(voiceFallbackCalled[0].ctx.isFallback, true);
  });

  await suite.test('Fallback routing when primary channel handler is unhealthy', async () => {
    const webChatHandler = {
      handle: async () => ({ chatSession: 'sess_1' }),
      isHealthy: async () => false // UNHEALTHY
    };

    const voiceHandler = {
      handle: async (msg) => ({ routed: 'VOICE_HEALTHY', caller: msg.caller }),
      isHealthy: async () => true
    };

    const router = createChannelRouter({
      fallbackChannel: 'VOICE',
      registry: {
        WEB_CHAT: webChatHandler,
        VOICE: voiceHandler
      }
    });

    const res = await router.route('WEB_CHAT', { caller: 'user_42' });
    assert.equal(res.channel, 'VOICE');
    assert.equal(res.primaryChannel, 'WEB_CHAT');
    assert.equal(res.isFallback, true);
    assert.equal(res.routed, 'VOICE_HEALTHY');
  });

  await suite.test('Fallback routing when primary channel execution throws', async () => {
    const faultyEmailHandler = async () => {
      throw new Error('SMTP Gateway Connection Timed Out');
    };

    const voiceHandler = async () => ({ status: 'CALL_PLACED_AFTER_SMTP_FAIL' });

    const router = createChannelRouter({
      fallbackChannel: 'VOICE',
      registry: {
        EMAIL: faultyEmailHandler,
        VOICE: voiceHandler
      }
    });

    const res = await router.route('EMAIL', { subject: 'Urgent' });
    assert.equal(res.channel, 'VOICE');
    assert.equal(res.isFallback, true);
    assert.equal(res.status, 'CALL_PLACED_AFTER_SMTP_FAIL');
  });

  await suite.test('Throws PROVIDER_UNAVAILABLE when both primary and fallback handlers are missing/unhealthy', async () => {
    const router = createChannelRouter({
      fallbackChannel: 'VOICE',
      registry: {} // Empty registry
    });

    await assert.rejects(
      async () => {
        await router.route('SMS', { text: 'Hello' });
      },
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, ERROR_CODES.PROVIDER_UNAVAILABLE);
        return true;
      }
    );
  });

  await suite.test('Deep immutability of returned router', () => {
    const router = createChannelRouter();
    assert.ok(Object.isFrozen(router), 'Router interface must be Object.freeze');

    assert.throws(() => {
      router.fallbackChannel = 'SMS';
    }, TypeError);
  });
});
