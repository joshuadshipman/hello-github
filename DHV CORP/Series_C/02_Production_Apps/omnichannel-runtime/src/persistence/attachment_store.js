'use strict';

/**
 * Attachment Store Port and In-Memory Implementation (OMNI-SMS-012)
 *
 * Implements binary attachment storage port contract:
 * - put(tenantId, bytes, meta) -> Promise<string> (returns storage_ref)
 * - get(tenantId, storage_ref) -> Promise<{ bytes: Buffer, meta: Record<string, any> } | null>
 * - delete(tenantId, storage_ref) -> Promise<boolean>
 * - createMemoryAttachmentStore(options) -> in-memory implementation
 * - assertAttachmentStore(store) -> contract verification
 *
 * Architectural Invariants:
 * - Clean-room environment: zero ambient environment access.
 * - Zero terminal logging.
 */

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../contracts/errors');

/**
 * Deep-clones an object or value to prevent reference leakage.
 *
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
 * Asserts that an object implements the AttachmentStore port contract.
 *
 * @param {any} store
 * @returns {any}
 */
function assertAttachmentStore(store) {
  if (!store || typeof store !== 'object') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'AttachmentStore must be an object');
  }
  if (typeof store.put !== 'function') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'AttachmentStore must implement put()');
  }
  if (typeof store.get !== 'function') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'AttachmentStore must implement get()');
  }
  return store;
}

/**
 * Creates an in-memory implementation of the AttachmentStore port.
 *
 * @param {object} [options={}]
 * @returns {object} AttachmentStore implementation
 */
function createMemoryAttachmentStore(options = {}) {
  /** @type {Map<string, { bytes: Buffer, meta: Record<string, any> }>} Keyed by `${tenantId}:${storageRef}` */
  const storage = new Map();

  return {
    /**
     * Stores attachment binary data and associated metadata.
     *
     * @param {string} tenantId - Tenant identifier
     * @param {Buffer|Uint8Array} bytes - Binary data
     * @param {Record<string, any>} [meta={}] - Optional metadata
     * @returns {Promise<string>} Storage reference identifier
     */
    async put(tenantId, bytes, meta = {}) {
      if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
        throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'tenantId must be a non-empty string');
      }

      if (!bytes || (!Buffer.isBuffer(bytes) && !(bytes instanceof Uint8Array))) {
        throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'bytes must be a Buffer or Uint8Array');
      }

      const storageRef = `att_store_${crypto.randomUUID().replace(/-/g, '')}`;
      const key = `${tenantId.trim()}:${storageRef}`;

      storage.set(key, {
        bytes: Buffer.from(bytes),
        meta: clone(meta || {})
      });

      return storageRef;
    },

    /**
     * Retrieves attachment binary data and metadata.
     *
     * @param {string} tenantId - Tenant identifier
     * @param {string} storageRef - Storage reference identifier
     * @returns {Promise<{ bytes: Buffer, meta: Record<string, any> } | null>}
     */
    async get(tenantId, storageRef) {
      if (!tenantId || !storageRef) {
        return null;
      }

      const key = `${tenantId.trim()}:${storageRef.trim()}`;
      const entry = storage.get(key);
      if (!entry) {
        return null;
      }

      return {
        bytes: Buffer.from(entry.bytes),
        meta: clone(entry.meta)
      };
    },

    /**
     * Deletes an attachment by reference.
     *
     * @param {string} tenantId
     * @param {string} storageRef
     * @returns {Promise<boolean>}
     */
    async delete(tenantId, storageRef) {
      if (!tenantId || !storageRef) {
        return false;
      }
      const key = `${tenantId.trim()}:${storageRef.trim()}`;
      return storage.delete(key);
    },

    /**
     * Inspection helper returning current entry count (primarily for tests).
     *
     * @returns {number}
     */
    size() {
      return storage.size;
    }
  };
}

module.exports = {
  createMemoryAttachmentStore,
  assertAttachmentStore
};
