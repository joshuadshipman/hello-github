'use strict';
/**
 * media_stream_guard.js — INGEST-VOICE-CHAT-AUTO-859D7050-S500 (keyword: stream)
 *
 * Hardening for the Twilio Media Streams WSS leg of angel-voice-server ($0, no network, no deps):
 *   1. parseFrame()        — strict, non-throwing validation of inbound Media Stream frames
 *                            (size cap, JSON shape, event whitelist, base64 payload, 20ms mulaw size bound).
 *   2. MediaStreamGuard    — per-call state: monotonic sequence/ordering, duplicate drop, bounded jitter
 *                            queue with drop-oldest backpressure (caps audio latency), idempotent stop,
 *                            idle-stall detection, counters.
 *   3. TranscriptDeltaStream — streaming-ASR partials -> only NEW tokens forwarded to the LLM
 *                            (token efficiency: avoids re-sending the whole growing partial every update).
 */

const MULAW_BYTES_PER_MS = 8; // 8 kHz, 8-bit mulaw
const DEFAULTS = Object.freeze({
  maxRawFrameBytes: 16 * 1024,   // a 20 ms Twilio frame is ~270 bytes of JSON; 16 KiB is generous
  maxPayloadBytes: 8 * 1024,     // decoded audio per frame (<= 1 s of mulaw)
  maxQueueMs: 200,               // max audio we are willing to buffer before dropping oldest
  idleStallMs: 5000,             // no media for this long while started => stalled
});
const EVENTS = new Set(['connected', 'start', 'media', 'stop', 'mark', 'dtmf']);
const B64 = /^[A-Za-z0-9+/]*={0,2}$/;

function parseFrame(raw, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const len = Buffer.isBuffer(raw) ? raw.length : (typeof raw === 'string' ? Buffer.byteLength(raw) : -1);
  if (len < 0) return { ok: false, reason: 'not_string_or_buffer' };
  if (len === 0) return { ok: false, reason: 'empty' };
  if (len > o.maxRawFrameBytes) return { ok: false, reason: 'oversize_frame' };
  let msg;
  try { msg = JSON.parse(Buffer.isBuffer(raw) ? raw.toString('utf8') : raw); } catch (_) { return { ok: false, reason: 'bad_json' }; }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return { ok: false, reason: 'not_object' };
  if (typeof msg.event !== 'string' || !EVENTS.has(msg.event)) return { ok: false, reason: 'unknown_event' };
  if (msg.event === 'start') {
    const sid = msg.start && msg.start.streamSid ? msg.start.streamSid : msg.streamSid;
    if (typeof sid !== 'string' || !/^MZ[0-9a-fA-F]{32}$/.test(sid)) return { ok: false, reason: 'bad_stream_sid' };
    return { ok: true, event: 'start', streamSid: sid, msg };
  }
  if (msg.event === 'media') {
    const m = msg.media;
    if (!m || typeof m.payload !== 'string') return { ok: false, reason: 'missing_payload' };
    if (m.payload.length === 0 || m.payload.length % 4 !== 0 || !B64.test(m.payload)) return { ok: false, reason: 'bad_base64' };
    const bytes = Buffer.from(m.payload, 'base64');
    if (bytes.length > o.maxPayloadBytes) return { ok: false, reason: 'oversize_payload' };
    const seq = Number(msg.sequenceNumber);
    if (!Number.isInteger(seq) || seq < 0) return { ok: false, reason: 'bad_sequence' };
    return { ok: true, event: 'media', seq, bytes, ms: bytes.length / MULAW_BYTES_PER_MS, streamSid: msg.streamSid, msg };
  }
  return { ok: true, event: msg.event, msg, streamSid: msg.streamSid };
}

class MediaStreamGuard {
  constructor(opts = {}, clock = Date.now) {
    this.o = { ...DEFAULTS, ...opts };
    this.now = clock;
    this.queue = [];
    this.queuedMs = 0;
    this.lastSeq = -1;
    this.started = false;
    this.stopped = false;
    this.lastMediaAt = 0;
    this.stats = { accepted: 0, rejected: 0, duplicates: 0, reordered: 0, droppedFrames: 0, droppedMs: 0, peakQueueMs: 0 };
    this.rejects = {};
  }
  _reject(reason) { this.stats.rejected++; this.rejects[reason] = (this.rejects[reason] || 0) + 1; return { accepted: false, reason }; }
  /** Feed one raw WSS message. Never throws. */
  push(raw) {
    if (this.stopped) return this._reject('after_stop');
    const f = parseFrame(raw, this.o);
    if (!f.ok) return this._reject(f.reason);
    if (f.event === 'start') { this.started = true; this.lastMediaAt = this.now(); return { accepted: true, event: 'start' }; }
    if (f.event === 'stop') { this.stop(); return { accepted: true, event: 'stop' }; }
    if (f.event !== 'media') return { accepted: true, event: f.event };
    if (!this.started) return this._reject('media_before_start');
    if (f.seq === this.lastSeq) { this.stats.duplicates++; return this._reject('duplicate'); }
    if (f.seq < this.lastSeq) { this.stats.reordered++; return this._reject('out_of_order'); }
    this.lastSeq = f.seq;
    this.lastMediaAt = this.now();
    this.queue.push({ seq: f.seq, bytes: f.bytes, ms: f.ms });
    this.queuedMs += f.ms;
    // Backpressure: bound latency by dropping OLDEST audio (fresh speech matters more than stale).
    while (this.queuedMs > this.o.maxQueueMs && this.queue.length > 1) {
      const d = this.queue.shift();
      this.queuedMs -= d.ms; this.stats.droppedFrames++; this.stats.droppedMs += d.ms;
    }
    if (this.queuedMs > this.stats.peakQueueMs) this.stats.peakQueueMs = this.queuedMs;
    this.stats.accepted++;
    return { accepted: true, event: 'media', queuedMs: this.queuedMs };
  }
  /** Drain buffered audio to the ASR consumer. */
  drain() { const out = this.queue; this.queue = []; this.queuedMs = 0; return out; }
  isStalled() { return this.started && !this.stopped && (this.now() - this.lastMediaAt) > this.o.idleStallMs; }
  /** Idempotent. */
  stop() { if (this.stopped) return false; this.stopped = true; this.queue = []; this.queuedMs = 0; return true; }
}

/**
 * Streaming ASR emits growing partials ("my", "my pipe", "my pipe burst"...). Forward only the delta tokens.
 * A revision that is not an extension of the prior partial (ASR corrected itself) re-syncs at the longest common token prefix.
 */
class TranscriptDeltaStream {
  constructor() { this.prev = []; this.tokensIn = 0; this.tokensForwarded = 0; }
  update(partial) {
    const toks = String(partial || '').trim().split(/\s+/).filter(Boolean);
    this.tokensIn += toks.length;
    let i = 0;
    while (i < this.prev.length && i < toks.length && this.prev[i] === toks[i]) i++;
    const delta = toks.slice(i);
    const revisedFrom = i < this.prev.length ? i : null; // ASR rewrote already-sent tokens
    this.prev = toks;
    this.tokensForwarded += delta.length;
    return { delta: delta.join(' '), revisedFrom };
  }
  /** Cumulative tokens a naive resend-every-partial strategy would cost vs. delta. */
  efficiency() { return this.tokensIn === 0 ? 0 : 1 - (this.tokensForwarded / this.tokensIn); }
}

module.exports = { parseFrame, MediaStreamGuard, TranscriptDeltaStream, DEFAULTS, MULAW_BYTES_PER_MS };
