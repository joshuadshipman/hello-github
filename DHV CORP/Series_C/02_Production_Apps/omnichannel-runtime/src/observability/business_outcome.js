'use strict';

/**
 * RT/src/observability/business_outcome.js
 *
 * Derives business outcome tags strictly from SUCCESS receipts/events.
 * Never infers outcomes from model-generated text.
 *
 * Outcomes:
 *   - lead_captured
 *   - intake_filed
 *   - appointment_booked
 *   - callback_scheduled
 *   - opted_out
 *
 * Outcomes are stored as conversation tags at close and counted per outcome.
 */

const OUTCOMES = Object.freeze([
  'lead_captured',
  'intake_filed',
  'appointment_booked',
  'callback_scheduled',
  'opted_out',
]);

const OUTCOME_SET = new Set(OUTCOMES);

/**
 * Canonical event/receipt type -> outcome mapping.
 * Only SUCCESS receipts/events are considered.
 */
const EVENT_OUTCOME_MAP = Object.freeze({
  lead_captured: 'lead_captured',
  lead_capture_succeeded: 'lead_captured',
  lead_capture_success: 'lead_captured',

  intake_filed: 'intake_filed',
  intake_filed_succeeded: 'intake_filed',
  intake_filed_success: 'intake_filed',
  intake_submitted: 'intake_filed',

  appointment_booked: 'appointment_booked',
  appointment_booked_succeeded: 'appointment_booked',
  appointment_booked_success: 'appointment_booked',
  appointment_confirmed: 'appointment_booked',

  callback_scheduled: 'callback_scheduled',
  callback_scheduled_succeeded: 'callback_scheduled',
  callback_scheduled_success: 'callback_scheduled',
  callback_confirmed: 'callback_scheduled',

  opted_out: 'opted_out',
  opt_out_succeeded: 'opted_out',
  opt_out_success: 'opted_out',
  opt_out_confirmed: 'opted_out',
});

const SUCCESS_STATUSES = new Set(['success', 'succeeded', 'ok', 'completed', 'confirmed']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeToken(value) {
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function isSuccessReceipt(receipt) {
  if (!isPlainObject(receipt)) return false;

  const status = normalizeToken(receipt.status);
  if (SUCCESS_STATUSES.has(status)) return true;

  if (receipt.success === true) return true;
  if (receipt.ok === true) return true;
  if (receipt.succeeded === true) return true;

  const result = normalizeToken(receipt.result);
  if (SUCCESS_STATUSES.has(result)) return true;

  return false;
}

function extractOutcomeFromReceipt(receipt) {
  if (!isPlainObject(receipt)) return null;

  const candidates = [
    receipt.outcome,
    receipt.event,
    receipt.event_type,
    receipt.type,
    receipt.name,
    receipt.action,
    receipt.receipt_type,
  ];

  for (const candidate of candidates) {
    const token = normalizeToken(candidate);
    if (!token) continue;
    if (OUTCOME_SET.has(token)) return token;
    if (Object.prototype.hasOwnProperty.call(EVENT_OUTCOME_MAP, token)) {
      return EVENT_OUTCOME_MAP[token];
    }
  }

  return null;
}

/**
 * Derive the set of business outcomes from a collection of receipts/events.
 * Only SUCCESS receipts/events contribute outcomes.
 *
 * @param {Array<object>} receipts
 * @returns {{outcomes: string[], tags: string[], counts: Record<string, number>}}
 */
function deriveBusinessOutcomes(receipts) {
  const found = new Set();

  if (Array.isArray(receipts)) {
    for (const receipt of receipts) {
      if (!isSuccessReceipt(receipt)) continue;
      const outcome = extractOutcomeFromReceipt(receipt);
      if (outcome) found.add(outcome);
    }
  }

  const outcomes = OUTCOMES.filter((outcome) => found.has(outcome));
  const tags = outcomes.map((outcome) => `outcome:${outcome}`);
  const counts = {};
  for (const outcome of OUTCOMES) {
    counts[outcome] = found.has(outcome) ? 1 : 0;
  }

  return { outcomes, tags, counts };
}

/**
 * Build conversation tags at close time from SUCCESS receipts/events.
 *
 * @param {object} conversation
 * @param {Array<object>} receipts
 * @returns {object} updated conversation with outcome tags
 */
function tagConversationAtClose(conversation, receipts) {
  const base = isPlainObject(conversation) ? conversation : {};
  const { outcomes, tags, counts } = deriveBusinessOutcomes(receipts);

  const existingTags = Array.isArray(base.tags) ? base.tags.slice() : [];
  const tagSet = new Set(existingTags);
  for (const tag of tags) tagSet.add(tag);

  return Object.assign({}, base, {
    tags: Array.from(tagSet),
    business_outcomes: outcomes,
    business_outcome_counts: counts,
    business_outcomes_tagged_at: new Date().toISOString(),
  });
}

/**
 * In-memory counter store for per-outcome counters.
 */
class BusinessOutcomeCounters {
  constructor() {
    this._counts = {};
    for (const outcome of OUTCOMES) this._counts[outcome] = 0;
  }

  /**
   * Increment counters based on SUCCESS receipts/events.
   * @param {Array<object>} receipts
   * @returns {Record<string, number>} snapshot of counters
   */
  record(receipts) {
    const { outcomes } = deriveBusinessOutcomes(receipts);
    for (const outcome of outcomes) {
      this._counts[outcome] += 1;
    }
    return this.snapshot();
  }

  snapshot() {
    return Object.assign({}, this._counts);
  }

  reset() {
    for (const outcome of OUTCOMES) this._counts[outcome] = 0;
  }
}

/**
 * Cross-system handoff seams (Pass 3).
 *
 * The functions below are the stable contract other services (webhook
 * consumers, the Groq/AxiRate defect flywheel, verify_prospect_gate, and
 * Second Brain sync) are allowed to depend on. Field names and shapes here
 * must not change without updating every downstream consumer.
 */

const BUSINESS_OUTCOME_SCHEMA_VERSION = 1;

/** Defect count at which the post-call Groq/AxiRate flywheel fires. */
const FLYWHEEL_DEFECT_THRESHOLD = 12;

function toConversationId(conversation) {
  if (!isPlainObject(conversation)) return null;
  const id = conversation.conversation_id || conversation.id || conversation.call_id || null;
  if (typeof id === 'string' && id.length > 0) return id;
  // Upstream systems (DB rows, some webhook producers) carry ids as numbers;
  // coerce so the cross-service handoff contract doesn't drop a valid id.
  if (typeof id === 'number' && Number.isFinite(id)) return String(id);
  return null;
}

/**
 * Build the outbound webhook payload contract for a closed conversation.
 * Deterministic shape: downstream webhook consumers key off these exact fields.
 *
 * @param {object} conversation
 * @param {Array<object>} receipts
 * @returns {{schema_version: number, conversation_id: (string|null), outcomes: string[], tags: string[], counts: Record<string, number>, generated_at: string}}
 */
function buildWebhookPayload(conversation, receipts) {
  const { outcomes, tags, counts } = deriveBusinessOutcomes(receipts);
  return {
    schema_version: BUSINESS_OUTCOME_SCHEMA_VERSION,
    conversation_id: toConversationId(conversation),
    outcomes,
    tags,
    counts,
    generated_at: new Date().toISOString(),
  };
}

/**
 * Decide whether the post-call Groq/AxiRate 12-defect flywheel should fire.
 * Fires once the running defect count reaches FLYWHEEL_DEFECT_THRESHOLD,
 * never retroactively for counts already past the threshold on a prior call.
 *
 * @param {number} defectCount - running defect count for the tenant/period
 * @returns {boolean}
 */
function shouldTriggerFlywheel(defectCount) {
  const count = Number.isFinite(defectCount) ? defectCount : 0;
  return count >= FLYWHEEL_DEFECT_THRESHOLD;
}

/**
 * Edge-triggered version of the flywheel check for callers that poll this
 * every post-call cycle: fires only on the call where the running count
 * crosses the threshold, not on every subsequent call once already past it.
 * Without this, a stateless `shouldTriggerFlywheel` check re-fires the
 * Groq/AxiRate flywheel on every single call once the tenant/period defect
 * count sits at or above 12, duplicating downstream work indefinitely.
 *
 * @param {number} previousDefectCount - running defect count before this call
 * @param {number} currentDefectCount - running defect count after this call
 * @returns {boolean}
 */
function didFlywheelJustTrigger(previousDefectCount, currentDefectCount) {
  const prev = Number.isFinite(previousDefectCount) ? previousDefectCount : 0;
  const curr = Number.isFinite(currentDefectCount) ? currentDefectCount : 0;
  return prev < FLYWHEEL_DEFECT_THRESHOLD && curr >= FLYWHEEL_DEFECT_THRESHOLD;
}

/**
 * Build the handoff payload consumed by verify_prospect_gate. Gate eligibility
 * requires at least one SUCCESS-gated outcome that is not a pure opt-out.
 *
 * @param {object} conversation
 * @param {Array<object>} receipts
 * @returns {{conversation_id: (string|null), eligible: boolean, outcomes: string[]}}
 */
function buildProspectGateHandoff(conversation, receipts) {
  const { outcomes } = deriveBusinessOutcomes(receipts);
  const qualifying = outcomes.filter((outcome) => outcome !== 'opted_out');
  return {
    conversation_id: toConversationId(conversation),
    eligible: qualifying.length > 0,
    outcomes,
  };
}

/**
 * Build the record synced to Second Brain for long-term memory/analytics.
 * Second Brain sync is append-only: never mutate a previously synced record.
 *
 * @param {object} conversation
 * @param {Array<object>} receipts
 * @returns {{conversation_id: (string|null), schema_version: number, business_outcomes: string[], business_outcome_counts: Record<string, number>, synced_at: string}}
 */
function buildSecondBrainSyncRecord(conversation, receipts) {
  const { outcomes, counts } = deriveBusinessOutcomes(receipts);
  return {
    conversation_id: toConversationId(conversation),
    schema_version: BUSINESS_OUTCOME_SCHEMA_VERSION,
    business_outcomes: outcomes,
    business_outcome_counts: counts,
    synced_at: new Date().toISOString(),
  };
}

module.exports = {
  OUTCOMES,
  EVENT_OUTCOME_MAP,
  BUSINESS_OUTCOME_SCHEMA_VERSION,
  FLYWHEEL_DEFECT_THRESHOLD,
  deriveBusinessOutcomes,
  tagConversationAtClose,
  BusinessOutcomeCounters,
  isSuccessReceipt,
  extractOutcomeFromReceipt,
  buildWebhookPayload,
  shouldTriggerFlywheel,
  didFlywheelJustTrigger,
  buildProspectGateHandoff,
  buildSecondBrainSyncRecord,
};