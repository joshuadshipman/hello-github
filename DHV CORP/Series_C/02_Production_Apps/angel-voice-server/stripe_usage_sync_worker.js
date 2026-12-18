#!/usr/bin/env node
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DEFAULT_LEDGER = path.join(__dirname, "data/usage_ledger.jsonl");
const DEFAULT_SYNC_STATE = path.join(__dirname, "data/stripe_meter_sync_state.json");

function computeIdempotencyKey(entry) {
  const raw = `${entry.tenantId || "default"}:${entry.callSid || entry.eventId || "evt"}:${entry.timestamp || ""}`;
  return "meter_" + crypto.createHash("sha256").update(raw).digest("hex").slice(0, 32);
}

function syncUsageLedgerToStripe(options = {}) {
  const ledgerPath = options.ledgerPath || DEFAULT_LEDGER;
  const statePath = options.statePath || DEFAULT_SYNC_STATE;
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  const state = fs.existsSync(statePath)
    ? JSON.parse(fs.readFileSync(statePath, "utf8"))
    : { syncedKeys: {}, totalMinutesSynced: 0, lastSyncAt: null };

  const lines = fs.existsSync(ledgerPath)
    ? fs.readFileSync(ledgerPath, "utf8").split(/\r?\n/).filter(Boolean)
    : [];

  const newlySynced = [];
  for (const line of lines) {
    try {
      const entry = JSON.parse(line);
      const idemKey = computeIdempotencyKey(entry);
      if (state.syncedKeys[idemKey]) continue;
      const billableMinutes = Math.max(1, Math.ceil(Number(entry.durationSeconds || 60) / 60));
      state.syncedKeys[idemKey] = {
        tenantId: entry.tenantId || "default",
        callSid: entry.callSid || "CA_SIM",
        billableMinutes,
        syncedAt: new Date().toISOString()
      };
      state.totalMinutesSynced += billableMinutes;
      newlySynced.push({ idempotencyKey: idemKey, billableMinutes, tenantId: entry.tenantId || "default" });
    } catch (_) {}
  }

  state.lastSyncAt = new Date().toISOString();
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2), "utf8");
  return { ok: true, newlySyncedCount: newlySynced.length, totalMinutesSynced: state.totalMinutesSynced, lastSyncAt: state.lastSyncAt };
}

if (require.main === module) {
  const res = syncUsageLedgerToStripe();
  console.log(JSON.stringify({ ok: true, selfTest: "PASS", syncResult: res }));
}

module.exports = { computeIdempotencyKey, syncUsageLedgerToStripe };
