'use strict';

const { COLLECTIONS, assertRepository, assertEventLog } = require('../ports');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Deep-clones an object or value to prevent reference leakage.
 * @template T
 * @param {T} val
 * @returns {T}
 */
function clone(val) {
  if (val === undefined || val === null) return val;
  if (typeof structuredClone === 'function') {
    return structuredClone(val);
  }
  return JSON.parse(JSON.stringify(val));
}

/**
 * Creates an in-memory repository instance for a specific collection.
 * @param {string} collectionName
 * @param {string} idField
 */
function createCollectionRepository(collectionName, idField) {
  /** @type {Map<string, Record<string, any>>} Keyed by `${tenantId}:${id}` */
  const store = new Map();

  return {
    async get(tenantId, id) {
      if (!tenantId || !id) return null;
      const key = `${tenantId}:${id}`;
      const doc = store.get(key);
      if (!doc) return null;
      return clone(doc);
    },

    async put(tenantId, doc) {
      if (!tenantId) {
        throw new OmniError(ERROR_CODES.VALIDATION_FAILED, `tenantId is required for put on "${collectionName}"`);
      }
      if (!doc || typeof doc !== 'object') {
        throw new OmniError(ERROR_CODES.VALIDATION_FAILED, `Document must be an object for "${collectionName}"`);
      }
      const id = doc[idField];
      if (!id || typeof id !== 'string') {
        throw new OmniError(
          ERROR_CODES.VALIDATION_FAILED,
          `Document missing required identifier field "${idField}" in collection "${collectionName}"`
        );
      }

      const key = `${tenantId}:${id}`;
      const toSave = clone(doc);
      store.set(key, toSave);
      return clone(toSave);
    },

    async query(tenantId, options = {}) {
      if (!tenantId) {
        throw new OmniError(ERROR_CODES.VALIDATION_FAILED, `tenantId is required for query on "${collectionName}"`);
      }

      const prefix = `${tenantId}:`;
      let docs = [];

      for (const [key, doc] of store.entries()) {
        if (key.startsWith(prefix)) {
          docs.push(clone(doc));
        }
      }

      if (options.where && typeof options.where === 'object') {
        docs = docs.filter((d) => {
          for (const [k, v] of Object.entries(options.where)) {
            if (d[k] !== v) return false;
          }
          return true;
        });
      }

      if (options.orderBy && options.orderBy.field) {
        const field = options.orderBy.field;
        const dir = options.orderBy.direction === 'desc' ? -1 : 1;
        docs.sort((a, b) => {
          const va = a[field];
          const vb = b[field];
          if (va === vb) return 0;
          if (va === undefined || va === null) return 1 * dir;
          if (vb === undefined || vb === null) return -1 * dir;
          if (va < vb) return -1 * dir;
          if (va > vb) return 1 * dir;
          return 0;
        });
      }

      if (typeof options.limit === 'number' && options.limit >= 0) {
        docs = docs.slice(0, options.limit);
      }

      return docs;
    },

    async delete(tenantId, id) {
      if (!tenantId || !id) return false;
      const key = `${tenantId}:${id}`;
      if (!store.has(key)) return false;
      return store.delete(key);
    }
  };
}

/**
 * Creates an in-memory EventLog instance.
 */
function createMemoryEventLog() {
  /** @type {Array<{ tenantId: string, event: Record<string, any> }>} */
  const eventStream = [];
  /** @type {Map<string, Record<string, any>>} Keyed by `${tenantId}:${idempotencyKey}` */
  const idempotencyIndex = new Map();

  return {
    async append(tenantId, event) {
      if (!tenantId) {
        throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'tenantId is required to append event');
      }
      if (!event || typeof event !== 'object') {
        throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'event must be an object');
      }

      const cloned = clone(event);
      eventStream.push({ tenantId, event: cloned });

      if (event.idempotency_key && typeof event.idempotency_key === 'string') {
        idempotencyIndex.set(`${tenantId}:${event.idempotency_key}`, cloned);
      }

      return clone(cloned);
    },

    async listByConversation(tenantId, conversationId, options = {}) {
      if (!tenantId || !conversationId) return [];

      let docs = eventStream
        .filter((entry) => entry.tenantId === tenantId && entry.event.conversation_id === conversationId)
        .map((entry) => clone(entry.event));

      if (options.afterEventId) {
        const idx = docs.findIndex((e) => e.event_id === options.afterEventId);
        if (idx >= 0) {
          docs = docs.slice(idx + 1);
        }
      }

      if (typeof options.limit === 'number' && options.limit >= 0) {
        docs = docs.slice(0, options.limit);
      }

      return docs;
    },

    async findByIdempotencyKey(tenantId, key) {
      if (!tenantId || !key) return null;
      const item = idempotencyIndex.get(`${tenantId}:${key}`);
      return item ? clone(item) : null;
    }
  };
}

/**
 * Creates in-memory persistence repositories for all 31 canonical collections and events.
 * @returns {Record<string, any>} Map of collection repositories plus events EventLog
 */
function createMemoryRepos() {
  const repos = {};

  for (const [colName, idField] of Object.entries(COLLECTIONS)) {
    const colRepo = createCollectionRepository(colName, idField);
    assertRepository(colRepo, colName);
    repos[colName] = colRepo;
  }

  const events = createMemoryEventLog();
  assertEventLog(events, 'events');
  repos.events = events;

  return repos;
}

module.exports = {
  createMemoryRepos
};
