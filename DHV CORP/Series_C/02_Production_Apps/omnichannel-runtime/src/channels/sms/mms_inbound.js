'use strict';

/**
 * Inbound MMS Attachment Ingestor (OMNI-SMS-012)
 *
 * Ingests inbound MMS media attachments through the Twilio port into an attachment store:
 * 1. Inspects NumMedia > 0 from webhook body and fetches each MediaUrl via twilio.fetchMedia(url).
 * 2. Enforces content-type allowlist BEFORE storing:
 *    - image/jpeg
 *    - image/png
 *    - image/heic
 *    - application/pdf
 * 3. Enforces 10 MB (10,485,760 bytes) cap BEFORE storing.
 * 4. For accepted media:
 *    - Puts binary data into AttachmentStore port (returns storage_ref).
 *    - Computes 64-hex SHA-256 checksum.
 *    - Stores attachment document in repository with scan_status: 'PENDING'.
 *    - Emits 'attachment.received' event to EventLog.
 * 5. For rejected media:
 *    - Zero calls to attachmentStore.put (no bytes retained).
 *    - Stores attachment document in repository with scan_status: 'REJECTED'.
 *
 * Invariants:
 * - Clean-room environment: zero ambient environment access.
 * - Zero terminal logging.
 * - No ambient network transport modules and no global fetch calls.
 */

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Maximum permitted attachment file size: 10 MB (10,485,760 bytes).
 */
const MAX_MEDIA_BYTES = 10 * 1024 * 1024;

/**
 * Strict allowlist of accepted MIME content types.
 */
const ALLOWED_CONTENT_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/heic',
  'application/pdf'
]);

/**
 * Validates whether a content type is permitted.
 *
 * @param {string} contentType
 * @returns {boolean}
 */
function isAllowedContentType(contentType) {
  if (!contentType || typeof contentType !== 'string') {
    return false;
  }
  return ALLOWED_CONTENT_TYPES.includes(contentType.toLowerCase().trim());
}

/**
 * Computes 64-character lowercase hex SHA-256 digest of binary buffer.
 *
 * @param {Buffer|Uint8Array} bytes
 * @returns {string}
 */
function computeSha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

/**
 * Generates an alphanumeric attachment identifier conforming to ^att_[a-zA-Z0-9]+$.
 *
 * @param {object} [ids]
 * @returns {string}
 */
function mintAttachmentId(ids) {
  if (ids && typeof ids.newId === 'function') {
    const raw = ids.newId('att');
    return raw.replace(/-/g, '');
  }
  return `att_${crypto.randomUUID().replace(/-/g, '')}`;
}

/**
 * Extracts list of media entries from webhook payload.
 *
 * @param {Record<string, any>} body
 * @returns {Array<{ url: string, contentType?: string }>}
 */
function extractMediaEntries(body = {}) {
  const entries = [];
  const numMedia = parseInt(body.NumMedia || body.numMedia || 0, 10);

  if (numMedia > 0) {
    for (let i = 0; i < numMedia; i++) {
      const url = body[`MediaUrl${i}`] || body[`mediaUrl${i}`];
      const contentType = body[`MediaContentType${i}`] || body[`mediaContentType${i}`];
      if (url && typeof url === 'string') {
        entries.push({ url: url.trim(), contentType });
      }
    }
  } else if (Array.isArray(body.media)) {
    for (const item of body.media) {
      if (typeof item === 'string' && item.trim()) {
        entries.push({ url: item.trim() });
      } else if (item && typeof item === 'object' && item.url) {
        entries.push({ url: String(item.url).trim(), contentType: item.contentType });
      }
    }
  } else if (Array.isArray(body.mediaUrls)) {
    for (const url of body.mediaUrls) {
      if (typeof url === 'string' && url.trim()) {
        entries.push({ url: url.trim() });
      }
    }
  }

  return entries;
}

/**
 * Ingests inbound MMS media attachments through the injected Twilio port.
 *
 * @param {object} params - Input parameters
 * @param {string} params.tenantId - Tenant identifier
 * @param {string} params.conversationId - Conversation identifier
 * @param {Record<string, any>} [params.body={}] - Webhook body containing media parameters
 * @param {object} deps - Injected dependencies
 * @param {object} deps.twilio - TwilioPort with fetchMedia()
 * @param {object} deps.attachmentStore - AttachmentStore port with put() and get()
 * @param {object} [deps.repos] - Consolidated repositories map with attachments
 * @param {object} [deps.events] - EventLog port with append()
 * @param {object} [deps.ids] - Optional ID generator
 * @param {object} [deps.clock] - Optional clock
 * @returns {Promise<{
 *   processed: number,
 *   accepted: Array<Record<string, any>>,
 *   rejected: Array<Record<string, any>>
 * }>}
 */
async function ingestInboundMms(params = {}, deps = {}) {
  const tenantId = params.tenantId || params.tenant_id;
  if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'tenantId must be a non-empty string');
  }

  const conversationId = params.conversationId || params.conversation_id;
  if (!conversationId || typeof conversationId !== 'string' || !conversationId.trim()) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'conversationId must be a non-empty string');
  }

  const twilio = deps.twilio || params.twilio;
  if (!twilio || typeof twilio.fetchMedia !== 'function') {
    throw new OmniError(
      ERROR_CODES.CONFIG_MISSING,
      'twilio client implementing fetchMedia() is required'
    );
  }

  const attachmentStore = deps.attachmentStore || params.attachmentStore;
  if (!attachmentStore || typeof attachmentStore.put !== 'function') {
    throw new OmniError(
      ERROR_CODES.CONFIG_MISSING,
      'attachmentStore implementing put() is required'
    );
  }

  const repos = deps.repos || params.repos;
  const events = deps.events || params.events || repos?.events;
  const ids = deps.ids || params.ids;
  const clock = deps.clock || params.clock;

  const nowIso = clock && typeof clock.now === 'function'
    ? (clock.now() instanceof Date ? clock.now().toISOString() : new Date(clock.now()).toISOString())
    : new Date().toISOString();

  const mediaEntries = extractMediaEntries(params.body || {});
  const accepted = [];
  const rejected = [];

  for (const entry of mediaEntries) {
    // 1. Fetch media through the injected Twilio port (no ambient fetch or http)
    const fetched = await twilio.fetchMedia(entry.url);
    const rawBytes = fetched?.bytes;
    const bytes = Buffer.isBuffer(rawBytes)
      ? rawBytes
      : (rawBytes instanceof Uint8Array ? Buffer.from(rawBytes) : Buffer.from(rawBytes || ''));

    const contentType = String(fetched?.contentType || entry.contentType || 'application/octet-stream')
      .toLowerCase()
      .trim();

    const sha256 = computeSha256(bytes);
    const sizeBytes = bytes.length;
    const attachmentId = mintAttachmentId(ids);

    // 2. Validate allowlist and size constraints BEFORE storing
    const isAllowedType = isAllowedContentType(contentType);
    const isWithinSizeCap = sizeBytes <= MAX_MEDIA_BYTES;

    if (!isAllowedType || !isWithinSizeCap) {
      // 3. Rejected media handling: ZERO bytes stored in attachmentStore
      const rejectionReason = !isAllowedType ? 'DISALLOWED_CONTENT_TYPE' : 'SIZE_LIMIT_EXCEEDED';

      const rejectedRecord = {
        attachment_id: attachmentId,
        tenant_id: tenantId,
        conversation_id: conversationId,
        content_type: contentType,
        size_bytes: sizeBytes,
        sha256,
        storage_ref: 'REJECTED',
        scan_status: 'REJECTED',
        created_at: nowIso
      };

      if (repos?.attachments && typeof repos.attachments.put === 'function') {
        await repos.attachments.put(tenantId, rejectedRecord);
      }

      rejected.push({
        ...rejectedRecord,
        rejection_reason: rejectionReason
      });
      continue;
    }

    // 4. Accepted media handling: store binary in AttachmentStore port
    const storageRef = await attachmentStore.put(tenantId, bytes, {
      content_type: contentType,
      sha256,
      url: entry.url,
      conversation_id: conversationId
    });

    const acceptedRecord = {
      attachment_id: attachmentId,
      tenant_id: tenantId,
      conversation_id: conversationId,
      content_type: contentType,
      size_bytes: sizeBytes,
      sha256,
      storage_ref: storageRef,
      scan_status: 'PENDING',
      created_at: nowIso
    };

    if (repos?.attachments && typeof repos.attachments.put === 'function') {
      await repos.attachments.put(tenantId, acceptedRecord);
    }

    // 5. Emit attachment.received event
    if (events && typeof events.append === 'function') {
      const eventId = ids && typeof ids.newId === 'function'
        ? ids.newId('evt')
        : `evt_${crypto.randomUUID().replace(/-/g, '')}`;

      const attachmentEvent = {
        event_id: eventId,
        schema_version: 1,
        tenant_id: tenantId,
        conversation_id: conversationId,
        type: 'attachment.received',
        recorded_at: nowIso,
        idempotency_key: `attachment:rcv:${attachmentId}`,
        payload: {
          attachment_id: attachmentId,
          content_type: contentType,
          size_bytes: sizeBytes,
          storage_uri: storageRef
        }
      };

      await events.append(tenantId, attachmentEvent);
    }

    accepted.push(acceptedRecord);
  }

  return {
    processed: mediaEntries.length,
    accepted,
    rejected
  };
}

/**
 * Creates an MMS ingestor instance with bound dependencies.
 *
 * @param {object} deps
 * @returns {object}
 */
function createMmsIngestor(deps = {}) {
  return {
    ingest: (params) => ingestInboundMms(params, deps),
    isAllowedContentType,
    MAX_MEDIA_BYTES,
    ALLOWED_CONTENT_TYPES
  };
}

module.exports = {
  ingestInboundMms,
  createMmsIngestor,
  isAllowedContentType,
  computeSha256,
  MAX_MEDIA_BYTES,
  ALLOWED_CONTENT_TYPES
};
