'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const { isSourceEligible, filterAndRankEligible } = require('../../src/knowledge/eligibility');
const { createStructuredKnowledgeStore } = require('../../src/knowledge/structured_store');
const { createChunkStore } = require('../../src/knowledge/chunk_store');
const { newId } = require('../../src/contracts/ids');
const { fixedClock } = require('../../src/contracts/clock');

describe('Knowledge Eligibility and Priority Ranking', () => {
  const tenantId = 'ten_11111111-1111-4111-8111-111111111111';
  const baseTimeIso = '2026-10-02T12:00:00.000Z';
  const baseTime = new Date(baseTimeIso);

  function createSampleSource(overrides = {}) {
    return {
      source_id: newId('kns'),
      tenant_id: tenantId,
      title: 'Standard Operating Procedures',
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

  describe('isSourceEligible', () => {
    it('returns true for active source within valid temporal window and permitted audience', () => {
      const source = createSampleSource();
      const eligible = isSourceEligible(source, { at: baseTime, audience: 'PUBLIC' });
      assert.equal(eligible, true);
    });

    it('returns false for null, undefined, or non-object sources', () => {
      assert.equal(isSourceEligible(null), false);
      assert.equal(isSourceEligible(undefined), false);
      assert.equal(isSourceEligible('source_string'), false);
      assert.equal(isSourceEligible(12345), false);
    });

    it('returns false when status is not ACTIVE', () => {
      const retiredSource = createSampleSource({ status: 'RETIRED' });
      const draftSource = createSampleSource({ status: 'DRAFT' });
      const noStatusSource = createSampleSource({ status: undefined });

      assert.equal(isSourceEligible(retiredSource, { at: baseTime }), false);
      assert.equal(isSourceEligible(draftSource, { at: baseTime }), false);
      assert.equal(isSourceEligible(noStatusSource, { at: baseTime }), false);
    });

    it('returns false when source is future-dated (effective_from > at)', () => {
      const futureSource = createSampleSource({
        effective_from: '2026-11-01T00:00:00.000Z'
      });
      assert.equal(isSourceEligible(futureSource, { at: baseTime }), false);
    });

    it('returns true when effective_from equals query timestamp exactly (inclusive start)', () => {
      const boundarySource = createSampleSource({
        effective_from: baseTimeIso
      });
      assert.equal(isSourceEligible(boundarySource, { at: baseTime }), true);
    });

    it('returns false when source is expired (expires_at <= at)', () => {
      const expiredSource = createSampleSource({
        effective_from: '2026-01-01T00:00:00.000Z',
        expires_at: '2026-06-01T00:00:00.000Z'
      });
      assert.equal(isSourceEligible(expiredSource, { at: baseTime }), false);

      const exactExpirySource = createSampleSource({
        expires_at: baseTimeIso
      });
      assert.equal(isSourceEligible(exactExpirySource, { at: baseTime }), false);
    });

    it('returns true when source expires in the future (expires_at > at)', () => {
      const unexpiredSource = createSampleSource({
        expires_at: '2026-12-31T23:59:59.999Z'
      });
      assert.equal(isSourceEligible(unexpiredSource, { at: baseTime }), true);
    });

    it('returns true when expires_at is null (indefinite duration)', () => {
      const indefiniteSource = createSampleSource({ expires_at: null });
      assert.equal(isSourceEligible(indefiniteSource, { at: baseTime }), true);
    });

    it('filters audience permissions correctly', () => {
      const internalOnlySource = createSampleSource({
        permissions: { audiences: ['INTERNAL'] }
      });

      assert.equal(isSourceEligible(internalOnlySource, { at: baseTime, audience: 'PUBLIC' }), false);
      assert.equal(isSourceEligible(internalOnlySource, { at: baseTime, audience: 'VERIFIED_CUSTOMER' }), false);
      assert.equal(isSourceEligible(internalOnlySource, { at: baseTime, audience: 'INTERNAL' }), true);

      const customerSource = createSampleSource({
        permissions: { audiences: ['VERIFIED_CUSTOMER'] }
      });
      assert.equal(isSourceEligible(customerSource, { at: baseTime, audience: 'PUBLIC' }), false);
      assert.equal(isSourceEligible(customerSource, { at: baseTime, audience: 'VERIFIED_CUSTOMER' }), true);
      assert.equal(isSourceEligible(customerSource, { at: baseTime, audience: 'INTERNAL' }), false);
    });

    it('supports alternative audience definitions in source object', () => {
      const audiencesArraySource = createSampleSource({
        permissions: undefined,
        audiences: ['INTERNAL', 'VERIFIED_CUSTOMER']
      });
      assert.equal(isSourceEligible(audiencesArraySource, { at: baseTime, audience: 'INTERNAL' }), true);
      assert.equal(isSourceEligible(audiencesArraySource, { at: baseTime, audience: 'PUBLIC' }), false);

      const singleAudienceSource = createSampleSource({
        permissions: undefined,
        audience: 'PUBLIC'
      });
      assert.equal(isSourceEligible(singleAudienceSource, { at: baseTime, audience: 'PUBLIC' }), true);
    });

    it('handles query timestamp as string, Date object, or numeric milliseconds', () => {
      const source = createSampleSource();
      assert.equal(isSourceEligible(source, { at: baseTimeIso }), true);
      assert.equal(isSourceEligible(source, { at: baseTime }), true);
      assert.equal(isSourceEligible(source, { at: baseTime.getTime() }), true);
    });

    it('returns false for invalid date strings', () => {
      const source = createSampleSource();
      assert.equal(isSourceEligible(source, { at: 'not-a-valid-date' }), false);
    });
  });

  describe('filterAndRankEligible', () => {
    it('returns empty array when items is empty or non-array', () => {
      assert.deepEqual(filterAndRankEligible([]), []);
      assert.deepEqual(filterAndRankEligible(null), []);
      assert.deepEqual(filterAndRankEligible(undefined), []);
    });

    it('filters out ineligible items and sorts eligible items by priority descending', () => {
      const activeHigh = createSampleSource({ priority: 100, title: 'High Priority' });
      const activeMid = createSampleSource({ priority: 50, title: 'Mid Priority' });
      const activeLow = createSampleSource({ priority: 10, title: 'Low Priority' });
      const retired = createSampleSource({ priority: 200, status: 'RETIRED', title: 'Retired' });
      const expired = createSampleSource({
        priority: 150,
        expires_at: '2026-05-01T00:00:00.000Z',
        title: 'Expired'
      });

      const items = [activeLow, expired, activeHigh, retired, activeMid];
      const ranked = filterAndRankEligible(items, { at: baseTime, audience: 'PUBLIC' });

      assert.equal(ranked.length, 3);
      assert.equal(ranked[0].title, 'High Priority');
      assert.equal(ranked[1].title, 'Mid Priority');
      assert.equal(ranked[2].title, 'Low Priority');
    });

    it('breaks priority ties using score descending', () => {
      const itemA = {
        source: createSampleSource({ priority: 50, title: 'Item A' }),
        score: 0.45
      };
      const itemB = {
        source: createSampleSource({ priority: 50, title: 'Item B' }),
        score: 0.92
      };
      const itemC = {
        source: createSampleSource({ priority: 80, title: 'Item C' }),
        score: 0.10
      };

      const ranked = filterAndRankEligible([itemA, itemB, itemC], { at: baseTime });
      assert.equal(ranked.length, 3);
      assert.equal(ranked[0].source.title, 'Item C'); // Higher priority (80)
      assert.equal(ranked[1].source.title, 'Item B'); // Priority 50, higher score (0.92)
      assert.equal(ranked[2].source.title, 'Item A'); // Priority 50, lower score (0.45)
    });

    it('respects custom getSourceFn and queryScoreFn accessors', () => {
      const records = [
        { meta: { origin: createSampleSource({ priority: 20, title: 'Record 20' }) }, weight: 2 },
        { meta: { origin: createSampleSource({ priority: 90, title: 'Record 90' }) }, weight: 1 }
      ];

      const ranked = filterAndRankEligible(records, {
        at: baseTime,
        getSourceFn: (r) => r.meta.origin,
        queryScoreFn: (r) => r.weight
      });

      assert.equal(ranked.length, 2);
      assert.equal(ranked[0].meta.origin.title, 'Record 90');
      assert.equal(ranked[1].meta.origin.title, 'Record 20');
    });
  });

  describe('Integration with StructuredKnowledgeStore', () => {
    let store;
    const clock = fixedClock(baseTimeIso);

    beforeEach(() => {
      store = createStructuredKnowledgeStore({ clock });
    });

    it('returns fact from higher priority source when multiple sources define the same key', () => {
      const defaultPolicy = createSampleSource({
        priority: 10,
        title: 'Standard Store Policy'
      });
      const specialOverride = createSampleSource({
        priority: 80,
        title: 'Holiday Operating Policy'
      });

      store.upsertSource(tenantId, defaultPolicy);
      store.upsertSource(tenantId, specialOverride);

      store.upsertFacts(tenantId, defaultPolicy.source_id, [
        { key: 'hours.closing', value: '18:00' }
      ]);
      store.upsertFacts(tenantId, specialOverride.source_id, [
        { key: 'hours.closing', value: '22:00' }
      ]);

      const fact = store.getFact(tenantId, 'hours.closing');
      assert.ok(fact);
      assert.equal(fact.value, '22:00');
      assert.equal(fact.evidence.source_id, specialOverride.source_id);
    });

    it('falls back to lower priority source when higher priority source expires', () => {
      const baseSource = createSampleSource({
        priority: 10,
        title: 'Base Pricing'
      });
      const promoSource = createSampleSource({
        priority: 90,
        title: 'Black Friday Pricing',
        effective_from: '2026-09-01T00:00:00.000Z',
        expires_at: '2026-10-01T00:00:00.000Z' // Expired relative to 2026-10-02 baseTime
      });

      store.upsertSource(tenantId, baseSource);
      store.upsertSource(tenantId, promoSource);

      store.upsertFacts(tenantId, baseSource.source_id, [
        { key: 'product.license_fee', value: 500 }
      ]);
      store.upsertFacts(tenantId, promoSource.source_id, [
        { key: 'product.license_fee', value: 250 }
      ]);

      // At baseTime (2026-10-02), promo is expired, so base pricing is retrieved
      const currentFact = store.getFact(tenantId, 'product.license_fee');
      assert.ok(currentFact);
      assert.equal(currentFact.value, 500);
      assert.equal(currentFact.evidence.source_id, baseSource.source_id);

      // In the past (2026-09-15), promo was active and took precedence
      const pastFact = store.getFact(tenantId, 'product.license_fee', {
        at: '2026-09-15T12:00:00.000Z'
      });
      assert.ok(pastFact);
      assert.equal(pastFact.value, 250);
      assert.equal(pastFact.evidence.source_id, promoSource.source_id);
    });

    it('falls back to lower priority source when higher priority source is restricted by audience', () => {
      const publicBase = createSampleSource({
        priority: 10,
        permissions: { audiences: ['PUBLIC', 'VERIFIED_CUSTOMER'] }
      });
      const internalStaff = createSampleSource({
        priority: 100,
        permissions: { audiences: ['INTERNAL'] }
      });

      store.upsertSource(tenantId, publicBase);
      store.upsertSource(tenantId, internalStaff);

      store.upsertFacts(tenantId, publicBase.source_id, [
        { key: 'contact.hotline', value: '+1-800-PUBLIC-HELP' }
      ]);
      store.upsertFacts(tenantId, internalStaff.source_id, [
        { key: 'contact.hotline', value: '+1-800-ENGINEERING-DIRECT' }
      ]);

      // Public caller gets public base fact
      const publicQuery = store.getFact(tenantId, 'contact.hotline', { audience: 'PUBLIC' });
      assert.ok(publicQuery);
      assert.equal(publicQuery.value, '+1-800-PUBLIC-HELP');
      assert.equal(publicQuery.evidence.source_id, publicBase.source_id);

      // Internal caller gets higher priority internal hotline
      const internalQuery = store.getFact(tenantId, 'contact.hotline', { audience: 'INTERNAL' });
      assert.ok(internalQuery);
      assert.equal(internalQuery.value, '+1-800-ENGINEERING-DIRECT');
      assert.equal(internalQuery.evidence.source_id, internalStaff.source_id);
    });
  });

  describe('Integration with UnstructuredChunkStore', () => {
    let chunkStore;
    const clock = fixedClock(baseTimeIso);

    beforeEach(() => {
      chunkStore = createChunkStore({ clock });
    });

    it('ranks chunks from higher priority sources ahead of lower priority sources', () => {
      const lowerPrioritySource = createSampleSource({
        kind: 'UNSTRUCTURED',
        priority: 5,
        title: 'Community Forum FAQ'
      });
      const higherPrioritySource = createSampleSource({
        kind: 'UNSTRUCTURED',
        priority: 50,
        title: 'Official Certified Service Manual'
      });

      chunkStore.ingest(
        tenantId,
        lowerPrioritySource,
        'Emergency water heater diagnosis: check pilot light and reset boiler breaker.'
      );
      chunkStore.ingest(
        tenantId,
        higherPrioritySource,
        'Official procedure for emergency water heater shutdown: turn gas valve clockwise and shut main breaker.'
      );

      const results = chunkStore.search(tenantId, 'emergency water heater breaker', { k: 5 });
      assert.ok(results.length >= 2);

      // First result must be from the official higher priority source
      assert.equal(results[0].source_id, higherPrioritySource.source_id);
      assert.equal(results[1].source_id, lowerPrioritySource.source_id);
    });

    it('excludes chunks from expired sources and retains unexpired chunks', () => {
      const expiredSource = createSampleSource({
        kind: 'UNSTRUCTURED',
        priority: 100,
        title: 'Summer Campaign',
        expires_at: '2026-08-01T00:00:00.000Z'
      });
      const ongoingSource = createSampleSource({
        kind: 'UNSTRUCTURED',
        priority: 10,
        title: 'Permanent Handbook',
        expires_at: null
      });

      chunkStore.ingest(tenantId, expiredSource, 'Special coupon summer discount warranty coverage.');
      chunkStore.ingest(tenantId, ongoingSource, 'Standard warranty coverage applies for twelve months.');

      const searchResults = chunkStore.search(tenantId, 'warranty coverage', { at: baseTime });
      assert.equal(searchResults.length, 1);
      assert.equal(searchResults[0].source_id, ongoingSource.source_id);
    });
  });
});
