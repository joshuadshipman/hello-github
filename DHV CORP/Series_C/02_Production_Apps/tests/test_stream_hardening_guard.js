'use strict';
// Regression test: INGEST-VOICE-CHAT-AUTO-3C4F6EF5-S7654 — stream hardening (token efficiency + audio latency + zero spend)
// Run: node "DHV CORP/Series_C/02_Production_Apps/tests/test_stream_hardening_guard.js"
const assert = require('assert');
const path = require('path');
const http = require('http');
const https = require('https');
const net = require('net');

// Zero-spend trap: any outbound network attempt during the test fails it.
let networkAttempts = 0;
const trap = (name) => function () { networkAttempts++; throw new Error('ZERO-SPEND VIOLATION: ' + name); };
http.request = trap('http.request'); http.get = trap('http.get');
https.request = trap('https.request'); https.get = trap('https.get');
net.connect = trap('net.connect'); net.createConnection = trap('net.createConnection');
if (typeof globalThis.fetch === 'function') globalThis.fetch = trap('fetch');

const G = require(path.join(__dirname, '..', 'angel-voice-server', 'stream_hardening_guard.js'));

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + e.message); }
}

const frame = Buffer.alloc(160, 0xff); // 20ms of mu-law 8kHz silence
const mediaMsg = (seq, payload = frame.toString('base64')) =>
  JSON.stringify({ event: 'media', sequenceNumber: String(seq), streamSid: 'MZtest', media: { track: 'inbound', chunk: String(seq), timestamp: String(seq * 20), payload } });

// ---- Inbound media validation ----
t('valid media frame decodes to 160-byte mu-law audio', () => {
  const r = G.validateMediaEvent(mediaMsg(1), {});
  assert.strictEqual(r.ok, true); assert.strictEqual(r.audio.length, 160);
});
t('rejects malformed JSON / unknown event / non-object', () => {
  assert.strictEqual(G.validateMediaEvent('{bad', {}).reason, 'bad_json');
  assert.strictEqual(G.validateMediaEvent('{"event":"hack"}', {}).reason, 'unknown_event');
  assert.strictEqual(G.validateMediaEvent('[1,2]', {}).reason, 'not_object');
  assert.strictEqual(G.validateMediaEvent(null, {}).reason, 'empty');
});
t('rejects oversize message (memory DoS guard)', () => {
  assert.strictEqual(G.validateMediaEvent('x'.repeat(G.DEFAULTS.maxMessageBytes + 1), {}).reason, 'oversize');
});
t('rejects invalid base64 and missing payload', () => {
  assert.strictEqual(G.validateMediaEvent(mediaMsg(1, '@@@!'), {}).reason, 'bad_base64');
  assert.strictEqual(G.validateMediaEvent(JSON.stringify({ event: 'media', media: {} }), {}).reason, 'missing_payload');
});
t('rejects replayed / out-of-order sequence numbers', () => {
  const st = {};
  assert.strictEqual(G.validateMediaEvent(mediaMsg(5), st).ok, true);
  assert.strictEqual(G.validateMediaEvent(mediaMsg(5), st).reason, 'replay_or_out_of_order');
  assert.strictEqual(G.validateMediaEvent(mediaMsg(4), st).reason, 'replay_or_out_of_order');
  assert.strictEqual(G.validateMediaEvent(mediaMsg(6), st).ok, true);
});

// ---- Audio latency bound ----
t('AUDIO LATENCY: 500-frame burst never buffers more than 200ms', () => {
  const jb = new G.AudioJitterBuffer({ maxLatencyMs: 200, frameMs: 20 });
  let maxSeen = 0;
  for (let i = 0; i < 500; i++) { jb.push(frame); maxSeen = Math.max(maxSeen, jb.bufferedLatencyMs()); }
  assert.ok(maxSeen <= 200, 'max buffered latency ' + maxSeen + 'ms');
  assert.strictEqual(jb.dropped, 490);
  assert.strictEqual(jb.drain().length, 10);
  assert.strictEqual(jb.bufferedLatencyMs(), 0);
  console.log('   metric: maxBufferedLatencyMs=' + maxSeen + ' dropped=490/500 (unbounded baseline would be 10000ms)');
});
t('jitter buffer rejects empty frames and clears on barge-in', () => {
  const jb = new G.AudioJitterBuffer();
  assert.strictEqual(jb.push(Buffer.alloc(0)), false);
  assert.strictEqual(jb.push('notbuffer'), false);
  jb.push(frame); jb.push(frame); jb.clear();
  assert.strictEqual(jb.bufferedLatencyMs(), 0);
});

// ---- Token efficiency / time-to-first-audio ----
const reply = 'Thanks for calling, I can help with that leak. Is any water reaching electrical outlets right now? ' +
  'If so, please shut off the main valve, usually near the water heater. I will text you a confirmation shortly.';
function tokenize(s) { return s.match(/\S+\s*/g); }

t('TIME-TO-FIRST-AUDIO: first TTS chunk emitted at first sentence boundary, not end of completion', () => {
  const c = new G.TokenStreamChunker();
  const deltas = tokenize(reply);
  let firstAt = -1; const chunks = [];
  deltas.forEach((d, i) => { const out = c.push(d); if (out.length && firstAt < 0) firstAt = i + 1; chunks.push(...out); });
  chunks.push(...c.finish());
  assert.ok(firstAt > 0 && firstAt < deltas.length / 3, 'first chunk after ' + firstAt + '/' + deltas.length + ' deltas');
  assert.strictEqual(chunks.join(' ').replace(/\s+/g, ' '), reply.replace(/\s+/g, ' '));
  console.log('   metric: firstChunkAfterDeltas=' + firstAt + '/' + deltas.length + ' chunks=' + chunks.length);
});
t('TOKEN EFFICIENCY: runaway 4000-token generation is capped at maxTokens and stops consuming', () => {
  const c = new G.TokenStreamChunker({ maxTokens: 320 });
  const runaway = Array.from({ length: 4000 }, (_, i) => 'word' + i + ' ');
  let emittedChars = 0;
  for (const d of runaway) for (const ch of c.push(d)) emittedChars += ch.length;
  assert.strictEqual(c.truncated, true); assert.strictEqual(c.done, true);
  assert.ok(c.tokensIn <= 320, 'tokensIn=' + c.tokensIn);
  assert.ok(G.estimateTokens('x'.repeat(emittedChars)) <= 320, 'emitted tokens over budget');
  assert.deepStrictEqual(c.push('more text after cap.'), []);
  const totalIn = G.estimateTokens(runaway.join(''));
  console.log('   metric: tokensIn=' + c.tokensIn + '/' + totalIn + ' (' + (100 * (1 - c.tokensIn / totalIn)).toFixed(1) + '% saved)');
});
t('LOOP GUARD: verbatim repeated sentences are not re-sent to TTS', () => {
  const c = new G.TokenStreamChunker();
  const s = 'Can you confirm the service address please? ';
  const out = [];
  for (let i = 0; i < 5; i++) out.push(...c.push(s));
  out.push(...c.finish());
  assert.strictEqual(out.length, 1); assert.strictEqual(c.suppressedRepeats, 4);
});
t('long unpunctuated text is force-chunked at <= maxChunkChars', () => {
  const c = new G.TokenStreamChunker({ maxChunkChars: 100, maxTokens: 2000 });
  const out = [];
  for (let i = 0; i < 80; i++) out.push(...c.push('token' + i + ' '));
  out.push(...c.finish());
  assert.ok(out.length > 1 && out.every((x) => x.length <= 100), 'chunk lengths ' + out.map((x) => x.length));
});
t('non-string / empty deltas are ignored', () => {
  const c = new G.TokenStreamChunker();
  assert.deepStrictEqual(c.push(null), []); assert.deepStrictEqual(c.push(''), []); assert.deepStrictEqual(c.push(42), []);
  assert.strictEqual(c.tokensIn, 0);
});

// ---- Idle watchdog ----
t('idle watchdog flags dead streams', () => {
  assert.strictEqual(G.isStreamStale(0, 16000, 15000), true);
  assert.strictEqual(G.isStreamStale(10000, 16000, 15000), false);
  assert.strictEqual(G.isStreamStale(NaN, 1, 1), true);
});

// ---- Zero spend ----
t('ZERO SPEND: no network attempted and module source has no network imports', () => {
  assert.strictEqual(networkAttempts, 0);
  const src = require('fs').readFileSync(path.join(__dirname, '..', 'angel-voice-server', 'stream_hardening_guard.js'), 'utf8');
  assert.ok(!/require\(['"](https?|net|tls|dgram|child_process)['"]\)|\bfetch\(/.test(src), 'network import found');
});

console.log('\nRESULT: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);
