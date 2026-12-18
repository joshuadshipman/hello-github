'use strict';

const { Counter, Histogram, register } = require('prom-client');

const METRIC_NAME = 'message_delivery_latency_ms';
const UNDELIVERED_METRIC_NAME = 'message_undelivered_total';

const LATENCY_BUCKETS_MS = [
  50, 100, 250, 500, 1000, 2500, 5000, 10000, 30000, 60000, 120000, 300000,
];

function sanitizeChannel(channel) {
  if (channel === undefined || channel === null) {
    return 'unknown';
  }
  const value = String(channel).trim();
  return value.length > 0 ? value : 'unknown';
}

function getOrCreateHistogram(name, help, labelNames, buckets) {
  const existing = register.getSingleMetric(name);
  if (existing) {
    return existing;
  }
  return new Histogram({
    name,
    help,
    labelNames,
    buckets,
  });
}

function getOrCreateCounter(name, help, labelNames) {
  const existing = register.getSingleMetric(name);
  if (existing) {
    return existing;
  }
  return new Counter({
    name,
    help,
    labelNames,
  });
}

const messageDeliveryLatencyMs = getOrCreateHistogram(
  METRIC_NAME,
  'Message delivery latency in milliseconds from message.sent to message.delivery_updated(DELIVERED), labeled by channel.',
  ['channel'],
  LATENCY_BUCKETS_MS
);

const messageUndeliveredTotal = getOrCreateCounter(
  UNDELIVERED_METRIC_NAME,
  'Total number of messages that were not delivered, labeled by channel and reason.',
  ['channel', 'reason']
);

const pendingSentAtByMessageId = new Map();

// Cross-system seam guard: webhook delivery is at-least-once, so the same
// message.delivery_updated event can arrive more than once (retries) and
// message.sent events for messages whose terminal webhook never arrives
// (dropped handoff) would otherwise accumulate in pendingSentAtByMessageId
// forever. Bound both maps and dedupe terminal events by messageId so a
// flapping/duplicated webhook contract cannot leak memory or double-count.
const MAX_TRACKED_MESSAGES = 50000;
const resolvedMessageIds = new Map();

function evictOldestIfOverCapacity(map, maxSize) {
  while (map.size > maxSize) {
    const oldestKey = map.keys().next().value;
    map.delete(oldestKey);
  }
}

function parseTimestamp(value) {
  if (value === undefined || value === null) {
    return null;
  }
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : null;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return null;
    }
    return value < 1e12 ? value * 1000 : value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return null;
    }
    const numeric = Number(trimmed);
    if (Number.isFinite(numeric)) {
      return numeric < 1e12 ? numeric * 1000 : numeric;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function extractMessageId(event) {
  if (!event || typeof event !== 'object') {
    return null;
  }
  const candidates = [
    event.messageId,
    event.message_id,
    event.id,
    event.message && event.message.id,
    event.message && event.message.messageId,
    event.data && event.data.messageId,
    event.data && event.data.message_id,
    event.data && event.data.id,
    event.payload && event.payload.messageId,
    event.payload && event.payload.message_id,
    event.payload && event.payload.id,
  ];
  for (const candidate of candidates) {
    if (candidate !== undefined && candidate !== null && String(candidate).length > 0) {
      return String(candidate);
    }
  }
  return null;
}

function extractChannel(event) {
  if (!event || typeof event !== 'object') {
    return 'unknown';
  }
  const candidates = [
    event.channel,
    event.message && event.message.channel,
    event.data && event.data.channel,
    event.payload && event.payload.channel,
  ];
  for (const candidate of candidates) {
    if (candidate !== undefined && candidate !== null && String(candidate).trim().length > 0) {
      return sanitizeChannel(candidate);
    }
  }
  return 'unknown';
}

function extractSentAt(event) {
  if (!event || typeof event !== 'object') {
    return null;
  }
  const candidates = [
    event.sentAt,
    event.sent_at,
    event.timestamp,
    event.occurredAt,
    event.occurred_at,
    event.message && event.message.sentAt,
    event.message && event.message.sent_at,
    event.data && event.data.sentAt,
    event.data && event.data.sent_at,
    event.data && event.data.timestamp,
    event.payload && event.payload.sentAt,
    event.payload && event.payload.sent_at,
    event.payload && event.payload.timestamp,
  ];
  for (const candidate of candidates) {
    const parsed = parseTimestamp(candidate);
    if (parsed !== null) {
      return parsed;
    }
  }
  return null;
}

function extractDeliveryStatus(event) {
  if (!event || typeof event !== 'object') {
    return null;
  }
  const candidates = [
    event.status,
    event.deliveryStatus,
    event.delivery_status,
    event.state,
    event.message && event.message.status,
    event.message && event.message.deliveryStatus,
    event.message && event.message.delivery_status,
    event.data && event.data.status,
    event.data && event.data.deliveryStatus,
    event.data && event.data.delivery_status,
    event.payload && event.payload.status,
    event.payload && event.payload.deliveryStatus,
    event.payload && event.payload.delivery_status,
  ];
  for (const candidate of candidates) {
    if (candidate !== undefined && candidate !== null && String(candidate).trim().length > 0) {
      return String(candidate).trim().toUpperCase();
    }
  }
  return null;
}

function extractUndeliveredReason(event) {
  if (!event || typeof event !== 'object') {
    return 'unknown';
  }
  const candidates = [
    event.reason,
    event.failureReason,
    event.failure_reason,
    event.error,
    event.errorCode,
    event.error_code,
    event.message && event.message.reason,
    event.message && event.message.failureReason,
    event.message && event.message.failure_reason,
    event.data && event.data.reason,
    event.data && event.data.failureReason,
    event.data && event.data.failure_reason,
    event.data && event.data.error,
    event.payload && event.payload.reason,
    event.payload && event.payload.failureReason,
    event.payload && event.payload.failure_reason,
    event.payload && event.payload.error,
  ];
  for (const candidate of candidates) {
    if (candidate !== undefined && candidate !== null && String(candidate).trim().length > 0) {
      return String(candidate).trim();
    }
  }
  return 'unknown';
}

function isDeliveredStatus(status) {
  return status === 'DELIVERED' || status === 'DELIVERY_CONFIRMED' || status === 'CONFIRMED';
}

function isUndeliveredStatus(status) {
  return (
    status === 'UNDELIVERED' ||
    status === 'FAILED' ||
    status === 'BOUNCED' ||
    status === 'REJECTED' ||
    status === 'EXPIRED' ||
    status === 'DROPPED'
  );
}

function recordMessageSent(event) {
  const messageId = extractMessageId(event);
  if (!messageId) {
    return false;
  }
  const sentAt = extractSentAt(event);
  if (sentAt === null) {
    return false;
  }
  if (resolvedMessageIds.has(messageId)) {
    // Terminal webhook already landed for this message; a late/duplicate
    // message.sent replay must not resurrect a resolved message.
    return false;
  }
  const channel = extractChannel(event);
  pendingSentAtByMessageId.set(messageId, { sentAt, channel });
  evictOldestIfOverCapacity(pendingSentAtByMessageId, MAX_TRACKED_MESSAGES);
  return true;
}

function recordMessageDeliveryUpdated(event) {
  const messageId = extractMessageId(event);
  if (!messageId) {
    return false;
  }
  const status = extractDeliveryStatus(event);
  if (!status) {
    return false;
  }
  if (resolvedMessageIds.has(messageId)) {
    // Webhook contract is at-least-once: a retried/duplicated
    // delivery_updated for an already-resolved message must not
    // double-observe latency or double-increment the failure counter.
    return false;
  }
  const channel = extractChannel(event);

  if (isDeliveredStatus(status)) {
    const pending = pendingSentAtByMessageId.get(messageId);
    if (!pending) {
      return false;
    }
    const deliveredAt = extractSentAt(event);
    if (deliveredAt === null) {
      return false;
    }
    const latency = deliveredAt - pending.sentAt;
    if (!Number.isFinite(latency) || latency < 0) {
      return false;
    }
    messageDeliveryLatencyMs.observe({ channel: pending.channel || channel }, latency);
    pendingSentAtByMessageId.delete(messageId);
    resolvedMessageIds.set(messageId, 'DELIVERED');
    evictOldestIfOverCapacity(resolvedMessageIds, MAX_TRACKED_MESSAGES);
    return true;
  }

  if (isUndeliveredStatus(status)) {
    const reason = extractUndeliveredReason(event);
    messageUndeliveredTotal.inc({ channel, reason });
    pendingSentAtByMessageId.delete(messageId);
    resolvedMessageIds.set(messageId, 'UNDELIVERED');
    evictOldestIfOverCapacity(resolvedMessageIds, MAX_TRACKED_MESSAGES);
    return true;
  }

  return false;
}

function recordMessageEvent(event) {
  if (!event || typeof event !== 'object') {
    return false;
  }
  const eventTypeCandidates = [
    event.type,
    event.eventType,
    event.event_type,
    event.name,
    event.event,
  ];
  let eventType = null;
  for (const candidate of eventTypeCandidates) {
    if (candidate !== undefined && candidate !== null && String(candidate).trim().length > 0) {
      eventType = String(candidate).trim();
      break;
    }
  }
  if (!eventType) {
    return false;
  }
  const normalized = eventType.toLowerCase();
  if (normalized === 'message.sent' || normalized === 'message_sent' || normalized === 'sent') {
    return recordMessageSent(event);
  }
  if (
    normalized === 'message.delivery_updated' ||
    normalized === 'message_delivery_updated' ||
    normalized === 'delivery_updated' ||
    normalized === 'message.delivery.updated'
  ) {
    return recordMessageDeliveryUpdated(event);
  }
  return false;
}

function resetDeliveryMetrics() {
  pendingSentAtByMessageId.clear();
  resolvedMessageIds.clear();
  messageDeliveryLatencyMs.reset();
  messageUndeliveredTotal.reset();
}

function getPendingCount() {
  return pendingSentAtByMessageId.size;
}

function getResolvedCount() {
  return resolvedMessageIds.size;
}

module.exports = {
  METRIC_NAME,
  UNDELIVERED_METRIC_NAME,
  LATENCY_BUCKETS_MS,
  MAX_TRACKED_MESSAGES,
  messageDeliveryLatencyMs,
  messageUndeliveredTotal,
  recordMessageSent,
  recordMessageDeliveryUpdated,
  recordMessageEvent,
  resetDeliveryMetrics,
  getPendingCount,
  getResolvedCount,
};