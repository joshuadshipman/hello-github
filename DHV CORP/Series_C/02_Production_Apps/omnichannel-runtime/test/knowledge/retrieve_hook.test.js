'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const {
  createRetrieveHook,
  formatEvidenceRefs,
  enrichMessagePayload,
  normalizeEvidenceRecord
} = require('../../src/knowledge/retrieve_hook');
const { createStructuredKnowledgeStore } = require('../../src/knowledge/structured_store');
const { createChunkStore } = require('../../src/knowledge/chunk_store');
const { checkMissingEvidence } = require('../../src/guardian/checks/missing_evidence');
const { assertValid } = require('../../src/contracts/validate');
const { newId } = require('../../src/contracts/ids');

describe('Orchestrator Knowledge Retrieval Hook (OMNI-GRD-029)', () => {
  const TENANT_A = 'ten_11111111-1111-4111-8111-111111111111';
  const TENANT_B = 'ten_22222222-2222-4222-8222-222222222222';

  let structuredStore;
  let chunkStore;

  function createValidSource(tenantId, overrides = {}) {
    return {
      source_id: newId('kns'),
      tenant_id: tenantId,
      title: 'Company Handbook & Policies',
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

  beforeEach(() => {
    structuredStore = createStructuredKnowledgeStore();
    chunkStore = createChunkStore();
  });

  describe('createRetrieveHook and Exported Helpers', () => {
    it('creates a callable retrieve hook with helper methods attached', () => {
      const hook = createRetrieveHook({ structuredStore, chunkStore });
      assert.equal(typeof hook, 'function');
      assert.equal(typeof hook.retrieve, 'function');
      assert.equal(typeof hook.formatEvidenceRefs, 'function');
      assert.equal(typeof hook.enrichMessagePayload, 'function');
    });

    it('formatEvidenceRefs normalizes various evidence shapes into string citations', () => {
      const evidence = [
        {
          source_id: 'kns_11111111-1111-4111-8111-111111111111',
          source_version: 1,
          item_id: 'operating_hours',
          score: 1.0,
          quote: '8am - 5pm',
          retrieved_at: '2026-10-02T12:00:00.000Z'
        },
        {
          source_id: 'kns_22222222-2222-4222-8222-222222222222',
          source_version: 2,
          item_id: 'chk_chunk_001',
          score: 0.85,
          quote: 'Weekend support available',
          retrieved_at: '2026-10-02T12:00:00.000Z'
        },
        {
          source_id: 'kns_33333333-3333-4333-8333-333333333333',
          source_version: 1,
          item_id: null,
          score: 0.75,
          quote: 'General overview',
          retrieved_at: '2026-10-02T12:00:00.000Z'
        }
      ];

      const refs = formatEvidenceRefs(evidence);
      assert.deepEqual(refs, [
        'kns_11111111-1111-4111-8111-111111111111:operating_hours',
        'kns_22222222-2222-4222-8222-222222222222:chk_chunk_001',
        'kns_33333333-3333-4333-8333-333333333333'
      ]);
    });

    it('enrichMessagePayload injects evidence_refs into outgoing payload', () => {
      const payload = {
        message_id: 'msg_12345',
        body: 'Here are our hours: 8am - 5pm'
      };
      const evidence = [
        {
          source_id: 'kns_11111111-1111-4111-8111-111111111111',
          item_id: 'hours'
        }
      ];

      const enriched = enrichMessagePayload(payload, evidence);
      assert.deepEqual(enriched.evidence_refs, [
        'kns_11111111-1111-4111-8111-111111111111:hours'
      ]);
      assert.equal(enriched.body, payload.body);
    });

    it('normalizeEvidenceRecord validates schema and truncates long quotes', () => {
      const longQuote = 'a'.repeat(400);
      const raw = {
        source_id: 'kns_11111111-1111-4111-8111-111111111111',
        source_version: 1,
        item_id: 'item_1',
        score: 0.95,
        quote: longQuote,
        retrieved_at: '2026-10-02T12:00:00.000Z'
      };

      const normalized = normalizeEvidenceRecord(raw);
      assert.equal(normalized.quote.length, 300);
      assert.equal(assertValid('retrieval_evidence', normalized), true);
    });
  });

  describe('Execution Flow 1: Structured Lookup by Workflow-Declared Keys First', () => {
    it('retrieves declared keys from structuredStore first and maps to standardized evidence', async () => {
      const source = createValidSource(TENANT_A, {
        source_id: 'kns_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        title: 'Company Handbook'
      });

      structuredStore.upsertSource(TENANT_A, source);
      structuredStore.upsertFacts(TENANT_A, source.source_id, [
        { key: 'support_email', value: 'help@agentangel.io' },
        { key: 'phone_number', value: '+14699166767' }
      ]);

      const hook = createRetrieveHook({ structuredStore, chunkStore });
      const ctx = {
        tenant_id: TENANT_A,
        conversation_id: 'cnv_test_001',
        turn_hooks: []
      };

      const result = await hook.retrieve(ctx, {
        workflowKeys: ['support_email', 'phone_number'],
        audience: 'PUBLIC'
      });

      assert.equal(result.count, 2);
      assert.equal(result.structured.length, 2);
      assert.equal(result.unstructured.length, 0);

      // Verify each record conforms to retrieval_evidence schema
      for (const ev of result.evidence) {
        assert.equal(assertValid('retrieval_evidence', ev), true);
        assert.equal(ev.source_id, source.source_id);
        assert.equal(ev.score, 1.0);
      }

      assert.deepEqual(result.evidence_refs, [
        `${source.source_id}:support_email`,
        `${source.source_id}:phone_number`
      ]);

      // Verify context mutation
      assert.equal(ctx.knowledge_evidence.length, 2);
      assert.equal(ctx.evidence.length, 2);
      assert.equal(ctx.retrieval_invoked, true);
      assert.ok(ctx.turn_hooks.includes('retrieve'));
    });
  });

  describe('Execution Flow 2: Unstructured Chunk Search Second', () => {
    it('searches chunkStore with query when provided and merges after structured items', async () => {
      const chunkSource = createValidSource(TENANT_A, {
        source_id: 'kns_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        kind: 'UNSTRUCTURED',
        title: 'Emergency Service FAQ',
        priority: 5
      });

      chunkStore.ingest(
        TENANT_A,
        chunkSource,
        'Our emergency plumbing technicians arrive within 60 minutes for urgent water pipe bursts.'
      );

      const hook = createRetrieveHook({ structuredStore, chunkStore });
      const ctx = {
        tenant_id: TENANT_A,
        conversation_id: 'cnv_test_002'
      };

      const result = await hook.retrieve(ctx, {
        query: 'emergency plumbing water pipe arrival time',
        audience: 'PUBLIC'
      });

      assert.ok(result.count >= 1);
      assert.equal(result.structured.length, 0);
      assert.ok(result.unstructured.length >= 1);

      const firstEv = result.evidence[0];
      assert.equal(assertValid('retrieval_evidence', firstEv), true);
      assert.equal(firstEv.source_id, chunkSource.source_id);
      assert.ok(firstEv.quote.includes('plumbing technicians'));
      assert.ok(firstEv.score > 0);
    });
  });

  describe('Execution Flow 3: Combined Structured + Unstructured and Deduplication', () => {
    it('merges structured facts and unstructured chunks, keeping higher score on duplicates', async () => {
      const source = createValidSource(TENANT_A, {
        source_id: 'kns_cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        title: 'Policy Docs'
      });

      structuredStore.upsertSource(TENANT_A, source);
      structuredStore.upsertFacts(TENANT_A, source.source_id, [
        { key: 'annual_fee', value: '$99' }
      ]);

      // Mock chunk store returning matching item_id with lower score
      const mockChunkStore = {
        search: async () => [
          {
            source_id: source.source_id,
            source_version: 1,
            item_id: 'annual_fee',
            score: 0.65,
            quote: 'Annual fee is $99',
            retrieved_at: '2026-10-02T12:00:00.000Z'
          },
          {
            source_id: 'kns_dddddddd-dddd-4ddd-8ddd-dddddddddddd',
            source_version: 2,
            item_id: 'chk_other',
            score: 0.72,
            quote: 'Secondary details',
            retrieved_at: '2026-10-02T12:00:00.000Z'
          }
        ]
      };

      const hook = createRetrieveHook({
        structuredStore,
        chunkStore: mockChunkStore
      });

      const ctx = {
        tenant_id: TENANT_A
      };

      const result = await hook.retrieve(ctx, {
        workflowKeys: ['annual_fee'],
        query: 'What is the fee?'
      });

      // Deduplication: annual_fee from structured had score 1.0, mock chunk had 0.65
      assert.equal(result.count, 2);
      const feeItem = result.evidence.find(
        (e) => e.source_id === source.source_id && e.item_id === 'annual_fee'
      );
      assert.ok(feeItem);
      assert.equal(feeItem.score, 1.0);
    });
  });

  describe('Execution Flow 4: Attaches Evidence to Context for Downstream Guardian Checks', () => {
    it('enables checkMissingEvidence to pass when retrieval returns valid evidence', async () => {
      const source = createValidSource(TENANT_A, {
        source_id: 'kns_eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
        title: 'Billing Details'
      });

      structuredStore.upsertSource(TENANT_A, source);
      structuredStore.upsertFacts(TENANT_A, source.source_id, [
        { key: 'billing_rate', value: '$120/hr' }
      ]);

      const hook = createRetrieveHook({ structuredStore, chunkStore });
      const ctx = {
        tenant_id: TENANT_A,
        turn_hooks: []
      };

      await hook.retrieve(ctx, { workflowKeys: ['billing_rate'] });

      // Downstream Guardian checkMissingEvidence evaluates ctx
      const findings = checkMissingEvidence(ctx, 'Our billing rate is $120/hr.');
      assert.equal(findings.length, 0, 'Guardian checkMissingEvidence must pass cleanly');
    });
  });

  describe('Execution Flow 5: Formats References for Message Envelope Inclusion', () => {
    it('populates evidence_refs directly on ctx.message, ctx.envelope, and ctx.payload', async () => {
      const source = createValidSource(TENANT_A, {
        source_id: 'kns_ffffffff-ffff-4fff-8fff-ffffffffffff',
        title: 'Office Info'
      });

      structuredStore.upsertSource(TENANT_A, source);
      structuredStore.upsertFacts(TENANT_A, source.source_id, [
        { key: 'office_location', value: 'Dallas, TX' }
      ]);

      const hook = createRetrieveHook({ structuredStore, chunkStore });

      const ctx = {
        tenant_id: TENANT_A,
        message: {
          message_id: 'msg_98765',
          body: 'We are located in Dallas, TX'
        },
        envelope: {
          event_type: 'message.sent',
          payload: {
            text: 'We are located in Dallas, TX'
          }
        },
        payload: {
          outgoing: true
        }
      };

      const result = await hook.retrieve(ctx, { workflowKeys: ['office_location'] });

      const expectedRefs = [`${source.source_id}:office_location`];
      assert.deepEqual(result.evidence_refs, expectedRefs);
      assert.deepEqual(ctx.evidence_refs, expectedRefs);
      assert.deepEqual(ctx.message.evidence_refs, expectedRefs);
      assert.deepEqual(ctx.envelope.evidence_refs, expectedRefs);
      assert.deepEqual(ctx.envelope.payload.evidence_refs, expectedRefs);
      assert.deepEqual(ctx.payload.evidence_refs, expectedRefs);
    });
  });

  describe('Multi-Tenant Isolation & Error Handling', () => {
    it('prevents tenant cross-talk: tenant B cannot retrieve tenant A facts', async () => {
      const sourceA = createValidSource(TENANT_A, {
        source_id: 'kns_10101010-1010-4010-8010-101010101010',
        title: 'Alpha Private Secrets'
      });

      structuredStore.upsertSource(TENANT_A, sourceA);
      structuredStore.upsertFacts(TENANT_A, sourceA.source_id, [
        { key: 'alpha_secret', value: 'alpha_value_42' }
      ]);

      const hook = createRetrieveHook({ structuredStore, chunkStore });

      // Tenant B requests alpha_secret
      const ctxB = { tenant_id: TENANT_B };
      const resultB = await hook.retrieve(ctxB, { workflowKeys: ['alpha_secret'] });

      assert.equal(resultB.count, 0);
      assert.equal(resultB.evidence.length, 0);
      assert.deepEqual(resultB.evidence_refs, []);
    });

    it('throws VALIDATION_FAILED when context lacks tenant identifier', async () => {
      const hook = createRetrieveHook({ structuredStore, chunkStore });

      await assert.rejects(
        async () => {
          await hook.retrieve({});
        },
        /Tenant ID is required/
      );
    });

    it('handles empty query and workflowKeys cleanly without errors', async () => {
      const hook = createRetrieveHook({ structuredStore, chunkStore });
      const ctx = { tenant_id: TENANT_A };

      const result = await hook.retrieve(ctx, {});
      assert.equal(result.count, 0);
      assert.deepEqual(result.evidence, []);
      assert.deepEqual(result.evidence_refs, []);
      assert.equal(ctx.retrieval_invoked, true);
    });
  });
});
