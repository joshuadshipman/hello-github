'use strict';
// Regression test for INGEST-VOICE-CHAT-SYNC-567F33AB-NOTEBOOKLM-FOLDER-TREE-01.
// Executes the real module at runtime (no regex-only assertions). $0: no network.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const g = require(path.join(__dirname, '..', 'lib', 'audio_frame_guard.js'));

// mu-law encode (G.711) for generating realistic speech-like test audio.
function linearToMulaw(s) {
  const BIAS = 0x84, CLIP = 32635;
  const sign = s < 0 ? 0x80 : 0;
  if (s < 0) s = -s;
  if (s > CLIP) s = CLIP;
  s += BIAS;
  let exp = 7;
  for (let m = 0x4000; (s & m) === 0 && exp > 0; m >>= 1) exp--;
  const mant = (s >> (exp + 3)) & 0x0f;
  return ~(sign | (exp << 4) | mant) & 0xff;
}
function tone(ms, amp = 8000, hz = 440) {
  const n = ms * 8, b = Buffer.alloc(n);
  for (let i = 0; i < n; i++) b[i] = linearToMulaw(Math.round(amp * Math.sin(2 * Math.PI * hz * i / 8000)));
  return b;
}
const silence = (ms) => Buffer.alloc(ms * 8, 0xff);

test('mu-law codec round trip is sane', () => {
  assert.strictEqual(g.mulawToLinear(0xff), 0);
  for (const v of [-20000, -1000, 0, 1000, 20000]) {
    const back = g.mulawToLinear(linearToMulaw(v));
    assert.ok(Math.abs(back - v) <= Math.max(16, Math.abs(v) * 0.07), `${v} -> ${back}`);
  }
});

test('decodeInboundFrame accepts valid Twilio 20ms frame', () => {
  const r = g.decodeInboundFrame(tone(20).toString('base64'));
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.audio.length, 160);
});

test('decodeInboundFrame rejects malformed / hostile payloads', () => {
  assert.deepStrictEqual(g.decodeInboundFrame(''), { ok: false, reason: 'empty_or_non_string' });
  assert.deepStrictEqual(g.decodeInboundFrame(null), { ok: false, reason: 'empty_or_non_string' });
  assert.deepStrictEqual(g.decodeInboundFrame({}), { ok: false, reason: 'empty_or_non_string' });
  assert.strictEqual(g.decodeInboundFrame('abc$').reason, 'invalid_base64');
  assert.strictEqual(g.decodeInboundFrame('abcde').reason, 'invalid_base64');
  const huge = Buffer.alloc(g.MAX_INBOUND_BYTES * 4, 0x55).toString('base64');
  assert.strictEqual(g.decodeInboundFrame(huge).reason, 'oversize');
});

test('silence gate: token efficiency — silent frames are not forwarded to STT', () => {
  // Typical caller turn: 3 s speech, 5 s pauses/hold (speech = 37.5% of frames)
  const frames = [];
  for (let i = 0; i < 150; i++) frames.push(tone(20, 6000 + (i % 7) * 500));
  for (let i = 0; i < 250; i++) frames.push(silence(20));
  // low-level line noise (+/- 20 linear) must still count as silence
  for (let i = 0; i < 50; i++) frames.push(tone(20, 20, 60));
  const forwarded = frames.filter((f) => !g.isSilentFrame(f));
  assert.strictEqual(forwarded.length, 150, 'every speech frame forwarded, zero silence forwarded');
  const savedPct = (1 - forwarded.length / frames.length) * 100;
  console.log(`# silence gate: forwarded ${forwarded.length}/${frames.length} frames, STT audio-seconds saved ${savedPct.toFixed(1)}%`);
  assert.ok(savedPct >= 60);
});

test('OutboundFramer emits exact 160-byte frames and cuts message count', () => {
  const f = new g.OutboundFramer();
  const tts = tone(1000); // 1 s of TTS
  let out = [], chunks = 0;
  for (let off = 0; off < tts.length;) { // irregular TTS chunk sizes 37..290 bytes
    const n = 37 + ((off * 7919) % 254);
    const c = tts.subarray(off, Math.min(off + n, tts.length));
    out = out.concat(f.push(c)); off += c.length; chunks++;
  }
  out = out.concat(f.flush());
  assert.ok(out.every((fr) => fr.length === 160));
  assert.strictEqual(out.length, 50); // 1000 ms / 20 ms
  assert.deepStrictEqual(Buffer.concat(out).subarray(0, tts.length), tts, 'audio preserved byte-exact');
  console.log(`# framer: ${chunks} TTS chunks -> ${out.length} websocket frames`);
});

test('OutboundFramer flush pads with mu-law silence', () => {
  const f = new g.OutboundFramer();
  assert.strictEqual(f.push(tone(5)).length, 0);
  const [fr] = f.flush();
  assert.strictEqual(fr.length, 160);
  assert.ok(fr.subarray(40).every((b) => b === 0xff));
  assert.deepStrictEqual(f.flush(), []);
});

test('audio latency ceiling: buffered playout never exceeds maxBufferMs', () => {
  const f = new g.OutboundFramer({ maxBufferMs: 400 });
  // simulate a stalled consumer: push 3 s in one go (no frames drained in between)
  const big = tone(3000);
  f._pending = Buffer.alloc(0);
  const frames = f.push(big);
  const emittedMs = frames.length * g.FRAME_MS;
  assert.ok(emittedMs <= 400, `emitted ${emittedMs}ms`);
  assert.ok(f.bufferedMs <= 400);
  assert.strictEqual(f.stats.bytesDropped, (3000 - 400) * 8);
  console.log(`# latency cap: queued ${emittedMs + f.bufferedMs}ms (cap 400ms), dropped ${f.stats.bytesDropped} stale bytes`);
});

test('barge-in clear() discards queued TTS immediately', () => {
  const f = new g.OutboundFramer();
  f.push(tone(15));
  assert.strictEqual(f.clear(), 120);
  assert.strictEqual(f.bufferedMs, 0);
});

test('per-frame processing latency stays well under real time', () => {
  const f = new g.OutboundFramer();
  const fr = tone(20), b64 = fr.toString('base64');
  const N = 5000, t0 = process.hrtime.bigint();
  for (let i = 0; i < N; i++) {
    const r = g.decodeInboundFrame(b64);
    g.isSilentFrame(r.audio);
    f.push(fr);
  }
  const usPerFrame = Number(process.hrtime.bigint() - t0) / 1000 / N;
  console.log(`# processing: ${usPerFrame.toFixed(1)} us per 20ms frame`);
  assert.ok(usPerFrame < 1000, `must be < 1ms per 20ms frame, got ${usPerFrame}us`);
});

test('zero spend: module makes no network/child-process requires', () => {
  const fs = require('fs');
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'audio_frame_guard.js'), 'utf8');
  const reqs = [...src.matchAll(/require\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
  assert.deepStrictEqual(reqs, []);
});
