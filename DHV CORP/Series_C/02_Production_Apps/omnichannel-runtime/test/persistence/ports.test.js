'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { COLLECTIONS, assertRepository, assertEventLog } = require('../../src/persistence/ports');
const { runRepositoryContract } = require('./contract_suite');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

test('Persistence Ports and Contract Suite (OMNI-FND-020)', async (suite) => {
  await suite.test('ports.js contains zero process.env occurrences', () => {
    const portsPath = path.resolve(__dirname, '../../src/persistence/ports.js');
    const content = fs.readFileSync(portsPath, 'utf8');
    assert.equal(content.match(/process\.env/g), null);
  });

  await suite.test('COLLECTIONS registry completeness and immutability', (t) => {
    assert.ok(Object.isFrozen(COLLECTIONS), 'COLLECTIONS must be frozen');

    assert.throws(() => {
      // @ts-ignore
      COLLECTIONS.new_collection = 'id';
    }, TypeError);

    const keys = Object.keys(COLLECTIONS);
    assert.equal(keys.length, 31, 'COLLECTIONS must contain exactly 31 collections');

    const expectedCollections = {
      tenants: 'tenant_id',
      customers: 'customer_id',
      customer_identifiers: 'identifier_id',
      conversations: 'conversation_id',
      channel_sessions: 'session_id',
      messages: 'message_id',
      attachments: 'attachment_id',
      workflow_states: 'workflow_state_id',
      action_records: 'action_id',
      action_receipts: 'receipt_id',
      escalations: 'escalation_id',
      handoffs: 'handoff_id',
      handoff_queue_items: 'queue_item_id',
      consent_records: 'consent_id',
      do_not_contact: 'dnc_id',
      prompt_versions: 'prompt_id',
      agent_versions: 'agent_id',
      model_invocations: 'invocation_id',
      evaluation_runs: 'run_id',
      audit_events: 'audit_id',
      idempotency_keys: 'key',
      knowledge_sources: 'source_id',
      knowledge_items: 'item_id',
      did_routes: 'route_id',
      widget_configs: 'config_id',
      api_keys: 'key_id',
      callbacks: 'callback_id',
      sms_sequences: 'sequence_id',
      campaigns: 'campaign_id',
      deletion_requests: 'request_id',
      external_audits: 'audit_id'
    };

    assert.deepEqual(COLLECTIONS, expectedCollections);
  });

  await suite.test('assertRepository validation', (t) => {
    // Valid repository object
    const validRepo = {
      get: async (t, id) => null,
      put: async (t, doc) => doc,
      query: async (t, opts) => [],
      delete: async (t, id) => true
    };
    assert.equal(assertRepository(validRepo), true);

    // Non-object
    assert.throws(() => assertRepository(null), (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED);
    assert.throws(() => assertRepository('not-an-object'), (err) => err instanceof OmniError);

    // Missing methods
    const missingGet = { ...validRepo };
    delete missingGet.get;
    assert.throws(() => assertRepository(missingGet), (err) => err instanceof OmniError && err.message.includes('get'));

    const missingPut = { ...validRepo };
    delete missingPut.put;
    assert.throws(() => assertRepository(missingPut), (err) => err instanceof OmniError && err.message.includes('put'));

    const missingQuery = { ...validRepo };
    delete missingQuery.query;
    assert.throws(() => assertRepository(missingQuery), (err) => err instanceof OmniError && err.message.includes('query'));

    const missingDelete = { ...validRepo };
    delete missingDelete.delete;
    assert.throws(() => assertRepository(missingDelete), (err) => err instanceof OmniError && err.message.includes('delete'));
  });

  await suite.test('assertEventLog validation', (t) => {
    // Valid event log object
    const validLog = {
      append: async (t, evt) => evt,
      listByConversation: async (t, cid, opts) => [],
      findByIdempotencyKey: async (t, k) => null
    };
    assert.equal(assertEventLog(validLog), true);

    // Non-object
    assert.throws(() => assertEventLog(null), (err) => err instanceof OmniError);
    assert.throws(() => assertEventLog(123), (err) => err instanceof OmniError);

    // Missing methods
    const missingAppend = { ...validLog };
    delete missingAppend.append;
    assert.throws(() => assertEventLog(missingAppend), (err) => err instanceof OmniError && err.message.includes('append'));

    const missingList = { ...validLog };
    delete missingList.listByConversation;
    assert.throws(() => assertEventLog(missingList), (err) => err instanceof OmniError && err.message.includes('listByConversation'));

    const missingIdem = { ...validLog };
    delete missingIdem.findByIdempotencyKey;
    assert.throws(() => assertEventLog(missingIdem), (err) => err instanceof OmniError && err.message.includes('findByIdempotencyKey'));
  });

  await suite.test('contract_suite self-test against reference in-memory implementation', async () => {
    // Reference memory implementation to prove contract_suite runs and passes 100%
    function makeReferenceMemoryRepos() {
      const stores = new Map(); // `${col}:${tenant}` -> Map<id, doc>
      const eventStore = new Map(); // `${tenant}:${convId}` -> array of events
      const idemStore = new Map(); // `${tenant}:${key}` -> event

      const repos = {};

      for (const [colName, idField] of Object.entries(COLLECTIONS)) {
        repos[colName] = {
          async get(tenantId, id) {
            const map = stores.get(`${colName}:${tenantId}`);
            if (!map || !map.has(id)) return null;
            return JSON.parse(JSON.stringify(map.get(id)));
          },
          async put(tenantId, doc) {
            const key = `${colName}:${tenantId}`;
            if (!stores.has(key)) stores.set(key, new Map());
            const id = doc[idField];
            const cloned = JSON.parse(JSON.stringify(doc));
            stores.get(key).set(id, cloned);
            return cloned;
          },
          async query(tenantId, options = {}) {
            const map = stores.get(`${colName}:${tenantId}`);
            if (!map) return [];
            let docs = Array.from(map.values()).map((d) => JSON.parse(JSON.stringify(d)));

            if (options.where) {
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
                if (a[field] < b[field]) return -1 * dir;
                if (a[field] > b[field]) return 1 * dir;
                return 0;
              });
            }

            if (typeof options.limit === 'number' && options.limit >= 0) {
              docs = docs.slice(0, options.limit);
            }

            return docs;
          },
          async delete(tenantId, id) {
            const map = stores.get(`${colName}:${tenantId}`);
            if (!map || !map.has(id)) return false;
            return map.delete(id);
          }
        };
      }

      repos.events = {
        async append(tenantId, event) {
          const cid = event.conversation_id;
          const k = `${tenantId}:${cid}`;
          if (!eventStore.has(k)) eventStore.set(k, []);
          const cloned = JSON.parse(JSON.stringify(event));
          eventStore.get(k).push(cloned);

          if (event.idempotency_key) {
            idemStore.set(`${tenantId}:${event.idempotency_key}`, cloned);
          }
          return cloned;
        },
        async listByConversation(tenantId, conversationId, options = {}) {
          const k = `${tenantId}:${conversationId}`;
          const list = eventStore.get(k) || [];
          let docs = list.map((e) => JSON.parse(JSON.stringify(e)));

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
          const item = idemStore.get(`${tenantId}:${key}`);
          return item ? JSON.parse(JSON.stringify(item)) : null;
        }
      };

      return repos;
    }

    // Run contract suite directly on the reference implementation
    runRepositoryContract('ReferenceInMemoryAdapter', makeReferenceMemoryRepos);
  });
});
