'use strict';
/**
 * stripe_signature.js
 * ======================
 * Manual Stripe webhook signature verification (no "stripe" npm package
 * required — zero new dependencies). Implements the documented v1 scheme:
 *   signed_payload = `${timestamp}.${rawBody}`
 *   expected_sig   = HMAC-SHA256(signed_payload, webhookSecret) hex digest
 * A request is valid if any `v1=` signature in the header matches the
 * expected signature and the timestamp is within the tolerance window.
 */

const crypto = require('crypto');

const DEFAULT_TOLERANCE_SECONDS = 300; // 5 minutes

// --- Pass 3: Cross-System Workflows & Handoff Seams ---
// constructEvent() only proves a webhook is authentic; the seams below
// govern what happens once it is trusted: the verified event drives a
// cross-service onboarding state transition, a post-call Groq/AxiRate
// defect-flywheel trigger, a fail-closed verify_prospect_gate handoff, and
// a best-effort Second Brain sync. All are idempotent/defensive so a
// Stripe webhook retry (same event.id delivered twice) never double-fires
// a downstream side effect.

const ONBOARDING_STATES = Object.freeze({
  PENDING: 'pending',
  ACCOUNT_LINKED: 'account_linked',
  CHECKOUT_COMPLETE: 'checkout_complete',
  ACTIVE: 'active',
  PAYMENT_FAILED: 'payment_failed',
});

const WEBHOOK_STATE_MAP = Object.freeze({
  'account.updated': ONBOARDING_STATES.ACCOUNT_LINKED,
  'checkout.session.completed': ONBOARDING_STATES.CHECKOUT_COMPLETE,
  'invoice.payment_succeeded': ONBOARDING_STATES.ACTIVE,
  'invoice.payment_failed': ONBOARDING_STATES.PAYMENT_FAILED,
});

const FLYWHEEL_DEFECT_THRESHOLD = 12;

/**
 * Webhook payload contract: a verified Stripe event (output of
 * constructEvent) must still carry the minimal shape every downstream
 * consumer (state machine, flywheel, dashboards) relies on before it is
 * trusted for a cross-service state transition.
 */
function isValidVerifiedEvent(event) {
  return !!(
    event &&
    typeof event === 'object' &&
    typeof event.id === 'string' &&
    event.id.length > 0 &&
    typeof event.type === 'string' &&
    event.type.length > 0 &&
    event.data &&
    typeof event.data === 'object' &&
    event.data.object &&
    typeof event.data.object === 'object' &&
    typeof event.data.object.id === 'string' &&
    event.data.object.id.length > 0
  );
}

/**
 * Cross-service state transition: a signature-verified Stripe event moves
 * the internal onboarding state machine forward. Idempotent per event.id
 * so a Stripe webhook retry cannot double-transition a prospect.
 */
function applyVerifiedWebhookTransition(event, deps) {
  deps = deps || {};
  const store = deps.store || { seen: new Set(), prospects: new Map() };

  if (!isValidVerifiedEvent(event)) {
    return { ok: false, reason: 'invalid_payload' };
  }
  if (store.seen && store.seen.has(event.id)) {
    return { ok: true, duplicate: true, reason: 'already_processed' };
  }

  const nextState = WEBHOOK_STATE_MAP[event.type];
  if (!nextState) {
    return { ok: false, reason: 'unhandled_event_type', type: event.type };
  }

  const prospectId = event.data.object.id;
  const prior = store.prospects.get(prospectId) || { state: ONBOARDING_STATES.PENDING };
  store.prospects.set(prospectId, { state: nextState, prospectId, lastEventId: event.id });
  if (store.seen) store.seen.add(event.id);

  return { ok: true, duplicate: false, prospectId, previousState: prior.state, state: nextState };
}

/**
 * Post-call Groq/AxiRate 12-defect flywheel trigger. Fires exactly once
 * per callId, only at/above threshold, never on malformed defect counts.
 */
function triggerFlywheel(callId, defectCount, deps) {
  deps = deps || {};
  const fired = deps.fired || new Set();
  const flywheel = deps.flywheel || { trigger: function () {} };

  if (typeof callId !== 'string' || callId.length === 0) {
    return { ok: false, reason: 'invalid_call_id' };
  }
  if (!Number.isFinite(defectCount) || defectCount < 0) {
    return { ok: false, reason: 'invalid_defect_count' };
  }
  if (defectCount < FLYWHEEL_DEFECT_THRESHOLD) {
    return { ok: true, fired: false, reason: 'below_threshold' };
  }
  if (fired.has(callId)) {
    return { ok: true, fired: false, reason: 'already_fired' };
  }

  flywheel.trigger({ callId, defectCount, threshold: FLYWHEEL_DEFECT_THRESHOLD });
  fired.add(callId);
  return { ok: true, fired: true };
}

/**
 * verify_prospect_gate handoff. Fail-closed: a missing gate function, a
 * thrown error, or anything short of an explicit `{ pass: true }` blocks
 * the handoff.
 */
function verifyProspectGateHandoff(prospect, deps) {
  deps = deps || {};
  const gate = deps.verifyProspectGate;

  if (typeof gate !== 'function') {
    return { ok: false, blocked: true, reason: 'gate_unavailable' };
  }

  let result;
  try {
    result = gate(prospect);
  } catch (err) {
    return { ok: false, blocked: true, reason: 'gate_threw', error: err && err.message };
  }

  if (!result || result.pass !== true) {
    return { ok: false, blocked: true, reason: (result && result.reason) || 'gate_denied' };
  }

  return { ok: true, blocked: false };
}

/**
 * Second Brain sync. Best-effort: never throws into the caller (a Second
 * Brain outage must not take down onboarding), always reports explicit
 * success/failure instead of swallowing the error.
 */
function syncToSecondBrain(record, deps) {
  deps = deps || {};
  const secondBrain = deps.secondBrain;

  if (!record || typeof record !== 'object') {
    return { ok: false, synced: false, reason: 'invalid_record' };
  }
  if (!secondBrain || typeof secondBrain.sync !== 'function') {
    return { ok: false, synced: false, reason: 'second_brain_unavailable' };
  }

  try {
    secondBrain.sync(record);
    return { ok: true, synced: true };
  } catch (err) {
    return { ok: false, synced: false, reason: 'sync_failed', error: err && err.message };
  }
}

function constructEvent(rawBody, sigHeader, secret, toleranceSeconds = DEFAULT_TOLERANCE_SECONDS) {
  if (!sigHeader || typeof sigHeader !== 'string') {
    throw new Error('Missing Stripe-Signature header');
  }
  if (!secret) {
    throw new Error('Missing webhook signing secret');
  }

  const parts = sigHeader.split(',').reduce((acc, part) => {
    const [k, v] = part.split('=');
    if (k === 't') acc.timestamp = v;
    if (k === 'v1') { acc.v1 = acc.v1 || []; acc.v1.push(v); }
    return acc;
  }, {});

  if (!parts.timestamp || !parts.v1 || parts.v1.length === 0) {
    throw new Error('Malformed Stripe-Signature header');
  }

  const payloadString = `${parts.timestamp}.${Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(payloadString, 'utf8').digest('hex');

  const matched = parts.v1.some(sig => {
    try {
      return crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expectedSig, 'hex'));
    } catch (e) {
      return false;
    }
  });

  if (!matched) {
    throw new Error('Signature mismatch');
  }

  const age = Math.abs((Date.now() / 1000) - Number(parts.timestamp));
  if (toleranceSeconds > 0 && age > toleranceSeconds) {
    throw new Error(`Timestamp outside tolerance (${Math.round(age)}s > ${toleranceSeconds}s)`);
  }

  return JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody);
}

module.exports = {
  constructEvent,
  ONBOARDING_STATES,
  FLYWHEEL_DEFECT_THRESHOLD,
  isValidVerifiedEvent,
  applyVerifiedWebhookTransition,
  triggerFlywheel,
  verifyProspectGateHandoff,
  syncToSecondBrain,
};
