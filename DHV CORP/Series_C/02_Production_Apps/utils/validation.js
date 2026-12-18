'use strict';

const REQUIRED_FIELDS = ['integrationName', 'sourceSystem', 'targetSystem', 'aiModel'];
const SAFE_NAME_RE = /^[A-Za-z0-9_]+$/;
const MAX_CONFIG_BYTES = 10 * 1024; // 10 KB — see adversarial vector 3 in the target module

/**
 * Validate an integration config object. Throws on any violation.
 * @param {Object} config
 */
function validateConfig(config) {
  if (!config || typeof config !== 'object') {
    throw new Error('validateConfig: config must be an object');
  }

  for (const field of REQUIRED_FIELDS) {
    if (!config[field] || typeof config[field] !== 'string' || !config[field].trim()) {
      throw new Error(`validateConfig: missing required field "${field}"`);
    }
  }

  if (!SAFE_NAME_RE.test(config.integrationName)) {
    throw new Error('validateConfig: integrationName must be alphanumeric/underscore only (path-traversal guard)');
  }

  const size = Buffer.byteLength(JSON.stringify(config), 'utf8');
  if (size > MAX_CONFIG_BYTES) {
    throw new Error(`validateConfig: config exceeds ${MAX_CONFIG_BYTES} byte limit (got ${size})`);
  }
}

module.exports = { validateConfig, REQUIRED_FIELDS, SAFE_NAME_RE, MAX_CONFIG_BYTES };
