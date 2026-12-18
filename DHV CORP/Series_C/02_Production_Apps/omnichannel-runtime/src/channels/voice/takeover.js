'use strict';

const { OmniError, ERROR_CODES } = require('../../contracts/errors');
const { isE164 } = require('./transfer');

const MODES = Object.freeze({
  LISTEN: 'LISTEN',
  TAKEOVER: 'TAKEOVER'
});

/**
 * Invokes setAiPaused on conversations service or mock handling 1, 2, or 3 arguments.
 *
 * @param {Object} conversations
 * @param {string} conversationId
 * @param {boolean} paused
 * @param {string} [tenantId='default']
 * @returns {Promise<any>}
 */
async function setAiPausedState(conversations, conversationId, paused, tenantId = 'default') {
  if (!conversations || typeof conversations.setAiPaused !== 'function') return;

  if (conversations.setAiPaused.length === 1) {
    return conversations.setAiPaused(paused);
  }
  if (conversations.setAiPaused.length === 3) {
    return conversations.setAiPaused(tenantId, conversationId, paused);
  }
  return conversations.setAiPaused(conversationId, paused);
}

/**
 * Invokes addConferenceParticipant on twilio client handling 1 or 2 arguments.
 *
 * @param {Object} twilio
 * @param {string} conferenceName
 * @param {Object} options
 * @returns {Promise<any>}
 */
async function callAddParticipant(twilio, conferenceName, options = {}) {
  if (!twilio || typeof twilio.addConferenceParticipant !== 'function') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'twilio client with addConferenceParticipant() is required'
    );
  }

  const payload = Object.assign({ conferenceName }, options);
  if (twilio.addConferenceParticipant.length === 1) {
    return twilio.addConferenceParticipant(payload);
  }
  return twilio.addConferenceParticipant(conferenceName, payload);
}

/**
 * Executes a supervisor conference join in LISTEN or TAKEOVER mode.
 *
 * @param {Object} params
 * @param {Object} params.twilio - Twilio client or port
 * @param {Object} [params.conversations] - Conversations service or mock
 * @param {Object|string} params.conversation - Conversation object or ID string
 * @param {string} params.supervisorNumber - Supervisor phone number in E.164 format
 * @param {('LISTEN'|'TAKEOVER')} [params.mode='LISTEN'] - Join mode
 * @param {Object} [params.pump] - Audio pump to silence active speech on TAKEOVER
 * @param {string} [params.conferenceName] - Conference room name
 * @returns {Promise<{ conferenceName: string, supervisorNumber: string, mode: string, callSid: string|null, release: Function }>}
 */
async function supervisorJoin(params = {}) {
  const {
    twilio,
    conversations,
    conversation,
    supervisorNumber,
    mode = MODES.LISTEN,
    pump
  } = params;

  if (!twilio || typeof twilio.addConferenceParticipant !== 'function') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'twilio client with addConferenceParticipant() is required for supervisor join'
    );
  }

  const conversationId =
    typeof conversation === 'string'
      ? conversation
      : conversation?.id || conversation?.conversation_id || conversation?.conversationId || null;

  if (!conversationId) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'conversation or conversationId is required');
  }

  const cleanNumber = typeof supervisorNumber === 'string' ? supervisorNumber.trim() : '';
  if (!isE164(cleanNumber)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `supervisorNumber "${supervisorNumber}" is not a valid E.164 phone number`
    );
  }

  const normalizedMode = String(mode || MODES.LISTEN).toUpperCase();
  if (normalizedMode !== MODES.LISTEN && normalizedMode !== MODES.TAKEOVER) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `mode must be either "${MODES.LISTEN}" or "${MODES.TAKEOVER}", received "${mode}"`
    );
  }

  const conferenceName =
    typeof params.conferenceName === 'string' && params.conferenceName.trim().length > 0
      ? params.conferenceName.trim()
      : conversation?.metadata?.conference_name ||
        conversation?.conferenceName ||
        `conf_${conversationId}`;

  const tenantId = conversation?.tenant_id || conversation?.tenantId || params.tenantId || 'default';

  if (normalizedMode === MODES.TAKEOVER) {
    // Step 1: Pause AI on the conversation
    await setAiPausedState(conversations, conversationId, true, tenantId);

    // Step 2: Silence active bot speech
    if (pump && typeof pump.cancel === 'function') {
      await pump.cancel();
    } else if (pump && typeof pump.abort === 'function') {
      await pump.abort();
    } else if (pump && typeof pump.stop === 'function') {
      await pump.stop();
    }

    // Step 3: Add supervisor unmuted to conference
    let participantResult;
    try {
      participantResult = await callAddParticipant(twilio, conferenceName, {
        to: cleanNumber,
        muted: false
      });
    } catch (err) {
      // Rollback on error: resume AI
      await setAiPausedState(conversations, conversationId, false, tenantId);
      throw err;
    }

    return {
      conferenceName,
      supervisorNumber: cleanNumber,
      mode: MODES.TAKEOVER,
      callSid: participantResult?.callSid || participantResult?.sid || null,
      release: async () => {
        await setAiPausedState(conversations, conversationId, false, tenantId);
        return { released: true, conversationId };
      }
    };
  }

  // LISTEN mode: zero setAiPaused calls; provider call carries muted: true
  const participantResult = await callAddParticipant(twilio, conferenceName, {
    to: cleanNumber,
    muted: true
  });

  return {
    conferenceName,
    supervisorNumber: cleanNumber,
    mode: MODES.LISTEN,
    callSid: participantResult?.callSid || participantResult?.sid || null,
    release: async () => {
      return { released: true, conversationId };
    }
  };
}

module.exports = {
  supervisorJoin,
  MODES
};
