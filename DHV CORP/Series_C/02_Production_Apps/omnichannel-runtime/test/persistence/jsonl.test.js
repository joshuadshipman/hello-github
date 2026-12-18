'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

const { createJsonlRepos } = require('../../src/persistence/jsonl');
const { runRepositoryContract } = require('./contract_suite');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

// 1. Run canonical repository contract suite against JSONL File Adapter
runRepositoryContract('JSONL File Adapter', () => {
  const tempDir = path.join(os.tmpdir(), 'omni-jsonl-contract-' + Math.random().toString(36).slice(2));
  return createJsonlRepos({ dir: tempDir });
});

// 2. Adapter-specific invariants, edge cases, tombstone persistence, and rehydration
test('JSONL File Repository Adapter Invariants (OMNI-FND-022)', async (suite) => {
  await suite.test('jsonl/index.js contains zero process.env occurrences', () => {
    const filePath = path.join(__dirname, '../../src/persistence/jsonl/index.js');
    const content = fs.readFileSync(filePath, 'utf8');
    assert.equal(
      content.includes('process.env'),
      false,
      'Persistence adapter must not contain process.env'
    );
  });

  await suite.test('Security guard: rejects directories inside public, static, or dist', () => {
    // Missing or invalid options
    assert.throws(
      () => createJsonlRepos(),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
    assert.throws(
      () => createJsonlRepos({}),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
    assert.throws(
      () => createJsonlRepos({ dir: '   ' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Statically served directory targets
    const staticPaths = [
      './public/store',
      path.join(os.tmpdir(), 'public', 'cache'),
      path.join(os.tmpdir(), 'app', 'static', 'files'),
      path.join(os.tmpdir(), 'dist', 'bundles')
    ];

    for (const badPath of staticPaths) {
      assert.throws(
        () => createJsonlRepos({ dir: badPath }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.PERMISSION_DENIED,
        `Expected PERMISSION_DENIED for directory path: ${badPath}`
      );
    }
  });

  await suite.test('Tombstone format verification on disk', async () => {
    const tempDir = path.join(os.tmpdir(), 'omni-jsonl-tombstone-' + Math.random().toString(36).slice(2));
    const repos = createJsonlRepos({ dir: tempDir });

    const tenant = 'ten_tombstone_test';
    const messageId = 'msg_tomb_101';

    // 1. Put document
    await repos.messages.put(tenant, {
      message_id: messageId,
      body: 'Will be deleted',
      channel: 'SMS'
    });

    const filePath = path.join(tempDir, 'messages.jsonl');
    assert.ok(fs.existsSync(filePath), 'messages.jsonl must exist on disk after put');

    // 2. Delete document
    const deleted = await repos.messages.delete(tenant, messageId);
    assert.equal(deleted, true);

    // 3. Inspect raw file contents
    const rawLines = fs.readFileSync(filePath, 'utf8').trim().split('\n');
    assert.equal(rawLines.length, 2, 'File should have 2 lines (1 put, 1 tombstone)');

    const tombstoneLine = JSON.parse(rawLines[1]);
    assert.equal(tombstoneLine.id, messageId);
    assert.equal(tombstoneLine._tombstone, true);
    assert.ok(tombstoneLine.deleted_at, 'Tombstone must contain deleted_at timestamp');
    assert.ok(!Number.isNaN(Date.parse(tombstoneLine.deleted_at)), 'deleted_at must be valid ISO date string');

    // 4. In-memory check
    const fetched = await repos.messages.get(tenant, messageId);
    assert.equal(fetched, null);
  });

  await suite.test('Re-hydration across separate adapter instances pointing to the same directory', async () => {
    const tempDir = path.join(os.tmpdir(), 'omni-jsonl-rehydrate-' + Math.random().toString(36).slice(2));

    const tenant = 'ten_rehydrate_alpha';
    const convId = 'cnv_rehydrate_01';

    // === INSTANCE 1: Write initial dataset ===
    const instance1 = createJsonlRepos({ dir: tempDir });

    await instance1.customers.put(tenant, {
      customer_id: 'cust_001',
      display_name: 'Alice Springs',
      tier: 'VIP'
    });

    await instance1.customers.put(tenant, {
      customer_id: 'cust_002',
      display_name: 'Bob Builder',
      tier: 'STANDARD'
    });

    // Delete customer 002
    await instance1.customers.delete(tenant, 'cust_002');

    // Append events
    await instance1.events.append(tenant, {
      event_id: 'evt_rh_001',
      conversation_id: convId,
      type: 'user.created',
      idempotency_key: 'idem_rh_001'
    });

    await instance1.events.append(tenant, {
      event_id: 'evt_rh_002',
      conversation_id: convId,
      type: 'user.verified',
      idempotency_key: 'idem_rh_002'
    });

    // === INSTANCE 2: Re-hydrate from same directory ===
    const instance2 = createJsonlRepos({ dir: tempDir });

    // Verify active customer survived
    const activeCustomer = await instance2.customers.get(tenant, 'cust_001');
    assert.ok(activeCustomer);
    assert.equal(activeCustomer.display_name, 'Alice Springs');
    assert.equal(activeCustomer.tier, 'VIP');

    // Verify deleted customer was pruned via tombstone
    const deletedCustomer = await instance2.customers.get(tenant, 'cust_002');
    assert.equal(deletedCustomer, null, 'Deleted document must not be resurrected upon re-hydration');

    // Verify query only returns active documents
    const queryResults = await instance2.customers.query(tenant);
    assert.equal(queryResults.length, 1);
    assert.equal(queryResults[0].customer_id, 'cust_001');

    // Verify events re-hydrated
    const eventsList = await instance2.events.listByConversation(tenant, convId);
    assert.equal(eventsList.length, 2);
    assert.equal(eventsList[0].event_id, 'evt_rh_001');
    assert.equal(eventsList[1].event_id, 'evt_rh_002');

    // Verify idempotency lookup re-hydrated
    const foundIdem = await instance2.events.findByIdempotencyKey(tenant, 'idem_rh_002');
    assert.ok(foundIdem);
    assert.equal(foundIdem.event_id, 'evt_rh_002');

    // Clean up temp dir
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  await suite.test('Immutability & deep-cloning guarantee zero reference leakage', async () => {
    const tempDir = path.join(os.tmpdir(), 'omni-jsonl-leak-' + Math.random().toString(36).slice(2));
    const repos = createJsonlRepos({ dir: tempDir });

    const tenant = 'ten_immutability';
    const original = {
      message_id: 'msg_leak_1',
      metadata: { nested: 'initial_val' }
    };

    // Put
    const returned = await repos.messages.put(tenant, original);
    returned.metadata.nested = 'tampered_in_returned';
    original.metadata.nested = 'tampered_in_original';

    const fetched1 = await repos.messages.get(tenant, 'msg_leak_1');
    assert.equal(fetched1.metadata.nested, 'initial_val', 'Internal store must not reflect caller mutations');

    fetched1.metadata.nested = 'tampered_in_fetched';
    const fetched2 = await repos.messages.get(tenant, 'msg_leak_1');
    assert.equal(fetched2.metadata.nested, 'initial_val', 'Repeated reads must be isolated');

    // Clean up temp dir
    fs.rmSync(tempDir, { recursive: true, force: true });
  });
});
