'use strict';
/**
 * DHV CORP — Series C Canonical SOT Tests
 * FABLE51-ARCH-03-AXIRATE-DUAL-STREAM-QA
 *
 * Verifies Dual-Stream PBX SIP capture normalization, WebSocket audio stream
 * normalization, 12-point AxiRate rubric scoring, and Langfuse trace export.
 */

const assert = require('assert');
const {
  AXIRATE_12POINT_RUBRIC,
  CAPTURE_SOURCES,
  CONFIDENCE_FLOOR,
  normalizeSipDualChannel,
  normalizeWebSocketStream,
  scoreAxiRate,
  exportLangfuseTrace,
  evaluateDualStream
} = require('../lib/axirate_dual_stream_engine');

console.log('=== Running test_axirate_dual_stream_langfuse (FABLE51-ARCH-03-AXIRATE-DUAL-STREAM-QA) ===');

async function run() {
  let passed = 0;

  // Test 1: Rubric definition completeness (12 points)
  {
    assert.strictEqual(AXIRATE_12POINT_RUBRIC.length, 12, 'Rubric must contain exactly 12 items');
    const codes = new Set(AXIRATE_12POINT_RUBRIC.map(r => r.code));
    assert.strictEqual(codes.size, 12, 'All 12 rubric codes must be unique');
    assert.ok(codes.has('RB-001'), 'RB-001 must exist');
    assert.ok(codes.has('RB-012'), 'RB-012 must exist');
    console.log('  [1/7] 12-point AxiRate rubric definition: OK');
    passed++;
  }

  // Test 2: Dual-channel SIP trunk normalization
  {
    const sipRecording = {
      callId: 'SIP-CALL-88912',
      sampleRate: 8000,
      channels: [
        {
          channelIndex: 0,
          role: 'caller',
          segments: [
            { startMs: 1000, endMs: 3500, text: 'Hello, my water heater is leaking in the basement.', confidence: 0.95 },
            { startMs: 7000, endMs: 9500, text: 'My name is John Doe, 123 Elm St, no injuries.', confidence: 0.92 }
          ]
        },
        {
          channelIndex: 1,
          role: 'agent',
          segments: [
            { startMs: 3800, endMs: 6500, text: 'Thank you for calling Agent Angel. This call is recorded. Let me help you.', confidence: 0.98 },
            { startMs: 10000, endMs: 12500, text: 'Got it John, reference #AA-991. Our technician is dispatched.', confidence: 0.97 }
          ]
        }
      ],
      totalDurationMs: 14000
    };

    const norm = normalizeSipDualChannel(sipRecording);
    assert.strictEqual(norm.callId, 'SIP-CALL-88912');
    assert.strictEqual(norm.source, CAPTURE_SOURCES.SIP_DUAL_CHANNEL);
    assert.ok(norm.turns.length >= 4, 'Must derive separate conversation turns');
    assert.ok(norm.agentTalkRatio > 0 && norm.agentTalkRatio < 1, 'Talk ratio must be calculated');
    console.log('  [2/7] dual-channel SIP trunk audio normalization: OK');
    passed++;
  }

  // Test 3: SIP dead-air / one-sided silence adversarial resilience
  {
    const silentRecording = {
      callId: 'SIP-SILENT-001',
      channels: [
        { channelIndex: 0, role: 'caller', segments: [] },
        { channelIndex: 1, role: 'agent', segments: [] }
      ],
      totalDurationMs: 5000
    };

    const norm = normalizeSipDualChannel(silentRecording);
    assert.strictEqual(norm.agentTalkRatio, 0, 'Zero audio must safely yield 0 ratio without NaN');
    assert.strictEqual(norm.turns.length, 0);

    const score = scoreAxiRate(norm);
    assert.ok(!Number.isNaN(score.overallAxiRateScore), 'Overall score must not be NaN');
    console.log('  [3/7] SIP dead-air & silence divide-by-zero resilience: OK');
    passed++;
  }

  // Test 4: Bidirectional WebSocket stream with jitter reordering
  {
    // Out-of-order timestamp delivery simulation
    const wsFrames = [
      { frameId: 3, timestampMs: 5000, direction: 'outbound', text: 'I am assigning a plumber right away.', confidence: 0.94 },
      { frameId: 1, timestampMs: 1000, direction: 'outbound', text: 'Agent Angel recorded line, how can I help?', confidence: 0.98 },
      { frameId: 2, timestampMs: 2500, direction: 'inbound', text: 'Pipe burst in the kitchen!', confidence: 0.91 }
    ];

    const norm = normalizeWebSocketStream({ callId: 'WS-CALL-3301', frames: wsFrames });
    assert.strictEqual(norm.turns[0].text, 'Agent Angel recorded line, how can I help?');
    assert.strictEqual(norm.turns[1].text, 'Pipe burst in the kitchen!');
    assert.strictEqual(norm.turns[2].text, 'I am assigning a plumber right away.');
    console.log('  [4/7] WebSocket audio stream jitter sorting & normalization: OK');
    passed++;
  }

  // Test 5: 12-point rubric scoring logic
  {
    const richNormalized = {
      callId: 'EVAL-CALL-01',
      source: CAPTURE_SOURCES.WEBSOCKET_BIDIRECTIONAL,
      durationMs: 45000,
      agentTalkRatio: 0.45,
      deadAirMs: 800,
      confidence: 0.92,
      turns: [
        { speaker: 'agent', text: 'Hello, Agent Angel recorded line. How can I assist you today?' },
        { speaker: 'caller', text: 'My name is Sarah Connor, policy POL-8812, my roof is leaking at 456 Oak St.' },
        { speaker: 'agent', text: 'I am so sorry to hear about that roof leak Sarah. Is anyone injured?' },
        { speaker: 'caller', text: 'No one is injured, the area is safe.' },
        { speaker: 'agent', text: 'Understood. Your claim reference is REF-4091. A crew is en route.' }
      ]
    };

    const scored = scoreAxiRate(richNormalized);
    assert.ok(scored.overallAxiRateScore >= 80, 'Well-formed call should achieve high AxiRate score');
    assert.strictEqual(scored.scoredMetricCount, 12);
    assert.strictEqual(scored.passedMetricCount >= 10, true);
    console.log('  [5/7] 12-point AxiRate rubric evaluation: OK (' + scored.overallAxiRateScore + '/100)');
    passed++;
  }

  // Test 6: Langfuse JSON trace export compatibility
  {
    const mockNorm = {
      callId: 'TRACE-CALL-99',
      source: CAPTURE_SOURCES.SIP_DUAL_CHANNEL,
      durationMs: 30000,
      turns: [{ speaker: 'agent', text: 'Hello' }]
    };
    const mockScore = scoreAxiRate({ ...mockNorm, confidence: 0.9, agentTalkRatio: 0.5, deadAirMs: 500 });
    const trace = exportLangfuseTrace(mockScore, mockNorm);

    assert.ok(trace.id.startsWith('trace_'));
    assert.strictEqual(trace.name, 'axirate_dual_stream_eval');
    assert.strictEqual(trace.input.callId, 'TRACE-CALL-99');
    assert.ok(Array.isArray(trace.scores));
    assert.strictEqual(trace.scores.length, 12);
    assert.strictEqual(trace.metadata.captureSource, CAPTURE_SOURCES.SIP_DUAL_CHANNEL);
    console.log('  [6/7] Langfuse-compatible JSON evaluation trace export: OK');
    passed++;
  }

  // Test 7: Unified evaluateDualStream pipeline
  {
    const pipeline = evaluateDualStream({
      sipRecording: {
        callId: 'SIP-PIPE-01',
        channels: [
          { channelIndex: 0, role: 'caller', segments: [{ startMs: 500, endMs: 2000, text: 'Need quote', confidence: 0.9 }] },
          { channelIndex: 1, role: 'agent', segments: [{ startMs: 2200, endMs: 4000, text: 'Hello from Agent Angel recorded line', confidence: 0.95 }] }
        ],
        totalDurationMs: 5000
      },
      wsStream: {
        callId: 'WS-PIPE-01',
        frames: [
          { frameId: 1, timestampMs: 100, direction: 'outbound', text: 'Agent Angel line', confidence: 0.98 },
          { frameId: 2, timestampMs: 1200, direction: 'inbound', text: 'AC is broken', confidence: 0.92 }
        ]
      }
    });

    assert.ok(pipeline.sip && pipeline.sip.langfuseTrace);
    assert.ok(pipeline.ws && pipeline.ws.langfuseTrace);
    assert.strictEqual(pipeline.sip.score.callId, 'SIP-PIPE-01');
    assert.strictEqual(pipeline.ws.score.callId, 'WS-PIPE-01');
    console.log('  [7/7] unified evaluateDualStream pipeline: OK');
    passed++;
  }

  console.log(`\n${passed}/7 tests passed.`);
  console.log('=== test_axirate_dual_stream_langfuse: ALL TESTS PASSED ===');
}

run().catch(err => {
  console.error('TEST SUITE FAILED:', err && err.stack ? err.stack : err);
  process.exit(1);
});
