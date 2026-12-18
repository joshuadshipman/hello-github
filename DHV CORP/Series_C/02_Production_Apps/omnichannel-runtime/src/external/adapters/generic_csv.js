'use strict';

/**
 * Generic CSV Transcript Adapter (OMNI-XGA-006)
 * ===============================================
 * Authority: Law T0.1 / T3.1 / DoD OMNI-XGA-006
 *
 * Converts third-party CSV transcripts into structured external_audit_request payloads
 * conforming to RT/schemas/external_audit_request.schema.json.
 *
 * Requirements:
 * 1. Parses CSV transcripts with timestamp, speaker, and text columns.
 * 2. Unknown speaker labels MUST throw an error, never guessed or defaulted.
 * 3. Calculates accurate at_ms turn offsets from start of interaction.
 * 4. Extracts participants and formats full external_audit_request payload.
 */

const crypto = require('crypto');

const KNOWN_SPEAKER_MAP = Object.freeze({
  // AI Agent
  'AGENT_AI': 'AGENT_AI',
  'AI': 'AGENT_AI',
  'BOT': 'AGENT_AI',
  'VIRTUAL_AGENT': 'AGENT_AI',
  'ASSISTANT': 'AGENT_AI',
  'AI_AGENT': 'AGENT_AI',

  // Human Agent
  'AGENT_HUMAN': 'AGENT_HUMAN',
  'HUMAN': 'AGENT_HUMAN',
  'AGENT': 'AGENT_HUMAN',
  'REP': 'AGENT_HUMAN',
  'REPRESENTATIVE': 'AGENT_HUMAN',
  'OPERATOR': 'AGENT_HUMAN',
  'SPECIALIST': 'AGENT_HUMAN',

  // Customer
  'CUSTOMER': 'CUSTOMER',
  'USER': 'CUSTOMER',
  'CALLER': 'CUSTOMER',
  'CLIENT': 'CUSTOMER',
  'CONSUMER': 'CUSTOMER',
  'INSURED': 'CUSTOMER',
  'CLAIMANT': 'CUSTOMER',
});

/**
 * Normalizes a speaker label to AGENT_AI, AGENT_HUMAN, or CUSTOMER.
 * THchannel or unknown labels MUST throw, never guess.
 */
function normalizeSpeaker(rawSpeaker, customMap = {}) {
  if (rawSpeaker === null || rawSpeaker === undefined) {
    throw new Error('Missing speaker label in transcript row. Speaker labels cannot be null or undefined.');
  }

  const trimmed = String(rawSpeaker).trim();
  if (trimmed === '') {
    throw new Error('Empty speaker label in transcript row. Speaker labels cannot be empty.');
  }

  // 1. Check custom mapping first if provided (case-insensitive)
  if (customMap && typeof customMap === 'object') {
    for (const [key, val] of Object.entries(customMap)) {
      if (key.toLowerCase() === trimmed.toLowerCase()) {
        const valUpper = String(val).toUpperCase();
        if (KNOWN_SPEAKER_MAP[valUpper]) {
          return KNOWN_SPEAKER_MAP[valUpper];
        }
        if (['AGENT_AI', 'AGENT_HUMAN', 'CUSTOMER'].includes(valUpper)) {
          return valUpper;
        }
      }
    }
  }

  // 2. Check built-in known speaker map
  const upper = trimmed.toUpperCase();
  if (KNOWN_SPEAKER_MAP[upper]) {
    return KNOWN_SPEAKER_MAP[upper];
  }

  // 3. Strict requirement: Unknown speaker labels MUST throw an error, never guessed or defaulted.
  throw new Error(`Unknown speaker label "${trimmed}". Unknown speaker labels must throw an error, never guessed or defaulted.`);
}

/**
 * Robust RFC 4180 CSV line parser supporting quoted fields with commas and escaped quotes.
 */
function parseCsvRows(csvText) {
  if (typeof csvText !== 'string') {
    throw new TypeError('CSV content must be a string');
  }

  const rows = [];
  let currentRow = [];
  let currentField = '';
  let inQuotes = false;
  let i = 0;

  while (i < csvText.length) {
    const char = csvText[i];
    const nextChar = csvText[i + 1];

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          currentField += '"';
          i += 2;
          continue;
        } else {
          inQuotes = false;
          i++;
          continue;
        }
      } else {
        currentField += char;
        i++;
        continue;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
        i++;
        continue;
      } else if (char === ',') {
        currentRow.push(currentField);
        currentField = '';
        i++;
        continue;
      } else if (char === '\r') {
        if (nextChar === '\n') {
          i++;
        }
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i++;
        continue;
      } else if (char === '\n') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i++;
        continue;
      } else {
        currentField += char;
        i++;
        continue;
      }
    }
  }

  if (currentField !== '' || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows.filter((r) => r.length > 1 || (r.length === 1 && r[0].trim() !== ''));
}

/**
 * Parses timestamp value into milliseconds offset or absolute ms.
 */
function parseTimeValue(timeVal, baseTimeMs) {
  if (timeVal === undefined || timeVal === null || String(timeVal).trim() === '') {
    return null;
  }

  const str = String(timeVal).trim();

  // 1. ISO Date string or full timestamp (e.g. "2026-08-15T14:00:00.000Z")
  if (str.includes('T') || (str.includes('-') && str.length >= 10)) {
    const parsedDate = Date.parse(str);
    if (Number.isFinite(parsedDate)) {
      if (baseTimeMs !== null) {
        return Math.max(0, parsedDate - baseTimeMs);
      }
      return 0;
    }
  }

  // 2. Direct integer milliseconds
  if (/^\d+$/.test(str)) {
    const num = parseInt(str, 10);
    // If it's a huge epoch ms timestamp (e.g. > 1e12), calculate offset from baseTime
    if (num > 1e11) {
      return baseTimeMs !== null ? Math.max(0, num - baseTimeMs) : 0;
    }
    return num;
  }

  // 3. Seconds as float: "1.5" or "12.345"
  if (/^\d+\.\d+$/.test(str)) {
    return Math.round(parseFloat(str) * 1000);
  }

  // 4. Time format "mm:ss" or "hh:mm:ss" or "mm:ss.sss" (pure relative time)
  if (str.includes(':')) {
    const parts = str.split(':');
    if (parts.length === 2) {
      const mins = parseFloat(parts[0]);
      const secs = parseFloat(parts[1]);
      if (Number.isFinite(mins) && Number.isFinite(secs)) {
        return Math.round((mins * 60 + secs) * 1000);
      }
    } else if (parts.length === 3) {
      const hrs = parseFloat(parts[0]);
      const mins = parseFloat(parts[1]);
      const secs = parseFloat(parts[2]);
      if (Number.isFinite(hrs) && Number.isFinite(mins) && Number.isFinite(secs)) {
        return Math.round((hrs * 3600 + mins * 60 + secs) * 1000);
      }
    }
  }

  // 5. Fallback ISO Date parsing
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
 * Converts generic CSV transcript to external_audit_request payload.
 *
 * @param {string} csvContent Raw CSV text
 * @param {Object} [options] Configuration overrides
 * @returns {Object} Compliant external_audit_request object
 */
function parseGenericCsv(csvContent, options = {}) {
  const rows = parseCsvRows(csvContent);
  if (rows.length === 0) {
    throw new Error('CSV transcript is empty. At least one header and one turn are required.');
  }

  const headerRow = rows[0].map((h) => h.trim().toLowerCase());
  const speakerIdx = headerRow.findIndex((h) => ['speaker', 'role', 'speaker_label', 'author'].includes(h));
  const textIdx = headerRow.findIndex((h) => ['text', 'transcript', 'message', 'content', 'body'].includes(h));
  const timeIdx = headerRow.findIndex((h) => ['timestamp', 'time', 'at_ms', 'offset', 'time_offset', 'start_time', 'start'].includes(h));

  if (speakerIdx === -1) {
    throw new Error('CSV transcript missing required "speaker" column.');
  }
  if (textIdx === -1) {
    throw new Error('CSV transcript missing required "text" column.');
  }

  const dataRows = rows.slice(1).filter((r) => r.some((cell) => cell.trim() !== ''));
  if (dataRows.length === 0) {
    throw new Error('CSV transcript contains zero turn rows.');
  }

  // Determine base interaction time
  let baseTimeMs = null;
  let occurredAt = options.occurred_at || null;

  if (timeIdx !== -1) {
    const firstTimeVal = dataRows[0][timeIdx];
    const parsed = Date.parse(firstTimeVal);
    if (Number.isFinite(parsed) && parsed > 1e11) {
      baseTimeMs = parsed;
      if (!occurredAt) {
        occurredAt = new Date(parsed).toISOString();
      }
    }
  }

  if (!occurredAt) {
    occurredAt = new Date().toISOString();
  }

  const speakerMapping = options.speakerMapping || options.speaker_mapping || {};
  const turns = [];
  const participantsSet = new Set();
  let fallbackAtMs = 0;

  for (let idx = 0; idx < dataRows.length; idx++) {
    const row = dataRows[idx];
    const rawSpeaker = row[speakerIdx];
    const rawText = row[textIdx] || '';
    const rawTime = timeIdx !== -1 ? row[timeIdx] : undefined;

    const speaker = normalizeSpeaker(rawSpeaker, speakerMapping);
    participantsSet.add(speaker);

    let atMs = parseTimeValue(rawTime, baseTimeMs);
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

  // Sort turns chronologically by at_ms
  turns.sort((a, b) => a.at_ms - b.at_ms);

  // Build participants array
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
    options.interactionId ||
    `csv_${crypto.createHash('sha256').update(csvContent).digest('hex').slice(0, 12)}`;

  const request = {
    source_platform: options.source_platform || 'generic_csv',
    interaction_id: interactionId,
    channel: options.channel || 'voice',
    occurred_at: occurredAt,
    locale: options.locale || 'en-US',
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
  parseGenericCsv,
  normalizeSpeaker,
  parseCsvRows,
  KNOWN_SPEAKER_MAP,
};
