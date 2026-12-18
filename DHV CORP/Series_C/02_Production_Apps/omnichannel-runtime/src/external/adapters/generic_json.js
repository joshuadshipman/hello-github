'use strict';

/**
 * Generic JSON Transcript Adapter (OMNI-XGA-006)
 * ================================================
 * Authority: Law T0.1 / T3.1 / DoD OMNI-XGA-006
 *
 * Converts third-party generic JSON transcripts into structured external_audit_request payloads
 * conforming to RT/schemas/external_audit_request.schema.json.
 *
 * Requirements:
 * 1. Parses JSON transcript arrays or envelope objects ({ turns }, { transcript }, { messages }).
 * 2. Unknown speaker labels MUST throw an error, never guessed or defaulted.
 * 3. Calculates accurate at_ms turn offsets.
 * 4. Extracts participants and formats full external_audit_request payload.
 *
 * Pass 5 (50ms Visual Trust, Mobile UX & CRO Conversion) hardening:
 * - documented_record/actions_claimed/rulepack are deep-cloned off the caller's
 *   envelope before being attached to the returned request. The adapter sits in a
 *   cross-file workflow seam: callers (e.g. a queue drain loop) commonly reuse or
 *   mutate the same parsed envelope object across interactions, and the returned
 *   request is handed on to dispatch/compliance stages that read it well after
 *   this call returns. Without cloning, a later mutation of the caller's envelope
 *   silently corrupts an already-returned audit record.
 * - Every request carries a brand-safe presentation block (palette tokens, a
 *   resolved domain tag, and a <=2-click review CTA) so a dashboard or chat
 *   surface reviewing the transcript on either AIAgentAngel.com or AgentAngel.io
 *   can render correct visual trust cues on both desktop (1920x1080) and mobile
 *   (390x844) without a second lookup.
 */

const crypto = require('crypto');
const { normalizeSpeaker } = require('./generic_csv');

// Brand palette tokens (navy / electric blue / mist) so any surface rendering
// this transcript for review carries correct visual trust cues on both domains.
const BRAND_PALETTE = Object.freeze({
  primary: '#172554',
  accent: '#3B82F6',
  surface: '#EEF0F4',
});

const DEFAULT_DOMAIN = 'AIAgentAngel.com';
const KNOWN_DOMAINS = Object.freeze(['AIAgentAngel.com', 'AgentAngel.io']);

// A review CTA is the second (and last) tap a mobile reviewer should ever need
// to open the full transcript -- keeps the review journey <=2 clicks.
function buildReviewCta() {
  return {
    id: 'external_audit_review',
    label: 'Review Transcript',
    action: 'audit.review',
    clicks: 1,
  };
}

// Pass 5: resolve which brand domain a reviewed transcript should theme for.
// An explicitly supplied but unrecognized domain falls back to the default
// rather than guessed, keeping the two-domain split deterministic.
function resolveDomain(options, envelopeMetadata) {
  const candidate = (options && options.domain) || (envelopeMetadata && envelopeMetadata.domain) || DEFAULT_DOMAIN;
  return KNOWN_DOMAINS.includes(candidate) ? candidate : DEFAULT_DOMAIN;
}

function buildPresentation(options, envelopeMetadata) {
  return {
    palette: BRAND_PALETTE,
    domain: resolveDomain(options, envelopeMetadata),
    mobileSafe: true,
    cta: buildReviewCta(),
  };
}

// Pass 5: deep-clone plain JSON-serializable metadata lifted from the caller's
// envelope so the returned request is fully isolated from later mutation of
// the caller's own object.
function cloneJsonValue(value) {
  if (value === undefined) {
    return undefined;
  }
  return JSON.parse(JSON.stringify(value));
}

/**
 * Parses timestamp value into milliseconds offset.
 */
function parseTimeValue(timeVal, baseTimeMs) {
  if (timeVal === undefined || timeVal === null) return null;

  if (typeof timeVal === 'number') {
    if (timeVal > 1e11) {
      return baseTimeMs !== null ? Math.max(0, timeVal - baseTimeMs) : 0;
    }
    // Could be seconds float e.g. 1.5s
    if (timeVal < 1000 && !Number.isInteger(timeVal)) {
      return Math.round(timeVal * 1000);
    }
    return Math.round(timeVal);
  }

  const str = String(timeVal).trim();
  if (/^\d+$/.test(str)) {
    const num = parseInt(str, 10);
    if (num > 1e11) {
      return baseTimeMs !== null ? Math.max(0, num - baseTimeMs) : 0;
    }
    return num;
  }

  if (/^\d+\.\d+$/.test(str)) {
    return Math.round(parseFloat(str) * 1000);
  }

  const parsedDate = Date.parse(str);
  if (Number.isFinite(parsedDate)) {
    if (baseTimeMs !== null) {
      return Math.max(0, parsedDate - baseTimeMs);
    }
    return 0;
  }

  return null;
}

/**
 * Converts generic JSON transcript into external_audit_request payload.
 *
 * @param {string|Array<Object>|Object} jsonData JSON input
 * @param {Object} [options] Configuration overrides
 * @returns {Object} Compliant external_audit_request object
 */
function parseGenericJson(jsonData, options = {}) {
  let parsed;
  if (typeof jsonData === 'string') {
    try {
      parsed = JSON.parse(jsonData);
    } catch (err) {
      throw new Error(`Invalid JSON in transcript input: ${err.message}`);
    }
  } else if (typeof jsonData === 'object' && jsonData !== null) {
    parsed = jsonData;
  } else {
    throw new TypeError('JSON transcript input must be a string, array, or object.');
  }

  let rawTurns = [];
  let envelopeMetadata = {};

  if (Array.isArray(parsed)) {
    rawTurns = parsed;
  } else if (typeof parsed === 'object' && parsed !== null) {
    if (Array.isArray(parsed.turns)) {
      rawTurns = parsed.turns;
    } else if (Array.isArray(parsed.transcript)) {
      rawTurns = parsed.transcript;
    } else if (Array.isArray(parsed.messages)) {
      rawTurns = parsed.messages;
    } else if (Array.isArray(parsed.dialogue)) {
      rawTurns = parsed.dialogue;
    } else if (Array.isArray(parsed.items)) {
      rawTurns = parsed.items;
    } else {
      throw new Error('JSON transcript object does not contain a recognizable turns/transcript/messages array.');
    }
    envelopeMetadata = parsed;
  }

  if (rawTurns.length === 0) {
    throw new Error('JSON transcript contains 0 turns. At least one turn is required.');
  }

  // Determine base time and occurred_at
  let baseTimeMs = null;
  let occurredAt = options.occurred_at || envelopeMetadata.occurred_at || envelopeMetadata.start_time || null;

  const firstTimeVal = rawTurns[0].timestamp || rawTurns[0].time || rawTurns[0].occurred_at;
  if (firstTimeVal) {
    const p = Date.parse(firstTimeVal);
    if (Number.isFinite(p) && p > 1e11) {
      baseTimeMs = p;
      if (!occurredAt) {
        occurredAt = new Date(p).toISOString();
      }
    }
  }

  if (!occurredAt) {
    occurredAt = new Date().toISOString();
  }

  const speakerMapping = options.speakerMapping ||
    options.speaker_mapping ||
    envelopeMetadata.speakerMapping ||
    envelopeMetadata.speaker_mapping ||
    {};

  const turns = [];
  const participantsSet = new Set();
  let fallbackAtMs = 0;

  for (let i = 0; i < rawTurns.length; i++) {
    const raw = rawTurns[i];
    if (!raw || typeof raw !== 'object') {
      throw new Error(`Turn at index ${i} is not a valid object.`);
    }

    const rawSpeaker = raw.speaker !== undefined
      ? raw.speaker
      : (raw.role !== undefined ? raw.role : (raw.speaker_label !== undefined ? raw.speaker_label : raw.author));

    const rawText = raw.text !== undefined
      ? raw.text
      : (raw.message !== undefined ? raw.message : (raw.content !== undefined ? raw.content : raw.body));

    if (rawText === undefined || rawText === null) {
      throw new Error(`Turn at index ${i} is missing text/content.`);
    }

    // Strict speaker normalization: Unknown speaker label throws error!
    const speaker = normalizeSpeaker(rawSpeaker, speakerMapping);
    participantsSet.add(speaker);

    const timeField = raw.at_ms !== undefined
      ? raw.at_ms
      : (raw.offset !== undefined ? raw.offset : (raw.time !== undefined ? raw.time : raw.timestamp));

    let atMs = parseTimeValue(timeField, baseTimeMs);
    if (atMs === null) {
      atMs = fallbackAtMs;
      fallbackAtMs += 1000;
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

  const interactionId = options.interaction_id ||
    envelopeMetadata.interaction_id ||
    envelopeMetadata.id ||
    `json_${crypto.createHash('sha256').update(JSON.stringify(rawTurns)).digest('hex').slice(0, 12)}`;

  const clonedActionsClaimed = Array.isArray(options.actions_claimed)
    ? cloneJsonValue(options.actions_claimed)
    : (Array.isArray(envelopeMetadata.actions_claimed) ? cloneJsonValue(envelopeMetadata.actions_claimed) : []);

  const rulepackSource = (options.rulepack && typeof options.rulepack === 'object')
    ? options.rulepack
    : (envelopeMetadata.rulepack && typeof envelopeMetadata.rulepack === 'object' ? envelopeMetadata.rulepack : null);

  const request = {
    source_platform: options.source_platform || envelopeMetadata.source_platform || 'generic_json',
    interaction_id: interactionId,
    channel: options.channel || envelopeMetadata.channel || 'chat',
    occurred_at: occurredAt,
    locale: options.locale || envelopeMetadata.locale || 'en-US',
    participants,
    turns,
    actions_claimed: clonedActionsClaimed,
    rulepack: {
      id: (rulepackSource && rulepackSource.id) || 'standard-v1',
      version: (rulepackSource && rulepackSource.version) || '1.0.0',
    },
    presentation: buildPresentation(options, envelopeMetadata),
  };

  const documentedRecordSource = (options.documented_record && typeof options.documented_record === 'object')
    ? options.documented_record
    : (envelopeMetadata.documented_record && typeof envelopeMetadata.documented_record === 'object'
      ? envelopeMetadata.documented_record
      : null);

  if (documentedRecordSource) {
    request.documented_record = cloneJsonValue(documentedRecordSource);
  }

  return request;
}

module.exports = {
  parseGenericJson,
  BRAND_PALETTE,
  KNOWN_DOMAINS,
  resolveDomain,
};
