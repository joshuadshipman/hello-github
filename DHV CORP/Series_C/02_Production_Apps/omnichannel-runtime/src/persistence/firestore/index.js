'use strict';

/**
 * Firestore Persistence Repository Adapter (OMNI-FND-045)
 * ========================================================
 * Implements omnichannel persistence ports under the canonical path:
 *   tenants/{tenantId}/<collection>/{id}
 *
 * Requirements:
 * 1. Implements Repository port for all 31 canonical collections.
 * 2. Implements EventLog port for immutable audit/conversation event log.
 * 3. Atomic idempotency handling via transactions ensuring two concurrent
 *    append calls with the same idempotency key store exactly one event.
 * 4. Zero occurrences of environment variable reads (all config injected via options).
 */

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
 * Creates an in-memory Firestore-compatible store for tests or local execution.
 */
function createInMemoryFirestore() {
  /** @type {Map<string, Record<string, any>>} Canonical storage map by full path */
  const documents = new Map();

  let transactionChain = Promise.resolve();

  class MockDocRef {
    constructor(fullPath) {
      this.path = fullPath;
    }

    async get() {
      const data = documents.get(this.path);
      return {
        exists: data !== undefined,
        data: () => (data !== undefined ? clone(data) : undefined),
        id: this.path.split('/').pop()
      };
    }

    async set(data) {
      documents.set(this.path, clone(data));
      return { writeTime: new Date() };
    }

    async delete() {
      const existed = documents.has(this.path);
      documents.delete(this.path);
      return { writeTime: new Date(), existed };
    }

    collection(subName) {
      return new MockCollectionRef(`${this.path}/${subName}`);
    }
  }

  class MockCollectionRef {
    constructor(prefix) {
      this.prefix = prefix;
      this.filters = [];
      this.order = null;
      this.limitCount = null;
    }

    doc(id) {
      return new MockDocRef(`${this.prefix}/${id}`);
    }

    where(field, op, value) {
      const q = new MockCollectionRef(this.prefix);
      q.filters = [...this.filters, { field, op, value }];
      q.order = this.order;
      q.limitCount = this.limitCount;
      return q;
    }

    orderBy(field, direction = 'asc') {
      const q = new MockCollectionRef(this.prefix);
      q.filters = [...this.filters];
      q.order = { field, direction };
      q.limitCount = this.limitCount;
      return q;
    }

    limit(n) {
      const q = new MockCollectionRef(this.prefix);
      q.filters = [...this.filters];
      q.order = this.order;
      q.limitCount = n;
      return q;
    }

    async get() {
      const pathPrefix = `${this.prefix}/`;
      let matches = [];

      for (const [key, data] of documents.entries()) {
        if (key.startsWith(pathPrefix)) {
          const rest = key.slice(pathPrefix.length);
          if (!rest.includes('/')) {
            matches.push({ id: rest, data: clone(data) });
          }
        }
      }

      if (this.filters.length > 0) {
        matches = matches.filter((item) => {
          for (const f of this.filters) {
            if (f.op === '==' && item.data[f.field] !== f.value) {
              return false;
            }
          }
          return true;
        });
      }

      if (this.order && this.order.field) {
        const field = this.order.field;
        const dir = this.order.direction === 'desc' ? -1 : 1;
        matches.sort((a, b) => {
          const va = a.data[field];
          const vb = b.data[field];
          if (va === vb) return 0;
          if (va === undefined || va === null) return 1 * dir;
          if (vb === undefined || vb === null) return -1 * dir;
          if (va < vb) return -1 * dir;
          if (va > vb) return 1 * dir;
          return 0;
        });
      }

      if (typeof this.limitCount === 'number' && this.limitCount >= 0) {
        matches = matches.slice(0, this.limitCount);
      }

      return {
        docs: matches.map((m) => ({
          id: m.id,
          exists: true,
          data: () => clone(m.data)
        }))
      };
    }
  }

  return {
    collection(name) {
      return new MockCollectionRef(name);
    },
    runTransaction(updateFunction) {
      const next = transactionChain.then(async () => {
        const transaction = {
          async get(docRef) {
            return docRef.get();
          },
          async set(docRef, data) {
            return docRef.set(data);
          },
          async delete(docRef) {
            return docRef.delete();
          }
        };
        return updateFunction(transaction);
      });
      transactionChain = next.catch(() => {});
      return next;
    }
  };
}

/**
 * Creates a repository instance for a specific collection under tenants/{tenantId}/{collectionName}/{id}.
 * @param {any} firestore
 * @param {string} collectionName
 * @param {string} idField
 */
function createFirestoreCollectionRepository(firestore, collectionName, idField) {
  return {
    async get(tenantId, id) {
      if (!tenantId || !id) return null;
      const docRef = firestore
        .collection('tenants')
        .doc(tenantId)
        .collection(collectionName)
        .doc(id);

      const snap = await docRef.get();
      if (!snap.exists) return null;
      return clone(snap.data());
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

      const docRef = firestore
        .collection('tenants')
        .doc(tenantId)
        .collection(collectionName)
        .doc(id);

      const toSave = clone(doc);
      await docRef.set(toSave);
      return clone(toSave);
    },

    async query(tenantId, options = {}) {
      if (!tenantId) {
        throw new OmniError(ERROR_CODES.VALIDATION_FAILED, `tenantId is required for query on "${collectionName}"`);
      }

      let queryRef = firestore
        .collection('tenants')
        .doc(tenantId)
        .collection(collectionName);

      if (options.where && typeof options.where === 'object') {
        for (const [k, v] of Object.entries(options.where)) {
          queryRef = queryRef.where(k, '==', v);
        }
      }

      const snap = await queryRef.get();
      let docs = snap.docs.map((d) => clone(d.data()));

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
      const docRef = firestore
        .collection('tenants')
        .doc(tenantId)
        .collection(collectionName)
        .doc(id);

      const snap = await docRef.get();
      if (!snap.exists) return false;
      await docRef.delete();
      return true;
    }
  };
}

/**
 * Creates a Firestore EventLog instance under tenants/{tenantId}/events/{id}.
 * @param {any} firestore
 */
function createFirestoreEventLog(firestore) {
  return {
    async append(tenantId, event) {
      if (!tenantId) {
        throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'tenantId is required to append event');
      }
      if (!event || typeof event !== 'object') {
        throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'event must be an object');
      }
      const eventId = event.event_id;
      if (!eventId || typeof eventId !== 'string') {
        throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'event_id is required');
      }

      const tenantDoc = firestore.collection('tenants').doc(tenantId);
      const eventsCol = tenantDoc.collection('events');
      const idemCol = tenantDoc.collection('idempotency_keys');

      return firestore.runTransaction(async (transaction) => {
        const key = event.idempotency_key;
        if (key && typeof key === 'string') {
          const idemRef = idemCol.doc(key);
          const existingIdem = await transaction.get(idemRef);
          if (existingIdem.exists) {
            const data = existingIdem.data();
            return clone(data.event || data);
          }
        }

        const eventRef = eventsCol.doc(eventId);
        const toSave = clone(event);
        await transaction.set(eventRef, toSave);

        if (key && typeof key === 'string') {
          const idemRef = idemCol.doc(key);
          await transaction.set(idemRef, {
            key,
            event_id: eventId,
            event: toSave
          });
        }

        return clone(toSave);
      });
    },

    async listByConversation(tenantId, conversationId, options = {}) {
      if (!tenantId || !conversationId) return [];
      const eventsCol = firestore.collection('tenants').doc(tenantId).collection('events');
      const queryRef = eventsCol.where('conversation_id', '==', conversationId);
      const snap = await queryRef.get();
      let docs = snap.docs.map((d) => clone(d.data()));

      docs.sort((a, b) => {
        const ta = a.recorded_at || '';
        const tb = b.recorded_at || '';
        if (ta < tb) return -1;
        if (ta > tb) return 1;
        return 0;
      });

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

    async findByIdempotencyKey(tenantId, idempotencyKey) {
      if (!tenantId || !idempotencyKey) return null;
      const idemRef = firestore
        .collection('tenants')
        .doc(tenantId)
        .collection('idempotency_keys')
        .doc(idempotencyKey);

      const snap = await idemRef.get();
      if (snap.exists) {
        const data = snap.data();
        return clone(data.event || data);
      }
      return null;
    }
  };
}

/**
 * Creates Firestore persistence repositories for all 31 canonical collections plus events.
 * Accepts optional pre-configured Firestore client or instantiates emulator mock.
 *
 * @param {Object} [options={}]
 * @param {any} [options.firestore] Existing Firestore client or emulator instance
 * @returns {Record<string, any>} Map of collection repositories plus events EventLog
 */
function createFirestoreRepos(options = {}) {
  const firestore = options.firestore || createInMemoryFirestore();
  const repos = {};

  for (const [colName, idField] of Object.entries(COLLECTIONS)) {
    const colRepo = createFirestoreCollectionRepository(firestore, colName, idField);
    assertRepository(colRepo, colName);
    repos[colName] = colRepo;
  }

  const events = createFirestoreEventLog(firestore);
  assertEventLog(events, 'events');
  repos.events = events;

  return repos;
}

module.exports = {
  createFirestoreRepos,
  createInMemoryFirestore
};
