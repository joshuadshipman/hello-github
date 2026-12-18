// RT/src/security/protected_info_hook.js
'use strict';

const PROTECTED_MARKER = 'protected';
const VERIFICATION_REQUEST =
  'This information is protected. Please verify your identity to continue.';

/**
 * Determines whether a workflow field is marked protected.
 * A field is protected when it is an object with `protected: true`.
 *
 * @param {*} field
 * @returns {boolean}
 */
function isProtectedField(field) {
  return Boolean(field && typeof field === 'object' && field[PROTECTED_MARKER] === true);
}

/**
 * Extracts the raw value from a workflow field definition.
 * Supports both `{ value, protected }` and `{ protected, value }` shapes.
 *
 * @param {*} field
 * @returns {*}
 */
function fieldValue(field) {
  if (field && typeof field === 'object' && Object.prototype.hasOwnProperty.call(field, 'value')) {
    return field.value;
  }
  return field;
}

/**
 * Collects protected values from a workflow field map.
 *
 * @param {Object<string, *>} fields
 * @returns {string[]}
 */
function collectProtectedValues(fields) {
  const values = [];
  if (!fields || typeof fields !== 'object') {
    return values;
  }

  for (const key of Object.keys(fields)) {
    const field = fields[key];
    if (!isProtectedField(field)) {
      continue;
    }
    const value = fieldValue(field);
    if (value === undefined || value === null) {
      continue;
    }
    const text = String(value);
    if (text.length > 0) {
      values.push(text);
    }
  }

  return values;
}

/**
 * Collects protected values from action outputs.
 * An action output is protected when the output object is marked
 * `protected: true` or when it contains a `protected` flag.
 *
 * @param {Array<*>} actionOutputs
 * @returns {string[]}
 */
function collectProtectedActionOutputValues(actionOutputs) {
  const values = [];
  if (!Array.isArray(actionOutputs)) {
    return values;
  }

  for (const output of actionOutputs) {
    if (!output || typeof output !== 'object') {
      continue;
    }

    const isProtected =
      output[PROTECTED_MARKER] === true ||
      (output.metadata && output.metadata[PROTECTED_MARKER] === true);

    if (!isProtected) {
      continue;
    }

    const value = Object.prototype.hasOwnProperty.call(output, 'value')
      ? output.value
      : output.output;

    if (value === undefined || value === null) {
      continue;
    }

    const text = String(value);
    if (text.length > 0) {
      values.push(text);
    }
  }

  return values;
}

/**
 * Escapes a string for safe use inside a regular expression.
 *
 * @param {string} value
 * @returns {string}
 */
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Replaces every occurrence of each protected value in the text with the
 * verification request. Matching is case-insensitive and global.
 *
 * @param {string} text
 * @param {string[]} protectedValues
 * @returns {string}
 */
function redactProtectedValues(text, protectedValues) {
  let result = text;
  for (const value of protectedValues) {
    if (!value) {
      continue;
    }
    const pattern = new RegExp(escapeRegExp(value), 'gi');
    result = result.replace(pattern, VERIFICATION_REQUEST);
  }
  return result;
}

/**
 * Pre-send hook enforcing protected-information controls.
 *
 * When the conversation verification state is not VERIFIED, any outbound
 * text containing the value of a `protected: true` workflow field or an
 * action output field marked protected is replaced with a verification
 * request.
 *
 * @param {Object} context
 * @param {string} context.text Outbound text.
 * @param {string} [context.verification_state] Conversation verification state.
 * @param {Object<string, *>} [context.workflow_fields] Workflow field map.
 * @param {Array<*>} [context.action_outputs] Action outputs.
 * @returns {{ text: string, redacted: boolean, verification_required: boolean }}
 */
function preSend(context) {
  const input = context && typeof context === 'object' ? context : {};
  const text = typeof input.text === 'string' ? input.text : '';
  const verificationState = input.verification_state;

  if (verificationState === 'VERIFIED') {
    return {
      text,
      redacted: false,
      verification_required: false,
    };
  }

  const protectedValues = [
    ...collectProtectedValues(input.workflow_fields),
    ...collectProtectedActionOutputValues(input.action_outputs),
  ];

  if (protectedValues.length === 0) {
    return {
      text,
      redacted: false,
      verification_required: false,
    };
  }

  const redactedText = redactProtectedValues(text, protectedValues);
  const redacted = redactedText !== text;

  return {
    text: redactedText,
    redacted,
    verification_required: redacted,
  };
}

/**
 * Masks protected values in a chat transcript unless the conversation is
 * verified.
 *
 * @param {Object} transcript
 * @param {string} [transcript.verification_state]
 * @param {Array<Object>} [transcript.messages]
 * @param {Object<string, *>} [transcript.workflow_fields]
 * @param {Array<*>} [transcript.action_outputs]
 * @returns {Object} Masked transcript.
 */
function maskTranscript(transcript) {
  const input = transcript && typeof transcript === 'object' ? transcript : {};
  const verificationState = input.verification_state;

  if (verificationState === 'VERIFIED') {
    return input;
  }

  const protectedValues = [
    ...collectProtectedValues(input.workflow_fields),
    ...collectProtectedActionOutputValues(input.action_outputs),
  ];

  if (protectedValues.length === 0) {
    return input;
  }

  const messages = Array.isArray(input.messages)
    ? input.messages.map((message) => {
        if (!message || typeof message !== 'object') {
          return message;
        }
        if (typeof message.text !== 'string') {
          return message;
        }
        return {
          ...message,
          text: redactProtectedValues(message.text, protectedValues),
        };
      })
    : input.messages;

  return {
    ...input,
    messages,
  };
}

module.exports = {
  preSend,
  maskTranscript,
  isProtectedField,
  collectProtectedValues,
  collectProtectedActionOutputValues,
  redactProtectedValues,
  VERIFICATION_REQUEST,
};