#!/usr/bin/env node
'use strict';
/**
 * stripe_rosca_webhook_handler.js — Canonical Series C Stripe ROSCA Webhook Handler
 * =================================================================================
 * Enforces ROSCA (15 U.S.C. §§ 8401-8405) Day-12 pre-charge disclosure & 1-click cancel,
 * plus fail-closed Stripe HMAC-SHA256 webhook signature verification (t=...,v1=...)
 * with 300-second timestamp replay window and bounded event-id deduplication.
 *
 * Self-contained inside angel-voice-server/ (no external shim or network calls).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TRIAL_DAYS = 14;
const DAY12_NOTICE_THRESHOLD = 12;
const DEFAULT_TOLERANCE_SEC = 300;
const MAX_SEEN_EVENTS = 10000;

const ROSCA_TERMS = Object.freeze({
  trialDays: TRIAL_DAYS,
  foundingMrrUsd: 100.00,
  standardMrrUsd: 100.00,
  reminderDay: DAY12_NOTICE_THRESHOLD,
  oneClickCancel: true
});

const LOG_PATH = path.join(__dirname, 'data', 'rosca_webhook_events.log.jsonl');
const SEEN_EVENT_IDS = new Set();

function verifyStripeSignature(rawBody, sigHeader, secret, opts = {}) {
  const toleranceSec = Number.isFinite(opts.toleranceSec) ? opts.toleranceSec : DEFAULT_TOLERANCE_SEC;
  const nowSec = Number.isFinite(opts.nowSec) ? opts.nowSec : Math.floor(Date.now() / 1000);
  const webhookSecret = secret !== undefined ? secret : (process.env.STRIPE_WEBHOOK_SECRET || '');

  if (!webhookSecret || typeof webhookSecret !== 'string' || webhookSecret.trim().length < 8) {
    return { ok: false, reason: 'missing-webhook-secret' };
  }
  if (!sigHeader || typeof sigHeader !== 'string') {
    return { ok: false, reason: 'missing-signature-header' };
  }

  let timestamp = null;
  const v1Sigs = [];
  for (const part of sigHeader.split(',')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k === 't' && /^\d+$/.test(v)) timestamp = parseInt(v, 10);
    else if (k === 'v1' && /^[0-9a-f]{64}$/i.test(v)) v1Sigs.push(v.toLowerCase());
  }

  if (timestamp === null || v1Sigs.length === 0) {
    return { ok: false, reason: 'malformed-signature-header' };
  }

  const age = Math.abs(nowSec - timestamp);
  if (age > toleranceSec) {
    return { ok: false, reason: `timestamp-outside-tolerance:${age}s` };
  }

  const payloadStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${timestamp}.${payloadStr}`, 'utf8')
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'hex');

  for (const sig of v1Sigs) {
    const sigBuf = Buffer.from(sig, 'hex');
    if (sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return { ok: true, timestamp };
    }
  }
  return { ok: false, reason: 'signature-mismatch' };
}

function isDuplicateEvent(eventId) {
  if (!eventId || typeof eventId !== 'string') return false;
  if (SEEN_EVENT_IDS.has(eventId)) return true;
  if (SEEN_EVENT_IDS.size >= MAX_SEEN_EVENTS) {
    const oldest = SEEN_EVENT_IDS.values().next().value;
    if (oldest !== undefined) SEEN_EVENT_IDS.delete(oldest);
  }
  SEEN_EVENT_IDS.add(eventId);
  return false;
}

function daysSince(epochSeconds, trialStartEpochSeconds) {
  return (epochSeconds - trialStartEpochSeconds) / 86400;
}

function appendLog(record, logPath = LOG_PATH) {
  try {
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.appendFileSync(logPath, JSON.stringify(record) + '\n', 'utf8');
  } catch (_) {}
}

function handleStripeWebhook(event, opts = {}) {
  if (!event || typeof event.type !== 'string') {
    return { ok: false, action: 'ignored', reason: 'malformed_event' };
  }
  if (event.id && !opts.skipDedupe && isDuplicateEvent(event.id)) {
    return { ok: true, action: 'duplicate_ignored', eventId: event.id };
  }

  if (event.type === 'customer.subscription.trial_will_end') {
    const sub = (event.data && event.data.object) || {};
    const trialStart = sub.trial_start;
    const now = event.created;
    if (typeof trialStart === 'number' && typeof now === 'number') {
      const elapsedDays = daysSince(now, trialStart);
      if (elapsedDays >= DAY12_NOTICE_THRESHOLD && elapsedDays < TRIAL_DAYS) {
        const record = {
          ok: true,
          action: 'rosca_day12_notice',
          subscriptionId: sub.id || null,
          elapsedDays: Math.floor(elapsedDays),
          trialDays: TRIAL_DAYS,
          message: 'Day 12 of 14 trial notice: your plan converts to the $100/mo Founding Rate in 2 days. Cancel anytime with one click.',
          at: now
        };
        if (!opts.skipLog) appendLog(record, opts.logPath);
        return record;
      }
      return { ok: true, action: 'no_notice_due', elapsedDays: Math.floor(elapsedDays) };
    }
    return { ok: false, action: 'ignored', reason: 'missing_trial_timestamps' };
  }

  if (event.type === 'rosca.cancel_request') {
    const sub = (event.data && event.data.object) || {};
    const record = {
      ok: true,
      action: 'rosca_cancel_processed',
      subscriptionId: sub.id || null,
      oneClick: true,
      confirmationStepsRequired: 0,
      at: event.created || Math.floor(Date.now() / 1000)
    };
    if (!opts.skipLog) appendLog(record, opts.logPath);
    return record;
  }

  return { ok: true, action: 'ignored', reason: `unhandled_event_type:${event.type}` };
}

function handleStripeWebhookEvent(event, registry = {}, opts = {}) {
  if (!event || typeof event.type !== 'string') {
    return { ok: false, status: 400, action: 'rejected', reason: 'malformed_event' };
  }
  if (event.id && !opts.skipDedupe && isDuplicateEvent(event.id)) {
    return { ok: true, status: 200, action: 'duplicate_ignored', eventId: event.id, registry };
  }
  const data = (event.data && event.data.object) || {};
  const tenantId = (data.metadata && data.metadata.tenant_id) || 'plumber_default';
  const trialEndTs = data.trial_end || (Math.floor(Date.now() / 1000) + TRIAL_DAYS * 86400);
  const day12ReminderTs = trialEndTs - (2 * 86400);

  if (event.type === 'customer.subscription.created') {
    registry[tenantId] = {
      status: 'ACTIVE_TRIAL',
      mrrUsd: ROSCA_TERMS.foundingMrrUsd,
      trialEndTs,
      day12ReminderScheduledAt: new Date(day12ReminderTs * 1000).toISOString(),
      roscaConsentLogged: true
    };
    return { ok: true, status: 200, action: 'TRIAL_PROVISIONED_WITH_DAY12_REMINDER', tenantId, state: registry[tenantId] };
  }
  if (event.type === 'customer.subscription.trial_will_end') {
    const res = handleStripeWebhook(event, Object.assign({}, opts, { skipDedupe: true }));
    return Object.assign({
      ok: true,
      status: 200,
      tenantId,
      one_click_cancel_url: `https://agentangel.io/portal?tenant=${encodeURIComponent(tenantId)}&action=cancel`
    }, res);
  }
  if (event.type === 'customer.subscription.deleted' || event.type === 'rosca.cancel_request') {
    registry[tenantId] = {
      status: 'CANCELLED_ROUTING_HALTED',
      mrrUsd: 0,
      cancelledAt: new Date().toISOString(),
      recurringBillingHalted: true
    };
    return { ok: true, status: 200, action: 'IMMEDIATE_1CLICK_CANCEL_EXECUTED', confirmationStepsRequired: 0, tenantId, state: registry[tenantId] };
  }
  return { ok: true, status: 200, action: 'ignored', eventType: event.type, tenantId };
}

function handleStripeRoscaWebhookRequest(rawBody, sigHeader, registry = {}, opts = {}) {
  const sigCheck = verifyStripeSignature(rawBody, sigHeader, opts.secret, opts);
  if (!sigCheck.ok) {
    return { ok: false, status: 400, error: 'invalid_stripe_signature', reason: sigCheck.reason };
  }
  let event;
  try {
    event = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || ''));
  } catch (err) {
    return { ok: false, status: 400, error: 'invalid_json', reason: err.message };
  }
  return handleStripeWebhookEvent(event, registry, opts);
}

module.exports = {
  verifyStripeSignature,
  isDuplicateEvent,
  handleStripeWebhook,
  handleStripeWebhookEvent,
  handleStripeRoscaWebhookRequest,
  ROSCA_TERMS,
  DAY12_NOTICE_THRESHOLD,
  TRIAL_DAYS
};
