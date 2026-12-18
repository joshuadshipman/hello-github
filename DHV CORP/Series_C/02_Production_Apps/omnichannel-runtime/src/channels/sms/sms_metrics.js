'use strict';

const PHONE_PATTERN = /\+?\d[\d\s().-]{6,}\d/;
const CONVERSATION_PATTERN = /(?:conv|conversation)[_-]?[0-9a-fA-F-]{6,}/i;

const PENDING_OUTBOUND_MAX = 10000;
const PENDING_OUTBOUND_TTL_MS = 24 * 60 * 60 * 1000;
// Full TTL sweep is O(n); throttling it keeps per-event work O(1) amortized
// so a Twilio delivery-status flood can't blow the sub-50ms latency budget.
const PENDING_OUTBOUND_SWEEP_INTERVAL = 250;
const MAX_HISTOGRAM_OBSERVATIONS = 1000;
const MAX_LABEL_LENGTH = 128;
const UNSAFE_LABEL_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isSafeLabelValue(value) {
  if (value === undefined || value === null) {
    return false;
  }
  const text = String(value);
  if (text.length > MAX_LABEL_LENGTH) {
    return false;
  }
  if (PHONE_PATTERN.test(text)) {
    return false;
  }
  if (CONVERSATION_PATTERN.test(text)) {
    return false;
  }
  return true;
}

function sanitizeLabelValue(value, fallback) {
  if (isSafeLabelValue(value)) {
    return String(value);
  }
  return fallback;
}

function escapeLabelForExport(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function createMetrics() {
  const counters = new Map();
  const histogram = {
    name: 'sms_response_time_ms',
    count: 0,
    sum: 0,
    min: null,
    max: null,
    observations: [],
  };

  const pendingOutbound = new Map();
  let insertsSinceSweep = 0;

  function counterKey(name, labels) {
    const labelKeys = Object.keys(labels).sort();
    const parts = labelKeys.map((key) => `${key}=${labels[key]}`);
    return `${name}{${parts.join(',')}}`;
  }

  function increment(name, labels) {
    const safeLabels = Object.create(null);
    for (const key of Object.keys(labels || {})) {
      if (UNSAFE_LABEL_KEYS.has(key)) {
        continue;
      }
      safeLabels[key] = sanitizeLabelValue(labels[key], 'unknown');
    }
    const key = counterKey(name, safeLabels);
    const existing = counters.get(key);
    if (existing) {
      existing.value += 1;
    } else {
      counters.set(key, { name, labels: safeLabels, value: 1 });
    }
  }

  function observeResponseTime(ms) {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) {
      return;
    }
    histogram.count += 1;
    histogram.sum += ms;
    // Aggregates stay exact for every observation; the raw sample list is
    // capped so an adversarial flood of inbound replies can't grow memory
    // or make snapshot()'s export scan unbounded.
    if (histogram.observations.length < MAX_HISTOGRAM_OBSERVATIONS) {
      histogram.observations.push(ms);
    }
    if (histogram.min === null || ms < histogram.min) {
      histogram.min = ms;
    }
    if (histogram.max === null || ms > histogram.max) {
      histogram.max = ms;
    }
  }

  function extractTimestamp(event) {
    if (!event || typeof event !== 'object') {
      return null;
    }
    const candidates = [event.timestamp, event.occurred_at, event.created_at, event.ts];
    for (const candidate of candidates) {
      if (typeof candidate === 'number' && Number.isFinite(candidate)) {
        return candidate;
      }
      if (typeof candidate === 'string') {
        const parsed = Date.parse(candidate);
        if (!Number.isNaN(parsed)) {
          return parsed;
        }
      }
    }
    return null;
  }

  function extractConversationRef(event) {
    if (!event || typeof event !== 'object') {
      return null;
    }
    const candidates = [
      event.conversation_id,
      event.conversationId,
      event.conversation_ref,
      event.conversationRef,
      event.thread_id,
      event.threadId,
    ];
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.length > 0) {
        return candidate;
      }
    }
    return null;
  }

  function extractProviderRef(event) {
    if (!event || typeof event !== 'object') {
      return null;
    }
    const candidates = [
      event.provider_message_ref,
      event.providerMessageRef,
      event.provider_ref,
      event.providerRef,
    ];
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.length > 0) {
        return candidate;
      }
    }
    return null;
  }

  function extractErrorClass(event) {
    if (!event || typeof event !== 'object') {
      return 'unknown';
    }
    const candidates = [
      event.error_class,
      event.errorClass,
      event.error_code,
      event.errorCode,
      event.code,
      event.reason,
    ];
    for (const candidate of candidates) {
      if (candidate !== undefined && candidate !== null && String(candidate).length > 0) {
        return sanitizeLabelValue(candidate, 'unknown');
      }
    }
    return 'unknown';
  }

  function isSmsChannel(event) {
    if (!event || typeof event !== 'object') {
      return false;
    }
    const channel = event.channel || event.channel_type || event.channelType;
    if (typeof channel !== 'string') {
      return false;
    }
    return channel.toUpperCase() === 'SMS';
  }

  function prunePendingOutbound(referenceTimestamp) {
    insertsSinceSweep += 1;
    const dueForSweep = insertsSinceSweep >= PENDING_OUTBOUND_SWEEP_INTERVAL;
    if (
      dueForSweep &&
      typeof referenceTimestamp === 'number' &&
      Number.isFinite(referenceTimestamp)
    ) {
      insertsSinceSweep = 0;
      for (const [ref, sentAt] of pendingOutbound) {
        if (referenceTimestamp - sentAt > PENDING_OUTBOUND_TTL_MS) {
          pendingOutbound.delete(ref);
        }
      }
    }
    while (pendingOutbound.size > PENDING_OUTBOUND_MAX) {
      const oldestKey = pendingOutbound.keys().next().value;
      pendingOutbound.delete(oldestKey);
    }
  }

  function handleMessageSent(event) {
    if (!isSmsChannel(event)) {
      return;
    }
    const providerRef = extractProviderRef(event);
    if (!providerRef) {
      return;
    }
    increment('sms_sent_total', {});
    const conversationRef = extractConversationRef(event);
    const timestamp = extractTimestamp(event);
    if (conversationRef && timestamp !== null) {
      pendingOutbound.set(conversationRef, timestamp);
      prunePendingOutbound(timestamp);
    }
  }

  function handleDeliveryUpdate(event) {
    if (!isSmsChannel(event)) {
      return;
    }
    const type = event.type || event.event_type || event.eventType;
    const normalizedType = typeof type === 'string' ? type.toUpperCase() : '';
    let status = event.status || event.delivery_status || event.deliveryStatus;
    if (typeof status !== 'string') {
      if (normalizedType === 'SMS.FAILED' || normalizedType === 'SMS_FAILED') {
        status = 'FAILED';
      } else if (normalizedType === 'SMS.DELIVERED' || normalizedType === 'SMS_DELIVERED') {
        status = 'DELIVERED';
      } else {
        return;
      }
    }
    const normalized = status.toUpperCase();
    if (normalized === 'DELIVERED') {
      increment('sms_delivered_total', {});
    } else if (normalized === 'FAILED') {
      increment('sms_failed_total', { error_class: extractErrorClass(event) });
    }
  }

  function handleInbound(event) {
    if (!isSmsChannel(event)) {
      return;
    }
    increment('sms_inbound_total', {});
    const conversationRef = extractConversationRef(event);
    const timestamp = extractTimestamp(event);
    if (conversationRef && timestamp !== null && pendingOutbound.has(conversationRef)) {
      const sentAt = pendingOutbound.get(conversationRef);
      pendingOutbound.delete(conversationRef);
      observeResponseTime(timestamp - sentAt);
    }
  }

  function handleOptOut(event) {
    if (!isSmsChannel(event)) {
      return;
    }
    increment('sms_optout_total', {});
  }

  function dispatchEvent(event) {
    const type = event.type || event.event_type || event.eventType;
    const normalizedType = typeof type === 'string' ? type.toUpperCase() : '';
    switch (normalizedType) {
      case 'MESSAGE.SENT':
      case 'MESSAGE_SENT':
      case 'SMS.SENT':
      case 'SMS_SENT':
        handleMessageSent(event);
        break;
      case 'MESSAGE.DELIVERY_UPDATED':
      case 'MESSAGE_DELIVERY_UPDATED':
      case 'DELIVERY.UPDATED':
      case 'DELIVERY_UPDATED':
      case 'SMS.DELIVERED':
      case 'SMS_DELIVERED':
      case 'SMS.FAILED':
      case 'SMS_FAILED':
        handleDeliveryUpdate(event);
        break;
      case 'MESSAGE.INBOUND':
      case 'MESSAGE_INBOUND':
      case 'SMS.INBOUND':
      case 'SMS_INBOUND':
        handleInbound(event);
        if (event.opt_out === true || event.optOut === true) {
          handleOptOut(event);
        }
        break;
      case 'MESSAGE.OPT_OUT':
      case 'MESSAGE_OPT_OUT':
      case 'SMS.OPT_OUT':
      case 'SMS_OPT_OUT':
      case 'SMS.OPTOUT':
      case 'SMS_OPTOUT':
        handleOptOut(event);
        break;
      default:
        break;
    }
  }

  function handleEvent(event) {
    if (!event || typeof event !== 'object') {
      return;
    }
    try {
      dispatchEvent(event);
    } catch (_err) {
      // This module sits on the same event stream that drives Stripe/Gumroad
      // checkout follow-up and Twilio dispatch; a malformed/adversarial
      // webhook payload must never throw out of metrics collection and take
      // down the revenue-critical handlers sharing that stream.
    }
  }

  function subscribe(eventLog) {
    if (!eventLog || typeof eventLog.subscribe !== 'function') {
      throw new TypeError('eventLog.subscribe must be a function');
    }
    return eventLog.subscribe((event) => {
      handleEvent(event);
    });
  }

  function snapshot() {
    const countersSnapshot = Object.create(null);
    for (const entry of counters.values()) {
      const labelKeys = Object.keys(entry.labels).sort();
      const labelParts = labelKeys.map(
        (key) => `${key}="${escapeLabelForExport(entry.labels[key])}"`
      );
      const key = labelParts.length > 0 ? `${entry.name}{${labelParts.join(',')}}` : entry.name;
      countersSnapshot[key] = entry.value;
    }
    return {
      counters: countersSnapshot,
      histogram: {
        name: histogram.name,
        count: histogram.count,
        sum: histogram.sum,
        min: histogram.min,
        max: histogram.max,
        observations: histogram.observations.slice(),
      },
      pendingOutboundSize: pendingOutbound.size,
    };
  }

  return {
    handleEvent,
    subscribe,
    snapshot,
  };
}

module.exports = { createMetrics };
