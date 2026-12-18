'use strict';

const { newId } = require('../contracts/ids');

const VALID_DECISIONS = Object.freeze(['ACCEPT', 'CORRECT', 'ESCALATE']);
const REVIEW_ITEM_TYPE = 'REVIEW';

const STATUS_PENDING = 'PENDING';
const STATUS_RESOLVED = 'RESOLVED';

/**
 * Creates and initializes a Human Review Queue instance for managing HUMAN_REVIEW_REQUIRED items.
 *
 * @param {object} [options={}]
 * @param {object} [options.handoffQueue] - Optional external handoff queue adapter
 * @param {object | Function} [options.auditLog] - Optional audit logger
 * @param {Function} [options.clock] - Optional deterministic clock provider
 * @param {Function} [options.idGenerator] - Optional ID generator
 * @returns {object} Human Review Queue service
 */
function createReviewQueue(options = {}) {
  const handoffQueue = options.handoffQueue || null;
  const clock = typeof options.clock === 'function' ? options.clock : () => new Date().toISOString();
  const generateId =
    typeof options.idGenerator === 'function' ? options.idGenerator : () => newId('hnd');

  const items = new Map();
  const auditRecords = [];

  /**
   * Helper to normalize tenant ID from string or context object.
   * @param {string | object} tenantCtx
   * @returns {string}
   */
  function extractTenantId(tenantCtx) {
    if (!tenantCtx) return '';
    if (typeof tenantCtx === 'string') return tenantCtx;
    return tenantCtx.tenant_id || tenantCtx.tenantId || '';
  }

  /**
   * Records an audit entry to the injected auditLog or internal log.
   * @param {object} entry
   */
  async function recordAudit(entry) {
    auditRecords.push(entry);

    if (options.auditLog) {
      if (typeof options.auditLog === 'function') {
        await options.auditLog(entry);
      } else if (typeof options.auditLog.record === 'function') {
        await options.auditLog.record(entry);
      } else if (typeof options.auditLog.log === 'function') {
        await options.auditLog.log(entry);
      } else if (typeof options.auditLog.append === 'function') {
        await options.auditLog.append(entry);
      }
    }
  }

  return {
    /**
     * Enqueues a new item requiring human review.
     *
     * @param {object} params
     * @param {string} params.tenantId
     * @param {string} params.conversationId
     * @param {Array<object>} params.findings
     * @param {string} [params.priority='NORMAL']
     * @param {object} [params.metadata={}]
     * @returns {Promise<object>} Enqueued review item
     */
    async enqueue({
      tenantId,
      conversationId,
      findings = [],
      priority = 'NORMAL',
      metadata = {},
      type = REVIEW_ITEM_TYPE,
      query = null,
      candidates = null
    }) {
      if (!tenantId) {
        throw new Error('CONFIG_MISSING: tenantId is required to enqueue review item');
      }
      if (!conversationId) {
        throw new Error('CONFIG_MISSING: conversationId is required to enqueue review item');
      }

      const itemId = generateId();
      const createdAt = clock();

      const item = {
        item_id: itemId,
        type: type || REVIEW_ITEM_TYPE,
        tenant_id: tenantId,
        conversation_id: conversationId,
        findings: Array.isArray(findings) ? findings : [],
        priority,
        metadata: { ...metadata },
        ...(query !== null && query !== undefined ? { query } : {}),
        ...(Array.isArray(candidates) ? { candidates } : {}),
        status: STATUS_PENDING,
        created_at: createdAt,
        resolved_at: null,
        resolution: null
      };

      items.set(itemId, item);

      // If external handoff queue is supplied, forward the review item
      if (handoffQueue) {
        if (typeof handoffQueue.enqueue === 'function') {
          await handoffQueue.enqueue(item);
        } else if (typeof handoffQueue.push === 'function') {
          await handoffQueue.push(item);
        }
      }

      await recordAudit({
        audit_id: newId('aud'),
        event_type: 'guardian.review.enqueued',
        tenant_id: tenantId,
        conversation_id: conversationId,
        item_id: itemId,
        findings_count: item.findings.length,
        timestamp: createdAt
      });

      return { ...item };
    },

    /**
     * Resolves a pending review item with a human decision.
     *
     * @param {string | object} tenantCtx
     * @param {string} itemId
     * @param {object} resolution
     * @param {string} resolution.decision - 'ACCEPT' | 'CORRECT' | 'ESCALATE'
     * @param {string} [resolution.note='']
     * @param {string} [resolution.reviewerId='']
     * @returns {Promise<object>} Resolved item
     */
    async resolve(tenantCtx, itemId, { decision, note = '', reviewerId = '' }) {
      const tenantId = extractTenantId(tenantCtx);
      if (!tenantId) {
        throw new Error('PERMISSION_DENIED: Tenant context required');
      }

      const item = items.get(itemId);
      if (!item || item.tenant_id !== tenantId) {
        throw new Error(`NOT_FOUND: Review item ${itemId} not found for tenant`);
      }

      if (!VALID_DECISIONS.includes(decision)) {
        throw new Error(
          `INVALID_DECISION: Decision "${decision}" must be one of: ${VALID_DECISIONS.join(', ')}`
        );
      }

      const resolvedAt = clock();
      item.status = STATUS_RESOLVED;
      item.resolved_at = resolvedAt;
      item.resolution = {
        decision,
        note,
        reviewer_id: reviewerId || null,
        resolved_at: resolvedAt
      };

      await recordAudit({
        audit_id: newId('aud'),
        event_type: 'guardian.review.resolved',
        tenant_id: tenantId,
        conversation_id: item.conversation_id,
        item_id: itemId,
        decision,
        note,
        reviewer_id: reviewerId || null,
        timestamp: resolvedAt
      });

      return { ...item };
    },

    /**
     * Retrieves an item by ID enforcing tenant isolation.
     * @param {string | object} tenantCtx
     * @param {string} itemId
     * @returns {object | null}
     */
    getItem(tenantCtx, itemId) {
      const tenantId = extractTenantId(tenantCtx);
      const item = items.get(itemId);
      if (!item || item.tenant_id !== tenantId) {
        return null;
      }
      return { ...item };
    },

    /**
     * Lists all pending review items for a tenant.
     * @param {string | object} tenantCtx
     * @returns {Array<object>}
     */
    listPending(tenantCtx) {
      const tenantId = extractTenantId(tenantCtx);
      const results = [];
      for (const item of items.values()) {
        if (item.tenant_id === tenantId && item.status === STATUS_PENDING) {
          results.push({ ...item });
        }
      }
      return results;
    },

    /**
     * Checks if a conversation has any pending unresolved review items.
     * @param {string | object} tenantCtx
     * @param {string} conversationId
     * @returns {boolean}
     */
    hasUnresolved(tenantCtx, conversationId) {
      const tenantId = extractTenantId(tenantCtx);
      for (const item of items.values()) {
        if (
          item.tenant_id === tenantId &&
          item.conversation_id === conversationId &&
          item.status === STATUS_PENDING
        ) {
          return true;
        }
      }
      return false;
    },

    /**
     * Determines whether completion actions may execute for a conversation.
     * Held back (returns false) if any review item remains unresolved.
     *
     * @param {string | object} tenantCtx
     * @param {string} conversationId
     * @returns {boolean}
     */
    canExecuteCompletionActions(tenantCtx, conversationId) {
      return !this.hasUnresolved(tenantCtx, conversationId);
    },

    /**
     * Returns internal audit records snapshot (for auditing and verification).
     * @returns {Array<object>}
     */
    getAuditRecords() {
      return [...auditRecords];
    }
  };
}

module.exports = {
  createReviewQueue,
  VALID_DECISIONS,
  REVIEW_ITEM_TYPE,
  STATUS_PENDING,
  STATUS_RESOLVED
};
