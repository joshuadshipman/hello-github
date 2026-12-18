'use strict';

const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { assertValid } = require('../contracts/validate');

/**
 * Extracts a normalized tenant identifier from execution context or string.
 *
 * @param {object | string} ctx
 * @returns {string} Normalized tenantId
 */
function extractTenantId(ctx) {
  if (typeof ctx === 'string' && ctx.trim() !== '') {
    return ctx.trim();
  }
  if (ctx && typeof ctx === 'object' && !Array.isArray(ctx)) {
    const id = ctx.tenant_id
      || ctx.tenantId
      || (ctx.tenant && (ctx.tenant.tenant_id || ctx.tenant.id));
    if (typeof id === 'string' && id.trim() !== '') {
      return id.trim();
    }
  }
  throw new OmniError(
    ERROR_CODES.VALIDATION_FAILED,
    'Tenant ID is required on context for retrieval hook',
    { ctxType: ctx === null ? 'null' : Array.isArray(ctx) ? 'array' : typeof ctx }
  );
}

/**
 * Formats standardized evidence reference identifiers for message envelope inclusion.
 * Conforms to message.schema.json evidence_refs array requirements.
 *
 * @param {Array<object | string>} [evidence=[]]
 * @returns {Array<string>} Unique string references
 */
function formatEvidenceRefs(evidence = []) {
  if (!Array.isArray(evidence) || evidence.length === 0) {
    return [];
  }

  const refs = [];
  const seen = new Set();

  for (const item of evidence) {
    if (!item) continue;

    let ref = null;
    if (typeof item === 'string') {
      const s = item.trim();
      if (s) ref = s;
    } else if (typeof item === 'object') {
      const candidateRef = item.ref || item.reference;
      if (candidateRef != null && String(candidateRef).trim() !== '') {
        ref = String(candidateRef).trim();
      } else {
        const sId = item.source_id != null ? String(item.source_id).trim() : '';
        const iId = item.item_id != null ? String(item.item_id).trim() : '';
        if (sId && iId) {
          ref = `${sId}:${iId}`;
        } else if (sId) {
          ref = sId;
        } else if (iId) {
          ref = iId;
        }
      }
    }

    if (ref && !seen.has(ref)) {
      seen.add(ref);
      refs.push(ref);
    }
  }

  return refs;
}

/**
 * Enriches a message payload or envelope with formatted evidence references.
 *
 * @param {object} payload - Outgoing message or envelope payload
 * @param {Array<object | string>} evidence - Retrieval evidence records
 * @returns {object} Updated payload
 */
function enrichMessagePayload(payload, evidence) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return payload;
  }
  const evidenceRefs = formatEvidenceRefs(evidence);
  let mergedRefs = evidenceRefs;
  if (Array.isArray(payload.evidence_refs) && payload.evidence_refs.length > 0) {
    mergedRefs = formatEvidenceRefs([...payload.evidence_refs, ...evidenceRefs]);
  }
  return {
    ...payload,
    evidence_refs: mergedRefs
  };
}

/**
 * Normalizes an evidence record, ensuring quote lengths and schema compliance.
 *
 * @param {object} record
 * @returns {object | null} Validated retrieval_evidence record
 */
function normalizeEvidenceRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return null;
  }

  let quote = '';
  if (typeof record.quote === 'string') {
    quote = record.quote;
  } else if (record.quote != null) {
    quote = String(record.quote);
  }
  if (quote.length > 300) {
    quote = quote.slice(0, 300);
  }

  const rawVer = Number(record.source_version);
  const source_version = Number.isInteger(rawVer) && rawVer >= 1 ? rawVer : 1;

  let item_id = null;
  if (typeof record.item_id === 'string') {
    const trimmed = record.item_id.trim();
    item_id = trimmed !== '' ? trimmed : null;
  } else if (record.item_id != null && typeof record.item_id !== 'object') {
    item_id = String(record.item_id).trim() || null;
  }

  let score = 1.0;
  if (typeof record.score === 'number' && Number.isFinite(record.score)) {
    score = Math.min(1.0, Math.max(0.0, Number(record.score.toFixed(4))));
  }

  let retrieved_at = new Date().toISOString();
  if (typeof record.retrieved_at === 'string' && !Number.isNaN(Date.parse(record.retrieved_at))) {
    retrieved_at = new Date(record.retrieved_at).toISOString();
  } else if (record.retrieved_at instanceof Date && !Number.isNaN(record.retrieved_at.getTime())) {
    retrieved_at = record.retrieved_at.toISOString();
  }

  const normalized = {
    source_id: typeof record.source_id === 'string' ? record.source_id.trim() : record.source_id,
    source_version,
    item_id,
    score,
    quote,
    retrieved_at
  };

  assertValid('retrieval_evidence', normalized);
  return normalized;
}

/**
 * Creates an orchestrator retrieval hook implementation that wires structured
 * and chunk knowledge lookups into the runtime workflow loop.
 *
 * Execution flow:
 * 1. Structured lookup by workflow-declared keys first (structuredStore.getFacts(ctx.tenant_id, key)).
 * 2. Unstructured chunk search second (chunkStore.search(ctx.tenant_id, query, { k: 5, audience })).
 * 3. Merges and formats findings into standardized retrieval_evidence records.
 * 4. Attaches evidence to context (ctx.knowledge_evidence = evidence) for downstream Guardian checks.
 * 5. Formats references for message envelope inclusion (message.sent payload evidence_refs).
 *
 * @param {object} [options={}]
 * @param {object} [options.structuredStore] - Multi-tenant structured knowledge store
 * @param {object} [options.chunkStore] - Multi-tenant unstructured chunk store
 * @param {object} [options.config={}] - Optional default configuration overrides
 * @returns {Function & { retrieve: Function, formatEvidenceRefs: Function, enrichMessagePayload: Function }}
 */
function createRetrieveHook(options = {}) {
  const opts = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
  const { structuredStore = null, chunkStore = null, config = {} } = opts;
  const safeConfig = config && typeof config === 'object' && !Array.isArray(config) ? config : {};

  const defaultK = typeof safeConfig.k === 'number' && safeConfig.k > 0
    ? Math.floor(safeConfig.k)
    : 5;
  const defaultAudience = typeof safeConfig.defaultAudience === 'string' && safeConfig.defaultAudience.trim() !== ''
    ? safeConfig.defaultAudience.trim()
    : 'PUBLIC';

  /**
   * Orchestrator hook implementation.
   *
   * @param {object} ctx - Orchestrator conversation turn context
   * @param {object} [params={}] - Retrieval parameters
   * @param {string} [params.query] - Natural language search query
   * @param {Array<string>} [params.workflowKeys=[]] - Workflow-declared fact keys
   * @param {'PUBLIC' | 'VERIFIED_CUSTOMER' | 'INTERNAL'} [params.audience='PUBLIC']
   * @returns {Promise<{
   *   evidence: Array<object>,
   *   evidence_refs: Array<string>,
   *   structured: Array<object>,
   *   unstructured: Array<object>,
   *   count: number
   * }>}
   */
  async function retrieve(rawCtx, params = {}) {
    let ctx = rawCtx;
    if (typeof ctx === 'string') {
      if (ctx.trim() === '') {
        throw new OmniError(
          ERROR_CODES.VALIDATION_FAILED,
          'Tenant ID string cannot be empty',
          { ctxType: 'string' }
        );
      }
      ctx = { tenant_id: ctx.trim() };
    } else if (!ctx || typeof ctx !== 'object' || Array.isArray(ctx)) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Context object is required for orchestrator retrieve hook',
        { ctxType: ctx === null ? 'null' : Array.isArray(ctx) ? 'array' : typeof ctx }
      );
    }

    const safeParams = params && typeof params === 'object' && !Array.isArray(params) ? params : {};
    const tenantId = extractTenantId(ctx);
    const audience = (typeof safeParams.audience === 'string' && safeParams.audience.trim())
      || (typeof ctx.audience === 'string' && ctx.audience.trim())
      || defaultAudience;

    let query = '';
    if (typeof safeParams.query === 'string') {
      query = safeParams.query.trim();
    } else if (typeof ctx.query === 'string') {
      query = ctx.query.trim();
    } else if (safeParams.query != null && typeof safeParams.query !== 'object') {
      query = String(safeParams.query).trim();
    } else if (ctx.query != null && typeof ctx.query !== 'object') {
      query = String(ctx.query).trim();
    }

    const rawKeys = safeParams.workflowKeys
      || safeParams.workflow_keys
      || ctx.workflow_keys
      || ctx.workflowKeys
      || [];
    const keyList = Array.isArray(rawKeys) ? rawKeys : [rawKeys];
    const workflowKeys = Array.from(new Set(
      keyList
        .filter((k) => typeof k === 'string' || typeof k === 'number')
        .map((k) => String(k).trim())
        .filter((k) => k.length > 0)
    ));

    const structuredEvidence = [];
    const unstructuredEvidence = [];

    // 1. Structured lookup by workflow-declared keys first
    if (structuredStore && workflowKeys.length > 0) {
      for (const normalizedKey of workflowKeys) {
        try {
          let res = null;
          if (typeof structuredStore.getFacts === 'function') {
            res = await structuredStore.getFacts(tenantId, normalizedKey, {
              audience,
              at: ctx.at
            });
          } else if (typeof structuredStore.getFact === 'function') {
            res = await structuredStore.getFact(tenantId, normalizedKey, {
              audience,
              at: ctx.at
            });
          }

          if (Array.isArray(res)) {
            for (const item of res) {
              if (!item) continue;
              try {
                if (item.evidence) {
                  const norm = normalizeEvidenceRecord(item.evidence);
                  if (norm) structuredEvidence.push(norm);
                } else if (item.source_id && item.quote) {
                  const norm = normalizeEvidenceRecord(item);
                  if (norm) structuredEvidence.push(norm);
                }
              } catch (itemErr) {
                if (safeConfig.strict) throw itemErr;
              }
            }
          } else if (res?.evidence) {
            try {
              const norm = normalizeEvidenceRecord(res.evidence);
              if (norm) structuredEvidence.push(norm);
            } catch (resErr) {
              if (safeConfig.strict) throw resErr;
            }
          }
        } catch (storeErr) {
          if (safeConfig.strict) throw storeErr;
        }
      }
    }

    // 2. Unstructured chunk search second
    if (chunkStore && query.length > 0) {
      const kVal = typeof safeParams.k === 'number' && safeParams.k > 0
        ? Math.floor(safeParams.k)
        : defaultK;
      const searchOptions = {
        k: kVal,
        audience,
        at: ctx.at
      };

      try {
        const chunkResults = await chunkStore.search(tenantId, query, searchOptions);
        if (Array.isArray(chunkResults)) {
          for (const item of chunkResults) {
            if (!item) continue;
            try {
              const norm = normalizeEvidenceRecord(item);
              if (norm) {
                unstructuredEvidence.push(norm);
              }
            } catch (chunkErr) {
              if (safeConfig.strict) throw chunkErr;
            }
          }
        }
      } catch (searchErr) {
        if (safeConfig.strict) throw searchErr;
      }
    }

    // 3. Merges and formats findings into standardized retrieval_evidence records
    const mergedEvidence = [];
    const evidenceKeyMap = new Map();

    const allCandidates = [...structuredEvidence, ...unstructuredEvidence];
    for (const item of allCandidates) {
      const dedupeKey = `${item.source_id}:${item.item_id || ''}`;
      if (evidenceKeyMap.has(dedupeKey)) {
        const existing = evidenceKeyMap.get(dedupeKey);
        if (item.score > existing.score) {
          existing.score = item.score;
          existing.quote = item.quote;
          existing.retrieved_at = item.retrieved_at;
          existing.source_version = item.source_version;
        }
      } else {
        const clone = { ...item };
        evidenceKeyMap.set(dedupeKey, clone);
        mergedEvidence.push(clone);
      }
    }

    // 4. Attaches evidence to context for downstream Guardian checks
    ctx.knowledge_evidence = mergedEvidence;

    if (!Array.isArray(ctx.evidence)) {
      ctx.evidence = [];
    }
    // Append newly retrieved evidence to ctx.evidence avoiding exact duplicates
    for (const item of mergedEvidence) {
      const alreadyInEvidence = ctx.evidence.some(
        (e) => e && e.source_id === item.source_id && e.item_id === item.item_id
      );
      if (!alreadyInEvidence) {
        ctx.evidence.push(item);
      }
    }

    ctx.retrieval_invoked = true;
    if (Array.isArray(ctx.turn_hooks) && !ctx.turn_hooks.includes('retrieve')) {
      ctx.turn_hooks.push('retrieve');
    }
    if (ctx.hooks_called && typeof ctx.hooks_called === 'object' && !Array.isArray(ctx.hooks_called)) {
      ctx.hooks_called.retrieve = true;
    }

    // 5. Formats references for message envelope inclusion (message.sent payload evidence_refs)
    const evidenceRefs = formatEvidenceRefs(mergedEvidence);
    ctx.evidence_refs = evidenceRefs;

    if (ctx.message && typeof ctx.message === 'object' && !Array.isArray(ctx.message)) {
      ctx.message.evidence_refs = evidenceRefs;
    }
    if (ctx.envelope && typeof ctx.envelope === 'object' && !Array.isArray(ctx.envelope)) {
      ctx.envelope.evidence_refs = evidenceRefs;
      if (ctx.envelope.payload && typeof ctx.envelope.payload === 'object' && !Array.isArray(ctx.envelope.payload)) {
        ctx.envelope.payload.evidence_refs = evidenceRefs;
      }
    }
    if (ctx.payload && typeof ctx.payload === 'object' && !Array.isArray(ctx.payload)) {
      ctx.payload.evidence_refs = evidenceRefs;
    }

    return {
      evidence: mergedEvidence,
      evidence_refs: evidenceRefs,
      structured: structuredEvidence,
      unstructured: unstructuredEvidence,
      count: mergedEvidence.length
    };
  }

  // Hook exports for orchestrator registration
  retrieve.retrieve = retrieve;
  retrieve.formatEvidenceRefs = formatEvidenceRefs;
  retrieve.enrichMessagePayload = enrichMessagePayload;

  return retrieve;
}

module.exports = {
  createRetrieveHook,
  formatEvidenceRefs,
  enrichMessagePayload,
  normalizeEvidenceRecord
};
