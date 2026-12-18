'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  createContinuation,
  DEFAULT_RESUMPTION_WINDOW_MS
} = require('../../src/conversation/continuation');
const { createConversationService } = require('../../src/conversation/conversation_service');
const { createMemoryRepos } = require('../../src/persistence/memory');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');
const { fixedClock } = require('../../src/contracts/clock');

test('Cross-Channel Conversation Continuation (OMNI-FND-031)', async (suite) => {
  await suite.test('Module structure, exports, and zero process.env invariant', () => {
    const modPath = path.resolve(__dirname, '../../src/conversation/continuation.js');
    const content = fs.readFileSync(modPath, 'utf8');
    assert.equal(
      content.match(/process\.env/g),
      null,
      'continuation.js must contain zero process.env occurrences'
    );

    assert.equal(typeof createContinuation, 'function');
    assert.equal(DEFAULT_RESUMPTION_WINDOW_MS, 72 * 60 * 60 * 1000);
  });

  await suite.test(
    'DoD: Cross-channel continuation within 72h window (WEB_CHAT -> SMS) attaches session to existing conversation',
    async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-01T10:00:00.000Z');
      const service = createConversationService({ repos, clock });
      const continuation = createContinuation({ repos, conversations: service, clock });

      const tenantId = 'ten_phoenix';
      const customerId = 'cus_sarah_01';

      // 1. Initial inbound session via WEB_CHAT
      const firstResult = await continuation.continueOrOpen(tenantId, {
        customerId,
        channel: 'WEB_CHAT',
        provider: 'WEB',
        providerSessionRef: 'web_sess_1001',
        locale: 'en',
        metadata: { page: '/billing' }
      });

      assert.equal(firstResult.resumed, false);
      assert.equal(firstResult.isNewSession, true);
      assert.ok(firstResult.conversation.conversation_id.startsWith('cnv_'));
      assert.equal(firstResult.conversation.customer_id, customerId);
      assert.equal(firstResult.session.channel, 'CHAT');
      assert.equal(firstResult.session.provider_session_ref, 'web_sess_1001');

      const initialConversationId = firstResult.conversation.conversation_id;

      // 2. Customer contacts again via SMS 4 hours later (within 72h window)
      clock.advance(4 * 60 * 60 * 1000); // 4 hours

      const secondResult = await continuation.continueOrOpen(tenantId, {
        customerId,
        channel: 'SMS',
        provider: 'TWILIO',
        providerSessionRef: 'SM_twilio_msg_2002',
        metadata: { from: '+15551234567' }
      });

      assert.equal(secondResult.resumed, true);
      assert.equal(secondResult.isNewSession, true);
      assert.equal(
        secondResult.conversation.conversation_id,
        initialConversationId,
        'Must resume the same conversation'
      );
      assert.equal(secondResult.session.channel, 'SMS');
      assert.equal(secondResult.session.provider_session_ref, 'SM_twilio_msg_2002');
      assert.equal(secondResult.session.conversation_id, initialConversationId);

      // Verify both sessions are linked to the same conversation in repository
      const allSessions = await repos.channel_sessions.query(tenantId);
      const convSessions = allSessions.filter((s) => s.conversation_id === initialConversationId);
      assert.equal(convSessions.length, 2);
    }
  );

  await suite.test(
    'DoD: Inactivity beyond 72h window expires resumption and opens a new conversation',
    async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-01T08:00:00.000Z');
      const service = createConversationService({ repos, clock });
      const continuation = createContinuation({ repos, conversations: service, clock });

      const tenantId = 'ten_phoenix';
      const customerId = 'cus_david_02';

      // 1. Initial session
      const firstResult = await continuation.continueOrOpen(tenantId, {
        customerId,
        channel: 'WEB_CHAT',
        provider: 'WEB',
        providerSessionRef: 'web_sess_3001'
      });

      const initialConversationId = firstResult.conversation.conversation_id;

      // 2. Advance clock by 73 hours (past 72h window)
      clock.advance(73 * 60 * 60 * 1000);

      // 3. Customer calls back on VOICE
      const secondResult = await continuation.continueOrOpen(tenantId, {
        customerId,
        channel: 'VOICE',
        provider: 'TWILIO',
        providerSessionRef: 'CA_twilio_call_4002'
      });

      assert.equal(secondResult.resumed, false);
      assert.equal(secondResult.isNewSession, true);
      assert.notEqual(
        secondResult.conversation.conversation_id,
        initialConversationId,
        'Expired conversation must not be resumed'
      );
      assert.ok(secondResult.conversation.conversation_id.startsWith('cnv_'));
    }
  );

  await suite.test(
    'DoD: Security Gate - UNVERIFIED chat-anonymous customer NEVER resumes conversation holding verified data',
    async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-01T12:00:00.000Z');
      const service = createConversationService({ repos, clock });
      const continuation = createContinuation({ repos, conversations: service, clock });

      const tenantId = 'ten_security';
      const anonCustomerId = 'cus_anon_99';

      // Setup customer record as anonymous and unverified
      await repos.customers.put(tenantId, {
        customer_id: anonCustomerId,
        tenant_id: tenantId,
        status: 'ANONYMOUS',
        verified: false,
        created_at: clock.iso()
      });

      // Setup identifier as unverified CHAT_ANON_ID
      await repos.customer_identifiers.put(tenantId, {
        identifier_id: 'cid_anon_99',
        customer_id: anonCustomerId,
        tenant_id: tenantId,
        kind: 'CHAT_ANON_ID',
        value: 'anon_device_uuid_888',
        verified: false,
        created_at: clock.iso()
      });

      // 1. Create a conversation that holds verified data (e.g. tag VERIFIED_DATA)
      const convWithVerifiedData = await service.open(tenantId, {
        customerId: anonCustomerId,
        metadata: { has_verified_data: true }
      });
      await service.addTag(tenantId, convWithVerifiedData.conversation_id, 'VERIFIED_DATA');

      // 2. findResumable must block the unverified chat-anonymous customer
      const resumable = await continuation.findResumable(tenantId, anonCustomerId);
      assert.equal(
        resumable,
        null,
        'Security Gate must return null for unverified anonymous caller targeting verified conversation'
      );

      // 3. continueOrOpen must open a brand-new conversation rather than resuming
      const continueResult = await continuation.continueOrOpen(tenantId, {
        customerId: anonCustomerId,
        channel: 'WEB_CHAT',
        provider: 'WEB',
        providerSessionRef: 'web_session_tamper_attempt'
      });

      assert.equal(continueResult.resumed, false);
      assert.equal(continueResult.isNewSession, true);
      assert.notEqual(
        continueResult.conversation.conversation_id,
        convWithVerifiedData.conversation_id,
        'Must not resume conversation containing verified data'
      );

      // 4. Contrast: A verified customer CAN resume a conversation with verified data
      const verifiedCustomerId = 'cus_verified_55';
      await repos.customers.put(tenantId, {
        customer_id: verifiedCustomerId,
        tenant_id: tenantId,
        status: 'ACTIVE',
        verified: true,
        created_at: clock.iso()
      });
      await repos.customer_identifiers.put(tenantId, {
        identifier_id: 'cid_phone_55',
        customer_id: verifiedCustomerId,
        tenant_id: tenantId,
        kind: 'PHONE_E164',
        value: '+15559990000',
        verified: true,
        created_at: clock.iso()
      });

      const verifiedConv = await service.open(tenantId, {
        customerId: verifiedCustomerId,
        metadata: { has_verified_data: true }
      });

      const verifiedResumable = await continuation.findResumable(tenantId, verifiedCustomerId);
      assert.ok(verifiedResumable);
      assert.equal(verifiedResumable.conversation_id, verifiedConv.conversation_id);
    }
  );

  await suite.test(
    'DoD: Idempotency by providerSessionRef returns existing session without duplication',
    async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-01T12:00:00.000Z');
      const service = createConversationService({ repos, clock });
      const continuation = createContinuation({ repos, conversations: service, clock });

      const tenantId = 'ten_idempotent';
      const customerId = 'cus_user_77';
      const ref = 'webhook_retry_event_12345';

      // First call
      const first = await continuation.continueOrOpen(tenantId, {
        customerId,
        channel: 'SMS',
        provider: 'TWILIO',
        providerSessionRef: ref
      });

      assert.equal(first.resumed, false);
      assert.equal(first.isNewSession, true);

      // Second call with identical providerSessionRef (e.g. webhook retry)
      const second = await continuation.continueOrOpen(tenantId, {
        customerId,
        channel: 'SMS',
        provider: 'TWILIO',
        providerSessionRef: ref
      });

      assert.equal(second.idempotent, true);
      assert.equal(second.isNewSession, false);
      assert.equal(second.session.session_id, first.session.session_id);
      assert.equal(second.conversation.conversation_id, first.conversation.conversation_id);

      // Check that only 1 session and 1 conversation exist
      const allSessions = await repos.channel_sessions.query(tenantId);
      assert.equal(allSessions.length, 1);
      const allConvs = await repos.conversations.query(tenantId);
      assert.equal(allConvs.length, 1);
    }
  );

  await suite.test(
    'DoD: Closed conversation cannot be resumed',
    async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-01T12:00:00.000Z');
      const service = createConversationService({ repos, clock });
      const continuation = createContinuation({ repos, conversations: service, clock });

      const tenantId = 'ten_closed';
      const customerId = 'cus_closed_test';

      const first = await continuation.continueOrOpen(tenantId, {
        customerId,
        channel: 'WEB_CHAT',
        provider: 'WEB',
        providerSessionRef: 'web_session_c1'
      });

      // Close conversation
      await service.close(tenantId, first.conversation.conversation_id, 'RESOLVED');

      // Next contact from same customer must open a new conversation
      const second = await continuation.continueOrOpen(tenantId, {
        customerId,
        channel: 'WEB_CHAT',
        provider: 'WEB',
        providerSessionRef: 'web_session_c2'
      });

      assert.equal(second.resumed, false);
      assert.notEqual(second.conversation.conversation_id, first.conversation.conversation_id);
    }
  );

  await suite.test(
    'DoD: Multi-tenant partitioning - same customerId in different tenants never cross-resumes',
    async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-01T12:00:00.000Z');
      const service = createConversationService({ repos, clock });
      const continuation = createContinuation({ repos, conversations: service, clock });

      const customerId = 'cus_shared_identifier';

      // Tenant A
      const resA = await continuation.continueOrOpen('tenant_alpha', {
        customerId,
        channel: 'SMS',
        provider: 'TWILIO',
        providerSessionRef: 'sms_alpha_1'
      });

      // Tenant B findResumable must be null
      const resumableB = await continuation.findResumable('tenant_beta', customerId);
      assert.equal(resumableB, null, 'Tenant B must not see Tenant A conversation');

      // Tenant B continueOrOpen must open its own conversation
      const resB = await continuation.continueOrOpen('tenant_beta', {
        customerId,
        channel: 'SMS',
        provider: 'TWILIO',
        providerSessionRef: 'sms_beta_1'
      });

      assert.equal(resB.resumed, false);
      assert.notEqual(resB.conversation.conversation_id, resA.conversation.conversation_id);
      assert.equal(resB.conversation.tenant_id, 'tenant_beta');
    }
  );

  await suite.test('Input validation errors', async () => {
    const continuation = createContinuation();

    // Invalid tenantId
    await assert.rejects(
      () => continuation.findResumable('', 'cus_123'),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    await assert.rejects(
      () => continuation.continueOrOpen('tenant_valid', { channel: '' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });
});
