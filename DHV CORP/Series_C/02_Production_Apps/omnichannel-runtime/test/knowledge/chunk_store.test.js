'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const {
  UnstructuredChunkStore,
  createChunkStore,
  chunkText,
  tokenize
} = require('../../src/knowledge/chunk_store');
const { newId } = require('../../src/contracts/ids');
const { fixedClock } = require('../../src/contracts/clock');
const { ERROR_CODES, OmniError } = require('../../src/contracts/errors');
const { validate } = require('../../src/contracts/validate');

describe('UnstructuredChunkStore', () => {
  let store;
  const mockNowIso = '2026-10-02T12:00:00.000Z';
  const clock = fixedClock(mockNowIso);

  const tenantA = 'ten_11111111-1111-4111-8111-111111111111';
  const tenantB = 'ten_22222222-2222-4222-8222-222222222222';

  beforeEach(() => {
    store = createChunkStore({ clock });
  });

  function createValidSource(tenantId, overrides = {}) {
    return {
      source_id: newId('kns'),
      tenant_id: tenantId,
      title: 'Plumbing Service Knowledge Base',
      kind: 'UNSTRUCTURED',
      version: 1,
      effective_from: '2026-01-01T00:00:00.000Z',
      expires_at: null,
      priority: 5,
      permissions: {
        audiences: ['PUBLIC', 'VERIFIED_CUSTOMER']
      },
      contains_protected_data: false,
      status: 'ACTIVE',
      ...overrides
    };
  }

  describe('Text Chunking & Tokenization', () => {
    it('produces single chunk for text with 120 words or fewer', () => {
      const shortText = Array.from({ length: 80 }, (_, i) => `word${i}`).join(' ');
      const chunks = chunkText(shortText);
      assert.equal(chunks.length, 1);
      assert.equal(chunks[0], shortText);
    });

    it('chunks text into ~120 words with 20-word overlap for longer content', () => {
      // 250 words total
      const words = Array.from({ length: 250 }, (_, i) => `term${i}`);
      const fullText = words.join(' ');
      const chunks = chunkText(fullText, { chunkSize: 120, overlap: 20 });

      // Step is 120 - 20 = 100:
      // Chunk 0: words 0..119 (120 words)
      // Chunk 1: words 100..219 (120 words)
      // Chunk 2: words 200..249 (50 words)
      assert.equal(chunks.length, 3);

      const chunk0Words = chunks[0].split(' ');
      const chunk1Words = chunks[1].split(' ');
      const chunk2Words = chunks[2].split(' ');

      assert.equal(chunk0Words.length, 120);
      assert.equal(chunk1Words.length, 120);
      assert.equal(chunk2Words.length, 50);

      // Verify 20-word overlap between chunk 0 and chunk 1
      const overlap01A = chunk0Words.slice(100, 120);
      const overlap01B = chunk1Words.slice(0, 20);
      assert.deepEqual(overlap01A, overlap01B);

      // Verify 20-word overlap between chunk 1 and chunk 2
      const overlap12A = chunk1Words.slice(100, 120);
      const overlap12B = chunk2Words.slice(0, 20);
      assert.deepEqual(overlap12A, overlap12B);
    });

    it('tokenizes lowercased alphanumeric tokens and filters stop words', () => {
      const sample = 'The quick brown fox is jumping over the lazy dog in Madrid y Barcelona!';
      const tokens = tokenize(sample);

      // 'the', 'is', 'over', 'in', 'y' are stop words and should be omitted
      assert.ok(!tokens.includes('the'));
      assert.ok(!tokens.includes('is'));
      assert.ok(!tokens.includes('over'));
      assert.ok(!tokens.includes('in'));
      assert.ok(!tokens.includes('y'));

      assert.ok(tokens.includes('quick'));
      assert.ok(tokens.includes('brown'));
      assert.ok(tokens.includes('fox'));
      assert.ok(tokens.includes('jumping'));
      assert.ok(tokens.includes('lazy'));
      assert.ok(tokens.includes('dog'));
      assert.ok(tokens.includes('madrid'));
      assert.ok(tokens.includes('barcelona'));
    });
  });

  describe('Ingestion & BM25 Ranking Order', () => {
    it('ranks chunks with higher query term density and relevance higher', () => {
      const source = createValidSource(tenantA);

      // Doc 1: Heavy emphasis on water heater repair
      const text1 = 'Water heater repair emergency service. If your water heater leaks or fails, call our water heater team.';
      // Doc 2: Mild mention of plumbing pipes
      const text2 = 'Plumbing maintenance and pipe inspection. Drain clearing service for standard residential properties.';
      // Doc 3: General roof and gutter cleaning
      const text3 = 'Roofing and gutter cleaning solutions for autumn weather.';

      const combinedText = `${text1}\n\n${text2}\n\n${text3}`;
      const result = store.ingest(tenantA, source, combinedText);

      assert.ok(result.chunksCount >= 1);

      // Query for water heater
      const searchResults = store.search(tenantA, 'water heater emergency', { k: 5 });
      assert.ok(searchResults.length >= 1);

      // Top result must be water heater chunk
      const topResult = searchResults[0];
      assert.ok(topResult.quote.includes('Water heater repair'));
      assert.ok(topResult.score > 0 && topResult.score <= 1.0);
      assert.equal(topResult.source_id, source.source_id);

      // Verify schema conformity
      const schemaCheck = validate('retrieval_evidence', topResult);
      assert.equal(schemaCheck.ok, true);
    });

    it('ranks multiple distinct chunks in monotonic descending BM25 score order', () => {
      const source = createValidSource(tenantA);

      // Ingest distinct chunks by creating long text
      const passage1 = Array.from({ length: 130 }, () => 'boiler furnace heating warm').join(' ');
      const passage2 = Array.from({ length: 130 }, () => 'furnace duct airflow ventilation').join(' ');
      const passage3 = Array.from({ length: 130 }, () => 'gardening landscaping irrigation soil').join(' ');

      const corpus = `${passage1} ${passage2} ${passage3}`;
      store.ingest(tenantA, source, corpus);

      const results = store.search(tenantA, 'boiler heating furnace', { k: 10 });
      assert.ok(results.length >= 2);

      // Verify scores are descending
      for (let i = 0; i < results.length - 1; i++) {
        assert.ok(results[i].score >= results[i + 1].score);
      }
    });
  });

  describe('Multi-Tenant Isolation', () => {
    it('strictly isolates chunks between different tenants', () => {
      const sourceA = createValidSource(tenantA, { title: 'Tenant A Secret Docs' });
      const sourceB = createValidSource(tenantB, { title: 'Tenant B Secret Docs' });

      store.ingest(tenantA, sourceA, 'Confidential secret password for Tenant A alpha beta gamma.');
      store.ingest(tenantB, sourceB, 'Proprietary patent details for Tenant B omega delta.');

      // Search tenant A for tenant B keywords
      const resultsFromA = store.search(tenantA, 'omega delta patent');
      assert.equal(resultsFromA.length, 0);

      // Search tenant B for tenant A keywords
      const resultsFromB = store.search(tenantB, 'alpha beta gamma password');
      assert.equal(resultsFromB.length, 0);

      // Search tenant A for tenant A keywords succeeds
      const validFromA = store.search(tenantA, 'alpha beta gamma password');
      assert.equal(validFromA.length, 1);
      assert.equal(validFromA[0].source_id, sourceA.source_id);
    });

    it('rejects ingestion when source tenant_id mismatches context', () => {
      const sourceA = createValidSource(tenantA);
      assert.throws(
        () => {
          store.ingest(tenantB, sourceA, 'Some text to ingest');
        },
        (err) => err instanceof OmniError && err.code === ERROR_CODES.TENANT_SCOPE_VIOLATION
      );
    });
  });

  describe('Audience Permission Filtering', () => {
    it('excludes INTERNAL audience chunks from PUBLIC queries', () => {
      const internalSource = createValidSource(tenantA, {
        permissions: {
          audiences: ['INTERNAL']
        }
      });
      store.ingest(tenantA, internalSource, 'Critical server infrastructure credentials and escalation path.');

      // Query as PUBLIC (default)
      const publicSearch = store.search(tenantA, 'infrastructure credentials');
      assert.equal(publicSearch.length, 0);

      // Query as INTERNAL
      const internalSearch = store.search(tenantA, 'infrastructure credentials', { audience: 'INTERNAL' });
      assert.equal(internalSearch.length, 1);
      assert.ok(internalSearch[0].quote.includes('credentials'));
    });
  });

  describe('Temporal Lifecycle & Retirement', () => {
    it('excludes expired source chunks from search results', () => {
      const expiredSource = createValidSource(tenantA, {
        effective_from: '2026-01-01T00:00:00.000Z',
        expires_at: '2026-06-01T00:00:00.000Z'
      });
      store.ingest(tenantA, expiredSource, 'Summer promotional coupon code 50 percent off.');

      // Mock now is 2026-10-02 -> expired
      const expiredSearch = store.search(tenantA, 'coupon promotional code');
      assert.equal(expiredSearch.length, 0);

      // Query at active date in the past
      const pastSearch = store.search(tenantA, 'coupon promotional code', {
        at: new Date('2026-04-01T00:00:00.000Z')
      });
      assert.equal(pastSearch.length, 1);
    });

    it('excludes chunks from retired sources', () => {
      const source = createValidSource(tenantA);
      store.ingest(tenantA, source, 'Active dispatch line phone number details.');

      assert.equal(store.search(tenantA, 'dispatch line').length, 1);

      store.retireSource(tenantA, source.source_id);
      assert.equal(store.search(tenantA, 'dispatch line').length, 0);
    });
  });

  describe('Retrieval Evidence Schema Compliance', () => {
    it('truncates quotes longer than 300 characters while preserving valid evidence', () => {
      const source = createValidSource(tenantA);
      const longPassage = Array.from({ length: 150 }, () => 'supercalifragilisticexpialidocious').join(' ');
      store.ingest(tenantA, source, longPassage);

      const results = store.search(tenantA, 'supercalifragilisticexpialidocious');
      assert.ok(results.length >= 1);
      const evidence = results[0];

      assert.ok(evidence.quote.length <= 300);
      assert.ok(evidence.score >= 0 && evidence.score <= 1.0);
      assert.equal(validate('retrieval_evidence', evidence).ok, true);
    });
  });
});
