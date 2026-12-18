'use strict';
/**
 * stream_ladder_provenance_guard.js
 * Hardens the audio/token stream path in the AA.IO agent core (angel-voice-server).
 *
 * For every live voice/token stream (callSid), chunks arrive out of a socket in
 * sequence order ("ladder" = monotonic seq rungs). This guard:
 *   - rejects replayed/out-of-order/skipped-seq chunks (ladder integrity)
 *   - rejects chunks that exceed the per-chunk byte budget (token/audio efficiency)
 *   - chains each accepted chunk into a running sha256 hash ("provenance" chain)
 *     so the full stream can be verified end-to-end after the call ends
 *   - records inter-chunk latency so degraded audio streams can be flagged
 *
 *   node stream_ladder_provenance_guard.js --self-test   -> regression test, exit 0/1
 */
const crypto = require('crypto');

const DEFAULT_MAX_CHUNK_BYTES = 8192; // token/audio efficiency budget per chunk
const DEFAULT_MAX_LATENCY_MS = 2000;  // flag degraded audio latency

function chunkByteLength(chunk) {
  if (Buffer.isBuffer(chunk)) return chunk.length;
  return Buffer.byteLength(typeof chunk === 'string' ? chunk : JSON.stringify(chunk), 'utf8');
}

function chunkDigestInput(chunk) {
  if (Buffer.isBuffer(chunk)) return chunk;
  return Buffer.from(typeof chunk === 'string' ? chunk : JSON.stringify(chunk), 'utf8');
}

function createStreamLadderGuard(opts = {}) {
  const maxChunkBytes = opts.maxChunkBytes || DEFAULT_MAX_CHUNK_BYTES;
  const maxLatencyMs = opts.maxLatencyMs || DEFAULT_MAX_LATENCY_MS;
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const streams = new Map();

  function getOrCreate(streamId) {
    let s = streams.get(streamId);
    if (!s) {
      s = { seq: -1, provenanceHash: 'GENESIS', chunkCount: 0, bytesIn: 0, lastTs: null, flaggedLatencyCount: 0, closed: false };
      streams.set(streamId, s);
    }
    return s;
  }

  function ingestChunk(streamId, seq, chunk) {
    const s = getOrCreate(streamId);
    if (s.closed) {
      return { ok: false, error: 'ERR_STREAM_CLOSED' };
    }
    if (!Number.isInteger(seq) || seq < 0) {
      return { ok: false, error: 'ERR_LADDER_SEQ_INVALID' };
    }
    if (seq <= s.seq) {
      return { ok: false, error: 'ERR_LADDER_SEQ_REPLAYED', expectedSeq: s.seq + 1, gotSeq: seq };
    }
    if (seq !== s.seq + 1) {
      return { ok: false, error: 'ERR_LADDER_SEQ_SKIPPED', expectedSeq: s.seq + 1, gotSeq: seq };
    }
    const byteLength = chunkByteLength(chunk);
    if (byteLength > maxChunkBytes) {
      return { ok: false, error: 'ERR_CHUNK_BUDGET_EXCEEDED', byteLength, maxChunkBytes };
    }

    const ts = now();
    let latencyMs = null;
    let latencyFlagged = false;
    if (s.lastTs !== null) {
      latencyMs = ts - s.lastTs;
      if (latencyMs > maxLatencyMs) {
        latencyFlagged = true;
        s.flaggedLatencyCount += 1;
      }
    }

    const provenanceHash = crypto.createHash('sha256')
      .update(s.provenanceHash)
      .update(chunkDigestInput(chunk))
      .digest('hex');

    s.seq = seq;
    s.provenanceHash = provenanceHash;
    s.chunkCount += 1;
    s.bytesIn += byteLength;
    s.lastTs = ts;

    return { ok: true, seq, byteLength, latencyMs, latencyFlagged, provenanceHash, chunkCount: s.chunkCount };
  }

  function closeStream(streamId) {
    const s = getOrCreate(streamId);
    s.closed = true;
    return getStreamProvenance(streamId);
  }

  function getStreamProvenance(streamId) {
    const s = streams.get(streamId);
    if (!s) return null;
    return {
      streamId,
      seq: s.seq,
      chunkCount: s.chunkCount,
      bytesIn: s.bytesIn,
      provenanceHash: s.provenanceHash,
      flaggedLatencyCount: s.flaggedLatencyCount,
      closed: s.closed
    };
  }

  return { ingestChunk, closeStream, getStreamProvenance, maxChunkBytes, maxLatencyMs };
}

// ---------------------------------------------------------------------------
function selfTest() {
  const assert = require('assert');
  let passed = 0;
  function ok(name, cond) { assert.ok(cond, name); passed += 1; console.log(`  PASS ${name}`); }

  // 1. Happy path: sequential chunks build a stable provenance hash chain.
  let clock = 1000;
  const guard = createStreamLadderGuard({ now: () => clock, maxChunkBytes: 64, maxLatencyMs: 50 });
  const r0 = guard.ingestChunk('CALL-1', 0, 'hello-audio-chunk-0');
  ok('seq 0 accepted', r0.ok === true && r0.provenanceHash.length === 64);
  clock += 10;
  const r1 = guard.ingestChunk('CALL-1', 1, 'hello-audio-chunk-1');
  ok('seq 1 accepted + latency measured under threshold', r1.ok === true && r1.latencyMs === 10 && r1.latencyFlagged === false);

  // 2. Token/audio efficiency: oversized chunk rejected (budget enforcement).
  clock += 10;
  const rBig = guard.ingestChunk('CALL-1', 2, 'x'.repeat(200));
  ok('oversized chunk rejected (token/audio efficiency budget)', rBig.ok === false && rBig.error === 'ERR_CHUNK_BUDGET_EXCEEDED');

  // 3. Ladder integrity: replayed seq rejected.
  const rReplay = guard.ingestChunk('CALL-1', 1, 'replay-attempt');
  ok('replayed seq rejected', rReplay.ok === false && rReplay.error === 'ERR_LADDER_SEQ_REPLAYED');

  // 4. Ladder integrity: skipped seq rejected.
  const rSkip = guard.ingestChunk('CALL-1', 5, 'skip-attempt');
  ok('skipped seq rejected', rSkip.ok === false && rSkip.error === 'ERR_LADDER_SEQ_SKIPPED');

  // 5. Degraded audio latency flagged above threshold (regression: audio latency).
  clock += 500;
  const rSlow = guard.ingestChunk('CALL-1', 2, 'slow-chunk');
  ok('high-latency chunk flagged but still accepted', rSlow.ok === true && rSlow.latencyFlagged === true && rSlow.latencyMs === 510);

  // 6. Provenance chain is deterministic/tamper-evident: same inputs -> same final hash.
  const guardA = createStreamLadderGuard({ now: () => 0 });
  const guardB = createStreamLadderGuard({ now: () => 0 });
  guardA.ingestChunk('S', 0, 'abc'); guardA.ingestChunk('S', 1, 'def');
  guardB.ingestChunk('S', 0, 'abc'); guardB.ingestChunk('S', 1, 'def');
  ok('identical chunk sequences produce identical provenance hash', guardA.getStreamProvenance('S').provenanceHash === guardB.getStreamProvenance('S').provenanceHash);
  guardB.ingestChunk('S2', 0, 'abc'); guardB.ingestChunk('S2', 1, 'DEF-TAMPERED');
  ok('tampered chunk content produces a different provenance hash', guardB.getStreamProvenance('S2').provenanceHash !== guardA.getStreamProvenance('S').provenanceHash);

  // 7. Closed stream rejects further chunks (prevents post-close injection).
  const prov = guard.closeStream('CALL-1');
  ok('closeStream returns final provenance snapshot', prov.streamId === 'CALL-1' && prov.chunkCount === 3);
  const rAfterClose = guard.ingestChunk('CALL-1', 3, 'late-chunk');
  ok('chunk after close rejected', rAfterClose.ok === false && rAfterClose.error === 'ERR_STREAM_CLOSED');

  console.log(`SELF-TEST PASS: ${passed}/${passed} assertions (ladder integrity + provenance chain + token/audio efficiency + latency)`);
}

if (require.main === module) {
  if (process.argv.includes('--self-test')) {
    try { selfTest(); process.exit(0); } catch (err) { console.error('SELF-TEST FAIL:', err && err.stack || err); process.exit(1); }
  }
}

module.exports = { createStreamLadderGuard };
