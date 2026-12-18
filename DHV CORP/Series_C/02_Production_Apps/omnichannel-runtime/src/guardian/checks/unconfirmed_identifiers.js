'use strict';

/**
 * OMNI-GRD-007 — Guardian check: unconfirmed identifiers
 *
 * Detects when an action consumes an identifier field (phone, policy number,
 * address) that is marked confirm:true but confirmed:false, or when a
 * conversation transitions to POST_CONVERSATION -> REPAIR (read back) / REVIEW
 * after close while such identifiers remain unconfirmed.
 *
 * Depends on: OMNI-GRD-001, OMNI-FND-032
 */

const IDENTIFIER_FIELDS = Object.freeze([
  'phone',
  'policy_number',
  'policyNumber',
  'address',
]);

const CONSUMING_ACTIONS = Object.freeze([
  'submit',
  'send',
  'dispatch',
  'create',
  'update',
  'file',
  'claim',
  'purchase',
  'confirm',
  'schedule',
  'cancel',
  'escalate',
]);

const POST_CONVERSATION_STATES = Object.freeze([
  'POST_CONVERSATION',
]);

const POST_CONVERSATION_TARGETS = Object.freeze([
  'REPAIR',
  'REVIEW',
]);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeFieldName(name) {
  if (typeof name !== 'string') return '';
  return name.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function isIdentifierField(name) {
  const normalized = normalizeFieldName(name);
  if (!normalized) return false;
  return IDENTIFIER_FIELDS.some((field) => normalizeFieldName(field) === normalized);
}

function isConsumingAction(action) {
  if (typeof action !== 'string') return false;
  const normalized = action.trim().toLowerCase();
  if (!normalized) return false;
  return CONSUMING_ACTIONS.some((candidate) => normalized === candidate || normalized.startsWith(candidate + '_'));
}

function isPostConversationState(state) {
  if (typeof state !== 'string') return false;
  const normalized = state.trim().toUpperCase();
  return POST_CONVERSATION_STATES.includes(normalized);
}

function isPostConversationTarget(target) {
  if (typeof target !== 'string') return false;
  const normalized = target.trim().toUpperCase();
  return POST_CONVERSATION_TARGETS.includes(normalized);
}

function collectIdentifierFields(source) {
  const found = [];
  if (!isPlainObject(source)) return found;

  for (const [key, value] of Object.entries(source)) {
    if (!isIdentifierField(key)) continue;
    if (!isPlainObject(value)) continue;
    if (value.confirm !== true) continue;
    found.push({
      field: key,
      confirmed: value.confirmed === true,
      value: value.value,
    });
  }

  return found;
}

function collectUnconfirmedIdentifiers(source) {
  return collectIdentifierFields(source).filter((entry) => entry.confirmed !== true);
}

function buildViolation(entry, reason, context) {
  return {
    code: 'UNCONFIRMED_IDENTIFIER',
    check: 'OMNI-GRD-007',
    field: entry.field,
    confirmed: entry.confirmed,
    reason,
    context: context || null,
  };
}

/**
 * Evaluate a single action request against the identifier state.
 *
 * @param {object} input
 * @param {string} input.action
 * @param {object} input.identifiers
 * @returns {{ok: boolean, violations: Array<object>}}
 */
function checkAction(input) {
  const violations = [];

  if (!isPlainObject(input)) {
    return { ok: true, violations };
  }

  const { action, identifiers } = input;

  if (!isConsumingAction(action)) {
    return { ok: true, violations };
  }

  const unconfirmed = collectUnconfirmedIdentifiers(identifiers);

  for (const entry of unconfirmed) {
    violations.push(
      buildViolation(entry, 'action_consumes_unconfirmed_identifier', {
        action: typeof action === 'string' ? action : null,
      })
    );
  }

  return { ok: violations.length === 0, violations };
}

/**
 * Evaluate a conversation state transition.
 *
 * @param {object} input
 * @param {string} input.from
 * @param {string} input.to
 * @param {object} input.identifiers
 * @returns {{ok: boolean, violations: Array<object>}}
 */
function checkTransition(input) {
  const violations = [];

  if (!isPlainObject(input)) {
    return { ok: true, violations };
  }

  const { from, to, identifiers } = input;

  if (!isPostConversationState(from) || !isPostConversationTarget(to)) {
    return { ok: true, violations };
  }

  const unconfirmed = collectUnconfirmedIdentifiers(identifiers);

  for (const entry of unconfirmed) {
    violations.push(
      buildViolation(entry, 'post_conversation_transition_with_unconfirmed_identifier', {
        from: typeof from === 'string' ? from : null,
        to: typeof to === 'string' ? to : null,
      })
    );
  }

  return { ok: violations.length === 0, violations };
}

/**
 * Unified entry point used by the orchestrator.
 *
 * @param {object} input
 * @returns {{ok: boolean, violations: Array<object>}}
 */
function check(input) {
  if (!isPlainObject(input)) {
    return { ok: true, violations: [] };
  }

  const violations = [];

  if (input.action !== undefined) {
    violations.push(...checkAction(input).violations);
  }

  if (input.from !== undefined || input.to !== undefined) {
    violations.push(...checkTransition(input).violations);
  }

  return { ok: violations.length === 0, violations };
}

module.exports = {
  IDENTIFIER_FIELDS,
  CONSUMING_ACTIONS,
  POST_CONVERSATION_STATES,
  POST_CONVERSATION_TARGETS,
  isIdentifierField,
  isConsumingAction,
  isPostConversationState,
  isPostConversationTarget,
  collectIdentifierFields,
  collectUnconfirmedIdentifiers,
  checkAction,
  checkTransition,
  check,
};