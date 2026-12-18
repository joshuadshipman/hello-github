'use strict';

/**
 * Transactional vs. Marketing SMS Purpose Gate (OMNI-SMS-015)
 *
 * Implements communication purpose verification and AI conversational gating for SmsSender:
 * 1. Template-Derived Purpose:
 *    - Purpose is derived from the template definition.
 *    - If the caller passes purpose 'TRANSACTIONAL' with a template marked 'MARKETING'
 *      (or vice versa), the send is DENIED with reason 'PURPOSE_MISMATCH'.
 * 2. Marketing Specific Consent:
 *    - MARKETING sends require consent state GRANTED specifically for purpose 'MARKETING'.
 *    - If only 'TRANSACTIONAL' is granted (or state is UNKNOWN/REVOKED), the send is DENIED
 *      with code 'CONSENT_REQUIRED' and reason 'MARKETING_CONSENT_MISSING'.
 * 3. Free-Form AI Replies:
 *    - Free-form AI messages (no template) are permitted ONLY as TRANSACTIONAL replies
 *      inside an active conversation and MUST carry a valid `replyToEventId`.
 *    - If `replyToEventId` is missing, the send is DENIED with reason 'NOT_A_REPLY'.
 *    - If the conversation is inactive/closed, the send is DENIED with reason 'CONVERSATION_INACTIVE'.
 *
 * Clean-Room Invariants:
 * - Zero ambient environment access.
 * - Zero terminal logging.
 */

const { OmniError, ERROR_CODES } = require('../contracts/errors');

/**
 * Canonical communication purposes.
 */
const PURPOSES = Object.freeze({
  TRANSACTIONAL: 'TRANSACTIONAL',
  MARKETING: 'MARKETING'
});

/**
 * Canonical denial reasons for purpose gating.
 */
const DENY_REASONS = Object.freeze({
  PURPOSE_MISMATCH: 'PURPOSE_MISMATCH',
  MARKETING_CONSENT_MISSING: 'MARKETING_CONSENT_MISSING',
  NOT_A_REPLY: 'NOT_A_REPLY',
  CONVERSATION_INACTIVE: 'CONVERSATION_INACTIVE',
  CONSENT_REVOKED: 'CONSENT_REVOKED'
});

/**
 * Creates an SMS sender gate that enforces purpose classification, template alignment,
 * and AI conversational reply constraints.
 *
 * @param {object} deps
 * @param {object} deps.consentService - Consent service port with state(tenantId, identifier, channel, purpose)
 * @param {object} [deps.consent] - Alias for consentService
 * @param {object} [deps.templateRegistry] - Optional template registry port
 * @param {object} [deps.templates] - Alias for templateRegistry
 * @returns {Function} Gate function usable as a pluggable SmsSender gate or standalone checker
 */
function createPurposeGate(deps = {}) {
  const consent = deps.consentService || deps.consent;
  if (!consent || typeof consent.state !== 'function') {
    throw new OmniError(
      ERROR_CODES.CONFIG_MISSING,
      'createPurposeGate requires consentService with state(tenantId, identifier, channel, purpose) function'
    );
  }

  const templateRegistry = deps.templateRegistry || deps.templates;

  /**
   * Evaluates the outbound send parameters against purpose and consent rules.
   *
   * @param {string|object} arg1 - Tenant ID or params object
   * @param {object} [arg2] - Params object when tenant ID is first arg
   * @returns {Promise<{ decision: 'ALLOW'|'DENY', status: 'ALLOW'|'DENY', code?: string, reason?: string, details?: object }>}
   */
  async function gate(arg1, arg2) {
    let params;
    if (typeof arg1 === 'string' && arg2 && typeof arg2 === 'object') {
      params = { ...arg2, tenantId: arg1 };
    } else if (arg1 && typeof arg1 === 'object') {
      params = arg1;
    } else {
      params = {};
    }

    const tenantId = params.tenantId;
    const to = params.to || params.recipient;
    const callerPurpose = params.purpose ? String(params.purpose).trim().toUpperCase() : null;
    const template = params.template;
    const replyToEventId = params.replyToEventId || params.reply_to_event_id;
    const isAiReply = Boolean(
      params.isAiReply === true ||
      params.is_ai_reply === true ||
      params.isAi === true ||
      params.ai === true ||
      (params.actor && params.actor.kind === 'AGENT_AI')
    );
    const conversation = params.conversation;

    // Resolve template object and declared template purpose if present
    let templatePurpose = null;
    if (template) {
      if (typeof template === 'object' && template !== null) {
        if (template.purpose) {
          templatePurpose = String(template.purpose).trim().toUpperCase();
        }
      } else if (typeof template === 'string' && templateRegistry && typeof templateRegistry.get === 'function') {
        try {
          const tmpl = templateRegistry.get(template, params.locale || 'en');
          if (tmpl && tmpl.purpose) {
            templatePurpose = String(tmpl.purpose).trim().toUpperCase();
          }
        } catch (_) {
          // If registry throws not found, templatePurpose remains null
        }
      }
    }

    // =========================================================================
    // CASE 1: Template is provided
    // =========================================================================
    if (template) {
      // Rule 1: If caller passes purpose that conflicts with template purpose -> PURPOSE_MISMATCH
      if (callerPurpose && templatePurpose && callerPurpose !== templatePurpose) {
        return {
          decision: 'DENY',
          status: 'DENY',
          code: ERROR_CODES.CONSENT_REQUIRED,
          reason: DENY_REASONS.PURPOSE_MISMATCH,
          details: {
            caller_purpose: callerPurpose,
            template_purpose: templatePurpose
          }
        };
      }

      const effectivePurpose = templatePurpose || callerPurpose || PURPOSES.TRANSACTIONAL;

      // Rule 2: MARKETING sends require consent state GRANTED specifically for MARKETING
      if (effectivePurpose === PURPOSES.MARKETING) {
        const marketingState = await consent.state(tenantId, to, 'SMS', PURPOSES.MARKETING);
        if (marketingState !== 'GRANTED') {
          return {
            decision: 'DENY',
            status: 'DENY',
            code: ERROR_CODES.CONSENT_REQUIRED,
            reason: DENY_REASONS.MARKETING_CONSENT_MISSING,
            details: {
              marketing_consent_state: marketingState
            }
          };
        }
      }

      // Rule 3: TRANSACTIONAL sends with revoked consent
      if (effectivePurpose === PURPOSES.TRANSACTIONAL) {
        const txState = await consent.state(tenantId, to, 'SMS', PURPOSES.TRANSACTIONAL);
        if (txState === 'REVOKED') {
          return {
            decision: 'DENY',
            status: 'DENY',
            code: ERROR_CODES.CONSENT_REQUIRED,
            reason: DENY_REASONS.CONSENT_REVOKED,
            details: {
              transactional_consent_state: txState
            }
          };
        }
      }

      return {
        decision: 'ALLOW',
        status: 'ALLOW'
      };
    }

    // =========================================================================
    // CASE 2: No template (Free-form message)
    // =========================================================================

    // Free-form AI messages are allowed ONLY as TRANSACTIONAL replies in active conversations
    if (isAiReply) {
      // Free-form AI reply cannot be MARKETING
      if (callerPurpose && callerPurpose === PURPOSES.MARKETING) {
        return {
          decision: 'DENY',
          status: 'DENY',
          code: ERROR_CODES.CONSENT_REQUIRED,
          reason: DENY_REASONS.PURPOSE_MISMATCH,
          details: {
            caller_purpose: callerPurpose,
            rule: 'Free-form AI replies are strictly TRANSACTIONAL'
          }
        };
      }

      // Must carry replyToEventId
      if (!replyToEventId || typeof replyToEventId !== 'string' || !replyToEventId.trim()) {
        return {
          decision: 'DENY',
          status: 'DENY',
          code: ERROR_CODES.CONSENT_REQUIRED,
          reason: DENY_REASONS.NOT_A_REPLY,
          details: {
            replyToEventId: replyToEventId || null
          }
        };
      }

      // Must be inside an active conversation if conversation is provided
      if (conversation && typeof conversation === 'object') {
        const status = conversation.status ? String(conversation.status).trim().toUpperCase() : null;
        if (
          status === 'RESOLVED' ||
          status === 'CLOSED' ||
          status === 'ARCHIVED' ||
          conversation.active === false ||
          conversation.is_active === false
        ) {
          return {
            decision: 'DENY',
            status: 'DENY',
            code: ERROR_CODES.CONSENT_REQUIRED,
            reason: DENY_REASONS.CONVERSATION_INACTIVE,
            details: {
              conversation_status: status
            }
          };
        }
      }

      return {
        decision: 'ALLOW',
        status: 'ALLOW'
      };
    }

    // Non-AI free-form messages (e.g. human operator takeover):
    // If caller explicitly passed MARKETING, verify marketing consent
    if (callerPurpose === PURPOSES.MARKETING) {
      const marketingState = await consent.state(tenantId, to, 'SMS', PURPOSES.MARKETING);
      if (marketingState !== 'GRANTED') {
        return {
          decision: 'DENY',
          status: 'DENY',
          code: ERROR_CODES.CONSENT_REQUIRED,
          reason: DENY_REASONS.MARKETING_CONSENT_MISSING,
          details: {
            marketing_consent_state: marketingState
          }
        };
      }
    }

    return {
      decision: 'ALLOW',
      status: 'ALLOW'
    };
  }

  // Support both gate(params) and gate.check(params) / gate.gate(params)
  gate.gate = gate;
  gate.check = gate;

  return gate;
}

module.exports = {
  createPurposeGate,
  PURPOSES,
  DENY_REASONS
};
