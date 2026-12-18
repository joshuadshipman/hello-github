'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  createMemoryAttachmentStore,
  assertAttachmentStore
} = require('../../src/persistence/attachment_store');

test('AttachmentStore Port and Memory Implementation (OMNI-SMS-012)', async (suite) => {
  const TENANT_A = 'ten_trades_hvac_01';
  const TENANT_B = 'ten_plumbing_pro_02';

  await suite.test('Module structure, exports, and architectural invariants', () => {
    const srcPath = path.resolve(__dirname, '../../src/persistence/attachment_store.js');
    const content = fs.readFileSync(srcPath, 'utf8');

    assert.equal(typeof createMemoryAttachmentStore, 'function');
    assert.equal(typeof assertAttachmentStore, 'function');

    const envMatches = (content.match(/process\.env/g) || []).length;
    assert.equal(envMatches, 0, 'attachment_store.js must contain zero process.env references');

    const consoleMatches = (content.match(/console\./g) || []).length;
    assert.equal(consoleMatches, 0, 'attachment_store.js must contain zero console.* references');
  });

  await suite.test('put and get round-trip preserves binary contents and metadata', async () => {
    const store = createMemoryAttachmentStore();
    assertAttachmentStore(store);

    const testPayload = Buffer.from('Binary test attachment content representing an inspection invoice PDF');
    const metadata = {
      content_type: 'application/pdf',
      filename: 'invoice_1001.pdf',
      sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    };

    const storageRef = await store.put(TENANT_A, testPayload, metadata);
    assert.ok(typeof storageRef === 'string' && storageRef.length > 0);
    assert.match(storageRef, /^att_store_/);

    const retrieved = await store.get(TENANT_A, storageRef);
    assert.ok(retrieved, 'Retrieved attachment must not be null');
    assert.ok(Buffer.isBuffer(retrieved.bytes));
    assert.deepEqual(retrieved.bytes, testPayload);
    assert.equal(retrieved.meta.content_type, 'application/pdf');
    assert.equal(retrieved.meta.filename, 'invoice_1001.pdf');
  });

  await suite.test('Cross-tenant isolation: Tenant B cannot access attachments stored by Tenant A', async () => {
    const store = createMemoryAttachmentStore();
    const data = Buffer.from('Secret tenant A diagnostic photo');

    const storageRefA = await store.put(TENANT_A, data, { content_type: 'image/jpeg' });

    // Tenant A gets it successfully
    const docA = await store.get(TENANT_A, storageRefA);
    assert.ok(docA);

    // Tenant B querying the same storageRef receives null
    const docB = await store.get(TENANT_B, storageRefA);
    assert.equal(docB, null, 'Tenant B must receive null when querying Tenant A storage_ref');
  });

  await suite.test('Non-existent storage_ref returns null', async () => {
    const store = createMemoryAttachmentStore();
    const res = await store.get(TENANT_A, 'att_store_non_existent_key_9999');
    assert.equal(res, null);
  });

  await suite.test('delete removes attachment from store', async () => {
    const store = createMemoryAttachmentStore();
    const data = Buffer.from('Temporary repair photo');

    const storageRef = await store.put(TENANT_A, data);
    assert.equal(store.size(), 1);

    const deleted = await store.delete(TENANT_A, storageRef);
    assert.equal(deleted, true);
    assert.equal(store.size(), 0);

    const checkGet = await store.get(TENANT_A, storageRef);
    assert.equal(checkGet, null);

    const deleteAgain = await store.delete(TENANT_A, storageRef);
    assert.equal(deleteAgain, false);
  });

  await suite.test('Validation: Throws VALIDATION_FAILED on invalid arguments', async () => {
    const store = createMemoryAttachmentStore();

    // Missing tenantId
    await assert.rejects(
      async () => store.put('', Buffer.from('data')),
      (err) => err.code === 'VALIDATION_FAILED'
    );

    // Missing bytes
    await assert.rejects(
      async () => store.put(TENANT_A, null),
      (err) => err.code === 'VALIDATION_FAILED'
    );

    // Non-buffer bytes
    await assert.rejects(
      async () => store.put(TENANT_A, 'string_not_buffer'),
      (err) => err.code === 'VALIDATION_FAILED'
    );
  });

  await suite.test('assertAttachmentStore contract verification', () => {
    assert.throws(
      () => assertAttachmentStore(null),
      (err) => err.code === 'VALIDATION_FAILED'
    );

    assert.throws(
      () => assertAttachmentStore({ put: () => {} }),
      (err) => err.code === 'VALIDATION_FAILED'
    );

    assert.throws(
      () => assertAttachmentStore({ get: () => {} }),
      (err) => err.code === 'VALIDATION_FAILED'
    );

    const valid = { put: async () => {}, get: async () => {} };
    assert.equal(assertAttachmentStore(valid), valid);
  });
});
