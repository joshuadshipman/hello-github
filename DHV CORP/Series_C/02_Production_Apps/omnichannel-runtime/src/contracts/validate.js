'use strict';

const fs = require('fs');
const path = require('path');
const Ajv2020 = require('ajv/dist/2020');
const addFormats = require('ajv-formats');
const { OmniError, ERROR_CODES } = require('./errors');

const SCHEMAS_DIR = path.resolve(__dirname, '../../schemas');

function createAjvInstance() {
  const instance = new Ajv2020({
    allErrors: true,
    strict: false
  });
  addFormats(instance);
  return instance;
}

let ajv = createAjvInstance();

const validatorCache = new Map();
const schemaCache = new Map();

/**
 * Validates that a schema name does not contain path traversal characters.
 * @param {string} name
 */
function assertValidSchemaName(name) {
  if (typeof name !== 'string' || name.trim() === '') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Schema name must be a non-empty string, got: ${typeof name}`
    );
  }
  if (name.includes('..') || name.includes('/') || name.includes('\\')) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Path traversal or separators not allowed in schema name: "${name}"`
    );
  }
}

/**
 * Loads and compiles a JSON Schema from schemas/<name>.schema.json.
 * @param {string} name - Schema name (without .schema.json)
 * @returns {Record<string, any>} Parsed schema object
 */
function loadSchema(name) {
  assertValidSchemaName(name);

  if (schemaCache.has(name)) {
    return schemaCache.get(name);
  }

  const schemaPath = path.join(SCHEMAS_DIR, `${name}.schema.json`);
  if (!fs.existsSync(schemaPath)) {
    throw new OmniError(
      ERROR_CODES.NOT_FOUND,
      `Schema "${name}" not found at ${schemaPath}`
    );
  }

  let raw;
  try {
    raw = fs.readFileSync(schemaPath, 'utf8');
  } catch (err) {
    throw new OmniError(
      ERROR_CODES.NOT_FOUND,
      `Failed to read schema file "${schemaPath}": ${err.message}`
    );
  }

  let schema;
  try {
    schema = JSON.parse(raw);
  } catch (err) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Invalid JSON in schema "${name}": ${err.message}`
    );
  }

  try {
    if (schema.$id && ajv.getSchema(schema.$id)) {
      ajv.removeSchema(schema.$id);
    }
    const validateFn = ajv.compile(schema);
    validatorCache.set(name, validateFn);
  } catch (err) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Failed to compile JSON Schema "${name}": ${err.message}`
    );
  }

  schemaCache.set(name, schema);
  return schema;
}

/**
 * Validates a value against the named JSON Schema.
 * @param {string} name - Schema name
 * @param {any} value - Value to validate
 * @returns {{ ok: true } | { ok: false, errors: Array<{ path: string, message: string }> }}
 */
function validate(name, value) {
  if (!validatorCache.has(name)) {
    loadSchema(name);
  }

  const validator = validatorCache.get(name);
  const isValid = validator(value);

  if (isValid) {
    return { ok: true };
  }

  const errors = (validator.errors || []).map((err) => {
    let errPath = err.instancePath || '/';
    if (err.keyword === 'additionalProperties' && err.params && err.params.additionalProperty) {
      errPath = errPath === '/' ? `/${err.params.additionalProperty}` : `${errPath}/${err.params.additionalProperty}`;
    }
    return {
      path: errPath,
      message: err.message || 'validation failed'
    };
  });

  return {
    ok: false,
    errors
  };
}

/**
 * Asserts that a value is valid according to the named JSON Schema, throwing an OmniError if invalid.
 * @param {string} name - Schema name
 * @param {any} value - Value to validate
 * @returns {boolean} True if valid
 */
function assertValid(name, value) {
  const result = validate(name, value);
  if (!result.ok) {
    const formatted = result.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Validation failed for schema "${name}": ${formatted}`,
      { errors: result.errors }
    );
  }
  return true;
}

/**
 * Clears the in-memory schema and validator caches.
 */
function clearSchemaCache() {
  validatorCache.clear();
  schemaCache.clear();
  ajv = createAjvInstance();
}

module.exports = {
  loadSchema,
  validate,
  assertValid,
  clearSchemaCache
};
