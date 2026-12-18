'use strict';

const { OmniError, ERROR_CODES } = require('../../contracts/errors');
const { normalizeEmail, maskEmail } = require('../../identity/normalize');

const EMAIL_STATES = Object.freeze({
  QUEUED: 'queued',
  SENT: 'sent',
  DELIVERED: 'delivered',
  OPENED: 'opened',
  BOUNCED: 'bounced',
  FAILED: 'failed'
});

const TERMINAL_EMAIL_STATES = Object.freeze([
  EMAIL_STATES.DELIVERED,
  EMAIL_STATES.OPENED,
  EMAIL_STATES.BOUNCED,
  EMAIL_STATES.FAILED
]);

const FLYWHEEL_ELIGIBLE_STATES = Object.freeze([
  EMAIL_STATES.DELIVERED,
  EMAIL_STATES.OPENED
]);

const POST_CALL_TEMPLATE_IDS = Object.freeze([
  'post_call_summary',
  'post_call_defect_review'
]);

/**
 * Maps a provider webhook event type (e.g. SendGrid/Postmark inbound event contract)
 * to the normalized cross-service email lifecycle state.
 *
 * @param {string} providerEvent - Raw provider event type
 * @returns {'queued'|'sent'|'delivered'|'opened'|'bounced'|'failed'}
 */
function mapProviderEventToEmailState(providerEvent) {
  const norm = String(providerEvent || '').toLowerCase().trim();
  switch (norm) {
    case 'processed':
    case 'queued':
      return EMAIL_STATES.QUEUED;
    case 'sent':
    case 'delivery':
      return EMAIL_STATES.SENT;
    case 'delivered':
      return EMAIL_STATES.DELIVERED;
    case 'open':
    case 'opened':
    case 'click':
    case 'clicked':
      return EMAIL_STATES.OPENED;
    case 'bounce':
    case 'bounced':
    case 'blocked':
      return EMAIL_STATES.BOUNCED;
    case 'dropped':
    case 'failed':
    case 'deferred':
      return EMAIL_STATES.FAILED;
    default:
      return EMAIL_STATES.QUEUED;
  }
}

/**
 * Validates a single inbound provider webhook event against the shared cross-service
 * payload contract. Every event must carry a stable provider-assigned event id so that
 * retried webhook deliveries (the provider's own at-least-once guarantee) can be deduped
 * before they reach downstream state transitions, flywheel triggers, or Second Brain sync.
 *
 * @param {Object} event - Raw webhook event
 * @returns {Object} Normalized event { eventId, messageId, providerEvent, email, timestamp }
 * @throws {OmniError} VALIDATION_FAILED if the payload contract is violated
 */
function validateWebhookEvent(event) {
  if (!event || typeof event !== 'object') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'Webhook event must be a non-null object');
  }

  const eventId = event.sg_event_id || event.event_id || event.eventId || event.MessageID || event.message_id;
  if (!eventId || typeof eventId !== 'string') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'Webhook event is missing a stable event id');
  }

  const messageId = event.sg_message_id || event.message_id || event.messageId || eventId;
  const providerEvent = event.event || event.Type || event.type;
  if (!providerEvent || typeof providerEvent !== 'string') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'Webhook event is missing event type', { eventId });
  }

  const email = event.email || event.Email || event.Recipient;
  const timestamp = event.timestamp
    ? new Date(event.timestamp * (String(event.timestamp).length <= 10 ? 1000 : 1)).toISOString()
    : new Date().toISOString();

  return { eventId, messageId, providerEvent, email, timestamp };
}

/**
 * Creates the live email channel adapter service, wiring cross-system workflow seams:
 * state transitions driven exclusively by provider webhooks, the verify_prospect_gate
 * handoff for outbound prospect sends, the post-call 12-defect Groq/AxiRate flywheel
 * trigger, and Second Brain event sync.
 *
 * @param {Object} [deps={}]
 * @param {Object} deps.mailer - Mail transport implementing send({to, templateId, data})
 * @param {Function} [deps.verifyProspectGate] - async (prospect) => { allowed, reason }
 * @param {Function} [deps.flywheelTrigger] - async (payload) => void, Groq/AxiRate defect flywheel
 * @param {Object} [deps.secondBrainSync] - Sync port implementing append(record)
 * @param {Object} [deps.repos] - Repositories map containing an `emails` repo
 * @param {Object} [deps.events] - Event log port with append()
 * @param {Object} [deps.clock] - Clock instance
 * @returns {Object} Email adapter service instance
 */
function createLiveEmailAdapter(deps = {}) {
  const mailer = deps.mailer || null;
  const verifyProspectGate = deps.verifyProspectGate || null;
  const flywheelTrigger = deps.flywheelTrigger || null;
  const secondBrainSync = deps.secondBrainSync || null;
  const repos = deps.repos || null;
  const events = deps.events || null;
  const clock = deps.clock || null;

  const recordsByMessageId = new Map();
  const recordsByConversationId = new Map();
  const seenWebhookEventIds = new Set();

  function getNowIso() {
    if (clock && typeof clock.iso === 'function') return clock.iso();
    if (clock && typeof clock.now === 'function') {
      const val = clock.now();
      if (val instanceof Date) return val.toISOString();
      if (typeof val === 'number' || typeof val === 'string') return new Date(val).toISOString();
    }
    return new Date().toISOString();
  }

  async function syncToSecondBrain(tenantId, record, eventType) {
    if (!secondBrainSync || typeof secondBrainSync.append !== 'function') return;
    await secondBrainSync.append({
      source: 'live_email_adapter',
      tenant_id: tenantId,
      conversation_id: record.conversationId,
      message_id: record.messageId,
      event_type: eventType,
      status: record.status,
      email: maskEmail(record.email),
      template_id: record.templateId,
      synced_at: getNowIso()
    });
  }

  /**
   * Fires the post-call 12-defect Groq/AxiRate flywheel exactly once per conversation,
   * triggered only after a post-call summary email reaches a delivered/opened state so the
   * defect-detection pipeline never double-counts a conversation on webhook retries.
   *
   * @param {string} tenantId
   * @param {Object} record
   * @returns {Promise<void>}
   */
  async function maybeTriggerPostCallFlywheel(tenantId, record) {
    if (!flywheelTrigger || typeof flywheelTrigger !== 'function') return;
    if (!POST_CALL_TEMPLATE_IDS.includes(record.templateId)) return;
    if (!FLYWHEEL_ELIGIBLE_STATES.includes(record.status)) return;
    if (record.flywheelTriggered) return;

    record.flywheelTriggered = true;
    await flywheelTrigger({
      tenant_id: tenantId,
      conversation_id: record.conversationId,
      message_id: record.messageId,
      template_id: record.templateId,
      triggered_at: getNowIso()
    });
  }

  /**
   * Sends an outbound prospect email after enforcing the verify_prospect_gate handoff.
   * The gate is the single cross-journey checkpoint shared with voice/chat outbound flows;
   * skipping it here would let the email channel bypass consent/compliance decisions made
   * upstream for the same prospect.
   *
   * @param {Object} params
   * @param {string} [params.tenantId='default']
   * @param {string} params.conversationId
   * @param {string} params.to
   * @param {string} params.templateId
   * @param {Object} [params.prospect={}]
   * @param {Object} [params.data={}]
   * @returns {Promise<Object>}
   */
  async function sendProspectEmail(params = {}) {
    const tenantId = params.tenantId || 'default';
    const conversationId = params.conversationId;
    const templateId = params.templateId;
    const prospect = params.prospect || {};

    if (!conversationId || typeof conversationId !== 'string' || !conversationId.trim()) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'conversationId is required');
    }
    if (!templateId || typeof templateId !== 'string') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'templateId is required');
    }

    const cleanEmail = normalizeEmail(params.to);
    if (!cleanEmail) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, `"${params.to}" is not a valid email address`);
    }

    if (!verifyProspectGate || typeof verifyProspectGate !== 'function') {
      throw new OmniError(ERROR_CODES.CONFIG_MISSING, 'verifyProspectGate dependency is required for outbound email');
    }
    const gateResult = await verifyProspectGate({ ...prospect, email: cleanEmail, tenantId, conversationId });
    if (!gateResult || gateResult.allowed !== true) {
      throw new OmniError(
        ERROR_CODES.CONSENT_REQUIRED,
        `verify_prospect_gate blocked outbound email: ${(gateResult && gateResult.reason) || 'gate denied'}`,
        { gate_result: gateResult || null }
      );
    }

    const dedupeKey = `${tenantId}:${conversationId}:${templateId}`;
    const existing = recordsByConversationId.get(dedupeKey);
    if (existing) {
      return { ...existing, deduped: true };
    }

    if (!mailer || typeof mailer.send !== 'function') {
      throw new OmniError(ERROR_CODES.CONFIG_MISSING, 'mailer with send() is required');
    }

    const sendResult = await mailer.send({ to: cleanEmail, templateId, data: params.data || {} });
    const messageId = (sendResult && (sendResult.message_id || sendResult.messageId)) || `msg_${Date.now()}`;
    const nowIso = getNowIso();

    const record = {
      messageId,
      message_id: messageId,
      tenantId,
      tenant_id: tenantId,
      conversationId,
      conversation_id: conversationId,
      email: cleanEmail,
      templateId,
      template_id: templateId,
      status: EMAIL_STATES.QUEUED,
      flywheelTriggered: false,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    if (repos?.emails && typeof repos.emails.put === 'function') {
      await repos.emails.put(tenantId, record);
    }
    recordsByMessageId.set(`${tenantId}:${messageId}`, record);
    recordsByConversationId.set(dedupeKey, record);

    if (events && typeof events.append === 'function') {
      await events.append(tenantId, {
        schema_version: 1,
        event_id: `evt_email_queued_${messageId}`,
        type: 'email.queued',
        channel: 'EMAIL',
        tenant_id: tenantId,
        conversation_id: conversationId,
        occurred_at: nowIso,
        payload: { message_id: messageId, email: maskEmail(cleanEmail), template_id: templateId }
      });
    }

    await syncToSecondBrain(tenantId, record, 'email.queued');

    return {
      status: EMAIL_STATES.QUEUED,
      messageId,
      conversationId,
      email: cleanEmail,
      createdAt: nowIso
    };
  }

  /**
   * Handles a batch of inbound provider webhook events, the single cross-system contract
   * point where the shared email lifecycle state machine, the post-call flywheel trigger,
   * and the Second Brain sync all converge for a given message.
   *
   * @param {Object} params
   * @param {string} [params.tenantId='default']
   * @param {Array<Object>} params.events - Raw provider webhook events
   * @returns {Promise<{processed: number, deduped: number, results: Array<Object>}>}
   */
  async function handleProviderWebhook(params = {}) {
    const tenantId = params.tenantId || params.tenant || 'default';
    const rawEvents = params.events;

    if (!Array.isArray(rawEvents)) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'events must be an array of webhook payload objects');
    }

    const results = [];
    let deduped = 0;

    for (const rawEvent of rawEvents) {
      const normalized = validateWebhookEvent(rawEvent);

      if (seenWebhookEventIds.has(normalized.eventId)) {
        deduped += 1;
        continue;
      }
      seenWebhookEventIds.add(normalized.eventId);

      let record = null;
      if (repos?.emails && typeof repos.emails.get === 'function') {
        record = await repos.emails.get(tenantId, normalized.messageId);
      }
      if (!record) {
        record = recordsByMessageId.get(`${tenantId}:${normalized.messageId}`);
      }
      if (!record) {
        throw new OmniError(
          ERROR_CODES.NOT_FOUND,
          `No email record found for messageId "${normalized.messageId}"`
        );
      }

      const previousStatus = record.status;
      const nextStatus = mapProviderEventToEmailState(normalized.providerEvent);
      const nowIso = getNowIso();

      if (!TERMINAL_EMAIL_STATES.includes(previousStatus)) {
        record.status = nextStatus;
      }
      record.updatedAt = nowIso;
      record.lastProviderEvent = normalized.providerEvent;

      if (repos?.emails && typeof repos.emails.put === 'function') {
        await repos.emails.put(tenantId, record);
      }
      recordsByMessageId.set(`${tenantId}:${record.messageId}`, record);
      recordsByConversationId.set(`${tenantId}:${record.conversationId}:${record.templateId}`, record);

      if (events && typeof events.append === 'function') {
        await events.append(tenantId, {
          schema_version: 1,
          event_id: `evt_email_upd_${normalized.eventId}`,
          type: 'email.status_updated',
          channel: 'EMAIL',
          tenant_id: tenantId,
          conversation_id: record.conversationId,
          occurred_at: nowIso,
          payload: {
            message_id: record.messageId,
            status: record.status,
            previous_status: previousStatus,
            provider_event: normalized.providerEvent
          }
        });
      }

      await syncToSecondBrain(tenantId, record, 'email.status_updated');
      await maybeTriggerPostCallFlywheel(tenantId, record);

      results.push({
        messageId: record.messageId,
        conversationId: record.conversationId,
        status: record.status,
        previousStatus,
        providerEvent: normalized.providerEvent
      });
    }

    return { processed: results.length, deduped, results };
  }

  /**
   * Retrieves current email status by conversationId/templateId or messageId.
   *
   * @param {string} [tenantId='default']
   * @param {Object} query
   * @returns {Promise<Object>}
   */
  async function getEmailStatus(tenantId = 'default', query = {}) {
    const { conversationId, templateId, messageId } = query;

    if (messageId) {
      let record = null;
      if (repos?.emails && typeof repos.emails.get === 'function') {
        record = await repos.emails.get(tenantId, messageId);
      }
      if (!record) record = recordsByMessageId.get(`${tenantId}:${messageId}`);
      if (record) return record;
    }

    if (conversationId && templateId) {
      const record = recordsByConversationId.get(`${tenantId}:${conversationId}:${templateId}`);
      if (record) return record;
    }

    throw new OmniError(ERROR_CODES.NOT_FOUND, 'Email record not found');
  }

  return {
    sendProspectEmail,
    handleProviderWebhook,
    getEmailStatus,
    validateWebhookEvent,
    mapProviderEventToEmailState
  };
}

module.exports = {
  createLiveEmailAdapter,
  mapProviderEventToEmailState,
  validateWebhookEvent,
  EMAIL_STATES,
  TERMINAL_EMAIL_STATES,
  FLYWHEEL_ELIGIBLE_STATES,
  POST_CALL_TEMPLATE_IDS
};
