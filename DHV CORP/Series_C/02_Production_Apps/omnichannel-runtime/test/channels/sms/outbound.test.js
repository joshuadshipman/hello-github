'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { createSmsSender, buildStatusCallbackUrl, PURPOSES } = require('../../../src/channels/sms/outbound');
const { createFakeTwilio } = require('../../../src/channels/twilio/fake_twilio');
const { createIdempotency } = require('../../../src/idempotency/idempotency');
const { createMemoryRepos } = require('../../../src/persistence/memory');
const { fixedClock } = require('../../../src/contracts/clock');
const { validatePayload } = require('../../../src/contracts/payload_schemas');

test('Outbound SMS Sender (OMNI-SMS-005)', async (suite) => {
  const TENANT_ID = 'ten_test_001';
  const TO_NUMBER = '+15551234567';
  const FROM_NUMBER = '+15557654321';

  /**
   * Helper to create a test harness with in-memory dependencies.
   */
  function createHarness(options = {}) {
    const repos = createMemoryRepos();
    const clock = options.clock || fixedClock('2026-10-05T12:00:00.000Z');
    const twilio = options.twilio || createFakeTwilio();
    const events = options.events || repos.events;
    const idempotency = options.idempotency || createIdempotency({ repos, clock });

    // In-memory consent map: `${identifier}:${purpose}` -> 'GRANTED' | 'REVOKED' | 'UNKNOWN'
    const consentStore = new Map(Object.entries(options.consentMap || {}));
    const consent = {
      async state(tenantId, identifier, channel, purpose) {
        const key = `${identifier}:${purpose}`;
        return consentStore.get(key) || options.defaultConsent || 'UNKNOWN';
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

  await suite.test('Module structure, exports, and zero process.env invariant', () => {
    const srcPath = path.resolve(__dirname, '../../../src/channels/sms/outbound.js');
    const content = fs.readFileSync(srcPath, 'utf8');

    assert.equal(typeof createSmsSender, 'function', 'createSmsSender must be exported as a function');
    assert.equal(typeof buildStatusCallbackUrl, 'function', 'buildStatusCallbackUrl must be exported as a function');
    assert.deepEqual(PURPOSES, ['TRANSACTIONAL', 'MARKETING']);

    const envMatches = (content.match(/process\.env/g) || []).length;
    assert.equal(envMatches, 0, 'outbound.js must contain zero process.env references');

    const consoleMatches = (content.match(/console\./g) || []).length;
    assert.equal(consoleMatches, 0, 'outbound.js must contain zero console.* references');

    const deleteMatches = (content.match(/delete\s*\(/g) || []).length;
    assert.equal(deleteMatches, 0, 'outbound.js must contain zero delete( calls');
  });

  await suite.test('buildStatusCallbackUrl constructs valid absolute URLs with encoded tenant', () => {
    const url = buildStatusCallbackUrl('https://api.agentangel.io', 'ten_123');
    assert.equal(url, 'https://api.agentangel.io/twilio/sms/status?t=ten_123');

    const trailingSlashUrl = buildStatusCallbackUrl('https://api.agentangel.io///', 'ten 456');
    assert.equal(trailingSlashUrl, 'https://api.agentangel.io/twilio/sms/status?t=ten%20456');

    assert.equal(buildStatusCallbackUrl('', 'ten_1'), '');
    assert.equal(buildStatusCallbackUrl(null, 'ten_1'), '');
  });

  await suite.test('DoD: With consent REVOKED, send throws CONSENT_REQUIRED and fake provider has zero calls for both purposes', async () => {
    const { sender, twilio, consent } = createHarness();

    consent.set(TO_NUMBER, 'TRANSACTIONAL', 'REVOKED');
    consent.set(TO_NUMBER, 'MARKETING', 'REVOKED');

    // Test TRANSACTIONAL purpose with valid replyToEventId
    await assert.rejects(
      async () => {
        await sender.send(TENANT_ID, {
          to: TO_NUMBER,
          from: FROM_NUMBER,
          body: 'Transactional follow-up',
          purpose: 'TRANSACTIONAL',
          replyToEventId: 'evt_inbound_12345',
          idempotencyKey: 'idemp_revoked_trans_01'
        });
      },
      (err) => {
        assert.equal(err.code, 'CONSENT_REQUIRED');
        assert.match(err.message, /CONSENT_REQUIRED/);
        return true;
      }
    );

    // Test MARKETING purpose with valid replyToEventId
    await assert.rejects(
      async () => {
        await sender.send(TENANT_ID, {
          to: TO_NUMBER,
          from: FROM_NUMBER,
          body: 'Special offer promotional update',
          purpose: 'MARKETING',
          replyToEventId: 'evt_inbound_12345',
          idempotencyKey: 'idemp_revoked_mktg_01'
        });
      },
      (err) => {
        assert.equal(err.code, 'CONSENT_REQUIRED');
        assert.match(err.message, /CONSENT_REQUIRED/);
        return true;
      }
    );

    // Verify zero calls recorded on fake provider
    const createMessageCalls = twilio.calls.filter((c) => c.method === 'createMessage');
    assert.equal(createMessageCalls.length, 0, 'Fake provider must have 0 recorded createMessage calls');
  });

  await suite.test('DoD: Two send calls with one idempotencyKey produce one recorded createMessage call and one message.sent event', async () => {
    const { sender, twilio, events, consent } = createHarness();

    consent.set(TO_NUMBER, 'TRANSACTIONAL', 'GRANTED');

    const params = {
      conversationId: 'cnv_test_conv_001',
      sessionId: 'ses_test_ses_001',
      to: TO_NUMBER,
      from: FROM_NUMBER,
      body: 'Your appointment is confirmed for tomorrow at 10 AM.',
      purpose: 'TRANSACTIONAL',
      idempotencyKey: 'idemp_appt_confirm_999'
    };

    // First send invocation
    const result1 = await sender.send(TENANT_ID, params);
    assert.ok(result1);
    assert.ok(result1.provider_message_ref.startsWith('SM'));
    assert.equal(result1.status, 'queued');

    // Second send invocation with identical idempotencyKey
    const result2 = await sender.send(TENANT_ID, params);
    assert.ok(result2);
    assert.equal(result2.provider_message_ref, result1.provider_message_ref);
    assert.equal(result2.message_id, result1.message_id);

    // Check fake provider calls
    const createMessageCalls = twilio.calls.filter((c) => c.method === 'createMessage');
    assert.equal(createMessageCalls.length, 1, 'Exactly one createMessage call must be recorded by provider');

    // Check recorded events in event log
    const conversationEvents = await events.listByConversation(TENANT_ID, 'cnv_test_conv_001');
    const sentEvents = conversationEvents.filter((e) => e.type === 'message.sent');
    assert.equal(sentEvents.length, 1, 'Exactly one message.sent event must be recorded');

    // Validate payload against canonical payload schema
    const sentEvent = sentEvents[0];
    assert.equal(sentEvent.provider_message_ref, result1.provider_message_ref);
    const schemaValidation = validatePayload('message.sent', sentEvent.payload);
    assert.deepEqual(schemaValidation, { ok: true }, 'Event payload must pass message.sent schema');
  });

  await suite.test('Consent UNKNOWN policy: allows TRANSACTIONAL with valid replyToEventId, rejects without replyTo or for MARKETING', async () => {
    const { sender, twilio, consent, clock } = createHarness({ defaultConsent: 'UNKNOWN' });

    // 1. TRANSACTIONAL with replyToEventId -> ALLOWED
    const successRes = await sender.send(TENANT_ID, {
      to: TO_NUMBER,
      from: FROM_NUMBER,
      body: 'Replying to your inquiry.',
      purpose: 'TRANSACTIONAL',
      replyToEventId: 'evt_inbound_valid_001',
      idempotencyKey: 'idemp_unknown_reply_001'
    });
    assert.ok(successRes.provider_message_ref);

    // 2. TRANSACTIONAL without replyToEventId -> REJECTED
    await assert.rejects(
      async () => {
        await sender.send(TENANT_ID, {
          to: TO_NUMBER,
          from: FROM_NUMBER,
          body: 'Cold transactional message',
          purpose: 'TRANSACTIONAL',
          idempotencyKey: 'idemp_unknown_no_reply_001'
        });
      },
      (err) => {
        assert.equal(err.code, 'CONSENT_REQUIRED');
        return true;
      }
    );

    // 3. MARKETING even with replyToEventId -> REJECTED
    await assert.rejects(
      async () => {
        await sender.send(TENANT_ID, {
          to: TO_NUMBER,
          from: FROM_NUMBER,
          body: 'Check out our 50% discount sale!',
          purpose: 'MARKETING',
          replyToEventId: 'evt_inbound_valid_001',
          idempotencyKey: 'idemp_unknown_mktg_reply_001'
        });
      },
      (err) => {
        assert.equal(err.code, 'CONSENT_REQUIRED');
        return true;
      }
    );

    // 4. TRANSACTIONAL with expired reply window (> 24 hours) -> REJECTED
    const baseMs = clock.now() instanceof Date ? clock.now().getTime() : new Date(clock.now()).getTime();
    const expiredTimestamp = new Date(baseMs - (25 * 60 * 60 * 1000)).toISOString();
    await assert.rejects(
      async () => {
        await sender.send(TENANT_ID, {
          to: TO_NUMBER,
          from: FROM_NUMBER,
          body: 'Late reply after 25 hours',
          purpose: 'TRANSACTIONAL',
          replyToEventId: 'evt_old_inbound',
          replyToEventTimestamp: expiredTimestamp,
          idempotencyKey: 'idemp_unknown_expired_reply_001'
        });
      },
      (err) => {
        assert.equal(err.code, 'CONSENT_REQUIRED');
        assert.match(err.message, /expired/);
        return true;
      }
    );
  });

  await suite.test('Consent GRANTED allows send for both TRANSACTIONAL and MARKETING', async () => {
    const { sender, twilio, consent } = createHarness();

    consent.set(TO_NUMBER, 'TRANSACTIONAL', 'GRANTED');
    consent.set(TO_NUMBER, 'MARKETING', 'GRANTED');

    const resTrans = await sender.send(TENANT_ID, {
      to: TO_NUMBER,
      from: FROM_NUMBER,
      body: 'Transactional notification',
      purpose: 'TRANSACTIONAL',
      idempotencyKey: 'idemp_granted_trans_01'
    });
    assert.ok(resTrans.provider_message_ref);

    const resMktg = await sender.send(TENANT_ID, {
      to: TO_NUMBER,
      from: FROM_NUMBER,
      body: 'Exclusive seasonal membership discount',
      purpose: 'MARKETING',
      idempotencyKey: 'idemp_granted_mktg_01'
    });
    assert.ok(resMktg.provider_message_ref);

    const calls = twilio.calls.filter((c) => c.method === 'createMessage');
    assert.equal(calls.length, 2, 'Both messages dispatched to Twilio');
  });

  await suite.test('Pluggable policy gates: handles ALLOW, DEFER, and DENY decisions', async () => {
    let gateAllowCalled = false;
    const allowGate = async (tenantId, params) => {
      gateAllowCalled = true;
      return 'ALLOW';
    };

    const denyGate = async (tenantId, params) => {
      return { status: 'DENY', code: 'RATE_LIMITED', reason: 'SMS quota exceeded for tenant' };
    };

    const deferGate = async (tenantId, params) => {
      return 'DEFER';
    };

    // 1. Sender with allowGate passes
    const harness1 = createHarness({
      defaultConsent: 'GRANTED',
      gates: [allowGate]
    });
    const res1 = await harness1.sender.send(TENANT_ID, {
      to: TO_NUMBER,
      from: FROM_NUMBER,
      body: 'Gate test message',
      purpose: 'TRANSACTIONAL',
      idempotencyKey: 'idemp_gate_allow_01'
    });
    assert.ok(res1.provider_message_ref);
    assert.equal(gateAllowCalled, true);

    // 2. Sender with denyGate rejects before provider dispatch
    const harness2 = createHarness({
      defaultConsent: 'GRANTED',
      gates: [denyGate]
    });
    await assert.rejects(
      async () => {
        await harness2.sender.send(TENANT_ID, {
          to: TO_NUMBER,
          from: FROM_NUMBER,
          body: 'Blocked message',
          purpose: 'TRANSACTIONAL',
          idempotencyKey: 'idemp_gate_deny_01'
        });
      },
      (err) => {
        assert.equal(err.code, 'RATE_LIMITED');
        assert.match(err.message, /SMS quota exceeded/);
        return true;
      }
    );
    assert.equal(harness2.twilio.calls.length, 0, 'No calls dispatched when gate denies');

    // 3. Sender with deferGate throws DEFERRED
    const harness3 = createHarness({
      defaultConsent: 'GRANTED',
      gates: [deferGate]
    });
    await assert.rejects(
      async () => {
        await harness3.sender.send(TENANT_ID, {
          to: TO_NUMBER,
          from: FROM_NUMBER,
          body: 'Deferred message',
          purpose: 'TRANSACTIONAL',
          idempotencyKey: 'idemp_gate_defer_01'
        });
      },
      (err) => {
        assert.equal(err.code, 'DEFERRED');
        return true;
      }
    );
    assert.equal(harness3.twilio.calls.length, 0, 'No calls dispatched when gate defers');
  });

  await suite.test('Input normalization and validation', async () => {
    const { sender, twilio } = createHarness({ defaultConsent: 'GRANTED' });

    // Normalizes unformatted phone numbers
    const res = await sender.send(TENANT_ID, {
      to: '(555) 123-4567',
      from: '555-765-4321',
      body: 'Normalized test',
      purpose: 'TRANSACTIONAL',
      mediaUrl: 'https://example.com/image.png',
      idempotencyKey: 'idemp_norm_01'
    });

    const call = twilio.calls.find((c) => c.method === 'createMessage');
    assert.equal(call.args[0].to, '+15551234567');
    assert.equal(call.args[0].from, '+15557654321');
    assert.deepEqual(call.args[0].mediaUrl, ['https://example.com/image.png']);

    // Validates missing parameters
    await assert.rejects(async () => sender.send('', { to: TO_NUMBER, from: FROM_NUMBER, idempotencyKey: 'k' }), /tenantId/);
    await assert.rejects(async () => sender.send(TENANT_ID, { to: '', from: FROM_NUMBER, idempotencyKey: 'k' }), /to/);
    await assert.rejects(async () => sender.send(TENANT_ID, { to: TO_NUMBER, from: '', idempotencyKey: 'k' }), /from/);
    await assert.rejects(async () => sender.send(TENANT_ID, { to: TO_NUMBER, from: FROM_NUMBER, idempotencyKey: '' }), /idempotencyKey/);
    await assert.rejects(async () => sender.send(TENANT_ID, { to: TO_NUMBER, from: FROM_NUMBER, purpose: 'INVALID', idempotencyKey: 'k' }), /Invalid purpose/);
  });
});
