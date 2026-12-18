'use strict';

/**
 * Declarative Workflow Definition Loader (OMNI-FND-033)
 *
 * Implements schema validation, path traversal immunity, deterministic
 * cross-platform content hashing (LF/CRLF normalized), and semantic graph validation.
 *
 * Architectural Invariants:
 * - Clean-room: Zero ambient environment access.
 * - Zero terminal logging.
 * - Immutability: Loaded definitions are deep-frozen.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { validate } = require('../contracts/validate');

const DEFAULT_WORKFLOWS_DIR = path.resolve(__dirname, '../../workflows');

/**
 * Recursively deep-freezes an object.
 *
 * @template T
 * @param {T} obj
 * @returns {T}
 */
function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  Object.freeze(obj);
  for (const key of Object.getOwnPropertyNames(obj)) {
    const val = obj[key];
    if (val !== null && typeof val === 'object' && !Object.isFrozen(val)) {
      deepFreeze(val);
    }
  }
  return obj;
}

/**
 * Validates the semantic graph integrity of a workflow definition.
 * Detects missing start_step and unknown goto targets in branch transitions or default_next.
 *
 * @param {object} definition - Parsed workflow definition object
 * @returns {string[]} Array of semantic error problem strings
 */
function validateWorkflowSemantics(definition) {
  const problems = [];
  if (!definition || typeof definition !== 'object') {
    return ['definition must be an object'];
  }

  const steps = definition.steps || {};
  const startStep = definition.start_step;

  if (startStep && !steps[startStep]) {
    problems.push(`start_step points to unknown step: "${startStep}"`);
  }

  for (const [stepId, stepDef] of Object.entries(steps)) {
    if (!stepDef || typeof stepDef !== 'object') continue;

    // Validate default_next target if provided
    if (stepDef.default_next !== null && stepDef.default_next !== undefined) {
      if (!steps[stepDef.default_next]) {
        problems.push(`step "${stepId}" default_next points to unknown step "${stepDef.default_next}"`);
      }
    }

    // Validate next conditional branch goto targets
    if (Array.isArray(stepDef.next)) {
      for (let i = 0; i < stepDef.next.length; i++) {
        const branch = stepDef.next[i];
        if (branch && branch.goto) {
          if (!steps[branch.goto]) {
            problems.push(`step "${stepId}" branch[${i}] goto points to unknown step "${branch.goto}"`);
          }
        }
      }
    }
  }

  return problems;
}

/**
 * Asserts that a workflow definition satisfies schema and semantic graph invariants.
 *
 * @param {object} definition - Workflow definition object
 * @returns {object} The validated definition
 * @throws {OmniError} VALIDATION_FAILED if invalid
 */
function assertWorkflowDefinition(definition) {
  const schemaResult = validate('workflow_definition', definition);
  if (!schemaResult.ok) {
    const problems = (schemaResult.errors || []).map((e) => `${e.path}: ${e.message}`);
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Workflow definition failed schema validation: ${problems.join('; ')}`,
      { problems, errors: schemaResult.errors }
    );
  }

  const semanticProblems = validateWorkflowSemantics(definition);
  if (semanticProblems.length > 0) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Workflow definition failed semantic validation: ${semanticProblems.join('; ')}`,
      { problems: semanticProblems }
    );
  }

  return definition;
}

/**
 * Loads, normalizes, validates, and deep-freezes a declarative workflow definition.
 *
 * @param {string} id - Workflow identifier (alphanumeric, no path traversal)
 * @param {number} version - Integer version >= 1
 * @param {object} [options={}] - Optional loader configuration
 * @param {string} [options.dir] - Custom directory containing workflow JSON files
 * @returns {{ definition: object, contentSha256: string }}
 * @throws {OmniError} VALIDATION_FAILED or NOT_FOUND
 */
function loadWorkflow(id, version, options = {}) {
  // Pre-flight validation: must reject invalid id or version WITHOUT filesystem access
  if (typeof id !== 'string' || !id.trim() || id.includes('..') || id.includes('/') || id.includes('\\')) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Invalid workflow id "${id}": must be a non-empty string without path traversal or separators`
    );
  }

  if (typeof version !== 'number' || !Number.isInteger(version) || version <= 0) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Invalid workflow version "${version}": must be an integer >= 1`
    );
  }

  const baseDir = options.dir || DEFAULT_WORKFLOWS_DIR;
  const filename = `${id}.v${version}.json`;
  const filePath = path.join(baseDir, filename);

  if (!fs.existsSync(filePath)) {
    throw new OmniError(
      ERROR_CODES.NOT_FOUND,
      `Workflow definition "${filename}" not found at ${filePath}`
    );
  }

  let rawContent;
  try {
    rawContent = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    throw new OmniError(
      ERROR_CODES.NOT_FOUND,
      `Failed to read workflow definition file "${filePath}": ${err.message}`
    );
  }

  // Cross-platform deterministic hashing: normalize LF and CRLF line endings
  const normalizedContent = rawContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const contentSha256 = crypto.createHash('sha256').update(normalizedContent, 'utf8').digest('hex');

  let parsed;
  try {
    parsed = JSON.parse(rawContent);
  } catch (err) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Invalid JSON syntax in workflow definition "${filename}": ${err.message}`,
      { problems: [`JSON parse error: ${err.message}`] }
    );
  }

  assertWorkflowDefinition(parsed);
  deepFreeze(parsed);

  return {
    definition: parsed,
    contentSha256
  };
}

module.exports = {
  loadWorkflow,
  assertWorkflowDefinition,
  validateWorkflowSemantics,
  deepFreeze
};
