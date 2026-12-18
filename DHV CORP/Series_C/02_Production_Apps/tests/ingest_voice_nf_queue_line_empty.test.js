'use strict';
/**
 * INGEST-VOICE-NF-QUEUE-LINE-EMPTY-BRIEF-01 regression test.
 * Run: node "DHV CORP/Series_C/tests/ingest_voice_nf_queue_line_empty.test.js"
 *
 * Covers the empty outbound "queue line" defects in the AA.IO voice stack:
 *  1. OutboundAudioFrameHardener.normalize() silently dropped a lone (non-array) chunk -> dead air.
 *  2. Empty / fully-rejected utterances were not flagged, so MediaStreamSession.queueAudio() set
 *     isBotSpeaking, armed a barge-in lock and queued a lone end-mark with nothing audible.
 * Also asserts latency bounds (frame size / barge-in residual) and $0 (stdlib only, no network).
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const SERVER_DIR = path.join(__dirname, '..', '02_Production_Apps', 'angel-voice-server');
const { OutboundAudioFrameHardener } = require(path.join(SERVER_DIR, 'outbound_audio_frame_hardener.js'));

let passed = 0;
function t(name, fn) {
  try { fn(); passed++; console.log('PASS ' + name); }
  catch (e) { console.error('FAIL ' + name + ': ' + e.message); process.exitCode = 1; }
}

// --- hardener ---------------------------------------------------------------------------------
t('lone Buffer chunk is framed, not dropped', () => {
  const h = new OutboundAudioFrameHardener();
  const r = h.normalize(Buffer.alloc(480, 0x7f));
  assert.strictEqual(r.frames.length, 3);
  assert.strictEqual(r.empty, false);
  assert.strictEqual(r.rejected, 0);
});

t('lone base64 string chunk is framed, not dropped', () => {
  const h = new OutboundAudioFrameHardener();
  const r = h.normalize(Buffer.alloc(320, 1).toString('base64'));
  assert.strictEqual(r.frames.length, 2);
  assert.strictEqual(r.empty, false);
});

t('null / undefined / [] / all-invalid chunks are flagged empty', () => {
  const h = new OutboundAudioFrameHardener();
  for (const input of [null, undefined, [], [''], [null, '   ', Buffer.alloc(0), 'not base64!!', 42]]) {
    const r = h.normalize(input);
    assert.strictEqual(r.frames.length, 0);
    assert.strictEqual(r.empty, true);
  }
  assert.strictEqual(h.getMetrics().emptyUtterances, 5);
});

t('invalid lone chunk counts as rejected (visible in metrics)', () => {
  const h = new OutboundAudioFrameHardener();
  const r = h.normalize('###');
  assert.strictEqual(r.empty, true);
  assert.strictEqual(r.rejected, 1);
});

t('latency bound: every frame <= 20ms (160B) so barge-in residual <= 20ms', () => {
  const h = new OutboundAudioFrameHardener();
  const r = h.normalize([Buffer.alloc(8000, 3)]); // 1s of audio in one chunk
  assert.strictEqual(r.frames.length, 50);
  assert.ok(r.frames.every(f => f.length <= 160));
  assert.ok(OutboundAudioFrameHardener.bargeInResidualMs(160) <= 20);
});

t('non-empty mixed utterance still keeps audio and is not flagged empty', () => {
  const h = new OutboundAudioFrameHardener();
  const r = h.normalize([Buffer.alloc(100, 2), 'garbage!', Buffer.alloc(100, 2)]);
  assert.strictEqual(r.empty, false);
  assert.strictEqual(r.rejected, 1);
  assert.strictEqual(r.frames.reduce((n, f) => n + f.length, 0), 200);
});

// --- session ----------------------------------------------------------------------------------
const { MediaStreamSession } = require(path.join(SERVER_DIR, 'voice_webhook_server.js'));

function makeSession() {
  const sent = [];
  const ws = { readyState: 1, send: m => sent.push(JSON.parse(m)) };
  const s = new MediaStreamSession('MZtest', 'CAtest', ws, {});
  return { s, sent };
}

t('queueAudio(empty) leaves session idle: no speaking state, no lock, no mark, no frames', () => {
  const { s, sent } = makeSession();
  const out = s.queueAudio([], { isEmergencySafety: true });
  assert.strictEqual(out, false);
  assert.strictEqual(!!s.isBotSpeaking, false);
  assert.strictEqual(!!s.bargeInLocked, false);
  assert.strictEqual(sent.length, 0);
  assert.strictEqual(s.outboundQueue.length, 0);
  assert.strictEqual(s.emptyQueueDrops, 1);
  if (s.lockTimer) clearTimeout(s.lockTimer);
});

t('queueAudio(all-invalid chunks) is treated as empty', () => {
  const { s, sent } = makeSession();
  assert.strictEqual(s.queueAudio(['%%%', null]), false);
  assert.strictEqual(!!s.isBotSpeaking, false);
  assert.strictEqual(sent.length, 0);
});

t('queueAudio(real audio) still sends media frames + end mark and returns true', () => {
  const { s, sent } = makeSession();
  const out = s.queueAudio([Buffer.alloc(320, 5)], { trackId: 'trk_t' });
  assert.strictEqual(out, true);
  assert.strictEqual(s.isBotSpeaking, true);
  assert.strictEqual(sent.filter(m => m.event === 'media').length, 2);
  const marks = sent.filter(m => m.event === 'mark');
  assert.strictEqual(marks.length, 1);
  assert.strictEqual(marks[0].mark.name, 'end_trk_t');
});

t('queueAudio(lone Buffer) is no longer dead air', () => {
  const { s, sent } = makeSession();
  assert.strictEqual(s.queueAudio(Buffer.alloc(160, 9)), true);
  assert.strictEqual(sent.filter(m => m.event === 'media').length, 1);
});

// --- $0 ---------------------------------------------------------------------------------------
t('zero spend: hardener uses no network / paid-API modules', () => {
  const src = fs.readFileSync(path.join(SERVER_DIR, 'outbound_audio_frame_hardener.js'), 'utf8');
  assert.ok(!/require\(['"](https?|net|dgram|node-fetch|axios|twilio|openai|@google)/.test(src));
  assert.ok(!/\bfetch\(/.test(src));
});

console.log(passed + ' passed, exitCode=' + (process.exitCode || 0));
// session timers are unref'd, but exit explicitly so a stray handle can't hang the run
process.exit(process.exitCode || 0);
