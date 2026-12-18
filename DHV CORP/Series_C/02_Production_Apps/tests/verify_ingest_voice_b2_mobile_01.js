/**
 * INGEST-VOICE-B2-MOBILE-01 self-test: Voice/Token Architecture hardening.
 * Verifies the rolling context window token ceiling, 20ms audio packet framing,
 * and the <120ms audio turnaround latency SLA in voice_b2_mobile_engine.js.
 */
'use strict';

const assert = require('assert');
const path = require('path');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
  console.log('  PASS: ' + msg);
}

console.log('=== INGEST-VOICE-B2-MOBILE-01: Voice/Token Architecture Regression Suite ===\n');

const engine = require(path.join(__dirname, '..', 'voice_b2_mobile_engine.js'));

// [1] Token budget: rolling context window never exceeds the ceiling.
console.log('[Test 1] Token budget ceiling enforcement');
const win = new engine.RollingContextWindow(engine.CONTEXT_TOKEN_CEILING);
const TURN_COUNT = 100;
for (let i = 0; i < TURN_COUNT; i++) {
  win.push(`caller turn ${i}: ` + 'x'.repeat(40));
  ok(win.getTokenCount() <= engine.CONTEXT_TOKEN_CEILING, `turn ${i} keeps context <= ${engine.CONTEXT_TOKEN_CEILING} tokens`);
}
ok(win.getTurns().length < TURN_COUNT, 'oldest turns evicted once ceiling reached (FIFO eviction proves efficiency, not unbounded growth)');

// [2] Token budget: a single oversized turn is rejected rather than silently truncated.
console.log('\n[Test 2] Oversized single turn is rejected');
const win2 = new engine.RollingContextWindow(engine.CONTEXT_TOKEN_CEILING);
assert.throws(() => win2.push('x'.repeat(5000)), RangeError, 'oversized single turn throws RangeError');
pass++;
console.log('  PASS: oversized single turn throws RangeError');

// [3] Audio packet framing: fixed 20ms frames at 16kHz/16-bit mono.
console.log('\n[Test 3] Audio packet framing (20ms @ 16kHz/16-bit)');
const sampleRateHz = 16000;
const bytesPerSample = 2;
const durationMs = 500;
const totalBytes = Math.round((sampleRateHz * durationMs) / 1000) * bytesPerSample;
const audioBuffer = Buffer.alloc(totalBytes, 1);
const frames = engine.frameAudioChunks(audioBuffer, sampleRateHz, bytesPerSample);
const expectedFrameCount = Math.ceil(durationMs / engine.AUDIO_PACKET_FRAME_MS);
ok(frames.length === expectedFrameCount, `audio split into ${expectedFrameCount} fixed 20ms frames (got ${frames.length})`);
const expectedBytesPerFrame = Math.round((sampleRateHz * engine.AUDIO_PACKET_FRAME_MS) / 1000) * bytesPerSample;
ok(frames.slice(0, -1).every((f) => f.length === expectedBytesPerFrame), 'all non-final frames are exactly one 20ms packet');

// [4] Audio latency SLA: a fast handler passes under the 120ms budget.
console.log('\n[Test 4] Audio latency SLA enforcement');
(async () => {
  const fast = await engine.withLatencyBudget(() => Promise.resolve('ok'), engine.LATENCY_BUDGET_MS);
  ok(fast.elapsedMs < engine.LATENCY_BUDGET_MS, `fast handler (${fast.elapsedMs.toFixed(2)}ms) is under ${engine.LATENCY_BUDGET_MS}ms SLA`);

  // [5] A handler that blows the budget is rejected, proving the guard is live (not a no-op).
  console.log('\n[Test 5] Latency guard rejects a slow handler');
  let threw = false;
  try {
    await engine.withLatencyBudget(
      () => new Promise((resolve) => setTimeout(resolve, 150)),
      engine.LATENCY_BUDGET_MS
    );
  } catch (e) {
    threw = /exceeded SLA/.test(e.message);
  }
  ok(threw, 'slow (150ms) handler is rejected by the 120ms latency guard');

  console.log(`\n=== ${pass} assertions passed, 0 failed ===`);
  process.exit(0);
})().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
