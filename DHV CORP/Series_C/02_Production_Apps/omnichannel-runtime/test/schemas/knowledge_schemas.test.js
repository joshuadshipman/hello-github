'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { validate, assertValid } = require('../../src/contracts/validate');

describe('Schemas: Knowledge Source & Retrieval Evidence', () => {
  describe('knowledge_source schema validation', () => {
    it('validates a conformant STRUCTURED knowledge source with null expiration', () => {
      const valid = {
        source_id: 'kns_550e8400-e29b-41d4-a716-446655440000',
        tenant_id: 'ten_550e8400-e29b-41d4-a716-446655440001',
        title: 'Emergency Plumbing Rate Schedule 2026',
        kind: 'STRUCTURED',
        version: 1,
        effective_from: '2026-01-01T00:00:00.000Z',
        expires_at: null,
        priority: 100,
        permissions: {
          audiences: ['PUBLIC', 'VERIFIED_CUSTOMER']
        },
        contains_protected_data: false,
        status: 'ACTIVE'
      };

      const result = validate('knowledge_source', valid);
      assert.deepEqual(result, { ok: true });
      assert.equal(assertValid('knowledge_source', valid), true);
    });

    it('validates a conformant UNSTRUCTURED knowledge source with date-time expiration', () => {
      const valid = {
        source_id: 'kns_550e8400-e29b-41d4-a716-446655440002',
        tenant_id: 'ten_550e8400-e29b-41d4-a716-446655440001',
        title: 'Texas Insurance Code Claims Procedure Manual',
        kind: 'UNSTRUCTURED',
        version: 3,
        effective_from: '2026-06-01T00:00:00.000Z',
        expires_at: '2027-06-01T00:00:00.000Z',
        priority: 250,
        permissions: {
          audiences: ['INTERNAL']
        },
        contains_protected_data: true,
        status: 'RETIRED'
      };

      const result = validate('knowledge_source', valid);
      assert.deepEqual(result, { ok: true });
    });

    it('rejects knowledge_source with invalid source_id prefix', () => {
      const invalid = {
        source_id: 'src_550e8400-e29b-41d4-a716-446655440000',
        tenant_id: 'ten_1',
        title: 'Invalid Prefix Source',
        kind: 'STRUCTURED',
        version: 1,
        effective_from: '2026-01-01T00:00:00.000Z',
        expires_at: null,
        priority: 1,
        permissions: { audiences: ['PUBLIC'] },
        contains_protected_data: false,
        status: 'ACTIVE'
      };

      const result = validate('knowledge_source', invalid);
      assert.equal(result.ok, false);
      assert.equal(result.errors.some((e) => e.path.includes('source_id')), true);
    });

    it('rejects knowledge_source with invalid kind enum', () => {
      const invalid = {
        source_id: 'kns_550e8400-e29b-41d4-a716-446655440000',
        tenant_id: 'ten_1',
        title: 'Invalid Kind',
        kind: 'HYBRID_VECTOR',
        version: 1,
        effective_from: '2026-01-01T00:00:00.000Z',
        expires_at: null,
        priority: 1,
        permissions: { audiences: ['PUBLIC'] },
        contains_protected_data: false,
        status: 'ACTIVE'
      };

      const result = validate('knowledge_source', invalid);
      assert.equal(result.ok, false);
      assert.equal(result.errors.some((e) => e.path.includes('kind')), true);
    });

    it('rejects knowledge_source with version less than 1', () => {
      const invalid = {
        source_id: 'kns_550e8400-e29b-41d4-a716-446655440000',
        tenant_id: 'ten_1',
        title: 'Zero Version',
        kind: 'STRUCTURED',
        version: 0,
        effective_from: '2026-01-01T00:00:00.000Z',
        expires_at: null,
        priority: 1,
        permissions: { audiences: ['PUBLIC'] },
        contains_protected_data: false,
        status: 'ACTIVE'
      };

      const result = validate('knowledge_source', invalid);
      assert.equal(result.ok, false);
      assert.equal(result.errors.some((e) => e.path.includes('version')), true);
    });

    it('rejects knowledge_source with invalid audience enum or duplicate audiences', () => {
      const invalidAudience = {
        source_id: 'kns_550e8400-e29b-41d4-a716-446655440000',
        tenant_id: 'ten_1',
        title: 'Invalid Audience',
        kind: 'STRUCTURED',
        version: 1,
        effective_from: '2026-01-01T00:00:00.000Z',
        expires_at: null,
        priority: 1,
        permissions: { audiences: ['GUEST'] },
        contains_protected_data: false,
        status: 'ACTIVE'
      };
      assert.equal(validate('knowledge_source', invalidAudience).ok, false);

      const duplicateAudience = {
        source_id: 'kns_550e8400-e29b-41d4-a716-446655440000',
        tenant_id: 'ten_1',
        title: 'Duplicate Audience',
        kind: 'STRUCTURED',
        version: 1,
        effective_from: '2026-01-01T00:00:00.000Z',
        expires_at: null,
        priority: 1,
        permissions: { audiences: ['PUBLIC', 'PUBLIC'] },
        contains_protected_data: false,
        status: 'ACTIVE'
      };
      assert.equal(validate('knowledge_source', duplicateAudience).ok, false);
    });

    it('rejects knowledge_source with extra properties', () => {
      const extra = {
        source_id: 'kns_550e8400-e29b-41d4-a716-446655440000',
        tenant_id: 'ten_1',
        title: 'Extra Property Test',
        kind: 'STRUCTURED',
        version: 1,
        effective_from: '2026-01-01T00:00:00.000Z',
        expires_at: null,
        priority: 1,
        permissions: { audiences: ['PUBLIC'] },
        contains_protected_data: false,
        status: 'ACTIVE',
        disallowed_field: true
      };

      const result = validate('knowledge_source', extra);
      assert.equal(result.ok, false);
    });
  });

  describe('retrieval_evidence schema validation', () => {
    it('validates conformant retrieval evidence with string item_id and boundary scores', () => {
      const evidence = {
        source_id: 'kns_550e8400-e29b-41d4-a716-446655440000',
        source_version: 2,
        item_id: 'item_paragraph_42',
        score: 0.945,
        quote: 'Standard dispatch trip charge is flat $89 during standard business hours.',
        retrieved_at: '2026-10-01T12:30:00.000Z'
      };

      const result = validate('retrieval_evidence', evidence);
      assert.deepEqual(result, { ok: true });
      assert.equal(assertValid('retrieval_evidence', evidence), true);
    });

    it('validates conformant retrieval evidence with null item_id and boundary scores (0.0 and 1.0)', () => {
      const evidenceZero = {
        source_id: 'kns_550e8400-e29b-41d4-a716-446655440000',
        source_version: 1,
        item_id: null,
        score: 0.0,
        quote: 'Minimum score citation',
        retrieved_at: '2026-10-01T12:00:00.000Z'
      };
      assert.deepEqual(validate('retrieval_evidence', evidenceZero), { ok: true });

      const evidenceOne = {
        source_id: 'kns_550e8400-e29b-41d4-a716-446655440000',
        source_version: 1,
        item_id: null,
        score: 1.0,
        quote: 'Perfect match citation',
        retrieved_at: '2026-10-01T12:00:00.000Z'
      };
      assert.deepEqual(validate('retrieval_evidence', evidenceOne), { ok: true });
    });

    it('rejects retrieval evidence with score out of bounds', () => {
      const negativeScore = {
        source_id: 'kns_550e8400-e29b-41d4-a716-446655440000',
        source_version: 1,
        item_id: null,
        score: -0.01,
        quote: 'Negative score test',
        retrieved_at: '2026-10-01T12:00:00.000Z'
      };
      assert.equal(validate('retrieval_evidence', negativeScore).ok, false);

      const overScore = {
        source_id: 'kns_550e8400-e29b-41d4-a716-446655440000',
        source_version: 1,
        item_id: null,
        score: 1.01,
        quote: 'Excessive score test',
        retrieved_at: '2026-10-01T12:00:00.000Z'
      };
      assert.equal(validate('retrieval_evidence', overScore).ok, false);
    });

    it('rejects retrieval evidence with quote exceeding 300 characters', () => {
      const longQuote = {
        source_id: 'kns_550e8400-e29b-41d4-a716-446655440000',
        source_version: 1,
        item_id: null,
        score: 0.85,
        quote: 'Q'.repeat(301),
        retrieved_at: '2026-10-01T12:00:00.000Z'
      };

      const result = validate('retrieval_evidence', longQuote);
      assert.equal(result.ok, false);
      assert.equal(result.errors.some((e) => e.path.includes('quote')), true);
    });

    it('rejects retrieval evidence with invalid source_id or date format', () => {
      const invalidId = {
        source_id: 'not_a_kns_id',
        source_version: 1,
        item_id: null,
        score: 0.85,
        quote: 'Test quote',
        retrieved_at: '2026-10-01T12:00:00.000Z'
      };
      assert.equal(validate('retrieval_evidence', invalidId).ok, false);

      const invalidDate = {
        source_id: 'kns_550e8400-e29b-41d4-a716-446655440000',
        source_version: 1,
        item_id: null,
        score: 0.85,
        quote: 'Test quote',
        retrieved_at: 'yesterday-afternoon'
      };
      assert.equal(validate('retrieval_evidence', invalidDate).ok, false);
    });
  });
});
