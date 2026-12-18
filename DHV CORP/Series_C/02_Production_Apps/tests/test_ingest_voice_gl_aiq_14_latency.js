/**
 * INGEST-VOICE-GL-AIQ-14 self-test: Second Listener RAG Engine sub-50ms budget.
 *
 * Defect: loadClientCards() only cached the "found QUICK_RESPONSE_CARDS.json"
 * result. A client with no cards file (the common case) re-ran the full
 * directory-walk + candidatePaths fs.existsSync probe on EVERY live-call
 * turn inside the sub-50ms query() hot path, adding synchronous disk I/O
 * latency to every utterance of every call for that client.
 * Fix: cache the empty-result lookup too, so disk I/O happens at most once
 * per clientId per process.
 */
'use strict';

const assert = require('assert');
const path = require('path');
const fs = require('fs');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
  console.log('  PASS: ' + msg);
}

console.log('=== INGEST-VOICE-GL-AIQ-14: Second Listener RAG Engine latency regression ===\n');

const enginePath = path.join(__dirname, '..', 'second_listener_rag_engine.js');
const engine = require(enginePath);

// ── Spy on fs.existsSync so we can count real disk I/O ──
const originalExistsSync = fs.existsSync;
let existsSyncCalls = 0;
fs.existsSync = function (...args) {
  existsSyncCalls++;
  return originalExistsSync.apply(fs, args);
};

try {
  const unknownClientId = 'TEST-NO-CARDS-CLIENT-' + Date.now();

  existsSyncCalls = 0;
  const firstResult = engine.loadClientCards(unknownClientId);
  const firstCallDiskHits = existsSyncCalls;

  ok(Array.isArray(firstResult) && firstResult.length === 0, 'unknown clientId resolves to empty card list on first lookup');
  ok(firstCallDiskHits > 0, 'first lookup for an unseen clientId performs real filesystem probing (sanity check)');

  existsSyncCalls = 0;
  const secondResult = engine.loadClientCards(unknownClientId);
  const secondCallDiskHits = existsSyncCalls;

  ok(Array.isArray(secondResult) && secondResult.length === 0, 'repeat lookup for the same clientId still returns an empty card list');
  ok(secondCallDiskHits === 0, 'repeat lookup for the same clientId hits zero fs.existsSync calls (cached "not found" result)');

  // ── Audio-latency regression: simulate 200 live-call turns for callers with no
  // client cards (the common Tier-0 miss case) and assert the hot path stays fast
  // now that repeated disk I/O per turn has been eliminated. ──
  const turnClientId = 'TEST-NO-CARDS-TURN-CLIENT-' + Date.now();
  engine.loadClientCards(turnClientId); // prime the cache, mirroring real call setup

  const TURNS = 200;
  const start = process.hrtime.bigint();
  for (let i = 0; i < TURNS; i++) {
    engine.query('how much does it cost', { specialist: 'plumbing', clientId: turnClientId, stage: 'sales' });
  }
  const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
  const perTurnMs = elapsedMs / TURNS;

  console.log(`  INFO: ${TURNS} query() turns took ${elapsedMs.toFixed(2)}ms total, ${perTurnMs.toFixed(3)}ms/turn`);
  ok(perTurnMs < 5, `average per-turn query() latency (${perTurnMs.toFixed(3)}ms) stays well under the 50ms budget`);
} finally {
  fs.existsSync = originalExistsSync;
}

console.log(`\n${pass} PASS / 0 FAIL`);
process.exit(0);
