'use strict';
/**
 * callback_demo_guard.js - GL-SEC-03: Callback Demo Abuse Protection
 * (rate limit + number verification) for the "call me back" voice demo.
 *
 * Every outbound demo callback costs telephony minutes, so the request path must
 * refuse toll-fraud / IRSF patterns BEFORE any dialer is touched:
 *   1. Strict E.164 parse; only allow-listed country codes (default +1 NANP).
 *   2. Block premium / toll-free / N11 / 555 fictional ranges (no callbacks to 900, 976, 8xx...).
 *   3. Sliding-window rate limits per client IP, per destination number, and a global daily cap.
 *   4. Number ownership verification: a 6-digit OTP (stored only as HMAC hash, TTL,
 *      max attempts, timing-safe compare) must be confirmed before a callback is authorized.
 *
 * Pure in-memory, dependency-free, no network calls. The OTP delivery channel is injected
 * (sendOtp) so this module itself never sends anything outbound.
 */
const crypto = require('crypto');

const DEFAULTS = {
  allowedCountryCodes: ['1'],
  ipLimit: { max: 3, windowMs: 60 * 60 * 1000 },
  numberLimit: { max: 2, windowMs: 24 * 60 * 60 * 1000 },
  globalDailyMax: 200,
  otpTtlMs: 5 * 60 * 1000,
  otpMaxAttempts: 3,
  verifiedTtlMs: 10 * 60 * 1000
};

// Pass-02 journey SLA: voice/webchat intake -> SMS link handoff must be issued
// synchronously (no queued/delayed dispatch) so the caller/buyer sees the link in <5s.
const SMS_HANDOFF_SLA_MS = 5000;

// NANP area codes / exchanges that must never receive a demo callback.
const BLOCKED_NANP_AREA = new Set(['900', '976', '800', '833', '844', '855', '866', '877', '888', '500', '700', '555']);

function parseE164(raw, allowedCountryCodes) {
  if (typeof raw !== 'string') return { ok: false, error: 'ERR_NUMBER_INVALID' };
  const cleaned = raw.replace(/[\s().-]/g, '');
  if (!/^\+[1-9]\d{7,14}$/.test(cleaned)) return { ok: false, error: 'ERR_NUMBER_INVALID' };
  const digits = cleaned.slice(1);
  const cc = allowedCountryCodes.find((c) => digits.startsWith(c));
  if (!cc) return { ok: false, error: 'ERR_COUNTRY_NOT_ALLOWED' };
  if (cc === '1') {
    if (digits.length !== 11) return { ok: false, error: 'ERR_NUMBER_INVALID' };
    const area = digits.slice(1, 4);
    const exch = digits.slice(4, 7);
    if (!/^[2-9]\d\d$/.test(area) || !/^[2-9]\d\d$/.test(exch)) return { ok: false, error: 'ERR_NUMBER_INVALID' };
    if (BLOCKED_NANP_AREA.has(area) || /^[2-9]11$/.test(area) || /^[2-9]11$/.test(exch) || exch === '555') {
      return { ok: false, error: 'ERR_NUMBER_BLOCKED_RANGE' };
    }
  }
  return { ok: true, e164: '+' + digits };
}

class SlidingWindow {
  constructor(max, windowMs) { this.max = max; this.windowMs = windowMs; this.hits = new Map(); }
  _prune(key, now) {
    const arr = (this.hits.get(key) || []).filter((t) => now - t < this.windowMs);
    if (arr.length) this.hits.set(key, arr); else this.hits.delete(key);
    return arr;
  }
  check(key, now) {
    const arr = this._prune(key, now);
    if (arr.length >= this.max) return { ok: false, retryAfterMs: this.windowMs - (now - arr[0]) };
    return { ok: true };
  }
  hit(key, now) { const arr = this._prune(key, now); arr.push(now); this.hits.set(key, arr); }
}

function createCallbackDemoGuard(opts = {}) {
  const cfg = Object.assign({}, DEFAULTS, opts);
  const now = typeof cfg.now === 'function' ? cfg.now : () => Date.now();
  const secret = cfg.secret || crypto.randomBytes(32);
  const sendOtp = typeof cfg.sendOtp === 'function' ? cfg.sendOtp : () => {};
  const ipWin = new SlidingWindow(cfg.ipLimit.max, cfg.ipLimit.windowMs);
  const numWin = new SlidingWindow(cfg.numberLimit.max, cfg.numberLimit.windowMs);
  const globalWin = new SlidingWindow(cfg.globalDailyMax, 24 * 60 * 60 * 1000);
  const pending = new Map();   // e164 -> { hash, expires, attempts, ip }
  const verified = new Map();  // e164 -> expires

  const hashOtp = (e164, code) => crypto.createHmac('sha256', secret).update(e164 + ':' + code).digest();

  /** Step 1: client asks for a callback; validate + rate limit, then issue OTP. */
  function requestCallback({ phone, ip }) {
    const t = now();
    const parsed = parseE164(phone, cfg.allowedCountryCodes);
    if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };
    const e164 = parsed.e164;
    const ipKey = String(ip || 'unknown');
    for (const [win, key, err] of [[globalWin, '*', 'ERR_GLOBAL_DAILY_CAP'], [ipWin, ipKey, 'ERR_RATE_LIMIT_IP'], [numWin, e164, 'ERR_RATE_LIMIT_NUMBER']]) {
      const r = win.check(key, t);
      if (!r.ok) return { ok: false, status: 429, error: err, retryAfterMs: r.retryAfterMs };
    }
    ipWin.hit(ipKey, t);
    numWin.hit(e164, t);
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    pending.set(e164, { hash: hashOtp(e164, code), expires: t + cfg.otpTtlMs, attempts: 0, ip: ipKey, issuedAt: t });
    // sendOtp is invoked synchronously, in-line with the request: the SMS link handoff
    // never waits on a queue/retry loop, which is what keeps it inside the <5s SLA.
    sendOtp(e164, code);
    const handoffMs = now() - t;
    return { ok: true, status: 202, e164, verificationRequired: true, handoffMs, withinHandoffSla: handoffMs < SMS_HANDOFF_SLA_MS };
  }

  /**
   * Safe, read-only seam for other journey-stage files (webchat/voice intake router,
   * dispatch-ticket / preliminary-ACORD generator, Stripe-Gumroad fulfillment) to check
   * where a caller/buyer is in the callback journey WITHOUT reaching into the guard's
   * internal pending/verified maps (which hold OTP hashes + requester IPs).
   */
  function getJourneyStatus(phone) {
    const parsed = parseE164(phone, cfg.allowedCountryCodes);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    const e164 = parsed.e164;
    const t = now();
    const v = verified.get(e164);
    if (v && t <= v) return { ok: true, e164, stage: 'verified' };
    const p = pending.get(e164);
    if (p && t <= p.expires) return { ok: true, e164, stage: 'pending_otp' };
    return { ok: true, e164, stage: 'none' };
  }

  /** Step 2: client submits the OTP; on success the number is verified for a short window. */
  function verifyNumber({ phone, code }) {
    const t = now();
    const parsed = parseE164(phone, cfg.allowedCountryCodes);
    if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };
    const e164 = parsed.e164;
    const p = pending.get(e164);
    if (!p) return { ok: false, status: 404, error: 'ERR_NO_PENDING_VERIFICATION' };
    if (t > p.expires) { pending.delete(e164); return { ok: false, status: 410, error: 'ERR_OTP_EXPIRED' }; }
    if (p.attempts >= cfg.otpMaxAttempts) { pending.delete(e164); return { ok: false, status: 429, error: 'ERR_OTP_ATTEMPTS_EXCEEDED' }; }
    p.attempts += 1;
    const good = typeof code === 'string' && /^\d{6}$/.test(code) && crypto.timingSafeEqual(hashOtp(e164, code), p.hash);
    if (!good) {
      if (p.attempts >= cfg.otpMaxAttempts) pending.delete(e164);
      return { ok: false, status: 401, error: 'ERR_OTP_INVALID', attemptsLeft: Math.max(0, cfg.otpMaxAttempts - p.attempts) };
    }
    pending.delete(e164);
    verified.set(e164, t + cfg.verifiedTtlMs);
    return { ok: true, status: 200, e164, verified: true };
  }

  /** Step 3: dialer gate. Single-use: a verified number authorizes exactly one callback. */
  function authorizeDial({ phone }) {
    const t = now();
    const parsed = parseE164(phone, cfg.allowedCountryCodes);
    if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };
    const exp = verified.get(parsed.e164);
    if (!exp || t > exp) { verified.delete(parsed.e164); return { ok: false, status: 403, error: 'ERR_NUMBER_NOT_VERIFIED' }; }
    const g = globalWin.check('*', t);
    if (!g.ok) return { ok: false, status: 429, error: 'ERR_GLOBAL_DAILY_CAP', retryAfterMs: g.retryAfterMs };
    verified.delete(parsed.e164);
    globalWin.hit('*', t);
    return { ok: true, status: 200, e164: parsed.e164, authorized: true };
  }

  return { requestCallback, verifyNumber, authorizeDial, getJourneyStatus, _state: { pending, verified } };
}

module.exports = { createCallbackDemoGuard, parseE164, BLOCKED_NANP_AREA, DEFAULTS, SMS_HANDOFF_SLA_MS };
