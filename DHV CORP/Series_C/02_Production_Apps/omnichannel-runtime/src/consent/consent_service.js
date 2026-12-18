'use strict';

/**
 * Tenant-Scoped Append-Only Consent Service (OMNI-SMS-004)
 *
 * Implements consent lifecycle tracking for omnichannel communications:
 * - Grants channel/purpose permissions backed by mandatory provenance evidence
 * - Revokes channel permissions across all purposes (TRANSACTIONAL and MARKETING)
 * - Evaluates point-in-time consent state (GRANTED, REVOKED, UNKNOWN)
 * - Emits consent.granted and consent.revoked events when conversationId is provided
 * - Enforces append-only immutable audit trail via supersedes linkage
 * - Zero deletion calls and zero ambient environment access
 */

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { normalizePhoneE164, normalizeEmail } = require('../identity/normalize');

/**
 * Canonical communication purpose categories.
 */
const PURPOSES = Object.freeze(['TRANSACTIONAL', 'MARKETING']);

/**
 * Canonical communication channels.
 */
const CHANNELS = Object.freeze(['SMS', 'VOICE', 'EMAIL']);

let lastRecordedMs = 0;

/**
 * Retrieves the current ISO timestamp from an injected clock or default system time,
 * guaranteeing strict monotonic ordering even across same-millisecond operations.
 *
 * @param {any} [clock]
 * @returns {string} ISO-8601 timestamp string
 */
function getClockNowIso(clock) {
  let ms;
  if (clock && typeof clock.now === 'function') {
    const val = clock.now();
    if (val instanceof Date) ms = val.getTime();
    else if (typeof val === 'number') ms = val;
    else if (typeof val === 'string') ms = new Date(val).getTime();
    else ms = Date.now();
  } else {
    ms = Date.now();
  }
  if (!Number.isFinite(ms)) {
    ms = Date.now();
  }
  if (ms <= lastRecordedMs) {
    ms = lastRecordedMs + 1;
  }
  lastRecordedMs = ms;
  return new Date(ms).toISOString();
}

/**
 * Mints an alphanumeric consent identifier conforming to pattern ^con_[a-zA-Z0-9]+$.
 *
 * @param {any} [ids]
 * @returns {string}
 */
function mintConsentId(ids) {
  if (ids && typeof ids.newId === 'function') {
    const raw = ids.newId('con');
    return raw.replace(/-/g, '');
  }
  return 'con_' + crypto.randomUUID().replace(/-/g, '');
}

/**
 * Mints an event identifier conforming to pattern ^evt_[a-zA-Z0-9_.-]+$.
 *
 * @param {any} [ids]
 * @returns {string}
 */
function mintEventId(ids) {
  if (ids && typeof ids.newId === 'function') {
    return ids.newId('evt');
  }
  return 'evt_' + crypto.randomUUID().replace(/-/g, '');
}

/**
 * Normalizes identifier and derives identifier_kind (PHONE_E164 or EMAIL).
 *
 * @param {any} raw
 * @param {string} channel
 * @returns {{ value: string, kind: 'PHONE_E164'|'EMAIL' }}
 */
function extractIdentifier(raw, channel) {
  let val = raw;
  let kind = null;

  if (raw && typeof raw === 'object') {
    val = raw.value || raw.identifier || raw.phone || raw.email;
    kind = raw.kind || raw.identifier_kind;
  }

  if (typeof val !== 'string' || !val.trim()) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'Identifier must be a non-empty string or object with value'
    );
  }

  val = val.trim();
  const ch = (channel || '').toUpperCase();

  if (ch === 'EMAIL' || val.includes('@')) {
    const norm = normalizeEmail(val);
    if (!norm) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Invalid email identifier: "${val}"`
      );
    }
    return { value: norm, kind: kind || 'EMAIL' };
  }

  const norm = normalizePhoneE164(val);
  if (!norm) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Invalid phone identifier: "${val}"`
    );
  }
  return { value: norm, kind: kind || 'PHONE_E164' };
}

/**
 * Normalizes and validates channel name.
 *
 * @param {string} channel
 * @returns {string}
 */
function assertChannel(channel) {
  if (!channel || typeof channel !== 'string') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'Channel must be a non-empty string'
    );
  }
  const upper = channel.trim().toUpperCase();
  if (!CHANNELS.includes(upper)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Invalid channel "${channel}". Supported: ${CHANNELS.join(', ')}`
    );
  }
  return upper;
}

/**
 * Normalizes and validates purpose name.
 *
 * @param {string} purpose
 * @returns {string}
 */
function assertPurpose(purpose) {
  if (!purpose || typeof purpose !== 'string') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'Purpose must be a non-empty string'
    );
  }
  const upper = purpose.trim().toUpperCase();
  if (!PURPOSES.includes(upper)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Invalid purpose "${purpose}". Supported: ${PURPOSES.join(', ')}`
    );
  }
  return upper;
}

/**
 * Creates an append-only, tenant-scoped consent service.
 *
 * @param {object} params
 * @param {object} params.repos - Repository store containing repos.consent_records
 * @param {object} [params.events] - Event log port with append(tenantId, event)
 * @param {object} [params.clock] - Clock port with now()
 * @param {object} [params.ids] - Identifier generator port
 * @returns {{
 *   grant: Function,
 *   revoke: Function,
 *   state: Function,
 *   history: Function
 * }}
 */
function createConsentService({ repos, events, clock, ids } = {}) {
  if (!repos || !repos.consent_records) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'createConsentService requires repos.consent_records repository'
    );
  }

  const consentRepo = repos.consent_records;

  /**
   * Grants consent with mandatory provenance evidence.
   *
   * @param {string} tenantId
   * @param {object} args
   * @param {string|object} args.identifier
   * @param {string} args.channel
   * @param {string} [args.purpose='TRANSACTIONAL']
   * @param {object} args.evidence - Must contain non-empty text and text_version
   * @param {string} [args.conversationId]
   * @returns {Promise<object>} Created consent record
   */
  async function grant(tenantId, { identifier, channel, purpose = 'TRANSACTIONAL', evidence, conversationId } = {}) {
    if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'tenantId must be a non-empty string'
      );
    }

    const validChannel = assertChannel(channel);
    const validPurpose = assertPurpose(purpose);
    const { value: identifierValue, kind: identifierKind } = extractIdentifier(identifier, validChannel);

    // Strict evidence requirements: evidence.text and evidence.text_version are mandatory
    if (
      !evidence ||
      typeof evidence !== 'object' ||
      typeof evidence.text !== 'string' ||
      !evidence.text.trim() ||
      typeof evidence.text_version !== 'string' ||
      !evidence.text_version.trim()
    ) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Consent grant requires evidence.text and evidence.text_version'
      );
    }

    const nowIso = getClockNowIso(clock);

    // Look up previous record to establish supersedes link
    const existing = await consentRepo.query(tenantId, {
      where: {
        identifier_value: identifierValue,
        channel: validChannel,
        purpose: validPurpose
      },
      orderBy: { field: 'recorded_at', direction: 'desc' },
      limit: 1
    });

    const prior = existing && existing.length > 0 ? existing[0] : null;
    const supersedesId = prior ? prior.consent_id : null;
    const consentId = mintConsentId(ids);

    const evidenceRecord = {
      source: evidence.source || 'INBOUND_KEYWORD',
      text_version: evidence.text_version.trim(),
      text: evidence.text.trim(),
      provider_message_ref: evidence.provider_message_ref || null,
      source_event_id: evidence.source_event_id || null,
      captured_at: evidence.captured_at || nowIso,
      user_agent: evidence.user_agent || null
    };

    const record = {
      consent_id: consentId,
      tenant_id: tenantId,
      identifier_kind: identifierKind,
      identifier_value: identifierValue,
      channel: validChannel,
      purpose: validPurpose,
      state: 'GRANTED',
      evidence: evidenceRecord,
      recorded_at: nowIso,
      supersedes: supersedesId
    };

    await consentRepo.put(tenantId, record);

    // Emit consent.granted event if conversationId provided
    if (conversationId && events && typeof events.append === 'function') {
      const eventId = mintEventId(ids);
      const event = {
        event_id: eventId,
        schema_version: 1,
        tenant_id: tenantId,
        conversation_id: conversationId,
        session_id: null,
        channel_session_id: null,
        type: 'consent.granted',
        recorded_at: nowIso,
        idempotency_key: `consent:grant:${consentId}`,
        payload: {
          consent_id: consentId
        }
      };
      await events.append(tenantId, event);
    }

    return record;
  }

  /**
   * Revokes ALL purposes for that channel (both TRANSACTIONAL and MARKETING become REVOKED).
   *
   * @param {string} tenantId
   * @param {object} args
   * @param {string|object} args.identifier
   * @param {string} args.channel
   * @param {object} [args.evidence={}]
   * @param {string} [args.conversationId]
   * @returns {Promise<object[]>} Created revocation records for all purposes
   */
  async function revoke(tenantId, { identifier, channel, evidence = {}, conversationId } = {}) {
    if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'tenantId must be a non-empty string'
      );
    }

    const validChannel = assertChannel(channel);
    const { value: identifierValue, kind: identifierKind } = extractIdentifier(identifier, validChannel);
    const nowIso = getClockNowIso(clock);

    const revokedRecords = [];

    // Revoke all purposes for this channel (TRANSACTIONAL, MARKETING)
    for (const purpose of PURPOSES) {
      const existing = await consentRepo.query(tenantId, {
        where: {
          identifier_value: identifierValue,
          channel: validChannel,
          purpose
        },
        orderBy: { field: 'recorded_at', direction: 'desc' },
        limit: 1
      });

      const prior = existing && existing.length > 0 ? existing[0] : null;
      const supersedesId = prior ? prior.consent_id : null;
      const consentId = mintConsentId(ids);

      const evidenceRecord = {
        source: evidence.source || 'INBOUND_KEYWORD',
        text_version: evidence.text_version || 'v1.0',
        text: evidence.text || 'STOP',
        provider_message_ref: evidence.provider_message_ref || null,
        source_event_id: evidence.source_event_id || null,
        captured_at: evidence.captured_at || nowIso,
        user_agent: evidence.user_agent || null
      };

      const record = {
        consent_id: consentId,
        tenant_id: tenantId,
        identifier_kind: identifierKind,
        identifier_value: identifierValue,
        channel: validChannel,
        purpose,
        state: 'REVOKED',
        evidence: evidenceRecord,
        recorded_at: nowIso,
        supersedes: supersedesId
      };

      await consentRepo.put(tenantId, record);
      revokedRecords.push(record);

      // Emit consent.revoked event if conversationId provided
      if (conversationId && events && typeof events.append === 'function') {
        const eventId = mintEventId(ids);
        const event = {
          event_id: eventId,
          schema_version: 1,
          tenant_id: tenantId,
          conversation_id: conversationId,
          session_id: null,
          channel_session_id: null,
          type: 'consent.revoked',
          recorded_at: nowIso,
          idempotency_key: `consent:revoke:${consentId}`,
          payload: {
            consent_id: consentId
          }
        };
        await events.append(tenantId, event);
      }
    }

    return revokedRecords;
  }

  /**
   * Retrieves current point-in-time consent state for an identifier, channel, and purpose.
   *
   * @param {string} tenantId
   * @param {string|object} identifier
   * @param {string} channel
   * @param {string} purpose
   * @returns {Promise<'GRANTED'|'REVOKED'|'UNKNOWN'>}
   */
  async function state(tenantId, identifier, channel, purpose) {
    if (!tenantId || typeof tenantId !== 'string') {
      return 'UNKNOWN';
    }

    let identifierValue;
    try {
      const res = extractIdentifier(identifier, channel);
      identifierValue = res.value;
    } catch (_) {
      return 'UNKNOWN';
    }

    const validChannel = assertChannel(channel);
    const validPurpose = assertPurpose(purpose);

    const existing = await consentRepo.query(tenantId, {
      where: {
        identifier_value: identifierValue,
        channel: validChannel,
        purpose: validPurpose
      },
      orderBy: { field: 'recorded_at', direction: 'desc' },
      limit: 1
    });

    if (!existing || existing.length === 0) {
      return 'UNKNOWN';
    }

    return existing[0].state || 'UNKNOWN';
  }

  /**
   * Retrieves complete audit history of consent records for an identifier and channel.
   *
   * @param {string} tenantId
   * @param {object} [filter={}]
   * @param {string|object} [filter.identifier]
   * @param {string} [filter.channel]
   * @param {string} [filter.purpose]
   * @returns {Promise<object[]>}
   */
  async function history(tenantId, { identifier, channel, purpose } = {}) {
    if (!tenantId || typeof tenantId !== 'string') {
      return [];
    }

    const where = {};
    if (identifier) {
      const res = extractIdentifier(identifier, channel);
      where.identifier_value = res.value;
    }
    if (channel) {
      where.channel = assertChannel(channel);
    }
    if (purpose) {
      where.purpose = assertPurpose(purpose);
    }

    return consentRepo.query(tenantId, {
      where,
      orderBy: { field: 'recorded_at', direction: 'desc' }
    });
  }

  return {
    grant,
    revoke,
    state,
    history
  };
}

module.exports = {
  createConsentService,
  PURPOSES,
  CHANNELS
};
