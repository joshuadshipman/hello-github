'use strict';

/**
 * Twilio Transcript Adapter (OMNI-XGA-006)
 * ==========================================
 * Authority: Law T0.1 / T3.1 / DoD OMNI-XGA-006
 *
 * Converts Twilio Voice and Conversation transcripts and webhook payloads
 * into structured external_audit_request payloads conforming to
 * RT/schemas/external_audit_request.schema.json.
 *
 * Requirements:
 * 1. Parses Twilio Voice Intelligence, recording transcriptions, and conversation payloads.
 * 2. Unknown speaker labels MUST throw an error, never guessed or defaulted.
 * 3. Calculates accurate at_ms turn offsets.
 * 4. Extracts participants and formats full external_audit_request payload.
 */

const crypto = require('crypto');
const { normalizeSpeaker } = require('./generic_csv');

/**
 * Default Twilio speaker aliases.
 */
const DEFAULT_TWILIO_SPEAKER_MAP = Object.freeze({
  'AGENT': 'AGENT_AI',
  'BOT': 'AGENT_AI',
  'VIRTUAL_AGENT': 'AGENT_AI',
  'ASSISTANT': 'AGENT_AI',
  'CALLER': 'CUSTOMER',
  'CUSTOMER': 'CUSTOMER',
  'USER': 'CUSTOMER',
  'HUMAN': 'AGENT_HUMAN',
  'OPERATOR': 'AGENT_HUMAN',
  'REP': 'AGENT_HUMAN',
});

/**
 * Converts Twilio transcript payload to external_audit_request format.
 *
 * @param {string|Object} twilioPayload Twilio webhook payload or parsed object
 * @param {Object} [options] Configuration overrides
 * @returns {Object} Compliant external_audit_request object
 */
function parseTwilioTranscript(twilioPayload, options = {}) {
  let payload;
  if (typeof twilioPayload === 'string') {
    try {
      payload = JSON.parse(twilioPayload);
    } catch (err) {
      throw new Error(`Invalid JSON in Twilio transcript payload: ${err.message}`);
    }
  } else if (typeof twilioPayload === 'object' && twilioPayload !== null) {
    payload = twilioPayload;
  } else {
    throw new TypeError('Twilio payload must be a JSON string or an object.');
  }

  // 1. Identify raw turn segments from Twilio format variations
  let rawSegments = [];

  if (Array.isArray(payload.sentences)) {
    // Twilio Voice Intelligence sentences
    rawSegments = payload.sentences;
  } else if (Array.isArray(payload.segments)) {
    // Twilio Intelligence / Recording segments
    rawSegments = payload.segments;
  } else if (Array.isArray(payload.utterances)) {
    // Twilio Realtime utterances
    rawSegments = payload.utterances;
  } else if (Array.isArray(payload.messages)) {
    // Twilio Conversations messages
    rawSegments = payload.messages;
  } else if (Array.isArray(payload.turns)) {
    rawSegments = payload.turns;
  } else if (Array.isArray(payload.transcript)) {
    rawSegments = payload.transcript;
  } else if (typeof payload.TranscriptionText === 'string') {
    // Simple Twilio Transcription callback
    rawSegments = [
      {
        speaker: options.defaultSpeaker || 'CUSTOMER',
        text: payload.TranscriptionText,
        start_time: 0,
      }
    ];
  } else {
    throw new Error('Twilio payload does not contain recognizable transcript segments (sentences, segments, utterances, or messages).');
  }

  if (rawSegments.length === 0) {
    throw new Error('Twilio transcript contains 0 segments. At least one turn is required.');
  }

  // 2. Identify interaction ID
  const interactionId = options.interaction_id ||
    payload.CallSid ||
    payload.call_sid ||
    payload.callSid ||
    payload.ConversationSid ||
    payload.conversation_sid ||
    payload.RecordingSid ||
    payload.recording_sid ||
    payload.TranscriptSid ||
    payload.transcript_sid ||
    `twilio_${crypto.createHash('sha256').update(JSON.stringify(rawSegments)).digest('hex').slice(0, 12)}`;

  // 3. Identify occurred_at
  const occurredAt = options.occurred_at ||
    payload.DateCreated ||
    payload.date_created ||
    payload.dateCreated ||
    payload.Timestamp ||
    payload.timestamp ||
    payload.start_time ||
    new Date().toISOString();

  // 4. Base speaker mapping (combines user overrides with Twilio defaults)
  const combinedSpeakerMap = {
    ...DEFAULT_TWILIO_SPEAKER_MAP,
    ...(options.speakerMapping || options.speaker_mapping || {}),
  };

  const channel = options.channel || (payload.ConversationSid ? 'chat' : 'voice');
  const turns = [];
  const participantsSet = new Set();

  for (let idx = 0; idx < rawSegments.length; idx++) {
    const seg = rawSegments[idx];
    if (!seg || typeof seg !== 'object') {
      throw new Error(`Twilio transcript segment at index ${idx} is not an object.`);
    }

    const rawSpeaker = seg.speaker_label !== undefined
      ? seg.speaker_label
      : (seg.speaker !== undefined
          ? seg.speaker
          : (seg.role !== undefined
              ? seg.role
              : (seg.Author !== undefined
                  ? seg.Author
                  : (seg.channel !== undefined
                      ? String(seg.channel)
                      : seg.track))));

    const rawText = seg.transcript !== undefined
      ? seg.transcript
      : (seg.text !== undefined
          ? seg.text
          : (seg.Body !== undefined
              ? seg.Body
              : (seg.message !== undefined ? seg.message : seg.content)));

    if (rawText === undefined || rawText === null) {
      throw new Error(`Twilio segment at index ${idx} is missing text/transcript.`);
    }

    // Speaker normalization: Must throw on unknown labels! Never guess!
    const speaker = normalizeSpeaker(rawSpeaker, combinedSpeakerMap);
    participantsSet.add(speaker);

    // Turn timing offset
    let atMs = 0;
    if (typeof seg.start_time === 'number') {
      atMs = Math.round(seg.start_time * 1000);
    } else if (typeof seg.start === 'number') {
      atMs = seg.start > 1000 ? Math.round(seg.start) : Math.round(seg.start * 1000);
    } else if (typeof seg.at_ms === 'number') {
      atMs = Math.round(seg.at_ms);
    } else if (seg.DateCreated || seg.date_created) {
      const segTime = Date.parse(seg.DateCreated || seg.date_created);
      const baseTime = Date.parse(occurredAt);
      if (Number.isFinite(segTime) && Number.isFinite(baseTime)) {
        atMs = Math.max(0, segTime - baseTime);
      }
    } else {
      atMs = idx * 1000;
    }

    turns.push({
      speaker,
      text: String(rawText),
      at_ms: atMs,
    });
  }

  turns.sort((a, b) => a.at_ms - b.at_ms);

  const participants = Array.from(participantsSet).map((role) => {
    let displayName = 'Participant';
    if (role === 'AGENT_AI') displayName = 'AI Assistant';
    else if (role === 'AGENT_HUMAN') displayName = 'Human Agent';
    else if (role === 'CUSTOMER') displayName = 'Customer';

    return {
      id: role.toLowerCase() + '_1',
      role,
      display_name: displayName,
    };
  });

  const request = {
    source_platform: options.source_platform || 'twilio',
    interaction_id: interactionId,
    channel,
    occurred_at: occurredAt,
    locale: options.locale || payload.language_code || payload.locale || 'en-US',
    participants,
    turns,
    actions_claimed: Array.isArray(options.actions_claimed) ? options.actions_claimed : [],
    rulepack: {
      id: (options.rulepack && options.rulepack.id) || 'standard-v1',
      version: (options.rulepack && options.rulepack.version) || '1.0.0',
    },
  };

  if (options.documented_record && typeof options.documented_record === 'object') {
    request.documented_record = options.documented_record;
  }

  return request;
}

module.exports = {
  parseTwilioTranscript,
  DEFAULT_TWILIO_SPEAKER_MAP,
};
