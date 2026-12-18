'use strict';

const { OmniError, ERROR_CODES } = require('../contracts/errors');

/**
 * @typedef {Object} QueryOptions
 * @property {Record<string, any>} [where] Key-value equality filters
 * @property {number} [limit] Maximum number of documents to return
 * @property {{ field: string, direction?: 'asc' | 'desc' }} [orderBy] Sort ordering
 */

/**
 * @template T
 * @typedef {Object} Repository
 * @property {(tenantId: string, id: string) => Promise<T | null> | T | null} get Retrieves document by tenant and id
 * @property {(tenantId: string, doc: T) => Promise<T> | T} put Creates or updates a document
 * @property {(tenantId: string, options?: QueryOptions) => Promise<T[]> | T[]} query Queries documents within tenant
 * @property {(tenantId: string, id: string) => Promise<boolean> | boolean} delete Deletes document by tenant and id
 */

/**
 * @typedef {Object} ListEventsOptions
 * @property {string} [afterEventId] Cursor to return events strictly after this event ID
 * @property {number} [limit] Maximum number of events to return
 */

/**
 * @typedef {Object} EventLog
 * @property {(tenantId: string, event: Record<string, any>) => Promise<Record<string, any>> | Record<string, any>} append Appends event
 * @property {(tenantId: string, conversationId: string, options?: ListEventsOptions) => Promise<Array<Record<string, any>>> | Array<Record<string, any>>} listByConversation
 * @property {(tenantId: string, idempotencyKey: string) => Promise<Record<string, any> | null> | Record<string, any> | null} findByIdempotencyKey
 */

/**
 * Canonical mapping of all 31 collections to their primary identifier field.
 * Frozen to prevent runtime mutation.
 */
const COLLECTIONS = Object.freeze({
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
});

const REQUIRED_REPOSITORY_METHODS = Object.freeze(['get', 'put', 'query', 'delete']);
const REQUIRED_EVENT_LOG_METHODS = Object.freeze(['append', 'listByConversation', 'findByIdempotencyKey']);

/**
 * Safely reads a method off a candidate port implementation.
 * A red-team repository/eventLog object may define the method as an
 * accessor (getter) that throws, or as a Proxy trap that throws, in an
 * attempt to crash a revenue-critical dispatch path (e.g. Stripe/Gumroad
 * checkout write-through, Twilio callback persistence) with an unhandled
 * exception instead of a clean, catchable validation error. Reading the
 * property defensively keeps the failure deterministic and typed.
 * @param {any} obj
 * @param {string} method
 * @param {string} name
 * @returns {any}
 */
function safeReadMethod(obj, method, name) {
  try {
    return obj[method];
  } catch (err) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Expected ${name} to implement method "${method}", but accessing it threw: ${err && err.message ? err.message : err}`
    );
  }
}

/**
 * Asserts that an object implements the Repository port contract.
 * @param {any} obj
 * @param {string} [name='repository']
 * @returns {boolean} True if valid
 * @throws {OmniError} If object does not implement required repository methods
 */
function assertRepository(obj, name = 'repository') {
  if (!obj || typeof obj !== 'object') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Expected ${name} to be an object, got ${obj === null ? 'null' : typeof obj}`
    );
  }

  for (const method of REQUIRED_REPOSITORY_METHODS) {
    const fn = safeReadMethod(obj, method, name);
    if (typeof fn !== 'function') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Expected ${name} to implement method "${method}", got ${typeof fn}`
      );
    }
  }

  return true;
}

/**
 * Asserts that an object implements the EventLog port contract.
 * @param {any} obj
 * @param {string} [name='eventLog']
 * @returns {boolean} True if valid
 * @throws {OmniError} If object does not implement required event log methods
 */
function assertEventLog(obj, name = 'eventLog') {
  if (!obj || typeof obj !== 'object') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Expected ${name} to be an object, got ${obj === null ? 'null' : typeof obj}`
    );
  }

  for (const method of REQUIRED_EVENT_LOG_METHODS) {
    const fn = safeReadMethod(obj, method, name);
    if (typeof fn !== 'function') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Expected ${name} to implement method "${method}", got ${typeof fn}`
      );
    }
  }

  return true;
}

/**
 * Returns true only if `collectionName` is an own, enumerable key of
 * COLLECTIONS. Using `in` or a bare `COLLECTIONS[collectionName]` lookup
 * would resolve inherited Object.prototype keys (e.g. "constructor",
 * "toString", "__proto__", "hasOwnProperty") for any caller that forwards
 * unsanitized tenant/channel input (DID routing, campaign names, Stripe
 * webhook payload fields) into a collection lookup -- a classic prototype
 * pollution probe. This guard rejects those deterministically.
 * @param {any} collectionName
 * @returns {boolean}
 */
function isKnownCollection(collectionName) {
  return (
    typeof collectionName === 'string' &&
    collectionName.length > 0 &&
    Object.prototype.hasOwnProperty.call(COLLECTIONS, collectionName)
  );
}

/**
 * Asserts that `collectionName` is a known, safe collection name.
 * @param {any} collectionName
 * @param {string} [name='collectionName']
 * @returns {true}
 * @throws {OmniError} If collectionName is not a recognized collection
 */
function assertKnownCollection(collectionName, name = 'collectionName') {
  if (!isKnownCollection(collectionName)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Expected ${name} to be a known collection, got ${JSON.stringify(collectionName)}`
    );
  }
  return true;
}

/**
 * Looks up the primary identifier field for a collection.
 * @param {any} collectionName
 * @returns {string}
 * @throws {OmniError} If collectionName is not a recognized collection
 */
function getIdField(collectionName) {
  assertKnownCollection(collectionName);
  return COLLECTIONS[collectionName];
}

module.exports = {
  COLLECTIONS,
  assertRepository,
  assertEventLog,
  isKnownCollection,
  assertKnownCollection,
  getIdField
};
