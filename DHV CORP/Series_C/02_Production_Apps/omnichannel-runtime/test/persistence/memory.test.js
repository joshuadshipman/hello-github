'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { createMemoryRepos } = require('../../src/persistence/memory');
const { runRepositoryContract } = require('./contract_suite');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

// 1. Reusable Repository Contract Suite execution
runRepositoryContract('Memory Adapter', createMemoryRepos);

// 2. Memory Adapter Specific Tests (Immutability, Deep-Cloning & Edge Cases)
test('Memory Repository Adapter Immutability & Edge Cases (OMNI-FND-021)', async (suite) => {
  await suite.test('memory/index.js contains zero process.env occurrences', () => {
    const filePath = path.resolve(__dirname, '../../src/persistence/memory/index.js');
    const content = fs.readFileSync(filePath, 'utf8');
    assert.equal(content.match(/process\.env/g), null);
  });

  await suite.test('Deep-cloning guarantees zero reference leakage on read and write', async () => {
    const repos = createMemoryRepos();
    const tenant = 'ten_clone_test';

    const originalDoc = {
      message_id: 'msg_leak_test_01',
      tenant_id: tenant,
      nested: {
        count: 1,
        tags: ['alpha', 'beta']
      }
    };

    // Put document
    const saved = await repos.messages.put(tenant, originalDoc);

    // Mutate the original object after put
    originalDoc.nested.count = 999;
    originalDoc.nested.tags.push('gamma');

    // Retrieve from repo - must NOT have the mutated changes
    const fetched1 = await repos.messages.get(tenant, 'msg_leak_test_01');
    assert.equal(fetched1.nested.count, 1, 'Repository internal state must be protected from mutations to input object');
    assert.deepEqual(fetched1.nested.tags, ['alpha', 'beta']);

    // Mutate the returned object from get
    fetched1.nested.count = 42;
    fetched1.nested.tags = [];

    // Retrieve again - must still NOT have the mutated changes
    const fetched2 = await repos.messages.get(tenant, 'msg_leak_test_01');
    assert.equal(fetched2.nested.count, 1, 'Repository internal state must be protected from mutations to fetched object');
    assert.deepEqual(fetched2.nested.tags, ['alpha', 'beta']);
  });

  await suite.test('EventLog deep-cloning guarantees zero reference leakage', async () => {
    const repos = createMemoryRepos();
    const tenant = 'ten_clone_events';

    const originalEvent = {
      event_id: 'evt_leak_01',
      tenant_id: tenant,
      conversation_id: 'cnv_leak_01',
      payload: {
        step: 'init',
        metadata: { secure: true }
      }
    };

    await repos.events.append(tenant, originalEvent);

    // Mutate input event
    originalEvent.payload.step = 'mutated';

    const listed = await repos.events.listByConversation(tenant, 'cnv_leak_01');
    assert.equal(listed[0].payload.step, 'init', 'EventLog internal stream must be immune to input mutation');

    // Mutate returned event
    listed[0].payload.metadata.secure = false;

    const reListed = await repos.events.listByConversation(tenant, 'cnv_leak_01');
    assert.equal(reListed[0].payload.metadata.secure, true, 'EventLog internal stream must be immune to output mutation');
  });

  await suite.test('Input validation errors on put and query', async () => {
    const repos = createMemoryRepos();
    const tenant = 'ten_errors';

    // Missing id field in document
    await assert.rejects(
      async () => {
        await repos.messages.put(tenant, { body: 'no id' });
      },
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Missing tenantId on put
    await assert.rejects(
      async () => {
        await repos.messages.put('', { message_id: 'msg_01' });
      },
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Non-object on put
    await assert.rejects(
      async () => {
        await repos.messages.put(tenant, 'not-an-object');
      },
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Missing tenantId on query
    await assert.rejects(
      async () => {
        await repos.messages.query('');
      },
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });
});
