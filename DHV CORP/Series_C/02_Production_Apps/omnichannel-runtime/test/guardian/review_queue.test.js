'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  createReviewQueue,
  VALID_DECISIONS,
  REVIEW_ITEM_TYPE,
  STATUS_PENDING,
  STATUS_RESOLVED
} = require('../../src/guardian/review_queue');

describe('Human Review Queue for HUMAN_REVIEW_REQUIRED (OMNI-GRD-019)', () => {
  it('exposes correct constants and valid decisions', () => {
    assert.equal(REVIEW_ITEM_TYPE, 'REVIEW');
    assert.equal(STATUS_PENDING, 'PENDING');
    assert.equal(STATUS_RESOLVED, 'RESOLVED');
    assert.deepEqual(VALID_DECISIONS, ['ACCEPT', 'CORRECT', 'ESCALATE']);
  });

  describe('Enqueue & Multi-Tenant Isolation', () => {
    it('enqueues a review item with HUMAN_REVIEW_REQUIRED findings and pending status', async () => {
      const queue = createReviewQueue({
        clock: () => '2026-10-02T12:00:00.000Z'
      });

      const findings = [
        {
          finding_id: 'fnd_11111111-1111-4111-8111-111111111111',
          check: 'negative_sentiment',
          severity: 'REVIEW',
          message: 'Repeated severe frustration'
        }
      ];

      const item = await queue.enqueue({
        tenantId: 'ten_tenant_a',
        conversationId: 'cnv_conv_1',
        findings,
        priority: 'HIGH',
        metadata: { channel: 'voice' }
      });

      assert.ok(item.item_id.startsWith('hnd_'));
      assert.equal(item.type, 'REVIEW');
      assert.equal(item.tenant_id, 'ten_tenant_a');
      assert.equal(item.conversation_id, 'cnv_conv_1');
      assert.equal(item.status, 'PENDING');
      assert.equal(item.priority, 'HIGH');
      assert.equal(item.created_at, '2026-10-02T12:00:00.000Z');
      assert.equal(item.findings.length, 1);
    });

    it('enforces tenant isolation: tenant B cannot inspect tenant A items', async () => {
      const queue = createReviewQueue();

      const itemA = await queue.enqueue({
        tenantId: 'ten_tenant_a',
        conversationId: 'cnv_conv_1',
        findings: []
      });

      // Tenant A can retrieve their item
      assert.ok(queue.getItem('ten_tenant_a', itemA.item_id) !== null);

      // Tenant B cannot retrieve Tenant A item
      assert.equal(queue.getItem('ten_tenant_b', itemA.item_id), null);

      // List pending separates tenants
      const listA = queue.listPending('ten_tenant_a');
      const listB = queue.listPending('ten_tenant_b');
      assert.equal(listA.length, 1);
      assert.equal(listB.length, 0);
    });

    it('rejects enqueue when required parameters are missing', async () => {
      const queue = createReviewQueue();
      await assert.rejects(
        () => queue.enqueue({ conversationId: 'cnv_1' }),
        /CONFIG_MISSING.*tenantId/
      );
      await assert.rejects(
        () => queue.enqueue({ tenantId: 'ten_1' }),
        /CONFIG_MISSING.*conversationId/
      );
    });
  });

  describe('Completion Actions Holding Gate (canExecuteCompletionActions)', () => {
    it('holds back completion actions when review item is pending, releases when resolved', async () => {
      const queue = createReviewQueue();
      const tenantCtx = { tenant_id: 'ten_claims' };
      const conversationId = 'cnv_claim_123';

      // Before enqueue: no unresolved items, completion allowed
      assert.equal(queue.canExecuteCompletionActions(tenantCtx, conversationId), true);
      assert.equal(queue.hasUnresolved(tenantCtx, conversationId), false);

      // Enqueue review item
      const item = await queue.enqueue({
        tenantId: 'ten_claims',
        conversationId,
        findings: [{ check: 'action_failures', severity: 'REVIEW' }]
      });

      // Pending review: holds back completion actions
      assert.equal(queue.hasUnresolved(tenantCtx, conversationId), true);
      assert.equal(queue.canExecuteCompletionActions(tenantCtx, conversationId), false);

      // Resolve item
      await queue.resolve(tenantCtx, item.item_id, {
        decision: 'ACCEPT',
        note: 'Supervisor verified coverage',
        reviewerId: 'usr_supervisor_9'
      });

      // After resolution: completion actions permitted
      assert.equal(queue.hasUnresolved(tenantCtx, conversationId), false);
      assert.equal(queue.canExecuteCompletionActions(tenantCtx, conversationId), true);
    });
  });

  describe('Item Resolution Workflow and Audit Trail', () => {
    it('resolves item with ACCEPT decision and writes audit record', async () => {
      const auditLogEntries = [];
      const queue = createReviewQueue({
        auditLog: (entry) => auditLogEntries.push(entry),
        clock: () => '2026-10-02T12:05:00.000Z'
      });

      const item = await queue.enqueue({
        tenantId: 'ten_auto',
        conversationId: 'cnv_77',
        findings: []
      });

      const resolved = await queue.resolve('ten_auto', item.item_id, {
        decision: 'ACCEPT',
        note: 'Approved for processing',
        reviewerId: 'usr_agent_1'
      });

      assert.equal(resolved.status, 'RESOLVED');
      assert.equal(resolved.resolved_at, '2026-10-02T12:05:00.000Z');
      assert.equal(resolved.resolution.decision, 'ACCEPT');
      assert.equal(resolved.resolution.note, 'Approved for processing');
      assert.equal(resolved.resolution.reviewer_id, 'usr_agent_1');

      // Verify audit log
      const resolveAudit = auditLogEntries.find(
        (e) => e.event_type === 'guardian.review.resolved'
      );
      assert.ok(resolveAudit);
      assert.equal(resolveAudit.decision, 'ACCEPT');
      assert.equal(resolveAudit.reviewer_id, 'usr_agent_1');
      assert.equal(resolveAudit.item_id, item.item_id);
    });

    it('resolves item with CORRECT and ESCALATE decisions', async () => {
      const queue = createReviewQueue();

      const item1 = await queue.enqueue({
        tenantId: 'ten_trades',
        conversationId: 'cnv_101',
        findings: []
      });
      const resolved1 = await queue.resolve('ten_trades', item1.item_id, {
        decision: 'CORRECT',
        note: 'Updated appointment address manually'
      });
      assert.equal(resolved1.resolution.decision, 'CORRECT');

      const item2 = await queue.enqueue({
        tenantId: 'ten_trades',
        conversationId: 'cnv_102',
        findings: []
      });
      const resolved2 = await queue.resolve('ten_trades', item2.item_id, {
        decision: 'ESCALATE',
        note: 'Requires senior adjuster review'
      });
      assert.equal(resolved2.resolution.decision, 'ESCALATE');
    });

    it('rejects invalid decision strings', async () => {
      const queue = createReviewQueue();
      const item = await queue.enqueue({
        tenantId: 'ten_trades',
        conversationId: 'cnv_202',
        findings: []
      });

      await assert.rejects(
        () => queue.resolve('ten_trades', item.item_id, { decision: 'INVALID' }),
        /INVALID_DECISION/
      );
    });

    it('rejects resolution attempt from mismatched tenant', async () => {
      const queue = createReviewQueue();
      const item = await queue.enqueue({
        tenantId: 'ten_tenant_a',
        conversationId: 'cnv_303',
        findings: []
      });

      await assert.rejects(
        () => queue.resolve('ten_tenant_b', item.item_id, { decision: 'ACCEPT' }),
        /NOT_FOUND/
      );
    });
  });

  describe('External Handoff Queue Adapter Integration', () => {
    it('forwards review items to external handoff queue if provided', async () => {
      const forwarded = [];
      const handoffMock = {
        enqueue: async (item) => forwarded.push(item)
      };

      const queue = createReviewQueue({
        handoffQueue: handoffMock
      });

      const item = await queue.enqueue({
        tenantId: 'ten_integrations',
        conversationId: 'cnv_404',
        findings: [{ check: 'disposition', severity: 'REVIEW' }]
      });

      assert.equal(forwarded.length, 1);
      assert.equal(forwarded[0].item_id, item.item_id);
      assert.equal(forwarded[0].type, 'REVIEW');
    });
  });
});
