'use strict';

/**
 * Action: disposition.record
 *
 * Records a conversation disposition onto the conversation record and emits
 * a receipt whose evidence.local_record_id is the conversation_id.
 *
 * OMNI-ACT-025
 */

const DISPOSITIONS = Object.freeze([
  'INTAKE_COMPLETED',
  'APPOINTMENT_BOOKED',
  'TRANSFERRED',
  'CALLBACK_SCHEDULED',
  'VOICEMAIL_LEFT',
  'ABANDONED',
  'OUT_OF_SCOPE',
  'ESCALATED',
  'OPTED_OUT',
]);

const DISPOSITION_SET = new Set(DISPOSITIONS);

const ACTION_NAME = 'disposition.record';

class DispositionRecordError extends Error {
  constructor(message, code, details) {
    super(message);
    this.name = 'DispositionRecordError';
    this.code = code || 'DISPOSITION_RECORD_ERROR';
    this.details = details || {};
  }
}

function isPlainObject(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value)
  );
}

function normalizeDisposition(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const normalized = value.trim().toUpperCase();
  return DISPOSITION_SET.has(normalized) ? normalized : null;
}

function isValidConversationId(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Validate the action input.
 *
 * @param {object} input
 * @returns {{conversationId: string, disposition: string, notes: (string|null), metadata: object}}
 */
function validateInput(input) {
  if (!isPlainObject(input)) {
    throw new DispositionRecordError(
      'disposition.record requires an input object',
      'INVALID_INPUT'
    );
  }

  const conversationId =
    input.conversation_id !== undefined
      ? input.conversation_id
      : input.conversationId;

  if (!isValidConversationId(conversationId)) {
    throw new DispositionRecordError(
      'disposition.record requires a non-empty conversation_id',
      'MISSING_CONVERSATION_ID'
    );
  }

  const disposition = normalizeDisposition(input.disposition);

  if (disposition === null) {
    throw new DispositionRecordError(
      `disposition.record requires a valid disposition; received ${JSON.stringify(
        input.disposition
      )}`,
      'INVALID_DISPOSITION',
      { allowed: DISPOSITIONS.slice() }
    );
  }

  let notes = null;
  if (input.notes !== undefined && input.notes !== null) {
    if (typeof input.notes !== 'string') {
      throw new DispositionRecordError(
        'disposition.record notes must be a string when provided',
        'INVALID_NOTES'
      );
    }
    notes = input.notes;
  }

  const metadata = isPlainObject(input.metadata) ? input.metadata : {};

  return {
    conversationId: conversationId.trim(),
    disposition,
    notes,
    metadata,
  };
}

/**
 * Build the conversation patch that writes conversation.disposition.
 *
 * @param {{conversationId: string, disposition: string, notes: (string|null), metadata: object}} validated
 * @param {object} context
 * @returns {object}
 */
function buildConversationPatch(validated, context) {
  const recordedAt =
    context && typeof context.now === 'string'
      ? context.now
      : new Date().toISOString();

  const patch = {
    disposition: validated.disposition,
    disposition_recorded_at: recordedAt,
  };

  if (validated.notes !== null) {
    patch.disposition_notes = validated.notes;
  }

  if (Object.keys(validated.metadata).length > 0) {
    patch.disposition_metadata = validated.metadata;
  }

  return patch;
}

/**
 * Build the receipt for the disposition.record action.
 *
 * @param {{conversationId: string, disposition: string}} validated
 * @param {object} context
 * @returns {object}
 */
function buildReceipt(validated, context) {
  const recordedAt =
    context && typeof context.now === 'string'
      ? context.now
      : new Date().toISOString();

  return {
    action: ACTION_NAME,
    status: 'SUCCESS',
    recorded_at: recordedAt,
    conversation_id: validated.conversationId,
    disposition: validated.disposition,
    evidence: {
      local_record_id: validated.conversationId,
    },
  };
}

/**
 * Execute the disposition.record action.
 *
 * @param {object} input
 * @param {object} [context]
 * @returns {Promise<{ok: boolean, conversation_id: string, disposition: string, patch: object, receipt: object}>}
 */
async function execute(input, context) {
  const ctx = isPlainObject(context) ? context : {};
  const validated = validateInput(input);
  const patch = buildConversationPatch(validated, ctx);
  const receipt = buildReceipt(validated, ctx);

  if (typeof ctx.writeConversation === 'function') {
    await ctx.writeConversation(validated.conversationId, patch);
  }

  if (typeof ctx.emitReceipt === 'function') {
    await ctx.emitReceipt(receipt);
  }

  return {
    ok: true,
    conversation_id: validated.conversationId,
    disposition: validated.disposition,
    patch,
    receipt,
  };
}

module.exports = {
  ACTION_NAME,
  DISPOSITIONS,
  DispositionRecordError,
  normalizeDisposition,
  validateInput,
  buildConversationPatch,
  buildReceipt,
  execute,
};