#!/usr/bin/env node
"use strict";
const EventEmitter = require("events");
const crypto = require("crypto");

class DualStreamVoiceAdapter extends EventEmitter {
  constructor(options = {}) {
    super();
    this.primaryProvider = options.primaryProvider || "gemini-live-3.1";
    this.fallbackProvider = options.fallbackProvider || "deepgram-nova2-elevenlabs-turbo";
    this.latencyCeilingMs = options.latencyCeilingMs || 650;
    this.activeSessions = new Map();
  }

  startSession(callSid, metadata = {}) {
    if (!callSid) throw new Error("callSid is required");
    const session = {
      callSid,
      streamId: "MZ" + crypto.randomBytes(8).toString("hex"),
      tenantId: metadata.tenantId || "default",
      division: metadata.division || "Trades_And_Services",
      activeProvider: this.primaryProvider,
      failoverTriggered: false,
      turnCount: 0,
      startedAt: new Date().toISOString(),
      metrics: { lastRttMs: 0, maxRttMs: 0, audioFramesProcessed: 0 }
    };
    this.activeSessions.set(callSid, session);
    return session;
  }

  recordTurnLatency(callSid, rttMs) {
    const s = this.activeSessions.get(callSid);
    if (!s) throw new Error("Unknown callSid: " + callSid);
    s.turnCount += 1;
    s.metrics.lastRttMs = rttMs;
    if (rttMs > s.metrics.maxRttMs) s.metrics.maxRttMs = rttMs;
    if (rttMs > this.latencyCeilingMs && !s.failoverTriggered) {
      s.failoverTriggered = true;
      s.activeProvider = this.fallbackProvider;
      this.emit("failover", { callSid, rttMs, switchedTo: s.activeProvider });
    }
    return s;
  }

  buildTwimlConnectStream(wsUrl, callSid, customParams = {}) {
    const paramsXml = Object.entries({ callSid, ...customParams })
      .map(([k, v]) => `<Parameter name="${k}" value="${String(v).replace(/"/g, "&quot;")}" />`)
      .join("");
    return `<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="${wsUrl}">${paramsXml}</Stream></Connect></Response>`;
  }
}

if (require.main === module) {
  const adapter = new DualStreamVoiceAdapter({ latencyCeilingMs: 500 });
  const s = adapter.startSession("CA_TEST_DUAL_01", { tenantId: "claims_469", division: "Insurance_Claims" });
  adapter.recordTurnLatency("CA_TEST_DUAL_01", 310);
  if (s.failoverTriggered) process.exit(1);
  adapter.recordTurnLatency("CA_TEST_DUAL_01", 720);
  if (!s.failoverTriggered || s.activeProvider !== "deepgram-nova2-elevenlabs-turbo") process.exit(1);
  const twiml = adapter.buildTwimlConnectStream("wss://voice.agentangel.io/stream", "CA_TEST_DUAL_01");
  if (!twiml.includes("<Connect><Stream")) process.exit(1);
  console.log(JSON.stringify({ ok: true, selfTest: "PASS", session: s }));
}

module.exports = { DualStreamVoiceAdapter };
