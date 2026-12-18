'use strict';

const crypto = require('crypto');
const { assertValid } = require('../contracts/validate');
const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { systemClock } = require('../contracts/clock');
const { newId: defaultNewId } = require('../contracts/ids');

/**
 * Deterministic JSON serialization with sorted keys.
 * @param {any} v
 * @returns {string}
 */
function canonicalJson(v) {
  if (v === null || typeof v !== 'object') {
    return JSON.stringify(v);
  }
  if (Array.isArray(v)) {
    return '[' + v.map(canonicalJson).join(',') + ']';
  }
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonicalJson(v[k])).join(',') + '}';
}

/**
 * Computes sha256 hex digest of data using canonical JSON.
 * @param {any} data
 * @returns {string|null}
 */
function computeDigest(data) {
  if (data === undefined || data === null) {
    return null;
  }
  const str = typeof data === 'string' ? data : canonicalJson(data);
  return crypto.createHash('sha256').update(str).digest('hex');
}

/**
 * Creates an in-memory repository for action receipts when external repos is not provided.
 * @returns {object}
 */
function createInMemoryActionReceiptsRepo() {
  const store = new Map(); // receiptId -> receipt

  return {
    get(tenantId, receiptId) {
      const r = store.get(receiptId);
      if (!r) return null;
      if (tenantId && r.tenant_id !== tenantId) {
        throw new OmniError(
          ERROR_CODES.TENANT_SCOPE_VIOLATION,
          `Access to receipt "${receiptId}" denied for tenant "${tenantId}"`
        );
      }
      return r;
    },
    has(receiptId) {
      return store.has(receiptId);
    },
    put(receipt) {
      if (store.has(receipt.receipt_id)) {
        throw new OmniError(
          ERROR_CODES.IDEMPOTENCY_CONFLICT,
          `Receipt "${receipt.receipt_id}" already exists and is immutable`
        );
      }
      store.set(receipt.receipt_id, Object.freeze({ ...receipt }));
    },
    findByAction(tenantId, actionId) {
      const results = [];
      for (const r of store.values()) {
        if (r.tenant_id === tenantId && r.action_id === actionId) {
          results.push(r);
        }
      }
      return results;
    }
  };
}

/**
 * Creates an Action Receipt Writer for generating, validating, and persisting immutable action receipts.
 *
 * @param {object} deps
 * @param {object} [deps.repos] - Repository container
 * @param {object} [deps.clock] - Clock instance
 * @param {object} [deps.ids] - Id generation service
 * @returns {object} ActionReceiptWriter
 */
function createReceiptWriter(deps = {}) {
  const clock = deps.clock || systemClock;
  const ids = deps.ids || { newId: defaultNewId };

  let actionReceiptsRepo = deps.repos && deps.repos.actionReceipts;
  if (!actionReceiptsRepo) {
    actionReceiptsRepo = createInMemoryActionReceiptsRepo();
  }

  // Internal index for fast O(1) success tracking: `${tenantId}:${actionId}` -> count
  const successIndex = new Set();

  function recordSuccess(tenantId, actionId) {
    successIndex.add(`${tenantId}:${actionId}`);
  }

  /**
   * Internal store function that enforces immutability and persistence.
   */
  function storeReceipt(receipt) {
    // Assert schema validity
    assertValid('action_receipt', receipt);

    // Check immutability through repo if has/get exists
    if (typeof actionReceiptsRepo.has === 'function' && actionReceiptsRepo.has(receipt.receipt_id)) {
      throw new OmniError(
        ERROR_CODES.IDEMPOTENCY_CONFLICT,
        `Receipt "${receipt.receipt_id}" already exists and is immutable`
      );
    } else if (typeof actionReceiptsRepo.get === 'function') {
      try {
        const existing = actionReceiptsRepo.get(receipt.tenant_id, receipt.receipt_id);
        if (existing) {
          throw new OmniError(
            ERROR_CODES.IDEMPOTENCY_CONFLICT,
            `Receipt "${receipt.receipt_id}" already exists and is immutable`
          );
        }
      } catch (err) {
        if (err.code === ERROR_CODES.IDEMPOTENCY_CONFLICT) throw err;
        // ignore other errors from get (e.g. not found)
      }
    }

    // Persist receipt
    if (typeof actionReceiptsRepo.put === 'function') {
      actionReceiptsRepo.put(receipt);
    } else if (typeof actionReceiptsRepo.save === 'function') {
      actionReceiptsRepo.save(receipt);
    } else if (typeof actionReceiptsRepo.set === 'function') {
      actionReceiptsRepo.set(receipt.receipt_id, receipt);
    }

    if (receipt.outcome === 'SUCCESS') {
      recordSuccess(receipt.tenant_id, receipt.action_id);
    }

    return Object.freeze({ ...receipt });
  }

  /**
   * Creates and stores a SUCCESS action receipt.
   *
   * @param {object} params
   * @param {object|string} params.action - Action record or action object containing action_id and tenant_id
   * @param {number} [params.attempt=1] - Attempt number (>= 1)
   * @param {string} params.externalSystem - Name of target external system
   * @param {string|null} [params.externalRef=null] - External reference identifier
   * @param {any} [params.request={}] - Request payload
   * @param {any} [params.response=null] - Response payload
   * @param {object} [params.evidence={}] - Evidence object
   * @param {string} [params.receiptId] - Optional predefined receipt_id
   * @returns {object} Created receipt
   */
  function success(params = {}) {
    const {
      action,
      attempt = 1,
      externalSystem,
      externalRef = null,
      request = {},
      response = null,
      evidence = {},
      receiptId = null
    } = params;

    const actionId = (action && typeof action === 'object')
      ? (action.action_id || action.id)
      : (typeof action === 'string' ? action : null);

    const tenantId = (action && typeof action === 'object')
      ? (action.tenant_id || action.tenantId)
      : null;

    if (!actionId) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Action or action_id is required for action receipt'
      );
    }
    if (!tenantId) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'tenant_id is required on action for action receipt'
      );
    }
    if (!externalSystem || typeof externalSystem !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'externalSystem must be a non-empty string'
      );
    }

    // Rule: SUCCESS requires non-null externalRef OR evidence.local_record_id
    const hasExternalRef = typeof externalRef === 'string' && externalRef.trim().length > 0;
    const hasLocalRecordId = evidence && typeof evidence === 'object'
      && typeof evidence.local_record_id === 'string' && evidence.local_record_id.trim().length > 0;

    if (!hasExternalRef && !hasLocalRecordId) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Action receipt with outcome "SUCCESS" requires a non-null externalRef or evidence.local_record_id'
      );
    }

    const receipt_id = receiptId || (ids.newId ? ids.newId('rcp') : `rcp_${crypto.randomUUID()}`);
    const request_digest = computeDigest(request ?? {}) || crypto.createHash('sha256').update('{}').digest('hex');
    const response_digest = response !== undefined && response !== null ? computeDigest(response) : null;
    const issued_at = clock.iso ? clock.iso() : new Date().toISOString();

    const receipt = {
      receipt_id,
      action_id: actionId,
      tenant_id: tenantId,
      outcome: 'SUCCESS',
      external_system: externalSystem,
      external_ref: hasExternalRef ? externalRef : null,
      request_digest,
      response_digest,
      attempt: Number.isInteger(attempt) && attempt >= 1 ? attempt : 1,
      error: null,
      evidence: evidence && typeof evidence === 'object' ? evidence : {},
      issued_at
    };

    return storeReceipt(receipt);
  }

  /**
   * Creates and stores a FAILURE action receipt.
   *
   * @param {object} params
   * @param {object|string} params.action - Action record or action object
   * @param {number} [params.attempt=1] - Attempt number (>= 1)
   * @param {string} params.externalSystem - Name of target external system
   * @param {string|null} [params.externalRef=null] - External reference identifier
   * @param {any} [params.request={}] - Request payload
   * @param {any} [params.response=null] - Response payload
   * @param {object|string} params.error - Error details { code, message }
   * @param {object} [params.evidence={}] - Evidence object
   * @param {string} [params.receiptId] - Optional predefined receipt_id
   * @returns {object} Created receipt
   */
  function failure(params = {}) {
    const {
      action,
      attempt = 1,
      externalSystem,
      externalRef = null,
      request = {},
      response = null,
      error,
      evidence = {},
      receiptId = null
    } = params;

    const actionId = (action && typeof action === 'object')
      ? (action.action_id || action.id)
      : (typeof action === 'string' ? action : null);

    const tenantId = (action && typeof action === 'object')
      ? (action.tenant_id || action.tenantId)
      : null;

    if (!actionId) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Action or action_id is required for action receipt'
      );
    }
    if (!tenantId) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'tenant_id is required on action for action receipt'
      );
    }
    if (!externalSystem || typeof externalSystem !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'externalSystem must be a non-empty string'
      );
    }

    let errorObj = null;
    if (error && typeof error === 'object') {
      errorObj = {
        code: String(error.code || 'ACTION_FAILED'),
        message: String(error.message || 'Action execution failed')
      };
    } else if (typeof error === 'string') {
      errorObj = {
        code: 'ACTION_FAILED',
        message: error
      };
    } else {
      errorObj = {
        code: 'ACTION_FAILED',
        message: 'Action execution failed without detailed error'
      };
    }

    const receipt_id = receiptId || (ids.newId ? ids.newId('rcp') : `rcp_${crypto.randomUUID()}`);
    const request_digest = computeDigest(request ?? {}) || crypto.createHash('sha256').update('{}').digest('hex');
    const response_digest = response !== undefined && response !== null ? computeDigest(response) : null;
    const issued_at = clock.iso ? clock.iso() : new Date().toISOString();

    const receipt = {
      receipt_id,
      action_id: actionId,
      tenant_id: tenantId,
      outcome: 'FAILURE',
      external_system: externalSystem,
      external_ref: externalRef || null,
      request_digest,
      response_digest,
      attempt: Number.isInteger(attempt) && attempt >= 1 ? attempt : 1,
      error: errorObj,
      evidence: evidence && typeof evidence === 'object' ? evidence : {},
      issued_at
    };

    return storeReceipt(receipt);
  }

  /**
   * Checks whether a SUCCESS action receipt exists for a given tenant and action.
   *
   * @param {string} tenantId - Tenant identifier
   * @param {string} actionId - Action identifier
   * @returns {boolean}
   */
  function hasSuccessReceipt(tenantId, actionId) {
    if (!tenantId || !actionId) {
      return false;
    }
    if (successIndex.has(`${tenantId}:${actionId}`)) {
      return true;
    }

    // Check underlying repository if available
    if (typeof actionReceiptsRepo.findByAction === 'function') {
      const receipts = actionReceiptsRepo.findByAction(tenantId, actionId);
      if (Array.isArray(receipts)) {
        const has = receipts.some((r) => r.outcome === 'SUCCESS');
        if (has) {
          recordSuccess(tenantId, actionId);
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Retrieves an action receipt by ID enforcing tenant isolation.
   *
   * @param {string} tenantId - Tenant identifier
   * @param {string} receiptId - Receipt identifier
   * @returns {object|null}
   */
  function getReceipt(tenantId, receiptId) {
    if (!tenantId || !receiptId) {
      return null;
    }
    if (typeof actionReceiptsRepo.get === 'function') {
      return actionReceiptsRepo.get(tenantId, receiptId);
    }
    return null;
  }

  return {
    success,
    failure,
    hasSuccessReceipt,
    getReceipt,
    put: storeReceipt
  };
}

module.exports = {
  createReceiptWriter,
  canonicalJson,
  computeDigest
};
