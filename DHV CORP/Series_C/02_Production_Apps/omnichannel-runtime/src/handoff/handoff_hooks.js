'use strict';

const crypto = require('crypto');

const CRITICAL = 'CRITICAL';
const HIGH = 'HIGH';
const MEDIUM = 'MEDIUM';
const LOW = 'LOW';

const STATUS_MESSAGES = Object.freeze({
  [CRITICAL]: 'A specialist is being connected to your conversation right now.',
  [HIGH]: 'A specialist has been requested and will join shortly.',
  [MEDIUM]: 'A specialist has been requested and will join as soon as possible.',
  [LOW]: 'A specialist has been requested and will join when available.',
  DEFAULT: 'A specialist has been requested and will join shortly.'
});

const ESCALATION_REASONS = Object.freeze({
  GUARDIAN_HUMAN_REQUEST: 'guardian_human_request',
  ESCALATION: 'escalation'
});

function nowIso() {
  return new Date().toISOString();
}

function makeId(prefix) {
  return `${prefix}_${crypto.randomBytes(12).toString('hex')}`;
}

function normalizeSeverity(value) {
  if (typeof value !== 'string') return null;
  const upper = value.trim().toUpperCase();
  if (upper === CRITICAL || upper === HIGH || upper === MEDIUM || upper === LOW) {
    return upper;
  }
  return null;
}

function severityFromFinding(finding) {
  if (!finding || typeof finding !== 'object') return null;
  return (
    normalizeSeverity(finding.severity) ||
    normalizeSeverity(finding.priority) ||
    normalizeSeverity(finding.level) ||
    normalizeSeverity(finding.risk) ||
    null
  );
}

function isGuardianHumanRequest(finding) {
  if (!finding || typeof finding !== 'object') return false;
  const type = typeof finding.type === 'string' ? finding.type.toLowerCase() : '';
  const reason = typeof finding.reason === 'string' ? finding.reason.toLowerCase() : '';
  const code = typeof finding.code === 'string' ? finding.code.toLowerCase() : '';
  return (
    type === 'guardian_human_request' ||
    type === 'human_request' ||
    reason === 'guardian_human_request' ||
    reason === 'human_request' ||
    code === 'guardian_human_request' ||
    code === 'human_request' ||
    finding.guardianHumanRequest === true ||
    finding.humanRequest === true
  );
}

function isEscalation(finding) {
  if (!finding || typeof finding !== 'object') return false;
  const type = typeof finding.type === 'string' ? finding.type.toLowerCase() : '';
  const reason = typeof finding.reason === 'string' ? finding.reason.toLowerCase() : '';
  const code = typeof finding.code === 'string' ? finding.code.toLowerCase() : '';
  return (
    type === 'escalation' ||
    reason === 'escalation' ||
    code === 'escalation' ||
    finding.escalation === true ||
    finding.escalated === true
  );
}

function collectFindings(turn) {
  if (!turn || typeof turn !== 'object') return [];
  const findings = [];
  if (Array.isArray(turn.findings)) {
    for (const finding of turn.findings) findings.push(finding);
  }
  if (Array.isArray(turn.guardianFindings)) {
    for (const finding of turn.guardianFindings) findings.push(finding);
  }
  if (turn.finding && typeof turn.finding === 'object') {
    findings.push(turn.finding);
  }
  if (turn.guardianFinding && typeof turn.guardianFinding === 'object') {
    findings.push(turn.guardianFinding);
  }
  return findings;
}

function selectTrigger(turn) {
  const findings = collectFindings(turn);
  let escalation = null;
  let guardian = null;
  for (const finding of findings) {
    if (!escalation && isEscalation(finding)) escalation = finding;
    if (!guardian && isGuardianHumanRequest(finding)) guardian = finding;
  }
  if (guardian) {
    return {
      kind: ESCALATION_REASONS.GUARDIAN_HUMAN_REQUEST,
      finding: guardian,
      severity: severityFromFinding(guardian) || HIGH
    };
  }
  if (escalation) {
    return {
      kind: ESCALATION_REASONS.ESCALATION,
      finding: escalation,
      severity: severityFromFinding(escalation) || HIGH
    };
  }
  return null;
}

function buildStatusMessage(severity) {
  const normalized = normalizeSeverity(severity);
  if (normalized && STATUS_MESSAGES[normalized]) {
    return STATUS_MESSAGES[normalized];
  }
  return STATUS_MESSAGES.DEFAULT;
}

function buildHandoffPackage(turn, trigger, options) {
  const opts = options && typeof options === 'object' ? options : {};
  const severity = normalizeSeverity(trigger.severity) || HIGH;
  const conversationId =
    (turn && (turn.conversationId || turn.conversation_id || turn.threadId)) ||
    opts.conversationId ||
    null;
  const customerId =
    (turn && (turn.customerId || turn.customer_id || turn.userId)) ||
    opts.customerId ||
    null;
  const turnId = (turn && (turn.turnId || turn.turn_id || turn.id)) || null;
  const finding = trigger.finding || {};
  const reason =
    (typeof finding.reason === 'string' && finding.reason) ||
    (typeof finding.code === 'string' && finding.code) ||
    trigger.kind;
  const summary =
    (typeof finding.summary === 'string' && finding.summary) ||
    (typeof finding.message === 'string' && finding.message) ||
    (typeof finding.description === 'string' && finding.description) ||
    null;

  return {
    id: makeId('handoff'),
    kind: trigger.kind,
    severity,
    status: 'pending',
    conversationId,
    customerId,
    turnId,
    reason,
    summary,
    finding,
    statusMessage: buildStatusMessage(severity),
    createdAt: nowIso(),
    updatedAt: nowIso(),
    metadata: {
      source: 'handoff_hooks.postTurn',
      orchestrator: opts.orchestrator || null
    }
  };
}

function createSystemEvent(type, payload) {
  return {
    id: makeId('event'),
    type,
    payload: payload || {},
    createdAt: nowIso()
  };
}

function createHandoffHooks(deps) {
  const dependencies = deps && typeof deps === 'object' ? deps : {};
  const enqueue = dependencies.enqueue;
  const setAiPaused = dependencies.setAiPaused;
  const clearAiPaused = dependencies.clearAiPaused;
  const appendSystemEvent = dependencies.appendSystemEvent;
  const emitStatusMessage = dependencies.emitStatusMessage;
  const logger = dependencies.logger || console;

  if (typeof enqueue !== 'function') {
    throw new TypeError('createHandoffHooks requires an enqueue function');
  }
  if (typeof setAiPaused !== 'function') {
    throw new TypeError('createHandoffHooks requires a setAiPaused function');
  }
  if (typeof clearAiPaused !== 'function') {
    throw new TypeError('createHandoffHooks requires a clearAiPaused function');
  }

  const pendingByConversation = new Map();

  async function postTurn(turn, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const trigger = selectTrigger(turn);
    if (!trigger) {
      return { triggered: false, handoff: null };
    }

    const handoff = buildHandoffPackage(turn, trigger, opts);
    const isCritical = handoff.severity === CRITICAL;

    let accepted = false;
    let enqueueResult = null;
    try {
      enqueueResult = await enqueue(handoff);
      accepted = enqueueResult === undefined ? true : Boolean(enqueueResult && enqueueResult.accepted !== false);
    } catch (error) {
      if (logger && typeof logger.error === 'function') {
        logger.error('handoff enqueue failed', error);
      }
      accepted = false;
    }

    if (!accepted && !isCritical) {
      return { triggered: true, handoff, accepted: false, aiPaused: false };
    }

    handoff.status = accepted ? 'accepted' : 'accepted_critical';
    handoff.updatedAt = nowIso();

    const conversationId = handoff.conversationId || opts.conversationId || null;
    if (conversationId) {
      pendingByConversation.set(conversationId, handoff);
    }

    let aiPaused = false;
    if (accepted || isCritical) {
      try {
        await setAiPaused({
          conversationId,
          handoffId: handoff.id,
          severity: handoff.severity,
          reason: handoff.reason,
          immediate: isCritical
        });
        aiPaused = true;
      } catch (error) {
        if (logger && typeof logger.error === 'function') {
          logger.error('setAiPaused failed', error);
        }
        aiPaused = false;
      }
    }

    if (typeof emitStatusMessage === 'function') {
      try {
        await emitStatusMessage({
          conversationId,
          handoffId: handoff.id,
          severity: handoff.severity,
          message: handoff.statusMessage
        });
      } catch (error) {
        if (logger && typeof logger.error === 'function') {
          logger.error('emitStatusMessage failed', error);
        }
      }
    }

    if (typeof appendSystemEvent === 'function') {
      try {
        await appendSystemEvent(
          createSystemEvent('handoff.requested', {
            handoffId: handoff.id,
            conversationId,
            severity: handoff.severity,
            kind: handoff.kind,
            reason: handoff.reason,
            aiPaused
          })
        );
      } catch (error) {
        if (logger && typeof logger.error === 'function') {
          logger.error('appendSystemEvent failed', error);
        }
      }
    }

    return {
      triggered: true,
      handoff,
      accepted: accepted || isCritical,
      aiPaused
    };
  }

  async function release(handoffOrId, options) {
    const opts = options && typeof options === 'object' ? options : {};
    let handoff = null;
    let conversationId = null;

    if (handoffOrId && typeof handoffOrId === 'object') {
      handoff = handoffOrId;
      conversationId = handoff.conversationId || opts.conversationId || null;
    } else if (typeof handoffOrId === 'string') {
      conversationId = opts.conversationId || null;
      if (!conversationId) {
        for (const [key, value] of pendingByConversation.entries()) {
          if (value && value.id === handoffOrId) {
            handoff = value;
            conversationId = key;
            break;
          }
        }
      } else {
        handoff = pendingByConversation.get(conversationId) || null;
      }
    }

    if (!handoff && conversationId) {
      handoff = pendingByConversation.get(conversationId) || null;
    }

    if (!handoff && !conversationId) {
      return { released: false, reason: 'handoff_not_found' };
    }

    if (conversationId) {
      pendingByConversation.delete(conversationId);
    }

    let cleared = false;
    try {
      await clearAiPaused({
        conversationId,
        handoffId: handoff ? handoff.id : null,
        reason: opts.reason || 'handoff_released'
      });
      cleared = true;
    } catch (error) {
      if (logger && typeof logger.error === 'function') {
        logger.error('clearAiPaused failed', error);
      }
      cleared = false;
    }

    if (handoff) {
      handoff.status = 'released';
      handoff.updatedAt = nowIso();
    }

    if (typeof appendSystemEvent === 'function') {
      try {
        await appendSystemEvent(
          createSystemEvent('handoff.released', {
            handoffId: handoff ? handoff.id : null,
            conversationId,
            reason: opts.reason || 'handoff_released',
            aiPaused: false
          })
        );
      } catch (error) {
        if (logger && typeof logger.error === 'function') {
          logger.error('appendSystemEvent failed', error);
        }
      }
    }

    return {
      released: cleared,
      handoff,
      conversationId,
      aiPaused: false
    };
  }

  function getPending(conversationId) {
    if (!conversationId) return null;
    return pendingByConversation.get(conversationId) || null;
  }

  return {
    postTurn,
    release,
    getPending,
    buildHandoffPackage,
    buildStatusMessage,
    selectTrigger
  };
}

module.exports = {
  createHandoffHooks,
  buildHandoffPackage,
  buildStatusMessage,
  selectTrigger,
  STATUS_MESSAGES,
  ESCALATION_REASONS,
  CRITICAL,
  HIGH,
  MEDIUM,
  LOW
};