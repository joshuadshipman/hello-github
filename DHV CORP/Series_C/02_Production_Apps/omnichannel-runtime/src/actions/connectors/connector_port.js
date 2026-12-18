'use strict';

const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * List of canonical methods required on any SystemOfRecordPort implementation.
 */
const REQUIRED_SOR_METHODS = Object.freeze([
  'findCustomer',
  'getPolicyOrCase',
  'getClaimOrServiceStatus',
  'createLead',
  'createIntake',
  'updateContact',
  'bookAppointment',
  'rescheduleAppointment',
  'cancelAppointment',
  'createTask',
  'createTicket'
]);

/**
 * Hard cap on prototype-chain walk depth per method lookup. Bounds worst-case
 * latency to O(REQUIRED_SOR_METHODS.length * MAX_PROTO_CHAIN_DEPTH) even when
 * a candidate is an adversarial Proxy that fabricates an unbounded chain.
 */
const MAX_PROTO_CHAIN_DEPTH = 64;

/**
 * Deterministic dispatch budget (ms). Revenue-path connectors (Stripe,
 * Gumroad, Twilio) must resolve or be treated as unavailable within this
 * window so a slow/hung provider call never stalls the conversation runtime.
 */
const PORT_DISPATCH_TIMEOUT_MS = 50;

/**
 * @typedef {object} SystemOfRecordResult
 * @property {string|null} external_ref - Canonical identifier in the external system of record
 * @property {object|null} data - Entity payload or query result
 */

/**
 * @typedef {object} SystemOfRecordPort
 * @property {(query: object, tenantCtx?: object) => Promise<SystemOfRecordResult>} findCustomer
 * @property {(id: string, tenantCtx?: object) => Promise<SystemOfRecordResult>} getPolicyOrCase
 * @property {(id: string, tenantCtx?: object) => Promise<SystemOfRecordResult>} getClaimOrServiceStatus
 * @property {(data: object, tenantCtx?: object) => Promise<SystemOfRecordResult>} createLead
 * @property {(data: object, tenantCtx?: object) => Promise<SystemOfRecordResult>} createIntake
 * @property {(id: string, data: object, tenantCtx?: object) => Promise<SystemOfRecordResult>} updateContact
 * @property {(data: object, tenantCtx?: object) => Promise<SystemOfRecordResult>} bookAppointment
 * @property {(id: string, data: object, tenantCtx?: object) => Promise<SystemOfRecordResult>} rescheduleAppointment
 * @property {(id: string, tenantCtx?: object) => Promise<SystemOfRecordResult>} cancelAppointment
 * @property {(data: object, tenantCtx?: object) => Promise<SystemOfRecordResult>} createTask
 * @property {(data: object, tenantCtx?: object) => Promise<SystemOfRecordResult>} createTicket
 */

/**
 * Resolves whether `method` is a real, own-or-inherited function on `candidate`,
 * refusing to treat a hit on the bare Object.prototype / Function.prototype root
 * as satisfying the contract. That guard defeats prototype-pollution attacks
 * where an attacker assigns e.g. `Object.prototype.findCustomer = () => {}` to
 * make an unrelated `{}` falsely pass validation and get wired into revenue
 * dispatch (booking/checkout/ticket creation) paths.
 *
 * Any error thrown while walking the chain (adversarial Proxy traps) is treated
 * as "method not present" (fail-closed), never as "method present".
 *
 * @param {any} candidate
 * @param {string} method
 * @returns {boolean}
 */
function hasGenuineMethod(candidate, method) {
  try {
    const value = candidate[method];
    if (typeof value !== 'function') {
      return false;
    }

    let owner = candidate;
    let depth = 0;
    while (owner != null && depth < MAX_PROTO_CHAIN_DEPTH) {
      if (Object.prototype.hasOwnProperty.call(owner, method)) {
        return owner !== Object.prototype && owner !== Function.prototype;
      }
      owner = Object.getPrototypeOf(owner);
      depth += 1;
    }

    // Chain exhausted the depth cap or terminated without locating an owner
    // for a property that nonetheless read as a function (e.g. a Proxy `get`
    // trap fabricating a value without a matching `getOwnPropertyDescriptor`
    // anywhere in its reported chain). Fail closed rather than trust it.
    return false;
  } catch (_err) {
    return false;
  }
}

/**
 * Validates whether an object conforms to the SystemOfRecordPort contract.
 *
 * @param {any} candidate
 * @returns {{ valid: boolean, missing: string[] }}
 */
function validateSystemOfRecordPort(candidate) {
  if (candidate === null || candidate === undefined) {
    return Object.freeze({ valid: false, missing: [...REQUIRED_SOR_METHODS] });
  }

  const candidateType = typeof candidate;
  if (candidateType !== 'object' && candidateType !== 'function') {
    return Object.freeze({ valid: false, missing: [...REQUIRED_SOR_METHODS] });
  }

  const missing = [];
  for (const method of REQUIRED_SOR_METHODS) {
    if (!hasGenuineMethod(candidate, method)) {
      missing.push(method);
    }
  }

  return Object.freeze({
    valid: missing.length === 0,
    missing
  });
}

/**
 * Asserts that candidate implements the SystemOfRecordPort contract.
 *
 * @param {any} candidate
 * @throws {OmniError}
 */
function assertSystemOfRecordPort(candidate) {
  const result = validateSystemOfRecordPort(candidate);
  if (!result.valid) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `SystemOfRecordPort contract violation: missing required method(s): ${result.missing.join(', ')}`
    );
  }
}

/**
 * Dispatches a single call to a validated SystemOfRecordPort method under a
 * deterministic latency budget, converting both provider timeouts and
 * provider-thrown errors into a typed `OmniError` instead of letting a hung
 * or throwing revenue connector (Stripe checkout, Gumroad checkout, Twilio
 * dispatch, etc.) propagate an unhandled rejection into the runtime.
 *
 * Fails closed: an unknown method, a non-function target, or a port that
 * fails `assertSystemOfRecordPort` all raise before any call is attempted.
 *
 * @param {SystemOfRecordPort} port
 * @param {string} method - Must be one of REQUIRED_SOR_METHODS
 * @param {any[]} args - Positional arguments forwarded to the port method
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<SystemOfRecordResult>}
 * @throws {OmniError}
 */
async function dispatchToPort(port, method, args = [], options = {}) {
  if (!REQUIRED_SOR_METHODS.includes(method)) {
    throw new OmniError(
      ERROR_CODES.UNSUPPORTED,
      `SystemOfRecordPort dispatch rejected: "${String(method)}" is not a recognized port method`
    );
  }

  assertSystemOfRecordPort(port);

  if (!Array.isArray(args)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'SystemOfRecordPort dispatch rejected: args must be an array'
    );
  }

  const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
    ? options.timeoutMs
    : PORT_DISPATCH_TIMEOUT_MS;

  let timer;
  const timeoutPromise = new Promise((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new OmniError(
        ERROR_CODES.TIMEOUT,
        `SystemOfRecordPort dispatch for "${method}" exceeded ${timeoutMs}ms budget`,
        { method }
      ));
    }, timeoutMs);
  });

  try {
    const callPromise = Promise.resolve().then(() => port[method](...args));
    return await Promise.race([callPromise, timeoutPromise]);
  } catch (err) {
    if (err instanceof OmniError) {
      throw err;
    }
    throw new OmniError(
      ERROR_CODES.PROVIDER_UNAVAILABLE,
      `SystemOfRecordPort dispatch for "${method}" failed: ${err && err.message ? err.message : String(err)}`,
      { method }
    );
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  REQUIRED_SOR_METHODS,
  PORT_DISPATCH_TIMEOUT_MS,
  validateSystemOfRecordPort,
  assertSystemOfRecordPort,
  dispatchToPort
};
