'use strict';

const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { systemClock } = require('../contracts/clock');
const { newId } = require('../contracts/ids');
const { assertValid } = require('../contracts/validate');
const { isSourceEligible } = require('./eligibility');

/**
 * Standard English stop words list.
 */
const EN_STOPWORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are', 'aren', 'arent',
  'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by', 'can',
  'cant', 'cannot', 'could', 'couldnt', 'did', 'didnt', 'do', 'does', 'doesnt', 'doing', 'dont', 'down',
  'during', 'each', 'few', 'for', 'from', 'further', 'had', 'hadnt', 'has', 'hasnt', 'have', 'havent',
  'having', 'he', 'hed', 'hell', 'hes', 'her', 'here', 'heres', 'hers', 'herself', 'him', 'himself', 'his',
  'how', 'hows', 'i', 'id', 'ill', 'im', 'ive', 'if', 'in', 'into', 'is', 'isnt', 'it', 'its', 'itself',
  'lets', 'me', 'more', 'most', 'mustnt', 'my', 'myself', 'no', 'nor', 'not', 'of', 'off', 'on', 'once',
  'only', 'or', 'other', 'ought', 'our', 'ours', 'ourselves', 'out', 'over', 'own', 'same', 'shant', 'she',
  'shed', 'shell', 'shes', 'should', 'shouldnt', 'so', 'some', 'such', 'than', 'that', 'thats', 'the', 'their',
  'theirs', 'them', 'themselves', 'then', 'there', 'theres', 'these', 'they', 'theyd', 'theyll', 'theyre',
  'theyve', 'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up', 'very', 'was', 'wasnt', 'we',
  'wed', 'well', 'were', 'werent', 'weve', 'what', 'whats', 'when', 'whens', 'where', 'wheres', 'which',
  'while', 'who', 'whos', 'whom', 'why', 'whys', 'with', 'wont', 'would', 'wouldnt', 'you', 'youd', 'youll',
  'youre', 'youve', 'your', 'yours', 'yourself', 'yourselves'
]);

/**
 * Standard Spanish stop words list.
 */
const ES_STOPWORDS = new Set([
  'de', 'la', 'que', 'el', 'en', 'y', 'a', 'los', 'del', 'se', 'las', 'por', 'un', 'para', 'con', 'no',
  'una', 'su', 'al', 'lo', 'como', 'mas', 'pero', 'sus', 'le', 'ya', 'o', 'este', 'si',
  'porque', 'esta', 'entre', 'cuando', 'muy', 'sin', 'sobre', 'tambien', 'me', 'hasta', 'hay',
  'donde', 'quien', 'desde', 'nos', 'durante', 'uno', 'les', 'ni', 'contra', 'otros',
  'ese', 'eso', 'ante', 'ellos', 'e', 'esto', 'mi', 'antes', 'algunos', 'unos',
  'yo', 'otro', 'otras', 'otra', 'tanto', 'esa', 'estos', 'mucho', 'quienes', 'nada',
  'muchos', 'cual', 'sea', 'poco', 'ella', 'estar', 'haber', 'estas', 'estaba', 'estamos', 'algunas',
  'algo', 'nosotros', 'mis', 'tu', 'te', 'ti', 'tus', 'ellas', 'nosotras', 'vosotros', 'vosotras',
  'os', 'mio', 'mia', 'mios', 'mias', 'tuyo', 'tuya', 'tuyos', 'tuyas',
  'suyo', 'suya', 'suyos', 'suyas', 'nuestro', 'nuestra', 'nuestros', 'nuestras', 'vuestro', 'vuestra',
  'vuestros', 'vuestras'
]);

const STOPWORDS = new Set([...EN_STOPWORDS, ...ES_STOPWORDS]);

/**
 * Normalizes text and tokenizes into lowercased alphanumeric tokens, excluding stop words.
 * @param {string} text
 * @returns {Array<string>}
 */
function tokenize(text) {
  if (typeof text !== 'string') {
    return [];
  }
  const normalized = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const matches = normalized.match(/[a-z0-9]+/g);
  if (!matches) {
    return [];
  }
  return matches.filter((token) => !STOPWORDS.has(token) && token.length > 1);
}

/**
 * Chunks a block of text into ~120 words with 20-word overlap.
 * @param {string} text
 * @param {object} [options]
 * @param {number} [options.chunkSize=120]
 * @param {number} [options.overlap=20]
 * @returns {Array<string>}
 */
function chunkText(text, { chunkSize = 120, overlap = 20 } = {}) {
  if (typeof text !== 'string' || text.trim() === '') {
    return [];
  }
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  if (words.length <= chunkSize) {
    return [words.join(' ')];
  }

  const step = Math.max(1, chunkSize - overlap);
  const chunks = [];
  for (let i = 0; i < words.length; i += step) {
    const chunkWords = words.slice(i, i + chunkSize);
    chunks.push(chunkWords.join(' '));
    if (i + chunkSize >= words.length) {
      break;
    }
  }
  return chunks;
}

/**
 * Extracts normalized tenantId string from tenant context.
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
 * Multi-tenant unstructured knowledge chunk store with lexical BM25 retrieval.
 */
class UnstructuredChunkStore {
  /**
   * @param {object} [options={}]
   * @param {{ now: () => Date, iso: () => string }} [options.clock=systemClock]
   * @param {number} [options.k1=1.2]
   * @param {number} [options.b=0.75]
   */
  constructor({ clock = systemClock, k1 = 1.2, b = 0.75 } = {}) {
    this._clock = clock;
    this._k1 = k1;
    this._b = b;
    /**
     * Map<tenantId, {
     *   sources: Map<source_id, { source: object, version: number }>,
     *   chunks: Array<{
     *     chunk_id: string,
     *     source_id: string,
     *     source_version: number,
     *     text: string,
     *     tokens: Array<string>,
     *     token_counts: Map<string, number>
     *   }>
     * }>
     */
    this._tenants = new Map();
  }

  /**
   * Retrieves or initializes tenant bucket.
   * @private
   * @param {string} tenantId
   * @returns {{ sources: Map<string, object>, chunks: Array<object> }}
   */
  _getBucket(tenantId) {
    if (!this._tenants.has(tenantId)) {
      this._tenants.set(tenantId, {
        sources: new Map(),
        chunks: []
      });
    }
    return this._tenants.get(tenantId);
  }

  /**
   * Ingests unstructured knowledge source text, chunks it, and builds lexical index.
   * @param {string | object} tenantCtx
   * @param {object} source
   * @param {string} text
   * @returns {{ source: object, chunksCount: number, chunkIds: Array<string> }}
   */
  ingest(tenantCtx, source, text) {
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

    if (typeof text !== 'string' || text.trim() === '') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Text to ingest must be a non-empty string'
      );
    }

    const bucket = this._getBucket(tenantId);
    const existing = bucket.sources.get(source.source_id);

    let targetVersion = source.version;
    if (existing) {
      targetVersion = Math.max(existing.version + 1, (source.version || 0) + 1);
      // Remove stale chunks from prior version of this source
      bucket.chunks = bucket.chunks.filter((c) => c.source_id !== source.source_id);
    }

    const candidateSource = {
      ...source,
      version: targetVersion
    };

    assertValid('knowledge_source', candidateSource);

    bucket.sources.set(candidateSource.source_id, {
      source: candidateSource,
      version: targetVersion
    });

    const textChunks = chunkText(text);
    const storedChunkIds = [];

    for (const chunkContent of textChunks) {
      const chunkId = newId('kns');
      const tokens = tokenize(chunkContent);
      const tokenCounts = new Map();

      for (const t of tokens) {
        tokenCounts.set(t, (tokenCounts.get(t) || 0) + 1);
      }

      bucket.chunks.push({
        chunk_id: chunkId,
        source_id: candidateSource.source_id,
        source_version: targetVersion,
        text: chunkContent,
        tokens,
        token_counts: tokenCounts
      });

      storedChunkIds.push(chunkId);
    }

    return {
      source: candidateSource,
      chunksCount: storedChunkIds.length,
      chunkIds: storedChunkIds
    };
  }

  /**
   * Searches tenant knowledge chunks via BM25 lexical retrieval.
   * @param {string | object} tenantCtx
   * @param {string} query
   * @param {object} [options={}]
   * @param {number} [options.k=5]
   * @param {'PUBLIC' | 'VERIFIED_CUSTOMER' | 'INTERNAL'} [options.audience='PUBLIC']
   * @param {Date | string} [options.at]
   * @returns {Array<object>} Array of retrieval evidence objects
   */
  search(tenantCtx, query, { k = 5, audience = 'PUBLIC', at } = {}) {
    const tenantId = extractTenantId(tenantCtx);

    if (typeof query !== 'string' || query.trim() === '') {
      return [];
    }

    const queryTokens = tokenize(query);
    if (queryTokens.length === 0) {
      return [];
    }

    const bucket = this._getBucket(tenantId);
    if (!bucket.chunks || bucket.chunks.length === 0) {
      return [];
    }

    const queryDate = at ? (at instanceof Date ? at : new Date(at)) : this._clock.now();
    const queryTime = queryDate.getTime();

    if (Number.isNaN(queryTime)) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Invalid timestamp provided for "at": ${at}`
      );
    }

    // Filter eligible chunks based on active lifecycle and audience permissions
    const eligibleChunks = [];
    for (const chunk of bucket.chunks) {
      const sourceRecord = bucket.sources.get(chunk.source_id);
      if (!sourceRecord) {
        continue;
      }
      const source = sourceRecord.source;

      if (!isSourceEligible(source, { at: queryDate, audience })) {
        continue;
      }

      eligibleChunks.push({
        ...chunk,
        priority: typeof source.priority === 'number' ? source.priority : 0
      });
    }

    const N = eligibleChunks.length;
    if (N === 0) {
      return [];
    }

    // Compute average document length across eligible chunks
    let totalTokens = 0;
    for (const chunk of eligibleChunks) {
      totalTokens += chunk.tokens.length;
    }
    const avgdl = totalTokens / N || 1.0;

    // Document frequencies n(q) for each query term in eligible chunks
    const docFreq = new Map();
    for (const q of queryTokens) {
      let count = 0;
      for (const chunk of eligibleChunks) {
        if (chunk.token_counts.has(q)) {
          count++;
        }
      }
      docFreq.set(q, count);
    }

    // Calculate BM25 score for each eligible chunk
    const scored = [];
    for (const chunk of eligibleChunks) {
      let rawScore = 0;
      const docLen = chunk.tokens.length;

      for (const q of queryTokens) {
        const n = docFreq.get(q) || 0;
        if (n === 0) {
          continue;
        }

        // Robertson-Spärck Jones IDF with smoothing
        const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
        const tf = chunk.token_counts.get(q) || 0;
        if (tf === 0) {
          continue;
        }

        const denom = tf + this._k1 * (1 - this._b + this._b * (docLen / avgdl));
        const termScore = idf * ((tf * (this._k1 + 1)) / (denom || 1));
        rawScore += termScore;
      }

      if (rawScore > 0) {
        scored.push({
          chunk,
          rawScore,
          priority: chunk.priority !== undefined ? chunk.priority : 0
        });
      }
    }

    // Sort descending by source priority first, then BM25 score
    scored.sort((a, b) => {
      if (b.priority !== a.priority) {
        return b.priority - a.priority;
      }
      return b.rawScore - a.rawScore;
    });

    const topK = scored.slice(0, Math.max(1, k));
    const results = [];

    for (const { chunk, rawScore } of topK) {
      // Normalize BM25 score monotonically to [0, 1]
      const normalizedScore = Math.min(1.0, Math.max(0.0, Number((rawScore / (rawScore + 1.0)).toFixed(4))));

      let quote = chunk.text;
      if (quote.length > 300) {
        quote = quote.slice(0, 300);
      }

      const evidence = {
        source_id: chunk.source_id,
        source_version: chunk.source_version,
        item_id: chunk.chunk_id,
        score: normalizedScore,
        quote,
        retrieved_at: queryDate.toISOString()
      };

      assertValid('retrieval_evidence', evidence);
      results.push(evidence);
    }

    return results;
  }

  /**
   * Retires an unstructured knowledge source.
   * @param {string | object} tenantCtx
   * @param {string} sourceId
   * @returns {object}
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
 * Factory helper for creating an UnstructuredChunkStore.
 * @param {object} [options]
 * @returns {UnstructuredChunkStore}
 */
function createChunkStore(options) {
  return new UnstructuredChunkStore(options);
}

module.exports = {
  UnstructuredChunkStore,
  createChunkStore,
  createChunkKnowledgeStore: createChunkStore,
  chunkText,
  tokenize,
  EN_STOPWORDS,
  ES_STOPWORDS,
  STOPWORDS
};
