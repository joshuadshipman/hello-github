'use strict';
/**
 * voice_stream_guard.js — AA.IO angel-voice-server stream hardening.
 * Work order: INGEST-VOICE-CHAT-AUTO-3C4F6EF5-S8225 (keyword: stream).
 *
 * Two hardening surfaces, both pure/local ($0, no network, no metered API):
 *
 *  1. createMediaStreamGuard()  — inbound Twilio <Stream> WebSocket message guard.
 *     - rejects oversize / malformed JSON messages before parse cost explodes
 *     - rejects media before `start`, after `stop`, or with a foreign streamSid
 *     - validates base64 mu-law payload and caps frame bytes
 *     - drops duplicate / stale sequence numbers (Twilio retransmits on reconnect)
 *     - bounded inbound queue with drop-oldest backpressure (stale audio is worse
 *       than missing audio for barge-in / VAD latency)
 *     - idle-stream detection so a dead socket does not hold a Cloud Run instance
 *     - per-frame guard latency stats (p50/p95/max, microseconds)
 *
 *  2. createTokenStreamCoalescer() — outbound LLM-token -> TTS chunker.
 *     Per-token TTS requests waste requests/characters and add per-request
 *     overhead; waiting for the full reply adds seconds of dead air. The
 *     coalescer flushes at sentence/clause boundaries once `minChars` is met,
 *     force-flushes at `maxChars`, and has a first-chunk fast path
 *     (`firstChunkMinChars`) so time-to-first-audio stays low.
 */

const DEFAULTS = Object.freeze({
  maxMessageBytes: 64 * 1024,   // Twilio media messages are ~250-400 bytes
  maxFrameBytes: 640,            // 80ms of 8kHz mu-law; Twilio sends 160B / 20ms
  maxQueueFrames: 50,            // ~1s of audio; older audio is dropped first
  idleTimeoutMs: 15000,
  latencySampleCap: 2048,
});

const B64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

function nowUs() {
  const [s, ns] = process.hrtime();
  return s * 1e6 + ns / 1e3;
}

function createMediaStreamGuard(options = {}) {
  const cfg = Object.assign({}, DEFAULTS, options);
  const clock = typeof cfg.clock === 'function' ? cfg.clock : Date.now;

  const state = {
    phase: 'idle',          // idle -> started -> stopped
    streamSid: null,
    callSid: null,
    lastSeq: -1,
    lastActivity: clock(),
    queue: [],
  };
  const stats = {
    accepted: 0,
    rejected: 0,
    duplicates: 0,
    droppedBackpressure: 0,
    reasons: {},
    latencyUs: [],
  };

  function reject(reason) {
    stats.rejected += 1;
    stats.reasons[reason] = (stats.reasons[reason] || 0) + 1;
    return { ok: false, reason };
  }

  function recordLatency(t0) {
    const dt = nowUs() - t0;
    if (stats.latencyUs.length >= cfg.latencySampleCap) stats.latencyUs.shift();
    stats.latencyUs.push(dt);
  }

  /** Ingest one raw WebSocket message (string | Buffer). */
  function ingest(raw) {
    const t0 = nowUs();
    try {
      if (raw === null || raw === undefined) return reject('empty_message');
      const size = Buffer.isBuffer(raw) ? raw.length : Buffer.byteLength(String(raw), 'utf8');
      if (size === 0) return reject('empty_message');
      if (size > cfg.maxMessageBytes) return reject('oversize_message');

      let msg;
      try {
        msg = JSON.parse(Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw));
      } catch (_) {
        return reject('malformed_json');
      }
      if (!msg || typeof msg !== 'object' || typeof msg.event !== 'string') return reject('missing_event');

      state.lastActivity = clock();

      switch (msg.event) {
        case 'connected':
          return { ok: true, event: 'connected' };
        case 'start': {
          if (state.phase === 'started') return reject('duplicate_start');
          const sid = msg.streamSid || (msg.start && msg.start.streamSid);
          if (!sid || typeof sid !== 'string') return reject('start_missing_streamsid');
          state.phase = 'started';
          state.streamSid = sid;
          state.callSid = (msg.start && msg.start.callSid) || null;
          state.lastSeq = Number.isFinite(Number(msg.sequenceNumber)) ? Number(msg.sequenceNumber) : -1;
          return { ok: true, event: 'start', streamSid: sid };
        }
        case 'media': {
          if (state.phase === 'idle') return reject('media_before_start');
          if (state.phase === 'stopped') return reject('media_after_stop');
          if (msg.streamSid && msg.streamSid !== state.streamSid) return reject('foreign_streamsid');
          const media = msg.media;
          if (!media || typeof media.payload !== 'string' || media.payload.length === 0) return reject('missing_payload');
          if (media.track && media.track !== 'inbound' && media.track !== 'outbound') return reject('bad_track');
          // Cheap bound before decode: base64 expands 4/3.
          if (media.payload.length > Math.ceil(cfg.maxFrameBytes / 3) * 4) return reject('oversize_frame');
          if (media.payload.length % 4 !== 0 || !B64_RE.test(media.payload)) return reject('bad_base64');

          const seq = Number(msg.sequenceNumber);
          if (Number.isFinite(seq)) {
            if (seq <= state.lastSeq) {
              stats.duplicates += 1;
              return reject('duplicate_or_stale_seq');
            }
            state.lastSeq = seq;
          }

          const audio = Buffer.from(media.payload, 'base64');
          if (audio.length > cfg.maxFrameBytes) return reject('oversize_frame');

          if (state.queue.length >= cfg.maxQueueFrames) {
            state.queue.shift();
            stats.droppedBackpressure += 1;
          }
          state.queue.push({ seq: Number.isFinite(seq) ? seq : null, ts: Number(media.timestamp) || null, audio });
          stats.accepted += 1;
          return { ok: true, event: 'media', bytes: audio.length };
        }
        case 'mark':
          if (state.phase !== 'started') return reject('mark_outside_stream');
          return { ok: true, event: 'mark', name: (msg.mark && msg.mark.name) || null };
        case 'dtmf':
          if (state.phase !== 'started') return reject('dtmf_outside_stream');
          return { ok: true, event: 'dtmf', digit: (msg.dtmf && msg.dtmf.digit) || null };
        case 'stop':
          if (state.phase !== 'started') return reject('stop_outside_stream');
          state.phase = 'stopped';
          return { ok: true, event: 'stop' };
        default:
          return reject('unknown_event');
      }
    } finally {
      recordLatency(t0);
    }
  }

  /** Drain up to `max` queued frames (FIFO) for the STT/VAD consumer. */
  function drain(max = Infinity) {
    const n = Math.min(max, state.queue.length);
    return state.queue.splice(0, n);
  }

  /** True when the stream has been silent past idleTimeoutMs (close the socket). */
  function isIdle(at = clock()) {
    return state.phase === 'started' && at - state.lastActivity > cfg.idleTimeoutMs;
  }

  function getStats() {
    const sorted = stats.latencyUs.slice().sort((a, b) => a - b);
    return {
      phase: state.phase,
      streamSid: state.streamSid,
      queued: state.queue.length,
      accepted: stats.accepted,
      rejected: stats.rejected,
      duplicates: stats.duplicates,
      droppedBackpressure: stats.droppedBackpressure,
      reasons: Object.assign({}, stats.reasons),
      latencyUs: {
        samples: sorted.length,
        p50: percentile(sorted, 50),
        p95: percentile(sorted, 95),
        max: sorted.length ? sorted[sorted.length - 1] : 0,
      },
    };
  }

  return { ingest, drain, isIdle, getStats, config: cfg };
}

const SENTENCE_BOUNDARY = /[.!?…]["')\]]?(?=\s)/g;
const CLAUSE_BOUNDARY = /[,;:—–](?=\s)/g;

/** Index just past the last boundary match in `s`, or -1. */
function lastBoundary(s, re) {
  re.lastIndex = 0;
  let idx = -1;
  let m;
  while ((m = re.exec(s)) !== null) idx = m.index + m[0].length;
  return idx;
}

function createTokenStreamCoalescer(options = {}) {
  const cfg = Object.assign({
    firstChunkMinChars: 12,   // fast path: get audio out quickly
    minChars: 40,             // later chunks: fewer, larger TTS requests
    maxChars: 220,            // hard cap so a run-on sentence still streams
    clauseFlushChars: 90,     // allow clause-boundary flush once this long
  }, options);
  if (!(cfg.maxChars > cfg.minChars && cfg.minChars >= cfg.firstChunkMinChars && cfg.firstChunkMinChars > 0)) {
    throw new Error('token coalescer: require maxChars > minChars >= firstChunkMinChars > 0');
  }

  let buf = '';
  let emitted = 0;
  const out = [];

  function emit(text) {
    const t = text.replace(/\s+/g, ' ').trim();
    if (t) { out.push(t); emitted += 1; }
  }

  function splitAtCap() {
    // Cut at the last whitespace before maxChars so words are never split.
    let cut = buf.lastIndexOf(' ', cfg.maxChars);
    if (cut <= 0) cut = cfg.maxChars;
    emit(buf.slice(0, cut));
    buf = buf.slice(cut);
  }

  /** Push one streamed token; returns any chunks ready for TTS now. */
  function push(token) {
    if (typeof token !== 'string' || token.length === 0) return [];
    const before = out.length;
    buf += token;
    while (buf.length >= cfg.maxChars) splitAtCap();
    // Flush through the LAST confirmed boundary (punctuation followed by
    // whitespace). The whitespace usually arrives as the next token's prefix,
    // so we scan the buffer rather than testing only its tail.
    const min = emitted === 0 ? cfg.firstChunkMinChars : cfg.minChars;
    let cut = lastBoundary(buf, SENTENCE_BOUNDARY);
    if (cut < min) {
      const clauseCut = lastBoundary(buf, CLAUSE_BOUNDARY);
      cut = clauseCut >= cfg.clauseFlushChars ? clauseCut : -1;
    }
    if (cut >= min) {
      emit(buf.slice(0, cut));
      buf = buf.slice(cut);
    }
    return out.slice(before);
  }

  /** End of LLM stream: flush whatever remains. */
  function end() {
    const before = out.length;
    while (buf.length >= cfg.maxChars) splitAtCap();
    emit(buf);
    buf = '';
    return out.slice(before);
  }

  return { push, end, chunks: () => out.slice(), config: cfg };
}

module.exports = { createMediaStreamGuard, createTokenStreamCoalescer, DEFAULTS };
