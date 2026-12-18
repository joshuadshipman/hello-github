'use strict';

/**
 * Recipient-Local Quiet Hours Sender Gate (OMNI-SMS-016)
 *
 * Implements outbound message deferral during recipient-local quiet hours by wrapping
 * an injected quiet-hours module.
 *
 * Operational Rules:
 * 1. Transactional Reply Window Exception:
 *    - A TRANSACTIONAL reply to an inbound message received within the last 15 minutes
 *      (<= 15 minutes) is ALLOWED immediately without calling canSend.
 *    - At 16 minutes (> 15 minutes), canSend is called.
 * 2. Everything Else Checked Against Recipient Quiet Hours:
 *    - Every call to canSend uses kind: 'marketing' and the recipient phone number in 'to'.
 *    - No tenant, tz, or window property is passed.
 *    - If open: returns { decision: 'ALLOW', status: 'ALLOW' }.
 *    - If quiet hours: returns { decision: 'DEFER', status: 'DEFER', until, deferSeconds, reason }.
 *
 * Clean-Room Invariants:
 * - Zero ambient environment access.
 * - Zero terminal logging.
 * - Zero cross-package imports (pure dependency injection).
 */

const { OmniError, ERROR_CODES } = require('../contracts/errors');

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

/**
 * Normalizes input timestamp (Date, epoch ms, or ISO string) to epoch milliseconds.
 *
 * @param {any} val
 * @returns {number | null}
 */
function parseTimestampMs(val) {
  if (val === undefined || val === null) return null;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim().length > 0) {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

/**
 * Creates a quiet hours sender gate wrapping an injected quiet-hours module.
 *
 * @param {object} deps
 * @param {object} deps.quietHours - Injected quiet-hours provider exporting canSend
 * @param {object} [deps.clock] - Optional clock port with now()
 * @returns {Function} Gate function usable with SmsSender or standalone
 */
function createQuietHoursGate(deps = {}) {
  const quietHours = deps.quietHours;
  if (!quietHours || typeof quietHours.canSend !== 'function') {
    throw new OmniError(
      ERROR_CODES.CONFIG_MISSING,
      'createQuietHoursGate requires injected quietHours module with canSend function'
    );
  }

  const defaultClock = deps.clock;

  /**
   * Evaluates whether a message can be sent now or must be deferred.
   *
   * @param {string|object} arg1 - Tenant ID or params object
   * @param {object} [arg2] - Params object when tenant ID is passed first
   * @returns {Promise<{ decision: 'ALLOW'|'DEFER', status: 'ALLOW'|'DEFER', until?: string|null, deferSeconds?: number, reason?: string }>}
   */
  async function gate(arg1, arg2) {
    let params;
    if (typeof arg1 === 'string' && arg2 && typeof arg2 === 'object') {
      params = { ...arg2, tenantId: arg1 };
    } else if (arg1 && typeof arg1 === 'object') {
      params = arg1;
    } else {
      params = {};
    }

    const rawTo = params.to || params.recipient;
    const to = typeof rawTo === 'object' && rawTo !== null
      ? (rawTo.value || rawTo.identifier || rawTo.phone)
      : rawTo;

    const purpose = params.purpose ? String(params.purpose).trim().toUpperCase() : 'MARKETING';

    // Resolve current time
    let nowVal = params.now;
    if (nowVal === undefined && defaultClock && typeof defaultClock.now === 'function') {
      nowVal = defaultClock.now();
    }
    const currentMs = parseTimestampMs(nowVal) ?? Date.now();
    const currentDate = new Date(currentMs);

    // Resolve inbound reply timestamp if present
    const rawReplyAt = params.replyToInboundAt ?? params.reply_to_inbound_at ?? params.replyToEventTimestamp;
    const replyAtMs = parseTimestampMs(rawReplyAt);

    // Rule 1: A TRANSACTIONAL reply to an inbound message received within the last 15 minutes is allowed immediately
    if (purpose === 'TRANSACTIONAL' && replyAtMs !== null) {
      const elapsedMs = currentMs - replyAtMs;
      if (elapsedMs >= 0 && elapsedMs <= FIFTEEN_MINUTES_MS) {
        return {
          decision: 'ALLOW',
          status: 'ALLOW'
        };
      }
    }

    // Rule 2: Everything else is checked against recipient quiet hours via canSend
    // Cross-system seam: a missing recipient must never reach the downstream
    // quiet-hours provider as part of the webhook-style canSend payload --
    // fail closed instead of forwarding a malformed contract across the boundary.
    if (!to) {
      return {
        decision: 'DEFER',
        status: 'DEFER',
        until: null,
        deferSeconds: 0,
        reason: 'MISSING_RECIPIENT'
      };
    }

    const canSendOpts = {
      kind: 'marketing',
      to,
      now: currentDate
    };

    // Cross-system seam: canSend is an out-of-process call to the quiet-hours
    // provider. A thrown/rejected call (timeout, provider outage, bad handoff)
    // must not propagate as an uncaught exception into the caller's send
    // workflow -- fail closed to DEFER so consent is never silently bypassed.
    let res;
    try {
      res = await quietHours.canSend(canSendOpts);
    } catch (err) {
      return {
        decision: 'DEFER',
        status: 'DEFER',
        until: null,
        deferSeconds: 0,
        reason: 'PROVIDER_ERROR'
      };
    }

    const isOk = typeof res === 'boolean' ? res : (res && res.ok === true);
    if (isOk) {
      return {
        decision: 'ALLOW',
        status: 'ALLOW'
      };
    }

    const until = (res && (res.nextOpenAt || res.until)) || null;
    const deferSeconds = (res && res.deferSeconds) || 0;
    const reason = (res && res.reason) || 'QUIET_HOURS';

    return {
      decision: 'DEFER',
      status: 'DEFER',
      until,
      deferSeconds,
      reason
    };
  }

  gate.gate = gate;
  gate.check = gate;

  return gate;
}

module.exports = {
  createQuietHoursGate,
  FIFTEEN_MINUTES_MS
};
