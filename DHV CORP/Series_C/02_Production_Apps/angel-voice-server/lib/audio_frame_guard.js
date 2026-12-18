'use strict';
/**
 * audio_frame_guard.js — AA.IO angel-voice-server audio hardening (Twilio Media Streams, 8 kHz G.711 mu-law).
 *
 * Work order: INGEST-VOICE-CHAT-SYNC-567F33AB-NOTEBOOKLM-FOLDER-TREE-01 (keyword: audio).
 *
 * Pure, dependency-free, $0 module. No network, no metered API.
 *
 * What it hardens:
 *  1. decodeInboundFrame(): validates Twilio `media.payload` base64 before it reaches STT.
 *     Rejects non-base64, empty, and oversize payloads (a malformed or hostile frame can no
 *     longer crash the socket handler or blow memory).
 *  2. isSilentFrame(): mu-law energy gate. Silent/near-silent frames are NOT forwarded to the
 *     STT/LLM path, which is where per-second transcription tokens are spent (token efficiency).
 *  3. OutboundFramer: coalesces arbitrarily-sized TTS chunks into exact 20 ms (160-byte) frames,
 *     so we send N/160 websocket messages instead of one per tiny TTS chunk (fewer messages,
 *     smooth playout), and caps the playout buffer (maxBufferMs) by dropping the OLDEST audio so
 *     latency can never grow without bound when the network stalls. clear() supports barge-in.
 */

const SAMPLE_RATE = 8000;            // Twilio media streams: 8 kHz
const BYTES_PER_MS = SAMPLE_RATE / 1000; // mu-law = 1 byte/sample -> 8 bytes per ms
const FRAME_MS = 20;
const FRAME_BYTES = FRAME_MS * BYTES_PER_MS; // 160
const MAX_INBOUND_BYTES = 8000;       // 1 s of audio per message is already far above Twilio's 20 ms norm
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

/** G.711 mu-law byte -> 16-bit linear PCM sample. */
function mulawToLinear(u) {
  u = ~u & 0xff;
  const sign = u & 0x80;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  let sample = (((mantissa << 3) + 0x84) << exponent) - 0x84;
  return sign ? -sample : sample;
}

/**
 * Validate + decode an inbound Twilio media payload.
 * @returns {{ok:true, audio:Buffer} | {ok:false, reason:string}}
 */
function decodeInboundFrame(payload, opts = {}) {
  const maxBytes = opts.maxBytes || MAX_INBOUND_BYTES;
  if (typeof payload !== 'string' || payload.length === 0) return { ok: false, reason: 'empty_or_non_string' };
  // base64 expands 3 bytes -> 4 chars; check length BEFORE decoding to avoid allocating huge buffers.
  if (Math.floor(payload.length * 3 / 4) > maxBytes + 2) return { ok: false, reason: 'oversize' };
  if (payload.length % 4 !== 0 || !BASE64_RE.test(payload)) return { ok: false, reason: 'invalid_base64' };
  const audio = Buffer.from(payload, 'base64');
  if (audio.length === 0) return { ok: false, reason: 'empty_or_non_string' };
  if (audio.length > maxBytes) return { ok: false, reason: 'oversize' };
  return { ok: true, audio };
}

/** Mean absolute linear amplitude of a mu-law buffer. */
function frameEnergy(buf) {
  if (!buf || buf.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += Math.abs(mulawToLinear(buf[i]));
  return sum / buf.length;
}

/** True when the frame is below the speech energy threshold (default ~ -50 dBFS). */
function isSilentFrame(buf, threshold = 100) {
  return frameEnergy(buf) < threshold;
}

class OutboundFramer {
  /**
   * @param {object} [opts]
   * @param {number} [opts.maxBufferMs=400] hard cap on queued playout audio (latency ceiling)
   */
  constructor(opts = {}) {
    this.maxBufferMs = opts.maxBufferMs || 400;
    this.maxBufferBytes = this.maxBufferMs * BYTES_PER_MS;
    this._pending = Buffer.alloc(0);
    this.stats = { chunksIn: 0, bytesIn: 0, framesOut: 0, bytesDropped: 0 };
  }

  /** Push an arbitrarily-sized TTS mu-law chunk. Returns array of exact 160-byte frames ready to send. */
  push(chunk) {
    if (!Buffer.isBuffer(chunk) || chunk.length === 0) return [];
    this.stats.chunksIn++;
    this.stats.bytesIn += chunk.length;
    this._pending = this._pending.length ? Buffer.concat([this._pending, chunk]) : chunk;
    // Latency ceiling: drop the OLDEST audio beyond the cap (keep most recent speech).
    if (this._pending.length > this.maxBufferBytes) {
      const drop = this._pending.length - this.maxBufferBytes;
      this.stats.bytesDropped += drop;
      this._pending = this._pending.subarray(drop);
    }
    const frames = [];
    while (this._pending.length >= FRAME_BYTES) {
      frames.push(Buffer.from(this._pending.subarray(0, FRAME_BYTES)));
      this._pending = this._pending.subarray(FRAME_BYTES);
    }
    this.stats.framesOut += frames.length;
    return frames;
  }

  /** End of utterance: pad remainder with mu-law silence (0xFF) to a full frame. */
  flush() {
    if (this._pending.length === 0) return [];
    const frame = Buffer.alloc(FRAME_BYTES, 0xff);
    this._pending.copy(frame, 0);
    this._pending = Buffer.alloc(0);
    this.stats.framesOut++;
    return [frame];
  }

  /** Barge-in: caller spoke, discard queued TTS immediately. Returns bytes discarded. */
  clear() {
    const n = this._pending.length;
    this._pending = Buffer.alloc(0);
    return n;
  }

  get bufferedMs() {
    return this._pending.length / BYTES_PER_MS;
  }
}

module.exports = {
  SAMPLE_RATE, FRAME_MS, FRAME_BYTES, MAX_INBOUND_BYTES,
  mulawToLinear, decodeInboundFrame, frameEnergy, isSilentFrame, OutboundFramer,
};
