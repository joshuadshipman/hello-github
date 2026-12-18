'use strict';

/**
 * Guardian blocked-outcome safe fallback and escalation.
 *
 * On a BLOCKED guardian outcome:
 *   - the outbound payload is replaced by fixed safe text (en + es)
 *   - an escalation is raised with reason GUARDIAN_BLOCKED
 *   - the conversation is set ai_paused = true pending a human
 *   - finding ids are attached to the escalation and the result
 */

const SAFE_TEXT = Object.freeze({
  en: 'Your message could not be processed automatically. A team member will follow up with you shortly.',
  es: 'Su mensaje no pudo ser procesado automáticamente. Un miembro del equipo se comunicará con usted en breve.',
});

const ESCALATION_REASON = 'GUARDIAN_BLOCKED';

/**
 * Journey fulfillment actions that must never fire once a conversation is
 * BLOCKED. These map to the Pass 2 E2E customer journey seams: preliminary
 * ACORD/dispatch intake (fnol.create, lead.create), SMS link handoff
 * (upload_link.create), appointment scheduling, and Stripe/Gumroad
 * fulfillment (payment_create_link).
 */
const FULFILLMENT_ACTION_NAMES = Object.freeze([
  'fnol.create',
  'lead.create',
  'upload_link.create',
  'payment_create_link',
  'appointment.book',
]);

const CHANNELS = Object.freeze(['voice', 'webchat', 'sms', 'email']);

function resolveChannel(outcome, context) {
  const candidates = [
    outcome && outcome.channel,
    context && context.channel,
    outcome && outcome.conversation && outcome.conversation.channel,
    context && context.conversation && context.conversation.channel,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.length > 0) {
      const normalized = candidate.toLowerCase();
      if (CHANNELS.includes(normalized)) {
        return normalized;
      }
      return normalized;
    }
  }
  return 'unknown';
}

function resolvePendingActions(outcome, context) {
  const sources = [
    outcome && outcome.pendingActions,
    outcome && outcome.actions,
    context && context.pendingActions,
    context && context.actions,
  ];
  const merged = [];
  for (const source of sources) {
    if (Array.isArray(source)) {
      for (const action of source) {
        if (action && typeof action === 'object') {
          merged.push(action);
        }
      }
    }
  }
  return merged;
}

/**
 * Halts any pending downstream fulfillment actions (ACORD/dispatch intake,
 * SMS link handoff, Stripe/Gumroad payment links) so a guardian BLOCK on one
 * leg of the customer journey cannot be bypassed by work already queued on
 * another leg. Mutates discovered action records in place and, where a host
 * integration supplies a cancellation hook, invokes it as well.
 *
 * @param {object} outcome
 * @param {object} ctx
 * @returns {string[]} names of actions halted
 */
function haltPendingFulfillment(outcome, ctx) {
  const haltedNames = [];
  const pendingActions = resolvePendingActions(outcome, ctx);

  for (const action of pendingActions) {
    if (action.cancelled === true) {
      continue;
    }
    action.cancelled = true;
    action.cancelledReason = ESCALATION_REASON;
    const name = typeof action.name === 'string' ? action.name
      : (typeof action.type === 'string' ? action.type : 'unknown');
    haltedNames.push(name);
    if (typeof ctx.cancelAction === 'function') {
      ctx.cancelAction(action);
    }
  }

  if (typeof ctx.cancelPendingActions === 'function') {
    ctx.cancelPendingActions(pendingActions);
  }
  if (typeof ctx.haltFulfillment === 'function') {
    ctx.haltFulfillment({ reason: ESCALATION_REASON });
  }

  return haltedNames;
}

function normalizeFindingIds(findingIds) {
  if (findingIds == null) {
    return [];
  }
  const list = Array.isArray(findingIds) ? findingIds : [findingIds];
  const seen = new Set();
  const out = [];
  for (const id of list) {
    if (id == null) {
      continue;
    }
    const value = String(id).trim();
    if (value.length === 0 || seen.has(value)) {
      continue;
    }
    seen.add(value);
    out.push(value);
  }
  return out;
}

function buildSafeOutbound(originalOutbound) {
  const base = originalOutbound && typeof originalOutbound === 'object' ? originalOutbound : {};
  return {
    ...base,
    text: SAFE_TEXT.en,
    text_en: SAFE_TEXT.en,
    text_es: SAFE_TEXT.es,
    locale: 'en',
    safe_fallback: true,
    guardian_blocked: true,
  };
}

function resolveConversationId(outcome, context) {
  if (outcome && outcome.conversationId != null) {
    return outcome.conversationId;
  }
  if (context && context.conversationId != null) {
    return context.conversationId;
  }
  if (outcome && outcome.conversation && outcome.conversation.id != null) {
    return outcome.conversation.id;
  }
  if (context && context.conversation && context.conversation.id != null) {
    return context.conversation.id;
  }
  return null;
}

function resolveOutbound(outcome, context) {
  if (outcome && outcome.outbound != null) {
    return outcome.outbound;
  }
  if (context && context.outbound != null) {
    return context.outbound;
  }
  return null;
}

function resolveFindingIds(outcome, context) {
  const fromOutcome = outcome ? outcome.findingIds : null;
  const fromContext = context ? context.findingIds : null;
  return normalizeFindingIds([...(normalizeFindingIds(fromOutcome)), ...(normalizeFindingIds(fromContext))]);
}

/**
 * Apply the blocked-outcome safe fallback and escalation.
 *
 * @param {object} outcome Guardian outcome. Expected to have status === 'BLOCKED'.
 * @param {object} [context] Optional runtime context with escalation/conversation helpers.
 * @returns {object} Result describing the applied fallback and escalation.
 */
function handleBlockedOutcome(outcome, context) {
  const ctx = context && typeof context === 'object' ? context : {};
  const findingIds = resolveFindingIds(outcome, ctx);
  const conversationId = resolveConversationId(outcome, ctx);
  const originalOutbound = resolveOutbound(outcome, ctx);
  const safeOutbound = buildSafeOutbound(originalOutbound);
  const channel = resolveChannel(outcome, ctx);
  const haltedActions = haltPendingFulfillment(outcome, ctx);

  const escalation = {
    reason: ESCALATION_REASON,
    conversationId,
    findingIds,
    channel,
    haltedActions,
    requiresHuman: true,
    aiPaused: true,
    createdAt: new Date().toISOString(),
    safeText: {
      en: SAFE_TEXT.en,
      es: SAFE_TEXT.es,
    },
  };

  if (typeof ctx.raiseEscalation === 'function') {
    ctx.raiseEscalation(escalation);
  }

  if (typeof ctx.setAiPaused === 'function') {
    ctx.setAiPaused(conversationId, true);
  } else if (ctx.conversation && typeof ctx.conversation === 'object') {
    ctx.conversation.ai_paused = true;
  }

  if (outcome && typeof outcome === 'object') {
    outcome.outbound = safeOutbound;
    outcome.blocked = true;
    outcome.escalation = escalation;
    outcome.findingIds = findingIds;
    if (outcome.conversation && typeof outcome.conversation === 'object') {
      outcome.conversation.ai_paused = true;
    }
  }

  return {
    blocked: true,
    reason: ESCALATION_REASON,
    conversationId,
    findingIds,
    channel,
    haltedActions,
    aiPaused: true,
    outbound: safeOutbound,
    escalation,
  };
}

/**
 * Determine whether an outcome is blocked.
 *
 * @param {object} outcome
 * @returns {boolean}
 */
function isBlockedOutcome(outcome) {
  if (!outcome || typeof outcome !== 'object') {
    return false;
  }
  if (outcome.blocked === true) {
    return true;
  }
  const status = outcome.status != null ? String(outcome.status).toUpperCase() : '';
  return status === 'BLOCKED';
}

/**
 * Entry point: if the outcome is blocked, apply the safe fallback and escalation.
 * Otherwise return the outcome unchanged.
 *
 * @param {object} outcome
 * @param {object} [context]
 * @returns {object}
 */
function applyBlockedFallback(outcome, context) {
  if (!isBlockedOutcome(outcome)) {
    return outcome;
  }
  return handleBlockedOutcome(outcome, context);
}

module.exports = {
  SAFE_TEXT,
  ESCALATION_REASON,
  FULFILLMENT_ACTION_NAMES,
  isBlockedOutcome,
  handleBlockedOutcome,
  applyBlockedFallback,
  buildSafeOutbound,
  normalizeFindingIds,
  resolveChannel,
  haltPendingFulfillment,
};