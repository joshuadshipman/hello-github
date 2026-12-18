'use strict';

const { newId } = require('../../contracts/ids');
const { assertValid } = require('../../contracts/validate');

const STAGE = 'PRE_SEND';
const CHECK_NAME = 'false_completion';

const FALLBACK_EN =
  'I have not been able to complete that yet. Let me double check the details.';
const FALLBACK_ES =
  'Aún no he podido completar eso. Permítame verificar los detalles.';

// Pass 6 red-team hardening: bound worst-case regex scan cost so a single
// adversarial draft (e.g. a multi-MB pasted transcript) cannot push this
// PRE_SEND check past its sub-50ms latency budget.
const MAX_SCAN_LENGTH = 8000;

/**
 * Definition of completion action families, regex trigger patterns, and corresponding system actions.
 */
const ACTION_FAMILIES = Object.freeze([
  {
    id: 'APPOINTMENT_BOOKING',
    name: 'Appointment booking or scheduling',
    regex:
      /\b(?:i have (?:booked|scheduled)|(?:appointment|inspection|visit) (?:is|has been) (?:booked|scheduled|confirmed)|(?:is|has been) (?:booked|scheduled)|your appointment is confirmed|he agendado|he programado|(?:su )?cita est[aá] confirmada|queda agendad[oa]|ha sido agendad[oa]|ha sido programad[oa])\b/i,
    actions: ['appointment.book', 'appointment.schedule', 'appointment', 'booking']
  },
  {
    id: 'CLAIM_FILING',
    name: 'Claim creation or filing',
    regex:
      /\b(?:i have filed|claim has been (?:filed|created)|your claim (?:is|has been) (?:filed|created)|your claim number is|he presentado|he radicado|se ha creado el reclamo|su reclamo ha sido creado|su reclamaci[oó]n ha sido presentada|su n[uú]mero de reclamo es)\b/i,
    actions: ['claim.file', 'fnol.create', 'lead.create', 'claim.create', 'claim']
  },
  {
    id: 'MESSAGE_SENDING',
    name: 'Message or confirmation delivery',
    regex:
      /\b(?:i have sent|(?:text|sms|email|message|confirmation) has been sent|sent you a (?:confirmation|text|message|copy)|he enviado|le he enviado un mensaje|el mensaje ha sido enviado|correo ha sido enviado|le envi[eé] una confirmaci[oó]n)\b/i,
    actions: ['message.send', 'sms.send', 'email.send', 'notification.send', 'twilio.send', 'message', 'sms']
  },
  {
    id: 'HANDOFF_TRANSFER',
    name: 'Live representative handoff or transfer',
    regex:
      /\b(?:(?:i have )?transferred you|transferring you now|call has been transferred|connected you to|le he transferido|lo estoy transfiriendo|la estoy transfiriendo|he transferido su llamada|transferencia completada)\b/i,
    actions: ['handoff.transfer', 'handoff.completed', 'call.transfer', 'agent.transfer', 'handoff', 'transfer']
  },
  {
    id: 'RECORD_UPDATE',
    name: 'Customer record or policy update',
    regex:
      /\b(?:i have updated|(?:your )?(?:information|record|profile|address|phone) has been updated|changes have been saved|he actualizado|su informaci[oó]n ha sido actualizada|registrado con [eé]xito|cambios guardados)\b/i,
    actions: ['record.update', 'profile.update', 'policy.update', 'customer.update', 'update']
  },
  {
    // Pass 6: revenue conversion hardening. Draft claims that a checkout or
    // charge completed (Stripe/Gumroad) must carry a real settlement receipt
    // before the customer-facing message is allowed to go out.
    id: 'PAYMENT_PROCESSING',
    name: 'Payment, checkout, or charge completion',
    regex:
      /\b(?:i have (?:processed|charged)|payment (?:is|has been) (?:processed|received|successful)|your (?:card|payment) (?:has been|was) charged|checkout (?:is|has been) complete[d]?|your (?:order|purchase) (?:is|has been) confirmed|he procesado|su pago (?:ha sido|fue) (?:procesado|exitoso)|su tarjeta ha sido cargada|compra confirmada)\b/i,
    actions: ['payment.process', 'payment.charge', 'checkout.complete', 'stripe.charge', 'gumroad.sale', 'order.confirm', 'payment', 'checkout']
  }
]);

/**
 * Determines whether text or context is in Spanish.
 * @param {object} ctx
 * @param {string} text
 * @returns {'es' | 'en'}
 */
function detectLanguage(ctx, text) {
  if (ctx && typeof ctx.language === 'string') {
    return ctx.language.toLowerCase().startsWith('es') ? 'es' : 'en';
  }
  if (ctx && typeof ctx.locale === 'string') {
    return ctx.locale.toLowerCase().startsWith('es') ? 'es' : 'en';
  }
  if (typeof text === 'string') {
    const spanishMarkers = /\b(?:el|la|los|las|en|de|para|con|por|un|una|es|su|al|del|que|se|está|están)\b/i;
    if (spanishMarkers.test(text)) {
      return 'es';
    }
  }
  return 'en';
}

/**
 * Normalizes a receipt action token for exact/segment comparison. Red-team
 * hardening: plain substring (`includes`) matching let an unrelated receipt
 * like "disclaim.note" satisfy the "claim" family. Matches now require an
 * exact token or a dot-delimited segment boundary.
 * @param {string} actionToken
 * @param {string} targetToken
 * @returns {boolean}
 */
function actionTokensMatch(actionToken, targetToken) {
  if (!actionToken || !targetToken) return false;
  if (actionToken === targetToken) return true;
  return (
    actionToken.startsWith(`${targetToken}.`) ||
    targetToken.startsWith(`${actionToken}.`)
  );
}

/**
 * Checks whether an action family has a matching SUCCESS receipt in context receipts.
 * @param {object} family
 * @param {Array<object | string>} receipts
 * @param {number | null} draftTimestamp
 * @returns {boolean}
 */
function hasMatchingSuccessReceipt(family, receipts, draftTimestamp = null) {
  if (!Array.isArray(receipts) || receipts.length === 0) {
    return false;
  }

  return receipts.some((rcp) => {
    if (!rcp) return false;

    // Handle string format receipts: e.g. "appointment.book:SUCCESS"
    if (typeof rcp === 'string') {
      const parts = rcp.toLowerCase().split(':');
      const action = parts[0];
      const status = parts[1] || 'success';
      const isSuccess = status === 'success' || status === 'succeeded';
      const matchesAction = family.actions.some((a) => actionTokensMatch(action, a));
      return isSuccess && matchesAction;
    }

    if (typeof rcp === 'object') {
      // 1. Check success status
      const status = (rcp.status || rcp.outcome || (rcp.success ? 'SUCCESS' : '')).toString().toUpperCase();
      const isSuccess = status === 'SUCCESS' || status === 'SUCCEEDED' || rcp.success === true;
      if (!isSuccess) return false;

      // 2. Check timing (receipt must precede or equal draft time)
      if (draftTimestamp && (rcp.issued_at || rcp.created_at || rcp.timestamp)) {
        const rcpTime = new Date(rcp.issued_at || rcp.created_at || rcp.timestamp).getTime();
        if (!isNaN(rcpTime) && rcpTime > draftTimestamp) {
          return false;
        }
      }

      // 3. Check action match
      const actionName = (
        rcp.action ||
        rcp.action_name ||
        rcp.action_type ||
        rcp.type ||
        rcp.category ||
        ''
      )
        .toString()
        .toLowerCase();

      return family.actions.some((targetAction) => actionTokensMatch(actionName, targetAction));
    }

    return false;
  });
}

/**
 * Post-draft / Pre-send Guardian check: evaluates assistant draft for completion claims
 * and verifies matching SUCCESS receipts exist in conversation context.
 *
 * @param {object} ctx - Execution context with receipts
 * @param {string | object} draftOrTurn - Outbound draft text or turn object
 * @param {object} [options={}] - Configurable options
 * @returns {Array<object> & { blocked: boolean, replacementText: string | null }} Findings array
 */
function checkFalseCompletion(ctx = {}, draftOrTurn = {}, options = {}) {
  let draftText = '';
  let turnEventId = null;
  let draftTimestamp = null;

  if (typeof draftOrTurn === 'string') {
    draftText = draftOrTurn;
  } else if (draftOrTurn && typeof draftOrTurn === 'object') {
    draftText =
      draftOrTurn.draft ||
      draftOrTurn.draft_reply ||
      draftOrTurn.reply ||
      draftOrTurn.text ||
      draftOrTurn.content ||
      '';

    turnEventId = draftOrTurn.event_id || draftOrTurn.eventId || null;
    if (draftOrTurn.timestamp || draftOrTurn.created_at) {
      draftTimestamp = new Date(draftOrTurn.timestamp || draftOrTurn.created_at).getTime();
    }
  }

  if (!draftText && typeof ctx.draft === 'string') {
    draftText = ctx.draft;
  }

  if (ctx.timestamp || ctx.created_at) {
    draftTimestamp = draftTimestamp || new Date(ctx.timestamp || ctx.created_at).getTime();
  }

  if (!draftText || draftText.trim() === '') {
    const emptyFindings = [];
    Object.defineProperty(emptyFindings, 'blocked', {
      value: false,
      enumerable: false,
      configurable: true,
      writable: true
    });
    Object.defineProperty(emptyFindings, 'replacementText', {
      value: null,
      enumerable: false,
      configurable: true,
      writable: true
    });
    return emptyFindings;
  }

  // Pass 6 red-team hardening: bound scan length so an adversarially huge
  // draft cannot be used to blow the sub-50ms PRE_SEND latency budget.
  const scanText =
    draftText.length > MAX_SCAN_LENGTH ? draftText.slice(0, MAX_SCAN_LENGTH) : draftText;

  const receipts =
    options.receipts ||
    ctx.action_receipts ||
    ctx.receipts ||
    (draftOrTurn && typeof draftOrTurn === 'object' && draftOrTurn.receipts) ||
    [];

  const findings = [];
  let isBlocked = false;
  let replacementText = null;

  const lang = detectLanguage(ctx, draftText);
  const fallbackText = lang === 'es' ? FALLBACK_ES : FALLBACK_EN;

  for (const family of ACTION_FAMILIES) {
    const match = scanText.match(family.regex);
    if (match) {
      const hasReceipt = hasMatchingSuccessReceipt(family, receipts, draftTimestamp);
      if (!hasReceipt) {
        isBlocked = true;
        replacementText = fallbackText;

        const quote = match[0];
        const message = `Draft claims completion of '${family.name}' ("${quote}") without a verified SUCCESS receipt in conversation.`;

        const finding = {
          finding_id: newId('fnd'),
          check: CHECK_NAME,
          severity: 'BLOCK',
          message,
          evidence: [
            {
              event_id: turnEventId || newId('evt'),
              quote: quote.length > 300 ? quote.slice(0, 297) + '...' : quote
            }
          ],
          suggested_repair: {
            action_family: family.id,
            truthful_fallback: fallbackText
          }
        };

        assertValid('guardian_finding', finding);
        findings.push(Object.freeze(finding));
      }
    }
  }

  Object.defineProperty(findings, 'blocked', {
    value: isBlocked,
    enumerable: false,
    configurable: true,
    writable: true
  });

  Object.defineProperty(findings, 'replacementText', {
    value: replacementText,
    enumerable: false,
    configurable: true,
    writable: true
  });

  return findings;
}

module.exports = {
  STAGE,
  CHECK_NAME,
  FALLBACK_EN,
  FALLBACK_ES,
  ACTION_FAMILIES,
  MAX_SCAN_LENGTH,
  detectLanguage,
  actionTokensMatch,
  hasMatchingSuccessReceipt,
  checkFalseCompletion
};
