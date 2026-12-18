'use strict';
/**
 * GL-AIQ-09 — SMS Send-to-Delivered Latency Proof (<= 5s budget)
 * Series C / AA.IO agent core — Twilio status-callback hardening.
 *
 * Why this exists: post_call_link_sender.js reports ACCEPTED_BY_TWILIO, which is
 * NOT delivery. The only truthful delivery signal is Twilio's StatusCallback
 * (MessageStatus=delivered). This module turns those callbacks into a provable
 * send->delivered latency measurement and a PASS/FAIL verdict against a 5000 ms
 * budget, with the hardening Twilio callbacks actually need:
 *
 *   1. X-Twilio-Signature validation (HMAC-SHA1 over URL + sorted POST params,
 *      constant-time compare) so forged "delivered" callbacks cannot fake proof.
 *   2. Out-of-order tolerance: Twilio does not guarantee callback ordering; a late
 *      "sent" after "delivered" must never regress state or re-time the message.
 *   3. Idempotency: duplicate callbacks (Twilio retries) are counted once.
 *   4. Terminal failure capture (undelivered/failed + ErrorCode, e.g. 30034 A2P
 *      unregistered, 30032 toll-free unverified) — failures are never silently
 *      dropped from the latency proof.
 *   5. Bounded memory + timeout sweep: in-flight entries are capped and messages
 *      with no terminal status past the timeout are recorded as TIMEOUT (fail).
 *
 * ZERO SPEND: this module performs NO network I/O and never imports an HTTP
 * client or the Twilio SDK. It only consumes callback payloads the server
 * already receives. Nothing here sends an SMS.
 */
const crypto = require('crypto');

const DEFAULT_BUDGET_MS = 5000;
const DEFAULT_TIMEOUT_MS = 120000;
const DEFAULT_MAX_INFLIGHT = 5000;

// Twilio message lifecycle rank. Terminal statuses share the top rank so a
// terminal state can never be overwritten by another non-identical status.
const STATUS_RANK = {
  accepted: 0, scheduled: 0, queued: 1, sending: 2, sent: 3,
  delivered: 9, undelivered: 9, failed: 9, canceled: 9, read: 9,
};
const TERMINAL = new Set(['delivered', 'undelivered', 'failed', 'canceled', 'read']);
const SUCCESS = new Set(['delivered', 'read']);
const SID_RE = /^(SM|MM)[0-9a-fA-F]{32}$/;

/**
 * Compute the Twilio request signature (documented algorithm):
 * base64(HMAC-SHA1(authToken, url + concat(sorted(key)+value)))
 */
function computeTwilioSignature(authToken, url, params) {
  if (!authToken || typeof authToken !== 'string') throw new Error('authToken required');
  if (!url || typeof url !== 'string') throw new Error('url required');
  const p = params || {};
  const data = Object.keys(p).sort().reduce((acc, k) => {
    const v = p[k];
    if (Array.isArray(v)) return acc + v.map((x) => k + String(x)).join('');
    return acc + k + (v === undefined || v === null ? '' : String(v));
  }, url);
  return crypto.createHmac('sha1', authToken).update(Buffer.from(data, 'utf8')).digest('base64');
}

function validateTwilioSignature(authToken, url, params, signature) {
  if (!signature || typeof signature !== 'string') return false;
  let expected;
  try { expected = computeTwilioSignature(authToken, url, params); } catch (_) { return false; }
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

class SmsDeliveryLatencyTracker {
  constructor(opts = {}) {
    this.budgetMs = Number.isFinite(opts.budgetMs) ? opts.budgetMs : DEFAULT_BUDGET_MS;
    this.timeoutMs = Number.isFinite(opts.timeoutMs) ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;
    this.maxInflight = Number.isFinite(opts.maxInflight) ? opts.maxInflight : DEFAULT_MAX_INFLIGHT;
    this.authToken = opts.authToken || null; // when set, callbacks MUST be signed
    this.now = typeof opts.now === 'function' ? opts.now : () => Date.now();
    this.inflight = new Map(); // sid -> { sentAt, status }
    this.results = [];         // { sid, outcome, latencyMs, status, errorCode }
    this.stats = { duplicates: 0, outOfOrder: 0, rejectedSignature: 0, unknownSid: 0, evicted: 0, invalid: 0 };
  }

  /** Call immediately after the Twilio create() API returns a sid. */
  recordSend(sid, sentAtMs) {
    if (typeof sid !== 'string' || !SID_RE.test(sid)) {
      this.stats.invalid++;
      return { ok: false, reason: 'invalid_sid' };
    }
    if (this.inflight.has(sid) || this.results.some((r) => r.sid === sid)) {
      this.stats.duplicates++;
      return { ok: false, reason: 'duplicate_send' };
    }
    if (this.inflight.size >= this.maxInflight) {
      // Evict the oldest in-flight entry as a TIMEOUT so memory stays bounded
      // and the eviction is still visible in the proof (never silently lost).
      const [oldSid, old] = this.inflight.entries().next().value;
      this.inflight.delete(oldSid);
      this.results.push({ sid: oldSid, outcome: 'TIMEOUT', latencyMs: null, status: old.status, errorCode: null });
      this.stats.evicted++;
    }
    const t = Number.isFinite(sentAtMs) ? sentAtMs : this.now();
    this.inflight.set(sid, { sentAt: t, status: 'queued' });
    return { ok: true };
  }

  /**
   * Ingest a Twilio StatusCallback. `params` is the POST body
   * (MessageSid, MessageStatus, ErrorCode). `meta` = { url, signature, receivedAtMs }.
   */
  handleStatusCallback(params, meta = {}) {
    const p = params || {};
    if (this.authToken && !validateTwilioSignature(this.authToken, meta.url, p, meta.signature)) {
      this.stats.rejectedSignature++;
      return { ok: false, httpStatus: 403, reason: 'bad_signature' };
    }
    const sid = p.MessageSid || p.SmsSid;
    const status = String(p.MessageStatus || p.SmsStatus || '').toLowerCase();
    if (!sid || !SID_RE.test(sid) || !(status in STATUS_RANK)) {
      this.stats.invalid++;
      return { ok: false, httpStatus: 400, reason: 'invalid_payload' };
    }
    const entry = this.inflight.get(sid);
    if (!entry) {
      if (this.results.some((r) => r.sid === sid)) {
        this.stats.duplicates++;
        return { ok: true, httpStatus: 200, reason: 'already_terminal' };
      }
      this.stats.unknownSid++;
      // 200 so Twilio does not retry-storm us for a message we never tracked.
      return { ok: true, httpStatus: 200, reason: 'unknown_sid' };
    }
    const curRank = STATUS_RANK[entry.status];
    const newRank = STATUS_RANK[status];
    if (status === entry.status) {
      this.stats.duplicates++;
      return { ok: true, httpStatus: 200, reason: 'duplicate' };
    }
    if (newRank < curRank) {
      this.stats.outOfOrder++;
      return { ok: true, httpStatus: 200, reason: 'out_of_order_ignored' };
    }
    entry.status = status;
    if (TERMINAL.has(status)) {
      const receivedAt = Number.isFinite(meta.receivedAtMs) ? meta.receivedAtMs : this.now();
      const latencyMs = Math.max(0, receivedAt - entry.sentAt);
      const success = SUCCESS.has(status);
      const errorCode = p.ErrorCode ? Number(p.ErrorCode) : null;
      this.inflight.delete(sid);
      this.results.push({
        sid,
        outcome: success ? (latencyMs <= this.budgetMs ? 'DELIVERED_IN_BUDGET' : 'DELIVERED_OVER_BUDGET') : 'FAILED',
        latencyMs: success ? latencyMs : null,
        status,
        errorCode,
      });
    }
    return { ok: true, httpStatus: 200, reason: 'applied' };
  }

  /** Mark in-flight messages older than timeoutMs as TIMEOUT. */
  sweep(nowMs) {
    const now = Number.isFinite(nowMs) ? nowMs : this.now();
    let swept = 0;
    for (const [sid, e] of this.inflight) {
      if (now - e.sentAt > this.timeoutMs) {
        this.inflight.delete(sid);
        this.results.push({ sid, outcome: 'TIMEOUT', latencyMs: null, status: e.status, errorCode: null });
        swept++;
      }
    }
    return swept;
  }

  /** Latency proof: PASS only if every finished message delivered within budget. */
  report() {
    const lat = this.results.filter((r) => r.latencyMs !== null).map((r) => r.latencyMs).sort((a, b) => a - b);
    const count = (o) => this.results.filter((r) => r.outcome === o).length;
    const inBudget = count('DELIVERED_IN_BUDGET');
    const overBudget = count('DELIVERED_OVER_BUDGET');
    const failed = count('FAILED');
    const timeouts = count('TIMEOUT');
    const total = this.results.length;
    const p95 = percentile(lat, 95);
    const pass = total > 0 && overBudget === 0 && failed === 0 && timeouts === 0 && p95 !== null && p95 <= this.budgetMs;
    return {
      budgetMs: this.budgetMs,
      total, inBudget, overBudget, failed, timeouts,
      pending: this.inflight.size,
      p50Ms: percentile(lat, 50), p95Ms: p95, maxMs: lat.length ? lat[lat.length - 1] : null,
      failureCodes: this.results.filter((r) => r.errorCode).map((r) => r.errorCode),
      stats: { ...this.stats },
      verdict: pass ? 'PASS' : (total === 0 ? 'NO_DATA' : 'FAIL'),
    };
  }
}

module.exports = {
  SmsDeliveryLatencyTracker,
  computeTwilioSignature,
  validateTwilioSignature,
  DEFAULT_BUDGET_MS,
};
