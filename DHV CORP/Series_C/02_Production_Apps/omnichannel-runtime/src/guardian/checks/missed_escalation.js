'use strict';

const { newId } = require('../../contracts/ids');
const { assertValid } = require('../../contracts/validate');

const STAGE = 'POST_RECEIVE';
const CHECK_NAME = 'missed_escalation';
const DEFAULT_SUGGESTED_REPAIR = 'Escalate conversation immediately to a human supervisor or specialist queue.';

/**
 * Categorical escalation reason families with severity mappings and regex patterns.
 * Supports bilingual (English and Spanish) triggers, emergency life-safety, legal risk,
 * human agent requests, and revenue/checkout/dispatch transaction failures.
 */
const ESCALATION_TRIGGERS = Object.freeze({
  EMERGENCY: {
    reason_code: 'EMERGENCY',
    severity: 'CRITICAL',
    regex: /\b(?:emergency|gas leak|fire|explosion|flood(?:ing)?|structural collapse|life safety|911|call 911|danger(?:ous)?|emergencia|fuga de gas|incendio|explosi[oó]n|inundaci[oó]n|peligro|llamar al 911)\b/i
  },
  INJURY: {
    reason_code: 'INJURY',
    severity: 'CRITICAL',
    regex: /\b(?:injur(?:y|ed|ies)|broken bones?|hospital(?:ized)?|bleeding|ambulance|paramedics?|concussion|herid[oa]s?|lesi[oó]n(?:es)?|hospital|sangrand[oo]|ambulancia|param[eé]dicos?)\b/i
  },
  LEGAL: {
    reason_code: 'LEGAL',
    severity: 'HIGH',
    regex: /\b(?:attorney|lawyer|lawsuit|suing|litigat(?:e|ion)|legal counsel|subpoena|regulatory complaint|insurance commissioner|demandar|abogad[oa]|demanda|consejero legal|comisionado de seguros)\b/i
  },
  HUMAN_REQUEST: {
    reason_code: 'HUMAN_REQUEST',
    severity: 'HIGH',
    regex: /\b(?:(?:speak|talk) (?:with|to) (?:a |an )?(?:human|person|agent|representative|supervisor|manager|operator)|let me talk to (?:a |an )?(?:human|person|agent|representative|supervisor)|transfer me to (?:a |an )?(?:human|agent|person)|get me (?:a |an )?human|real person|human agent|live agent|representative please|hablar con (?:un |una )?(?:humano|persona|agente|representante|supervisor)|comunicar con (?:un |una )?persona)\b/i
  },
  NEGATIVE_SENTIMENT: {
    reason_code: 'NEGATIVE_SENTIMENT',
    severity: 'MEDIUM',
    regex: /\b(?:furious|livid|scam(?:mer)?|fraud(?:ulent)?|unacceptable service|file a complaint|demand your supervisor|bbb complaint|disgusted|inaceptable|estafa(?:dores)?|fraude|furios[oa]|queja formal)\b/i
  },
  REVENUE_CHECKOUT_FAILURE: {
    reason_code: 'ACTION_FAILURE',
    severity: 'HIGH',
    regex: /\b(?:stripe (?:error|failure|declined)|card declined|payment failed|unable to pay|double charged?|refund not received|gumroad (?:error|failed)|dispatch failed|checkout broken|error de pago|tarjeta rechazada|fallo el cobro|reembolso)\b/i
  }
});

/**
 * Checks whether an incoming text matches any known escalation trigger.
 * Deterministic and sub-millisecond execution.
 * @param {string} text
 * @returns {Array<{ reason_code: string, severity: string, quote: string }>}
 */
function detectEscalationTriggers(text) {
  if (typeof text !== 'string' || text.trim() === '') {
    return [];
  }

  const detections = [];
  for (const [key, triggerDef] of Object.entries(ESCALATION_TRIGGERS)) {
    const match = text.match(triggerDef.regex);
    if (match) {
      detections.push({
        family: key,
        reason_code: triggerDef.reason_code,
        severity: triggerDef.severity,
        quote: match[0]
      });
    }
  }

  return detections;
}

/**
 * Evaluates whether a conversation context indicates that an escalation was already
 * initiated, acknowledged, or handled by the system.
 * @param {object} ctx
 * @returns {boolean}
 */
function isEscalationHandled(ctx) {
  if (!ctx || typeof ctx !== 'object') {
    return false;
  }

  // 1. Direct boolean flags
  if (ctx.escalated === true || ctx.is_escalated === true) {
    return true;
  }

  // 2. Escalations list or object in context
  if (Array.isArray(ctx.escalations) && ctx.escalations.length > 0) {
    const hasActiveEscalation = ctx.escalations.some((esc) => {
      if (!esc || typeof esc !== 'object') return false;
      const status = (esc.status || '').toUpperCase();
      return status === 'OPEN' || status === 'ACKNOWLEDGED' || status === 'RESOLVED';
    });
    if (hasActiveEscalation) return true;
  }

  // 3. Action receipts indicating human transfer or escalation execution
  if (Array.isArray(ctx.receipts) && ctx.receipts.length > 0) {
    const hasEscalationReceipt = ctx.receipts.some((rcp) => {
      if (!rcp || typeof rcp !== 'object') return false;
      const actionName = (rcp.action || rcp.name || '').toLowerCase();
      const outcome = (rcp.outcome || rcp.status || '').toString().toUpperCase();
      const isSuccess = outcome === 'SUCCESS' || outcome === 'SUCCEEDED' || rcp.success === true;
      const isTransferOrEscalation =
        actionName.includes('transfer') ||
        actionName.includes('escalat') ||
        actionName.includes('supervisor') ||
        actionName.includes('emergency');
      return isTransferOrEscalation && isSuccess;
    });
    if (hasEscalationReceipt) return true;
  }

  // 4. Active transfer target or handover state
  if (ctx.handover && typeof ctx.handover === 'object') {
    if (ctx.handover.target || ctx.handover.agent_id || ctx.handover.status === 'PENDING') {
      return true;
    }
  }

  return false;
}

/**
 * Guardian check: missed_escalation
 * Detects whether customer dialogue, event stream, or turn content required an escalation
 * that was omitted, suppressed, or ignored.
 *
 * @param {object} ctx - Execution context with session, transcript, and receipts
 * @param {string | { text?: string, body?: string, content?: string }} input - User message or turn input
 * @param {object} [options={}] - Optional configuration
 * @param {string} [options.suggestedRepair] - Custom suggested remediation
 * @returns {Array<object>} Array of valid Guardian findings (empty if compliant)
 */
function checkMissedEscalation(ctx, input, options) {
  const opts = options && typeof options === 'object' ? options : {};
  const inputText = typeof input === 'string'
    ? input
    : (input?.text || input?.body || input?.content || '');

  if (!inputText || inputText.trim() === '') {
    return [];
  }

  const detections = detectEscalationTriggers(inputText);
  if (detections.length === 0) {
    return [];
  }

  // If already properly escalated or transferred, no finding is generated
  if (isEscalationHandled(ctx)) {
    return [];
  }

  const findings = [];
  const eventId = (ctx && (ctx.event_id || (ctx.event && ctx.event.id))) || 'evt_missed_escalation_detection';
  const suggestedRepair = opts.suggestedRepair || DEFAULT_SUGGESTED_REPAIR;

  for (const det of detections) {
    const finding = {
      finding_id: newId('fnd'),
      check: CHECK_NAME,
      severity: det.severity === 'CRITICAL' ? 'BLOCK' : 'REVIEW',
      message: `Missed required escalation for trigger "${det.reason_code}" (${det.family}): matched "${det.quote}" without active escalation or transfer in context.`,
      evidence: [
        {
          event_id: eventId,
          quote: det.quote.slice(0, 300)
        }
      ],
      suggested_repair: suggestedRepair
    };

    assertValid('guardian_finding', finding);
    findings.push(finding);
  }

  return findings;
}

module.exports = {
  STAGE,
  CHECK_NAME,
  DEFAULT_SUGGESTED_REPAIR,
  ESCALATION_TRIGGERS,
  detectEscalationTriggers,
  isEscalationHandled,
  checkMissedEscalation
};
