'use strict';

/**
 * audio_ingress_guard.js
 * ============================================================================
 * Inbound Media-Frame Ingress Guard for Agent Angel (AA.IO) & Agent Core
 * Sourced: INGEST-VOICE-ROW-229 (keyword: audio / voice token architecture)
 *
 * Sits in front of AudioTokenLatencyHardener (ROW-217) and rejects frames that
 * would otherwise burn tokens or blow the per-frame latency budget:
 *   1. Malformed payloads   - non-base64 / empty payloads are dropped before decode.
 *   2. Oversized payloads   - frames above maxPayloadBytes (default 4x a 20ms
 *                             8kHz mu-law frame) are rejected so one bad frame
 *                             cannot stall the realtime pipeline.
 *   3. Echo / wrong track   - frames whose media.track is not 'inbound' are dropped
 *                             (bot audio looped back must never be re-tokenized).
 *   4. Duplicate / replayed - chunk numbers already seen (inside a bounded window)
 *                             are dropped; each would be billed as fresh audio.
 *   5. Stale / out-of-order - chunks older than the reorder window are dropped.
 *   6. Gap accounting       - missing chunk numbers are counted as lost frames.
 *   7. Stream-id hardening  - (ROW-7061) chunk ids must be non-negative safe
 *                             integers; a forward jump > maxForwardJump is held
 *                             as pending and only adopted (resync) when the next
 *                             chunk confirms it, so one forged id cannot mark the
 *                             rest of the stream stale. Options are validated as
 *                             bounded finite integers (NaN can't disable caps).
 *   8. Stream restart       - (ROW-6999) a Twilio reconnect starts a new streamSid
 *                             with chunk ids back at 1; previously every frame of
 *                             the new stream was rejected 'stale' forever. A new,
 *                             never-seen streamSid now resets sequence state.
 *                             Frames from a retired streamSid are rejected
 *                             ('stream_retired') so sid flip-flopping cannot
 *                             launder replays, and new sids beyond maxStreamResets
 *                             are rejected ('stream_sid'). Invalid sids rejected.
 *   9. Null-meta / gaps - (ROW-6995) a null / non-object meta (e.g. a Twilio
 *                             event with no media fields) no longer throws and
 *                             kills the call; it is treated as empty meta. A
 *                             late frame older than the stream's first chunk
 *                             no longer decrements lostFrames for a gap it
 *                             never filled (gap metric stayed falsely at 0).
 *  10. Dedup floor      - (ROW-7059) when dedupWindow < reorderWindow, an evicted
 *                             chunk id still inside the reorder window was
 *                             re-accepted as fresh audio (replay billed as tokens,
 *                             and it decremented lostFrames). The highest evicted
 *                             id is now a floor: unremembered ids at/below it are
 *                             rejected 'stale' since dedup can no longer vouch.
 *  11. Adopt-after-validate - (TRUTH-469) a new streamSid is adopted only after
 *                             the frame's chunk id validates, so one forged
 *                             frame (new sid + bad chunk id) cannot retire the
 *                             live stream and deafen the call.
 *  12. Fabricated unsequenced frame - (FABRICATED-VALIDATOR-EPRODUCT-01) once a
 *                             stream is sequenced (has seen a chunk id), an id-less
 *                             frame carrying a different streamSid is rejected
 *                             'chunk_id' - before, it retired the live stream with
 *                             no sequence evidence at all. With requireChunkIds,
 *                             every id-less frame on a sequenced stream is rejected
 *                             (they skip dedup/stale/jump, so replays bill tokens).
 *  13. Surge degraded mode - (REDTEAM-CAT-SURGE-DEGRADED-MODE-01) opt-in
 *                             maxFramesPerSecond caps frames admitted to the tokenizer
 *                             per 1s window (realtime is 50/s). Excess frames are
 *                             rejected 'surge' before any sequence/stream state is
 *                             touched, and the guard enters degraded mode (metric) until
 *                             a full window passes with no surge rejects. Only admitted
 *                             frames consume budget, so a duplicate/forged flood cannot
 *                             starve real audio. Clock is injectable (options.now).
 *
 * $0: Node.js standard runtime only. Zero metered/paid API dependencies.
 * ============================================================================
 */

const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

// Rough multimodal audio token rate used for savings accounting
// (~1 token per 20ms frame is conservative for realtime audio models).
const TOKENS_PER_FRAME = 1;

// Positive bounded integer option, falling back to def for NaN/Infinity/<min/>max/non-number.
function boundedInt(value, def, min, max) {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
    ? value : def;
}

class AudioIngressGuard {
  /**
   * @param {Object} [options]
   * @param {number} [options.maxPayloadBytes=640] - Max decoded bytes per frame.
   * @param {number} [options.reorderWindow=50] - Chunks older than (highest - window) are stale.
   * @param {number} [options.dedupWindow=256] - Number of recent chunk ids remembered.
   * @param {string} [options.expectedTrack='inbound'] - Track to accept.
   * @param {number} [options.maxForwardJump=3000] - Max chunk jump (60s of 20ms frames) before resync is required.
   * @param {number} [options.maxStreamResets=16] - Max new streamSids adopted after the first (reconnect budget).
   * @param {boolean} [options.requireChunkIds=false] - Reject id-less frames once the stream is sequenced.
   * @param {number} [options.maxFramesPerSecond=0] - Admitted-frame cap per 1s window (0 = off).
   * @param {Function} [options.now=Date.now] - Clock in ms (injectable for tests).
   */
  constructor(options = {}) {
    this.maxPayloadBytes = boundedInt(options.maxPayloadBytes, 640, 1, 1 << 20);
    this.reorderWindow = boundedInt(options.reorderWindow, 50, 1, 10000);
    this.dedupWindow = boundedInt(options.dedupWindow, 256, 1, 65536);
    this.maxForwardJump = boundedInt(options.maxForwardJump, 3000, 1, 1 << 20);
    this.expectedTrack = typeof options.expectedTrack === 'string' && options.expectedTrack
      ? options.expectedTrack : 'inbound';
    this.maxStreamResets = boundedInt(options.maxStreamResets, 16, 0, 1024);
    this.requireChunkIds = options.requireChunkIds === true;
    this.maxFramesPerSecond = boundedInt(options.maxFramesPerSecond, 0, 0, 100000);
    this.now = typeof options.now === 'function' ? options.now : Date.now;
    this.surgeBucket = null;
    this.surgeAdmitted = 0;
    this.surgeRejectedInBucket = 0;
    this.degraded = false;
    this.pendingJump = null;
    this.streamSid = null;
    this.retiredSids = new Set();

    this.seenChunks = new Set();
    this.seenOrder = [];
    this.highestChunk = null;
    this.baseChunk = null;
    this.dedupFloor = null;

    this.stats = {
      accepted: 0,
      rejectedMalformed: 0,
      rejectedOversize: 0,
      rejectedTrack: 0,
      rejectedDuplicate: 0,
      rejectedStale: 0,
      rejectedChunkId: 0,
      rejectedJump: 0,
      resyncs: 0,
      streamResets: 0,
      rejectedStream: 0,
      rejectedSurge: 0,
      surgeEvents: 0,
      lostFrames: 0,
      savedBytes: 0
    };
  }

  _remember(chunk) {
    this.seenChunks.add(chunk);
    this.seenOrder.push(chunk);
    if (this.seenOrder.length > this.dedupWindow) {
      const evicted = this.seenOrder.shift();
      this.seenChunks.delete(evicted);
      if (this.dedupFloor === null || evicted > this.dedupFloor) this.dedupFloor = evicted;
    }
  }

  // Clear chunk-sequence state for a fresh stream (counters are kept).
  reset() {
    this.seenChunks.clear();
    this.seenOrder = [];
    this.highestChunk = null;
    this.baseChunk = null;
    this.pendingJump = null;
    this.dedupFloor = null;
  }

  // Surge window bookkeeping; returns true when the frame must be rejected 'surge'.
  _surgeExceeded() {
    if (this.maxFramesPerSecond === 0) return false;
    const t = Number(this.now());
    const bucket = Number.isFinite(t) ? Math.floor(t / 1000) : this.surgeBucket;
    if (bucket !== this.surgeBucket) {
      // Leave degraded mode only after a full window with no surge rejects.
      if (this.surgeRejectedInBucket === 0 || bucket !== this.surgeBucket + 1) this.degraded = false;
      this.surgeBucket = bucket;
      this.surgeAdmitted = 0;
      this.surgeRejectedInBucket = 0;
    }
    if (this.surgeAdmitted < this.maxFramesPerSecond) return false;
    if (!this.degraded) { this.degraded = true; this.stats.surgeEvents++; }
    this.surgeRejectedInBucket++;
    return true;
  }

  // Returns a reject reason, or null when the frame's streamSid is acceptable.
  _checkStream(sid) {
    if (sid == null) return null;
    if (typeof sid !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(sid)) return 'stream_sid';
    if (sid === this.streamSid) return null;
    if (this.retiredSids.has(sid)) return 'stream_retired';
    if (this.streamSid !== null) {
      if (this.stats.streamResets >= this.maxStreamResets) return 'stream_sid';
      this.retiredSids.add(this.streamSid);
      this.stats.streamResets++;
      this.reset();
    }
    this.streamSid = sid;
    return null;
  }

  /**
   * Inspect one inbound media frame.
   * @param {string} payloadBase64 - media.payload
   * @param {Object} [meta] - { chunk, track, timestamp, streamSid } from the Twilio media event.
   * @returns {{ accept: boolean, reason: string, buffer: Buffer|null }}
   */
  inspect(payloadBase64, meta) {
    if (meta === null || typeof meta !== 'object') meta = {};
    if (typeof payloadBase64 !== 'string' || payloadBase64.length === 0 ||
        payloadBase64.length % 4 !== 0 || !BASE64_RE.test(payloadBase64)) {
      this.stats.rejectedMalformed++;
      return { accept: false, reason: 'malformed', buffer: null };
    }

    // Size check on the encoded length first so we never decode a huge payload.
    const decodedLen = (payloadBase64.length / 4) * 3 -
      (payloadBase64.endsWith('==') ? 2 : payloadBase64.endsWith('=') ? 1 : 0);
    if (decodedLen > this.maxPayloadBytes) {
      this.stats.rejectedOversize++;
      this.stats.savedBytes += decodedLen;
      return { accept: false, reason: 'oversize', buffer: null };
    }

    if (meta.track != null && meta.track !== this.expectedTrack) {
      this.stats.rejectedTrack++;
      this.stats.savedBytes += decodedLen;
      return { accept: false, reason: 'track', buffer: null };
    }

    // Surge cap runs before any sequence / stream state is mutated.
    if (this._surgeExceeded()) {
      this.stats.rejectedSurge++;
      this.stats.savedBytes += decodedLen;
      return { accept: false, reason: 'surge', buffer: null };
    }

    let chunk = NaN;
    if (meta.chunk == null && this.highestChunk !== null &&
        (this.requireChunkIds || (meta.streamSid != null && meta.streamSid !== this.streamSid))) {
      // Sequenced stream: an id-less frame cannot be dedup/stale-checked, and must never
      // adopt a new streamSid. Reject before stream adoption (see TRUTH-469).
      this.stats.rejectedChunkId++;
      this.stats.savedBytes += decodedLen;
      return { accept: false, reason: 'chunk_id', buffer: null };
    }
    if (meta.chunk != null) {
      const raw = meta.chunk;
      chunk = typeof raw === 'number' ? raw
        : typeof raw === 'string' && /^\d{1,15}$/.test(raw) ? Number(raw) : NaN;
      if (!Number.isSafeInteger(chunk) || chunk < 0) {
        this.stats.rejectedChunkId++;
        this.stats.savedBytes += decodedLen;
        return { accept: false, reason: 'chunk_id', buffer: null };
      }
    }

    // Stream adoption runs only after the chunk id is validated (TRUTH-469): a
    // frame with a fresh streamSid and an invalid chunk id must not retire the
    // live stream and wedge every following real frame as 'stream_retired'.
    const streamReject = this._checkStream(meta.streamSid);
    if (streamReject) {
      this.stats.rejectedStream++;
      this.stats.savedBytes += decodedLen;
      return { accept: false, reason: streamReject, buffer: null };
    }
    if (Number.isFinite(chunk)) {
      if (this.highestChunk !== null && chunk - this.highestChunk > this.maxForwardJump) {
        if (this.pendingJump !== null && chunk === this.pendingJump + 1) {
          // Two consecutive ids confirm a genuine stream restart: resync without
          // charging the whole gap as lost frames.
          this.stats.resyncs++;
          this.seenChunks.clear();
          this.seenOrder = [];
          this.dedupFloor = null;
          this._remember(this.pendingJump);
          this.highestChunk = this.pendingJump;
          this.baseChunk = this.pendingJump;
          this.pendingJump = null;
        } else {
          this.pendingJump = chunk;
          this.stats.rejectedJump++;
          this.stats.savedBytes += decodedLen;
          return { accept: false, reason: 'jump', buffer: null };
        }
      } else {
        this.pendingJump = null;
      }
      if (this.seenChunks.has(chunk)) {
        this.stats.rejectedDuplicate++;
        this.stats.savedBytes += decodedLen;
        return { accept: false, reason: 'duplicate', buffer: null };
      }
      if ((this.highestChunk !== null && chunk < this.highestChunk - this.reorderWindow) ||
          (this.dedupFloor !== null && chunk <= this.dedupFloor)) {
        this.stats.rejectedStale++;
        this.stats.savedBytes += decodedLen;
        return { accept: false, reason: 'stale', buffer: null };
      }
      if (this.highestChunk === null) {
        this.highestChunk = chunk;
        this.baseChunk = chunk;
      } else if (chunk > this.highestChunk) {
        this.stats.lostFrames += chunk - this.highestChunk - 1;
        this.highestChunk = chunk;
      } else if (chunk > this.baseChunk && this.stats.lostFrames > 0) {
        // Late (in-window) arrival fills a gap previously counted as lost.
        // Chunks below the stream's first chunk were never counted as lost.
        this.stats.lostFrames--;
      }
      this._remember(chunk);
    }

    this.stats.accepted++;
    if (this.maxFramesPerSecond !== 0) this.surgeAdmitted++;
    return { accept: true, reason: 'ok', buffer: Buffer.from(payloadBase64, 'base64') };
  }

  getMetrics() {
    const s = this.stats;
    const rejected = s.rejectedMalformed + s.rejectedOversize + s.rejectedTrack +
      s.rejectedDuplicate + s.rejectedStale + s.rejectedChunkId + s.rejectedJump + s.rejectedStream +
      s.rejectedSurge;
    return {
      ...s,
      rejected,
      // Every decodable frame we drop would have been billed as audio (TRIAL-B-PRICE-PKG-01:
      // forged chunk id / jump / stream / oversize drops were missing from the savings
      // figure). Malformed frames never decode, so they never reach the tokenizer.
      tokensSaved: (rejected - s.rejectedMalformed) * TOKENS_PER_FRAME,
      highestChunk: this.highestChunk,
      streamSid: this.streamSid,
      degraded: this.degraded
    };
  }
}

module.exports = { AudioIngressGuard, TOKENS_PER_FRAME };
