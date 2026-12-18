'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { createConversationService } = require('../../src/conversation/conversation_service');
const { createMemoryRepos } = require('../../src/persistence/memory');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');
const { fixedClock } = require('../../src/contracts/clock');
const { validatePayload } = require('../../src/contracts/payload_schemas');

test('Conversation & Channel-Session Service (OMNI-FND-030)', async (suite) => {
  await suite.test('Module structure and zero process.env invariant', () => {
    const modPath = path.resolve(__dirname, '../../src/conversation/conversation_service.js');
    const content = fs.readFileSync(modPath, 'utf8');
    assert.equal(content.match(/process\.env/g), null, 'conversation_service.js must contain zero process.env occurrences');

    assert.equal(typeof createConversationService, 'function');
  });

  await suite.test('DoD: Sequential lifecycle (open -> attachSession -> endSession -> close) emits valid schema events in order', async () => {
    const repos = createMemoryRepos();
    const clock = fixedClock('2026-10-02T12:00:00.000Z');
    const service = createConversationService({ repos, clock });

    const tenantId = 'ten_acme';

    // 1. open
    clock.advance(1000);
    const conv = await service.open(tenantId, {
      customerId: 'cus_123',
      locale: 'en',
      metadata: { source: 'inbound_call' }
    });

    assert.ok(conv.conversation_id.startsWith('cnv_'));
    assert.equal(conv.status, 'OPEN');
    assert.equal(conv.customer_id, 'cus_123');
    assert.equal(conv.locale, 'en');
    assert.equal(conv.ai_paused, false);
    assert.deepEqual(conv.tags, []);

    // 2. attachSession
    clock.advance(1000);
    const session = await service.attachSession(tenantId, conv.conversation_id, {
      channel: 'VOICE',
      provider: 'TWILIO',
      providerSessionRef: 'CA1234567890abcdef'
    });

    assert.ok(session.session_id.startsWith('ses_'));
    assert.equal(session.conversation_id, conv.conversation_id);
    assert.equal(session.channel, 'VOICE');
    assert.equal(session.provider, 'TWILIO');
    assert.equal(session.provider_session_ref, 'CA1234567890abcdef');
    assert.equal(session.status, 'ACTIVE');

    // 3. endSession
    clock.advance(5000);
    const endedSession = await service.endSession(tenantId, session.session_id, 'CALLER_HUNG_UP', 5000);

    assert.equal(endedSession.status, 'ENDED');
    assert.ok(endedSession.ended_at);

    // 4. close
    clock.advance(1000);
    const closedConv = await service.close(tenantId, conv.conversation_id, 'RESOLVED', 'Call intake complete');

    assert.equal(closedConv.status, 'CLOSED');
    assert.equal(closedConv.disposition, 'RESOLVED');
    assert.ok(closedConv.closed_at);

    // Verify Event Log in exact order
    const events = await repos.events.listByConversation(tenantId, conv.conversation_id);
    assert.equal(events.length, 4, 'Event log must contain exactly 4 events');

    const expectedTypes = [
      'conversation.opened',
      'session.started',
      'session.ended',
      'conversation.closed'
    ];

    for (let i = 0; i < events.length; i++) {
      const evt = events[i];
      assert.equal(evt.type, expectedTypes[i], `Event at index ${i} must have type ${expectedTypes[i]}`);
      assert.equal(evt.tenant_id, tenantId);
      assert.equal(evt.conversation_id, conv.conversation_id);

      // Validate each event payload against its payload schema
      const valRes = validatePayload(evt.type, evt.payload);
      assert.equal(valRes.ok, true, `Payload for ${evt.type} must validate against payload schema: ${JSON.stringify(valRes.errors)}`);
    }

    // Check specific payload fields
    assert.deepEqual(events[0].payload, { metadata: { source: 'inbound_call' } });
    assert.deepEqual(events[1].payload, { channel: 'VOICE', provider_session_ref: 'CA1234567890abcdef' });
    assert.deepEqual(events[2].payload, { reason: 'CALLER_HUNG_UP', duration_ms: 5000 });
    assert.deepEqual(events[3].payload, { disposition: 'RESOLVED', summary: 'Call intake complete' });
  });

  await suite.test('DoD: Calling attachSession twice with same provider reference returns same session_id and emits 1 session.started event', async () => {
    const repos = createMemoryRepos();
    const service = createConversationService({ repos });

    const tenantId = 'ten_alpha';
    const conv = await service.open(tenantId, {});

    const ref = 'SM_unique_ref_999';

    // First call
    const s1 = await service.attachSession(tenantId, conv.conversation_id, {
      channel: 'SMS',
      provider: 'TWILIO',
      providerSessionRef: ref
    });

    // Second call with same ref
    const s2 = await service.attachSession(tenantId, conv.conversation_id, {
      channel: 'SMS',
      provider: 'TWILIO',
      providerSessionRef: ref
    });

    assert.equal(s1.session_id, s2.session_id, 'Both calls must return identical session_id');
    assert.equal(s2.provider_session_ref, ref);

    // Event log check
    const events = await repos.events.listByConversation(tenantId, conv.conversation_id);
    const sessionStartedEvents = events.filter((e) => e.type === 'session.started');
    assert.equal(sessionStartedEvents.length, 1, 'Event log must hold exactly one session.started event');
  });

  await suite.test('DoD: Concurrent attachSession calls with same provider reference serialize cleanly', async () => {
    const repos = createMemoryRepos();
    const service = createConversationService({ repos });

    const tenantId = 'ten_concurrent';
    const conv = await service.open(tenantId, {});
    const ref = 'CALL_concurrent_99';

    const [s1, s2, s3] = await Promise.all([
      service.attachSession(tenantId, conv.conversation_id, { channel: 'VOICE', provider: 'TWILIO', providerSessionRef: ref }),
      service.attachSession(tenantId, conv.conversation_id, { channel: 'VOICE', provider: 'TWILIO', providerSessionRef: ref }),
      service.attachSession(tenantId, conv.conversation_id, { channel: 'VOICE', provider: 'TWILIO', providerSessionRef: ref })
    ]);

    assert.equal(s1.session_id, s2.session_id);
    assert.equal(s2.session_id, s3.session_id);

    const events = await repos.events.listByConversation(tenantId, conv.conversation_id);
    const started = events.filter((e) => e.type === 'session.started');
    assert.equal(started.length, 1, 'Concurrent attachSession must emit exactly 1 session.started event');
  });

  await suite.test('DoD: When events.append rejects during open, no conversation document remains in repository', async () => {
    const repos = createMemoryRepos();
    const failingEvents = {
      async append() {
        throw new Error('Durable event append disk failure');
      }
    };

    const service = createConversationService({ repos, events: failingEvents });
    const tenantId = 'ten_rollback';

    await assert.rejects(
      async () => {
        await service.open(tenantId, { customerId: 'cus_fail' });
      },
      /Durable event append disk failure/
    );

    // Assert repository holds zero conversation documents for this tenant
    const docs = await repos.conversations.query(tenantId);
    assert.equal(docs.length, 0, 'No conversation document must remain in repository after rollback');
  });

  await suite.test('DoD: Cross-tenant isolation - Tenant B cannot read, close, tag or mutate Tenant A conversation', async () => {
    const repos = createMemoryRepos();
    const service = createConversationService({ repos });

    const convA = await service.open('tenant_A', { customerId: 'cus_A' });
    const sessionA = await service.attachSession('tenant_A', convA.conversation_id, {
      channel: 'CHAT',
      provider: 'WEB',
      providerSessionRef: 'chat_ref_111'
    });

    // 1. Tenant B read getConversation -> returns null
    const readB = await service.getConversation('tenant_B', convA.conversation_id);
    assert.equal(readB, null, 'getConversation across tenant boundary must return null');

    // 2. Tenant B read getSession -> returns null
    const sessB = await service.getSession('tenant_B', sessionA.session_id);
    assert.equal(sessB, null, 'getSession across tenant boundary must return null');

    // 3. Tenant B read getBySessionRef -> returns null
    const refB = await service.getBySessionRef('tenant_B', 'WEB', 'chat_ref_111');
    assert.equal(refB, null, 'getBySessionRef across tenant boundary must return null');

    // 4. Tenant B close conversation -> throws NOT_FOUND
    await assert.rejects(
      async () => {
        await service.close('tenant_B', convA.conversation_id, 'RESOLVED');
      },
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, ERROR_CODES.NOT_FOUND);
        return true;
      }
    );

    // 5. Tenant B tag conversation -> throws NOT_FOUND
    await assert.rejects(
      async () => {
        await service.addTag('tenant_B', convA.conversation_id, 'urgent');
      },
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, ERROR_CODES.NOT_FOUND);
        return true;
      }
    );

    // 6. Tenant B setAiPaused -> throws NOT_FOUND
    await assert.rejects(
      async () => {
        await service.setAiPaused('tenant_B', convA.conversation_id, true);
      },
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, ERROR_CODES.NOT_FOUND);
        return true;
      }
    );

    // 7. Tenant B endSession -> throws NOT_FOUND
    await assert.rejects(
      async () => {
        await service.endSession('tenant_B', sessionA.session_id, 'AGENT_COMPLETED');
      },
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, ERROR_CODES.NOT_FOUND);
        return true;
      }
    );

    // Assert Tenant A conversation and session remain completely unchanged
    const convAVerified = await service.getConversation('tenant_A', convA.conversation_id);
    assert.equal(convAVerified.status, 'OPEN');
    assert.deepEqual(convAVerified.tags, []);
    assert.equal(convAVerified.ai_paused, false);

    const sessionAVerified = await service.getSession('tenant_A', sessionA.session_id);
    assert.equal(sessionAVerified.status, 'ACTIVE');
  });

  await suite.test('Tags: addTag appends unique tags without duplication', async () => {
    const repos = createMemoryRepos();
    const service = createConversationService({ repos });

    const tenantId = 'ten_tags';
    const conv = await service.open(tenantId, {});

    const tagged1 = await service.addTag(tenantId, conv.conversation_id, 'vip');
    assert.deepEqual(tagged1.tags, ['vip']);

    const tagged2 = await service.addTag(tenantId, conv.conversation_id, 'trades');
    assert.deepEqual(tagged2.tags, ['vip', 'trades']);

    // Duplicate tag add
    const tagged3 = await service.addTag(tenantId, conv.conversation_id, 'vip');
    assert.deepEqual(tagged3.tags, ['vip', 'trades']);
  });

  await suite.test('AI Pause: setAiPaused toggles ai_paused flag', async () => {
    const repos = createMemoryRepos();
    const service = createConversationService({ repos });

    const tenantId = 'ten_pause';
    const conv = await service.open(tenantId, {});
    assert.equal(conv.ai_paused, false);

    const paused = await service.setAiPaused(tenantId, conv.conversation_id, true);
    assert.equal(paused.ai_paused, true);

    const resumed = await service.setAiPaused(tenantId, conv.conversation_id, false);
    assert.equal(resumed.ai_paused, false);
  });

  await suite.test('Deep immutability: returned conversation and session objects cannot be mutated', async () => {
    const repos = createMemoryRepos();
    const service = createConversationService({ repos });

    const tenantId = 'ten_immutable';
    const conv = await service.open(tenantId, {});

    assert.ok(Object.isFrozen(conv));
    assert.throws(() => {
      conv.status = 'MUTATED';
    }, TypeError);

    const session = await service.attachSession(tenantId, conv.conversation_id, {
      channel: 'VOICE',
      provider: 'TWILIO',
      providerSessionRef: 'CA_immut_123'
    });

    assert.ok(Object.isFrozen(session));
    assert.throws(() => {
      session.status = 'MUTATED';
    }, TypeError);
  });

  await suite.test('Validation errors: invalid input arguments reject with VALIDATION_FAILED', async () => {
    const repos = createMemoryRepos();
    const service = createConversationService({ repos });

    // Missing tenantId
    await assert.rejects(
      async () => {
        await service.open('');
      },
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Invalid session end reason
    const conv = await service.open('ten_valid', {});
    const sess = await service.attachSession('ten_valid', conv.conversation_id, {
      channel: 'VOICE',
      provider: 'TWILIO',
      providerSessionRef: 'CA_test_001'
    });

    await assert.rejects(
      async () => {
        await service.endSession('ten_valid', sess.session_id, 'INVALID_REASON');
      },
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Invalid close disposition
    await assert.rejects(
      async () => {
        await service.close('ten_valid', conv.conversation_id, 'INVALID_DISPOSITION');
      },
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });
});
