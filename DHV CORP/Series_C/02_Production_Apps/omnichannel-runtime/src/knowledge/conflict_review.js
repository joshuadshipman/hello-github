'use strict';

const { newId } = require('../contracts/ids');
const { createReviewQueue } = require('../guardian/review_queue');
const { DECISIONS, getUnableToVerifyText } = require('./answer_policy');

const CONFLICT_REVIEW_TYPE = 'KNOWLEDGE_CONFLICT';

// Module-level default review queue instance
const defaultQueue = createReviewQueue();

/**
 * Normalizes and extracts conflicting candidates with source versions and values.
 *
 * @param {object} [conflict] - Conflict descriptor
 * @param {Array<object>} [candidatesInput] - Explicit candidates list
 * @returns {Array<object>} Normalized candidates
 */
function extractConflictingCandidates(conflict, candidatesInput) {
  const rawList = Array.isArray(candidatesInput)
    ? candidatesInput
    : Array.isArray(conflict?.candidates)
    ? conflict.candidates
    : Array.isArray(conflict?.allCandidates)
    ? conflict.allCandidates
    : [];

  return rawList.map((c) => {
    if (!c || typeof c !== 'object') {
      return {
        source_id: null,
        source_version: 1,
        value: c
      };
    }

    const sourceId = c.source_id || c.source?.source_id || c.source?.id || null;
    const sourceVersion =
      c.source_version !== undefined
        ? c.source_version
        : c.source?.version !== undefined
        ? c.source.version
        : c.version !== undefined
        ? c.version
        : 1;

    let value = null;
    if (c.value !== undefined) {
      value = c.value;
    } else if (c.fact && c.fact.value !== undefined) {
      value = c.fact.value;
    } else if (c.quote !== undefined) {
      value = c.quote;
    } else if (c.text !== undefined) {
      value = c.text;
    } else {
      value = c;
    }

    const item = {
      source_id: sourceId,
      source_version: sourceVersion,
      value
    };

    if (c.key !== undefined) {
      item.key = c.key;
    } else if (c.fact?.key !== undefined) {
      item.key = c.fact.key;
    }

    if (c.priority !== undefined) {
      item.priority = c.priority;
    } else if (c.source?.priority !== undefined) {
      item.priority = c.source.priority;
    }

    return item;
  });
}

/**
 * Extracts normalized tenant identifier.
 *
 * @param {string | object} tenantCtx
 * @param {string} [tenantId]
 * @returns {string}
 */
function extractTenantId(tenantCtx, tenantId) {
  if (typeof tenantId === 'string' && tenantId.trim() !== '') {
    return tenantId.trim();
  }
  if (!tenantCtx) return '';
  if (typeof tenantCtx === 'string') return tenantCtx.trim();
  return tenantCtx.tenant_id || tenantCtx.tenantId || '';
}

/**
 * Routes an unresolved knowledge conflict or NEEDS_HUMAN condition to human review.
 * Creates and enqueues a KNOWLEDGE_CONFLICT review item in the human review queue,
 * while returning a sanitized, fixed UNABLE_TO_VERIFY response to the caller.
 *
 * Invariant: Never exposes internal conflict details, internal source metadata,
 * or system errors to caller.
 *
 * @param {object} params
 * @param {string | object} [params.tenantCtx] - Tenant context or ID
 * @param {string} [params.tenantId] - Direct tenant ID
 * @param {string} [params.conversationId] - Conversation ID
 * @param {object} [params.conflict] - Conflict report or decision object
 * @param {object} [params.decision] - Answer policy decision object
 * @param {Array<object>} [params.candidates] - Optional candidate overrides
 * @param {string} [params.query] - Customer query or fact key
 * @param {string} [params.key] - Optional fact key
 * @param {string} [params.language='en'] - Language code ('en' | 'es')
 * @param {object} [params.reviewQueue] - Optional review queue adapter
 * @param {string} [params.priority='HIGH'] - Queue priority
 * @param {object} [params.metadata={}] - Additional audit metadata
 * @param {object} [options={}] - Secondary options
 * @returns {Promise<{
 *   decision: 'UNABLE_TO_VERIFY',
 *   text: string,
 *   review_item_id: string,
 *   reviewItemId: string,
 *   queued: boolean
 * }>}
 */
async function routeConflictToReview(params = {}, options = {}) {
  const tenant = extractTenantId(params.tenantCtx, params.tenantId || options.tenantId);
  if (!tenant) {
    throw new Error('CONFIG_MISSING: tenantId or tenantCtx is required to route conflict');
  }

  const convId =
    params.conversationId ||
    params.tenantCtx?.conversation_id ||
    params.tenantCtx?.conversationId ||
    options.conversationId ||
    newId('cnv');

  const conflictObj =
    params.conflict ||
    params.decision?.conflict ||
    (params.decision?.hasConflict ? params.decision : null) ||
    {};

  const queryStr =
    params.query !== undefined && params.query !== null && String(params.query).trim() !== ''
      ? String(params.query).trim()
      : conflictObj.query || conflictObj.key || params.key || '';

  const candidates = extractConflictingCandidates(conflictObj, params.candidates);

  const queue = params.reviewQueue || options.reviewQueue || defaultQueue;

  const finding = {
    finding_id: newId('fnd'),
    check: 'knowledge_conflict',
    severity: 'REVIEW',
    message: `Unresolved knowledge conflict detected for query: "${queryStr}"`,
    metadata: {
      conflictType: conflictObj.conflictType || 'STRUCTURED',
      candidateCount: candidates.length
    }
  };

  let enqueuedItem = null;
  const priority = params.priority || options.priority || 'HIGH';
  const customMeta = {
    ...(params.metadata || {}),
    ...(options.metadata || {}),
    conflictType: conflictObj.conflictType || 'STRUCTURED',
    key: conflictObj.key || params.key || null
  };

  if (typeof queue.enqueue === 'function') {
    enqueuedItem = await queue.enqueue({
      tenantId: tenant,
      conversationId: convId,
      findings: [finding],
      priority,
      metadata: customMeta,
      type: CONFLICT_REVIEW_TYPE,
      query: queryStr,
      candidates
    });
  } else if (typeof queue.push === 'function') {
    const rawItem = {
      item_id: newId('hnd'),
      type: CONFLICT_REVIEW_TYPE,
      tenant_id: tenant,
      conversation_id: convId,
      findings: [finding],
      priority,
      query: queryStr,
      candidates,
      metadata: customMeta,
      status: 'PENDING',
      created_at: new Date().toISOString()
    };
    await queue.push(rawItem);
    enqueuedItem = rawItem;
  }

  const lang = params.language || options.language || 'en';
  const text = getUnableToVerifyText(lang);
  const reviewItemId = enqueuedItem ? enqueuedItem.item_id : null;

  return {
    decision: DECISIONS.UNABLE_TO_VERIFY,
    text,
    review_item_id: reviewItemId,
    reviewItemId,
    queued: true
  };
}

module.exports = {
  CONFLICT_REVIEW_TYPE,
  routeConflictToReview,
  extractConflictingCandidates
};
