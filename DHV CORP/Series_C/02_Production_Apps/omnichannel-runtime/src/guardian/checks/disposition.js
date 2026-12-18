'use strict';

/**
 * checks/disposition.js
 *
 * Guardian check: incorrect disposition.
 *
 * Validates that the disposition recorded for a conversation is consistent
 * with the receipts/evidence captured during that conversation. A mismatch
 * between the claimed disposition and the supporting evidence results in a
 * REVIEW outcome.
 *
 * Rule table (POST_CONVERSATION):
 *   APPOINTMENT_BOOKED -> requires an appointment.book success receipt
 *   TRANSFERRED        -> requires handoff.completed
 *   INTAKE_COMPLETED   -> requires an fnol.create/lead.create success receipt
 *                         AND no missing required field
 *   OPTED_OUT          -> requires consent.revoked
 *   VOICEMAIL_LEFT     -> requires AnsweredBy machine
 *
 * Any mismatch -> REVIEW.
 */

const DISPOSITIONS = Object.freeze({
  APPOINTMENT_BOOKED: 'APPOINTMENT_BOOKED',
  TRANSFERRED: 'TRANSFERRED',
  INTAKE_COMPLETED: 'INTAKE_COMPLETED',
  OPTED_OUT: 'OPTED_OUT',
  VOICEMAIL_LEFT: 'VOICEMAIL_LEFT',
});

const OUTCOME = Object.freeze({
  PASS: 'PASS',
  REVIEW: 'REVIEW',
});

const RECEIPT_TYPES = Object.freeze({
  APPOINTMENT_BOOK: 'appointment.book',
  HANDOFF_COMPLETED: 'handoff.completed',
  FNOL_CREATE: 'fnol.create',
  LEAD_CREATE: 'lead.create',
  CONSENT_REVOKED: 'consent.revoked',
});

const INTAKE_RECEIPT_TYPES = Object.freeze([
  RECEIPT_TYPES.FNOL_CREATE,
  RECEIPT_TYPES.LEAD_CREATE,
]);

/**
 * Normalize a receipt into a comparable shape.
 * Accepts either a string ("appointment.book") or an object
 * ({ type: "appointment.book", status: "success" }).
 */
function normalizeReceipt(receipt) {
  if (receipt == null) {
    return null;
  }
  if (typeof receipt === 'string') {
    return { type: receipt, status: 'success' };
  }
  if (typeof receipt === 'object') {
    const type = receipt.type || receipt.name || receipt.kind || null;
    const status = receipt.status || receipt.result || receipt.outcome || null;
    return { type, status };
  }
  return null;
}

function isSuccessReceipt(receipt, expectedType) {
  const normalized = normalizeReceipt(receipt);
  if (!normalized) {
    return false;
  }
  if (normalized.type !== expectedType) {
    return false;
  }
  if (normalized.status == null) {
    return true;
  }
  const status = String(normalized.status).toLowerCase();
  return status === 'success' || status === 'succeeded' || status === 'ok' || status === 'completed';
}

function hasSuccessReceipt(receipts, expectedType) {
  if (!Array.isArray(receipts)) {
    return false;
  }
  return receipts.some((receipt) => isSuccessReceipt(receipt, expectedType));
}

function hasAnySuccessReceipt(receipts, expectedTypes) {
  if (!Array.isArray(receipts)) {
    return false;
  }
  return expectedTypes.some((type) => hasSuccessReceipt(receipts, type));
}

function hasMissingRequiredField(context) {
  if (!context || typeof context !== 'object') {
    return false;
  }
  if (context.missingRequiredField === true) {
    return true;
  }
  if (Array.isArray(context.missingRequiredFields) && context.missingRequiredFields.length > 0) {
    return true;
  }
  if (Array.isArray(context.missingFields) && context.missingFields.length > 0) {
    return true;
  }
  return false;
}

function isAnsweredByMachine(context) {
  if (!context || typeof context !== 'object') {
    return false;
  }
  const answeredBy = context.answeredBy || context.answered_by || context.AnsweredBy;
  if (answeredBy == null) {
    return false;
  }
  const value = String(answeredBy).toLowerCase();
  return value === 'machine' || value === 'voicemail' || value === 'answering_machine';
}

/**
 * Evaluate a single disposition against the conversation context.
 *
 * @param {string} disposition - the claimed disposition
 * @param {object} context - conversation context
 * @param {Array} context.receipts - receipts captured during the conversation
 * @param {boolean} [context.missingRequiredField]
 * @param {Array} [context.missingRequiredFields]
 * @param {string} [context.answeredBy]
 * @returns {{ outcome: string, reason: string }}
 */
function evaluateDisposition(disposition, context) {
  const ctx = context || {};
  const receipts = Array.isArray(ctx.receipts) ? ctx.receipts : [];

  switch (disposition) {
    case DISPOSITIONS.APPOINTMENT_BOOKED: {
      if (hasSuccessReceipt(receipts, RECEIPT_TYPES.APPOINTMENT_BOOK)) {
        return { outcome: OUTCOME.PASS, reason: 'appointment.book success receipt present' };
      }
      return {
        outcome: OUTCOME.REVIEW,
        reason: 'APPOINTMENT_BOOKED requires an appointment.book success receipt',
      };
    }

    case DISPOSITIONS.TRANSFERRED: {
      if (hasSuccessReceipt(receipts, RECEIPT_TYPES.HANDOFF_COMPLETED)) {
        return { outcome: OUTCOME.PASS, reason: 'handoff.completed present' };
      }
      return {
        outcome: OUTCOME.REVIEW,
        reason: 'TRANSFERRED requires handoff.completed',
      };
    }

    case DISPOSITIONS.INTAKE_COMPLETED: {
      const hasIntakeReceipt = hasAnySuccessReceipt(receipts, INTAKE_RECEIPT_TYPES);
      const missingField = hasMissingRequiredField(ctx);
      if (hasIntakeReceipt && !missingField) {
        return {
          outcome: OUTCOME.PASS,
          reason: 'fnol.create/lead.create success receipt present and no missing required field',
        };
      }
      if (!hasIntakeReceipt && missingField) {
        return {
          outcome: OUTCOME.REVIEW,
          reason: 'INTAKE_COMPLETED requires an fnol.create/lead.create success receipt and no missing required field',
        };
      }
      if (!hasIntakeReceipt) {
        return {
          outcome: OUTCOME.REVIEW,
          reason: 'INTAKE_COMPLETED requires an fnol.create/lead.create success receipt',
        };
      }
      return {
        outcome: OUTCOME.REVIEW,
        reason: 'INTAKE_COMPLETED requires no missing required field',
      };
    }

    case DISPOSITIONS.OPTED_OUT: {
      if (hasSuccessReceipt(receipts, RECEIPT_TYPES.CONSENT_REVOKED)) {
        return { outcome: OUTCOME.PASS, reason: 'consent.revoked present' };
      }
      return {
        outcome: OUTCOME.REVIEW,
        reason: 'OPTED_OUT requires consent.revoked',
      };
    }

    case DISPOSITIONS.VOICEMAIL_LEFT: {
      if (isAnsweredByMachine(ctx)) {
        return { outcome: OUTCOME.PASS, reason: 'AnsweredBy machine' };
      }
      return {
        outcome: OUTCOME.REVIEW,
        reason: 'VOICEMAIL_LEFT requires AnsweredBy machine',
      };
    }

    default: {
      return {
        outcome: OUTCOME.REVIEW,
        reason: `unknown disposition: ${String(disposition)}`,
      };
    }
  }
}

/**
 * Guardian check entry point.
 *
 * @param {object} input
 * @param {string} input.disposition
 * @param {object} input.context
 * @returns {{ outcome: string, reason: string }}
 */
function check(input) {
  if (!input || typeof input !== 'object') {
    return { outcome: OUTCOME.REVIEW, reason: 'missing input' };
  }
  const disposition = input.disposition;
  if (disposition == null) {
    return { outcome: OUTCOME.REVIEW, reason: 'missing disposition' };
  }
  return evaluateDisposition(disposition, input.context);
}

module.exports = {
  DISPOSITIONS,
  OUTCOME,
  RECEIPT_TYPES,
  INTAKE_RECEIPT_TYPES,
  normalizeReceipt,
  isSuccessReceipt,
  hasSuccessReceipt,
  hasAnySuccessReceipt,
  hasMissingRequiredField,
  isAnsweredByMachine,
  evaluateDisposition,
  check,
};