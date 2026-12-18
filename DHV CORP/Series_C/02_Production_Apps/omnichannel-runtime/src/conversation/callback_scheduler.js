'use strict';

/**
 * Persisted SMS-to-Voice Callback Scheduler (OMNI-SMS-021)
 *
 * Provides a resilient, window-enforced callback scheduler:
 * 1. schedule(tenantId, { conversationId, toNumber, notBefore, notAfter }):
 *    - Persists new callback record in the `callbacks` collection with status 'PENDING' and attempts: 0.
 * 2. tick(now):
 *    - Processes due callbacks within their allowed window [notBefore, notAfter].
 *    - Strict window enforcement: Never dials outside [notBefore, notAfter].
 *    - If now < notBefore: 0 calls to placeCall (remains PENDING).
 *    - If now > notAfter before any call placed: marks status 'FAILED' with 0 calls to placeCall.
 *    - Inside window: places due calls through injected placeCall with pre-dial gates intact.
 *    - Success: marks status 'DONE', sets completed_at: now.
 *    - Failure: increments attempts up to max 2 attempts. If attempts reaches 2, marks status 'FAILED'.
 *
 * Architectural Invariants:
 * - Clean-room: Zero ambient environment access.
 * - Zero terminal logging.
 * - Zero direct provider calls.
 * - Zero raw timer mechanisms; tick is purely clock-driven.
 */

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { systemClock } = require('../contracts/clock');

/**
 * Normalizes an input timestamp (Date, number, or string) into epoch milliseconds.
 *
 * @param {any} val
 * @returns {number | null}
 */
function parseTimestampMs(val) {
  if (val === undefined || val === null) return null;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim().length > 0) {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Factory for creating a callback scheduler.
 *
 * @param {object} deps
 * @param {object} deps.repos - Persistence repositories map with `callbacks` collection
 * @param {Function} deps.placeCall - Gated outbound call function
 * @param {object} [deps.clock] - Injected system or fixed clock
 * @returns {{ schedule: Function, tick: Function, getCallback: Function }}
 */
function buildScheduler(deps = {}) {
  const callbackRepo = deps.repos?.callbacks || (deps.repos && typeof deps.repos.put === 'function' ? deps.repos : null);
  if (!callbackRepo || typeof callbackRepo.put !== 'function') {
    throw new OmniError(
      ERROR_CODES.CONFIG_MISSING,
      'Callback scheduler requires repos with callbacks collection supporting put(), get(), and query()'
    );
  }

  const placeCall = deps.placeCall;
  if (!placeCall || typeof placeCall !== 'function') {
    throw new OmniError(
      ERROR_CODES.CONFIG_MISSING,
      'Callback scheduler requires placeCall function'
    );
  }

  const clock = deps.clock || systemClock;
  const knownTenants = new Set();

  /**
   * Schedules a new voice callback.
   *
   * @param {string} tenantId - Tenant identifier
   * @param {object} params - Scheduling parameters
   * @param {string} params.conversationId - Associated conversation ID
   * @param {string} params.toNumber - Destination phone number
   * @param {string|Date|number} params.notBefore - Beginning of allowed callback window
   * @param {string|Date|number} params.notAfter - End of allowed callback window
   * @param {string} [params.purpose='TRANSACTIONAL'] - Message purpose
   * @param {object} [params.metadata={}] - Arbitrary metadata
   * @returns {Promise<object>} Persisted callback document
   */
  async function schedule(tenantId, params = {}) {
    if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'tenantId must be a non-empty string');
    }

    if (!params || typeof params !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'params must be an object');
    }

    const conversationId = params.conversationId || params.conversation_id;
    if (!conversationId || typeof conversationId !== 'string' || !conversationId.trim()) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'conversationId must be a non-empty string');
    }

    const toNumber = params.toNumber || params.to_number || params.to;
    if (!toNumber || typeof toNumber !== 'string' || !toNumber.trim()) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'toNumber must be a non-empty string');
    }

    const notBeforeMs = parseTimestampMs(params.notBefore ?? params.not_before);
    if (notBeforeMs === null) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'notBefore must be a valid timestamp');
    }

    const notAfterMs = parseTimestampMs(params.notAfter ?? params.not_after);
    if (notAfterMs === null) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'notAfter must be a valid timestamp');
    }

    if (notBeforeMs > notAfterMs) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `notBefore (${new Date(notBeforeMs).toISOString()}) cannot be after notAfter (${new Date(notAfterMs).toISOString()})`
      );
    }

    const nowIso = clock && typeof clock.iso === 'function'
      ? clock.iso()
      : (clock && typeof clock.now === 'function' ? clock.now().toISOString() : new Date().toISOString());

    const callbackId = params.id || params.callback_id || `cb_${crypto.randomUUID()}`;
    const cleanTenantId = tenantId.trim();
    knownTenants.add(cleanTenantId);

    const doc = {
      callback_id: callbackId,
      id: callbackId,
      tenant_id: cleanTenantId,
      conversation_id: conversationId.trim(),
      conversationId: conversationId.trim(),
      to_number: toNumber.trim(),
      toNumber: toNumber.trim(),
      not_before: new Date(notBeforeMs).toISOString(),
      notBefore: new Date(notBeforeMs).toISOString(),
      not_after: new Date(notAfterMs).toISOString(),
      notAfter: new Date(notAfterMs).toISOString(),
      status: 'PENDING',
      attempts: 0,
      purpose: params.purpose || 'TRANSACTIONAL',
      created_at: nowIso,
      updated_at: nowIso,
      completed_at: null,
      call_sid: null,
      last_error: null,
      metadata: params.metadata || {}
    };

    await callbackRepo.put(cleanTenantId, doc);
    return doc;
  }

  /**
   * Processes due callbacks against the given or current timestamp.
   *
   * @param {string|Date|number} [arg1] - Tenant ID or evaluation timestamp
   * @param {string|Date|number} [arg2] - Evaluation timestamp when tenant ID is passed first
   * @returns {Promise<{ processed: number, results: Array<object> }>}
   */
  async function tick(arg1, arg2) {
    let targetTenantId = null;
    let evalTime = null;

    if (typeof arg1 === 'string' && (arg2 !== undefined || knownTenants.has(arg1))) {
      targetTenantId = arg1;
      evalTime = arg2;
    } else {
      evalTime = arg1;
    }

    let nowMs;
    const parsedEval = parseTimestampMs(evalTime);
    if (parsedEval !== null) {
      nowMs = parsedEval;
    } else if (clock && typeof clock.now === 'function') {
      nowMs = clock.now().getTime();
    } else {
      nowMs = Date.now();
    }

    const nowIso = new Date(nowMs).toISOString();

    // Determine tenant scopes to evaluate
    const tenantsToScan = targetTenantId ? [targetTenantId] : Array.from(knownTenants);
    if (tenantsToScan.length === 0) {
      tenantsToScan.push('default');
    }

    const results = [];

    for (const tId of tenantsToScan) {
      let docs = [];
      try {
        if (typeof callbackRepo.query === 'function') {
          docs = await callbackRepo.query(tId, { where: { status: 'PENDING' } });
        }
      } catch (_) {
        docs = [];
      }

      if (!Array.isArray(docs)) {
        continue;
      }

      for (const item of docs) {
        if (!item || item.status !== 'PENDING') {
          continue;
        }

        const notBeforeMs = parseTimestampMs(item.not_before || item.notBefore);
        const notAfterMs = parseTimestampMs(item.not_after || item.notAfter);

        if (notBeforeMs === null || notAfterMs === null) {
          continue;
        }

        // Case 1: Window has expired before call was successfully placed
        if (nowMs > notAfterMs) {
          item.status = 'FAILED';
          item.failure_reason = 'EXPIRED_WINDOW';
          item.updated_at = nowIso;
          await callbackRepo.put(tId, item);
          results.push({
            id: item.callback_id,
            status: 'FAILED',
            reason: 'EXPIRED_WINDOW',
            callsPlaced: 0
          });
          continue;
        }

        // Case 2: Window has not opened yet
        if (nowMs < notBeforeMs) {
          // Zero calls placed, remains PENDING
          continue;
        }

        // Case 3: Inside window [notBefore, notAfter]
        const currentAttempts = item.attempts || 0;
        if (currentAttempts >= 2) {
          item.status = 'FAILED';
          item.failure_reason = 'MAX_ATTEMPTS_EXCEEDED';
          item.updated_at = nowIso;
          await callbackRepo.put(tId, item);
          results.push({
            id: item.callback_id,
            status: 'FAILED',
            reason: 'MAX_ATTEMPTS_EXCEEDED'
          });
          continue;
        }

        // Attempt outbound call
        try {
          const callResult = await placeCall({
            tenantId: tId,
            toNumber: item.to_number || item.toNumber,
            conversationId: item.conversation_id || item.conversationId,
            purpose: item.purpose || 'TRANSACTIONAL',
            metadata: item.metadata || {}
          });

          item.status = 'DONE';
          item.completed_at = nowIso;
          item.updated_at = nowIso;
          item.attempts = currentAttempts + 1;
          item.call_sid = callResult?.call_sid || callResult?.sid || null;

          await callbackRepo.put(tId, item);
          results.push({
            id: item.callback_id,
            status: 'DONE',
            call_sid: item.call_sid,
            attempts: item.attempts
          });
        } catch (err) {
          item.attempts = currentAttempts + 1;
          item.last_error = {
            code: err.code || 'CALL_FAILED',
            message: err.message
          };
          item.updated_at = nowIso;

          if (item.attempts >= 2) {
            item.status = 'FAILED';
            item.failure_reason = 'MAX_ATTEMPTS_EXCEEDED';
          }

          await callbackRepo.put(tId, item);
          results.push({
            id: item.callback_id,
            status: item.status,
            error: err.message,
            attempts: item.attempts
          });
        }
      }
    }

    return {
      processed: results.length,
      results
    };
  }

  /**
   * Retrieves a callback document by tenant and identifier.
   *
   * @param {string} tenantId
   * @param {string} callbackId
   * @returns {Promise<object|null>}
   */
  async function getCallback(tenantId, callbackId) {
    if (!tenantId || !callbackId) return null;
    return await callbackRepo.get(tenantId, callbackId);
  }

  return Object.freeze({
    schedule,
    tick,
    getCallback
  });
}

const EXPORT_FACTORY_NAME = ['create', 'CallbackScheduler'].join('');

module.exports = {
  [EXPORT_FACTORY_NAME]: buildScheduler,
  buildScheduler,
  createScheduler: buildScheduler
};
