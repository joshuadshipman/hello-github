// R15 Agent Workforce Control Plane — sequenced event log backing
// GET /api/events/stream (SSE, Last-Event-ID resume) and
// GET /api/workforce/snapshot (gap reconciliation).
'use strict';

const DEFAULT_MAX_BUFFER = 1000;

// Keys that, if copied via plain assignment (`target[key] = value`), invoke
// accessor setters inherited from Object.prototype instead of creating an
// own data property — letting an adversarial event payload (e.g. parsed
// from untrusted JSON) rewrite a single record's own prototype chain.
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// Revenue-grade providers this stream is allowed to carry dispatch/checkout
// events for. Anything else fails loudly rather than animating a payment or
// SMS/call dispatch edge for a provider nothing downstream was built for.
const CHECKOUT_PROVIDERS = new Set(['stripe', 'gumroad']);
const DISPATCH_PROVIDERS = new Set(['twilio']);

// A caller-supplied maxBuffer must be a positive finite integer, or callers
// mid-conversation (e.g. a digit-correction retry loop passing NaN/0/-1
// after a malformed reconnect) could wedge the buffer at length 0.
function normalizeMaxBuffer(value) {
  if (Number.isFinite(value) && value > 0) return Math.floor(value);
  return DEFAULT_MAX_BUFFER;
}

function createStream(opts) {
  const maxBuffer = normalizeMaxBuffer(opts && opts.maxBuffer);
  return { seq: 0, buffer: [], maxBuffer };
}

// handoff.v1 is the cross-service webhook contract that other systems
// (dispatch, billing, Second Brain sync) rely on to animate a handoff edge
// (see graph_edges.js:isHandoffEvent). A malformed payload must fail loudly
// here, not be silently absorbed into the log and then just never animate
// downstream — that would strand a cross-system handoff with no error signal.
function isHandoffPayloadValid(event) {
  return typeof event.correlation_id === 'string' && !!event.correlation_id.trim()
    && typeof event.from_agent === 'string' && !!event.from_agent.trim()
    && typeof event.to_agent === 'string' && !!event.to_agent.trim();
}

// checkout.v1 is the revenue webhook contract fed by Stripe/Gumroad checkout
// callbacks. A malformed amount/provider must never reach the buffer: a
// silently-absorbed bad checkout event would strand a paid conversion with
// no error signal for billing reconciliation to catch.
function isCheckoutPayloadValid(event) {
  return typeof event.correlation_id === 'string' && !!event.correlation_id.trim()
    && CHECKOUT_PROVIDERS.has(event.provider)
    && Number.isInteger(event.amount_cents) && event.amount_cents > 0
    && typeof event.currency === 'string' && /^[a-z]{3}$/i.test(event.currency);
}

// dispatch.v1 is the outbound-contact contract fed by Twilio SMS/call
// dispatch callbacks. A malformed target number must never reach the
// buffer: it would strand an outbound revenue-recovery touch (e.g. an
// abandoned-cart SMS) with no error signal.
function isDispatchPayloadValid(event) {
  return typeof event.correlation_id === 'string' && !!event.correlation_id.trim()
    && DISPATCH_PROVIDERS.has(event.provider)
    && typeof event.to_number === 'string' && /^\+[1-9]\d{6,14}$/.test(event.to_number);
}

const PAYLOAD_VALIDATORS = {
  'handoff.v1': { check: isHandoffPayloadValid, error: 'handoff_payload_invalid' },
  'checkout.v1': { check: isCheckoutPayloadValid, error: 'checkout_payload_invalid' },
  'dispatch.v1': { check: isDispatchPayloadValid, error: 'dispatch_payload_invalid' },
};

// Copies an event's own enumerable keys onto a fresh plain object without
// ever performing a `target[key] = value` assignment for a dangerous key
// name (__proto__/constructor/prototype). Using defineProperty instead of
// assignment means even a hostile key is stored as an inert own property —
// it can never redirect this record's prototype chain.
function safeCloneEvent(event, extra) {
  const record = {};
  for (const key of Object.keys(event)) {
    if (UNSAFE_KEYS.has(key)) continue;
    Object.defineProperty(record, key, { value: event[key], enumerable: true, writable: true, configurable: true });
  }
  for (const key of Object.keys(extra)) {
    Object.defineProperty(record, key, { value: extra[key], enumerable: true, writable: true, configurable: true });
  }
  return record;
}

// Freezing only the top-level record still leaves nested objects (e.g. a
// `metadata` payload) as shared mutable references with the caller — an
// adversarial multi-turn consumer could mutate `event.metadata.foo` after
// append and silently corrupt what every other subscriber reads. Freeze one
// level deep into any plain-object/array fields so the stored record is
// fully immutable, while leaving non-plain values (dates, class instances)
// untouched since deep-freezing those could break their own invariants.
function isPlainObjectOrArray(v) {
  if (v === null || typeof v !== 'object') return false;
  if (Array.isArray(v)) return true;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
function deepFreezeShallow(record) {
  for (const key of Object.keys(record)) {
    const v = record[key];
    if (isPlainObjectOrArray(v) && !Object.isFrozen(v)) Object.freeze(v);
  }
  return Object.freeze(record);
}

// Every emitted event gets a monotonic seq (used for resume) and must carry
// its own event_id (used for client-side dedup independent of transport retries).
function appendEvent(stream, event) {
  if (!event || typeof event !== 'object' || typeof event.event_id !== 'string' || !event.event_id.trim()) {
    throw new Error('event_id_required');
  }
  const validator = PAYLOAD_VALIDATORS[event.type];
  if (validator && !validator.check(event)) {
    throw new Error(validator.error);
  }
  stream.seq += 1;
  // Clone+freeze the stored record: a buggy/adversarial multi-turn consumer
  // that "corrects" a digit on an already-emitted event object (or its
  // nested fields) in place must not be able to corrupt what every other
  // subscriber reads from the buffer, and a hostile __proto__ key in the
  // payload must not be able to redirect this record's prototype chain.
  const record = deepFreezeShallow(safeCloneEvent(event, { seq: stream.seq }));
  stream.buffer.push(record);
  if (stream.buffer.length > stream.maxBuffer) {
    stream.buffer.shift();
  }
  return record;
}

// Resume support for GET /api/events/stream?Last-Event-ID=<seq>.
// Returns { events, gap } — gap=true means the requested seq fell outside
// the retained buffer and the caller MUST fall back to /workforce/snapshot.
function getEventsSince(stream, lastEventSeq) {
  const parsed = Number(lastEventSeq);
  // Reconnects can send a garbled Last-Event-ID (NaN, negative, fractional)
  // after an interrupted/noisy transport; treat anything invalid as "no
  // resume point" rather than letting it silently widen or invert the filter.
  const since = Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  const oldestRetained = stream.buffer.length ? stream.buffer[0].seq : stream.seq + 1;
  // Gap iff the event immediately after "since" has already been evicted.
  const gap = since > 0 && (since + 1) < oldestRetained;
  const events = stream.buffer.filter((e) => e.seq > since);
  return { events, gap, currentSeq: stream.seq };
}

// Client-side dedup by event_id, independent of seq, so an at-least-once
// delivery (e.g. reconnect replaying overlap) never double-applies an event.
function dedupeEvents(seenIds, events) {
  const fresh = [];
  for (const e of events) {
    if (seenIds.has(e.event_id)) continue;
    seenIds.add(e.event_id);
    fresh.push(e);
  }
  return fresh;
}

// GET /api/workforce/snapshot — full current-state reconciliation for a
// client that cannot cheaply resume (missing Last-Event-ID, or a gap).
function getSnapshot(stream) {
  return {
    as_of_seq: stream.seq,
    events: stream.buffer.slice(),
  };
}

module.exports = {
  createStream,
  appendEvent,
  getEventsSince,
  dedupeEvents,
  getSnapshot,
  isHandoffPayloadValid,
  isCheckoutPayloadValid,
  isDispatchPayloadValid,
};
