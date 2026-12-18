'use strict';

/**
 * Chat identity step-up gate.
 *
 * Requires a one-time-code identity check before any workflow step that
 * collects a protected field can run. When the customer is below the required
 * verification level, the gate triggers the identity.verify action and returns
 * a pending prompt. Workflow steps collecting protected:true fields do not run
 * until the customer reads as VERIFIED.
 */

const VERIFICATION_CODE_PATTERN = /^\s*\d{6}\s*$/;
const CODE_REDACTION = '[verification code submitted]';
const DEFAULT_MAX_ATTEMPTS = 3;

const DEFAULT_PROMPTS = {
  pending: 'Please enter the 6-digit verification code we sent you.',
  locked: 'Too many incorrect verification attempts. Your session has been locked. Please contact support.',
};

function normalizeLevel(level) {
  if (level === undefined || level === null) {
    return 'VERIFIED';
  }
  if (typeof level === 'number') {
    return level;
  }
  return String(level).trim().toUpperCase();
}

function isVerifiedLevel(level) {
  const normalized = normalizeLevel(level);
  if (normalized === 'VERIFIED') {
    return true;
  }
  if (typeof normalized === 'number') {
    return normalized >= 1;
  }
  return false;
}

function readCustomerLevel(ctx) {
  if (!ctx) {
    return 'UNVERIFIED';
  }
  if (typeof ctx.verificationLevel === 'string') {
    return ctx.verificationLevel;
  }
  if (typeof ctx.verification_level === 'string') {
    return ctx.verification_level;
  }
  if (ctx.customer && typeof ctx.customer.verificationLevel === 'string') {
    return ctx.customer.verificationLevel;
  }
  if (ctx.customer && typeof ctx.customer.verification_level === 'string') {
    return ctx.customer.verification_level;
  }
  if (ctx.customer && typeof ctx.customer.verified === 'boolean') {
    return ctx.customer.verified ? 'VERIFIED' : 'UNVERIFIED';
  }
  if (typeof ctx.verified === 'boolean') {
    return ctx.verified ? 'VERIFIED' : 'UNVERIFIED';
  }
  return 'UNVERIFIED';
}

function readPending(ctx) {
  if (!ctx) {
    return null;
  }
  if (ctx.pendingVerification && typeof ctx.pendingVerification === 'object') {
    return ctx.pendingVerification;
  }
  if (ctx.pending_verification && typeof ctx.pending_verification === 'object') {
    return ctx.pending_verification;
  }
  return null;
}

function writePending(ctx, pending) {
  if (!ctx) {
    return;
  }
  ctx.pendingVerification = pending;
  ctx.pending_verification = pending;
}

function clearPending(ctx) {
  if (!ctx) {
    return;
  }
  ctx.pendingVerification = null;
  ctx.pending_verification = null;
}

function readMessageText(ctx) {
  if (!ctx) {
    return '';
  }
  if (typeof ctx.message === 'string') {
    return ctx.message;
  }
  if (ctx.message && typeof ctx.message.text === 'string') {
    return ctx.message.text;
  }
  if (typeof ctx.text === 'string') {
    return ctx.text;
  }
  if (typeof ctx.body === 'string') {
    return ctx.body;
  }
  return '';
}

function redactMessage(ctx) {
  if (!ctx) {
    return;
  }
  if (typeof ctx.message === 'string') {
    ctx.message = CODE_REDACTION;
    return;
  }
  if (ctx.message && typeof ctx.message === 'object') {
    ctx.message.text = CODE_REDACTION;
    return;
  }
  if (typeof ctx.text === 'string') {
    ctx.text = CODE_REDACTION;
    return;
  }
  if (typeof ctx.body === 'string') {
    ctx.body = CODE_REDACTION;
  }
}

function resolveAction(ctx, action) {
  if (action) {
    return action;
  }
  if (ctx && ctx.identity && typeof ctx.identity.verify === 'function') {
    return ctx.identity;
  }
  if (ctx && ctx.actions && typeof ctx.actions.verify === 'function') {
    return ctx.actions;
  }
  if (ctx && typeof ctx.verify === 'function') {
    return ctx;
  }
  return null;
}

function resolvePrompts(ctx) {
  const prompts = (ctx && ctx.prompts) || {};
  return {
    pending: prompts.pending || DEFAULT_PROMPTS.pending,
    locked: prompts.locked || DEFAULT_PROMPTS.locked,
  };
}

function resolveMaxAttempts(ctx) {
  if (ctx && Number.isInteger(ctx.maxAttempts) && ctx.maxAttempts > 0) {
    return ctx.maxAttempts;
  }
  if (ctx && Number.isInteger(ctx.max_attempts) && ctx.max_attempts > 0) {
    return ctx.max_attempts;
  }
  return DEFAULT_MAX_ATTEMPTS;
}

function isProtectedStep(step) {
  if (!step) {
    return false;
  }
  if (step.protected === true) {
    return true;
  }
  if (Array.isArray(step.fields)) {
    return step.fields.some((field) => field && field.protected === true);
  }
  return false;
}

function actionReportsVerified(result) {
  if (!result) {
    return false;
  }
  if (result.verified === true) {
    return true;
  }
  if (result.status === 'VERIFIED' || result.status === 'verified') {
    return true;
  }
  if (result.level === 'VERIFIED' || result.level === 'verified') {
    return true;
  }
  return false;
}

function actionReportsLocked(result) {
  if (!result) {
    return false;
  }
  if (result.locked === true) {
    return true;
  }
  if (result.status === 'LOCKED' || result.status === 'locked') {
    return true;
  }
  return false;
}

function actionReportsInvalid(result) {
  if (!result) {
    return false;
  }
  if (result.valid === false) {
    return true;
  }
  if (result.status === 'INVALID' || result.status === 'invalid') {
    return true;
  }
  if (result.status === 'WRONG' || result.status === 'wrong') {
    return true;
  }
  return false;
}

function buildPrompt(text) {
  return { type: 'identity_verification', text };
}

/**
 * Gate a workflow step behind identity verification.
 *
 * @param {object} ctx Chat/workflow context.
 * @param {string|number} level Required verification level.
 * @returns {object|null} A pending prompt when verification is required,
 *   otherwise null when the step may run.
 */
function requireVerified(ctx, level) {
  if (!isProtectedStep(ctx && ctx.step)) {
    return null;
  }

  const requiredLevel = normalizeLevel(level);
  const currentLevel = readCustomerLevel(ctx);

  if (isVerifiedLevel(currentLevel) && isVerifiedLevel(requiredLevel)) {
    clearPending(ctx);
    return null;
  }

  const action = resolveAction(ctx, ctx && ctx.action);
  const prompts = resolvePrompts(ctx);
  const maxAttempts = resolveMaxAttempts(ctx);
  const pending = readPending(ctx);
  const messageText = readMessageText(ctx);

  if (pending && pending.locked === true) {
    return buildPrompt(prompts.locked);
  }

  if (pending) {
    if (VERIFICATION_CODE_PATTERN.test(messageText)) {
      redactMessage(ctx);

      if (!action || typeof action.verify !== 'function') {
        return buildPrompt(prompts.pending);
      }

      const result = action.verify({
        code: messageText.trim(),
        level: requiredLevel,
        ctx,
      });

      if (actionReportsVerified(result)) {
        clearPending(ctx);
        return null;
      }

      if (actionReportsLocked(result)) {
        writePending(ctx, {
          locked: true,
          attempts: maxAttempts,
          level: requiredLevel,
        });
        return buildPrompt(prompts.locked);
      }

      const attempts = (pending.attempts || 0) + 1;
      if (attempts >= maxAttempts) {
        writePending(ctx, {
          locked: true,
          attempts,
          level: requiredLevel,
        });
        return buildPrompt(prompts.locked);
      }

      writePending(ctx, {
        locked: false,
        attempts,
        level: requiredLevel,
      });
      return buildPrompt(prompts.pending);
    }

    return buildPrompt(prompts.pending);
  }

  if (!action || typeof action.start !== 'function') {
    return buildPrompt(prompts.pending);
  }

  action.start({
    level: requiredLevel,
    ctx,
  });

  writePending(ctx, {
    locked: false,
    attempts: 0,
    level: requiredLevel,
  });

  return buildPrompt(prompts.pending);
}

module.exports = {
  requireVerified,
  CODE_REDACTION,
  DEFAULT_PROMPTS,
};