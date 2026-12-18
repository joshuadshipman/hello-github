'use strict';

const { maskTarget } = require('../../../../src/actions/definitions/identity_verify');
const { OmniError, ERROR_CODES } = require('../../../../src/contracts/errors');

/**
 * Chat step-up gate (OMNI-CHAT-016).
 *
 * Invariants:
 * 1. A workflow step that collects a protected field cannot run until the customer
 *    reads as VERIFIED (customer.verification_state === 'VERIFIED').
 * 2. Below the required level the gate starts identity.verify (action 'start') exactly
 *    once per pending challenge. Later messages get the same prompt; no second start.
 * 3. While a challenge is pending, a 6-digit inbound message is a one-time code. It is
 *    recorded as SUBMITTED_MARKER and never appears in any returned or recorded text.
 * 4. Locked (3 wrong codes) returns LOCKED_TEXT and clears the pending state.
 */

const LEVELS = Object.freeze({ UNVERIFIED: 0, VERIFIED: 1 });
const CODE_PATTERN = /^\d{6}$/;
const SUBMITTED_MARKER = '[verification code submitted]';
const LOCKED_TEXT = 'Verification is locked after too many incorrect codes. Please try again later or contact us directly.';
const EXPIRED_TEXT = 'That verification code has expired. Send any message to request a new code.';
const NO_CHALLENGE_TEXT = 'There is no active verification code. Send any message to request one.';
const VERIFIED_TEXT = 'Thanks, your identity is verified.';

function requiredLevel(level) {
  const value = LEVELS[level];
  if (value === undefined) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, `Unknown verification level: ${level}`);
  }
  return value;
}

function levelOf(ctx) {
  const customer = ctx && ctx.customer;
  return customer && customer.verification_state === 'VERIFIED' ? LEVELS.VERIFIED : LEVELS.UNVERIFIED;
}

function stateOf(ctx) {
  if (!ctx.session) ctx.session = {};
  if (!ctx.session.stepUp) ctx.session.stepUp = { pending: null };
  return ctx.session.stepUp;
}

function recordTurn(ctx, text) {
  if (!Array.isArray(ctx.transcript)) ctx.transcript = [];
  ctx.transcript.push({ role: 'customer', text });
  return text;
}

function resolveChannel(ctx) {
  return ctx.verificationChannel === 'EMAIL' ? 'EMAIL' : 'SMS';
}

function resolveTarget(ctx, channel) {
  const customer = ctx.customer || {};
  const target = channel === 'EMAIL' ? customer.email : customer.phone;
  if (!target) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `customer has no ${channel === 'EMAIL' ? 'email' : 'phone'} for verification`
    );
  }
  return target;
}

function buildInput(ctx, channel, target, fields) {
  return {
    channel,
    target,
    customerId: (ctx.customer && ctx.customer.id) || null,
    tenantId: (ctx.tenantCtx && ctx.tenantCtx.tenantId) || ctx.tenantId || 'ten_default',
    ...fields
  };
}

function promptFor(pending) {
  return {
    type: 'VERIFICATION_PROMPT',
    status: 'PENDING',
    channel: pending.channel,
    text: `We sent a 6-digit code to ${pending.masked_target}. Reply with the code to continue.`,
    expires_at: pending.expires_at
  };
}

function lockedPrompt() {
  return { type: 'VERIFICATION_PROMPT', status: 'LOCKED', locked: true, text: LOCKED_TEXT };
}

/**
 * Creates the step-up gate bound to an identity.verify action handler.
 *
 * @param {object} options
 * @param {Function} options.action - Action handler (input, ctx) => Promise<object>, e.g. createIdentityVerifyHandler()
 * @returns {{ requireVerified: Function, handleInbound: Function, gateStep: Function }}
 */
function createStepUp({ action } = {}) {
  if (typeof action !== 'function') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'createStepUp requires an action handler function');
  }

  /**
   * Gate for a required verification level.
   *
   * @returns {Promise<object|null>} null when the level is met, otherwise the prompt to show
   */
  async function requireVerified(ctx, level = 'VERIFIED') {
    const required = requiredLevel(level);
    const state = stateOf(ctx);

    if (levelOf(ctx) >= required) {
      state.pending = null;
      return null;
    }

    if (state.pending) {
      return promptFor(state.pending);
    }

    const channel = resolveChannel(ctx);
    const target = resolveTarget(ctx, channel);
    const result = await action(buildInput(ctx, channel, target, { action: 'start' }), ctx);

    if (!result || result.locked === true || result.status === 'LOCKED') {
      state.pending = null;
      return lockedPrompt();
    }
    if (result.status !== 'PENDING') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `identity.verify start returned unexpected status: ${result.status}`
      );
    }

    state.pending = {
      channel,
      masked_target: maskTarget(target) || 'your contact method',
      expires_at: result.expires_at || null
    };
    return promptFor(state.pending);
  }

  /**
   * Handles one inbound customer message. While a challenge is pending and the message is
   * a 6-digit code, it is submitted to identity.verify (action 'check') and recorded as a marker.
   *
   * @returns {Promise<{ recorded: string, status: string|null, locked: boolean, reply: string|null }>}
   */
  async function handleInbound(ctx, text) {
    const state = stateOf(ctx);
    const raw = text === undefined || text === null ? '' : String(text).trim();

    if (!state.pending || !CODE_PATTERN.test(raw)) {
      return { recorded: recordTurn(ctx, raw), status: null, locked: false, reply: null };
    }

    recordTurn(ctx, SUBMITTED_MARKER);
    const pending = state.pending;
    const result = await action(
      buildInput(ctx, pending.channel, resolveTarget(ctx, pending.channel), { action: 'check', code: raw }),
      ctx
    );
    const status = result && result.status ? result.status : null;

    if (status === 'VERIFIED') {
      state.pending = null;
      return { recorded: SUBMITTED_MARKER, status, locked: false, reply: VERIFIED_TEXT };
    }
    if (status === 'LOCKED' || (result && result.locked === true)) {
      state.pending = null;
      return { recorded: SUBMITTED_MARKER, status: 'LOCKED', locked: true, reply: LOCKED_TEXT };
    }
    if (status === 'EXPIRED') {
      state.pending = null;
      return { recorded: SUBMITTED_MARKER, status, locked: false, reply: EXPIRED_TEXT };
    }
    if (status === 'NO_CHALLENGE') {
      state.pending = null;
      return { recorded: SUBMITTED_MARKER, status, locked: false, reply: NO_CHALLENGE_TEXT };
    }

    const remaining = result && Number.isInteger(result.attempts_remaining) ? result.attempts_remaining : null;
    const reply = remaining === null
      ? 'That code did not match. Please try again.'
      : `That code did not match. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`;
    return { recorded: SUBMITTED_MARKER, status: status || 'FAILED', locked: false, reply };
  }

  /**
   * Gate for one workflow step. Steps with no protected:true field run without verification.
   *
   * @param {object} step - { fields: Array<{ name: string, protected?: boolean }> }
   * @returns {Promise<object|null>} null when the step may run, otherwise the prompt
   */
  async function gateStep(ctx, step) {
    const fields = step && Array.isArray(step.fields) ? step.fields : [];
    if (!fields.some((field) => field && field.protected === true)) return null;
    return requireVerified(ctx, 'VERIFIED');
  }

  return { requireVerified, handleInbound, gateStep };
}

module.exports = {
  createStepUp,
  LEVELS,
  SUBMITTED_MARKER,
  LOCKED_TEXT,
  EXPIRED_TEXT,
  NO_CHALLENGE_TEXT,
  VERIFIED_TEXT
};
