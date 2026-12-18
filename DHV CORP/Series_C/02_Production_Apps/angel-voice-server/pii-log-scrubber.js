'use strict';
/**
 * PII-safe logging wrapper for angel-voice-server call telemetry (GL-SEC-04).
 * Deep-scrubs SSN / credit-card / phone / email patterns from every string
 * field of a log payload before it reaches stdout, so raw caller PII never
 * lands in voice server logs.
 */

const { redactPii } = require('./specialist-security-gate');

function scrubValue(value, seen) {
  if (typeof value === 'string') return redactPii(value);
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, seen));
  if (value && typeof value === 'object') {
    if (seen.has(value)) return '[CIRCULAR]';
    seen.add(value);
    const out = {};
    for (const key of Object.keys(value)) {
      out[key] = scrubValue(value[key], seen);
    }
    return out;
  }
  return value;
}

/**
 * Returns a deep-copied, PII-scrubbed version of a log payload object.
 * @param {object} obj
 * @returns {object}
 */
function scrubObjectPii(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  return scrubValue(obj, new Set());
}

/**
 * Wraps a raw (ev, data) logger function so every call is PII-scrubbed
 * before reaching the underlying sink (console, file, telemetry pipe).
 * @param {(ev: string, data: object) => void} baseLog
 * @returns {(ev: string, data: object) => void}
 */
function createSafeLogger(baseLog) {
  if (typeof baseLog !== 'function') {
    throw new TypeError('baseLog must be a function');
  }
  return function safeLog(ev, data) {
    const scrubbed = data && typeof data === 'object' ? scrubObjectPii(data) : data;
    return baseLog(ev, scrubbed);
  };
}

module.exports = { scrubObjectPii, createSafeLogger };
