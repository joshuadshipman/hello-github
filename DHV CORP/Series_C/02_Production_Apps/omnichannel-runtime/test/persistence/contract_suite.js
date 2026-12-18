'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { assertRepository, assertEventLog, COLLECTIONS } = require('../../src/persistence/ports');

/**
 * Reusable contract test suite for any omnichannel repository adapter.
 * @param {string} adapterName Name of the persistence adapter being tested
 * @param {() => Promise<Record<string, any>> | Record<string, any>} makeRepos Factory returning repository collection map + events
 */
function runRepositoryContract(adapterName, makeRepos) {
  test(`Repository Adapter Contract: ${adapterName}`, async (suite) => {
    await suite.test('Port assertions & collections completeness', async () => {
      const repos = await makeRepos();
      assert.ok(repos, 'Adapter must return repos object');
      assert.ok(repos.events, 'Adapter must return events EventLog');
      assertEventLog(repos.events, `${adapterName}.events`);

      for (const col of Object.keys(COLLECTIONS)) {
        assert.ok(repos[col], `Adapter must provide repository for collection: ${col}`);
        assertRepository(repos[col], `${adapterName}.${col}`);
      }
    });

    await suite.test('CRUD operations on collections', async () => {
      const repos = await makeRepos();
      const col = repos.messages;
      const tenant = 'ten_contract_test_1';
      const idField = COLLECTIONS.messages;

      // 1. Get non-existent
      const initial = await col.get(tenant, 'msg_nonexistent_123');
      assert.equal(initial, null, 'get on non-existent document must return null');

      // 2. Put new document
      const doc1 = {
        [idField]: 'msg_contract_001',
        tenant_id: tenant,
        conversation_id: 'cnv_001',
        body: 'Initial content',
        status: 'SENT',
        priority: 1
      };
      const created = await col.put(tenant, doc1);
      assert.ok(created, 'put must return the created document');
      assert.equal(created[idField], 'msg_contract_001');

      // 3. Get existing document
      const fetched = await col.get(tenant, 'msg_contract_001');
      assert.ok(fetched, 'get must find existing document');
      assert.equal(fetched.body, 'Initial content');
      assert.equal(fetched.status, 'SENT');

      // 4. Update existing document
      const updateDoc = {
        ...fetched,
        body: 'Updated content',
        status: 'DELIVERED',
        priority: 2
      };
      const updated = await col.put(tenant, updateDoc);
      assert.equal(updated.body, 'Updated content');

      const reFetched = await col.get(tenant, 'msg_contract_001');
      assert.equal(reFetched.body, 'Updated content');
      assert.equal(reFetched.status, 'DELIVERED');

      // 5. Delete document
      const deleted = await col.delete(tenant, 'msg_contract_001');
      assert.equal(deleted, true, 'delete on existing document must return true');

      const afterDelete = await col.get(tenant, 'msg_contract_001');
      assert.equal(afterDelete, null, 'get after delete must return null');

      // 6. Delete already deleted
      const secondDelete = await col.delete(tenant, 'msg_contract_001');
      assert.equal(secondDelete, false, 'delete on non-existent document must return false');
    });

    await suite.test('Multi-tenant isolation', async () => {
      const repos = await makeRepos();
      const col = repos.messages;
      const tenantA = 'ten_tenant_alpha';
      const tenantB = 'ten_tenant_beta';
      const docId = 'msg_shared_id_123';

      // Tenant A creates document
      await col.put(tenantA, {
        message_id: docId,
        tenant_id: tenantA,
        body: 'Confidential Alpha Data',
        flag: 'A'
      });

      // Tenant B creates document with same ID
      await col.put(tenantB, {
        message_id: docId,
        tenant_id: tenantB,
        body: 'Isolated Beta Data',
        flag: 'B'
      });

      // Assert independent retrieval
      const alphaDoc = await col.get(tenantA, docId);
      const betaDoc = await col.get(tenantB, docId);

      assert.equal(alphaDoc.body, 'Confidential Alpha Data');
      assert.equal(betaDoc.body, 'Isolated Beta Data');

      // Tenant B queries all
      const betaQuery = await col.query(tenantB);
      assert.equal(betaQuery.length, 1);
      assert.equal(betaQuery[0].flag, 'B');

      // Delete in Tenant A does not affect Tenant B
      await col.delete(tenantA, docId);
      assert.equal(await col.get(tenantA, docId), null);
      assert.ok(await col.get(tenantB, docId), 'Tenant B document must remain intact after Tenant A deletion');
    });

    await suite.test('Query filtering, pagination, and sorting', async () => {
      const repos = await makeRepos();
      const col = repos.messages;
      const tenant = 'ten_query_test';

      const items = [
        { message_id: 'msg_q_01', tenant_id: tenant, channel: 'SMS', score: 10, tag: 'blue' },
        { message_id: 'msg_q_02', tenant_id: tenant, channel: 'SMS', score: 20, tag: 'blue' },
        { message_id: 'msg_q_03', tenant_id: tenant, channel: 'VOICE', score: 30, tag: 'red' },
        { message_id: 'msg_q_04', tenant_id: tenant, channel: 'VOICE', score: 40, tag: 'blue' },
        { message_id: 'msg_q_05', tenant_id: tenant, channel: 'EMAIL', score: 50, tag: 'red' }
      ];

      for (const item of items) {
        await col.put(tenant, item);
      }

      // Query all
      const all = await col.query(tenant);
      assert.equal(all.length, 5);

      // Where filter single field
      const smsOnly = await col.query(tenant, { where: { channel: 'SMS' } });
      assert.equal(smsOnly.length, 2);

      // Where filter multiple fields
      const voiceBlue = await col.query(tenant, { where: { channel: 'VOICE', tag: 'blue' } });
      assert.equal(voiceBlue.length, 1);
      assert.equal(voiceBlue[0].message_id, 'msg_q_04');

      // Where filter non-matching
      const none = await col.query(tenant, { where: { channel: 'CARRIER_PIGEON' } });
      assert.deepEqual(none, []);

      // Limit
      const limited = await col.query(tenant, { limit: 2 });
      assert.equal(limited.length, 2);

      // OrderBy asc
      const sortedAsc = await col.query(tenant, { orderBy: { field: 'score', direction: 'asc' } });
      assert.equal(sortedAsc[0].score, 10);
      assert.equal(sortedAsc[sortedAsc.length - 1].score, 50);

      // OrderBy desc
      const sortedDesc = await col.query(tenant, { orderBy: { field: 'score', direction: 'desc' } });
      assert.equal(sortedDesc[0].score, 50);
      assert.equal(sortedDesc[sortedDesc.length - 1].score, 10);

      // Limit + OrderBy combined
      const topTwo = await col.query(tenant, {
        orderBy: { field: 'score', direction: 'desc' },
        limit: 2
      });
      assert.equal(topTwo.length, 2);
      assert.equal(topTwo[0].score, 50);
      assert.equal(topTwo[1].score, 40);
    });

    await suite.test('EventLog port contract', async () => {
      const repos = await makeRepos();
      const events = repos.events;
      const tenant = 'ten_events_test';
      const convId = 'cnv_event_stream_1';

      // 1. Append events
      const evt1 = {
        event_id: 'evt_001',
        tenant_id: tenant,
        conversation_id: convId,
        type: 'conversation.opened',
        idempotency_key: 'idem_key_001',
        recorded_at: '2026-10-02T10:00:00.000Z'
      };
      const evt2 = {
        event_id: 'evt_002',
        tenant_id: tenant,
        conversation_id: convId,
        type: 'message.received',
        idempotency_key: 'idem_key_002',
        recorded_at: '2026-10-02T10:01:00.000Z'
      };
      const evt3 = {
        event_id: 'evt_003',
        tenant_id: tenant,
        conversation_id: convId,
        type: 'message.sent',
        idempotency_key: 'idem_key_003',
        recorded_at: '2026-10-02T10:02:00.000Z'
      };

      await events.append(tenant, evt1);
      await events.append(tenant, evt2);
      await events.append(tenant, evt3);

      // 2. List all by conversation
      const listAll = await events.listByConversation(tenant, convId);
      assert.equal(listAll.length, 3);
      assert.equal(listAll[0].event_id, 'evt_001');
      assert.equal(listAll[1].event_id, 'evt_002');
      assert.equal(listAll[2].event_id, 'evt_003');

      // 3. List with limit
      const listLimited = await events.listByConversation(tenant, convId, { limit: 2 });
      assert.equal(listLimited.length, 2);
      assert.equal(listLimited[0].event_id, 'evt_001');
      assert.equal(listLimited[1].event_id, 'evt_002');

      // 4. List with afterEventId cursor
      const listAfter = await events.listByConversation(tenant, convId, { afterEventId: 'evt_001' });
      assert.equal(listAfter.length, 2);
      assert.equal(listAfter[0].event_id, 'evt_002');
      assert.equal(listAfter[1].event_id, 'evt_003');

      // 5. List with afterEventId + limit
      const listAfterLimit = await events.listByConversation(tenant, convId, {
        afterEventId: 'evt_001',
        limit: 1
      });
      assert.equal(listAfterLimit.length, 1);
      assert.equal(listAfterLimit[0].event_id, 'evt_002');

      // 6. Idempotency lookup
      const foundIdem = await events.findByIdempotencyKey(tenant, 'idem_key_002');
      assert.ok(foundIdem);
      assert.equal(foundIdem.event_id, 'evt_002');

      const missingIdem = await events.findByIdempotencyKey(tenant, 'idem_key_nonexistent');
      assert.equal(missingIdem, null);

      // 7. Cross-tenant event isolation
      const otherTenant = 'ten_events_other';
      const crossTenantList = await events.listByConversation(otherTenant, convId);
      assert.deepEqual(crossTenantList, []);

      const crossTenantIdem = await events.findByIdempotencyKey(otherTenant, 'idem_key_002');
      assert.equal(crossTenantIdem, null);
    });
  });
}

module.exports = {
  runRepositoryContract
};
