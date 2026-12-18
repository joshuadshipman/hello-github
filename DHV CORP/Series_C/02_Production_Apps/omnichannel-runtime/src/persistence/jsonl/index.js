'use strict';

/**
 * JSONL File Repository Adapter
 *
 * Dev/test only — not a production datastore.
 *
 * Provides file-backed persistence for all 31 canonical collections and events.
 * Storage format:
 * - One append-only <collection>.jsonl file per collection
 * - In-memory Map populated on load (last-write-wins by id)
 * - Deletes write a tombstone record: { id, _tombstone: true, deleted_at }
 * - Synchronous append writes via fs.appendFileSync
 * - events.jsonl append-only event log stream
 */

const fs = require('node:fs');
const path = require('node:path');
const { COLLECTIONS, assertRepository, assertEventLog } = require('../ports');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Forbidden directory path segments to prevent serving datastore files as static assets.
 */
const BANNED_STATIC_SEGMENTS = Object.freeze(['public', 'static', 'dist']);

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
 * Validates and normalizes target storage directory path.
 * Guarantees that target dir is not inside public/static/dist.
 * @param {string} dir
 * @returns {string} Fully resolved path
 */
function validateAndResolveDirectory(dir) {
  if (!dir || typeof dir !== 'string' || dir.trim() === '') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'createJsonlRepos requires a valid non-empty string for options.dir'
    );
  }

  const resolved = path.resolve(dir.trim());
  const segments = resolved.split(/[\\/]/).map((s) => s.trim().toLowerCase());

  for (const banned of BANNED_STATIC_SEGMENTS) {
    if (segments.includes(banned)) {
      throw new OmniError(
        ERROR_CODES.PERMISSION_DENIED,
        `JSONL storage directory cannot be inside statically served directory "${banned}"`
      );
    }
  }

  return resolved;
}

/**
 * Creates a JSONL file repository instance for a specific collection.
 * @param {string} collectionName
 * @param {string} idField
 * @param {string} baseDir
 */
function createJsonlCollectionRepository(collectionName, idField, baseDir) {
  const filePath = path.join(baseDir, `${collectionName}.jsonl`);
  /** @type {Map<string, Record<string, any>>} Keyed by `${tenantId}:${id}` */
  const store = new Map();

  // On load: re-hydrate in-memory Map from existing .jsonl file if present
  if (fs.existsSync(filePath)) {
    const rawContent = fs.readFileSync(filePath, 'utf8');
    const lines = rawContent.split('\n');

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      try {
        const record = JSON.parse(trimmed);
        const tenantId = record._tenant_id || record.tenant_id;
        const id = record[idField] || record.id;
        if (!tenantId || !id) continue;

        const key = `${tenantId}:${id}`;
        if (record._tombstone === true) {
          store.delete(key);
        } else {
          const doc = clone(record);
          if (doc._tenant_id && !doc.tenant_id) {
            delete doc._tenant_id;
          }
          delete doc._tombstone;
          store.set(key, doc);
        }
      } catch {
        // Skip malformed entries to preserve recovery tolerance
      }
    }
  }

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

      // Construct line payload with explicit metadata for persistence rehydration
      const linePayload = {
        ...toSave,
        id,
        [idField]: id,
        tenant_id: toSave.tenant_id || tenantId,
        _tenant_id: tenantId
      };

      fs.appendFileSync(filePath, JSON.stringify(linePayload) + '\n', 'utf8');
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

      store.delete(key);

      // Writes tombstone record: { id, _tombstone: true, deleted_at }
      const tombstone = {
        id,
        [idField]: id,
        tenant_id: tenantId,
        _tenant_id: tenantId,
        _tombstone: true,
        deleted_at: new Date().toISOString()
      };

      fs.appendFileSync(filePath, JSON.stringify(tombstone) + '\n', 'utf8');
      return true;
    }
  };
}

/**
 * Creates a JSONL file EventLog instance.
 * @param {string} baseDir
 */
function createJsonlEventLog(baseDir) {
  const filePath = path.join(baseDir, 'events.jsonl');
  /** @type {Array<{ tenantId: string, event: Record<string, any> }>} */
  const eventStream = [];
  /** @type {Map<string, Record<string, any>>} Keyed by `${tenantId}:${idempotencyKey}` */
  const idempotencyIndex = new Map();

  // On load: re-hydrate in-memory event stream and idempotency map from events.jsonl
  if (fs.existsSync(filePath)) {
    const rawContent = fs.readFileSync(filePath, 'utf8');
    const lines = rawContent.split('\n');

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      try {
        const parsed = JSON.parse(trimmed);
        const tenantId = parsed._tenant_id || parsed.tenant_id;
        if (!tenantId) continue;

        const cleanEvent = clone(parsed);
        if (cleanEvent._tenant_id && !cleanEvent.tenant_id) {
          delete cleanEvent._tenant_id;
        }

        eventStream.push({ tenantId, event: cleanEvent });
        if (cleanEvent.idempotency_key && typeof cleanEvent.idempotency_key === 'string') {
          idempotencyIndex.set(`${tenantId}:${cleanEvent.idempotency_key}`, cleanEvent);
        }
      } catch {
        // Skip malformed entries
      }
    }
  }

  return {
    async append(tenantId, event) {
      if (!tenantId) {
        throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'tenantId is required to append event');
      }
      if (!event || typeof event !== 'object') {
        throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'event must be an object');
      }

      const cloned = clone(event);
      const linePayload = {
        ...cloned,
        tenant_id: cloned.tenant_id || tenantId,
        _tenant_id: tenantId
      };

      fs.appendFileSync(filePath, JSON.stringify(linePayload) + '\n', 'utf8');

      eventStream.push({ tenantId, event: cloned });

      if (cloned.idempotency_key && typeof cloned.idempotency_key === 'string') {
        idempotencyIndex.set(`${tenantId}:${cloned.idempotency_key}`, cloned);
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
 * Creates JSONL file-backed persistence repositories for all 31 canonical collections and events.
 * Dev/test only — not a production datastore.
 *
 * @param {{ dir: string }} options Configuration containing base storage directory
 * @returns {Record<string, any>} Map of collection repositories plus events EventLog
 */
function createJsonlRepos(options) {
  if (!options || typeof options !== 'object') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'createJsonlRepos requires options object with "dir"');
  }

  const resolvedDir = validateAndResolveDirectory(options.dir);
  fs.mkdirSync(resolvedDir, { recursive: true });

  const repos = {};

  for (const [colName, idField] of Object.entries(COLLECTIONS)) {
    const colRepo = createJsonlCollectionRepository(colName, idField, resolvedDir);
    assertRepository(colRepo, colName);
    repos[colName] = colRepo;
  }

  const events = createJsonlEventLog(resolvedDir);
  assertEventLog(events, 'events');
  repos.events = events;

  return repos;
}

module.exports = {
  createJsonlRepos
};
