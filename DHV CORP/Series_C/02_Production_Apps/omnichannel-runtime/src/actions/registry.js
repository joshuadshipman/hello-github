'use strict';

const Ajv2020 = require('ajv/dist/2020');
const addFormats = require('ajv-formats');
const { assertValid } = require('../contracts/validate');
const { OmniError, ERROR_CODES } = require('../contracts/errors');

function createAjvInstance() {
  const instance = new Ajv2020({
    allErrors: true,
    strict: false
  });
  addFormats(instance);
  return instance;
}

/**
 * Creates a new ActionRegistry instance for managing executable actions.
 * @param {object} [options={}]
 * @returns {object} ActionRegistry
 */
function createActionRegistry(options = {}) {
  const ajv = options.ajv || createAjvInstance();
  const actions = new Map(); // key: `${name}@${version}` -> entry
  const actionsByName = new Map(); // key: name -> array of entries
  const tenantOverrides = new Map(); // key: `${tenantId}:${name}` -> boolean

  /**
   * Registers an action definition and its execution handler.
   * Validates the definition against action_definition schema and compiles IO schemas.
   *
   * @param {object} def - Action definition object
   * @param {Function} handler - Async or sync execution handler function
   * @returns {object} The registered action entry
   */
  function register(def, handler) {
    if (!def || typeof def !== 'object') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Action definition must be a non-null object'
      );
    }

    if (typeof handler !== 'function') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Action handler for "${def.name || 'unnamed'}" must be a function, got ${typeof handler}`
      );
    }

    // Validate definition structure against action_definition schema
    assertValid('action_definition', def);

    // Compile and verify input and output schemas
    let validateInput;
    let validateOutput;

    try {
      validateInput = ajv.compile(def.input_schema);
    } catch (err) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Failed to compile input_schema for action "${def.name}": ${err.message}`,
        { error: err.message }
      );
    }

    try {
      validateOutput = ajv.compile(def.output_schema);
    } catch (err) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Failed to compile output_schema for action "${def.name}": ${err.message}`,
        { error: err.message }
      );
    }

    const key = `${def.name}@${def.version}`;
    const entry = {
      def,
      handler,
      validateInput,
      validateOutput
    };

    actions.set(key, entry);

    if (!actionsByName.has(def.name)) {
      actionsByName.set(def.name, []);
    }
    const versionList = actionsByName.get(def.name);
    const existingIdx = versionList.findIndex((e) => e.def.version === def.version);
    if (existingIdx >= 0) {
      versionList[existingIdx] = entry;
    } else {
      versionList.push(entry);
    }

    return entry;
  }

  /**
   * Retrieves a registered action by name and optional version.
   * If version is omitted, returns the latest registered version for that action name.
   *
   * @param {string} name - Action name
   * @param {string} [version] - Action version
   * @returns {object|null} Registered action entry or null if not found
   */
  function get(name, version) {
    if (!name || typeof name !== 'string') {
      return null;
    }

    if (version) {
      const key = `${name}@${version}`;
      return actions.get(key) || null;
    }

    const versions = actionsByName.get(name);
    if (!versions || versions.length === 0) {
      return null;
    }

    // Return the most recently registered version
    return versions[versions.length - 1];
  }

  /**
   * Returns a list of all registered action summaries.
   *
   * @returns {Array<object>} Array of action summaries
   */
  function list() {
    return Array.from(actions.values()).map((entry) => ({
      name: entry.def.name,
      version: entry.def.version,
      risk: entry.def.risk,
      confirmation_policy: entry.def.confirmation_policy,
      required_permission: entry.def.required_permission,
      timeout_ms: entry.def.timeout_ms,
      human_approval_required: entry.def.human_approval_required,
      audit_fields: entry.def.audit_fields
    }));
  }

  /**
   * Enables or disables an action for a specific tenant.
   *
   * @param {string} tenantId - Tenant identifier
   * @param {string} name - Action name
   * @param {boolean} bool - Enable (true) or disable (false)
   */
  function setEnabled(tenantId, name, bool) {
    if (!tenantId || typeof tenantId !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'tenantId must be a non-empty string'
      );
    }
    if (!name || typeof name !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'action name must be a non-empty string'
      );
    }
    const key = `${tenantId}:${name}`;
    tenantOverrides.set(key, Boolean(bool));
  }

  /**
   * Checks whether an action is enabled for a specific tenant.
   * Defaults to true unless explicitly disabled for that tenant.
   *
   * @param {string} tenantId - Tenant identifier
   * @param {string} name - Action name
   * @returns {boolean} True if enabled, false otherwise
   */
  function isEnabled(tenantId, name) {
    if (!tenantId || typeof tenantId !== 'string') {
      return false;
    }
    if (!name || typeof name !== 'string') {
      return false;
    }
    const key = `${tenantId}:${name}`;
    if (tenantOverrides.has(key)) {
      return tenantOverrides.get(key);
    }
    return true;
  }

  return {
    register,
    get,
    list,
    setEnabled,
    isEnabled
  };
}

module.exports = {
  createActionRegistry
};
