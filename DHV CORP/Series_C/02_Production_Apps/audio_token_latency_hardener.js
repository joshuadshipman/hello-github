'use strict';

/**
 * audio_token_latency_hardener.js
 * ============================================================================
 * Production Audio Hardening Architecture for Agent Angel (AA.IO) & Agent Core
 * Sourced: INGEST-VOICE-ROW-217 (keyword: audio / voice token architecture)
 *
 * Provides:
 * 1. Audio Token Efficiency & Silence Compaction:
 *    - Collapses runs of >= 3 consecutive silent PCM/mulaw frames (dead-air/pause)
 *      into a single representative frame + metadata marker.
 *    - Calculates real-time audio token equivalents and compression ratios,
 *      preventing multimodal LLM token burn (>500k tokens/session) on open phone legs.
 * 2. High-Precision Audio Processing Latency Budgeting:
 *    - Microsecond-precision performance telemetry per audio frame (perf_hooks).
 *    - Rolling P50, P95, and Peak Latency profiling against hard real-time budgets
 *      (e.g., <= 5.0ms processing per 20ms frame for zero perceptible delay).
 * 3. Bounded Backpressure & Jitter Guard:
 *    - Caps audio queue depth to prevent unbounded memory growth under network stalls.
 *    - Evicts redundant silent markers first under high watermarks to preserve speech.
 *
 * $0: Node.js standard runtime only. Zero metered/paid API dependencies.
 * ============================================================================
 */

const { performance } = require('perf_hooks');

// Standard G.711 mu-law decoding table
const MULAW_DECODE_TABLE = new Int16Array(256);
(function initMulawTable() {
  for (let i = 0; i < 256; i++) {
    let byte = ~i;
    let sign = (byte & 0x80);
    let exponent = (byte >> 4) & 0x07;
    let mantissa = byte & 0x0F;
    let sample = ((mantissa << 3) + 132) << exponent;
    sample -= 132;
    MULAW_DECODE_TABLE[i] = sign ? -sample : sample;
  }
})();

/**
 * Fast mu-law buffer to PCM16 Int16Array conversion.
 * @param {Buffer|Uint8Array} mulawBuffer 
 * @returns {Int16Array}
 */
function isByteView(v) {
  return v instanceof Uint8Array || (Buffer.isBuffer && Buffer.isBuffer(v));
}

function decodeMulawToPcm(mulawBuffer) {
  if (!isByteView(mulawBuffer) || !mulawBuffer.length) return new Int16Array(0);
  const pcm = new Int16Array(mulawBuffer.length);
  for (let i = 0; i < mulawBuffer.length; i++) {
    pcm[i] = MULAW_DECODE_TABLE[mulawBuffer[i]];
  }
  return pcm;
}

function decodePcm16leToPcm(buf) {
  if (!isByteView(buf) || buf.length < 2) return new Int16Array(0);
  const n = buf.length >> 1;
  const pcm = new Int16Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 2) {
    pcm[i] = ((buf[j + 1] << 8) | buf[j]) << 16 >> 16;
  }
  return pcm;
}

function decodeFloat32leToPcm(buf) {
  if (!isByteView(buf) || buf.length < 4) return new Int16Array(0);
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf.buffer, buf.byteOffset || 0, buf.byteLength || buf.length);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const n = u8.byteLength >> 2;
  const pcm = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const f = dv.getFloat32(i * 4, true);
    if (!Number.isFinite(f)) {
      pcm[i] = 0;
    } else {
      const clamped = Math.max(-1, Math.min(1, f));
      pcm[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    }
  }
  return pcm;
}

function calculateRms(pcm) {
  if (!pcm || !pcm.length) return 0;
  if (pcm instanceof Uint8Array) pcm = decodePcm16leToPcm(pcm);
  let sum = 0;
  let validCount = 0;
  const len = pcm.length;
  for (let i = 0; i < len; i++) {
    const s = pcm[i];
    if (typeof s === 'number' && Number.isFinite(s)) {
      sum += s * s;
      validCount++;
    }
  }
  return validCount > 0 ? Math.sqrt(sum / validCount) : 0;
}

/**
 * Return value if it is a finite number >= min, otherwise fallback.
 * @param {*} value
 * @param {number} fallback
 * @param {number} min
 * @returns {number}
 */
// Max chars of a downstream error message retained in lastDownstreamError.
const MAX_DOWNSTREAM_ERROR_CHARS = 512;

// Strict standard base64 (Twilio media payloads): full quads, optional '=' padding only at the end.
const BASE64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

// INGEST-VOICE-ROW-7400: Number() coerced null/''/true/[]/'1e3'/'0x10' into chunk numbers, so a
// relay sending chunk:null booked chunk 0 then dropped every later frame as a "duplicate"
// (10 frames -> 1 billed). Only a non-negative safe integer or a plain decimal digit string is a chunk.
const CHUNK_RE = /^\d{1,15}$/;
function parseChunk(value) {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? value : NaN;
  if (typeof value === 'string' && CHUNK_RE.test(value)) return Number(value);
  return NaN;
}

function finiteOr(value, fallback, min) {
  return (typeof value === 'number' && Number.isFinite(value) && value >= min) ? value : fallback;
}

class AudioTokenLatencyHardener {
  /**
   * @param {Object} [options]
   * @param {number} [options.silenceRms=80] - Energy threshold below which a frame is considered silence.
   * @param {number} [options.minSilenceRun=3] - Min consecutive silent frames required to trigger compaction.
   * @param {number} [options.frameDurationMs=20] - Telephony frame duration (20ms standard for 160 bytes @ 8kHz).
   * @param {number} [options.latencyBudgetMs=5.0] - Max allowed processing time per frame.
   * @param {number} [options.maxQueueSize=150] - Max buffered frames before backpressure eviction (150 = 3s).
   * @param {number} [options.sampleWindowSize=500] - Rolling window size for latency metrics.
   * @param {number} [options.maxFrameBytes=1600] - Max bytes per inbound frame (1600 = 200ms @ 8kHz mu-law).
   * @param {number} [options.maxChunkJump=500] - Max forward chunk-number jump trusted without confirmation (500 = 10s).
   */
  constructor(options = {}) {
    // INGEST-VOICE-ROW-563: reject non-finite / negative options. A NaN silenceRms made
    // every frame "silent" (rms >= NaN is false), so live speech was compacted away.
    this.silenceRms = finiteOr(options.silenceRms, 80, 0);
    this.minSilenceRun = Math.max(1, Math.floor(finiteOr(options.minSilenceRun, 3, 1)));
    this.frameDurationMs = finiteOr(options.frameDurationMs, 20, Number.MIN_VALUE);
    this.latencyBudgetMs = finiteOr(options.latencyBudgetMs, 5.0, Number.MIN_VALUE);
    this.maxQueueSize = Math.max(1, Math.floor(finiteOr(options.maxQueueSize, 150, 1)));
    this.sampleWindowSize = Math.max(1, Math.floor(finiteOr(options.sampleWindowSize, 500, 1)));
    // INGEST-VOICE-ROW-515: a single oversized frame was decoded synchronously and booked as
    // one ~20ms token unit, so a 1MB payload stalled the media loop past the 5ms budget and
    // under-reported audio tokens. Telephony frames are 160 bytes; cap well above that.
    this.maxFrameBytes = Math.max(1, Math.floor(finiteOr(options.maxFrameBytes, 1600, 1)));
    // INGEST-VOICE-ROW-353: Vapi web/widget streams send linear PCM16 LE, not G.711 mu-law.
    // Decoding PCM16 silence (0x00 bytes) as mu-law yields max amplitude, so every silent
    // frame was booked as speech and compaction saved 0 tokens. Unknown values fall back to mulaw.
    this.encoding = options.encoding === 'pcm16' ? 'pcm16' : 'mulaw';
    // INGEST-VOICE-ROW-6442: Twilio Media Streams (track="both_tracks") interleave the agent's own
    // outbound TTS with the caller's audio, and reconnects replay chunks. Both were booked as
    // inbound customer tokens, inflating per-customer audio-token proof figures.
    // INGEST-VOICE-ACE-DOD-L2-01: Twilio's <Stream track="both_tracks"> value is normalized to the
    // internal alias "both" so both_tracks configs pass audio instead of dropping every frame.
    const requestedTrack = typeof options.mediaTrack === 'string' ? options.mediaTrack : 'inbound';
    this.mediaTrack = requestedTrack === 'both_tracks' ? 'both' : requestedTrack;
    this.lastChunk = -1;
    this.duplicateChunks = 0;
    this.offTrackFrames = 0;
    this.streamSid = null;
    this.streamsStarted = 0;
    this.streamClosed = false;
    this.lateFrames = 0;
    this.staleStops = 0;
    // INGEST-VOICE-AAIO-PKG-MEDIA-01: duplicate start events for the live, open stream.
    this.duplicateStarts = 0;
    // INGEST-VOICE-AUTO-COS-INV5-1790168601935: reordered/replayed start events naming a sid
    // this hardener already closed (stop already fired).
    this.staleStarts = 0;
    // INGEST-VOICE-FABLE51-TIER0-AST-SCRUB-STUBS-01: one corrupted media.chunk (e.g. "99999999")
    // was committed as lastChunk, so every following legitimate chunk was dropped as a duplicate
    // and the rest of the call proved 0 customer tokens. A forward jump > maxChunkJump is only
    // committed once the next chunk confirms it (jump+1); real outage gaps are counted as lost.
    this.maxChunkJump = Math.max(1, Math.floor(finiteOr(options.maxChunkJump, 500, 1)));
    this.pendingJumpChunk = -1;
    this.suspectChunkJumps = 0;
    this.lostChunks = 0;
    this.invalidChunkIds = 0;
    // INGEST-VOICE-ROW-7400: late media from an already-closed/superseded stream (call A's
    // buffered tail arriving after call B's start) was treated as a new stream: it flushed and
    // restarted B, booked A's audio as B's customer tokens, then B's next frame restarted again.
    // Ended streamSids are remembered (bounded) and their media is dropped as late.
    this.maxEndedStreams = Math.max(1, Math.floor(finiteOr(options.maxEndedStreams, 32, 1)));
    this.endedStreams = [];

    // Streaming state
    this.consecutiveSilenceFrames = 0;
    this.inSilenceCompaction = false;
    this.currentSilenceMarker = null;
    this.uncompactedSilenceBuffer = [];
    this.inboundQueue = [];

    // Telemetry & Accounting
    this.totalFramesReceived = 0;
    this.totalSpeechFrames = 0;
    this.totalSilentFrames = 0;
    this.totalCompactedFrames = 0;
    this.totalSavedBytes = 0;
    this.totalReceivedBytes = 0;
    this.backpressureDrops = 0; this.speechBackpressureDrops = 0; // INGEST-VOICE-ACE-SLOTS-01: evicted speech = real audio loss
    this.latencyViolations = 0;
    this.malformedFrames = 0;
    this.oversizedFrames = 0;
    this.downstreamErrors = 0;
    this.lastDownstreamError = null;
    // INGEST-VOICE-AUTO-COS-INV2-1790159601260 (INV2): an async downstream promise from call A
    // that rejected after reset() was booked into call B's downstreamErrors, so a clean call
    // reported failures it never had. Rejections are tagged with the epoch they started in.
    this.epoch = 0;
    this.staleDownstreamErrors = 0;
    // INGEST-VOICE-ACE-QUARANTINE-01: a dead downstream (STT socket down) was still invoked on every
    // 20ms frame, so each frame paid the failing call's cost (blowing the 5ms budget for the whole
    // outage) and error churn flooded the media loop. After quarantineThreshold consecutive failures
    // the downstream is quarantined: skipped for quarantineFrames frames, then one probe frame is
    // sent; a success releases it, a failure re-quarantines. Accounting/compaction are unaffected.
    this.quarantineThreshold = Math.max(1, Math.floor(finiteOr(options.quarantineThreshold, 5, 1)));
    this.quarantineFrames = Math.max(1, Math.floor(finiteOr(options.quarantineFrames, 50, 1)));
    this.consecutiveDownstreamErrors = 0;
    this.quarantineRemaining = 0;
    this.quarantineEvents = 0;
    this.quarantinedFrames = 0;

    // Latency metrics (circular buffer)
    this.latencySamples = [];
    this.invalidLatencySamples = 0;
  }

  /**
   * Record a processing latency sample in milliseconds.
   * @param {number} latencyMs 
   */
  recordLatency(latencyMs) {
    // INGEST-VOICE-ROW-7059: recordLatency is public (external timers feed it). A single NaN,
    // string, negative or Infinity sample poisoned the demo-call proof: avgLatencyMs became NaN,
    // p95/max became Infinity and underBudget flipped false for the whole call. Reject + count.
    if (typeof latencyMs !== 'number' || !Number.isFinite(latencyMs) || latencyMs < 0) {
      this.invalidLatencySamples++;
      return false;
    }
    if (latencyMs > this.latencyBudgetMs) {
      this.latencyViolations++;
    }
    this.latencySamples.push(latencyMs);
    if (this.latencySamples.length > this.sampleWindowSize) {
      this.latencySamples.shift();
    }
    return true;
  }

  /**
   * Process a single incoming raw audio frame (mu-law or PCM) with latency tracking and compaction.
   * @param {Buffer|Uint8Array} frameBuffer - Raw frame bytes.
   * @param {Function} [processCallback] - Optional downstream processor callback.
   * @returns {{
   *   isSpeech: boolean,
   *   compacted: boolean,
   *   rms: number,
   *   latencyMs: number,
   *   underBudget: boolean,
   *   downstreamResult: any
   * }}
   */
  processInboundFrame(frameBuffer, processCallback = null) {
    // INGEST-VOICE-ROW-563: empty/null frames carry no audio. They were previously
    // counted as silence and compacted, inflating tokensSaved/tokenEfficiencyPct
    // (10 empty frames reported 90% efficiency). Reject without touching run state.
    if (!frameBuffer || !frameBuffer.length) {
      this.malformedFrames++;
      return { isSpeech: false, compacted: false, rms: 0, latencyMs: 0, underBudget: true, downstreamResult: null, malformed: true };
    }
    // INGEST-VOICE-ROW-475: only byte buffers are audio. A base64 string passed here (instead of
    // processInboundPayload) indexed to chars, decoded to 0 and was compacted as "silence",
    // reporting 90% token efficiency on live speech. Reject non-Uint8Array input as malformed.
    if (!(frameBuffer instanceof Uint8Array)) {
      this.malformedFrames++;
      return { isSpeech: false, compacted: false, rms: 0, latencyMs: 0, underBudget: true, downstreamResult: null, malformed: true };
    }
    if (frameBuffer.length > this.maxFrameBytes) {
      this.malformedFrames++;
      this.oversizedFrames++;
      return { isSpeech: false, compacted: false, rms: 0, latencyMs: 0, underBudget: true, downstreamResult: null, malformed: true, oversized: true };
    }

    // INGEST-VOICE-ROW-353: a PCM16 frame must be whole 16-bit samples; an odd length means a
    // torn/misaligned frame whose samples would decode as noise and be misclassified.
    if (this.encoding === 'pcm16' && (frameBuffer.length & 1)) {
      this.malformedFrames++;
      return { isSpeech: false, compacted: false, rms: 0, latencyMs: 0, underBudget: true, downstreamResult: null, malformed: true };
    }

    const t0 = performance.now();
    this.totalFramesReceived++;
    this.totalReceivedBytes += frameBuffer.length;

    const pcm = this.encoding === 'pcm16' ? decodePcm16leToPcm(frameBuffer) : decodeMulawToPcm(frameBuffer);
    const rms = calculateRms(pcm);
    const isSpeech = rms >= this.silenceRms;

    let compacted = false;
    let downstreamResult = null;

    if (isSpeech) {
      this.totalSpeechFrames++;

      if (this.inSilenceCompaction) {
        // Active silence compaction ends as speech resumes
        this.inSilenceCompaction = false;
        this.currentSilenceMarker = null;
      } else if (this.uncompactedSilenceBuffer.length > 0) {
        // Flush short pause frames below minSilenceRun threshold
        while (this.uncompactedSilenceBuffer.length > 0) {
          this._pushToQueue(this.uncompactedSilenceBuffer.shift());
        }
      }
      this.consecutiveSilenceFrames = 0;

      // INGEST-VOICE-ROW-475: own the queued bytes. Transports reuse/pool inbound buffers,
      // so storing the caller's reference let the next frame overwrite already-queued audio.
      this._pushToQueue({
        type: 'audio',
        buffer: Buffer.from(frameBuffer),
        rms,
        isSpeech: true
      });

      downstreamResult = this._runDownstream(processCallback, frameBuffer, pcm);
    } else {
      this.totalSilentFrames++;
      this.consecutiveSilenceFrames++;

      if (this.inSilenceCompaction) {
        // Continuous silence: collapse subsequent silent frame into existing marker
        compacted = true;
        this.totalCompactedFrames++;
        const savedBytes = frameBuffer ? frameBuffer.length : 160;
        this.totalSavedBytes += savedBytes;

        // INGEST-VOICE-ACE-SLOTS-01: drain() may have already shipped the live marker; open a fresh
        // continuation marker in a queued slot so post-drain silence duration still reaches downstream.
        if (!this.currentSilenceMarker) {
          this.currentSilenceMarker = { type: 'silence_marker', collapsedFrames: 0, durationMs: 0, savedBytes: 0 };
          this._pushToQueue(this.currentSilenceMarker);
        }
        if (this.currentSilenceMarker) {
          this.currentSilenceMarker.collapsedFrames++;
          this.currentSilenceMarker.durationMs += this.frameDurationMs;
          this.currentSilenceMarker.savedBytes += savedBytes;
        }
      } else {
        this.uncompactedSilenceBuffer.push({
          type: 'audio',
          buffer: Buffer.from(frameBuffer),
          rms,
          isSpeech: false
        });

        // INGEST-VOICE-ACE-SLOTS-01: pending silence awaiting the minSilenceRun threshold bypassed
        // maxQueueSize entirely, so a large/misconfigured minSilenceRun grew this array without
        // bound (real unbounded memory, not just an undercounted metric) even though the hardener's
        // whole purpose is a bounded audio queue. Cap it at the same slot bound and count the evicted
        // pre-threshold silence frame as a backpressure drop (never speech: this buffer only ever
        // holds frames already classified non-speech).
        if (this.uncompactedSilenceBuffer.length > this.maxQueueSize) {
          this.uncompactedSilenceBuffer.shift();
          this.backpressureDrops++;
        }

        if (this.uncompactedSilenceBuffer.length >= this.minSilenceRun) {
          // Threshold reached: initiate compacted silence run
          this.inSilenceCompaction = true;
          compacted = true;

          const representative = this.uncompactedSilenceBuffer[0];
          const savedFrames = this.uncompactedSilenceBuffer.length - 1;
          // INGEST-VOICE-ROW-6958: sum the real collapsed frame sizes; frames within a run can differ.
          let savedBytes = 0;
          for (let i = 1; i < this.uncompactedSilenceBuffer.length; i++) savedBytes += this.uncompactedSilenceBuffer[i].buffer.length;

          this.totalCompactedFrames += savedFrames;
          this.totalSavedBytes += savedBytes;

          // Emit single representative frame
          this._pushToQueue(representative);

          // Emit compaction marker
          this.currentSilenceMarker = {
            type: 'silence_marker',
            collapsedFrames: savedFrames,
            durationMs: savedFrames * this.frameDurationMs,
            savedBytes
          };
          this._pushToQueue(this.currentSilenceMarker);

          this.uncompactedSilenceBuffer = [];
        }
      }

      downstreamResult = this._runDownstream(processCallback, frameBuffer, pcm);
    }

    const t1 = performance.now();
    const latencyMs = Math.round((t1 - t0) * 1000) / 1000;
    this.recordLatency(latencyMs);

    return {
      isSpeech,
      compacted,
      rms,
      latencyMs,
      underBudget: latencyMs <= this.latencyBudgetMs,
      downstreamResult
    };
  }

  /**
   * Process a Base64-encoded inbound media frame (Twilio Media Streams standard).
   * @param {string} payloadBase64 
   * @param {Function} [processCallback] 
   * @returns {Object}
   */
  processInboundPayload(payloadBase64, processCallback = null) {
    if (!payloadBase64 || typeof payloadBase64 !== 'string') {
      this.malformedFrames++;
      return { isSpeech: false, compacted: false, rms: 0, latencyMs: 0, underBudget: true, downstreamResult: null, malformed: true };
    }
    // INGEST-VOICE-ROW-515: reject before decoding; base64 expands 4:3, so skip the allocation.
    if (Math.floor(payloadBase64.length * 3 / 4) > this.maxFrameBytes + 2) {
      this.malformedFrames++;
      this.oversizedFrames++;
      return { isSpeech: false, compacted: false, rms: 0, latencyMs: 0, underBudget: true, downstreamResult: null, malformed: true, oversized: true };
    }
    // INGEST-VOICE-ROW-6442: Buffer.from(..,'base64') silently skips invalid characters, so a
    // corrupted/truncated payload decoded to shifted garbage bytes that were booked as audio.
    if (!BASE64_RE.test(payloadBase64)) {
      this.malformedFrames++;
      return { isSpeech: false, compacted: false, rms: 0, latencyMs: 0, underBudget: true, downstreamResult: null, malformed: true };
    }
    const buffer = Buffer.from(payloadBase64, 'base64');
    return this.processInboundFrame(buffer, processCallback);
  }

  /**
   * INGEST-VOICE-ROW-6442: process a parsed Twilio Media Streams message.
   * Non-media events (connected/start/mark/stop) are ignored; media on another track is
   * skipped; a chunk number <= the last processed one (reconnect replay) is dropped.
   * @param {Object} msg - e.g. { event:'media', media:{ track, chunk, payload } }
   * @param {Function} [processCallback]
   * @returns {Object|null} frame result, or null when the message carries no billable audio
   */
  processMediaEvent(msg, processCallback = null) {
    if (!msg || typeof msg !== 'object') return null;
    // INGEST-VOICE-ROW-6407: Twilio chunk numbers restart at 1 on every stream. A hardener reused
    // for back-to-back demo calls kept the previous call's lastChunk, so every chunk of the second
    // call was dropped as a "duplicate" and the call proved 0 customer tokens. A new stream
    // (start event, or media carrying a different streamSid) restarts the chunk sequence; stop
    // flushes pending sub-threshold silence so the hangup tail is not stranded.
    if (msg.event === 'start') {
      // INGEST-VOICE-AAIO-PKG-MEDIA-01: a reconnect re-sends start for the stream that is still
      // live and open. _beginStream reset lastChunk, so the replayed chunks 1..N were booked a
      // second time as customer audio (double token burn) and the pending silence run was cut.
      // A repeat start for the open live sid is idempotent.
      const startSid = msg.streamSid || (msg.start && msg.start.streamSid);
      if (typeof startSid === 'string' && startSid && startSid === this.streamSid && !this.streamClosed) {
        this.duplicateStarts++;
        return null;
      }
      // INGEST-VOICE-AUTO-COS-INV5-1790168601935: a reordered/replayed start for a sid this
      // hardener already closed (stop already fired, call genuinely over) resurrected the dead
      // stream: lastChunk/counters reset and streamClosed flipped back to false, so any further
      // stray media for that dead call was accepted as live audio for a phantom re-opened stream
      // instead of being dropped. A start naming an already-ended sid is stale, not a new stream.
      if (typeof startSid === 'string' && startSid && this.endedStreams.includes(startSid)) {
        this.staleStarts++;
        return null;
      }
      this._beginStream(startSid);
      return null;
    }
    // INGEST-VOICE-ROW-673: after stop, Twilio can still deliver buffered media for the closed
    // stream, and a late stop from the previous call can arrive after the next call's start.
    // Late media was booked as customer audio past hangup, and a stale stop flushed/cut the live
    // call's silence run. Stop only closes the stream it names; media on a closed stream is dropped.
    if (msg.event === 'stop') {
      const sid = msg.streamSid || (msg.stop && msg.stop.streamSid);
      if (typeof sid === 'string' && sid && this.streamSid && sid !== this.streamSid) {
        this.staleStops++;
        return null;
      }
      this.flush();
      if (this.streamSid) {
        this.streamClosed = true;
        this._markEnded(this.streamSid);
      }
      return null;
    }
    if (msg.event !== 'media') return null;
    const mediaSid = typeof msg.streamSid === 'string' && msg.streamSid ? msg.streamSid : null;
    if (this.streamClosed && (!mediaSid || mediaSid === this.streamSid)) {
      this.lateFrames++;
      return null;
    }
    if (mediaSid && mediaSid !== this.streamSid && this.endedStreams.includes(mediaSid)) {
      this.lateFrames++;
      return null;
    }
    if (mediaSid && mediaSid !== this.streamSid) {
      this._beginStream(mediaSid);
    }
    const media = msg.media;
    if (!media || typeof media !== 'object') {
      this.malformedFrames++;
      return { isSpeech: false, compacted: false, rms: 0, latencyMs: 0, underBudget: true, downstreamResult: null, malformed: true };
    }
    if (this.mediaTrack !== 'both' && this.mediaTrack !== 'both_tracks' && media.track && media.track !== this.mediaTrack) {
      this.offTrackFrames++;
      return null;
    }
    const chunk = parseChunk(media.chunk);
    if (media.chunk !== undefined && Number.isNaN(chunk)) this.invalidChunkIds++;
    if (Number.isInteger(chunk) && chunk >= 0) {
      // INGEST-VOICE-ROW-7400: the held (unconfirmed) jump chunk is not yet lastChunk, so a
      // reconnect replay of that same chunk was booked twice as customer audio and re-counted
      // as a second suspect jump. Treat a repeat of the pending jump chunk as a duplicate.
      if (chunk <= this.lastChunk || chunk === this.pendingJumpChunk) {
        this.duplicateChunks++;
        return { isSpeech: false, compacted: false, rms: 0, latencyMs: 0, underBudget: true, downstreamResult: null, duplicate: true };
      }
    }
    const res = this.processInboundPayload(media.payload, processCallback);
    if (Number.isInteger(chunk) && chunk >= 0 && !res.malformed) this._advanceChunk(chunk);
    return res;
  }

  _advanceChunk(chunk) {
    const confirmsJump = this.pendingJumpChunk >= 0 && chunk === this.pendingJumpChunk + 1;
    if (this.lastChunk >= 0 && chunk - this.lastChunk > this.maxChunkJump && !confirmsJump) {
      this.suspectChunkJumps++;
      this.pendingJumpChunk = chunk;
      return;
    }
    if (confirmsJump) {
      this.lostChunks += Math.max(0, this.pendingJumpChunk - this.lastChunk - 1);
    } else if (this.lastChunk >= 0) {
      this.lostChunks += Math.max(0, chunk - this.lastChunk - 1);
    }
    this.pendingJumpChunk = -1;
    this.lastChunk = chunk;
  }

  _beginStream(streamSid) {
    if (this.lastChunk >= 0 || this.uncompactedSilenceBuffer.length) this.flush();
    const sid = typeof streamSid === 'string' && streamSid ? streamSid : null;
    // INGEST-VOICE-ACE-SLOTS-01: a downstream (e.g. STT socket) quarantined near the end of call A
    // silently carried into call B on hardener reuse (one instance per telephony connection,
    // reconnects/back-to-back calls share it): B's first quarantineFrames real frames were skipped
    // against a downstream that was never even tried for B, losing live transcription with no error
    // counted. A genuinely new stream gets a fresh downstream trial; bump epoch so any outstanding
    // async rejection from A's downstream (still in flight) is tagged stale instead of re-arming B's
    // quarantine the moment it settles.
    if (this.streamSid && this.streamSid !== sid) {
      this.epoch++;
      this.consecutiveDownstreamErrors = 0;
      this.quarantineRemaining = 0;
      this._markEnded(this.streamSid);
    }
    // An explicit start for a sid reopens it.
    if (sid) this.endedStreams = this.endedStreams.filter(x => x !== sid);
    this.streamSid = sid;
    this.lastChunk = -1;
    this.pendingJumpChunk = -1;
    this.streamClosed = false;
    this.streamsStarted++;
  }

  _markEnded(sid) {
    if (!sid || this.endedStreams.includes(sid)) return;
    this.endedStreams.push(sid);
    if (this.endedStreams.length > this.maxEndedStreams) this.endedStreams.shift();
  }

  /**
   * INGEST-VOICE-ROW-357: a throwing downstream processor escaped processInboundFrame after
   * the frame was already counted/queued, so its latency sample was never recorded (p95 and
   * latencyViolations under-reported the slow path) and one bad callback crashed the media
   * loop. Contain the error, count it, and let latency accounting complete.
   */
  _runDownstream(processCallback, frameBuffer, pcm) {
    if (typeof processCallback !== 'function') return null;
    if (this.quarantineRemaining > 0) {
      this.quarantineRemaining--;
      this.quarantinedFrames++;
      return null;
    }
    try {
      const result = processCallback(frameBuffer, pcm);
      // INGEST-VOICE-ACE-DOD-AUDIT-01: an async downstream (e.g. STT socket send) that rejected
      // escaped the try/catch as an unhandled rejection, which terminates Node and drops the live
      // call. Contain the rejection and count it like a sync throw; the caller still gets the promise.
      if (result && typeof result.then === 'function') {
        const epoch = this.epoch;
        // Promise.resolve adapts a foreign thenable into a native Promise that settles exactly once,
        // so a misbehaving SDK then() cannot double-count downstreamErrors.
        Promise.resolve(result).then(() => {
          if (epoch === this.epoch) this.consecutiveDownstreamErrors = 0;
        }, (err) => {
          if (epoch !== this.epoch) { this.staleDownstreamErrors++; return; }
          this._recordDownstreamError(err);
        });
      } else {
        this.consecutiveDownstreamErrors = 0;
      }
      return result;
    } catch (err) {
      this._recordDownstreamError(err);
      return null;
    }
  }

  /**
   * INGEST-VOICE-AUTO-COS-INV2-1790157806408: the error path itself could throw. A downstream that
   * threw/rejected with a value lacking a primitive conversion (Object.create(null), a throwing
   * message getter) made String(err) throw inside the catch, so the sync case escaped
   * processInboundFrame (skipping its latency sample) and the async case became an unhandled
   * rejection that kills the media loop. The message was also retained unbounded (a 5MB STT error
   * body stayed pinned per hardener). Describe errors defensively and cap the retained length.
   */
  _recordDownstreamError(err) {
    this.downstreamErrors++;
    let msg;
    try {
      msg = (err && err.message) ? String(err.message) : String(err);
    } catch (_) {
      msg = '[unstringifiable downstream error]';
    }
    if (msg.length > MAX_DOWNSTREAM_ERROR_CHARS) msg = msg.slice(0, MAX_DOWNSTREAM_ERROR_CHARS) + '...[truncated]';
    this.lastDownstreamError = msg;
    this.consecutiveDownstreamErrors++;
    if (this.consecutiveDownstreamErrors >= this.quarantineThreshold && this.quarantineRemaining === 0) {
      this.quarantineRemaining = this.quarantineFrames;
      this.quarantineEvents++;
      this.consecutiveDownstreamErrors = 0;
    }
  }

  _pushToQueue(item) {
    // Backpressure enforcement
    if (this.inboundQueue.length >= this.maxQueueSize) {
      // INGEST-VOICE-ROW-7010: eviction priority preserves speech and the live marker.
      // 1) oldest closed silence marker, 2) oldest silent audio frame, 3) oldest item.
      // Evicting the active marker would orphan currentSilenceMarker, so later collapsed
      // frames would be counted as saved tokens but their duration lost downstream.
      const active = this.currentSilenceMarker;
      let idx = this.inboundQueue.findIndex(it => it.type === 'silence_marker' && it !== active);
      if (idx < 0) idx = this.inboundQueue.findIndex(it => it.type === 'audio' && it.isSpeech === false);
      if (idx < 0) idx = this.inboundQueue.findIndex(it => it !== active);
      if (idx < 0) idx = 0;
      if (this.inboundQueue[idx] === active) {
        this.currentSilenceMarker = null;
        this.inSilenceCompaction = false;
      }
      const [evicted] = this.inboundQueue.splice(idx, 1);
      this.backpressureDrops++;
      if (evicted && evicted.type === 'audio' && evicted.isSpeech === true) this.speechBackpressureDrops++;
    }
    this.inboundQueue.push(item);
  }

  /**
   * INGEST-VOICE-ROW-7010: end-of-stream flush. Pending sub-threshold silence frames
   * (a pause shorter than minSilenceRun at hangup) were previously stranded in
   * uncompactedSilenceBuffer forever; this emits them and closes any active marker.
   * @returns {number} number of pending frames flushed to the queue
   */
  flush() {
    const pending = this.uncompactedSilenceBuffer.length;
    while (this.uncompactedSilenceBuffer.length > 0) {
      this._pushToQueue(this.uncompactedSilenceBuffer.shift());
    }
    this.inSilenceCompaction = false;
    this.currentSilenceMarker = null;
    this.consecutiveSilenceFrames = 0;
    return pending;
  }

  /**
   * Remove and return queued items (frames + silence markers) for downstream send.
   * INGEST-VOICE-ACE-SLOTS-01: optional maxItems releases only the oldest N slots (FIFO) so a paced
   * sender is never handed more audio than it can ship; invalid/omitted maxItems drains everything.
   * @param {number} [maxItems]
   * @returns {Array<Object>}
   */
  drain(maxItems) {
    if (Number.isInteger(maxItems) && maxItems >= 0 && maxItems < this.inboundQueue.length) {
      const released = this.inboundQueue.splice(0, maxItems);
      if (released.includes(this.currentSilenceMarker)) this.currentSilenceMarker = null;
      return released;
    }
    const items = this.inboundQueue;
    this.inboundQueue = [];
    // Released slots are owned by the sender now; never mutate a shipped marker.
    this.currentSilenceMarker = null;
    return items;
  }

  /**
   * Calculate current token efficiency and processing latency metrics.
   * @returns {{
   *   framesReceived: number,
   *   speechFrames: number,
   *   silentFrames: number,
   *   framesCompacted: number,
   *   uncompactedAudioTokens: number,
   *   compactedAudioTokens: number,
   *   tokensSaved: number,
   *   tokenEfficiencyPct: number,
   *   avgLatencyMs: number,
   *   p50LatencyMs: number,
   *   p95LatencyMs: number,
   *   maxLatencyMs: number,
   *   latencyBudgetMs: number,
   *   underBudget: boolean,
   *   backpressureDrops: number,
   *   queueDepth: number
   * }}
   */
  getMetrics() {
    const uncompactedAudioTokens = this.totalFramesReceived; // 1 token unit per frame (~20ms)
    const compactedAudioTokens = Math.max(0, this.totalFramesReceived - this.totalCompactedFrames);
    const tokensSaved = this.totalCompactedFrames;
    // INGEST-VOICE-ROW-6958 (Demo-Call-Proof): audio tokens scale with audio duration, not frame
    // count. Frame-weighted efficiency let mixed frame sizes (e.g. 1600B speech + 160B silence
    // frames) report 67% savings when only ~21% of the audio was compacted. Weight by bytes;
    // for uniform frames this equals the frame-weighted figure (kept as frameEfficiencyPct).
    const frameEfficiencyPct = uncompactedAudioTokens > 0
      ? Math.round((tokensSaved / uncompactedAudioTokens) * 1000) / 10
      : 0;
    const tokenEfficiencyPct = this.totalReceivedBytes > 0
      ? Math.round((Math.min(this.totalSavedBytes, this.totalReceivedBytes) / this.totalReceivedBytes) * 1000) / 10
      : 0;

    const samples = [...this.latencySamples].sort((a, b) => a - b);
    const n = samples.length;
    const avgLatencyMs = n > 0
      ? Math.round((samples.reduce((s, x) => s + x, 0) / n) * 1000) / 1000
      : 0;
    const p50LatencyMs = n > 0 ? samples[Math.floor(n * 0.50)] : 0;
    const p95LatencyMs = n > 0 ? samples[Math.min(n - 1, Math.floor(n * 0.95))] : 0;
    const maxLatencyMs = n > 0 ? samples[n - 1] : 0;
    // INGEST-VOICE-ROW-7348 (Real-Time Dashboard): with zero valid samples p95 defaulted to 0, so a
    // leg whose timers only fed rejected (NaN/negative) samples rendered green "under budget" on the
    // live dashboard with no evidence. Status is explicit; underBudget is false when only invalid
    // samples were seen. A fresh, untouched hardener (no samples at all) stays under budget.
    const latencyStatus = n > 0
      ? (p95LatencyMs <= this.latencyBudgetMs ? 'ok' : 'over_budget')
      : (this.invalidLatencySamples > 0 ? 'invalid_only' : 'no_data');

    return {
      framesReceived: this.totalFramesReceived,
      speechFrames: this.totalSpeechFrames,
      silentFrames: this.totalSilentFrames,
      framesCompacted: this.totalCompactedFrames,
      uncompactedAudioTokens,
      compactedAudioTokens,
      tokensSaved,
      tokenEfficiencyPct,
      frameEfficiencyPct,
      audioBytesReceived: this.totalReceivedBytes,
      audioBytesSaved: this.totalSavedBytes,
      avgLatencyMs,
      p50LatencyMs,
      p95LatencyMs,
      maxLatencyMs,
      latencyBudgetMs: this.latencyBudgetMs,
      underBudget: latencyStatus === 'ok' || latencyStatus === 'no_data',
      latencyStatus,
      latencySampleCount: n,
      backpressureDrops: this.backpressureDrops, speechBackpressureDrops: this.speechBackpressureDrops,
      malformedFrames: this.malformedFrames,
      oversizedFrames: this.oversizedFrames,
      latencyViolations: this.latencyViolations,
      invalidLatencySamples: this.invalidLatencySamples,
      downstreamErrors: this.downstreamErrors,
      staleDownstreamErrors: this.staleDownstreamErrors,
      downstreamQuarantined: this.quarantineRemaining > 0,
      quarantineEvents: this.quarantineEvents,
      quarantinedFrames: this.quarantinedFrames,
      encoding: this.encoding,
      duplicateChunks: this.duplicateChunks,
      offTrackFrames: this.offTrackFrames,
      streamsStarted: this.streamsStarted,
      lateFrames: this.lateFrames,
      staleStops: this.staleStops,
      duplicateStarts: this.duplicateStarts,
      staleStarts: this.staleStarts,
      suspectChunkJumps: this.suspectChunkJumps,
      lostChunks: this.lostChunks,
      invalidChunkIds: this.invalidChunkIds,
      queueDepth: this.inboundQueue.length
    };
  }

  /**
   * INGEST-VOICE-AUTO-COS-INV2-1790159601260 (INV2): frame/token accounting conservation.
   * Every accepted frame is speech or silence, compaction never exceeds silence, saved bytes
   * never exceed received bytes,. Returns the list
   * of violated invariants (empty = holds) so the demo-call proof can refuse inconsistent figures.
   * @returns {string[]}
   */
  checkInvariants() {
    const v = [];
    if (this.totalFramesReceived !== this.totalSpeechFrames + this.totalSilentFrames) v.push('frames_partition');
    if (this.totalCompactedFrames > this.totalSilentFrames) v.push('compacted_le_silent');
    if (this.totalSavedBytes > this.totalReceivedBytes) v.push('saved_le_received_bytes');
    if (this.inboundQueue.length > this.maxQueueSize) v.push('queue_bound');
    // INGEST-VOICE-ACE-SLOTS-01: speech loss is a subset of slot evictions.
    if (!(this.speechBackpressureDrops >= 0 && this.speechBackpressureDrops <= this.backpressureDrops)) v.push('speech_drops_le_drops');
    if (this.latencySamples.length > this.sampleWindowSize) v.push('latency_window_bound');
    if (this.downstreamErrors < 0 || !Number.isInteger(this.downstreamErrors)) v.push('downstream_errors_integer');
    if (this.staleDownstreamErrors < 0 || !Number.isInteger(this.staleDownstreamErrors)) v.push('stale_downstream_errors_integer');
    if (this.epoch < 0 || !Number.isInteger(this.epoch)) v.push('epoch_non_negative_integer');
    if (this.oversizedFrames > this.malformedFrames) v.push('oversized_le_malformed');
    if (this.latencyViolations < 0 || !Number.isInteger(this.latencyViolations)) v.push('latency_violations_integer');
    if (this.invalidLatencySamples < 0 || !Number.isInteger(this.invalidLatencySamples)) v.push('invalid_latency_samples_integer');
    // INGEST-VOICE-AUTO-COS-INV2-1790159601260 (INV2, re-verify): endedStreams and downstream quarantine counters are bounded and non-negative integers
    if (this.endedStreams.length > this.maxEndedStreams) v.push('ended_streams_bound');
    if (this.quarantineRemaining < 0 || !Number.isInteger(this.quarantineRemaining) || this.quarantineRemaining > this.quarantineFrames) v.push('quarantine_remaining_bound');
    if (this.consecutiveDownstreamErrors < 0 || !Number.isInteger(this.consecutiveDownstreamErrors)) v.push('consecutive_downstream_errors_integer');
    if (this.quarantineEvents < 0 || !Number.isInteger(this.quarantineEvents)) v.push('quarantine_events_integer');
    if (this.quarantinedFrames < 0 || !Number.isInteger(this.quarantinedFrames)) v.push('quarantined_frames_integer');
    if (this.staleStarts < 0 || !Number.isInteger(this.staleStarts)) v.push('stale_starts_integer');
    // INGEST-VOICE-ACE-SLOTS-01: the live silence marker must still occupy a queued slot (a shipped or
    // evicted marker that keeps absorbing frames silently loses that silence duration downstream).
    if (this.currentSilenceMarker && (!this.inSilenceCompaction || !this.inboundQueue.includes(this.currentSilenceMarker))) v.push('live_marker_queued');
    // INGEST-VOICE-ACE-SLOTS-01: every windowed latency sample is finite and non-negative (a direct
    // push bypassing recordLatency's guard would turn avg/p95 into NaN/Infinity in the call proof).
    if (!this.latencySamples.every((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0)) v.push('latency_samples_finite');
    // INGEST-VOICE-ACE-SLOTS-01: saved bytes exist iff frames were compacted (savings booked with no
    // compacted frame, or compaction with no saved bytes, makes tokenEfficiencyPct a fabricated figure).
    if ((this.totalSavedBytes > 0) !== (this.totalCompactedFrames > 0) || this.totalSavedBytes < 0) v.push('saved_bytes_iff_compacted');
    // INGEST-VOICE-ACE-SLOTS-01: pending pre-threshold silence must respect the same slot bound as
    // the shipped queue, or a large minSilenceRun reopens the unbounded-memory hole this hardener
    // exists to close.
    if (this.uncompactedSilenceBuffer.length > this.maxQueueSize) v.push('uncompacted_silence_bound');
    return v;
  }

  /**
   * Reset the hardener state.
   */
  reset() {
    this.epoch++;
    this.consecutiveSilenceFrames = 0;
    this.inSilenceCompaction = false;
    this.currentSilenceMarker = null;
    this.uncompactedSilenceBuffer = [];
    this.inboundQueue = [];
    this.totalFramesReceived = 0;
    this.totalSpeechFrames = 0;
    this.totalSilentFrames = 0;
    this.totalCompactedFrames = 0;
    this.totalSavedBytes = 0;
    this.totalReceivedBytes = 0;
    this.backpressureDrops = 0; this.speechBackpressureDrops = 0; // INGEST-VOICE-ACE-SLOTS-01: evicted speech = real audio loss
    this.latencyViolations = 0;
    this.malformedFrames = 0;
    this.oversizedFrames = 0;
    this.downstreamErrors = 0;
    this.lastDownstreamError = null;
    this.consecutiveDownstreamErrors = 0;
    this.quarantineRemaining = 0;
    this.quarantineEvents = 0;
    this.quarantinedFrames = 0;
    this.lastChunk = -1;
    this.duplicateChunks = 0;
    this.offTrackFrames = 0;
    this.streamSid = null;
    this.streamsStarted = 0;
    this.streamClosed = false;
    this.lateFrames = 0;
    this.staleStops = 0;
    this.duplicateStarts = 0;
    this.staleStarts = 0;
    this.pendingJumpChunk = -1;
    this.suspectChunkJumps = 0;
    this.lostChunks = 0;
    this.invalidChunkIds = 0;
    this.endedStreams = [];
    this.latencySamples = [];
    this.invalidLatencySamples = 0;
  }
}

module.exports = {
  AudioTokenLatencyHardener,
  decodeMulawToPcm,
  decodePcm16leToPcm,
  decodeFloat32leToPcm,
  calculateRms
};
