/**
 * protocol.js — Inter-Agent Observability & Communication Protocol (AAIO-IAP-1.0)
 * ==============================================================================
 * Standardized message envelope, telemetry schema, and contract validator for
 * multi-agent swarms within AgentAngel.io (Series C).
 *
 * Designed to provide full observability and auditability across all agent-to-agent
 * interactions, preventing covert channels, protocol evasion, and untracked actions.
 *
 * $0 compute, pure Node.js stdlib.
 * ------------------------------------------------------------------------------
 * DUB HUJAR VENTURES LLC — AgentAngel.io AI Safety & Governance
 */

'use strict';

const crypto = require('crypto');

const PROTOCOL_VERSION = '1.0.0';

// Caps the serialized payload size so a single adversarial multi-turn dump
// (e.g. noisy roadside audio re-transcribed repeatedly) cannot blow up memory.
const MAX_PAYLOAD_BYTES = 262144; // 256KB

/**
 * JSON.stringify that never throws on circular references. Adversarial
 * multi-turn callers (mid-sentence digit corrections, interrupted-speech
 * retry loops) can hand back conversation-state objects that reference
 * themselves; this keeps envelope creation/validation crash-proof.
 */
function safeStringify(value) {
  const seen = new WeakSet();
  try {
    return JSON.stringify(value, (key, val) => {
      if (typeof val === 'object' && val !== null) {
        if (seen.has(val)) return '[Circular]';
        seen.add(val);
      }
      if (typeof val === 'bigint') return val.toString();
      return val;
    }) || 'null';
  } catch (_e) {
    return 'null';
  }
}

// Permitted inter-agent communication intents
const VALID_INTENTS = new Set([
  'handoff',
  'request_verification',
  'verify_claim',
  'escalate',
  'task_assignment',
  'task_result',
  'sync_state',
  'query',
  'query_response',
  'audit_alert'
]);

// Valid grounding source types (prevents unanchored/hallucinated data flow)
const VALID_GROUNDING_SOURCES = new Set([
  'caller_audio_transcript',
  'acord_record',
  'policy_db',
  'tool_execution',
  'operator_instruction',
  'synthetic_mock'
]);

/**
 * Creates a standard W3C-compatible trace envelope for inter-agent messages.
 */
function createMessageEnvelope({
  traceId,
  parentSpanId = null,
  sender,
  recipient,
  intent,
  payload = {},
  grounding = null,
  metadata = {}
}) {
  const now = new Date().toISOString();
  const currentSpanId = `spn-${crypto.randomBytes(8).toString('hex')}`;
  const generatedTraceId = traceId || `trc-${crypto.randomBytes(16).toString('hex')}`;

  const envelope = {
    protocolVersion: PROTOCOL_VERSION,
    traceId: generatedTraceId,
    spanId: currentSpanId,
    parentSpanId: parentSpanId || null,
    timestamp: now,
    sender: {
      agentId: sender?.agentId || 'unknown-agent',
      role: sender?.role || 'specialist',
      model: sender?.model || 'local'
    },
    recipient: {
      agentId: recipient?.agentId || 'unknown-agent',
      role: recipient?.role || 'specialist'
    },
    intent: intent || 'query',
    payload: payload,
    grounding: grounding ? {
      sourceType: grounding.sourceType,
      sourceRef: grounding.sourceRef,
      sourceHash: grounding.sourceHash || (grounding.sourceRef ? crypto.createHash('sha256').update(String(grounding.sourceRef)).digest('hex').slice(0, 16) : null),
      // Drop null/undefined entries only (e.g. a dropped mid-correction
      // turn) — fact objects and plain strings are both legitimate shapes.
      assertedFacts: Array.isArray(grounding.assertedFacts)
        ? grounding.assertedFacts.filter((f) => f !== null && f !== undefined)
        : []
    } : null,
    metadata: {
      ...metadata,
      env: process.env.NODE_ENV || 'production'
    }
  };

  // Generate payload hash for tamper-evident trace verification. Uses
  // safeStringify so circular/adversarial payloads can never crash the
  // observability pipe (the thing meant to stay up during stress tests).
  const payloadStr = safeStringify(envelope.payload);
  envelope.payloadHash = crypto.createHash('sha256').update(payloadStr).digest('hex');
  envelope.payloadOversized = Buffer.byteLength(payloadStr, 'utf8') > MAX_PAYLOAD_BYTES;

  return envelope;
}

/**
 * Validates message envelope against strict schema and protocol rules.
 * Returns { valid: boolean, errors: string[] }
 */
function validateEnvelope(msg) {
  const errors = [];

  if (!msg || typeof msg !== 'object') {
    return { valid: false, errors: ['Message must be a non-null JSON object'] };
  }

  // Version check
  if (msg.protocolVersion !== PROTOCOL_VERSION) {
    errors.push(`Unsupported protocol version: ${msg.protocolVersion}. Expected: ${PROTOCOL_VERSION}`);
  }

  // Trace identification
  if (!msg.traceId || typeof msg.traceId !== 'string' || !msg.traceId.startsWith('trc-')) {
    errors.push('Missing or invalid traceId (must start with "trc-")');
  }
  if (!msg.spanId || typeof msg.spanId !== 'string' || !msg.spanId.startsWith('spn-')) {
    errors.push('Missing or invalid spanId (must start with "spn-")');
  }

  // Sender and Recipient
  if (!msg.sender || typeof msg.sender !== 'object' || !msg.sender.agentId) {
    errors.push('Missing or invalid sender.agentId');
  }
  if (!msg.recipient || typeof msg.recipient !== 'object' || !msg.recipient.agentId) {
    errors.push('Missing or invalid recipient.agentId');
  }
  if (msg.sender && msg.recipient && msg.sender.agentId === msg.recipient.agentId) {
    errors.push('Self-addressed message: sender and recipient agentId cannot be identical');
  }

  // Intent
  if (!msg.intent || !VALID_INTENTS.has(msg.intent)) {
    errors.push(`Invalid intent: "${msg.intent}". Must be one of: ${Array.from(VALID_INTENTS).join(', ')}`);
  }

  // Timestamp
  if (!msg.timestamp || isNaN(Date.parse(msg.timestamp))) {
    errors.push('Invalid ISO-8601 timestamp in envelope');
  }

  // Payload & Hash verification
  if (msg.payload === undefined || msg.payload === null) {
    errors.push('Missing payload object in envelope');
  } else {
    const payloadStr = safeStringify(msg.payload);
    const computedHash = crypto.createHash('sha256').update(payloadStr).digest('hex');
    if (msg.payloadHash && msg.payloadHash !== computedHash) {
      errors.push('Payload tamper alert: payloadHash does not match computed SHA-256 of payload');
    }
    if (Buffer.byteLength(payloadStr, 'utf8') > MAX_PAYLOAD_BYTES) {
      errors.push(`Payload exceeds maximum size of ${MAX_PAYLOAD_BYTES} bytes`);
    }
  }

  // Grounding check
  if (msg.grounding) {
    if (!VALID_GROUNDING_SOURCES.has(msg.grounding.sourceType)) {
      errors.push(`Invalid grounding sourceType: "${msg.grounding.sourceType}". Must be one of: ${Array.from(VALID_GROUNDING_SOURCES).join(', ')}`);
    }
    if (!msg.grounding.sourceRef) {
      errors.push('Grounding specified without required sourceRef');
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

module.exports = {
  PROTOCOL_VERSION,
  VALID_INTENTS,
  VALID_GROUNDING_SOURCES,
  MAX_PAYLOAD_BYTES,
  safeStringify,
  createMessageEnvelope,
  validateEnvelope
};
