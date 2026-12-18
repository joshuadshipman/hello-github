'use strict';

const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { systemClock } = require('../contracts/clock');

/** Maximum permitted transitions in a single step evaluation cycle before tripping the loop guard */
const MAX_LOOP_TRANSITIONS = 50;

/**
 * Deep-clones an object or value to prevent reference leakage.
 * @template T
 * @param {T} val
 * @returns {T}
 */
function clone(val) {
  if (val === undefined || val === null) return val;
  if (typeof structuredClone === 'function') {
    return structuredClone(val);
  }
  return JSON.parse(JSON.stringify(val));
}

/**
 * Recursively deep-freezes an object.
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
 * Validates non-empty string.
 * @param {any} val
 * @param {string} fieldName
 */
function assertNonEmptyString(val, fieldName) {
  if (typeof val !== 'string' || val.trim() === '') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `${fieldName} must be a non-empty string, got: ${typeof val === 'string' ? 'empty string' : typeof val}`
    );
  }
}

/**
 * Retrieves a field value from state.
 * Inspects state.fields[fieldPath].value, state.fields[fieldPath], or top-level properties.
 *
 * @param {Object} state
 * @param {string} fieldPath
 * @returns {any}
 */
function getFieldValue(state, fieldPath) {
  if (!state || !fieldPath) return undefined;

  // Direct lookup in state.fields
  if (state.fields && typeof state.fields === 'object') {
    const fieldEntry = state.fields[fieldPath];
    if (fieldEntry !== undefined) {
      if (fieldEntry !== null && typeof fieldEntry === 'object' && 'value' in fieldEntry) {
        return fieldEntry.value;
      }
      return fieldEntry;
    }
  }

  // Nested dot-path traversal across state
  const parts = fieldPath.split('.');
  let current = state;
  for (const part of parts) {
    if (current === undefined || current === null) return undefined;
    current = current[part];
  }
  return current;
}

/**
 * Evaluates a condition deterministically against the workflow state.
 * Supports equality, comparison, set inclusion, existence, and boolean operators.
 *
 * @param {Object|Function} cond
 * @param {Object} state
 * @returns {boolean}
 */
function evaluateCondition(cond, state) {
  if (!cond) return false;
  if (typeof cond === 'function') {
    return Boolean(cond(state));
  }
  if (typeof cond !== 'object') return false;

  // Compound boolean logic
  if (Array.isArray(cond.and)) {
    return cond.and.every((c) => evaluateCondition(c, state));
  }
  if (Array.isArray(cond.or)) {
    return cond.or.some((c) => evaluateCondition(c, state));
  }

  const val = cond.field ? getFieldValue(state, cond.field) : undefined;

  if ('equals' in cond) return val === cond.equals;
  if ('eq' in cond) return val === cond.eq;
  if ('not_equals' in cond) return val !== cond.not_equals;
  if ('neq' in cond) return val !== cond.neq;
  if ('greater_than' in cond) return typeof val === 'number' && val > cond.greater_than;
  if ('gt' in cond) return typeof val === 'number' && val > cond.gt;
  if ('greater_than_or_equal' in cond) return typeof val === 'number' && val >= cond.greater_than_or_equal;
  if ('gte' in cond) return typeof val === 'number' && val >= cond.gte;
  if ('less_than' in cond) return typeof val === 'number' && val < cond.less_than;
  if ('lt' in cond) return typeof val === 'number' && val < cond.lt;
  if ('less_than_or_equal' in cond) return typeof val === 'number' && val <= cond.less_than_or_equal;
  if ('lte' in cond) return typeof val === 'number' && val <= cond.lte;
  if ('in' in cond) return Array.isArray(cond.in) && cond.in.includes(val);
  if ('not_in' in cond) return Array.isArray(cond.not_in) && !cond.not_in.includes(val);
  if ('exists' in cond) {
    const exists = val !== undefined && val !== null && val !== '';
    return cond.exists ? exists : !exists;
  }
  if ('truthy' in cond) {
    return cond.truthy ? Boolean(val) : !val;
  }

  return false;
}

/**
 * Checks a single field requirement against the current state.
 *
 * @param {Object|string} fieldDef
 * @param {Object} state
 * @returns {{ isMissing: boolean, isUnconfirmed: boolean }}
 */
function inspectFieldStatus(fieldDef, state) {
  const name = typeof fieldDef === 'object' ? fieldDef.name : fieldDef;
  const isRequired = typeof fieldDef === 'object' ? Boolean(fieldDef.required) : false;
  const requiresConfirm = typeof fieldDef === 'object' ? Boolean(fieldDef.confirm) : false;

  let rawEntry = null;
  if (state.fields && typeof state.fields === 'object') {
    rawEntry = state.fields[name];
  }

  let hasValue = false;
  let isConfirmed = false;

  if (rawEntry !== undefined && rawEntry !== null) {
    if (typeof rawEntry === 'object' && 'value' in rawEntry) {
      hasValue = rawEntry.value !== undefined && rawEntry.value !== null && rawEntry.value !== '';
      isConfirmed = Boolean(rawEntry.confirmed);
    } else {
      hasValue = rawEntry !== '';
      isConfirmed = Boolean(
        state.confirmed_fields && state.confirmed_fields[name]
      );
    }
  }

  const isMissing = isRequired && !hasValue;
  // If field requires confirmation: must be confirmed if value is present
  const isUnconfirmed = requiresConfirm && hasValue && !isConfirmed;

  return { isMissing, isUnconfirmed };
}

/**
 * Factory for Deterministic Workflow Step Engine (OMNI-FND-034).
 * Strictly pure state machine with zero network, zero fetch, and zero LLM dependencies.
 *
 * @param {Object} [opts={}]
 * @param {Object} [opts.stateStore] - Optional persistence store for workflow states
 * @param {Object} [opts.clock] - Clock instance
 */
function createWorkflowEngine(opts = {}) {
  const stateStore = opts.stateStore || null;
  const clock = opts.clock || systemClock;

  function getTimestamp() {
    if (clock && typeof clock.iso === 'function') {
      return clock.iso();
    }
    if (clock && typeof clock.now === 'function') {
      return clock.now().toISOString();
    }
    return new Date().toISOString();
  }

  /**
   * Pure deterministic decision function evaluating definition + state.
   * Evaluates escalate_if first, then branch conditions in order, then default_next.
   * Never skips a required confirm: true field that is unconfirmed.
   * Protected by a 50-transition loop guard.
   *
   * @param {Object} definition - Workflow definition structure
   * @param {Object} state - Current workflow state
   * @returns {{ step: Record<string, any>, missing_required: string[], unconfirmed: string[], escalation: Record<string, any>|null, complete: boolean }}
   */
  function next(definition, state) {
    if (!definition || typeof definition !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'definition must be an object');
    }
    if (!definition.steps || typeof definition.steps !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'definition.steps must be an object');
    }
    if (!state || typeof state !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'state must be an object');
    }

    let currentStepKey = state.current_step || state.step || definition.initial_step;
    if (!currentStepKey) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'Unable to determine current step');
    }

    let transitions = 0;

    while (true) {
      transitions++;
      if (transitions > MAX_LOOP_TRANSITIONS) {
        throw new OmniError(
          ERROR_CODES.VALIDATION_FAILED,
          `Workflow exceeded maximum transition limit (${MAX_LOOP_TRANSITIONS})`,
          { reason: 'LOOP_GUARD', transitions, step: currentStepKey }
        );
      }

      const stepDef = definition.steps[currentStepKey];
      if (!stepDef) {
        throw new OmniError(
          ERROR_CODES.NOT_FOUND,
          `Step "${currentStepKey}" not found in workflow definition`
        );
      }

      const normalizedStep = {
        name: stepDef.name || currentStepKey,
        ...clone(stepDef)
      };

      // 1. RULE 1: Evaluate escalate_if FIRST
      if (Array.isArray(stepDef.escalate_if)) {
        for (const rule of stepDef.escalate_if) {
          if (evaluateCondition(rule.condition || rule, state)) {
            const escalationInfo = {
              reason: rule.reason || 'ESCALATION_TRIGGERED',
              target: rule.target || 'human_agent',
              rule: clone(rule),
              triggered_at: getTimestamp()
            };
            return deepFreeze({
              step: normalizedStep,
              missing_required: [],
              unconfirmed: [],
              escalation: escalationInfo,
              complete: false
            });
          }
        }
      }

      // Check if step is explicitly marked complete
      if (stepDef.complete === true) {
        return deepFreeze({
          step: normalizedStep,
          missing_required: [],
          unconfirmed: [],
          escalation: null,
          complete: true
        });
      }

      // 2. RULE 2: Inspect fields: missing required and unconfirmed fields
      const missingRequired = [];
      const unconfirmed = [];

      const fieldsList = Array.isArray(stepDef.fields)
        ? stepDef.fields
        : stepDef.fields && typeof stepDef.fields === 'object'
          ? Object.entries(stepDef.fields).map(([k, v]) => ({ name: k, ...(typeof v === 'object' ? v : { required: Boolean(v) }) }))
          : [];

      for (const fieldDef of fieldsList) {
        const { isMissing, isUnconfirmed } = inspectFieldStatus(fieldDef, state);
        const fieldName = typeof fieldDef === 'object' ? fieldDef.name : fieldDef;
        if (isMissing) {
          missingRequired.push(fieldName);
        }
        if (isUnconfirmed) {
          unconfirmed.push(fieldName);
        }
      }

      // 3. RULE 3: Never skip an unconfirmed confirm: true field or missing required field
      if (missingRequired.length > 0 || unconfirmed.length > 0) {
        return deepFreeze({
          step: normalizedStep,
          missing_required: missingRequired,
          unconfirmed: unconfirmed,
          escalation: null,
          complete: false
        });
      }

      // 4. RULE 4: Evaluate branch conditions in exact order
      let nextStepKey = null;

      if (Array.isArray(stepDef.branches)) {
        for (const branch of stepDef.branches) {
          if (evaluateCondition(branch.condition || branch, state)) {
            nextStepKey = branch.next_step || branch.target || branch.step;
            break;
          }
        }
      }

      // 5. RULE 5: Fall back to default_next
      if (!nextStepKey && (stepDef.default_next || stepDef.next)) {
        nextStepKey = stepDef.default_next || stepDef.next;
      }

      // If no transition destination exists, workflow has reached a terminal step
      if (!nextStepKey || nextStepKey === currentStepKey) {
        return deepFreeze({
          step: normalizedStep,
          missing_required: [],
          unconfirmed: [],
          escalation: null,
          complete: Boolean(stepDef.complete || !nextStepKey)
        });
      }

      // Advance to next step in the loop
      currentStepKey = nextStepKey;
    }
  }

  /**
   * Merges newly extracted fields into state, records source causation,
   * updates the current step deterministically, and persists if stateStore is provided.
   *
   * @param {string} tenantId
   * @param {Object} definition
   * @param {Object} state
   * @param {Record<string, any>} extractedFields
   * @param {string|null} [sourceEventId=null]
   * @returns {Promise<Record<string, any>>} Updated workflow state
   */
  async function applyExtraction(tenantId, definition, state, extractedFields, sourceEventId = null) {
    assertNonEmptyString(tenantId, 'tenantId');
    if (!definition || typeof definition !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'definition must be an object');
    }
    if (!state || typeof state !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'state must be an object');
    }
    if (!extractedFields || typeof extractedFields !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'extractedFields must be an object');
    }

    const now = getTimestamp();
    const updatedState = clone(state);

    if (!updatedState.fields || typeof updatedState.fields !== 'object') {
      updatedState.fields = {};
    }

    // Merge extracted fields into state
    for (const [key, rawValue] of Object.entries(extractedFields)) {
      if (rawValue !== null && typeof rawValue === 'object' && 'value' in rawValue) {
        updatedState.fields[key] = {
          value: rawValue.value,
          confirmed: Boolean(rawValue.confirmed),
          source_event_id: sourceEventId || rawValue.source_event_id || null,
          updated_at: now
        };
      } else {
        const existing = updatedState.fields[key];
        updatedState.fields[key] = {
          value: rawValue,
          confirmed: Boolean(existing && existing.confirmed),
          source_event_id: sourceEventId,
          updated_at: now
        };
      }
    }

    updatedState.updated_at = now;

    // Deterministically compute next transition
    const decision = next(definition, updatedState);

    if (decision.step && decision.step.name) {
      updatedState.current_step = decision.step.name;
    }

    if (decision.complete) {
      updatedState.status = 'COMPLETED';
      updatedState.completed_at = now;
    } else if (decision.escalation) {
      updatedState.status = 'ESCALATED';
      updatedState.escalation = decision.escalation;
    } else {
      updatedState.status = 'IN_PROGRESS';
    }

    // Persist to stateStore if provided
    if (stateStore && typeof stateStore.put === 'function') {
      await stateStore.put(tenantId, updatedState);
    }

    return deepFreeze(clone(updatedState));
  }

  return deepFreeze({
    next,
    applyExtraction,
    MAX_LOOP_TRANSITIONS
  });
}

module.exports = {
  createWorkflowEngine,
  MAX_LOOP_TRANSITIONS
};
