'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  routeConflictToReview,
  CONFLICT_REVIEW_TYPE,
  extractConflictingCandidates
} = require('../../src/knowledge/conflict_review');
const { createReviewQueue } = require('../../src/guardian/review_queue');
const { decide, DECISIONS, UNABLE_TO_VERIFY_TEXT } = require('../../src/knowledge/answer_policy');
const {
  detectStructuredConflict,
  detectUnstructuredConflict
} = require('../../src/knowledge/conflict');

describe('Knowledge Conflict Human Review Routing (OMNI-GRD-028)', () => {
  it('exports CONFLICT_REVIEW_TYPE as KNOWLEDGE_CONFLICT', () => {
    assert.equal(CONFLICT_REVIEW_TYPE, 'KNOWLEDGE_CONFLICT');
  });

  describe('Structured Knowledge Conflict Routing', () => {
    it('creates review item with candidates, source versions, values, query, and tenant_id', async () => {
      const queue = createReviewQueue({
        clock: () => '2026-10-02T12:00:00.000Z'
      });

      const structuredCandidates = [
        {
          fact_id: 'fct_1',
          source_id: 'src_knowledge_base_v1',
          source_version: 1,
          key: 'operating_hours',
          value: '8am - 5pm'
        },
        {
          fact_id: 'fct_2',
          source_id: 'src_knowledge_base_v2',
          source_version: 2,
          key: 'operating_hours',
          value: '9am - 6pm'
        }
      ];

      const conflict = detectStructuredConflict(structuredCandidates, {
        key: 'operating_hours'
      });
      assert.equal(conflict.hasConflict, true);

      const result = await routeConflictToReview({
        tenantCtx: { tenant_id: 'ten_tenant_1', conversation_id: 'cnv_test_1' },
        conflict,
        query: 'What are your operating hours?',
        reviewQueue: queue,
        language: 'en'
      });

      // Customer-facing response validation
      assert.equal(result.decision, DECISIONS.UNABLE_TO_VERIFY);
      assert.equal(result.text, UNABLE_TO_VERIFY_TEXT.en);
      assert.equal(result.queued, true);
      assert.ok(result.review_item_id);
      assert.equal(result.reviewItemId, result.review_item_id);

      // Verify that review item in queue has all required audit fields
      const enqueued = queue.getItem('ten_tenant_1', result.review_item_id);
      assert.ok(enqueued);
      assert.equal(enqueued.type, 'KNOWLEDGE_CONFLICT');
      assert.equal(enqueued.tenant_id, 'ten_tenant_1');
      assert.equal(enqueued.conversation_id, 'cnv_test_1');
      assert.equal(enqueued.query, 'What are your operating hours?');
      assert.equal(enqueued.status, 'PENDING');
      assert.equal(enqueued.created_at, '2026-10-02T12:00:00.000Z');

      // Verify candidates include source versions and values
      assert.equal(enqueued.candidates.length, 2);
      assert.deepEqual(enqueued.candidates[0], {
        source_id: 'src_knowledge_base_v1',
        source_version: 1,
        value: '8am - 5pm',
        key: 'operating_hours'
      });
      assert.deepEqual(enqueued.candidates[1], {
        source_id: 'src_knowledge_base_v2',
        source_version: 2,
        value: '9am - 6pm',
        key: 'operating_hours'
      });
    });

    it('falls back to fact key when query is not provided', async () => {
      const queue = createReviewQueue();
      const conflict = {
        hasConflict: true,
        conflictType: 'STRUCTURED',
        key: 'cancellation_policy',
        candidates: [
          {
            source: { source_id: 'src_terms_2025', version: 1 },
            value: '24 hours notice required'
          },
          {
            source: { source_id: 'src_terms_2026', version: 2 },
            value: '48 hours notice required'
          }
        ]
      };

      const result = await routeConflictToReview({
        tenantCtx: 'ten_tenant_alpha',
        conflict,
        reviewQueue: queue
      });

      const enqueued = queue.getItem('ten_tenant_alpha', result.review_item_id);
      assert.equal(enqueued.query, 'cancellation_policy');
      assert.equal(enqueued.candidates.length, 2);
      assert.equal(enqueued.candidates[0].source_id, 'src_terms_2025');
      assert.equal(enqueued.candidates[0].source_version, 1);
      assert.equal(enqueued.candidates[0].value, '24 hours notice required');
      assert.equal(enqueued.candidates[1].source_id, 'src_terms_2026');
      assert.equal(enqueued.candidates[1].source_version, 2);
      assert.equal(enqueued.candidates[1].value, '48 hours notice required');
    });
  });

  describe('Unstructured Knowledge Conflict Routing', () => {
    it('creates review item with conflicting chunk quotes and query', async () => {
      const queue = createReviewQueue();
      const chunks = [
        {
          chunk_id: 'chk_1',
          source_id: 'src_manual_a',
          source_version: 1,
          quote: 'Our annual subscription price is $120.'
        },
        {
          chunk_id: 'chk_2',
          source_id: 'src_manual_b',
          source_version: 3,
          quote: 'Our annual subscription price is $150.'
        }
      ];

      const conflict = detectUnstructuredConflict(chunks, 'How much is the annual subscription?');
      assert.equal(conflict.hasConflict, true);

      const result = await routeConflictToReview({
        tenantCtx: { tenant_id: 'ten_sub_1' },
        conflict,
        reviewQueue: queue,
        language: 'es'
      });

      // Spanish fallback response
      assert.equal(result.decision, DECISIONS.UNABLE_TO_VERIFY);
      assert.equal(result.text, UNABLE_TO_VERIFY_TEXT.es);

      const enqueued = queue.getItem('ten_sub_1', result.review_item_id);
      assert.ok(enqueued);
      assert.equal(enqueued.type, 'KNOWLEDGE_CONFLICT');
      assert.equal(enqueued.query, 'How much is the annual subscription?');
      assert.equal(enqueued.candidates.length, 2);
      assert.equal(enqueued.candidates[0].source_id, 'src_manual_a');
      assert.equal(enqueued.candidates[0].source_version, 1);
      assert.equal(enqueued.candidates[0].value, 'Our annual subscription price is $120.');
      assert.equal(enqueued.candidates[1].source_id, 'src_manual_b');
      assert.equal(enqueued.candidates[1].source_version, 3);
      assert.equal(enqueued.candidates[1].value, 'Our annual subscription price is $150.');
    });
  });

  describe('Integration with answer_policy decide()', () => {
    it('routes NEEDS_HUMAN decision from answer_policy to review queue cleanly', async () => {
      const queue = createReviewQueue();
      const conflicts = [
        {
          hasConflict: true,
          conflictType: 'STRUCTURED',
          key: 'emergency_fee',
          candidates: [
            { source_id: 'src_doc_1', source_version: 1, value: 50 },
            { source_id: 'src_doc_2', source_version: 2, value: 100 }
          ]
        }
      ];

      const decision = decide({
        evidence: [{ score: 0.95, text: 'test evidence' }],
        conflicts
      });

      assert.equal(decision.decision, DECISIONS.NEEDS_HUMAN);

      const result = await routeConflictToReview({
        tenantCtx: { tenant_id: 'ten_auto_claims' },
        decision,
        reviewQueue: queue,
        language: 'en'
      });

      assert.equal(result.decision, DECISIONS.UNABLE_TO_VERIFY);
      assert.equal(result.text, UNABLE_TO_VERIFY_TEXT.en);

      const enqueued = queue.getItem('ten_auto_claims', result.review_item_id);
      assert.ok(enqueued);
      assert.equal(enqueued.type, 'KNOWLEDGE_CONFLICT');
      assert.equal(enqueued.query, 'emergency_fee');
      assert.equal(enqueued.candidates.length, 2);
      assert.equal(enqueued.candidates[0].value, 50);
      assert.equal(enqueued.candidates[1].value, 100);
    });
  });

  describe('Invariant: Never Exposes Internal Conflict Details to Caller', () => {
    it('customer return object contains only safe public properties and zero internal metadata', async () => {
      const queue = createReviewQueue();
      const conflict = {
        hasConflict: true,
        conflictType: 'STRUCTURED',
        key: 'secret_key',
        internal_stack: 'Error: secret database collision at internal/engine.js:42',
        secret_source_auth: 'Bearer token_secret_xyz',
        candidates: [
          { source_id: 'src_internal_sys_1', source_version: 99, value: 'confidential_val_1' },
          { source_id: 'src_internal_sys_2', source_version: 100, value: 'confidential_val_2' }
        ]
      };

      const result = await routeConflictToReview({
        tenantCtx: 'ten_secure_corp',
        conflict,
        query: 'What is the secret?',
        reviewQueue: queue
      });

      // Safe caller fields
      assert.equal(result.decision, 'UNABLE_TO_VERIFY');
      assert.equal(result.text, UNABLE_TO_VERIFY_TEXT.en);
      assert.equal(typeof result.review_item_id, 'string');
      assert.equal(result.queued, true);

      // Verifying strict absence of sensitive/internal fields on caller output
      assert.equal(result.candidates, undefined);
      assert.equal(result.sources, undefined);
      assert.equal(result.internal_stack, undefined);
      assert.equal(result.secret_source_auth, undefined);
      assert.equal(result.error, undefined);
      assert.equal(result.conflict, undefined);
      assert.equal(result.query, undefined);

      // Verify strict key count on caller output
      const allowedKeys = new Set(['decision', 'text', 'review_item_id', 'reviewItemId', 'queued']);
      for (const key of Object.keys(result)) {
        assert.ok(
          allowedKeys.has(key),
          `Unexpected property "${key}" exposed on customer-facing response`
        );
      }
    });

    it('handles unsupported languages by defaulting to English text', async () => {
      const result = await routeConflictToReview({
        tenantCtx: 'ten_lang_test',
        conflict: { key: 'test', candidates: [] },
        language: 'fr' // unsupported language
      });

      assert.equal(result.text, UNABLE_TO_VERIFY_TEXT.en);
    });
  });

  describe('Multi-Tenant Isolation & Error Handling', () => {
    it('enforces multi-tenant isolation in human review queue', async () => {
      const queue = createReviewQueue();
      const conflict = {
        hasConflict: true,
        key: 'service_hours',
        candidates: [{ source_id: 'src_a', source_version: 1, value: '9-5' }]
      };

      const result = await routeConflictToReview({
        tenantCtx: 'ten_tenant_A',
        conflict,
        reviewQueue: queue
      });

      // Tenant A can see item
      const itemA = queue.getItem('ten_tenant_A', result.review_item_id);
      assert.ok(itemA);

      // Tenant B cannot see item
      const itemB = queue.getItem('ten_tenant_B', result.review_item_id);
      assert.equal(itemB, null);
    });

    it('throws CONFIG_MISSING when tenant context is missing', async () => {
      await assert.rejects(
        async () => {
          await routeConflictToReview({
            conflict: { key: 'test' }
          });
        },
        /CONFIG_MISSING.*tenant/
      );
    });

    it('supports custom queue adapter with push method', async () => {
      const pushed = [];
      const customQueue = {
        push: async (item) => {
          pushed.push(item);
        }
      };

      const result = await routeConflictToReview({
        tenantCtx: 'ten_custom_push',
        conflict: {
          key: 'custom_check',
          candidates: [{ source_id: 'src_push_1', source_version: 1, value: 'val1' }]
        },
        reviewQueue: customQueue
      });

      assert.equal(result.queued, true);
      assert.equal(pushed.length, 1);
      assert.equal(pushed[0].type, 'KNOWLEDGE_CONFLICT');
      assert.equal(pushed[0].tenant_id, 'ten_custom_push');
      assert.equal(pushed[0].candidates.length, 1);
    });
  });

  describe('extractConflictingCandidates helper', () => {
    it('handles various candidate data shapes cleanly', () => {
      const candidates = extractConflictingCandidates(null, [
        { source_id: 'src_1', source_version: 2, value: 'v1', priority: 10 },
        { source: { source_id: 'src_2', version: 3, priority: 5 }, fact: { value: 'v2', key: 'k2' } },
        { source_id: 'src_3', text: 'raw text snippet' },
        'string_candidate'
      ]);

      assert.equal(candidates.length, 4);
      assert.deepEqual(candidates[0], {
        source_id: 'src_1',
        source_version: 2,
        value: 'v1',
        priority: 10
      });
      assert.deepEqual(candidates[1], {
        source_id: 'src_2',
        source_version: 3,
        value: 'v2',
        key: 'k2',
        priority: 5
      });
      assert.deepEqual(candidates[2], {
        source_id: 'src_3',
        source_version: 1,
        value: 'raw text snippet'
      });
      assert.deepEqual(candidates[3], {
        source_id: null,
        source_version: 1,
        value: 'string_candidate'
      });
    });
  });
});
