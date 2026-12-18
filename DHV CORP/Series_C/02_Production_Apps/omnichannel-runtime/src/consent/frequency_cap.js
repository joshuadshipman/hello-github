'use strict';

const { OmniError, ERROR_CODES } = require('../contracts/errors');

const DAY_MS = 24 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * DAY_MS;

const PURPOSES = Object.freeze({
  MARKETING: 'MARKETING',
  TRANSACTIONAL: 'TRANSACTIONAL'
});

/**
 * Rolling caps per purpose. Replies to an inbound message are exempt from every cap.
 * `windows` lists each rolling window (in ms) and the maximum non-reply sends allowed inside it.
 */
const CAPS = Object.freeze({
  [PURPOSES.MARKETING]: Object.freeze([
    Object.freeze({ windowMs: DAY_MS, max: 1 }),
    Object.freeze({ windowMs: THIRTY_DAYS_MS, max: 4 })
  ]),
  [PURPOSES.TRANSACTIONAL]: Object.freeze([
    Object.freeze({ windowMs: DAY_MS, max: 6 })
  ])
});

/**
 * Returns true when a `message.sent` event counts toward caps: it has a string
 * provider_message_ref, a valid recorded_at timestamp, and is not a reply.
 * @param {Record<string, any>} evt
 * @returns {number | null} epoch ms when the event counts, otherwise null
 */
function countableTimestamp(evt) {
  if (!evt || typeof evt !== 'object') return null;
  if (evt.type !== 'message.sent') return null;
  if (typeof evt.provider_message_ref !== 'string') return null;
  if (typeof evt.reply_to_event_id === 'string' && evt.reply_to_event_id.length > 0) return null;
  const ms = Date.parse(evt.recorded_at);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Creates a sender gate that denies an SMS with RATE_LIMITED once the recipient has reached
 * the rolling cap for the message purpose.
 *
 * The events port is `{ listEvents(tenantId) => Event[] | Promise<Event[]> }`. Counted events are
 * `message.sent` events carrying `recipient`, `purpose`, `provider_message_ref` (string), `recorded_at`
 * (ISO-8601) and, for replies, `reply_to_event_id`.
 *
 * @param {{ events: { listEvents: (tenantId: string) => Promise<Record<string, any>[]> | Record<string, any>[] }, clock: { now: () => Date } }} deps
 */
function createFrequencyCapGate({ events, clock }) {
  if (!events || typeof events.listEvents !== 'function') {
    throw new OmniError(ERROR_CODES.CONFIG_MISSING, 'frequency cap gate requires events.listEvents');
  }
  if (!clock || typeof clock.now !== 'function') {
    throw new OmniError(ERROR_CODES.CONFIG_MISSING, 'frequency cap gate requires clock.now');
  }

  /**
   * @param {{ tenantId: string, recipient: string, purpose: string, replyToEventId?: string | null }} input
   * @returns {Promise<{ decision: 'ALLOW' } | { decision: 'DENY', code: string, reason: string }>}
   */
  async function check({ tenantId, recipient, purpose, replyToEventId }) {
    if (typeof tenantId !== 'string' || tenantId.length === 0) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'tenantId is required');
    }
    if (typeof recipient !== 'string' || recipient.length === 0) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'recipient is required');
    }
    if (!Object.prototype.hasOwnProperty.call(CAPS, purpose)) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, `unknown purpose: ${purpose}`);
    }

    if (typeof replyToEventId === 'string' && replyToEventId.length > 0) {
      return { decision: 'ALLOW' };
    }

    const nowMs = clock.now().getTime();
    const all = await events.listEvents(tenantId);
    const timestamps = [];

    for (const evt of Array.isArray(all) ? all : []) {
      if (evt.tenant_id !== undefined && evt.tenant_id !== tenantId) continue;
      if (evt.recipient !== recipient || evt.purpose !== purpose) continue;
      const ms = countableTimestamp(evt);
      if (ms !== null) timestamps.push(ms);
    }

    for (const cap of CAPS[purpose]) {
      const windowStart = nowMs - cap.windowMs;
      const inWindow = timestamps.filter((ms) => ms > windowStart && ms <= nowMs).length;
      if (inWindow >= cap.max) {
        return {
          decision: 'DENY',
          code: ERROR_CODES.RATE_LIMITED,
          reason: `${purpose}_CAP_REACHED: ${inWindow}/${cap.max} in ${cap.windowMs / DAY_MS} day window`
        };
      }
    }

    return { decision: 'ALLOW' };
  }

  return Object.freeze({ check });
}

module.exports = {
  createFrequencyCapGate,
  CAPS,
  PURPOSES
};