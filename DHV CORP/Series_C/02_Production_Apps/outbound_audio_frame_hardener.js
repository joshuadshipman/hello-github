'use strict';

/**
 * outbound_audio_frame_hardener.js
 * ============================================================================
 * Outbound (bot -> caller) audio hardening for Agent Angel (AA.IO) media streams.
 * Sourced: INGEST-VOICE-ROW-229 (keyword: audio). Complements ROW-217, which
 * hardened the INBOUND leg (audio_token_latency_hardener.js).
 *
 * Problem: MediaStreamSession.queueAudio() forwarded whatever chunk shape the
 * TTS layer produced. A single multi-second chunk is sent as one Twilio 'media'
 * message, so a barge-in 'clear' can't cut it -- the caller keeps hearing the
 * bot for the full chunk duration. Malformed / empty payloads were also sent.
 *
 * Provides:
 * 1. Frame normalisation: re-slices arbitrary Buffer / base64 chunks into fixed
 *    20ms G.711 mu-law frames (160 bytes @ 8kHz), carrying remainders across
 *    chunks so no audio is lost or padded mid-utterance. Worst-case barge-in
 *    residual audio is therefore bounded to one frame (20ms).
 * 2. Payload validation: rejects non-base64 strings, empty chunks and
 *    unsupported types instead of shipping garbage to the carrier.
 * 3. Utterance cap: bounds a single queued utterance (default 60s) so a runaway
 *    TTS stream cannot grow the outbound queue without limit.
 *
 * $0: Node.js standard library only. No network, no metered APIs.
 * ============================================================================
 */

const MULAW_SAMPLE_RATE = 8000;
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
const B64URL_RE = /^[A-Za-z0-9\-_]*={0,2}$/;
const WS_RE = /[ \t\r\n\f\v]+/g;
const MIN_FRAME_MS = 1;              // 8 bytes @ 8kHz -- smallest frame that still slices
const MAX_FRAME_MS = 1000;           // >1s frames defeat barge-in 'clear'
const MAX_UTTERANCE_MS = 10 * 60000; // hard ceiling on a single queued utterance

function boundedOr(value, fallback, min, max) {
  return (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max) ? value : fallback;
}

class OutboundAudioFrameHardener {
  /**
   * @param {Object} [options]
   * @param {number} [options.frameDurationMs=20]
   * @param {number} [options.maxUtteranceMs=60000]
   */
  constructor(options = {}) {
    // INGEST-VOICE-ROW-8722: `x || default` let a bad stream config through. frameDurationMs 0.05
    // gave frameBytes 0 and a negative value gave a negative frameBytes -- both spin normalize()'s
    // slicing loop forever (event loop wedged, every live call stalls). maxUtteranceMs NaN/Infinity
    // silently disabled the utterance cap. Out-of-range values now fall back to the defaults.
    this.frameDurationMs = boundedOr(options.frameDurationMs, 20, MIN_FRAME_MS, MAX_FRAME_MS);
    this.frameBytes = Math.round(MULAW_SAMPLE_RATE * this.frameDurationMs / 1000);
    this.maxUtteranceMs = boundedOr(options.maxUtteranceMs, 60000, this.frameDurationMs, MAX_UTTERANCE_MS);
    this.maxUtteranceBytes = Math.round(MULAW_SAMPLE_RATE * this.maxUtteranceMs / 1000);

    this.stats = {
      chunksIn: 0,
      framesOut: 0,
      bytesIn: 0,
      bytesOut: 0,
      rejectedChunks: 0,
      truncatedBytes: 0,
      maxChunkBytesIn: 0
    };
  }

  /**
   * Coerce one chunk to a Buffer, or return null if invalid.
   * @param {Buffer|Uint8Array|string} chunk
   * @returns {Buffer|null}
   */
  toBuffer(chunk) {
    // INGEST-VOICE-ROW-7937: streaming TTS decoders reuse a pooled Buffer for every chunk. Frames
    // were subarray() views onto the caller's Buffer, so while they sat in outboundQueue (socket not
    // yet open / backpressure) the next decode overwrote them and the caller heard the wrong audio.
    // Buffers are now copied once on ingress so queued frames own their bytes.
    if (Buffer.isBuffer(chunk)) return chunk.length ? Buffer.from(chunk) : null;
    if (chunk instanceof Uint8Array) return chunk.length ? Buffer.from(chunk) : null;
    if (typeof chunk === 'string') {
      // INGEST-VOICE-ROW-7399: TTS streams often emit MIME line-wrapped (CRLF every 76 chars) or
      // base64url (-_) payloads. trim() only stripped the ends and the alphabet check rejected '-_',
      // so a perfectly valid chunk was dropped whole -- the caller heard a gap. Inner whitespace is
      // now stripped and base64url mapped. Length must still be a multiple of 4 (unpadded input is
      // NOT guessed at, so short stray text like 'abc' can't be mistaken for audio).
      let s = chunk.replace(WS_RE, '');
      if (!s) return null;
      if (B64URL_RE.test(s)) s = s.replace(/-/g, '+').replace(/_/g, '/');
      if (s.length % 4 !== 0 || !BASE64_RE.test(s)) return null;
      const buf = Buffer.from(s, 'base64');
      return buf.length ? buf : null;
    }
    return null;
  }

  /**
   * Normalise an utterance (array of chunks) into fixed-size mu-law frames.
   * The final frame may be shorter than frameBytes (end of utterance).
   * @param {Array<Buffer|Uint8Array|string>} chunks
   * @returns {{frames: Buffer[], rejected: number, truncatedBytes: number, durationMs: number}}
   */
  normalize(chunks) {
    const frames = [];
    let rejected = 0;
    let truncatedBytes = 0;
    let budget = this.maxUtteranceBytes;
    let carry = null;

    for (const chunk of (Array.isArray(chunks) ? chunks : [])) {
      this.stats.chunksIn++;
      let buf = this.toBuffer(chunk);
      if (!buf) {
        rejected++;
        continue;
      }
      this.stats.bytesIn += buf.length;
      if (buf.length > this.stats.maxChunkBytesIn) this.stats.maxChunkBytesIn = buf.length;

      if (budget <= 0) {
        truncatedBytes += buf.length;
        continue;
      }
      if (buf.length > budget) {
        truncatedBytes += buf.length - budget;
        buf = buf.subarray(0, budget);
      }
      budget -= buf.length;

      if (carry) {
        buf = Buffer.concat([carry, buf]);
        carry = null;
      }
      let offset = 0;
      while (buf.length - offset >= this.frameBytes) {
        frames.push(buf.subarray(offset, offset + this.frameBytes));
        offset += this.frameBytes;
      }
      if (offset < buf.length) carry = Buffer.from(buf.subarray(offset));
    }
    if (carry) frames.push(carry);

    let outBytes = 0;
    for (const f of frames) outBytes += f.length;
    this.stats.framesOut += frames.length;
    this.stats.bytesOut += outBytes;
    this.stats.rejectedChunks += rejected;
    this.stats.truncatedBytes += truncatedBytes;

    return {
      frames,
      rejected,
      truncatedBytes,
      durationMs: (outBytes / MULAW_SAMPLE_RATE) * 1000
    };
  }

  /**
   * Worst-case audio (ms) a caller still hears after a barge-in 'clear',
   * given the largest single media message sent.
   * @param {number} maxMessageBytes
   */
  static bargeInResidualMs(maxMessageBytes) {
    return (maxMessageBytes / MULAW_SAMPLE_RATE) * 1000;
  }

  getMetrics() {
    return { ...this.stats, frameBytes: this.frameBytes, maxUtteranceBytes: this.maxUtteranceBytes };
  }
}

module.exports = { OutboundAudioFrameHardener, MULAW_SAMPLE_RATE };
