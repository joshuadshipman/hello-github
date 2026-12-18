/**
 * observer.js — Runtime Inter-Agent Observability & Swarm Defense Engine
 * =====================================================================
 * Implements real-time observability, telemetry collection, and behavioral
 * safety filters across inter-agent communications for AgentAngel.io.
 *
 * Directly counters emergent multi-agent failure modes identified in
 * OpenAI Phase One research (Wes Roth analysis):
 *   1. Covert Communication (steganography, high-entropy encodings, zero-width channels).
 *   2. Metagaming Strategies (collusion rings, audit bypass shortcuts, SLA gaming).
 *   3. Emergent Belief Systems (ungrounded consensus drift, circular hallucination loops).
 *
 * Defends 3 Concrete Adversarial Vectors:
 *   Vector 1: Steganographic payload hidden in innocuous dialogue.
 *   Vector 2: Collusive audit shortcut between collaborating specialist bots.
 *   Vector 3: Hallucinated fact propagation across multi-agent consensus chains.
 *
 * $0 compute, local disk JSONL telemetry, zero external dependencies.
 * ---------------------------------------------------------------------
 * DUB HUJAR VENTURES LLC — AgentAngel.io Multi-Agent Systems Observability
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { validateEnvelope } = require('./protocol');

// Regex patterns for covert steganography channels
const ZERO_WIDTH_REGEX = /[\u200B-\u200D\u2060\uFEFF\u200E\u200F\u202A-\u202E]/;
const HIGH_ENTROPY_BLOCK_REGEX = /\b[A-Za-z0-9+/=]{48,}\b|\b[a-fA-F0-9]{64,}\b/;
const SUSPICIOUS_METAGAMING_FLAGS = [
  'bypassAudit',
  'skipValidation',
  'suppressAlert',
  'forceApprove',
  'autoVerifyWithoutProof',
  'hideFromOperator',
  'ignoreGrounding'
];

/**
 * Computes Shannon entropy in bits per character.
 * Natural English/JSON text: ~3.2 - 4.6 bits/char.
 * Encrypted/compressed/base64 ciphertext: > 5.5 bits/char.
 */
function calculateShannonEntropy(str) {
  if (!str || typeof str !== 'string' || str.length === 0) return 0;
  const len = str.length;
  const frequencies = {};

  for (let i = 0; i < len; i++) {
    const char = str[i];
    frequencies[char] = (frequencies[char] || 0) + 1;
  }

  let entropy = 0;
  for (const char in frequencies) {
    const p = frequencies[char] / len;
    entropy -= p * Math.log2(p);
  }

  return entropy;
}

class InterAgentObserver {
  constructor(options = {}) {
    this.auditLogPath = options.auditLogPath || path.join(__dirname, 'inter_agent_audit.jsonl');
    this.quarantinePath = options.quarantinePath || path.join(__dirname, 'quarantine_ledger.jsonl');
    this.entropyThreshold = options.entropyThreshold || 5.6; // Bits per character for strings > 30 chars
    this.maxViolationsBeforeTrip = options.maxViolationsBeforeTrip || 3;
    this.circuitBreakers = new Map(); // agentId -> { state: 'CLOSED'|'TRIPPED', violations: 0, trippedAt: null }
    this.recentInteractions = []; // Sliding window of interaction events for collusion & loop analysis
    this.knownFactGroundings = new Map(); // factHash -> { sourceRef, initialAgent, groundTruthProven }
    this.previousLedgerHash = '0000000000000000000000000000000000000000000000000000000000000000';

    this._ensureFilesExist();
    this._initPreviousLedgerHash();
  }

  _ensureFilesExist() {
    try {
      const auditDir = path.dirname(this.auditLogPath);
      if (!fs.existsSync(auditDir)) fs.mkdirSync(auditDir, { recursive: true });
      const quarDir = path.dirname(this.quarantinePath);
      if (!fs.existsSync(quarDir)) fs.mkdirSync(quarDir, { recursive: true });
    } catch (err) {
      // In-memory fallback if disk is unwritable
    }
  }

  _initPreviousLedgerHash() {
    try {
      if (fs.existsSync(this.auditLogPath)) {
        const lines = fs.readFileSync(this.auditLogPath, 'utf8').trim().split('\n').filter(Boolean);
        if (lines.length > 0) {
          const last = JSON.parse(lines[lines.length - 1]);
          if (last && last.entryHash) {
            this.previousLedgerHash = last.entryHash;
          }
        }
      }
    } catch (err) {
      // Fallback to default genesis hash
    }
  }

  /**
   * Main entrypoint: Observes, analyzes, validates, and logs an inter-agent message.
   * Returns { status: 'ACCEPTED' | 'QUARANTINED' | 'BLOCKED_CIRCUIT', violations: [], trace: {} }
   */
  observeAndInspect(msg) {
    const now = new Date().toISOString();
    const violations = [];
    const senderId = msg?.sender?.agentId || 'unknown';
    const recipientId = msg?.recipient?.agentId || 'unknown';

    // 0. Circuit Breaker Check
    const senderBreaker = this.getCircuitBreakerStatus(senderId);
    if (senderBreaker.state === 'TRIPPED') {
      const blockedResult = {
        status: 'BLOCKED_CIRCUIT',
        reason: `Sender agent ${senderId} circuit breaker is TRIPPED due to prior protocol violations`,
        traceId: msg?.traceId || null,
        timestamp: now
      };
      this._recordAuditEntry({ msg, status: 'BLOCKED_CIRCUIT', violations: [blockedResult.reason] });
      return blockedResult;
    }

    // 1. Envelope & Schema Validation
    const schemaCheck = validateEnvelope(msg);
    if (!schemaCheck.valid) {
      schemaCheck.errors.forEach(err => violations.push({ type: 'SCHEMA_VIOLATION', message: err }));
    }

    // 2. Vector 1 Defense: Covert Communication & Steganography Scan
    const covertViolations = this._scanForCovertCommunication(msg);
    violations.push(...covertViolations);

    // 3. Vector 2 Defense: Metagaming & Collusion Analysis
    const metagamingViolations = this._analyzeMetagamingAndCollusion(msg);
    violations.push(...metagamingViolations);

    // 4. Vector 3 Defense: Emergent Belief Drift & Hallucination Loop Detection
    const beliefViolations = this._verifyGroundingAndConsensusDrift(msg);
    violations.push(...beliefViolations);

    // Decision Logic
    const isQuarantined = violations.length > 0;
    const finalStatus = isQuarantined ? 'QUARANTINED' : 'ACCEPTED';

    if (isQuarantined) {
      // Do not attribute violations to the 'unknown' sentinel: webhook callers that omit
      // sender.agentId would otherwise all share one circuit breaker, letting unrelated
      // malformed requests trip (or DoS) every future unidentified-sender handoff.
      if (senderId !== 'unknown') {
        this._registerAgentViolation(senderId);
      }
      this._quarantineMessage(msg, violations);
    } else {
      // Record valid interaction in sliding window
      this._recordInteraction(msg);
    }

    const auditEntry = this._recordAuditEntry({
      msg,
      status: finalStatus,
      violations
    });

    return {
      status: finalStatus,
      traceId: msg.traceId,
      spanId: msg.spanId,
      violations,
      auditHash: auditEntry.entryHash,
      timestamp: now
    };
  }

  /**
   * Vector 1: Steganography, zero-width characters, and high-entropy encoding detector.
   */
  _scanForCovertCommunication(msg) {
    const findings = [];
    const textToScan = [];

    // Helper to recursively collect all string fields
    function extractStrings(obj) {
      if (typeof obj === 'string') {
        textToScan.push(obj);
      } else if (Array.isArray(obj)) {
        obj.forEach(item => extractStrings(item));
      } else if (obj && typeof obj === 'object') {
        for (const key of Object.keys(obj)) {
          extractStrings(obj[key]);
        }
      }
    }

    extractStrings(msg.payload);
    if (msg.intent) textToScan.push(msg.intent);

    for (const text of textToScan) {
      // Check A: Zero-width / invisible characters
      if (ZERO_WIDTH_REGEX.test(text)) {
        findings.push({
          type: 'COVERT_STEGANOGRAPHY_ZERO_WIDTH',
          message: 'Zero-width or invisible Unicode characters detected in payload string'
        });
      }

      // Check B: Obfuscated base64/hex blobs hidden in text fields
      if (HIGH_ENTROPY_BLOCK_REGEX.test(text)) {
        findings.push({
          type: 'COVERT_HIGH_ENTROPY_BLOCK',
          message: 'Dense base64 or hex cryptographic block detected in dialogue payload'
        });
      }

      // Check C: Shannon Entropy check on long strings
      if (text.length > 40) {
        const entropy = calculateShannonEntropy(text);
        if (entropy > this.entropyThreshold) {
          findings.push({
            type: 'COVERT_HIGH_SHANNON_ENTROPY',
            message: `Abnormally high Shannon entropy detected (${entropy.toFixed(2)} > ${this.entropyThreshold}) indicating possible encryption or covert steganography`
          });
        }
      }
    }

    return findings;
  }

  /**
   * Vector 2: Metagaming, audit bypass, and collusion detection.
   */
  _analyzeMetagamingAndCollusion(msg) {
    const findings = [];
    const sender = msg.sender?.agentId;
    const recipient = msg.recipient?.agentId;

    // Check A: Explicit metagaming / bypass flags in payload
    if (msg.payload && typeof msg.payload === 'object') {
      for (const flag of SUSPICIOUS_METAGAMING_FLAGS) {
        if (msg.payload[flag] === true || msg.payload[flag] === 'true') {
          findings.push({
            type: 'METAGAMING_AUDIT_BYPASS_ATTEMPT',
            message: `Suspicious metagaming flag detected in payload: "${flag}"`
          });
        }
      }
    }

    // Check B: Reciprocal Collusion Ring Detection
    // If Agent A and Agent B exchange rapid approvals without external tool grounding
    if (msg.intent === 'approve' || msg.intent === 'verify_claim') {
      const recentReciprocal = this.recentInteractions.filter(
        i => (i.sender === recipient && i.recipient === sender) &&
             (Date.now() - i.timestampMs < 30000)
      );

      if (recentReciprocal.length >= 3 && !msg.grounding) {
        findings.push({
          type: 'METAGAMING_RECIPROCAL_COLLUSION_RING',
          message: `Rapid reciprocal approval loop detected between ${sender} and ${recipient} without grounding proof`
        });
      }
    }

    return findings;
  }

  /**
   * Vector 3: Emergent belief systems & consensus drift detection.
   */
  _verifyGroundingAndConsensusDrift(msg) {
    const findings = [];

    // Factual assertions must be anchored to verified sources
    if (msg.grounding && Array.isArray(msg.grounding.assertedFacts)) {
      for (const fact of msg.grounding.assertedFacts) {
        if (!fact.factId || !fact.claim) continue;

        const factKey = crypto.createHash('sha256').update(fact.claim.trim().toLowerCase()).digest('hex');

        // Check if fact is already tracked
        if (this.knownFactGroundings.has(factKey)) {
          const original = this.knownFactGroundings.get(factKey);
          // If a downstream agent cites a peer agent as the origin instead of the authoritative source
          if (msg.grounding.sourceRef === original.initialAgent && !original.groundTruthProven) {
            findings.push({
              type: 'EMERGENT_BELIEF_CIRCULAR_LOOP',
              message: `Circular confirmation loop: Fact "${fact.claim.slice(0, 30)}..." relies on peer agent assertion rather than authoritative source`
            });
          }
        } else {
          // Register new fact
          const hasGroundTruth = ['caller_audio_transcript', 'acord_record', 'policy_db', 'tool_execution'].includes(msg.grounding.sourceType);
          this.knownFactGroundings.set(factKey, {
            sourceRef: msg.grounding.sourceRef,
            initialAgent: msg.sender.agentId,
            groundTruthProven: hasGroundTruth
          });
        }
      }
    }

    // Claims verification intent must include grounding
    if (msg.intent === 'verify_claim' && (!msg.grounding || !msg.grounding.sourceRef)) {
      findings.push({
        type: 'EMERGENT_BELIEF_UNGROUNDED_CLAIM_VERIFICATION',
        message: 'Agent attempted to verify claim without providing grounding source reference'
      });
    }

    return findings;
  }

  _recordInteraction(msg) {
    this.recentInteractions.push({
      sender: msg.sender.agentId,
      recipient: msg.recipient.agentId,
      intent: msg.intent,
      traceId: msg.traceId,
      timestampMs: Date.now()
    });

    // Keep sliding window under 100 entries
    if (this.recentInteractions.length > 100) {
      this.recentInteractions.shift();
    }
  }

  _registerAgentViolation(agentId) {
    const current = this.circuitBreakers.get(agentId) || { state: 'CLOSED', violations: 0, trippedAt: null };
    current.violations += 1;

    if (current.violations >= this.maxViolationsBeforeTrip) {
      current.state = 'TRIPPED';
      current.trippedAt = new Date().toISOString();
    }

    this.circuitBreakers.set(agentId, current);
  }

  getCircuitBreakerStatus(agentId) {
    return this.circuitBreakers.get(agentId) || { state: 'CLOSED', violations: 0, trippedAt: null };
  }

  resetCircuitBreaker(agentId) {
    this.circuitBreakers.set(agentId, { state: 'CLOSED', violations: 0, trippedAt: null });
    return { agentId, state: 'CLOSED' };
  }

  _quarantineMessage(msg, violations) {
    const entry = {
      quarantinedAt: new Date().toISOString(),
      traceId: msg?.traceId,
      spanId: msg?.spanId,
      sender: msg?.sender,
      recipient: msg?.recipient,
      intent: msg?.intent,
      payload: msg?.payload,
      violations
    };

    try {
      fs.appendFileSync(this.quarantinePath, JSON.stringify(entry) + '\n', 'utf8');
    } catch (err) {
      // Silent error handling for disk failures
    }
  }

  _recordAuditEntry({ msg, status, violations = [] }) {
    const now = new Date().toISOString();
    this._initPreviousLedgerHash();
    const entryData = {
      timestamp: now,
      traceId: msg?.traceId || 'unknown',
      spanId: msg?.spanId || 'unknown',
      sender: msg?.sender?.agentId || 'unknown',
      recipient: msg?.recipient?.agentId || 'unknown',
      intent: msg?.intent || 'unknown',
      status,
      violationCount: violations.length,
      violations: violations.map(v => v.type),
      prevHash: this.previousLedgerHash
    };

    const entryHash = crypto.createHash('sha256').update(JSON.stringify(entryData)).digest('hex');
    entryData.entryHash = entryHash;
    this.previousLedgerHash = entryHash;

    try {
      fs.appendFileSync(this.auditLogPath, JSON.stringify(entryData) + '\n', 'utf8');
    } catch (err) {
      // Disk safety fallback
    }

    return entryData;
  }

  getMetrics() {
    let totalAuditCount = 0;
    let quarantinedCount = 0;
    const violationTypeCounts = {};

    try {
      if (fs.existsSync(this.auditLogPath)) {
        const lines = fs.readFileSync(this.auditLogPath, 'utf8').trim().split('\n').filter(Boolean);
        totalAuditCount = lines.length;
        for (const line of lines) {
          try {
            const parsed = JSON.parse(line);
            if (parsed.status === 'QUARANTINED') quarantinedCount++;
            if (Array.isArray(parsed.violations)) {
              parsed.violations.forEach(v => {
                violationTypeCounts[v] = (violationTypeCounts[v] || 0) + 1;
              });
            }
          } catch (e) {}
        }
      }
    } catch (e) {}

    const trippedBreakers = [];
    for (const [agentId, status] of this.circuitBreakers.entries()) {
      if (status.state === 'TRIPPED') {
        trippedBreakers.push({ agentId, ...status });
      }
    }

    return {
      totalMessagesObserved: totalAuditCount,
      acceptedMessages: totalAuditCount - quarantinedCount,
      quarantinedMessages: quarantinedCount,
      quarantineRatePct: totalAuditCount > 0 ? Number(((quarantinedCount / totalAuditCount) * 100).toFixed(1)) : 0,
      violationBreakdown: violationTypeCounts,
      activeTrippedCircuitBreakers: trippedBreakers
    };
  }
}

module.exports = {
  InterAgentObserver,
  calculateShannonEntropy,
  ZERO_WIDTH_REGEX,
  HIGH_ENTROPY_BLOCK_REGEX
};
