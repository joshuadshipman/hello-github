'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { createThreadResolver } = require('../../../src/channels/sms/threading');
const { createMemoryRepos } = require('../../../src/persistence/memory');
const { createIdentityResolver } = require('../../../src/identity/resolver');
const { createConversationService } = require('../../../src/conversation/conversation_service');
const { createContinuation } = require('../../../src/conversation/continuation');

test('SMS Thread and Conversation Associator (OMNI-SMS-011)', async (suite) => {
  const TENANT_ID = 'ten_trades_pro_01';
  const CUSTOMER_PHONE = '+15551234567';
  const TENANT_PHONE = '+15559876543';

  await suite.test('Module structure, exports, and architectural invariants', () => {
    const srcPath = path.resolve(__dirname, '../../../src/channels/sms/threading.js');
    const content = fs.readFileSync(srcPath, 'utf8');

    assert.equal(typeof createThreadResolver, 'function');

    const envMatches = (content.match(/process\.env/g) || []).length;
    assert.equal(envMatches, 0, 'threading.js must contain zero process.env references');

    const consoleMatches = (content.match(/console\./g) || []).length;
    assert.equal(consoleMatches, 0, 'threading.js must contain zero console.* references');
  });

  await suite.test('DoD: Two sequential messages from one number to one tenant number call continueOrOpen once and return the exact same session_id', async () => {
    let continueOrOpenCalls = 0;
    const mockSession = {
      session_id: 'ses_sms_test_001',
      conversation_id: 'cnv_sms_test_001',
      channel: 'SMS',
      provider: 'TWILIO',
      provider_session_ref: `${TENANT_PHONE}|${CUSTOMER_PHONE}`,
      status: 'ACTIVE',
      started_at: new Date().toISOString()
    };
    const mockConversation = {
      conversation_id: 'cnv_sms_test_001',
      status: 'OPEN'
    };

    const continuationService = {
      async continueOrOpen(tenantId, params) {
        continueOrOpenCalls++;
        return {
          session: mockSession,
          conversation: mockConversation,
          resumed: false,
          isNewSession: true
        };
      }
    };

    const identityService = {
      async resolveOrCreate(tenantId, { kind, value }) {
        return {
          customer: {
            customer_id: 'cus_sms_user_001',
            status: 'ACTIVE'
          },
          identifier: {
            identifier_id: 'cid_sms_ident_001',
            kind,
            value
          }
        };
      }
    };

    const resolver = createThreadResolver({
      continuationService,
      identityService
    });

    // Message 1: First inbound message
    const thread1 = await resolver.resolveThread(TENANT_ID, {
      from: CUSTOMER_PHONE,
      to: TENANT_PHONE
    });

    assert.equal(continueOrOpenCalls, 1, 'continueOrOpen must be called for first message');
    assert.equal(thread1.session.session_id, 'ses_sms_test_001');
    assert.equal(thread1.conversation.conversation_id, 'cnv_sms_test_001');
    assert.equal(thread1.customer.customer_id, 'cus_sms_user_001');

    // Message 2: Second sequential inbound message from same number to same tenant number
    const thread2 = await resolver.resolveThread(TENANT_ID, {
      from: CUSTOMER_PHONE,
      to: TENANT_PHONE
    });

    assert.equal(continueOrOpenCalls, 1, 'continueOrOpen must NOT be called again for sequential message on active session');
    assert.equal(thread2.session.session_id, thread1.session.session_id, 'Must return the exact same session_id');
    assert.equal(thread2.conversation.conversation_id, thread1.conversation.conversation_id);
    assert.equal(thread2.customer.customer_id, thread1.customer.customer_id);
  });

  await suite.test('DoD: Two concurrent resolveThread calls for the same pair call continueOrOpen once and resolve to the same session', async () => {
    let continueOrOpenCalls = 0;
    const sessionDoc = {
      session_id: 'ses_sms_concurrent_001',
      conversation_id: 'cnv_sms_concurrent_001',
      channel: 'SMS',
      provider: 'TWILIO',
      provider_session_ref: `${TENANT_PHONE}|${CUSTOMER_PHONE}`,
      status: 'ACTIVE',
      started_at: new Date().toISOString()
    };
    const convDoc = {
      conversation_id: 'cnv_sms_concurrent_001',
      status: 'OPEN'
    };

    const continuationService = {
      async continueOrOpen(tenantId, params) {
        continueOrOpenCalls++;
        // Simulate small asynchronous I/O delay
        await new Promise((res) => setTimeout(res, 20));
        return {
          session: sessionDoc,
          conversation: convDoc,
          resumed: false,
          isNewSession: true
        };
      }
    };

    const identityService = {
      async resolveOrCreate(tenantId, { kind, value }) {
        await new Promise((res) => setTimeout(res, 10));
        return {
          customer: { customer_id: 'cus_sms_concurrent_001' },
          identifier: { identifier_id: 'cid_sms_concurrent_001', kind, value }
        };
      }
    };

    const resolver = createThreadResolver({
      continuationService,
      identityService
    });

    // Launch two concurrent resolveThread calls at the exact same moment
    const [threadA, threadB] = await Promise.all([
      resolver.resolveThread(TENANT_ID, { from: CUSTOMER_PHONE, to: TENANT_PHONE }),
      resolver.resolveThread(TENANT_ID, { from: CUSTOMER_PHONE, to: TENANT_PHONE })
    ]);

    assert.equal(continueOrOpenCalls, 1, 'continueOrOpen must be called exactly once despite concurrent execution');
    assert.equal(threadA.session.session_id, 'ses_sms_concurrent_001');
    assert.equal(threadB.session.session_id, 'ses_sms_concurrent_001');
    assert.equal(threadA.session.session_id, threadB.session.session_id);
    assert.equal(threadA.conversation.conversation_id, threadB.conversation.conversation_id);
  });

  await suite.test('DoD: At no point do two ACTIVE SMS sessions exist for one (tenant number, customer number) pair in the test repository', async () => {
    const repos = createMemoryRepos();
    const identityService = createIdentityResolver({
      customerRepo: repos.customers,
      identifierRepo: repos.customer_identifiers
    });
    const conversations = createConversationService({ repos });
    const continuation = createContinuation({
      repos,
      conversations
    });

    const resolver = createThreadResolver({
      repos,
      sessionRepo: repos.channel_sessions,
      identityService,
      continuation
    });

    const pairRef = `${TENANT_PHONE}|${CUSTOMER_PHONE}`;

    // Helper to count active SMS sessions in repository for this pair
    async function countActiveSessions() {
      const allSessions = await repos.channel_sessions.query(TENANT_ID, {
        where: {
          provider_session_ref: pairRef,
          status: 'ACTIVE',
          channel: 'SMS'
        }
      });
      return allSessions.length;
    }

    assert.equal(await countActiveSessions(), 0, 'Initially zero active sessions');

    // Message 1
    const res1 = await resolver.resolveThread(TENANT_ID, {
      from: CUSTOMER_PHONE,
      to: TENANT_PHONE
    });
    assert.equal(await countActiveSessions(), 1, 'Exactly one active session after first message');

    // Message 2
    const res2 = await resolver.resolveThread(TENANT_ID, {
      from: CUSTOMER_PHONE,
      to: TENANT_PHONE
    });
    assert.equal(await countActiveSessions(), 1, 'Still exactly one active session after second message');
    assert.equal(res2.session.session_id, res1.session.session_id);

    // Concurrent burst of 5 messages
    const burstResults = await Promise.all([
      resolver.resolveThread(TENANT_ID, { from: CUSTOMER_PHONE, to: TENANT_PHONE }),
      resolver.resolveThread(TENANT_ID, { from: CUSTOMER_PHONE, to: TENANT_PHONE }),
      resolver.resolveThread(TENANT_ID, { from: CUSTOMER_PHONE, to: TENANT_PHONE }),
      resolver.resolveThread(TENANT_ID, { from: CUSTOMER_PHONE, to: TENANT_PHONE }),
      resolver.resolveThread(TENANT_ID, { from: CUSTOMER_PHONE, to: TENANT_PHONE })
    ]);

    assert.equal(await countActiveSessions(), 1, 'At no point do two active sessions exist during concurrent burst');
    for (const b of burstResults) {
      assert.equal(b.session.session_id, res1.session.session_id);
    }
  });

  await suite.test('Input validation: Rejects missing tenantId, from, or to with VALIDATION_FAILED', async () => {
    const resolver = createThreadResolver();

    await assert.rejects(
      async () => resolver.resolveThread('', { from: CUSTOMER_PHONE, to: TENANT_PHONE }),
      (err) => err.code === 'VALIDATION_FAILED'
    );

    await assert.rejects(
      async () => resolver.resolveThread(TENANT_ID, { from: '', to: TENANT_PHONE }),
      (err) => err.code === 'VALIDATION_FAILED'
    );

    await assert.rejects(
      async () => resolver.resolveThread(TENANT_ID, { from: CUSTOMER_PHONE, to: '' }),
      (err) => err.code === 'VALIDATION_FAILED'
    );
  });
});
