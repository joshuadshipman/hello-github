'use strict';

/**
 * INGEST-VOICE-CEO-DASHBOARD-LIVE-REMOTE-BIDIRECTIONAL-VIEW-01
 * Regression test: live remote bidirectional-track metric breakdown in
 * audio_token_latency_hardener.js, plus token efficiency / latency regressions.
 * Run: node tests/INGEST-VOICE-CEO-DASHBOARD-LIVE-REMOTE-BIDIRECTIONAL-VIEW-01_test.js
 */

const assert = require('assert');
const { AudioTokenLatencyHardener } = require('../audio_token_latency_hardener.js');

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log('PASS:', name);
}

// Silence frame (below default silenceRms=80) and speech frame (above it) in mu-law.
const SILENT_FRAME = Buffer.alloc(160, 0xFF); // mu-law 0xFF decodes near 0
const SPEECH_FRAME = Buffer.alloc(160, 0x00); // mu-law 0x00 decodes to max amplitude

function mediaEvent(track, chunk, payloadBuf, streamSid) {
  return {
    event: 'media',
    streamSid,
    media: { track, chunk: String(chunk), payload: payloadBuf.toString('base64') }
  };
}

check('bidirectional dashboard view: inbound and outbound tracked independently', () => {
  const h = new AudioTokenLatencyHardener({ mediaTrack: 'both', minSilenceRun: 3 });
  h.processMediaEvent({ event: 'start', streamSid: 'CA1' });

  // 5 inbound speech frames, 3 outbound speech frames. Twilio both_tracks shares one
  // monotonic chunk sequence across both legs, so chunk numbers continue across tracks.
  let chunk = 0;
  for (let i = 0; i < 5; i++) h.processMediaEvent(mediaEvent('inbound', chunk++, SPEECH_FRAME, 'CA1'));
  for (let i = 0; i < 3; i++) h.processMediaEvent(mediaEvent('outbound', chunk++, SPEECH_FRAME, 'CA1'));

  const m = h.getMetrics();
  assert.strictEqual(m.trackBreakdown.inbound.frames, 5, 'inbound frame count');
  assert.strictEqual(m.trackBreakdown.outbound.frames, 3, 'outbound frame count');
  assert.strictEqual(m.trackBreakdown.inbound.speechFrames, 5, 'inbound speech count');
  assert.strictEqual(m.trackBreakdown.outbound.speechFrames, 3, 'outbound speech count');
  assert.strictEqual(m.trackBreakdown.inbound.bytes, 5 * 160, 'inbound bytes');
  assert.strictEqual(m.trackBreakdown.outbound.bytes, 3 * 160, 'outbound bytes');
  assert.strictEqual(m.framesReceived, 8, 'merged total unaffected');
  assert.deepStrictEqual(h.checkInvariants(), [], 'no invariant violations');
});

check('token efficiency: silence compaction reports real savings', () => {
  const h = new AudioTokenLatencyHardener({ mediaTrack: 'inbound', minSilenceRun: 3 });
  h.processMediaEvent({ event: 'start', streamSid: 'CA2' });
  // 10 silent frames compact; 2 speech frames do not.
  for (let i = 0; i < 10; i++) h.processMediaEvent(mediaEvent('inbound', i, SILENT_FRAME, 'CA2'));
  for (let i = 10; i < 12; i++) h.processMediaEvent(mediaEvent('inbound', i, SPEECH_FRAME, 'CA2'));

  const m = h.getMetrics();
  assert.strictEqual(m.framesReceived, 12);
  assert.ok(m.tokensSaved > 0, 'tokens were saved by compaction');
  assert.ok(m.tokenEfficiencyPct > 0, 'tokenEfficiencyPct > 0');
  assert.deepStrictEqual(h.checkInvariants(), []);
});

check('audio latency: processing stays under budget and p95 is reported', () => {
  const h = new AudioTokenLatencyHardener({ mediaTrack: 'inbound', latencyBudgetMs: 5.0 });
  h.processMediaEvent({ event: 'start', streamSid: 'CA3' });
  for (let i = 0; i < 50; i++) h.processMediaEvent(mediaEvent('inbound', i, i % 2 === 0 ? SPEECH_FRAME : SILENT_FRAME, 'CA3'));

  const m = h.getMetrics();
  assert.strictEqual(m.latencySampleCount, 50);
  assert.ok(m.p95LatencyMs <= m.latencyBudgetMs, `p95 ${m.p95LatencyMs}ms must stay under ${m.latencyBudgetMs}ms budget`);
  assert.strictEqual(m.underBudget, true);
});

console.log(`\n${passed}/${passed} tests passed.`);
