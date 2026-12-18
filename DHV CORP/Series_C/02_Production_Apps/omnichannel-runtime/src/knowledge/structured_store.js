'use strict';

const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { systemClock } = require('../contracts/clock');
const { assertValid } = require('../contracts/validate');
const { isSourceEligible } = require('./eligibility');

/**
 * Extracts normalized tenantId string from tenant context.
 * Accepts string or object with tenantId or tenant_id.
 * @param {string | { tenantId?: string, tenant_id?: string }} tenantCtx
 * @returns {string}
 */
function extractTenantId(tenantCtx) {
  if (typeof tenantCtx === 'string' && tenantCtx.trim() !== '') {
    return tenantCtx.trim();
  }
  if (tenantCtx && typeof tenantCtx === 'object') {
    const id = tenantCtx.tenantId || tenantCtx.tenant_id;
    if (typeof id === 'string' && id.trim() !== '') {
      return id.trim();
    }
  }
  throw new OmniError(
    ERROR_CODES.VALIDATION_FAILED,
    'Invalid tenant context: tenantId must be a non-empty string',
    { tenantCtx }
  );
}

/**
 * Multi-tenant structured knowledge fact store.
 */
class StructuredKnowledgeStore {
  /**
   * @param {object} [options={}]
   * @param {{ now: () => Date, iso: () => string }} [options.clock=systemClock]
   */
  constructor({ clock = systemClock } = {}) {
    this._clock = clock;
    /**
     * Map<tenantId, {
     *   sources: Map<source_id, { source: object, version: number }>,
     *   facts: Map<key, { key: string, value: any, source_id: string, source_version: number }>
     * }>
     */
    this._tenants = new Map();
  }

  /**
   * Gets or initializes storage bucket for a tenant.
   * @private
   * @param {string} tenantId
   * @returns {{ sources: Map<string, object>, facts: Map<string, object> }}
   */
  _getBucket(tenantId) {
    if (!this._tenants.has(tenantId)) {
      this._tenants.set(tenantId, {
        sources: new Map(),
        facts: new Map()
      });
    }
    return this._tenants.get(tenantId);
  }

  /**
   * Upserts a knowledge source for a tenant.
   * Validates schema; if source exists, increments version number.
   * @param {string | object} tenantCtx
   * @param {object} source
   * @returns {object} Updated source object
   */
  upsertSource(tenantCtx, source) {
    const tenantId = extractTenantId(tenantCtx);

    if (!source || typeof source !== 'object') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Source must be a non-null object'
      );
    }

    if (source.tenant_id !== tenantId) {
      throw new OmniError(
        ERROR_CODES.TENANT_SCOPE_VIOLATION,
        `Source tenant_id "${source.tenant_id}" does not match context tenantId "${tenantId}"`,
        { sourceTenantId: source.tenant_id, contextTenantId: tenantId }
      );
    }

    const bucket = this._getBucket(tenantId);
    const existing = bucket.sources.get(source.source_id);

    let targetVersion = source.version;
    if (existing) {
      targetVersion = Math.max(existing.version + 1, (source.version || 0) + 1);
    }

    const candidate = {
      ...source,
      version: targetVersion
    };

    assertValid('knowledge_source', candidate);

    bucket.sources.set(candidate.source_id, {
      source: candidate,
      version: targetVersion
    });

    return candidate;
  }

  /**
   * Associates facts with a knowledge source and its current version.
   * @param {string | object} tenantCtx
   * @param {string} sourceId
   * @param {Array<{ key: string, value: any }>} factsArray
   * @returns {Array<object>} Stored fact records
   */
  upsertFacts(tenantCtx, sourceId, factsArray) {
    const tenantId = extractTenantId(tenantCtx);

    if (typeof sourceId !== 'string' || sourceId.trim() === '') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'sourceId must be a non-empty string'
      );
    }

    if (!Array.isArray(factsArray)) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'factsArray must be an array of fact objects'
      );
    }

    const bucket = this._getBucket(tenantId);
    const sourceRecord = bucket.sources.get(sourceId);

    if (!sourceRecord) {
      throw new OmniError(
        ERROR_CODES.NOT_FOUND,
        `Knowledge source "${sourceId}" not found for tenant "${tenantId}"`,
        { tenantId, sourceId }
      );
    }

    const currentVersion = sourceRecord.version;
    const stored = [];

    for (const item of factsArray) {
      if (!item || typeof item !== 'object' || typeof item.key !== 'string' || item.key.trim() === '') {
        throw new OmniError(
          ERROR_CODES.VALIDATION_FAILED,
          'Each fact must be an object with a non-empty string "key"',
          { fact: item }
        );
      }

      const factRecord = {
        key: item.key.trim(),
        value: item.value,
        source_id: sourceId,
        source_version: currentVersion
      };

      if (!bucket.facts.has(factRecord.key)) {
        bucket.facts.set(factRecord.key, new Map());
      }
      bucket.facts.get(factRecord.key).set(sourceId, factRecord);
      stored.push(factRecord);
    }

    return stored;
  }

  /**
   * Retrieves a fact, checking active status, lifecycle dates, and audience access permissions.
   * Returns value and evidence conforming to retrieval_evidence.schema.json, or null if unauthorized/not found.
   * Prioritizes facts from higher priority sources.
   * @param {string | object} tenantCtx
   * @param {string} key
   * @param {object} [options={}]
   * @param {'PUBLIC' | 'VERIFIED_CUSTOMER' | 'INTERNAL'} [options.audience='PUBLIC']
   * @param {Date | string} [options.at]
   * @returns {{ value: any, evidence: object } | null}
   */
  getFact(tenantCtx, key, { audience = 'PUBLIC', at } = {}) {
    const tenantId = extractTenantId(tenantCtx);

    if (typeof key !== 'string' || key.trim() === '') {
      return null;
    }

    const bucket = this._getBucket(tenantId);
    const factsBySource = bucket.facts.get(key.trim());

    if (!factsBySource || factsBySource.size === 0) {
      return null;
    }

    const queryDate = at ? (at instanceof Date ? at : new Date(at)) : this._clock.now();
    const queryTime = queryDate.getTime();

    if (Number.isNaN(queryTime)) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Invalid timestamp provided for "at": ${at}`
      );
    }

    // Filter eligible candidates and rank by source priority descending, then version descending
    const candidates = [];
    for (const fact of factsBySource.values()) {
      const sourceRecord = bucket.sources.get(fact.source_id);
      if (!sourceRecord) {
        continue;
      }
      const source = sourceRecord.source;

      if (!isSourceEligible(source, { at: queryDate, audience })) {
        continue;
      }

      candidates.push({
        fact,
        source,
        priority: typeof source.priority === 'number' ? source.priority : 0,
        version: fact.source_version || 0
      });
    }

    if (candidates.length === 0) {
      return null;
    }

    candidates.sort((a, b) => {
      if (b.priority !== a.priority) {
        return b.priority - a.priority;
      }
      return b.version - a.version;
    });

    const chosenFact = candidates[0].fact;

    // Construct retrieval evidence
    let quote;
    if (typeof chosenFact.value === 'string') {
      quote = chosenFact.value;
    } else if (chosenFact.value === null || chosenFact.value === undefined) {
      quote = String(chosenFact.value);
    } else {
      quote = JSON.stringify(chosenFact.value);
    }

    if (quote.length > 300) {
      quote = quote.slice(0, 300);
    }

    const evidence = {
      source_id: chosenFact.source_id,
      source_version: chosenFact.source_version,
      item_id: chosenFact.key,
      score: 1.0,
      quote,
      retrieved_at: queryDate.toISOString()
    };

    assertValid('retrieval_evidence', evidence);

    return {
      value: chosenFact.value,
      evidence
    };
  }

  /**
   * Retrieves all eligible facts for a key or array of keys.
   *
   * @param {string | object} tenantCtx
   * @param {string | Array<string>} keyOrKeys
   * @param {object} [options={}]
   * @returns {Array<{ value: any, evidence: object }>}
   */
  getFacts(tenantCtx, keyOrKeys, options = {}) {
    const tenantId = extractTenantId(tenantCtx);
    const keys = Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys];
    const results = [];

    for (const k of keys) {
      if (typeof k !== 'string' || k.trim() === '') continue;
      const res = this.getFact(tenantId, k.trim(), options);
      if (res && res.evidence) {
        results.push(res);
      }
    }
    return results;
  }

  /**
   * Deletes a fact by key within tenant context.
   * @param {string | object} tenantCtx
   * @param {string} key
   * @returns {boolean} True if a fact was deleted, false otherwise
   */
  deleteFact(tenantCtx, key) {
    const tenantId = extractTenantId(tenantCtx);
    if (typeof key !== 'string' || key.trim() === '') {
      return false;
    }

    const bucket = this._getBucket(tenantId);
    return bucket.facts.delete(key.trim());
  }

  /**
   * Retires a knowledge source by marking its status as RETIRED.
   * @param {string | object} tenantCtx
   * @param {string} sourceId
   * @returns {object} Retired source object
   */
  retireSource(tenantCtx, sourceId) {
    const tenantId = extractTenantId(tenantCtx);
    if (typeof sourceId !== 'string' || sourceId.trim() === '') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'sourceId must be a non-empty string'
      );
    }

    const bucket = this._getBucket(tenantId);
    const sourceRecord = bucket.sources.get(sourceId);

    if (!sourceRecord) {
      throw new OmniError(
        ERROR_CODES.NOT_FOUND,
        `Knowledge source "${sourceId}" not found for tenant "${tenantId}"`,
        { tenantId, sourceId }
      );
    }

    const retiredSource = {
      ...sourceRecord.source,
      status: 'RETIRED'
    };

    assertValid('knowledge_source', retiredSource);

    sourceRecord.source = retiredSource;
    return retiredSource;
  }
}

/**
 * Factory helper for creating a new StructuredKnowledgeStore.
 * @param {object} [options]
 * @returns {StructuredKnowledgeStore}
 */
function createStructuredKnowledgeStore(options) {
  return new StructuredKnowledgeStore(options);
}

module.exports = {
  StructuredKnowledgeStore,
  createStructuredKnowledgeStore
};
