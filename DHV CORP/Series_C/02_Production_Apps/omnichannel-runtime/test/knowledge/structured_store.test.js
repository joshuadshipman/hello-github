'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const {
  StructuredKnowledgeStore,
  createStructuredKnowledgeStore
} = require('../../src/knowledge/structured_store');
const { newId } = require('../../src/contracts/ids');
const { fixedClock } = require('../../src/contracts/clock');
const { ERROR_CODES, OmniError } = require('../../src/contracts/errors');
const { validate } = require('../../src/contracts/validate');

describe('StructuredKnowledgeStore', () => {
  let store;
  const mockNowIso = '2026-10-02T12:00:00.000Z';
  const clock = fixedClock(mockNowIso);

  const tenantA = 'ten_11111111-1111-4111-8111-111111111111';
  const tenantB = 'ten_22222222-2222-4222-8222-222222222222';

  beforeEach(() => {
    store = createStructuredKnowledgeStore({ clock });
  });

  function createValidSource(tenantId, overrides = {}) {
    return {
      source_id: newId('kns'),
      tenant_id: tenantId,
      title: 'Store Hours & Policies',
      kind: 'STRUCTURED',
      version: 1,
      effective_from: '2026-01-01T00:00:00.000Z',
      expires_at: null,
      priority: 10,
      permissions: {
        audiences: ['PUBLIC', 'VERIFIED_CUSTOMER']
      },
      contains_protected_data: false,
      status: 'ACTIVE',
      ...overrides
    };
  }

  describe('Source and Fact Management', () => {
    it('upserts a new knowledge source and stores facts', () => {
      const source = createValidSource(tenantA);
      const upserted = store.upsertSource(tenantA, source);

      assert.equal(upserted.source_id, source.source_id);
      assert.equal(upserted.version, 1);

      const facts = [
        { key: 'hours.weekday', value: '08:00 - 18:00' },
        { key: 'support.phone', value: '+1-800-555-0199' }
      ];

      const storedFacts = store.upsertFacts(tenantA, source.source_id, facts);
      assert.equal(storedFacts.length, 2);
      assert.equal(storedFacts[0].key, 'hours.weekday');
      assert.equal(storedFacts[0].source_version, 1);

      const retrieved = store.getFact(tenantA, 'hours.weekday');
      assert.ok(retrieved);
      assert.equal(retrieved.value, '08:00 - 18:00');
      assert.equal(retrieved.evidence.source_id, source.source_id);
      assert.equal(retrieved.evidence.source_version, 1);
      assert.equal(retrieved.evidence.item_id, 'hours.weekday');
      assert.equal(retrieved.evidence.score, 1.0);
      assert.equal(retrieved.evidence.quote, '08:00 - 18:00');
      assert.equal(retrieved.evidence.retrieved_at, mockNowIso);

      const schemaCheck = validate('retrieval_evidence', retrieved.evidence);
      assert.equal(schemaCheck.ok, true);
    });

    it('increments version on subsequent source upserts and updates fact associations', () => {
      const source = createValidSource(tenantA);
      const v1 = store.upsertSource(tenantA, source);
      assert.equal(v1.version, 1);

      store.upsertFacts(tenantA, source.source_id, [
        { key: 'pricing.tier1', value: 99 }
      ]);

      const initialGet = store.getFact(tenantA, 'pricing.tier1');
      assert.equal(initialGet.evidence.source_version, 1);

      // Re-upsert same source
      const v2 = store.upsertSource(tenantA, {
        ...source,
        title: 'Updated Store Policies'
      });
      assert.equal(v2.version, 2);

      // Upsert facts under new source version
      store.upsertFacts(tenantA, source.source_id, [
        { key: 'pricing.tier1', value: 109 }
      ]);

      const updatedGet = store.getFact(tenantA, 'pricing.tier1');
      assert.equal(updatedGet.value, 109);
      assert.equal(updatedGet.evidence.source_version, 2);
    });

    it('throws NOT_FOUND when upserting facts for nonexistent source', () => {
      const missingSourceId = newId('kns');
      assert.throws(
        () => {
          store.upsertFacts(tenantA, missingSourceId, [{ key: 'k', value: 'v' }]);
        },
        (err) => err instanceof OmniError && err.code === ERROR_CODES.NOT_FOUND
      );
    });

    it('rejects source upsert when tenant_id does not match context', () => {
      const source = createValidSource(tenantA);
      assert.throws(
        () => {
          store.upsertSource(tenantB, source);
        },
        (err) => err instanceof OmniError && err.code === ERROR_CODES.TENANT_SCOPE_VIOLATION
      );
    });
  });

  describe('Multi-Tenant Isolation', () => {
    it('isolates facts completely between different tenants', () => {
      const sourceA = createValidSource(tenantA, { title: 'Tenant A Knowledge' });
      const sourceB = createValidSource(tenantB, { title: 'Tenant B Knowledge' });

      store.upsertSource(tenantA, sourceA);
      store.upsertSource(tenantB, sourceB);

      store.upsertFacts(tenantA, sourceA.source_id, [
        { key: 'shared.config.key', value: 'VALUE_TENANT_A' }
      ]);
      store.upsertFacts(tenantB, sourceB.source_id, [
        { key: 'shared.config.key', value: 'VALUE_TENANT_B' }
      ]);

      const readFromA = store.getFact({ tenantId: tenantA }, 'shared.config.key');
      const readFromB = store.getFact({ tenant_id: tenantB }, 'shared.config.key');

      assert.equal(readFromA.value, 'VALUE_TENANT_A');
      assert.equal(readFromB.value, 'VALUE_TENANT_B');
      assert.equal(readFromA.evidence.source_id, sourceA.source_id);
      assert.equal(readFromB.evidence.source_id, sourceB.source_id);

      // Cross-tenant non-existent key returns null
      assert.equal(store.getFact(tenantA, 'nonexistent.key'), null);
      assert.equal(store.getFact(tenantB, 'nonexistent.key'), null);
    });
  });

  describe('Audience Permission Enforcement', () => {
    it('restricts INTERNAL audience facts from PUBLIC queries', () => {
      const internalSource = createValidSource(tenantA, {
        permissions: {
          audiences: ['INTERNAL']
        }
      });
      store.upsertSource(tenantA, internalSource);
      store.upsertFacts(tenantA, internalSource.source_id, [
        { key: 'admin.secret_endpoint', value: 'https://internal.agentangel.io/ops' }
      ]);

      // Query as PUBLIC (default) -> null
      assert.equal(store.getFact(tenantA, 'admin.secret_endpoint'), null);
      assert.equal(store.getFact(tenantA, 'admin.secret_endpoint', { audience: 'PUBLIC' }), null);
      assert.equal(store.getFact(tenantA, 'admin.secret_endpoint', { audience: 'VERIFIED_CUSTOMER' }), null);

      // Query as INTERNAL -> succeeds
      const internalRead = store.getFact(tenantA, 'admin.secret_endpoint', { audience: 'INTERNAL' });
      assert.ok(internalRead);
      assert.equal(internalRead.value, 'https://internal.agentangel.io/ops');
    });

    it('permits multi-audience sources according to query audience', () => {
      const dualSource = createValidSource(tenantA, {
        permissions: {
          audiences: ['PUBLIC', 'VERIFIED_CUSTOMER']
        }
      });
      store.upsertSource(tenantA, dualSource);
      store.upsertFacts(tenantA, dualSource.source_id, [
        { key: 'support.faq', value: 'Open 24/7' }
      ]);

      assert.ok(store.getFact(tenantA, 'support.faq', { audience: 'PUBLIC' }));
      assert.ok(store.getFact(tenantA, 'support.faq', { audience: 'VERIFIED_CUSTOMER' }));
      assert.equal(store.getFact(tenantA, 'support.faq', { audience: 'INTERNAL' }), null);
    });
  });

  describe('Lifecycle and Temporal Validity', () => {
    it('returns null when source has expired', () => {
      const expiredSource = createValidSource(tenantA, {
        effective_from: '2026-01-01T00:00:00.000Z',
        expires_at: '2026-06-01T00:00:00.000Z'
      });
      store.upsertSource(tenantA, expiredSource);
      store.upsertFacts(tenantA, expiredSource.source_id, [
        { key: 'promo.discount', value: '20% OFF' }
      ]);

      // Current mock time is 2026-10-02 -> expired
      assert.equal(store.getFact(tenantA, 'promo.discount'), null);

      // Query at a time before expiration -> succeeds
      const historical = store.getFact(tenantA, 'promo.discount', {
        at: new Date('2026-03-01T00:00:00.000Z')
      });
      assert.ok(historical);
      assert.equal(historical.value, '20% OFF');
      assert.equal(historical.evidence.retrieved_at, '2026-03-01T00:00:00.000Z');
    });

    it('returns null when source is not yet effective', () => {
      const futureSource = createValidSource(tenantA, {
        effective_from: '2026-11-01T00:00:00.000Z',
        expires_at: null
      });
      store.upsertSource(tenantA, futureSource);
      store.upsertFacts(tenantA, futureSource.source_id, [
        { key: 'future.announcement', value: 'Launching Q4' }
      ]);

      // Current mock time is 2026-10-02 -> not yet effective
      assert.equal(store.getFact(tenantA, 'future.announcement'), null);

      // Query at future effective time -> succeeds
      const futureRead = store.getFact(tenantA, 'future.announcement', {
        at: '2026-11-05T00:00:00.000Z'
      });
      assert.ok(futureRead);
      assert.equal(futureRead.value, 'Launching Q4');
    });

    it('truncates quotes exceeding 300 characters to ensure schema compliance', () => {
      const source = createValidSource(tenantA);
      store.upsertSource(tenantA, source);

      const massiveText = 'A'.repeat(500);
      store.upsertFacts(tenantA, source.source_id, [
        { key: 'long.text', value: massiveText }
      ]);

      const retrieved = store.getFact(tenantA, 'long.text');
      assert.ok(retrieved);
      assert.equal(retrieved.value, massiveText);
      assert.equal(retrieved.evidence.quote.length, 300);
      assert.equal(validate('retrieval_evidence', retrieved.evidence).ok, true);
    });

    it('serializes object values into quote strings', () => {
      const source = createValidSource(tenantA);
      store.upsertSource(tenantA, source);

      const objValue = { emergency: true, phone: '+1-555-0100' };
      store.upsertFacts(tenantA, source.source_id, [
        { key: 'emergency.contact', value: objValue }
      ]);

      const retrieved = store.getFact(tenantA, 'emergency.contact');
      assert.deepEqual(retrieved.value, objValue);
      assert.equal(retrieved.evidence.quote, JSON.stringify(objValue));
      assert.equal(validate('retrieval_evidence', retrieved.evidence).ok, true);
    });
  });

  describe('Deletion and Retirement', () => {
    it('deletes an existing fact and returns boolean', () => {
      const source = createValidSource(tenantA);
      store.upsertSource(tenantA, source);
      store.upsertFacts(tenantA, source.source_id, [
        { key: 'temp.fact', value: 123 }
      ]);

      assert.ok(store.getFact(tenantA, 'temp.fact'));
      const deleted = store.deleteFact(tenantA, 'temp.fact');
      assert.equal(deleted, true);

      assert.equal(store.getFact(tenantA, 'temp.fact'), null);
      assert.equal(store.deleteFact(tenantA, 'temp.fact'), false);
    });

    it('retires a source and prevents all its facts from being retrieved', () => {
      const source = createValidSource(tenantA);
      store.upsertSource(tenantA, source);
      store.upsertFacts(tenantA, source.source_id, [
        { key: 'service.active', value: true }
      ]);

      assert.ok(store.getFact(tenantA, 'service.active'));

      const retired = store.retireSource(tenantA, source.source_id);
      assert.equal(retired.status, 'RETIRED');

      // Now fact retrieval should return null
      assert.equal(store.getFact(tenantA, 'service.active'), null);
    });

    it('throws NOT_FOUND when retiring non-existent source', () => {
      assert.throws(
        () => {
          store.retireSource(tenantA, newId('kns'));
        },
        (err) => err instanceof OmniError && err.code === ERROR_CODES.NOT_FOUND
      );
    });
  });
});
