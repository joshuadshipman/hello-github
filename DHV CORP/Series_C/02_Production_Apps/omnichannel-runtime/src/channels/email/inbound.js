'use strict';

const crypto = require('crypto');

const DEFAULT_MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const DEFAULT_MAX_TOTAL_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const DEFAULT_MAX_ATTACHMENT_COUNT = 20;

const QUOTE_HEADER_PATTERNS = [
  /^\s*on\s.+wrote:\s*$/i,
  /^\s*on\s.+at\s.+wrote:\s*$/i,
  /^\s*el\s.+escribi[oó]:\s*$/i,
  /^\s*el\s.+a las\s.+escribi[oó]:\s*$/i,
  /^\s*de:\s.+$/i,
  /^\s*from:\s.+$/i,
  /^\s*sent:\s.+$/i,
  /^\s*enviado:\s.+$/i,
  /^\s*to:\s.+$/i,
  /^\s*para:\s.+$/i,
  /^\s*subject:\s.+$/i,
  /^\s*asunto:\s.+$/i,
  /^\s*_{5,}\s*$/,
  /^\s*-{5,}\s*original\s+message\s*-{5,}\s*$/i,
  /^\s*-{5,}\s*mensaje\s+original\s*-{5,}\s*$/i,
  /^\s*>{1,}\s?.*$/,
  /^\s*\|.*$/,
];

const SIGNATURE_HEADER_PATTERNS = [
  /^\s*--\s*$/,
  /^\s*—\s*$/,
  /^\s*__\s*$/,
  /^\s*sent\s+from\s+my\s+.+$/i,
  /^\s*enviado\s+desde\s+mi\s+.+$/i,
  /^\s*get\s+outlook\s+for\s+.+$/i,
  /^\s*obt[eé]n\s+outlook\s+para\s+.+$/i,
];

const SIGNATURE_LINE_PATTERNS = [
  /^\s*(regards|best regards|kind regards|sincerely|thanks|thank you|cheers)[,!.]?\s*$/i,
  /^\s*(saludos|un saludo|atentamente|cordialmente|gracias|muchas gracias)[,!.]?\s*$/i,
  /^\s*(sent from my|enviado desde mi)\b.+$/i,
];

function normalizeMessageId(messageId) {
  if (messageId === null || messageId === undefined) {
    return null;
  }
  let value = String(messageId).trim();
  if (value.length === 0) {
    return null;
  }
  value = value.replace(/^<+/, '').replace(/>+$/, '');
  value = value.trim().toLowerCase();
  if (value.length === 0) {
    return null;
  }
  return value;
}

function computeIdempotencyKey(messageId) {
  const normalized = normalizeMessageId(messageId);
  if (normalized === null) {
    return null;
  }
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

function normalizeEmailAddress(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim().toLowerCase();
    return trimmed.length === 0 ? null : trimmed;
  }
  if (typeof value === 'object' && typeof value.address === 'string') {
    const normalized = normalizeEmailAddress(value.address);
    return normalized === null ? null : Object.assign({}, value, { address: normalized });
  }
  return value;
}

// Fallback key for providers/webhooks that omit Message-Id, so downstream
// dedupe (Second Brain sync, verify_prospect_gate, Groq/AxiRate flywheel
// triggers) never receives a null idempotency_key and double-fires.
function computeContentFallbackKey(parsedEmail) {
  const parts = [
    parsedEmail.from === undefined || parsedEmail.from === null ? '' : String(parsedEmail.from),
    parsedEmail.to === undefined || parsedEmail.to === null ? '' : String(parsedEmail.to),
    parsedEmail.subject === undefined || parsedEmail.subject === null ? '' : String(parsedEmail.subject),
    parsedEmail.text === undefined || parsedEmail.text === null ? '' : String(parsedEmail.text),
  ];
  return crypto.createHash('sha256').update(parts.join('\u0000'), 'utf8').digest('hex');
}

function resolveIdempotencyKey(parsedEmail) {
  const fromMessageId = computeIdempotencyKey(parsedEmail.message_id);
  if (fromMessageId !== null) {
    return { key: fromMessageId, source: 'message_id' };
  }
  return { key: computeContentFallbackKey(parsedEmail), source: 'content_hash_fallback' };
}

function isQuoteHeader(line) {
  for (const pattern of QUOTE_HEADER_PATTERNS) {
    if (pattern.test(line)) {
      return true;
    }
  }
  return false;
}

function isSignatureHeader(line) {
  for (const pattern of SIGNATURE_HEADER_PATTERNS) {
    if (pattern.test(line)) {
      return true;
    }
  }
  return false;
}

function isSignatureLine(line) {
  for (const pattern of SIGNATURE_LINE_PATTERNS) {
    if (pattern.test(line)) {
      return true;
    }
  }
  return false;
}

function stripQuotedAndSignature(text) {
  if (text === null || text === undefined) {
    return '';
  }
  const normalized = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');

  let cutIndex = lines.length;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (isQuoteHeader(line)) {
      cutIndex = i;
      break;
    }
    if (isSignatureHeader(line)) {
      cutIndex = i;
      break;
    }
    if (isSignatureLine(line)) {
      cutIndex = i;
      break;
    }
  }

  const kept = lines.slice(0, cutIndex);
  while (kept.length > 0 && kept[kept.length - 1].trim() === '') {
    kept.pop();
  }
  return kept.join('\n').trim();
}

function toBuffer(attachment) {
  if (attachment === null || attachment === undefined) {
    return null;
  }
  if (Buffer.isBuffer(attachment.content)) {
    return attachment.content;
  }
  if (Buffer.isBuffer(attachment.data)) {
    return attachment.data;
  }
  if (typeof attachment.content === 'string') {
    return Buffer.from(attachment.content, attachment.encoding || 'utf8');
  }
  if (typeof attachment.data === 'string') {
    return Buffer.from(attachment.data, attachment.encoding || 'utf8');
  }
  return null;
}

function attachmentSize(attachment, buffer) {
  if (attachment && typeof attachment.size === 'number' && Number.isFinite(attachment.size)) {
    return attachment.size;
  }
  if (buffer) {
    return buffer.length;
  }
  return 0;
}

function attachmentName(attachment, index) {
  if (attachment && typeof attachment.filename === 'string' && attachment.filename.length > 0) {
    return attachment.filename;
  }
  if (attachment && typeof attachment.name === 'string' && attachment.name.length > 0) {
    return attachment.name;
  }
  return `attachment-${index}`;
}

function attachmentContentType(attachment) {
  if (attachment && typeof attachment.contentType === 'string' && attachment.contentType.length > 0) {
    return attachment.contentType;
  }
  if (attachment && typeof attachment.mimeType === 'string' && attachment.mimeType.length > 0) {
    return attachment.mimeType;
  }
  return 'application/octet-stream';
}

function resolveLimits(options) {
  const opts = options || {};
  const limits = opts.limits || {};
  const maxAttachmentBytes =
    typeof limits.maxAttachmentBytes === 'number'
      ? limits.maxAttachmentBytes
      : DEFAULT_MAX_ATTACHMENT_BYTES;
  const maxTotalAttachmentBytes =
    typeof limits.maxTotalAttachmentBytes === 'number'
      ? limits.maxTotalAttachmentBytes
      : DEFAULT_MAX_TOTAL_ATTACHMENT_BYTES;
  const maxAttachmentCount =
    typeof limits.maxAttachmentCount === 'number'
      ? limits.maxAttachmentCount
      : DEFAULT_MAX_ATTACHMENT_COUNT;
  return { maxAttachmentBytes, maxTotalAttachmentBytes, maxAttachmentCount };
}

function admitAttachments(attachments, attachmentStore, limits) {
  const admitted = [];
  const rejected = [];
  const list = Array.isArray(attachments) ? attachments : [];

  if (list.length > limits.maxAttachmentCount) {
    for (let i = limits.maxAttachmentCount; i < list.length; i += 1) {
      rejected.push({
        index: i,
        filename: attachmentName(list[i], i),
        reason: 'attachment_count_exceeded',
      });
    }
  }

  let totalBytes = 0;
  const considered = list.slice(0, limits.maxAttachmentCount);

  for (let i = 0; i < considered.length; i += 1) {
    const attachment = considered[i];
    const buffer = toBuffer(attachment);
    const size = attachmentSize(attachment, buffer);
    const filename = attachmentName(attachment, i);

    if (size > limits.maxAttachmentBytes) {
      rejected.push({ index: i, filename, reason: 'attachment_too_large' });
      continue;
    }

    if (totalBytes + size > limits.maxTotalAttachmentBytes) {
      rejected.push({ index: i, filename, reason: 'total_attachment_size_exceeded' });
      continue;
    }

    totalBytes += size;
    admitted.push({ index: i, attachment, buffer, size, filename });
  }

  const stored = [];
  for (const entry of admitted) {
    const putResult = attachmentStore.put({
      filename: entry.filename,
      contentType: attachmentContentType(entry.attachment),
      size: entry.size,
      content: entry.buffer,
    });
    stored.push({
      filename: entry.filename,
      contentType: attachmentContentType(entry.attachment),
      size: entry.size,
      ref: putResult,
    });
  }

  return { stored, rejected };
}

function normalizeInboundEmail(parsedEmail, options) {
  if (parsedEmail === null || typeof parsedEmail !== 'object') {
    throw new TypeError('parsedEmail must be an object');
  }

  const opts = options || {};
  const attachmentStore = opts.attachmentStore;
  if (!attachmentStore || typeof attachmentStore.put !== 'function') {
    throw new TypeError('attachmentStore with put() is required');
  }

  const limits = resolveLimits(opts);
  const idempotency = resolveIdempotencyKey(parsedEmail);

  const body = stripQuotedAndSignature(parsedEmail.text);

  const { stored, rejected } = admitAttachments(
    parsedEmail.attachments,
    attachmentStore,
    limits
  );

  const references = Array.isArray(parsedEmail.references)
    ? parsedEmail.references.slice()
    : [];

  return {
    type: 'message.received',
    channel: 'email',
    idempotency_key: idempotency.key,
    idempotency_key_source: idempotency.source,
    message_id: parsedEmail.message_id === undefined ? null : parsedEmail.message_id,
    in_reply_to: parsedEmail.in_reply_to === undefined ? null : parsedEmail.in_reply_to,
    references,
    from: parsedEmail.from === undefined ? null : parsedEmail.from,
    from_normalized: normalizeEmailAddress(parsedEmail.from),
    to: parsedEmail.to === undefined ? null : parsedEmail.to,
    to_normalized: normalizeEmailAddress(parsedEmail.to),
    subject: parsedEmail.subject === undefined ? null : parsedEmail.subject,
    payload: {
      body,
      attachments: stored,
    },
    attachments_rejected: rejected,
  };
}

module.exports = {
  normalizeInboundEmail,
  normalizeMessageId,
  computeIdempotencyKey,
  normalizeEmailAddress,
  computeContentFallbackKey,
  resolveIdempotencyKey,
  stripQuotedAndSignature,
  admitAttachments,
  DEFAULT_MAX_ATTACHMENT_BYTES,
  DEFAULT_MAX_TOTAL_ATTACHMENT_BYTES,
  DEFAULT_MAX_ATTACHMENT_COUNT,
};