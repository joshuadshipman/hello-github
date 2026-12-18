'use strict';
/**
 * stream_hardening_guard.js — AA.IO voice stream hardening (INGEST-VOICE-CHAT-AUTO-3C4F6EF5-S7654)
 *
 * Pure, dependency-free, zero-network guards for the two streams in the voice loop:
 *   1. INBOUND  Twilio Media Stream (WebSocket JSON events carrying base64 mu-law 8kHz frames)
 *        - validateMediaEvent(): size cap, safe JSON parse, event allow-list, base64 check,
 *          monotonic sequenceNumber (rejects replays / out-of-order frames).
 *        - AudioJitterBuffer: bounded queue, drop-oldest on burst so buffered audio latency
 *          can never exceed maxLatencyMs (stale audio is worse than lost audio in a live call).
 *   2. OUTBOUND LLM token stream -> TTS
 *        - TokenStreamChunker: flushes TTS-ready chunks at sentence / clause boundaries
 *          (lower time-to-first-audio than waiting for the full completion), hard token budget
 *          that stops consuming further deltas (token efficiency, runaway-generation guard),
 *          and suppression of verbatim repeated sentences (LLM loop guard).
 *   3. isStreamStale(): idle watchdog predicate for dead sockets.
 *
 * No http/https/net usage: this module cannot incur spend.
 */

const TWILIO_EVENTS = new Set(['connected', 'start', 'media', 'mark', 'dtmf', 'stop']);
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
const DEFAULTS = Object.freeze({
  maxMessageBytes: 16 * 1024,   // a 20ms mu-law frame is ~216 base64 chars; 16KB is generous
  frameMs: 20,
  maxLatencyMs: 200,
  maxTokens: 320,
  minChunkChars: 24,
  maxChunkChars: 180,
  idleMs: 15000,
});

/** Approximate token count (≈4 chars/token, the standard BPE heuristic for English). */
function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(String(text).length / 4);
}

/**
 * Validate one raw Twilio Media Stream WebSocket message.
 * @param {string|Buffer} raw
 * @param {{lastSequence?: number, maxMessageBytes?: number}} state mutable per-stream state
 * @returns {{ok: true, event: string, msg: object, audio?: Buffer} | {ok: false, reason: string}}
 */
function validateMediaEvent(raw, state = {}) {
  const maxBytes = state.maxMessageBytes || DEFAULTS.maxMessageBytes;
  if (raw == null) return { ok: false, reason: 'empty' };
  const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw);
  if (Buffer.byteLength(text, 'utf8') > maxBytes) return { ok: false, reason: 'oversize' };
  let msg;
  try { msg = JSON.parse(text); } catch (_) { return { ok: false, reason: 'bad_json' }; }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return { ok: false, reason: 'not_object' };
  if (!TWILIO_EVENTS.has(msg.event)) return { ok: false, reason: 'unknown_event' };

  if (msg.sequenceNumber !== undefined) {
    const seq = Number(msg.sequenceNumber);
    if (!Number.isFinite(seq)) return { ok: false, reason: 'bad_sequence' };
    if (typeof state.lastSequence === 'number' && seq <= state.lastSequence) {
      return { ok: false, reason: 'replay_or_out_of_order' };
    }
    state.lastSequence = seq;
  }

  if (msg.event === 'media') {
    const payload = msg.media && msg.media.payload;
    if (typeof payload !== 'string' || payload.length === 0) return { ok: false, reason: 'missing_payload' };
    if (payload.length % 4 !== 0 || !BASE64_RE.test(payload)) return { ok: false, reason: 'bad_base64' };
    return { ok: true, event: 'media', msg, audio: Buffer.from(payload, 'base64') };
  }
  return { ok: true, event: msg.event, msg };
}

/** Bounded drop-oldest jitter buffer: buffered latency is capped at maxLatencyMs. */
class AudioJitterBuffer {
  constructor(opts = {}) {
    this.frameMs = opts.frameMs || DEFAULTS.frameMs;
    this.maxLatencyMs = opts.maxLatencyMs || DEFAULTS.maxLatencyMs;
    this.maxFrames = Math.max(1, Math.floor(this.maxLatencyMs / this.frameMs));
    this.frames = [];
    this.dropped = 0;
    this.accepted = 0;
  }
  push(frame) {
    if (!Buffer.isBuffer(frame) || frame.length === 0) return false;
    this.frames.push(frame);
    this.accepted++;
    while (this.frames.length > this.maxFrames) { this.frames.shift(); this.dropped++; }
    return true;
  }
  shift() { return this.frames.shift(); }
  drain() { const out = this.frames; this.frames = []; return out; }
  bufferedLatencyMs() { return this.frames.length * this.frameMs; }
  clear() { this.frames = []; } // barge-in: caller spoke, discard queued audio
}

const SENTENCE_END = /[.!?](?=\s|$)/g;
const CLAUSE_END = /[,;:\u2014](?=\s)/g;

/** LLM token stream -> TTS chunker with hard token budget and repeat suppression. */
class TokenStreamChunker {
  constructor(opts = {}) {
    this.maxTokens = opts.maxTokens || DEFAULTS.maxTokens;
    this.minChunkChars = opts.minChunkChars || DEFAULTS.minChunkChars;
    this.maxChunkChars = opts.maxChunkChars || DEFAULTS.maxChunkChars;
    this.buf = '';
    this.tokensIn = 0;       // tokens consumed from the model stream
    this.tokensEmitted = 0;  // tokens forwarded to TTS
    this.truncated = false;
    this.done = false;
    this.suppressedRepeats = 0;
    this._seen = new Set();
  }

  _lastBoundary(re, s) {
    re.lastIndex = 0;
    let idx = -1, m;
    while ((m = re.exec(s)) !== null) idx = m.index + 1;
    return idx;
  }

  _emit(text, out) {
    const t = text.trim();
    if (!t) return;
    const key = t.toLowerCase().replace(/\s+/g, ' ');
    if (key.length >= this.minChunkChars && this._seen.has(key)) { this.suppressedRepeats++; return; }
    this._seen.add(key);
    this.tokensEmitted += estimateTokens(t);
    out.push(t);
  }

  /** Feed a delta; returns zero or more TTS-ready chunks. */
  push(delta) {
    const out = [];
    if (this.done || typeof delta !== 'string' || delta.length === 0) return out;
    const remaining = this.maxTokens - this.tokensIn;
    let piece = delta;
    if (estimateTokens(piece) > remaining) {
      piece = piece.slice(0, Math.max(0, remaining * 4));
      this.truncated = true;
    }
    this.tokensIn += estimateTokens(piece);
    this.buf += piece;

    for (;;) {
      if (this.buf.length < this.minChunkChars) break;
      let cut = this._lastBoundary(SENTENCE_END, this.buf.slice(0, this.maxChunkChars));
      if (cut < this.minChunkChars && this.buf.length >= this.maxChunkChars) {
        cut = this._lastBoundary(CLAUSE_END, this.buf.slice(0, this.maxChunkChars));
        if (cut < this.minChunkChars) {
          const sp = this.buf.lastIndexOf(' ', this.maxChunkChars);
          cut = sp > this.minChunkChars ? sp : this.maxChunkChars;
        }
      }
      if (cut < this.minChunkChars) break;
      this._emit(this.buf.slice(0, cut), out);
      this.buf = this.buf.slice(cut);
    }
    if (this.truncated) { out.push(...this.finish()); }
    return out;
  }

  /** Flush the remainder at end-of-stream (or on truncation). */
  finish() {
    const out = [];
    if (this.done) return out;
    this.done = true;
    this._emit(this.buf, out);
    this.buf = '';
    return out;
  }
}

/** Idle watchdog predicate: true when a stream has had no activity for idleMs. */
function isStreamStale(lastActivityMs, nowMs, idleMs = DEFAULTS.idleMs) {
  if (!Number.isFinite(lastActivityMs) || !Number.isFinite(nowMs)) return true;
  return nowMs - lastActivityMs > idleMs;
}

module.exports = {
  DEFAULTS,
  TWILIO_EVENTS,
  estimateTokens,
  validateMediaEvent,
  AudioJitterBuffer,
  TokenStreamChunker,
  isStreamStale,
};
