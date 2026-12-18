'use strict';

/**
 * media_stream_ws_guard.js
 * ============================================================================
 * WebSocket media-stream frame hardening for Agent Angel (AA.IO) & Agent Core
 * Sourced: INGEST-VOICE-ROW-7124 (keyword: websocket)
 *
 * Sits in front of the /media-stream WebSocket message handler:
 * 1. Size bound: frames over maxFrameBytes are rejected BEFORE JSON.parse
 *    (no unbounded parse work / memory on a hostile frame); the WebSocketServer
 *    is also created with the same maxPayload so ws closes with 1009 itself.
 * 2. Schema: only known Twilio media-stream events pass; malformed JSON,
 *    non-object frames and unknown events are dropped without throwing.
 * 3. Media payload: must be a base64 string no larger than maxMediaPayloadChars
 *    (one 20ms mu-law frame = 160 bytes = 216 base64 chars) - oversized audio
 *    would add latency and inflate STT token cost downstream.
 * 4. Rate limit: a per-connection token bucket caps frames/sec so a flood
 *    cannot starve the event loop (and other calls' audio latency).
 * 5. Lifecycle: a second 'start' on the same socket is rejected (no session
 *    overwrite / leak), and media before 'start' is dropped.
 * 6. Too many consecutive rejects -> shouldClose, so the caller can close 1008.
 * 7. Stream binding (INGEST-VOICE-ROW-9014, keyword: stream): every frame that
 *    carries a streamSid must match the one bound at 'start' (no cross-stream
 *    audio injection into another call's STT); 'stop' is terminal, so any
 *    later frame (incl. a restart) is rejected instead of reaching a torn-down
 *    session; media sequenceNumber must strictly increase (replayed or
 *    out-of-order audio is dropped rather than re-transcribed = wasted tokens
 *    and added latency).
 *
 * $0: Node.js standard runtime only. Zero metered/paid API dependencies.
 * ============================================================================
 */

const DEFAULTS = Object.freeze({
  maxFrameBytes: 64 * 1024,
  maxMediaPayloadChars: 4096,
  maxFramesPerSec: 200,      // Twilio sends 50/s; 4x headroom
  burst: 400,
  maxConsecutiveRejects: 50,
});

const ALLOWED_EVENTS = new Set(['connected', 'start', 'media', 'mark', 'dtmf', 'stop']);
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

class MediaStreamWsGuard {
  constructor(options, now) {
    const o = (options && typeof options === 'object') ? options : {};
    this.opts = { ...DEFAULTS };
    for (const k of Object.keys(DEFAULTS)) {
      if (Number.isFinite(o[k]) && o[k] > 0) this.opts[k] = o[k];
    }
    this.now = typeof now === 'function' ? now : Date.now;
    this.tokens = this.opts.burst;
    this.lastRefill = this.now();
    this.started = false;
    this.stopped = false;
    this.streamSid = null;
    this.lastSeq = null;
    this.consecutiveRejects = 0;
    this.stats = { accepted: 0, rejected: 0, reasons: {} };
  }

  _reject(reason) {
    this.stats.rejected++;
    this.stats.reasons[reason] = (this.stats.reasons[reason] || 0) + 1;
    this.consecutiveRejects++;
    return { ok: false, reason, shouldClose: this.consecutiveRejects >= this.opts.maxConsecutiveRejects };
  }

  _takeToken() {
    const t = this.now();
    const elapsed = Math.max(0, t - this.lastRefill) / 1000;
    this.lastRefill = t;
    this.tokens = Math.min(this.opts.burst, this.tokens + elapsed * this.opts.maxFramesPerSec);
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }

  /** Validate one raw ws frame. Returns {ok:true,msg} or {ok:false,reason,shouldClose}. */
  inspect(raw, isBinary) {
    if (!this._takeToken()) return this._reject('rate_limited');
    if (isBinary) return this._reject('binary_frame');

    let size;
    if (typeof raw === 'string') size = Buffer.byteLength(raw);
    else if (Buffer.isBuffer(raw)) size = raw.length;
    else if (Array.isArray(raw)) size = raw.reduce((n, b) => n + (Buffer.isBuffer(b) ? b.length : 0), 0);
    else if (raw instanceof ArrayBuffer) size = raw.byteLength;
    else return this._reject('bad_frame_type');
    if (size === 0) return this._reject('empty_frame');
    if (size > this.opts.maxFrameBytes) return this._reject('frame_too_large');

    let text;
    if (typeof raw === 'string') text = raw;
    else if (Array.isArray(raw)) text = Buffer.concat(raw).toString('utf8');
    else text = Buffer.from(raw).toString('utf8');

    let msg;
    try { msg = JSON.parse(text); } catch (e) { return this._reject('bad_json'); }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return this._reject('not_object');
    if (typeof msg.event !== 'string' || !ALLOWED_EVENTS.has(msg.event)) return this._reject('unknown_event');

    if (this.stopped) return this._reject('after_stop');
    if (this.started && msg.event !== 'start' && msg.streamSid !== undefined && msg.streamSid !== this.streamSid) {
      return this._reject('stream_sid_mismatch');
    }

    if (msg.event === 'start') {
      if (this.started) return this._reject('duplicate_start');
      if (typeof msg.streamSid !== 'string' || !msg.streamSid || msg.streamSid.length > 128) {
        return this._reject('bad_stream_sid');
      }
      this.started = true;
      this.streamSid = msg.streamSid;
    } else if (msg.event === 'media') {
      if (!this.started) return this._reject('media_before_start');
      const p = msg.media && msg.media.payload;
      if (typeof p !== 'string' || p.length === 0) return this._reject('bad_media_payload');
      if (p.length > this.opts.maxMediaPayloadChars) return this._reject('media_payload_too_large');
      if (p.length % 4 !== 0 || !BASE64_RE.test(p)) return this._reject('bad_media_payload');
      if (msg.sequenceNumber !== undefined) {
        const seq = Number(msg.sequenceNumber);
        if (!Number.isSafeInteger(seq) || seq < 0) return this._reject('bad_sequence');
        if (this.lastSeq !== null && seq <= this.lastSeq) return this._reject('stale_sequence');
        this.lastSeq = seq;
      }
    } else if (msg.event === 'stop') {
      this.started = false;
      this.stopped = true;
    }

    this.consecutiveRejects = 0;
    this.stats.accepted++;
    return { ok: true, msg };
  }
}

module.exports = { MediaStreamWsGuard, DEFAULTS, ALLOWED_EVENTS };
