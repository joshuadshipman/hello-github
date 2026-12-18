'use strict';
// Regression test: INGEST-VOICE-CHAT-AUTO-859D7050-S500. Run: node media_stream_guard.test.js
const assert = require('assert');
const http = require('http'); const https = require('https'); const net = require('net');
let netCalls = 0;
for (const [m, k] of [[http, 'request'], [https, 'request'], [net, 'connect']]) m[k] = () => { netCalls++; throw new Error('network blocked ($0 test)'); };
const { parseFrame, MediaStreamGuard, TranscriptDeltaStream } = require('./media_stream_guard');

const SID = 'MZ' + 'a'.repeat(32);
const startF = JSON.stringify({ event: 'start', streamSid: SID, start: { streamSid: SID } });
const pay160 = Buffer.alloc(160, 0x7f).toString('base64'); // 20 ms of mulaw
const media = (seq, payload = pay160) => JSON.stringify({ event: 'media', sequenceNumber: String(seq), streamSid: SID, media: { payload } });
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

t('parseFrame rejects malformed input without throwing', () => {
  for (const [raw, why] of [[null, 'not_string_or_buffer'], ['', 'empty'], ['{nope', 'bad_json'], ['[]', 'not_object'],
    [JSON.stringify({ event: 'evil' }), 'unknown_event'], [JSON.stringify({ event: 'media', sequenceNumber: '1', media: {} }), 'missing_payload'],
    [media(1, '!!!!'), 'bad_base64'], [media(1, 'abc'), 'bad_base64'], [media(-1), 'bad_sequence'],
    [JSON.stringify({ event: 'start', streamSid: 'nope' }), 'bad_stream_sid'], ['x'.repeat(20000), 'oversize_frame'],
    [media(1, Buffer.alloc(9000).toString('base64')).padEnd(100), 'oversize_payload']]) {
    const r = parseFrame(raw, why === 'oversize_payload' ? { maxRawFrameBytes: 1 << 20 } : {});
    assert.strictEqual(r.ok, false, why); assert.strictEqual(r.reason, why);
  }
});
t('parseFrame accepts valid start/media and computes 20 ms', () => {
  assert.strictEqual(parseFrame(startF).ok, true);
  const r = parseFrame(media(7)); assert.ok(r.ok && r.ms === 20 && r.seq === 7);
});
t('guard enforces start-before-media, dedupe, ordering, idempotent stop', () => {
  const g = new MediaStreamGuard();
  assert.strictEqual(g.push(media(1)).reason, 'media_before_start');
  assert.ok(g.push(startF).accepted);
  assert.ok(g.push(media(1)).accepted);
  assert.strictEqual(g.push(media(1)).reason, 'duplicate');
  assert.ok(g.push(media(3)).accepted);
  assert.strictEqual(g.push(media(2)).reason, 'out_of_order');
  assert.strictEqual(g.drain().length, 2);
  assert.strictEqual(g.stop(), true); assert.strictEqual(g.stop(), false);
  assert.strictEqual(g.push(media(9)).reason, 'after_stop');
});
t('audio latency: queue never exceeds maxQueueMs under a 5 s producer burst (drop-oldest)', () => {
  const g = new MediaStreamGuard({ maxQueueMs: 200 }); g.push(startF);
  for (let s = 1; s <= 250; s++) g.push(media(s)); // 250 x 20 ms = 5 s burst with no consumer
  assert.ok(g.stats.peakQueueMs <= 200, 'peak ' + g.stats.peakQueueMs);
  assert.strictEqual(g.queuedMs, 200);
  assert.strictEqual(g.stats.droppedMs, 5000 - 200);
  const kept = g.drain(); assert.strictEqual(kept[kept.length - 1].seq, 250); // newest audio retained
});
t('audio latency: per-frame processing is sub-millisecond (20,000 frames)', () => {
  const g = new MediaStreamGuard(); g.push(startF);
  const frames = []; for (let s = 1; s <= 20000; s++) frames.push(media(s));
  const t0 = process.hrtime.bigint();
  for (const f of frames) { g.push(f); if (g.queue.length >= 5) g.drain(); }
  const perFrameMs = Number(process.hrtime.bigint() - t0) / 1e6 / frames.length;
  console.log('   per-frame ms =', perFrameMs.toFixed(5));
  assert.ok(perFrameMs < 0.5, 'per-frame ' + perFrameMs + ' ms exceeds 0.5 ms budget (20 ms frame cadence)');
});
t('stall detection with injected clock', () => {
  let now = 1000; const g = new MediaStreamGuard({ idleStallMs: 5000 }, () => now);
  assert.strictEqual(g.isStalled(), false); g.push(startF);
  now += 4999; assert.strictEqual(g.isStalled(), false);
  now += 2; assert.strictEqual(g.isStalled(), true);
});
t('token efficiency: delta streaming forwards >=60% fewer tokens than resending partials', () => {
  const d = new TranscriptDeltaStream(); const words = 'hi my kitchen pipe burst under the sink and water is flooding the floor please send a plumber now'.split(' ');
  let sent = [];
  for (let i = 1; i <= words.length; i++) sent.push(d.update(words.slice(0, i).join(' ')).delta);
  assert.strictEqual(sent.join(' '), words.join(' ')); // lossless reassembly
  console.log('   tokens naive=%d delta=%d saved=%s%%', d.tokensIn, d.tokensForwarded, (d.efficiency() * 100).toFixed(1));
  assert.ok(d.efficiency() >= 0.6, 'efficiency ' + d.efficiency());
});
t('token efficiency: ASR self-correction re-syncs without losing words', () => {
  const d = new TranscriptDeltaStream();
  d.update('my pipe bust'); const r = d.update('my pipe burst under');
  assert.strictEqual(r.delta, 'burst under'); assert.strictEqual(r.revisedFrom, 2);
  assert.strictEqual(d.update('').delta, ''); // empty partial is harmless
});
t('zero spend: no network calls were attempted', () => { assert.strictEqual(netCalls, 0); });
console.log('PASS ' + n + '/' + n);
