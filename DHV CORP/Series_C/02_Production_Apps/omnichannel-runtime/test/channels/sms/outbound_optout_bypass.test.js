'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createSmsSender } = require('../../../src/channels/sms/outbound');
const { createFakeTwilio } = require('../../../src/channels/twilio/fake_twilio');
const { createIdempotency } = require('../../../src/idempotency/idempotency');
const { createMemoryRepos } = require('../../../src/persistence/memory');
const { fixedClock } = require('../../../src/contracts/clock');
const { validatePayload } = require('../../../src/contracts/payload_schemas');

test('Outbound Opt-Out Bypass (OMNI-SMS-006)', async (suite) => {
  const TENANT_ID = 'ten_bypass_001';
  const TO_NUMBER = '+15551234567';
  const FROM_NUMBER = '+15557654321';

  function createHarness() {
    const repos = createMemoryRepos();
    const clock = fixedClock('2026-10-05T12:00:00.000Z');
    const twilio = createFakeTwilio();
    const events = repos.events;
    const idempotency = createIdempotency({ repos, clock });

    // Consent state permanently REVOKED
    const consent = {
      async state() {
        return 'REVOKED';
      }
    };

    const sender = createSmsSender({
      twilio,
      consent,
      idempotency,
      events,
      clock,
      config: { publicBaseUrl: 'https://api.agentangel.io' },
      repos
    });

    return {
      sender,
      twilio,
      events,
      repos
    };
  }

  await suite.test('Dedicated bypass: sendOptOutConfirmation succeeds when consent is REVOKED while send rejects', async () => {
    const { sender, twilio, events } = createHarness();

    // 1. Regular send must fail closed with CONSENT_REQUIRED
    await assert.rejects(
      async () => {
        await sender.send(TENANT_ID, {
          to: TO_NUMBER,
          from: FROM_NUMBER,
          body: 'Standard notification',
          purpose: 'TRANSACTIONAL',
          idempotencyKey: 'idemp_reg_blocked_01'
        });
      },
      (err) => {
        assert.equal(err.code, 'CONSENT_REQUIRED');
        return true;
      }
    );
    assert.equal(twilio.calls.length, 0, 'No calls dispatched when send is rejected');

    // 2. sendOptOutConfirmation must succeed via dedicated bypass
    const bypassReceipt = await sender.sendOptOutConfirmation(TENANT_ID, {
      to: TO_NUMBER,
      from: FROM_NUMBER,
      body: 'You have unsubscribed and will receive no further messages.',
      idempotencyKey: 'idemp_bypass_allowed_01',
      conversationId: 'cnv_optout_001'
    });

    assert.ok(bypassReceipt);
    assert.ok(bypassReceipt.provider_message_ref.startsWith('SM'));
    assert.equal(bypassReceipt.status, 'queued');

    // Check that provider recorded the call
    const createMessageCalls = twilio.calls.filter((c) => c.method === 'createMessage');
    assert.equal(createMessageCalls.length, 1);
    assert.equal(createMessageCalls[0].args[0].to, TO_NUMBER);
    assert.equal(createMessageCalls[0].args[0].from, FROM_NUMBER);

    // Check that message.sent event was emitted and validates against canonical payload schema
    const convEvents = await events.listByConversation(TENANT_ID, 'cnv_optout_001');
    const sentEvents = convEvents.filter((e) => e.type === 'message.sent');
    assert.equal(sentEvents.length, 1);

    const sentEvent = sentEvents[0];
    assert.equal(sentEvent.provider_message_ref, bypassReceipt.provider_message_ref);
    const schemaValidation = validatePayload('message.sent', sentEvent.payload);
    assert.deepEqual(schemaValidation, { ok: true });
  });

  await suite.test('sendOptOutConfirmation is idempotent per idempotencyKey', async () => {
    const { sender, twilio, events } = createHarness();

    const params = {
      to: TO_NUMBER,
      from: FROM_NUMBER,
      body: 'Single confirmation message',
      idempotencyKey: 'idemp_bypass_dedupe_01',
      conversationId: 'cnv_optout_002'
    };

    // First call
    const firstReceipt = await sender.sendOptOutConfirmation(TENANT_ID, params);

    // Second call with same idempotencyKey
    const secondReceipt = await sender.sendOptOutConfirmation(TENANT_ID, params);

    assert.equal(firstReceipt.provider_message_ref, secondReceipt.provider_message_ref);
    assert.equal(firstReceipt.message_id, secondReceipt.message_id);

    // Provider recorded exactly 1 call
    const createMessageCalls = twilio.calls.filter((c) => c.method === 'createMessage');
    assert.equal(createMessageCalls.length, 1);

    // Event log recorded exactly 1 event
    const convEvents = await events.listByConversation(TENANT_ID, 'cnv_optout_002');
    const sentEvents = convEvents.filter((e) => e.type === 'message.sent');
    assert.equal(sentEvents.length, 1);
  });

  await suite.test('sendOptOutConfirmation parameter validation', async () => {
    const { sender } = createHarness();

    await assert.rejects(
      async () => sender.sendOptOutConfirmation('', { to: TO_NUMBER }),
      /tenantId/
    );

    await assert.rejects(
      async () => sender.sendOptOutConfirmation(TENANT_ID, { to: '' }),
      /to/
    );
  });
});
