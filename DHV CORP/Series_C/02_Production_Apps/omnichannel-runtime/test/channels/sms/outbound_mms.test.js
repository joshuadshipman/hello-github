'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  createSmsSender,
  validateMediaUrls,
  MAX_MEDIA,
  PURPOSES
} = require('../../../src/channels/sms/outbound');
const { createFakeTwilio } = require('../../../src/channels/twilio/fake_twilio');
const { createIdempotency } = require('../../../src/idempotency/idempotency');
const { createMemoryRepos } = require('../../../src/persistence/memory');
const { fixedClock } = require('../../../src/contracts/clock');
const { validatePayload } = require('../../../src/contracts/payload_schemas');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

test('Outbound MMS Support (OMNI-SMS-013)', async (suite) => {
  const TENANT_ID = 'ten_trades_mms_01';
  const TO_NUMBER = '+15551234567';
  const FROM_NUMBER = '+15557654321';

  /**
   * Helper to build a test harness with in-memory dependencies.
   */
  function createHarness(options = {}) {
    const repos = createMemoryRepos();
    const clock = options.clock || fixedClock('2026-10-05T12:00:00.000Z');
    const twilio = options.twilio || createFakeTwilio();
    const events = options.events || repos.events;
    const idempotency = options.idempotency || createIdempotency({ repos, clock });

    const consentStore = new Map(Object.entries(options.consentMap || {}));
    const consent = {
      async state(tenantId, identifier, channel, purpose) {
        const key = `${identifier}:${purpose}`;
        return consentStore.get(key) || options.defaultConsent || 'GRANTED';
      },
      set(identifier, purpose, state) {
        consentStore.set(`${identifier}:${purpose}`, state);
      }
    };

    const sender = createSmsSender({
      twilio,
      consent,
      idempotency,
      events,
      gates: options.gates || [],
      clock,
      config: options.config || { publicBaseUrl: 'https://api.agentangel.io' },
      repos
    });

    return {
      sender,
      twilio,
      consent,
      events,
      repos,
      clock
    };
  }

  await suite.test('Module structure and invariants: MAX_MEDIA constant and zero process.env', () => {
    const srcPath = path.resolve(__dirname, '../../../src/channels/sms/outbound.js');
    const content = fs.readFileSync(srcPath, 'utf8');

    assert.equal(MAX_MEDIA, 5, 'MAX_MEDIA constant must equal 5');
    assert.equal(typeof validateMediaUrls, 'function', 'validateMediaUrls must be exported');

    const maxMediaMatches = (content.match(/MAX_MEDIA/g) || []).length;
    assert.ok(maxMediaMatches >= 1, 'outbound.js must contain MAX_MEDIA references');

    const envMatches = (content.match(/process\.env/g) || []).length;
    assert.equal(envMatches, 0, 'outbound.js must contain zero process.env references');

    const consoleMatches = (content.match(/console\./g) || []).length;
    assert.equal(consoleMatches, 0, 'outbound.js must contain zero console.* references');

    const deleteMatches = (content.match(/delete\s*\(/g) || []).length;
    assert.equal(deleteMatches, 0, 'outbound.js must contain zero delete( calls');
  });

  await suite.test('DoD: A send with two https URLs and a body results in one recorded createMessage call containing both URLs in order', async () => {
    const { sender, twilio } = createHarness();

    const mediaUrls = [
      'https://cdn.agentangel.io/mms/ten_01/photo1.jpg',
      'https://cdn.agentangel.io/mms/ten_01/photo2.png'
    ];

    const result = await sender.send(TENANT_ID, {
      to: TO_NUMBER,
      from: FROM_NUMBER,
      body: 'Here are the two requested photos of the pipe repair.',
      purpose: 'TRANSACTIONAL',
      mediaUrl: mediaUrls,
      idempotencyKey: 'idemp_two_urls_with_body_01'
    });

    assert.ok(result);
    assert.ok(result.provider_message_ref.startsWith('SM'));
    assert.equal(result.status, 'queued');

    const createMessageCalls = twilio.calls.filter((c) => c.method === 'createMessage');
    assert.equal(createMessageCalls.length, 1, 'Exactly one createMessage call must be recorded');

    const callArgs = createMessageCalls[0].args[0];
    assert.equal(callArgs.to, TO_NUMBER);
    assert.equal(callArgs.from, FROM_NUMBER);
    assert.equal(callArgs.body, 'Here are the two requested photos of the pipe repair.');
    assert.deepEqual(callArgs.mediaUrl, [
      'https://cdn.agentangel.io/mms/ten_01/photo1.jpg',
      'https://cdn.agentangel.io/mms/ten_01/photo2.png'
    ], 'createMessage must receive both URLs in the exact specified order');
  });

  await suite.test('DoD: An "http://" URL throws VALIDATION_FAILED and records zero provider calls', async () => {
    const { sender, twilio } = createHarness();

    await assert.rejects(
      async () => {
        await sender.send(TENANT_ID, {
          to: TO_NUMBER,
          from: FROM_NUMBER,
          body: 'Check this link',
          purpose: 'TRANSACTIONAL',
          mediaUrl: ['https://cdn.agentangel.io/pic1.jpg', 'http://insecure.example.com/pic2.jpg'],
          idempotencyKey: 'idemp_insecure_url_01'
        });
      },
      (err) => {
        assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
        assert.match(err.message, /https:\/\//);
        return true;
      }
    );

    const createMessageCalls = twilio.calls.filter((c) => c.method === 'createMessage');
    assert.equal(createMessageCalls.length, 0, 'Zero provider calls must be recorded when validation fails');
  });

  await suite.test('DoD: A sixth URL throws VALIDATION_FAILED and records zero provider calls', async () => {
    const { sender, twilio } = createHarness();

    const sixUrls = [
      'https://cdn.example.com/1.jpg',
      'https://cdn.example.com/2.jpg',
      'https://cdn.example.com/3.jpg',
      'https://cdn.example.com/4.jpg',
      'https://cdn.example.com/5.jpg',
      'https://cdn.example.com/6.jpg'
    ];

    await assert.rejects(
      async () => {
        await sender.send(TENANT_ID, {
          to: TO_NUMBER,
          from: FROM_NUMBER,
          body: 'Too many attachments',
          purpose: 'TRANSACTIONAL',
          mediaUrl: sixUrls,
          idempotencyKey: 'idemp_six_urls_01'
        });
      },
      (err) => {
        assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
        assert.match(err.message, /cannot exceed 5/);
        return true;
      }
    );

    const createMessageCalls = twilio.calls.filter((c) => c.method === 'createMessage');
    assert.equal(createMessageCalls.length, 0, 'Zero provider calls must be recorded for >5 URLs');
  });

  await suite.test('DoD: A non-string item throws VALIDATION_FAILED and records zero provider calls', async () => {
    const { sender, twilio } = createHarness();

    // 1. Non-string element inside array (number)
    await assert.rejects(
      async () => {
        await sender.send(TENANT_ID, {
          to: TO_NUMBER,
          from: FROM_NUMBER,
          body: 'Invalid media array',
          purpose: 'TRANSACTIONAL',
          mediaUrl: ['https://cdn.example.com/valid.jpg', 12345],
          idempotencyKey: 'idemp_non_string_item_01'
        });
      },
      (err) => {
        assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
        return true;
      }
    );

    // 2. Entire mediaUrl passed as object
    await assert.rejects(
      async () => {
        await sender.send(TENANT_ID, {
          to: TO_NUMBER,
          from: FROM_NUMBER,
          body: 'Invalid media object',
          purpose: 'TRANSACTIONAL',
          mediaUrl: { url: 'https://cdn.example.com/valid.jpg' },
          idempotencyKey: 'idemp_non_string_item_02'
        });
      },
      (err) => {
        assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
        return true;
      }
    );

    const createMessageCalls = twilio.calls.filter((c) => c.method === 'createMessage');
    assert.equal(createMessageCalls.length, 0, 'Zero provider calls must be recorded for non-string items');
  });

  await suite.test('DoD: A media-only send with consent REVOKED throws CONSENT_REQUIRED', async () => {
    const { sender, twilio, consent } = createHarness();

    consent.set(TO_NUMBER, 'TRANSACTIONAL', 'REVOKED');
    consent.set(TO_NUMBER, 'MARKETING', 'REVOKED');

    await assert.rejects(
      async () => {
        await sender.send(TENANT_ID, {
          to: TO_NUMBER,
          from: FROM_NUMBER,
          // Text body omitted for media-only send
          purpose: 'TRANSACTIONAL',
          mediaUrl: ['https://cdn.agentangel.io/mms/diagram.pdf'],
          idempotencyKey: 'idemp_media_only_revoked_01'
        });
      },
      (err) => {
        assert.equal(err.code, 'CONSENT_REQUIRED');
        assert.match(err.message, /CONSENT_REQUIRED/);
        return true;
      }
    );

    const createMessageCalls = twilio.calls.filter((c) => c.method === 'createMessage');
    assert.equal(createMessageCalls.length, 0, 'Zero provider calls when consent is revoked');
  });

  await suite.test('Media-only send with consent GRANTED: body is optional and event payload is valid', async () => {
    const { sender, twilio, events } = createHarness({ defaultConsent: 'GRANTED' });

    const result = await sender.send(TENANT_ID, {
      conversationId: 'cnv_mms_media_only',
      to: TO_NUMBER,
      from: FROM_NUMBER,
      // body completely omitted
      purpose: 'TRANSACTIONAL',
      mediaUrl: 'https://cdn.agentangel.io/mms/invoice_estimate.png',
      idempotencyKey: 'idemp_media_only_granted_01'
    });

    assert.ok(result);
    assert.equal(result.status, 'queued');

    const createMessageCalls = twilio.calls.filter((c) => c.method === 'createMessage');
    assert.equal(createMessageCalls.length, 1);
    assert.deepEqual(createMessageCalls[0].args[0].mediaUrl, ['https://cdn.agentangel.io/mms/invoice_estimate.png']);
    assert.equal(createMessageCalls[0].args[0].body, undefined);

    // Verify event payload passes canonical schema
    const conversationEvents = await events.listByConversation(TENANT_ID, 'cnv_mms_media_only');
    const sentEvents = conversationEvents.filter((e) => e.type === 'message.sent');
    assert.equal(sentEvents.length, 1);

    const schemaValidation = validatePayload('message.sent', sentEvents[0].payload);
    assert.deepEqual(schemaValidation, { ok: true }, 'Event payload must pass message.sent schema even without body');
    assert.equal(sentEvents[0].payload.body, '');
  });

  await suite.test('Neither body nor mediaUrl throws VALIDATION_FAILED', async () => {
    const { sender, twilio } = createHarness({ defaultConsent: 'GRANTED' });

    await assert.rejects(
      async () => {
        await sender.send(TENANT_ID, {
          to: TO_NUMBER,
          from: FROM_NUMBER,
          body: '',
          purpose: 'TRANSACTIONAL',
          idempotencyKey: 'idemp_empty_everything_01'
        });
      },
      (err) => {
        assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
        assert.match(err.message, /body or mediaUrl/i);
        return true;
      }
    );

    const createMessageCalls = twilio.calls.filter((c) => c.method === 'createMessage');
    assert.equal(createMessageCalls.length, 0);
  });

  await suite.test('Idempotent MMS send: duplicate idempotencyKey executes single provider call', async () => {
    const { sender, twilio } = createHarness({ defaultConsent: 'GRANTED' });

    const params = {
      to: TO_NUMBER,
      from: FROM_NUMBER,
      body: 'Invoice attached',
      purpose: 'TRANSACTIONAL',
      mediaUrl: ['https://cdn.example.com/invoice.pdf'],
      idempotencyKey: 'idemp_mms_dup_key_001'
    };

    const res1 = await sender.send(TENANT_ID, params);
    const res2 = await sender.send(TENANT_ID, params);

    assert.equal(res1.provider_message_ref, res2.provider_message_ref);
    const calls = twilio.calls.filter((c) => c.method === 'createMessage');
    assert.equal(calls.length, 1, 'Only 1 createMessage call despite 2 send calls');
  });
});
