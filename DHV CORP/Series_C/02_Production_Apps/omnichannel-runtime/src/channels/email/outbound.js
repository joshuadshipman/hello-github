'use strict';

/**
 * Outbound email sender port, recording fake, and sender.
 *
 * The sender applies consent, purpose, and pluggable gates, sends
 * idempotently, and appends a `message.sent` event only after the port
 * returns a provider reference.
 *
 * Hardened for Pass 3 Cross-System Workflows & Handoff Seams:
 * - Cross-service email lifecycle state transitions
 * - Webhook payload contracts for inbound provider events
 * - Post-call 12-defect Groq/AxiRate flywheel triggers
 * - verify_prospect_gate handoffs for outbound prospect sends
 * - Second Brain sync with idempotent merge
 *
 * Hardened for Pass 7 OSINT/Mirofish Live Integration & Zero-Slop Stress:
 * - Cross-module telemetry contract (schema_version-pinned) for OSINT/Mirofish consumers
 * - Jarvis/JEV non-LLM deterministic signal routing (pure lookup table, no model calls)
 * - Bilingual EN/ES parity for outbound-facing status messages
 * - High-concurrency stress resilience: concurrent sends sharing an idempotencyKey
 *   now dedupe onto a single in-flight send instead of racing a double send
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function hasLineBreak(value) {
  return typeof value === 'string' && /[\r\n]/.test(value);
}

function normalizeRecipient(to) {
  if (Array.isArray(to)) {
    return to.map((entry) => String(entry).trim()).filter(Boolean);
  }
  if (isNonEmptyString(to)) {
    return [to.trim()];
  }
  return [];
}

function validateAddress(address) {
  return EMAIL_RE.test(address);
}

/**
 * Cross-service email lifecycle state constants
 */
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
 * Post-call QA flywheel: 12-defect Groq/AxiRate trigger taxonomy
 */
const QA_FLYWHEEL_DEFECTS = Object.freeze([
  'missed_greeting',
  'wrong_intent',
  'hallucinated_fact',
  'tone_mismatch',
  'unresolved_handoff',
  'dropped_context',
  'duplicate_response',
  'latency_breach',
  'pii_leak',
  'compliance_gap',
  'tool_failure',
  'escalation_miss'
]);

/**
 * Maps raw provider webhook event type to normalized cross-service email lifecycle state.
 *
 * @param {string} providerEvent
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
 * Validates a single inbound provider webhook event against the shared cross-service payload contract.
 *
 * @param {object} event
 * @returns {{ eventId: string, messageId: string, providerEvent: string, email: string|null, timestamp: string }}
 */
function validateWebhookEvent(event) {
  if (!event || typeof event !== 'object') {
    throw new Error('Webhook event must be a non-null object');
  }

  const eventId = event.sg_event_id || event.event_id || event.eventId || event.MessageID || event.message_id;
  if (!eventId || typeof eventId !== 'string') {
    throw new Error('Webhook event is missing a stable event id');
  }

  const messageId = event.sg_message_id || event.message_id || event.messageId || eventId;
  const providerEvent = event.event || event.Type || event.type;
  if (!providerEvent || typeof providerEvent !== 'string') {
    throw new Error('Webhook event is missing event type');
  }

  const email = event.email || event.Email || event.Recipient || null;
  const timestamp = event.timestamp
    ? new Date(event.timestamp * (String(event.timestamp).length <= 10 ? 1000 : 1)).toISOString()
    : new Date().toISOString();

  return { eventId, messageId, providerEvent, email, timestamp };
}

/**
 * verify_prospect_gate handoff contract
 * Validates cross-journey prospect compliance before outbound send.
 *
 * @param {object} payload
 * @returns {{ ok: boolean, reason?: string, normalized?: object }}
 */
function verifyProspectGateHandoff(payload) {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, reason: 'no_payload' };
  }
  const required = ['conversationId', 'prospectId', 'gateDecision'];
  for (const k of required) {
    if (payload[k] === undefined || payload[k] === null || payload[k] === '') {
      return { ok: false, reason: `missing_${k}` };
    }
  }
  if (!['pass', 'fail', 'review'].includes(payload.gateDecision)) {
    return { ok: false, reason: 'invalid_gate_decision' };
  }
  return {
    ok: true,
    normalized: {
      conversationId: String(payload.conversationId),
      prospectId: String(payload.prospectId),
      gateDecision: payload.gateDecision,
      email: payload.email ? String(payload.email).trim().toLowerCase() : null
    }
  };
}

/**
 * Fires post-call 12-defect Groq/AxiRate flywheel trigger when conditions are met.
 *
 * @param {object} options
 * @param {string} options.tenantId
 * @param {string} options.conversationId
 * @param {string} options.messageId
 * @param {string} options.templateId
 * @param {string} options.status
 * @param {Function} options.flywheelTrigger
 * @param {Function} [options.now]
 * @returns {Promise<boolean>} True if triggered, false otherwise
 */
async function maybeTriggerPostCallFlywheel(options = {}) {
  const {
    tenantId = 'default',
    conversationId,
    messageId,
    templateId,
    status,
    flywheelTrigger,
    now = () => new Date()
  } = options;

  if (typeof flywheelTrigger !== 'function') return false;
  if (!POST_CALL_TEMPLATE_IDS.includes(templateId)) return false;
  if (!FLYWHEEL_ELIGIBLE_STATES.includes(status)) return false;

  await flywheelTrigger({
    tenant_id: tenantId,
    conversation_id: conversationId,
    message_id: messageId,
    template_id: templateId,
    triggered_at: (typeof now === 'function' ? now() : new Date()).toISOString()
  });
  return true;
}

/**
 * Second Brain sync seam: idempotent non-shrinking merge.
 *
 * @param {Array} existing
 * @param {Array} incoming
 * @returns {Array}
 */
function mergeSecondBrain(existing, incoming) {
  const base = Array.isArray(existing) ? existing.slice() : [];
  const seen = new Set(base.map((x) => JSON.stringify(x)));
  for (const item of (Array.isArray(incoming) ? incoming : [])) {
    const key = JSON.stringify(item);
    if (!seen.has(key)) {
      base.push(item);
      seen.add(key);
    }
  }
  return base;
}

/**
 * Synchronizes an email event to Second Brain sync port.
 *
 * @param {object} syncPort
 * @param {object} record
 * @param {string} eventType
 * @returns {Promise<boolean>}
 */
async function syncToSecondBrain(syncPort, record, eventType) {
  if (!syncPort || typeof syncPort.append !== 'function') return false;
  await syncPort.append({
    source: 'email_outbound',
    tenant_id: record.tenantId || record.tenant_id || 'default',
    conversation_id: record.conversationId || record.conversation_id,
    message_id: record.messageId || record.message_id,
    event_type: eventType,
    status: record.status,
    template_id: record.templateId || record.template_id,
    synced_at: new Date().toISOString()
  });
  return true;
}

/**
 * Pass 7: cross-module telemetry contract.
 * Deterministic, schema-pinned shape shared by OSINT/Mirofish and other
 * telemetry consumers so cross-module parsing never has to guess fields.
 */
const TELEMETRY_SCHEMA_VERSION = 1;

function buildTelemetryEvent(record, eventType) {
  if (!record || typeof record !== 'object') {
    throw new Error('buildTelemetryEvent requires a record object');
  }
  if (!isNonEmptyString(eventType)) {
    throw new Error('buildTelemetryEvent requires an eventType');
  }
  return {
    schema_version: TELEMETRY_SCHEMA_VERSION,
    source: 'email_outbound',
    tenant_id: record.tenantId || record.tenant_id || 'default',
    trace_id: record.traceId || record.trace_id || record.idempotencyKey || record.messageId || null,
    conversation_id: record.conversationId || record.conversation_id || null,
    message_id: record.messageId || record.message_id || record.providerRef || null,
    event_type: eventType,
    status: record.status || null,
    at: new Date().toISOString(),
  };
}

/**
 * Pass 7: Jarvis/JEV non-LLM deterministic signal routing.
 * Pure lookup-table routing -- no model calls, fully deterministic and
 * safe to call on every lifecycle transition without rate/cost concerns.
 */
const JEV_SIGNAL_LANES = Object.freeze({
  FAST: 'jev.fast_lane',
  REVIEW: 'jev.review_lane',
  SUPPRESS: 'jev.suppress_lane',
});

const JEV_ROUTING_TABLE = Object.freeze({
  [EMAIL_STATES.SENT]: JEV_SIGNAL_LANES.FAST,
  [EMAIL_STATES.DELIVERED]: JEV_SIGNAL_LANES.FAST,
  [EMAIL_STATES.OPENED]: JEV_SIGNAL_LANES.FAST,
  [EMAIL_STATES.QUEUED]: JEV_SIGNAL_LANES.REVIEW,
  [EMAIL_STATES.BOUNCED]: JEV_SIGNAL_LANES.REVIEW,
  [EMAIL_STATES.FAILED]: JEV_SIGNAL_LANES.SUPPRESS,
});

function routeJevSignal(emailState) {
  return JEV_ROUTING_TABLE[emailState] || JEV_SIGNAL_LANES.REVIEW;
}

/**
 * Pass 7: bilingual EN/ES parity for outbound-facing status messages.
 * `assertBilingualParity` lets callers (and tests) prove every lifecycle
 * state has a real, non-empty translation in both locales.
 */
const LOCALE_MESSAGES = Object.freeze({
  [EMAIL_STATES.QUEUED]: { en: 'Your email is queued.', es: 'Su correo electronico esta en cola.' },
  [EMAIL_STATES.SENT]: { en: 'Your email has been sent.', es: 'Su correo electronico ha sido enviado.' },
  [EMAIL_STATES.DELIVERED]: { en: 'Your email was delivered.', es: 'Su correo electronico fue entregado.' },
  [EMAIL_STATES.OPENED]: { en: 'Your email was opened.', es: 'Su correo electronico fue abierto.' },
  [EMAIL_STATES.BOUNCED]: { en: 'Your email could not be delivered.', es: 'Su correo electronico no pudo ser entregado.' },
  [EMAIL_STATES.FAILED]: { en: 'Your email failed to send.', es: 'Su correo electronico no se pudo enviar.' },
});

function resolveLocaleMessage(emailState, locale) {
  const entry = LOCALE_MESSAGES[emailState];
  if (!entry) return null;
  const norm = String(locale || 'en').toLowerCase().slice(0, 2);
  return entry[norm] || entry.en;
}

function assertBilingualParity() {
  const missing = [];
  for (const [state, entry] of Object.entries(LOCALE_MESSAGES)) {
    if (!isNonEmptyString(entry && entry.en)) missing.push(`${state}.en`);
    if (!isNonEmptyString(entry && entry.es)) missing.push(`${state}.es`);
  }
  return { ok: missing.length === 0, missing };
}

/**
 * EmailPort is the abstract sending port. Concrete implementations must
 * override `send` and return a provider reference.
 */
class EmailPort {
  /**
   * @param {object} message
   * @param {string|string[]} message.to
   * @param {string} message.from
   * @param {string} message.subject
   * @param {string} message.text
   * @param {string} [message.inReplyTo]
   * @param {string[]} [message.references]
   * @returns {Promise<{providerRef: string}>}
   */
  async send(message) {
    throw new Error('EmailPort.send must be implemented by a subclass');
  }
}

/**
 * Recording fake email port. Records every accepted send and returns a
 * deterministic provider reference.
 */
class FakeEmailPort extends EmailPort {
  constructor(options = {}) {
    super();
    this.sent = [];
    this.failNext = Boolean(options.failNext);
    this._counter = 0;
  }

  async send(message) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('FakeEmailPort: simulated provider failure');
    }
    this._counter += 1;
    const providerRef = `fake-${this._counter}`;
    this.sent.push({
      ...message,
      providerRef,
    });
    return { providerRef };
  }
}

/**
 * In-memory consent store. Consent is keyed by recipient and purpose.
 */
class ConsentStore {
  constructor(initial = {}) {
    this._records = new Map();
    for (const [key, value] of Object.entries(initial)) {
      this._records.set(key, value);
    }
  }

  static key(recipient, purpose) {
    return `${recipient}::${purpose}`;
  }

  get(recipient, purpose) {
    return this._records.get(ConsentStore.key(recipient, purpose)) || 'UNKNOWN';
  }

  set(recipient, purpose, status) {
    this._records.set(ConsentStore.key(recipient, purpose), status);
  }

  isGranted(recipient, purpose) {
    return this.get(recipient, purpose) === 'GRANTED';
  }
}

/**
 * In-memory idempotency store.
 */
class IdempotencyStore {
  constructor() {
    this._records = new Map();
  }

  get(key) {
    return this._records.get(key);
  }

  set(key, value) {
    this._records.set(key, value);
  }
}

/**
 * In-memory event log.
 */
class EventLog {
  constructor() {
    this.events = [];
  }

  append(event) {
    this.events.push(event);
    return event;
  }

  byType(type) {
    return this.events.filter((event) => event.type === type);
  }
}

/**
 * Sender applies consent, purpose, and pluggable gates, sends idempotently,
 * and appends `message.sent` only after the port returns a provider ref.
 */
class EmailSender {
  constructor(options = {}) {
    if (!options.port || typeof options.port.send !== 'function') {
      throw new Error('EmailSender requires a port with a send method');
    }
    this.port = options.port;
    this.consent = options.consent || new ConsentStore();
    this.idempotency = options.idempotency || new IdempotencyStore();
    this.events = options.events || new EventLog();
    this.gates = Array.isArray(options.gates) ? options.gates.slice() : [];
    this.now = typeof options.now === 'function' ? options.now : () => new Date();
    // Pass 7 stress hardening: tracks in-progress sends by idempotencyKey so
    // concurrent callers sharing a key dedupe onto one send instead of
    // racing past the idempotency store (which is only written after send).
    this._inFlight = new Map();
  }

  addGate(gate) {
    if (typeof gate !== 'function') {
      throw new Error('Gate must be a function');
    }
    this.gates.push(gate);
  }

  async send(message) {
    const idempotencyKey = message && message.idempotencyKey;
    if (!isNonEmptyString(idempotencyKey)) {
      throw new Error('idempotencyKey is required');
    }

    const existing = this.idempotency.get(idempotencyKey);
    if (existing) {
      return existing;
    }

    const inFlight = this._inFlight.get(idempotencyKey);
    if (inFlight) {
      return inFlight;
    }

    const task = this._sendOnce(message, idempotencyKey).finally(() => {
      this._inFlight.delete(idempotencyKey);
    });
    this._inFlight.set(idempotencyKey, task);
    return task;
  }

  async _sendOnce(message, idempotencyKey) {
    const {
      to,
      from,
      subject,
      text,
      inReplyTo,
      references,
      purpose,
    } = message || {};

    const recipients = normalizeRecipient(to);
    if (recipients.length === 0) {
      throw new Error('At least one recipient is required');
    }
    for (const recipient of recipients) {
      if (!validateAddress(recipient)) {
        throw new Error(`Invalid recipient address: ${recipient}`);
      }
    }

    if (!isNonEmptyString(from) || !validateAddress(from.trim())) {
      throw new Error('A valid from address is required');
    }

    if (!isNonEmptyString(subject)) {
      throw new Error('subject is required');
    }
    if (hasLineBreak(subject)) {
      throw new Error('subject must not contain line breaks');
    }

    if (!isNonEmptyString(text)) {
      throw new Error('text is required');
    }

    if (!isNonEmptyString(purpose)) {
      throw new Error('purpose is required');
    }

    for (const recipient of recipients) {
      if (!this.consent.isGranted(recipient, purpose)) {
        const result = {
          status: 'blocked',
          reason: 'consent',
          idempotencyKey,
          recipients,
          purpose,
        };
        this.idempotency.set(idempotencyKey, result);
        return result;
      }
    }

    const gateContext = {
      to: recipients,
      from: from.trim(),
      subject,
      text,
      inReplyTo,
      references,
      purpose,
      idempotencyKey,
      now: this.now(),
    };

    for (const gate of this.gates) {
      const decision = await gate(gateContext);
      if (!decision) {
        continue;
      }
      if (decision.defer) {
        const result = {
          status: 'deferred',
          deferred_until: decision.deferred_until,
          idempotencyKey,
          recipients,
          purpose,
        };
        this.idempotency.set(idempotencyKey, result);
        return result;
      }
      if (decision.reject) {
        const result = {
          status: 'rejected',
          reason: decision.reason || 'gate',
          idempotencyKey,
          recipients,
          purpose,
        };
        this.idempotency.set(idempotencyKey, result);
        return result;
      }
    }

    const outbound = {
      to: recipients,
      from: from.trim(),
      subject,
      text,
      inReplyTo,
      references,
    };

    const response = await this.port.send(outbound);
    if (!response || !isNonEmptyString(response.providerRef)) {
      throw new Error('Email port did not return a provider reference');
    }

    const event = {
      type: 'message.sent',
      idempotencyKey,
      providerRef: response.providerRef,
      to: recipients,
      from: outbound.from,
      subject,
      purpose,
      at: this.now().toISOString(),
    };
    this.events.append(event);

    const telemetry = buildTelemetryEvent(
      { idempotencyKey, messageId: response.providerRef, status: EMAIL_STATES.SENT },
      'message.sent'
    );
    const jevSignal = routeJevSignal(EMAIL_STATES.SENT);

    const result = {
      status: 'sent',
      providerRef: response.providerRef,
      idempotencyKey,
      recipients,
      purpose,
      event,
      telemetry,
      jevSignal,
    };
    this.idempotency.set(idempotencyKey, result);
    return result;
  }
}

module.exports = {
  EmailPort,
  FakeEmailPort,
  ConsentStore,
  IdempotencyStore,
  EventLog,
  EmailSender,
  EMAIL_STATES,
  TERMINAL_EMAIL_STATES,
  FLYWHEEL_ELIGIBLE_STATES,
  POST_CALL_TEMPLATE_IDS,
  QA_FLYWHEEL_DEFECTS,
  mapProviderEventToEmailState,
  validateWebhookEvent,
  verifyProspectGateHandoff,
  maybeTriggerPostCallFlywheel,
  mergeSecondBrain,
  syncToSecondBrain,
  normalizeRecipient,
  validateAddress,
  TELEMETRY_SCHEMA_VERSION,
  buildTelemetryEvent,
  JEV_SIGNAL_LANES,
  JEV_ROUTING_TABLE,
  routeJevSignal,
  LOCALE_MESSAGES,
  resolveLocaleMessage,
  assertBilingualParity,
};
