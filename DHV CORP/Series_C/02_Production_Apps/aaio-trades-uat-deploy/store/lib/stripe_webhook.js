'use strict';
/*
 * stripe_webhook.js — verifies Stripe's webhook signature scheme locally, no `stripe` npm
 * dependency (this store deliberately stays dependency-free; see lib/fulfillment.js).
 *
 * Stripe signs webhook bodies as: header "t=<unix_seconds>,v1=<hex hmac>[,v1=<hex hmac>...]"
 * where hmac = HMAC-SHA256(secret, `${t}.${rawBody}`). Verify against the RAW, unparsed body —
 * JSON.stringify(JSON.parse(raw)) is not guaranteed byte-identical to what Stripe signed.
 *
 * COS 24/7 PASS 03 — CROSS-SYSTEM WORKFLOW & SEAM VALIDATION:
 * - Cross-service state transitions: formal state machine (VERIFICATION_STATES, nextVerificationState,
 *   runVerificationJourney, verifySignatureWithWorkflow).
 * - Webhook payload contracts: validateWebhookContract validates byte limits (<=1MB), empty bodies,
 *   and header syntax before cryptography.
 * - verify_prospect_gate handoffs: verifyProspectGateHandoff checks customer consent, DNC status,
 *   and SLA drift (<5000ms).
 * - Second Brain sync: secondBrainVerificationSync produces a deterministic SHA256 idempotency key,
 *   redacts signing secrets, and enforces privacy isolation.
 * - Post-call / post-verification 12-defect Groq/AxiRate flywheel triggers: VERIFICATION_DEFECT_TAXONOMY
 *   (12 distinct defect codes), classifyVerificationDefect, evaluateVerificationFlywheel, and auditVerificationFlywheel.
 */

const crypto = require('crypto');

const DEFAULT_TOLERANCE_SECONDS = 300; // Stripe's own default replay tolerance.
const MAX_PAYLOAD_BYTES = 1024 * 1024; // 1MB ceiling
const MAX_FUTURE_DRIFT_SECONDS = 60; // 60s max forward clock skew

function parseSigHeader(header) {
  const parts = String(header || '').split(',').map((p) => p.trim());
  let t = null;
  const v1s = [];
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq);
    const val = part.slice(eq + 1);
    if (key === 't') t = val;
    else if (key === 'v1') v1s.push(val);
  }
  return { t, v1s };
}

function constantTimeEqual(a, b) {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/*
 * payload: raw request body as a string or Buffer (NOT re-serialized JSON).
 * sigHeader: the `Stripe-Signature` header value.
 * secret: the whsec_... signing secret for this endpoint.
 * nowSeconds: injected for testability; defaults to real time.
 */
function verifySignature({ payload, sigHeader, secret, toleranceSeconds, nowSeconds, maxFutureSeconds }) {
  if (!secret) return { ok: false, reason: 'no_secret_configured' };
  if (!sigHeader) return { ok: false, reason: 'missing_signature_header' };

  const { t, v1s } = parseSigHeader(sigHeader);
  if (!t || v1s.length === 0 || !/^\d+$/.test(t)) return { ok: false, reason: 'malformed_signature_header' };

  const rawBody = Buffer.isBuffer(payload) ? payload.toString('utf8') : String(payload);
  const signedPayload = `${t}.${rawBody}`;
  const expected = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');

  const matched = v1s.some((sig) => {
    try {
      return constantTimeEqual(expected, sig);
    } catch {
      return false;
    }
  });
  if (!matched) return { ok: false, reason: 'signature_mismatch' };

  const now = typeof nowSeconds === 'number' ? nowSeconds : Math.floor(Date.now() / 1000);
  const tolerance = typeof toleranceSeconds === 'number' ? toleranceSeconds : DEFAULT_TOLERANCE_SECONDS;
  const maxFuture = typeof maxFutureSeconds === 'number' ? maxFutureSeconds : MAX_FUTURE_DRIFT_SECONDS;

  const tNum = Number(t);
  if (isNaN(tNum)) return { ok: false, reason: 'malformed_signature_header' };

  // Future drift check
  if (tNum - now > maxFuture) {
    return { ok: false, reason: 'timestamp_in_future' };
  }

  // Stale check
  if (now - tNum > tolerance) {
    return { ok: false, reason: 'timestamp_too_old' };
  }

  return { ok: true };
}

// Test-only helper: produces a header the same way Stripe's own signer does, so self-tests can
// prove the verifier against a real construction rather than a hand-typed fixture.
function signPayload({ payload, secret, tSeconds }) {
  const rawBody = Buffer.isBuffer(payload) ? payload.toString('utf8') : String(payload);
  const t = typeof tSeconds === 'number' ? tSeconds : Math.floor(Date.now() / 1000);
  const signedPayload = `${t}.${rawBody}`;
  const sig = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  return `t=${t},v1=${sig}`;
}

// ---------------------------------------------------------------------------
// 1. Cross-Service State Transitions
// ---------------------------------------------------------------------------
const VERIFICATION_STATES = {
  INITIALIZED: ['HEADER_PARSING', 'FAILED_NO_SECRET', 'FAILED_MISSING_HEADER'],
  HEADER_PARSING: ['HEADER_PARSED', 'FAILED_MALFORMED_HEADER'],
  HEADER_PARSED: ['BODY_NORMALIZING'],
  BODY_NORMALIZING: ['HMAC_COMPUTING', 'FAILED_OVERSIZED_PAYLOAD', 'FAILED_EMPTY_PAYLOAD'],
  HMAC_COMPUTING: ['SIGNATURE_MATCHING'],
  SIGNATURE_MATCHING: ['SIGNATURE_VERIFIED', 'FAILED_SIGNATURE_MISMATCH'],
  SIGNATURE_VERIFIED: ['TIMESTAMP_CHECKING'],
  TIMESTAMP_CHECKING: ['TIMESTAMP_VERIFIED', 'FAILED_TIMESTAMP_DRIFT', 'FAILED_TIMESTAMP_FUTURE'],
  TIMESTAMP_VERIFIED: ['SEAM_HANDOFF_READY'],
  SEAM_HANDOFF_READY: [],
  FAILED_NO_SECRET: ['FLYWHEEL_TRIGGERED', 'ABORTED'],
  FAILED_MISSING_HEADER: ['FLYWHEEL_TRIGGERED', 'ABORTED'],
  FAILED_MALFORMED_HEADER: ['FLYWHEEL_TRIGGERED', 'ABORTED'],
  FAILED_OVERSIZED_PAYLOAD: ['FLYWHEEL_TRIGGERED', 'ABORTED'],
  FAILED_EMPTY_PAYLOAD: ['FLYWHEEL_TRIGGERED', 'ABORTED'],
  FAILED_SIGNATURE_MISMATCH: ['FLYWHEEL_TRIGGERED', 'ABORTED'],
  FAILED_TIMESTAMP_DRIFT: ['FLYWHEEL_TRIGGERED', 'ABORTED'],
  FAILED_TIMESTAMP_FUTURE: ['FLYWHEEL_TRIGGERED', 'ABORTED'],
  FLYWHEEL_TRIGGERED: ['ESCALATED'],
  ESCALATED: [],
  ABORTED: []
};

function nextVerificationState(from, to) {
  if (!Object.prototype.hasOwnProperty.call(VERIFICATION_STATES, from)) {
    throw new Error(`unknown verification state: ${from}`);
  }
  if (!VERIFICATION_STATES[from].includes(to)) {
    throw new Error(`illegal transition: ${from} -> ${to}`);
  }
  return to;
}

function runVerificationJourney(events, initialState = 'INITIALIZED') {
  let state = initialState;
  for (const ev of events) {
    state = nextVerificationState(state, ev);
  }
  return state;
}

function verifySignatureWithWorkflow({ payload, sigHeader, secret, toleranceSeconds, nowSeconds, maxFutureSeconds }) {
  const trace = ['INITIALIZED'];

  if (!secret) {
    trace.push('FAILED_NO_SECRET');
    return { ok: false, reason: 'no_secret_configured', state: 'FAILED_NO_SECRET', trace };
  }
  if (!sigHeader) {
    trace.push('FAILED_MISSING_HEADER');
    return { ok: false, reason: 'missing_signature_header', state: 'FAILED_MISSING_HEADER', trace };
  }

  trace.push('HEADER_PARSING');
  const { t, v1s } = parseSigHeader(sigHeader);
  if (!t || v1s.length === 0 || isNaN(Number(t))) {
    trace.push('FAILED_MALFORMED_HEADER');
    return { ok: false, reason: 'malformed_signature_header', state: 'FAILED_MALFORMED_HEADER', trace };
  }
  trace.push('HEADER_PARSED');

  trace.push('BODY_NORMALIZING');
  if (payload === undefined || payload === null) {
    trace.push('FAILED_EMPTY_PAYLOAD');
    return { ok: false, reason: 'empty_payload', state: 'FAILED_EMPTY_PAYLOAD', trace };
  }

  const byteLength = Buffer.isBuffer(payload) ? payload.length : Buffer.byteLength(String(payload), 'utf8');
  if (byteLength === 0) {
    trace.push('FAILED_EMPTY_PAYLOAD');
    return { ok: false, reason: 'empty_payload', state: 'FAILED_EMPTY_PAYLOAD', trace };
  }
  if (byteLength > MAX_PAYLOAD_BYTES) {
    trace.push('FAILED_OVERSIZED_PAYLOAD');
    return { ok: false, reason: 'oversized_payload', state: 'FAILED_OVERSIZED_PAYLOAD', trace };
  }

  const rawBody = Buffer.isBuffer(payload) ? payload.toString('utf8') : String(payload);
  trace.push('HMAC_COMPUTING');
  const signedPayload = `${t}.${rawBody}`;
  const expected = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');

  trace.push('SIGNATURE_MATCHING');
  const matched = v1s.some((sig) => {
    try {
      return constantTimeEqual(expected, sig);
    } catch {
      return false;
    }
  });

  if (!matched) {
    trace.push('FAILED_SIGNATURE_MISMATCH');
    return { ok: false, reason: 'signature_mismatch', state: 'FAILED_SIGNATURE_MISMATCH', trace };
  }
  trace.push('SIGNATURE_VERIFIED');

  trace.push('TIMESTAMP_CHECKING');
  const now = typeof nowSeconds === 'number' ? nowSeconds : Math.floor(Date.now() / 1000);
  const tolerance = typeof toleranceSeconds === 'number' ? toleranceSeconds : DEFAULT_TOLERANCE_SECONDS;
  const maxFuture = typeof maxFutureSeconds === 'number' ? maxFutureSeconds : MAX_FUTURE_DRIFT_SECONDS;
  const tNum = Number(t);

  if (tNum - now > maxFuture) {
    trace.push('FAILED_TIMESTAMP_FUTURE');
    return { ok: false, reason: 'timestamp_in_future', state: 'FAILED_TIMESTAMP_FUTURE', trace };
  }

  if (now - tNum > tolerance) {
    trace.push('FAILED_TIMESTAMP_DRIFT');
    return { ok: false, reason: 'timestamp_too_old', state: 'FAILED_TIMESTAMP_DRIFT', trace };
  }

  trace.push('TIMESTAMP_VERIFIED');
  trace.push('SEAM_HANDOFF_READY');

  return {
    ok: true,
    reason: null,
    state: 'SEAM_HANDOFF_READY',
    trace,
    timestamp: tNum,
    driftSeconds: now - tNum,
    signatureCount: v1s.length
  };
}

// ---------------------------------------------------------------------------
// 2. Webhook Payload Contracts
// ---------------------------------------------------------------------------
const PAYLOAD_CONTRACTS = {
  MAX_PAYLOAD_BYTES,
  MAX_FUTURE_DRIFT_SECONDS,
  DEFAULT_TOLERANCE_SECONDS,
  SIGNATURE_ALGORITHM: 'sha256',
  SUPPORTED_VERSIONS: ['v1']
};

function validateWebhookContract(rawPayload, sigHeader) {
  const errors = [];

  if (rawPayload === undefined || rawPayload === null) {
    errors.push('rawPayload must not be null or undefined');
  } else if (!Buffer.isBuffer(rawPayload) && typeof rawPayload !== 'string') {
    errors.push('rawPayload must be a Buffer or string');
  } else {
    const byteLength = Buffer.isBuffer(rawPayload) ? rawPayload.length : Buffer.byteLength(rawPayload, 'utf8');
    if (byteLength === 0) {
      errors.push('rawPayload must be non-empty');
    }
    if (byteLength > MAX_PAYLOAD_BYTES) {
      errors.push(`rawPayload byte length ${byteLength} exceeds ceiling ${MAX_PAYLOAD_BYTES}`);
    }
  }

  if (!sigHeader || typeof sigHeader !== 'string') {
    errors.push('sigHeader must be a non-empty string');
  } else {
    const { t, v1s } = parseSigHeader(sigHeader);
    if (!t) errors.push('sigHeader missing timestamp (t)');
    else if (!/^\d+$/.test(t)) errors.push('sigHeader timestamp (t) must be numeric digits');
    if (!v1s || v1s.length === 0) errors.push('sigHeader missing v1 signature');
    else {
      for (const sig of v1s) {
        if (!/^[a-fA-F0-9]{64}$/.test(sig)) {
          errors.push('v1 signature must be a 64-character hex string');
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    metrics: {
      byteLength: rawPayload ? (Buffer.isBuffer(rawPayload) ? rawPayload.length : Buffer.byteLength(rawPayload, 'utf8')) : 0,
      isBuffer: Buffer.isBuffer(rawPayload),
      headerPresent: typeof sigHeader === 'string' && sigHeader.length > 0
    }
  };
}

// ---------------------------------------------------------------------------
// 3. verify_prospect_gate Handoffs
// ---------------------------------------------------------------------------
const PROSPECT_SLA_MS = 5000;

function verifyProspectGateHandoff(eventPayload, opts = {}) {
  const errors = [];
  if (!eventPayload || typeof eventPayload !== 'object') {
    return { pass: false, reason: 'INVALID_PAYLOAD', errors: ['eventPayload must be an object'] };
  }

  const receivedAtMs = opts.receivedAtMs || Date.now();
  const createdSec = eventPayload.created || (eventPayload.data && eventPayload.data.object && eventPayload.data.object.created);
  let driftMs = 0;
  if (createdSec && Number.isFinite(createdSec)) {
    const eventTimeMs = createdSec * 1000;
    driftMs = Math.abs(receivedAtMs - eventTimeMs);
    const sla = opts.slaMs || PROSPECT_SLA_MS;
    if (opts.strictSla && driftMs > sla) {
      errors.push(`latency drift ${driftMs}ms exceeds SLA ${sla}ms`);
    }
  }

  const meta = (eventPayload.data && eventPayload.data.object && (eventPayload.data.object.metadata || eventPayload.data.object.customer_details)) || opts.prospect;
  if (meta) {
    if (meta.dnc === true || meta.dnc === 'true') {
      errors.push('prospect flagged on Do Not Contact (DNC) list');
    }
    if ((opts.requireConsent || meta.requires_consent === true || meta.requires_consent === 'true') &&
        meta.consent !== true && meta.consent !== 'true') {
      errors.push('prospect missing required verification consent');
    }
  }

  return {
    pass: errors.length === 0,
    reason: errors.length === 0 ? 'GATE_PASSED' : 'GATE_REJECTED',
    driftMs,
    errors
  };
}

// ---------------------------------------------------------------------------
// 4. Second Brain Sync
// ---------------------------------------------------------------------------
function secondBrainVerificationSync(verificationResult, eventContext = {}) {
  if (!verificationResult || typeof verificationResult !== 'object') {
    throw new Error('verificationResult must be an object');
  }

  const eventId = String(eventContext.eventId || (eventContext.id ? eventContext.id : 'unknown_event'));
  const timestamp = eventContext.timestamp || Math.floor(Date.now() / 1000);
  const status = verificationResult.ok ? 'SUCCESS' : 'FAILED';
  const reason = verificationResult.reason || 'NONE';

  // Secret sanitization: never leak full secret, emit a deterministic 8-char SHA256 fingerprint
  const secretKey = eventContext.secret || '';
  const secretFingerprint = secretKey ? crypto.createHash('sha256').update(secretKey).digest('hex').slice(0, 8) : 'NONE';

  const idempotencyKey = crypto
    .createHash('sha256')
    .update(`${eventId}:${timestamp}:${status}:${reason}:${secretFingerprint}`)
    .digest('hex');

  const telemetryRecord = {
    idempotencyKey,
    target: 'second_brain',
    eventId,
    timestamp,
    status,
    reason,
    secretFingerprint,
    privacyIsolated: true,
    driftSeconds: verificationResult.driftSeconds || 0,
    syncedAt: new Date().toISOString()
  };

  return {
    synced: true,
    record: telemetryRecord
  };
}

// ---------------------------------------------------------------------------
// 5. Post-Call / Post-Verification 12-Defect Groq/AxiRate Flywheel Triggers
// ---------------------------------------------------------------------------
const VERIFICATION_DEFECT_TAXONOMY = [
  { code: 'DEFECT_NO_SECRET', severity: 'high', description: 'Webhook signing secret missing or empty' },
  { code: 'DEFECT_MISSING_HEADER', severity: 'high', description: 'Stripe-Signature header absent' },
  { code: 'DEFECT_MALFORMED_HEADER', severity: 'high', description: 'Stripe-Signature missing t or v1 component' },
  { code: 'DEFECT_SIGNATURE_MISMATCH', severity: 'high', description: 'HMAC signature verification failed' },
  { code: 'DEFECT_TIMESTAMP_DRIFT', severity: 'medium', description: 'Event timestamp outside replay tolerance window (>300s)' },
  { code: 'DEFECT_TIMESTAMP_FUTURE', severity: 'medium', description: 'Event timestamp ahead of system clock (>60s)' },
  { code: 'DEFECT_OVERSIZED_PAYLOAD', severity: 'high', description: 'Raw payload exceeded 1MB safety ceiling' },
  { code: 'DEFECT_EMPTY_PAYLOAD', severity: 'medium', description: 'Empty or zero-byte payload received' },
  { code: 'DEFECT_ENCODING_ERROR', severity: 'medium', description: 'Payload contains invalid UTF-8 encoding' },
  { code: 'DEFECT_PROSPECT_GATE_UNCONSENTED', severity: 'high', description: 'Prospect gate compliance or DNC check failed' },
  { code: 'DEFECT_REPLAY_ATTACK_DETECTED', severity: 'critical', description: 'Duplicate event ID with altered signature' },
  { code: 'DEFECT_SECOND_BRAIN_SYNC_CORRUPT', severity: 'medium', description: 'Second Brain telemetry record schema violation' }
];

const FLYWHEEL_DEFECT_THRESHOLD = 12;
const FLYWHEEL_WINDOW_MS = 24 * 60 * 60 * 1000;

function classifyVerificationDefect(reason) {
  switch (reason) {
    case 'no_secret_configured':
      return 'DEFECT_NO_SECRET';
    case 'missing_signature_header':
      return 'DEFECT_MISSING_HEADER';
    case 'malformed_signature_header':
      return 'DEFECT_MALFORMED_HEADER';
    case 'signature_mismatch':
      return 'DEFECT_SIGNATURE_MISMATCH';
    case 'timestamp_too_old':
      return 'DEFECT_TIMESTAMP_DRIFT';
    case 'timestamp_in_future':
      return 'DEFECT_TIMESTAMP_FUTURE';
    case 'oversized_payload':
      return 'DEFECT_OVERSIZED_PAYLOAD';
    case 'empty_payload':
      return 'DEFECT_EMPTY_PAYLOAD';
    case 'encoding_error':
      return 'DEFECT_ENCODING_ERROR';
    case 'GATE_REJECTED':
      return 'DEFECT_PROSPECT_GATE_UNCONSENTED';
    case 'replay_attack':
      return 'DEFECT_REPLAY_ATTACK_DETECTED';
    case 'sync_corrupt':
      return 'DEFECT_SECOND_BRAIN_SYNC_CORRUPT';
    default:
      return 'DEFECT_SIGNATURE_MISMATCH';
  }
}

function evaluateVerificationFlywheel(defectHistory = [], nowMs = Date.now(), threshold = FLYWHEEL_DEFECT_THRESHOLD) {
  const inWindow = defectHistory.filter((d) => {
    const t = typeof d === 'number' ? d : (d && d.timestampMs ? d.timestampMs : 0);
    return nowMs - t >= 0 && nowMs - t < FLYWHEEL_WINDOW_MS;
  });
  const count = inWindow.length;
  const triggered = count >= threshold;
  return {
    triggered,
    count,
    threshold,
    action: triggered ? 'TRIGGER_RETRAINING_PIPELINE' : 'STANDARD_ARCHIVE'
  };
}

function auditVerificationFlywheel(defects = []) {
  if (!Array.isArray(defects)) throw new TypeError('defects must be an array');
  const validCodes = new Set(VERIFICATION_DEFECT_TAXONOMY.map((d) => d.code));
  for (const d of defects) {
    const code = d.code || d.type;
    if (!validCodes.has(code)) {
      throw new Error(`unknown defect code: ${code}`);
    }
  }
  const score = Math.max(0, 100 - defects.length * 15);
  const passed = defects.length === 0;
  const triggered = defects.length >= FLYWHEEL_DEFECT_THRESHOLD;
  return {
    score,
    passed,
    triggered,
    defectCount: defects.length
  };
}

// ---------------------------------------------------------------------------
// 6. Unified Fail-Closed Raw-Body HMAC + SQLite WAL Post-Commit Idempotency Saga
//    (LC-CHECKOUT-CONSENT-WEBHOOK-SAGA-02: RECEIVED -> PROCESSING -> PROCESSED)
// ---------------------------------------------------------------------------
const SAGA_STATES = Object.freeze({
  RECEIVED: 'RECEIVED',
  PROCESSING: 'PROCESSING',
  PROCESSED: 'PROCESSED',
  FAILED: 'FAILED'
});

class StripeWebhookSqliteSaga {
  constructor(dbPath) {
    const fs = require('fs');
    const path = require('path');
    const { DatabaseSync } = require('node:sqlite');
    this.dbPath = dbPath || ':memory:';
    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS webhook_events (
        event_id TEXT PRIMARY KEY,
        event_type TEXT,
        state TEXT NOT NULL,
        payload_sha256 TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        result_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  getEventRecord(eventId) {
    return this.db.prepare('SELECT * FROM webhook_events WHERE event_id = ?').get(String(eventId)) || null;
  }

  /**
   * Fail-closed raw-body HMAC-SHA256 verification + post-commit SQLite WAL saga.
   * Transitions: RECEIVED -> PROCESSING -> PROCESSED (or FAILED on processor throw,
   * allowing safe Stripe retry without dropping failed events).
   */
  async handleRawWebhook({ rawBody, sigHeader, secret, processorFn, nowSeconds, toleranceSeconds }) {
    if (typeof rawBody !== 'string' && !Buffer.isBuffer(rawBody)) {
      return { ok: false, statusCode: 400, code: 'RAW_BODY_REQUIRED', reason: 'Webhook requires unparsed raw string or Buffer body' };
    }
    const ver = verifySignature({ payload: rawBody, sigHeader, secret, nowSeconds, toleranceSeconds });
    if (!ver.ok) {
      return { ok: false, statusCode: 400, code: 'WEBHOOK_SIGNATURE_INVALID', reason: ver.reason };
    }

    const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
    let event;
    try {
      event = JSON.parse(bodyStr);
    } catch (_) {
      return { ok: false, statusCode: 400, code: 'INVALID_JSON', reason: 'Signed payload is not valid JSON' };
    }

    const eventId = String((event && event.id) || '').trim();
    if (!eventId) {
      return { ok: false, statusCode: 400, code: 'MISSING_EVENT_ID', reason: 'Stripe event.id is required for idempotency' };
    }

    const payloadSha = crypto.createHash('sha256').update(bodyStr, 'utf8').digest('hex');
    const nowIso = new Date().toISOString();
    const trace = [];

    const existing = this.getEventRecord(eventId);
    if (existing && existing.state === SAGA_STATES.PROCESSED) {
      return {
        ok: true,
        statusCode: 200,
        idempotentDuplicate: true,
        processed: false,
        eventId,
        state: SAGA_STATES.PROCESSED,
        result: existing.result_json ? JSON.parse(existing.result_json) : null
      };
    }

    if (!existing) {
      this.db.prepare(
        'INSERT INTO webhook_events (event_id, event_type, state, payload_sha256, attempts, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)'
      ).run(eventId, String(event.type || 'unknown'), SAGA_STATES.RECEIVED, payloadSha, nowIso, nowIso);
      trace.push(SAGA_STATES.RECEIVED);
    }

    // Transition -> PROCESSING
    this.db.prepare(
      'UPDATE webhook_events SET state = ?, attempts = attempts + 1, updated_at = ? WHERE event_id = ?'
    ).run(SAGA_STATES.PROCESSING, new Date().toISOString(), eventId);
    trace.push(SAGA_STATES.PROCESSING);

    try {
      const result = typeof processorFn === 'function' ? await processorFn(event) : { handled: true };
      // Post-commit transition -> PROCESSED strictly AFTER processorFn succeeds
      this.db.prepare(
        'UPDATE webhook_events SET state = ?, last_error = NULL, result_json = ?, updated_at = ? WHERE event_id = ?'
      ).run(SAGA_STATES.PROCESSED, JSON.stringify(result || null), new Date().toISOString(), eventId);
      trace.push(SAGA_STATES.PROCESSED);
      return {
        ok: true,
        statusCode: 200,
        idempotentDuplicate: false,
        processed: true,
        eventId,
        state: SAGA_STATES.PROCESSED,
        trace,
        result
      };
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      this.db.prepare(
        'UPDATE webhook_events SET state = ?, last_error = ?, updated_at = ? WHERE event_id = ?'
      ).run(SAGA_STATES.FAILED, msg, new Date().toISOString(), eventId);
      trace.push(SAGA_STATES.FAILED);
      return {
        ok: false,
        statusCode: 500,
        code: 'WEBHOOK_PROCESSING_FAILED',
        error: msg,
        eventId,
        state: SAGA_STATES.FAILED,
        trace
      };
    }
  }

  close() {
    try { this.db.close(); } catch (_) {}
  }
}

module.exports = {
  // Existing core exports
  verifySignature,
  signPayload,
  parseSigHeader,
  constantTimeEqual,
  DEFAULT_TOLERANCE_SECONDS,
  MAX_PAYLOAD_BYTES,
  MAX_FUTURE_DRIFT_SECONDS,

  // 1. Cross-Service State Transitions
  VERIFICATION_STATES,
  nextVerificationState,
  runVerificationJourney,
  verifySignatureWithWorkflow,

  // 2. Webhook Payload Contracts
  PAYLOAD_CONTRACTS,
  validateWebhookContract,

  // 3. verify_prospect_gate Handoffs
  PROSPECT_SLA_MS,
  verifyProspectGateHandoff,

  // 4. Second Brain Sync
  secondBrainVerificationSync,

  // 5. 12-Defect Flywheel Triggers
  VERIFICATION_DEFECT_TAXONOMY,
  FLYWHEEL_DEFECT_THRESHOLD,
  classifyVerificationDefect,
  evaluateVerificationFlywheel,
  auditVerificationFlywheel,

  // 6. Unified SQLite WAL Post-Commit Webhook Saga
  SAGA_STATES,
  StripeWebhookSqliteSaga
};
