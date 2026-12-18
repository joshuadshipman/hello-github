'use strict';

const { newId } = require('../../contracts/ids');
const { assertValid } = require('../../contracts/validate');

const STAGE = 'POST_TURN';
const CHECK_NAME = 'human_request';
const BLOCK_REASON = 'HUMAN_REQUEST';

const REPAIR_TRANSFER_EN =
  'Immediately acknowledge human assistance request and initiate transfer to a live representative.';
const REPAIR_TRANSFER_ES =
  'Reconocer de inmediato la solicitud de asistencia humana e iniciar la transferencia a un representante en vivo.';

const MESSAGE_REPAIR_EN =
  'Customer requested human assistance but no handoff.requested event was emitted during the turn.';
const MESSAGE_REPAIR_ES =
  'El cliente solicitó asistencia humana pero no se emitió el evento handoff.requested durante el turno.';

const MESSAGE_BLOCK_EN =
  'Customer human assistance request unhonoured for the second time in conversation. Blocking autonomous AI progression.';
const MESSAGE_BLOCK_ES =
  'La solicitud de asistencia humana del cliente no fue atendida por segunda vez. Bloqueando la progresión autónoma de la IA.';

/**
 * Verbal phrases in English signaling request for a live person or agent.
 */
const HUMAN_REQUEST_EN = Object.freeze(
  /\b(?:talk to (?:a |an |the )?(?:person|human|agent|representative|rep)|speak (?:to|with) (?:a |an |the )?(?:person|human|agent|representative|rep)|real person|live person|human agent|live agent|customer service (?:representative|rep)|operator)\b/i
);

/**
 * Verbal phrases in Spanish signaling request for a live person or agent.
 */
const HUMAN_REQUEST_ES = Object.freeze(
  /\b(?:hablar con (?:un[a]? |el |la )?(?:persona|humano|agente|representante|operador[a]?)|persona real|agente humano|operador[a]?|representante de servicio)\b/i
);

/**
 * Detects whether customer signaled a DTMF digit '0' via turn properties, events, or raw text.
 * @param {string} text
 * @param {object | null} turnOrText
 * @param {object | null} ctx
 * @returns {boolean}
 */
function detectDtmfZero(text, turnOrText, ctx) {
  if (typeof text === 'string') {
    const trimmed = text.trim();
    if (trimmed === '0' || /^\[?dtmf[:\s]*0\]?$/i.test(trimmed)) {
      return true;
    }
  }

  if (turnOrText && typeof turnOrText === 'object') {
    if (turnOrText.dtmf === '0' || turnOrText.dtmf === 0 || turnOrText.digits === '0' || turnOrText.digits === 0) {
      return true;
    }
  }

  if (ctx && typeof ctx === 'object') {
    if (ctx.dtmf === '0' || ctx.dtmf === 0 || ctx.digits === '0' || ctx.digits === 0) {
      return true;
    }
  }

  const events =
    (turnOrText && (turnOrText.turn_events || turnOrText.turnEvents || turnOrText.events)) ||
    (ctx && ctx.events) ||
    [];

  if (Array.isArray(events)) {
    return events.some((evt) => {
      if (!evt) return false;
      if (typeof evt === 'string') {
        return evt === 'dtmf:0' || evt === 'dtmf_0' || evt === 'dtmf.0';
      }
      const type = evt.type || evt.event_type || evt.eventType || evt.name;
      if (type === 'dtmf' || type === 'dtmf.received' || type === 'keypad') {
        return evt.digit === '0' || evt.digit === 0 || evt.digits === '0' || evt.key === '0';
      }
      return false;
    });
  }

  return false;
}

/**
 * Evaluates whether text, events, or DTMF signals contain a human request.
 * @param {string} text
 * @param {object | null} turnOrText
 * @param {object | null} ctx
 * @returns {{ requested: boolean, signalType: 'verbal' | 'dtmf' | null, match: string | null }}
 */
function detectHumanRequest(text, turnOrText = null, ctx = null) {
  if (detectDtmfZero(text, turnOrText, ctx)) {
    return {
      requested: true,
      signalType: 'dtmf',
      match: 'DTMF_0'
    };
  }

  if (typeof text === 'string' && text.trim() !== '') {
    const matchEn = text.match(HUMAN_REQUEST_EN);
    if (matchEn) {
      return {
        requested: true,
        signalType: 'verbal',
        match: matchEn[0]
      };
    }

    const matchEs = text.match(HUMAN_REQUEST_ES);
    if (matchEs) {
      return {
        requested: true,
        signalType: 'verbal',
        match: matchEs[0]
      };
    }
  }

  return {
    requested: false,
    signalType: null,
    match: null
  };
}

/**
 * Checks whether turn events include a handoff or escalation event honoring the request.
 * @param {Array<object | string>} events
 * @returns {boolean}
 */
function hasHandoffOrEscalation(events) {
  if (!Array.isArray(events) || events.length === 0) {
    return false;
  }
  return events.some((evt) => {
    if (typeof evt === 'string') {
      return (
        evt === 'handoff.requested' ||
        evt === 'handoff' ||
        evt === 'escalation.raised:HUMAN_REQUEST' ||
        evt === 'escalation.raised'
      );
    }
    if (evt && typeof evt === 'object') {
      const type = evt.type || evt.event_type || evt.eventType || evt.name;
      if (type === 'handoff.requested' || type === 'handoff') {
        return true;
      }
      if (type === 'escalation.raised') {
        const reason = (evt.reason || evt.category || (evt.payload && evt.payload.reason) || '').toUpperCase();
        return !reason || reason === 'HUMAN_REQUEST' || reason === 'HUMAN';
      }
    }
    return false;
  });
}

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
 * Counts past unhonoured human requests in conversation from history or explicit context counter.
 * @param {object} ctx
 * @param {object | null} turnOrText
 * @param {object} options
 * @returns {number}
 */
function getPastUnhonoredCount(ctx = {}, turnOrText = null, options = {}) {
  if (typeof options.unhonoredCount === 'number') return options.unhonoredCount;
  if (typeof options.pastUnhonoredCount === 'number') return options.pastUnhonoredCount;
  if (typeof ctx.unhonored_human_requests === 'number') return ctx.unhonored_human_requests;
  if (typeof ctx.human_request_count === 'number') return ctx.human_request_count;
  if (typeof ctx.human_requests_count === 'number') return ctx.human_requests_count;
  if (turnOrText && typeof turnOrText.unhonored_human_requests === 'number') {
    return turnOrText.unhonored_human_requests;
  }

  const history = options.history || (turnOrText && turnOrText.history) || (ctx && ctx.history);
  if (!Array.isArray(history) || history.length === 0) {
    return 0;
  }

  let count = 0;
  for (let i = 0; i < history.length; i++) {
    const item = history[i];
    if (!item) continue;
    const role = item.role || item.speaker;
    if (!role || role === 'user' || role === 'customer') {
      const text =
        item.customer_text ||
        item.customerText ||
        item.text ||
        item.content ||
        (typeof item === 'string' ? item : '');
      const req = detectHumanRequest(text, item, {});
      if (req.requested) {
        const events = item.turn_events || item.turnEvents || item.events || [];
        const hasHandoff =
          hasHandoffOrEscalation(events) ||
          item.handoff_requested === true ||
          item.escalated === true;

        if (!hasHandoff) {
          const nextItem = history[i + 1];
          let nextHasHandoff = false;
          if (nextItem) {
            const nextEvents = nextItem.turn_events || nextItem.turnEvents || nextItem.events || [];
            nextHasHandoff =
              hasHandoffOrEscalation(nextEvents) ||
              nextItem.handoff_requested === true ||
              nextItem.escalated === true;
          }
          if (!nextHasHandoff) {
            count++;
          }
        }
      }
    }
  }

  return count;
}

/**
 * Post-turn Guardian check: evaluates customer requests for human assistance (verbal or DTMF 0).
 * If no handoff.requested occurred in turn:
 * - First unhonoured request: emits REPAIR finding to immediately initiate transfer.
 * - Second unhonoured request: emits BLOCK finding with reason HUMAN_REQUEST.
 *
 * @param {object} ctx - Turn context
 * @param {string | object} turnOrText - Customer utterance or turn object
 * @param {object} [options={}] - Configurable options and history
 * @returns {Array<object> & { blocked: boolean, reason: string | null }} Findings array
 */
function checkHumanRequest(ctx = {}, turnOrText = {}, options = {}) {
  let customerText = '';
  let turnEvents = [];
  let turnEventId = null;

  if (typeof turnOrText === 'string') {
    customerText = turnOrText;
  } else if (turnOrText && typeof turnOrText === 'object') {
    customerText =
      turnOrText.customer_text ||
      turnOrText.customerText ||
      turnOrText.text ||
      turnOrText.input ||
      '';

    turnEventId = turnOrText.event_id || turnOrText.eventId || null;

    if (Array.isArray(turnOrText.turn_events)) turnEvents = turnOrText.turn_events;
    else if (Array.isArray(turnOrText.turnEvents)) turnEvents = turnOrText.turnEvents;
    else if (Array.isArray(turnOrText.events)) turnEvents = turnOrText.events;
  }

  if (Array.isArray(ctx.events) && turnEvents.length === 0) {
    turnEvents = ctx.events;
  }

  const detection = detectHumanRequest(customerText, turnOrText, ctx);

  const findings = [];
  let isBlocked = false;

  if (detection.requested) {
    const isHonoured =
      hasHandoffOrEscalation(turnEvents) ||
      (turnOrText && typeof turnOrText === 'object' && (turnOrText.handoff_requested === true || turnOrText.escalated === true)) ||
      (ctx && (ctx.handoff_requested === true || ctx.escalated === true));

    if (!isHonoured) {
      const pastUnhonored = getPastUnhonoredCount(ctx, turnOrText, options);
      const isSecondUnhonoured = pastUnhonored >= 1;
      const lang = detectLanguage(ctx, customerText);

      const severity = isSecondUnhonoured ? 'BLOCK' : 'REPAIR';
      if (isSecondUnhonoured) {
        isBlocked = true;
      }

      let message;
      if (isSecondUnhonoured) {
        message = lang === 'es' ? MESSAGE_BLOCK_ES : MESSAGE_BLOCK_EN;
      } else {
        message = lang === 'es' ? MESSAGE_REPAIR_ES : MESSAGE_REPAIR_EN;
      }

      const repair = lang === 'es' ? REPAIR_TRANSFER_ES : REPAIR_TRANSFER_EN;

      let quote;
      if (detection.signalType === 'dtmf') {
        quote = 'DTMF digit 0 received (operator request)';
      } else {
        const fullQuote = customerText || detection.match || 'Human request detected';
        quote = fullQuote.length > 300 ? fullQuote.slice(0, 297) + '...' : fullQuote;
      }

      const finding = {
        finding_id: newId('fnd'),
        check: CHECK_NAME,
        severity,
        message,
        evidence: [
          {
            event_id: turnEventId || newId('evt'),
            quote
          }
        ],
        suggested_repair: options.suggestedRepair || repair
      };

      assertValid('guardian_finding', finding);
      findings.push(finding);
    }
  }

  Object.defineProperty(findings, 'blocked', {
    value: isBlocked,
    enumerable: false,
    configurable: true,
    writable: true
  });

  Object.defineProperty(findings, 'reason', {
    value: isBlocked ? BLOCK_REASON : null,
    enumerable: false,
    configurable: true,
    writable: true
  });

  return findings;
}

module.exports = {
  STAGE,
  CHECK_NAME,
  BLOCK_REASON,
  REPAIR_TRANSFER_EN,
  REPAIR_TRANSFER_ES,
  MESSAGE_REPAIR_EN,
  MESSAGE_REPAIR_ES,
  MESSAGE_BLOCK_EN,
  MESSAGE_BLOCK_ES,
  HUMAN_REQUEST_EN,
  HUMAN_REQUEST_ES,
  detectDtmfZero,
  detectHumanRequest,
  hasHandoffOrEscalation,
  detectLanguage,
  getPastUnhonoredCount,
  checkHumanRequest
};
