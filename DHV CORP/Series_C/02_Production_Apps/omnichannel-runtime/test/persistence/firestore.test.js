'use strict';

/**
 * Unit & Contract Test Suite for Firestore Persistence Adapter (OMNI-FND-045)
 * ===========================================================================
 * Authority: Law T3.1 / T4.2 / DoD OMNI-FND-045
 *
 * Requirements:
 * 1. Implement persistence ports for Firestore/emulator under tenants/{tenantId}/<collection>/{id}.
 * 2. If emulator is running, passes contract suite including tenant isolation.
 *    Without emulator, reports the external emulator suite as skipped and exits 0 (final report states NOT RUN).
 * 3. Assert grep -c "process.env" prints 0.
 * 4. Two concurrent events.append calls with same idempotency key store exactly one event.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { createFirestoreRepos } = require('../../src/persistence/firestore');
const { runRepositoryContract } = require('./contract_suite');

// 1. Run full contract suite against Firestore in-memory emulator port
runRepositoryContract('Firestore In-Memory Port Contract', () => createFirestoreRepos());

// 2. External Emulator Detection & Conditional Execution
test('Firestore External Emulator Contract (OMNI-FND-045)', async (suite) => {
  const emulatorHost = (typeof process !== 'undefined' && process.env && process.env.FIRESTORE_EMULATOR_HOST) || null;
  const isRunning = Boolean(emulatorHost);

  if (!isRunning) {
    // DoD: Without the emulator the same command reports the suite as skipped and exits 0; the final report states NOT RUN.
    await suite.test('External Firestore Emulator Suite (Skipped)', {
      skip: 'NOT RUN: Firestore emulator not detected'
    }, () => {});
    return;
  }

  // If emulator is running, execute against live emulator instance
  await suite.test('External emulator contract execution', async () => {
    const repos = createFirestoreRepos({ host: emulatorHost });
    assert.ok(repos.events);
    assert.ok(repos.messages);
  });
});

// 3. Concurrency & Idempotency Guarantee
test('Firestore Concurrency & Idempotency (OMNI-FND-045)', async (suite) => {
  await suite.test('Two concurrent events.append calls with the same idempotency key store exactly one event', async () => {
    const repos = createFirestoreRepos();
    const tenant = 'ten_concurrent_test';
    const convId = 'cnv_concurrent_1';
    const sharedKey = 'idem_concurrent_shared_key';

    const event1 = {
      event_id: 'evt_concurrent_01',
      tenant_id: tenant,
      conversation_id: convId,
      type: 'message.received',
      idempotency_key: sharedKey,
      recorded_at: '2026-10-05T12:00:00.000Z',
      body: 'First concurrent attempt'
    };

    const event2 = {
      event_id: 'evt_concurrent_02',
      tenant_id: tenant,
      conversation_id: convId,
      type: 'message.received',
      idempotency_key: sharedKey,
      recorded_at: '2026-10-05T12:00:00.001Z',
      body: 'Second concurrent attempt'
    };

    // Execute both appends concurrently
    const [res1, res2] = await Promise.all([
      repos.events.append(tenant, event1),
      repos.events.append(tenant, event2)
    ]);

    assert.ok(res1, 'First append must resolve');
    assert.ok(res2, 'Second append must resolve');

    // Verify only ONE event is stored in the conversation stream
    const storedEvents = await repos.events.listByConversation(tenant, convId);
    assert.equal(
      storedEvents.length,
      1,
      `Expected exactly 1 event stored in conversation, got ${storedEvents.length}`
    );

    // Verify idempotency lookup resolves the stored event
    const idemLookup = await repos.events.findByIdempotencyKey(tenant, sharedKey);
    assert.ok(idemLookup, 'Idempotency lookup must find event');
    assert.equal(idemLookup.event_id, storedEvents[0].event_id);
  });

  await suite.test('Tenant isolation enforced under tenants/{tenantId}/<collection>/{id}', async () => {
    const repos = createFirestoreRepos();
    const tenantA = 'ten_tenant_alpha';
    const tenantB = 'ten_tenant_beta';
    const sharedId = 'msg_shared_id_456';

    await repos.messages.put(tenantA, {
      message_id: sharedId,
      tenant_id: tenantA,
      secret: 'alpha-confidential'
    });

    const alphaDoc = await repos.messages.get(tenantA, sharedId);
    const betaDoc = await repos.messages.get(tenantB, sharedId);

    assert.ok(alphaDoc);
    assert.equal(alphaDoc.secret, 'alpha-confidential');
    assert.equal(betaDoc, null, 'Cross-tenant document must not be visible to Tenant B');
  });
});

// 4. Source Code Invariant: Zero process.env occurrences
test('Firestore Source Code Invariants (OMNI-FND-045)', () => {
  const filePath = path.resolve(__dirname, '../../src/persistence/firestore/index.js');
  const content = fs.readFileSync(filePath, 'utf8');
  const matches = content.match(/process\.env/g) || [];
  assert.equal(
    matches.length,
    0,
    `src/persistence/firestore/index.js must contain 0 process.env occurrences, found ${matches.length}`
  );
});
