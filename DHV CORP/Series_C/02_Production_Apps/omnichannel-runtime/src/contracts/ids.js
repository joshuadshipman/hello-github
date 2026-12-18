'use strict';

const crypto = require('crypto');

const ID_PREFIXES = Object.freeze([
  'ten',
  'cus',
  'cid',
  'cnv',
  'ses',
  'evt',
  'msg',
  'att',
  'wfs',
  'act',
  'rcp',
  'esc',
  'hnd',
  'con',
  'prm',
  'agv',
  'inv',
  'evr',
  'aud',
  'fnd',
  'kns'
]);

/**
 * Generates a new identifier with the given prefix and a standard UUIDv4.
 * @param {string} prefix
 * @returns {string}
 */
function newId(prefix) {
  if (typeof prefix !== 'string' || !ID_PREFIXES.includes(prefix)) {
    const safe = typeof prefix === 'string' ? prefix : Object.prototype.toString.call(prefix);
    throw new Error(`Invalid id prefix: "${safe}". Must be one of: ${ID_PREFIXES.join(', ')}`);
  }
  return `${prefix}_${crypto.randomUUID()}`;
}

const UUID_SUFFIX = '_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
const ANY_PREFIX_REGEX = new RegExp(`^(${ID_PREFIXES.join('|')})${UUID_SUFFIX}`, 'i');
const PREFIX_REGEX_CACHE = new Map(
  ID_PREFIXES.map((p) => [p, new RegExp(`^${p}${UUID_SUFFIX}`, 'i')])
);

/**
 * Checks whether a given value is a valid identifier.
 * If prefix is supplied, checks that value has that specific prefix.
 * Pass 6 hardening: prefix is matched against a precompiled, whitelisted
 * regex cache only -- untrusted/adversarial prefix input (regex metachars,
 * ReDoS payloads, non-string objects from a malformed webhook body) can
 * never reach RegExp construction, so checkout/dispatch callers (Stripe,
 * Gumroad, Twilio) can pass raw request data here without risk of a crash
 * or stall on the hot path.
 * @param {any} value
 * @param {string} [prefix]
 * @returns {boolean}
 */
function isId(value, prefix) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 256) {
    return false;
  }
  if (prefix !== undefined) {
    if (typeof prefix !== 'string') {
      return false;
    }
    const regex = PREFIX_REGEX_CACHE.get(prefix);
    return regex ? regex.test(value) : false;
  }
  return ANY_PREFIX_REGEX.test(value);
}

module.exports = Object.freeze({
  ID_PREFIXES,
  newId,
  isId
});
