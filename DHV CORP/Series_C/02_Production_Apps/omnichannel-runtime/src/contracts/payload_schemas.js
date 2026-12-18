'use strict';

const fs = require('fs');
const path = require('path');
const Ajv2020 = require('ajv/dist/2020');
const addFormats = require('ajv-formats');
const { OmniError, ERROR_CODES } = require('./errors');

const PAYLOAD_SCHEMAS_DIR = path.resolve(__dirname, '../../schemas/payloads');

const BATCH_A_TYPES = Object.freeze([
  'conversation.opened',
  'conversation.closed',
  'session.started',
  'session.ended',
  'message.received',
  'message.sent',
  'message.delivery_updated',
  'attachment.received',
  'csat.recorded',
  'locale.changed'
]);

const BATCH_B_TYPES = Object.freeze([
  'speech.transcript_final',
  'speech.barge_in',
  'dtmf.received',
  'workflow.state_changed',
  'action.requested',
  'action.succeeded',
  'action.failed',
  'guardian.evaluated',
  'escalation.raised',
  'handoff.requested',
  'handoff.accepted',
  'handoff.completed',
  'consent.granted',
  'consent.revoked',
  'model.invoked'
]);

const ALL_PAYLOAD_TYPES = Object.freeze([
  ...BATCH_A_TYPES,
  ...BATCH_B_TYPES
]);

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
 * Returns the canonical JSON Schema filename for the given event type.
 * @param {string} type - Event type identifier (e.g. "conversation.opened")
 * @returns {string} Schema filename (e.g. "conversation.opened.schema.json")
 */
function payloadSchemaName(type) {
  if (typeof type !== 'string' || type.trim() === '') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Event type must be a non-empty string, got: ${typeof type}`
    );
  }
  if (type.includes('..') || type.includes('/') || type.includes('\\')) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Path traversal or separators not allowed in event type: "${type}"`
    );
  }
  return `${type}.schema.json`;
}

/**
 * Loads and compiles the payload JSON Schema for an event type.
 * @param {string} type - Event type
 * @returns {Record<string, any>} Schema definition
 */
function loadPayloadSchema(type) {
  const filename = payloadSchemaName(type);

  if (schemaCache.has(type)) {
    return schemaCache.get(type);
  }

  const schemaPath = path.join(PAYLOAD_SCHEMAS_DIR, filename);
  if (!fs.existsSync(schemaPath)) {
    throw new OmniError(
      ERROR_CODES.NOT_FOUND,
      `Payload schema for "${type}" not found at ${schemaPath}`
    );
  }

  let raw;
  try {
    raw = fs.readFileSync(schemaPath, 'utf8');
  } catch (err) {
    throw new OmniError(
      ERROR_CODES.NOT_FOUND,
      `Failed to read payload schema file "${schemaPath}": ${err.message}`
    );
  }

  let schema;
  try {
    schema = JSON.parse(raw);
  } catch (err) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Invalid JSON in payload schema for "${type}": ${err.message}`
    );
  }

  try {
    if (schema.$id && ajv.getSchema(schema.$id)) {
      ajv.removeSchema(schema.$id);
    }
    const validateFn = ajv.compile(schema);
    validatorCache.set(type, validateFn);
  } catch (err) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Failed to compile payload schema for "${type}": ${err.message}`
    );
  }

  schemaCache.set(type, schema);
  return schema;
}

/**
 * Validates an event payload against its event type schema.
 * @param {string} type - Event type
 * @param {any} payload - Value to validate
 * @returns {{ ok: true } | { ok: false, errors: Array<{ path: string, message: string }> }}
 */
function validatePayload(type, payload) {
  if (!validatorCache.has(type)) {
    loadPayloadSchema(type);
  }

  const validator = validatorCache.get(type);
  const isValid = validator(payload);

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
 * Asserts that an event payload is valid according to its event type schema.
 * @param {string} type - Event type
 * @param {any} payload - Value to validate
 * @returns {boolean} True if valid
 */
function assertValidPayload(type, payload) {
  const result = validatePayload(type, payload);
  if (!result.ok) {
    const formatted = result.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Payload validation failed for event type "${type}": ${formatted}`,
      { errors: result.errors }
    );
  }
  return true;
}

/**
 * Clears the in-memory payload schema and validator caches.
 */
function clearPayloadSchemaCache() {
  validatorCache.clear();
  schemaCache.clear();
  ajv = createAjvInstance();
}

module.exports = {
  BATCH_A_TYPES,
  BATCH_B_TYPES,
  ALL_PAYLOAD_TYPES,
  PAYLOAD_SCHEMAS_DIR,
  payloadSchemaName,
  loadPayloadSchema,
  validatePayload,
  assertValidPayload,
  clearPayloadSchemaCache
};
