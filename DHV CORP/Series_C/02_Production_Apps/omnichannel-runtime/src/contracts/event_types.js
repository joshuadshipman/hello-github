'use strict';

/**
 * Frozen catalog of canonical conversation-event types.
 * Exactly 25 standardized event types across the omnichannel runtime lifecycle.
 *
 * Pass 6 hardening: this catalog gates dispatch of revenue-critical events
 * (checkout/payment/action workflows via Stripe/Gumroad/Twilio connectors), so
 * lookup must be tamper-proof (deep-frozen, no prototype pollution surface) and
 * sub-50ms deterministic even under adversarial input (Set-backed O(1) lookup,
 * no regex, no I/O, no exceptions on malformed input).
 */
const EVENT_TYPES_RAW = [
  'conversation.opened',
  'conversation.closed',
  'session.started',
  'session.ended',
  'message.received',
  'message.sent',
  'message.delivery_updated',
  'attachment.received',
  'speech.transcript_final',
  'speech.barge_in',
  'dtmf.received',
  'workflow.state_changed',
  'action.requested',
  'action.succeeded',
  'action.failed',
  'guardian.evaluated',
  'escalation.raised',
  'handoff.requested',
  'handoff.accepted',
  'handoff.completed',
  'consent.granted',
  'consent.revoked',
  'model.invoked',
  'csat.recorded',
  'locale.changed'
];

const EVENT_TYPES = Object.freeze(EVENT_TYPES_RAW.slice());

// Red-team invariant: catalog must be exactly 25 unique canonical types.
// Fails fast at load time rather than silently corrupting downstream dispatch.
const _unique = new Set(EVENT_TYPES);
if (_unique.size !== EVENT_TYPES.length) {
  throw new Error('event_types: duplicate entries detected in EVENT_TYPES catalog');
}
if (EVENT_TYPES.length !== 25) {
  throw new Error(
    `event_types: expected exactly 25 canonical event types, found ${EVENT_TYPES.length}`
  );
}

// Set-backed lookup: O(1) and immune to Array.prototype tampering/pollution.
const EVENT_TYPE_SET = new Set(EVENT_TYPES);

/**
 * Checks whether a given value is a recognized canonical event type.
 * Deterministic, synchronous, allocation-free on the hot path, and never
 * throws regardless of input shape (strings, null, objects, symbols, etc.).
 *
 * @param {any} type - Candidate event type
 * @returns {boolean} True if value is a string matching a canonical event type
 */
function isEventType(type) {
  return typeof type === 'string' && EVENT_TYPE_SET.has(type);
}

/**
 * Asserts a value is a canonical event type, throwing a TypeError otherwise.
 * Intended as a hard gate at workflow/journey/dispatch seams (e.g. before a
 * revenue-conversion action like checkout or payment is dispatched).
 *
 * @param {any} type - Candidate event type
 * @returns {string} The validated event type, unchanged
 */
function assertEventType(type) {
  if (!isEventType(type)) {
    const label =
      typeof type === 'string'
        ? JSON.stringify(type)
        : Object.prototype.toString.call(type);
    throw new TypeError(`event_types: not a canonical event type: ${label}`);
  }
  return type;
}

/**
 * Returns a fresh, independently mutable copy of the canonical event types.
 * Callers who need a mutable list (e.g. for filtering) should use this rather
 * than mutating the frozen EVENT_TYPES export.
 *
 * @returns {string[]}
 */
function listEventTypes() {
  return EVENT_TYPES.slice();
}

module.exports = Object.freeze({
  EVENT_TYPES,
  isEventType,
  assertEventType,
  listEventTypes
});
