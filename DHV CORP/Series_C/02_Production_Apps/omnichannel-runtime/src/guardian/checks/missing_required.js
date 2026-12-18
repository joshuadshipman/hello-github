'use strict';

/**
 * Guardian check: missing required intake information.
 *
 * Stage: POST_CONVERSATION (+ POST_TURN when the workflow claims complete).
 *
 * Uses workflowEngine.next().missing_required to determine which required
 * intake fields are still absent. Emits a REPAIR finding per missing field
 * (suggested_repair = ask for the field). If the conversation is already
 * closed, emits a REVIEW finding instead.
 */

const path = require('path');

const CHECK_ID = 'missing_required';
const CHECK_NAME = 'Missing Required Intake Information';

/**
 * Resolve the workflow engine from the check context.
 *
 * @param {object} ctx
 * @returns {object}
 */
function resolveWorkflowEngine(ctx) {
  if (ctx && ctx.workflowEngine) {
    return ctx.workflowEngine;
  }
  if (ctx && ctx.services && ctx.services.workflowEngine) {
    return ctx.services.workflowEngine;
  }
  if (ctx && ctx.deps && ctx.deps.workflowEngine) {
    return ctx.deps.workflowEngine;
  }
  throw new Error(
    'missing_required: workflowEngine is required in check context'
  );
}

/**
 * Determine whether the conversation is already closed.
 *
 * @param {object} ctx
 * @returns {boolean}
 */
function isConversationClosed(ctx) {
  if (!ctx) {
    return false;
  }
  if (typeof ctx.conversationClosed === 'boolean') {
    return ctx.conversationClosed;
  }
  const conversation = ctx.conversation || (ctx.state && ctx.state.conversation);
  if (conversation && typeof conversation.closed === 'boolean') {
    return conversation.closed;
  }
  if (conversation && typeof conversation.status === 'string') {
    const status = conversation.status.toLowerCase();
    return status === 'closed' || status === 'complete' || status === 'completed';
  }
  return false;
}

/**
 * Determine whether the workflow claims to be complete.
 *
 * @param {object} ctx
 * @param {object} nextResult
 * @returns {boolean}
 */
function workflowClaimsComplete(ctx, nextResult) {
  if (nextResult && typeof nextResult.complete === 'boolean') {
    return nextResult.complete;
  }
  if (nextResult && typeof nextResult.isComplete === 'boolean') {
    return nextResult.isComplete;
  }
  if (ctx && typeof ctx.workflowComplete === 'boolean') {
    return ctx.workflowComplete;
  }
  const workflow = ctx && (ctx.workflow || (ctx.state && ctx.state.workflow));
  if (workflow && typeof workflow.complete === 'boolean') {
    return workflow.complete;
  }
  if (workflow && typeof workflow.status === 'string') {
    const status = workflow.status.toLowerCase();
    return status === 'complete' || status === 'completed';
  }
  return false;
}

/**
 * Normalize the missing_required value into an array of field descriptors.
 *
 * @param {*} missingRequired
 * @returns {Array<{field: string, label: string, prompt: string}>}
 */
function normalizeMissingRequired(missingRequired) {
  if (!missingRequired) {
    return [];
  }

  if (Array.isArray(missingRequired)) {
    return missingRequired
      .map((entry) => {
        if (typeof entry === 'string') {
          return { field: entry, label: entry, prompt: null };
        }
        if (entry && typeof entry === 'object') {
          const field = entry.field || entry.name || entry.id || entry.key;
          if (!field) {
            return null;
          }
          return {
            field: String(field),
            label: entry.label || entry.title || String(field),
            prompt: entry.prompt || entry.question || entry.suggested_repair || null,
          };
        }
        return null;
      })
      .filter(Boolean);
  }

  if (typeof missingRequired === 'object') {
    return Object.keys(missingRequired)
      .filter((key) => Boolean(missingRequired[key]))
      .map((key) => {
        const value = missingRequired[key];
        if (value && typeof value === 'object') {
          return {
            field: key,
            label: value.label || value.title || key,
            prompt: value.prompt || value.question || value.suggested_repair || null,
          };
        }
        return { field: key, label: key, prompt: null };
      });
  }

  return [];
}

/**
 * Build the suggested repair text for a missing field.
 *
 * @param {{field: string, label: string, prompt: string|null}} descriptor
 * @returns {string}
 */
function buildSuggestedRepair(descriptor) {
  if (descriptor.prompt) {
    return String(descriptor.prompt);
  }
  return `Ask the user for the required field "${descriptor.label}".`;
}

/**
 * Run the missing_required check.
 *
 * @param {object} ctx
 * @returns {Promise<{findings: Array<object>}>}
 */
async function run(ctx) {
  const workflowEngine = resolveWorkflowEngine(ctx);
  const nextResult = await workflowEngine.next();
  const missingRequired = nextResult && nextResult.missing_required;
  const descriptors = normalizeMissingRequired(missingRequired);

  const findings = [];

  if (descriptors.length === 0) {
    return { findings };
  }

  const closed = isConversationClosed(ctx);
  const claimsComplete = workflowClaimsComplete(ctx, nextResult);

  for (const descriptor of descriptors) {
    if (closed) {
      findings.push({
        check: CHECK_ID,
        checkName: CHECK_NAME,
        severity: 'REVIEW',
        code: 'MISSING_REQUIRED_FIELD_CLOSED',
        field: descriptor.field,
        label: descriptor.label,
        message:
          `Required intake field "${descriptor.label}" is missing, ` +
          `but the conversation is already closed.`,
        suggested_repair:
          `Reopen the conversation or manually collect the required field ` +
          `"${descriptor.label}".`,
        stage: 'POST_CONVERSATION',
      });
      continue;
    }

    findings.push({
      check: CHECK_ID,
      checkName: CHECK_NAME,
      severity: 'REPAIR',
      code: 'MISSING_REQUIRED_FIELD',
      field: descriptor.field,
      label: descriptor.label,
      message: `Required intake field "${descriptor.label}" is missing.`,
      suggested_repair: buildSuggestedRepair(descriptor),
      stage: claimsComplete ? 'POST_TURN' : 'POST_CONVERSATION',
    });
  }

  return { findings };
}

module.exports = {
  id: CHECK_ID,
  name: CHECK_NAME,
  stages: ['POST_CONVERSATION', 'POST_TURN'],
  run,
  // Exported for testing.
  _internal: {
    resolveWorkflowEngine,
    isConversationClosed,
    workflowClaimsComplete,
    normalizeMissingRequired,
    buildSuggestedRepair,
  },
};