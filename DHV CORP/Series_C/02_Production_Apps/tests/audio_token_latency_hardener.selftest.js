'use strict';
const assert = require('assert');
const {
  AudioTokenLatencyHardener,
  decodeMulawToPcm,
  calculateRms,
  validateFrame
} = require('../audio_token_latency_hardener.js');

// Fixed-size mu-law frame helpers (160 bytes = 20ms @ 8kHz standard telephony frame)
const SILENT_MULAW_BYTE = 0xFF; // mu-law encoding of zero amplitude
const LOUD_MULAW_BYTE = 0x00;   // mu-law encoding of max-negative amplitude (high RMS)

function silentFrame(len = 160) {
  return Buffer.alloc(len, SILENT_MULAW_BYTE);
}
function speechFrame(len = 160) {
  return Buffer.alloc(len, LOUD_MULAW_BYTE);
}

// 1. validateFrame rejects malformed inputs before decode
assert.strictEqual(validateFrame(null, 1600), 'missing_frame');
assert.strictEqual(validateFrame('not-a-buffer', 1600), 'non_binary_frame');
assert.strictEqual(validateFrame(Buffer.alloc(0), 1600), 'empty_frame');
assert.strictEqual(validateFrame(Buffer.alloc(2000), 1600), 'oversized_frame');
assert.strictEqual(validateFrame(Buffer.alloc(160), 1600), null);

// 2. decodeMulawToPcm / calculateRms distinguish silence from speech
const silentPcm = decodeMulawToPcm(silentFrame());
const speechPcm = decodeMulawToPcm(speechFrame());
assert.ok(calculateRms(silentPcm) < 80, 'silent mu-law byte must decode under the default silence threshold');
assert.ok(calculateRms(speechPcm) >= 80, 'loud mu-law byte must decode above the default silence threshold');

// 3. token efficiency: a run of silence collapses to representative + marker
{
  const h = new AudioTokenLatencyHardener({ minSilenceRun: 3 });
  h.processInboundFrame(speechFrame());
  for (let i = 0; i < 10; i++) h.processInboundFrame(silentFrame());
  h.processInboundFrame(speechFrame());
  const m = h.getMetrics();
  assert.strictEqual(m.framesReceived, 12);
  assert.ok(m.tokensSaved > 0, 'a 10-frame silence run must save tokens via compaction');
  assert.ok(m.tokenEfficiencyPct > 0 && m.tokenEfficiencyPct < 100);
}

// 4. sub-threshold pause (shorter than minSilenceRun) is flushed uncompacted on speech resume
{
  const h = new AudioTokenLatencyHardener({ minSilenceRun: 3 });
  h.processInboundFrame(speechFrame());
  h.processInboundFrame(silentFrame());
  h.processInboundFrame(silentFrame()); // only 2 silent frames, below minSilenceRun
  h.processInboundFrame(speechFrame());
  const m = h.getMetrics();
  assert.strictEqual(m.framesCompacted, 0, 'runs shorter than minSilenceRun must not be compacted');
  assert.strictEqual(h.inboundQueue.length, 4, 'all 4 raw frames must reach the queue uncompacted');
}

// 5. flushPending drains a trailing sub-threshold pause at end-of-stream without loss
{
  const h = new AudioTokenLatencyHardener({ minSilenceRun: 3 });
  h.processInboundFrame(speechFrame());
  h.processInboundFrame(silentFrame());
  const flushed = h.flushPending();
  assert.strictEqual(flushed, 1);
  assert.strictEqual(h.inboundQueue.length, 2, 'trailing pause frame must be flushed to the queue, not dropped');
  assert.strictEqual(h.uncompactedSilenceBuffer.length, 0);
}

// 6. latency budget: processing hundreds of frames must stay within the configured budget
{
  const h = new AudioTokenLatencyHardener({ latencyBudgetMs: 5.0 });
  for (let i = 0; i < 300; i++) {
    h.processInboundFrame(i % 4 === 0 ? speechFrame() : silentFrame());
  }
  const m = h.getMetrics();
  assert.ok(m.p95LatencyMs <= m.latencyBudgetMs,
    `p95 processing latency (${m.p95LatencyMs}ms) exceeded the ${m.latencyBudgetMs}ms real-time budget`);
  assert.strictEqual(m.underBudget, true);
}

// 7. backpressure caps unbounded queue growth under sustained network stall
{
  const h = new AudioTokenLatencyHardener({ maxQueueSize: 10, minSilenceRun: 1000 });
  for (let i = 0; i < 50; i++) h.processInboundFrame(speechFrame());
  assert.ok(h.inboundQueue.length <= 10, 'inbound queue must never exceed maxQueueSize');
  assert.ok(h.getMetrics().backpressureDrops > 0);
}

// 8. base64 payload path rejects oversized/garbage input before decode (Twilio Media Streams)
{
  const h = new AudioTokenLatencyHardener({ maxFrameBytes: 160 });
  const okB64 = speechFrame().toString('base64');
  const r1 = h.processInboundPayload(okB64);
  assert.strictEqual(r1.rejected, undefined);

  const oversizedB64 = Buffer.alloc(1000).toString('base64');
  const r2 = h.processInboundPayload(oversizedB64);
  assert.strictEqual(r2.rejected, true);
  assert.strictEqual(r2.reason, 'oversized_frame');

  const r3 = h.processInboundPayload('not!!valid!!base64!!');
  assert.strictEqual(r3.rejected, true);
  assert.strictEqual(r3.reason, 'invalid_base64');

  const r4 = h.processInboundPayload(123);
  assert.strictEqual(r4.rejected, true);
  assert.strictEqual(r4.reason, 'non_string_payload');
}

// 9. reset() clears all accounting and streaming state
{
  const h = new AudioTokenLatencyHardener();
  h.processInboundFrame(speechFrame());
  h.processInboundFrame(silentFrame());
  h.reset();
  const m = h.getMetrics();
  assert.strictEqual(m.framesReceived, 0);
  assert.strictEqual(m.queueDepth, 0);
}

console.log('audio_token_latency_hardener.selftest.js: ALL PASS (9/9)');
