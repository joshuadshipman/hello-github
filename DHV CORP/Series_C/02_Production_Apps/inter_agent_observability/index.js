/**
 * index.js — AgentAngel.io Inter-Agent Observability System (Series C)
 * ===================================================================
 * Main exports and integration middleware for multi-agent swarms.
 *
 * Provides out-of-the-box telemetry, steganography filtering, collusion
 * defense, and belief drift tracking for all Agent Angel specialist agents.
 * -------------------------------------------------------------------
 * DUB HUJAR VENTURES LLC
 */

'use strict';

const protocol = require('./protocol');
const observer = require('./observer');
const server = require('./server');

// Sub-50ms SLA budget for the synchronous observeAndInspect hot path. This is
// a telemetry threshold only (see latencyMs/slaBreached on the returned
// inspection) — it never alters control flow, so behavior stays deterministic.
const INSPECTION_LATENCY_BUDGET_MS = 50;

// Zero-slop regression guard: protocol/observer/server are merged by spread
// below, so a future export added to one module under a name already used by
// another would silently shadow it instead of failing the build. Detect that
// at require() time rather than letting a revenue-path (Stripe/Gumroad/Twilio
// dispatch) helper quietly disappear behind a same-named observer export.
function assertNoExportCollisions(modules) {
  const owner = new Map();
  for (const [moduleName, mod] of modules) {
    for (const key of Object.keys(mod)) {
      if (key === 'createObservabilityMiddleware') continue;
      if (owner.has(key)) {
        throw new Error(
          `inter_agent_observability/index.js export collision: "${key}" is exported by both ` +
          `"${owner.get(key)}" and "${moduleName}". Rename one export to avoid silent shadowing.`
        );
      }
      owner.set(key, moduleName);
    }
  }
}

assertNoExportCollisions([
  ['protocol', protocol],
  ['observer', observer],
  ['server', server]
]);

/**
 * Creates an agent middleware wrapper to intercept outgoing and incoming
 * communications for full telemetry and safety filtering.
 */
function createObservabilityMiddleware(agentId, role = 'specialist', observerInstance = null) {
  if (typeof agentId !== 'string' || agentId.trim() === '') {
    throw new TypeError('createObservabilityMiddleware requires a non-empty string agentId');
  }
  if (typeof role !== 'string' || role.trim() === '') {
    throw new TypeError('createObservabilityMiddleware requires a non-empty string role');
  }
  if (observerInstance !== null && typeof observerInstance?.observeAndInspect !== 'function') {
    throw new TypeError('observerInstance must implement observeAndInspect(msg)');
  }

  const engine = observerInstance || new observer.InterAgentObserver();

  // Runs the (synchronous) observer, timing it against the SLA budget and
  // never letting an observer-internal fault crash the caller's message
  // dispatch — a bug in telemetry must not be able to take down a
  // revenue-critical handoff (e.g. a Stripe/Gumroad/Twilio dispatch intent).
  function safeObserveAndInspect(envelope) {
    const startedAt = process.hrtime.bigint();
    try {
      const inspection = engine.observeAndInspect(envelope);
      const latencyMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      return {
        ...inspection,
        latencyMs,
        slaBreached: latencyMs > INSPECTION_LATENCY_BUDGET_MS
      };
    } catch (err) {
      const latencyMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      return {
        status: 'INSPECTION_ERROR',
        reason: err?.message || 'Unknown observer failure',
        traceId: envelope?.traceId || null,
        spanId: envelope?.spanId || null,
        violations: [],
        latencyMs,
        slaBreached: latencyMs > INSPECTION_LATENCY_BUDGET_MS,
        timestamp: new Date().toISOString()
      };
    }
  }

  return {
    engine,
    /**
     * Prepares and validates an outbound message before sending to another agent.
     */
    prepareOutboundMessage({ recipientId, intent, payload, grounding, traceId, parentSpanId } = {}) {
      if (typeof recipientId !== 'string' || recipientId.trim() === '') {
        return {
          envelope: null,
          inspection: {
            status: 'INVALID_REQUEST',
            reason: 'prepareOutboundMessage requires a non-empty string recipientId',
            violations: [],
            timestamp: new Date().toISOString()
          }
        };
      }

      const envelope = protocol.createMessageEnvelope({
        traceId,
        parentSpanId,
        sender: { agentId, role },
        recipient: { agentId: recipientId },
        intent,
        payload,
        grounding
      });

      const inspection = safeObserveAndInspect(envelope);
      return { envelope, inspection };
    },

    /**
     * Inspects an incoming message received from a peer agent.
     */
    inspectInboundMessage(envelope) {
      if (!envelope || typeof envelope !== 'object') {
        return {
          status: 'INVALID_REQUEST',
          reason: 'inspectInboundMessage requires a non-null envelope object',
          violations: [],
          timestamp: new Date().toISOString()
        };
      }
      return safeObserveAndInspect(envelope);
    }
  };
}

module.exports = {
  ...protocol,
  ...observer,
  ...server,
  createObservabilityMiddleware
};
