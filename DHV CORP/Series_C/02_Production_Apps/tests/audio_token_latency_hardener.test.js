/**
 * audio_token_latency_hardener.test.js
 * Regression tests for AudioTokenLatencyHardener (Series C) covering audio processing
 * latency budgeting and the reset()-carries-stale-downstream-state fix
 * (INGEST-VOICE-ROLLCALL-UPSTREAM-MISCLASS-01).
 */

'use strict';

const assert = require('assert');
const { AudioTokenLatencyHardener } = require('../02_Production_Apps/audio_token_latency_hardener');

console.log('=== Running audio_token_latency_hardener test suite ===');

// Test 1: latency sample recording and p95/underBudget reporting
{
  const h = new AudioTokenLatencyHardener({ latencyBudgetMs: 5.0, sampleWindowSize: 10 });
  [1, 2, 3, 4, 10].forEach((ms) => h.recordLatency(ms));
  const m = h.getMetrics();
  assert.strictEqual(m.latencySampleCount, 5, 'all 5 valid samples recorded');
  assert.strictEqual(m.latencyViolations, 1, 'only the 10ms sample exceeds the 5ms budget');
  assert.strictEqual(m.latencyStatus, 'over_budget', 'p95 over budget flips status');
  assert.strictEqual(m.underBudget, false, 'underBudget reflects over_budget status');
  console.log('  [PASS] latency sampling and budget status');
}

// Test 2: invalid latency samples are rejected, not silently corrupting metrics
{
  const h = new AudioTokenLatencyHardener({ latencyBudgetMs: 5.0 });
  assert.strictEqual(h.recordLatency(NaN), false, 'NaN sample rejected');
  assert.strictEqual(h.recordLatency(-1), false, 'negative sample rejected');
  assert.strictEqual(h.recordLatency('3'), false, 'string sample rejected');
  assert.strictEqual(h.recordLatency(2.5), true, 'valid sample accepted');
  const m = h.getMetrics();
  assert.strictEqual(m.invalidLatencySamples, 3, 'the 3 bad samples are counted, not applied');
  assert.strictEqual(m.latencySampleCount, 1, 'only the valid sample feeds metrics');
  assert.strictEqual(m.avgLatencyMs, 2.5, 'avg is not poisoned by rejected samples');
  console.log('  [PASS] invalid latency samples rejected cleanly');
}

// Test 3: reset() clears stale downstream/schema state left over from a prior call on a
// reused hardener instance (the bug this item hardens against).
{
  const h = new AudioTokenLatencyHardener({ quarantineThreshold: 1 });
  h._recordDownstreamError(new Error('call A STT socket down'));
  h.staleDownstreamErrors = 3; // simulate a late rejection from call A settling after B started
  h.applyClientSchema({ clientId: 'tenant_a' });

  assert.ok(h.lastDownstreamError, 'call A left a downstream error message');
  assert.strictEqual(h.staleDownstreamErrors, 3);
  assert.strictEqual(h.clientSchemaSwitches, 1);

  h.reset();

  assert.strictEqual(h.lastDownstreamError, null, 'reset clears lastDownstreamError');
  assert.strictEqual(h.staleDownstreamErrors, 0, 'reset clears staleDownstreamErrors');
  assert.strictEqual(h.clientSchemaSwitches, 0, 'reset clears clientSchemaSwitches');
  assert.strictEqual(h.downstreamErrors, 0, 'reset clears downstreamErrors');

  const violations = h.checkInvariants();
  assert.strictEqual(violations.length, 0, `invariants hold after reset: ${violations}`);
  console.log('  [PASS] reset() clears stale downstream/schema state from a prior call');
}

// Test 4: token efficiency accounting on a silent run (sanity on the hardening target metric)
{
  const h = new AudioTokenLatencyHardener({ silenceRms: 80, minSilenceRun: 3, maxFrameBytes: 1600 });
  const silentFrame = Buffer.alloc(160, 0xFF); // mu-law 0xFF decodes to ~0 (silence)
  for (let i = 0; i < 6; i++) h.processInboundFrame(silentFrame);
  const m = h.getMetrics();
  assert.ok(m.tokensSaved > 0, 'consecutive silence is compacted into saved tokens');
  assert.ok(m.tokenEfficiencyPct > 0, 'token efficiency reflects real savings');
  assert.strictEqual(h.checkInvariants().length, 0, 'invariants hold on a pure-silence run');
  console.log('  [PASS] token efficiency accounting on silence compaction');
}

console.log('=== All audio_token_latency_hardener tests passed ===');
