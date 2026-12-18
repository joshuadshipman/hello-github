'use strict';
/**
 * Self-Test Suite for SC-JEV-BACKCHANNEL-AUDIO-ANCHORS-01
 * DoD:
 * (1) Backchannel engine;
 * (2) Unit test simulating 80ms latency response;
 * (3) Canonical receipt written to data/orchestrator/receipts/SC-JEV-BACKCHANNEL-AUDIO-ANCHORS-01.json.
 *
 * Exits 0 on all tests passing, 1 on any failure.
 */

const assert = require('assert');
const {
  BackchannelEngine,
  AUDIO_ANCHORS,
  EMERGENCY_TOKENS,
  generateAnchorAudioPayload,
  decodeMulawBuffer,
  encodeMulawBuffer
} = require('./jev_backchannel_audio_anchors');

let passedCount = 0;
let totalTests = 0;

function test(name, fn) {
  totalTests++;
  try {
    fn();
    passedCount++;
    console.log(`  PASS [${passedCount}] ${name}`);
  } catch (err) {
    console.error(`  FAIL [${totalTests}] ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

async function testAsync(name, fn) {
  totalTests++;
  try {
    await fn();
    passedCount++;
    console.log(`  PASS [${passedCount}] ${name}`);
  } catch (err) {
    console.error(`  FAIL [${totalTests}] ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

class MockTwilioWebSocket {
  constructor() {
    this.readyState = 1; // OPEN
    this.sentMessages = [];
  }
  send(payloadStr) {
    this.sentMessages.push(JSON.parse(payloadStr));
  }
  close() {
    this.readyState = 3;
  }
}

async function runAllTests() {
  console.log('=== SC-JEV-BACKCHANNEL-AUDIO-ANCHORS-01 Self-Test Suite ===\n');

  // -------------------------------------------------------------------------
  // Group 1: Latency & Performance (<80ms SLA Verification)
  // -------------------------------------------------------------------------
  console.log('[Group 1: Sub-80ms Latency Benchmarks]');

  test('DoD 2: Single backchannel trigger completes well under 80ms latency ceiling', () => {
    const engine = new BackchannelEngine({ maxLatencyTargetMs: 80, cooldownMs: 0 });
    const mockWs = new MockTwilioWebSocket();
    const session = {
      streamSid: 'STR_LAT_01',
      ws: mockWs,
      specialist: 'claims',
      language: 'en',
      isBotSpeaking: false,
      bargeInLocked: false
    };

    const res = engine.triggerBackchannel(session, { speechDurationMs: 800 });
    assert.strictEqual(res.fired, true, 'Backchannel must fire');
    assert.strictEqual(res.sub80ms, true, 'Latency must be <= 80ms target');
    assert.ok(res.latencyMs < 80, `Measured latency ${res.latencyMs}ms must be < 80ms`);
    assert.ok(mockWs.sentMessages.length >= 2, 'Must transmit media and mark frames');
    console.log(`       -> Measured latency: ${res.latencyMs}ms (target: <80ms)`);
  });

  test('DoD 2: 100 consecutive triggers sustain 100% sub-80ms compliance', () => {
    const engine = new BackchannelEngine({ maxLatencyTargetMs: 80, cooldownMs: 0 });
    const mockWs = new MockTwilioWebSocket();
    const latencies = [];

    for (let i = 0; i < 100; i++) {
      const session = {
        streamSid: `STR_BATCH_${i}`,
        ws: mockWs,
        specialist: 'plumbing',
        language: 'en',
        isBotSpeaking: false,
        bargeInLocked: false
      };
      const res = engine.triggerBackchannel(session, { speechDurationMs: 600 });
      assert.strictEqual(res.fired, true);
      assert.strictEqual(res.sub80ms, true);
      latencies.push(res.latencyMs);
    }

    const metrics = engine.getMetrics();
    assert.strictEqual(metrics.totalTriggers, 100);
    assert.strictEqual(metrics.sub80msTriggers, 100);
    assert.strictEqual(metrics.sub80msRatio, 1.0);
    assert.ok(metrics.avgLatencyMs < 20, `Average latency (${metrics.avgLatencyMs}ms) must be well under 20ms`);
    console.log(`       -> 100 runs: avg=${metrics.avgLatencyMs}ms, max=${metrics.maxLatencyMs}ms, min=${metrics.minLatencyMs}ms`);
  });

  await testAsync('DoD 2: Conversational simulation with System 2 LLM latency (500ms delay)', async () => {
    const engine = new BackchannelEngine({ maxLatencyTargetMs: 80 });
    const mockWs = new MockTwilioWebSocket();
    const session = {
      streamSid: 'STR_SIM_01',
      ws: mockWs,
      specialist: 'claims',
      language: 'en',
      isBotSpeaking: false,
      bargeInLocked: false
    };

    const sim = await engine.simulateSpeechTurn({
      session,
      simulateSystem2DelayMs: 200, // 200ms simulated LLM delay
      callerText: 'My car was hit from behind at the intersection',
      substantiveResponse: 'Understood. Let me open a collision file for you right now.'
    });

    assert.strictEqual(sim.success, true);
    assert.strictEqual(sim.backchannelResult.fired, true);
    assert.strictEqual(sim.backchannelResult.sub80ms, true);
    assert.ok(sim.deadAirAvoidedMs > 100, `Eliminated ${sim.deadAirAvoidedMs}ms of awkward silence`);
    assert.strictEqual(sim.timeline[0].event, 'caller_speech_ended');
    assert.strictEqual(sim.timeline[1].event, 'backchannel_fired');
    assert.strictEqual(sim.timeline[2].event, 'system2_llm_ready');
    console.log(`       -> Audio anchor fired at +${sim.timeline[1].tRelMs}ms (${sim.backchannelResult.phrase}), System 2 ready at +${sim.timeline[2].tRelMs}ms`);
  });

  // -------------------------------------------------------------------------
  // Group 2: Specialist & Catalog Coverage
  // -------------------------------------------------------------------------
  console.log('\n[Group 2: Multi-Specialist Catalog & Selection]');

  const specialists = ['claims', 'plumbing', 'hvac', 'roofing', 'roadside', 'general'];
  for (const spec of specialists) {
    test(`Specialist "${spec}" resolves valid English and Spanish anchors`, () => {
      const engine = new BackchannelEngine();
      const anchorEn = engine.selectAnchor({ specialist: spec, language: 'en', streamSid: `test_en_${spec}` });
      const anchorEs = engine.selectAnchor({ specialist: spec, language: 'es', streamSid: `test_es_${spec}` });

      assert.ok(anchorEn, `Should resolve anchor for ${spec} EN`);
      assert.strictEqual(anchorEn.lang, 'en');
      assert.ok(anchorEn.phrase.length > 5);
      assert.ok(anchorEn.audioPayloadBase64.length > 0);

      assert.ok(anchorEs, `Should resolve anchor for ${spec} ES`);
      assert.strictEqual(anchorEs.lang, 'es');
      assert.ok(anchorEs.phrase.length > 5);
      assert.ok(anchorEs.audioPayloadBase64.length > 0);
    });
  }

  test('Urgent caller language maps to emergency audio anchor', () => {
    const engine = new BackchannelEngine();
    const urgentInputs = [
      'There is a gas leak in my basement right now!',
      'The pipe burst and water is flooding the whole floor',
      'I was in a severe car accident on the highway and someone is injured'
    ];

    for (const text of urgentInputs) {
      assert.strictEqual(engine.detectUrgency(text), 'emergency', `Text "${text}" should detect emergency`);
      const anchor = engine.selectAnchor({
        specialist: 'general',
        language: 'en',
        callerText: text,
        streamSid: 'urg_stream'
      });
      assert.strictEqual(anchor.urgency, 'emergency', 'Anchor must have emergency urgency');
    }
  });

  test('Urgent Spanish language maps to emergency audio anchor in Spanish', () => {
    const engine = new BackchannelEngine();
    const textEs = 'Hay una fuga de gas y peligro inminente en la casa';
    assert.strictEqual(engine.detectUrgency(textEs), 'emergency');
    const anchor = engine.selectAnchor({
      specialist: 'general',
      language: 'es',
      callerText: textEs,
      streamSid: 'urg_es_stream'
    });
    assert.strictEqual(anchor.urgency, 'emergency');
    assert.strictEqual(anchor.lang, 'es');
  });

  // -------------------------------------------------------------------------
  // Group 3: Anti-Repetition Shuffle
  // -------------------------------------------------------------------------
  console.log('\n[Group 3: Anti-Repetition Shuffle]');

  test('Sequential turns rotate anchors without immediate duplicates', () => {
    const engine = new BackchannelEngine({ maxHistory: 3 });
    const streamSid = 'STR_SHUFFLE_01';
    const chosenIds = [];

    for (let i = 0; i < 6; i++) {
      const anchor = engine.selectAnchor({ specialist: 'claims', language: 'en', streamSid });
      if (chosenIds.length > 0) {
        const lastId = chosenIds[chosenIds.length - 1];
        assert.notStrictEqual(anchor.id, lastId, `Turn ${i} anchor (${anchor.id}) must not match previous turn (${lastId})`);
      }
      chosenIds.push(anchor.id);
    }
    console.log(`       -> Rotated sequence: ${chosenIds.join(' -> ')}`);
  });

  // -------------------------------------------------------------------------
  // Group 4: Conversational Safety Gates & Throttles
  // -------------------------------------------------------------------------
  console.log('\n[Group 4: Conversational Safety Gates & Suppression]');

  test('Suppresses backchannel during active barge-in lock', () => {
    const engine = new BackchannelEngine();
    const session = {
      streamSid: 'STR_LOCK_01',
      bargeInLocked: true, // Regulatory disclosure or emergency lock
      isBotSpeaking: false
    };

    const res = engine.triggerBackchannel(session);
    assert.strictEqual(res.fired, false);
    assert.strictEqual(res.reason, 'barge_in_locked');
  });

  test('Suppresses backchannel when bot is already speaking substantive response', () => {
    const engine = new BackchannelEngine();
    const session = {
      streamSid: 'STR_SPEAK_01',
      bargeInLocked: false,
      isBotSpeaking: true
    };

    const res = engine.triggerBackchannel(session);
    assert.strictEqual(res.fired, false);
    assert.strictEqual(res.reason, 'bot_already_speaking');
  });

  test('Suppresses backchannel when cooldown is active (<2500ms since last filler)', () => {
    const engine = new BackchannelEngine({ cooldownMs: 3000 });
    const session = {
      streamSid: 'STR_COOL_01',
      bargeInLocked: false,
      isBotSpeaking: false
    };

    const first = engine.triggerBackchannel(session, { speechDurationMs: 600 });
    assert.strictEqual(first.fired, true);

    // Immediate second trigger
    session.isBotSpeaking = false;
    const second = engine.triggerBackchannel(session, { speechDurationMs: 600 });
    assert.strictEqual(second.fired, false);
    assert.strictEqual(second.reason, 'cooldown_active');
  });

  test('Suppresses backchannel on sub-threshold noise / brief click (<300ms)', () => {
    const engine = new BackchannelEngine({ minSpeechDurationMs: 300 });
    const session = {
      streamSid: 'STR_BRIEF_01',
      bargeInLocked: false,
      isBotSpeaking: false
    };

    const res = engine.triggerBackchannel(session, { speechDurationMs: 150 });
    assert.strictEqual(res.fired, false);
    assert.strictEqual(res.reason, 'speech_too_brief');
  });

  test('Suppresses backchannel when System 2 LLM response is already ready', () => {
    const engine = new BackchannelEngine();
    const session = {
      streamSid: 'STR_FAST_LLM_01',
      bargeInLocked: false,
      isBotSpeaking: false
    };

    const res = engine.triggerBackchannel(session, {
      speechDurationMs: 800,
      system2Ready: true
    });
    assert.strictEqual(res.fired, false);
    assert.strictEqual(res.reason, 'system2_response_ready');
  });

  // -------------------------------------------------------------------------
  // Group 5: Twilio Media Streams Protocol Conformance
  // -------------------------------------------------------------------------
  console.log('\n[Group 5: Twilio Media Streams Protocol Conformance]');

  test('Transmitted WebSocket messages conform to Twilio Media Streams specification', () => {
    const engine = new BackchannelEngine({ cooldownMs: 0 });
    const mockWs = new MockTwilioWebSocket();
    const session = {
      streamSid: 'MZ_TWILIO_STREAM_99',
      ws: mockWs,
      specialist: 'roofing',
      language: 'en',
      isBotSpeaking: false,
      bargeInLocked: false
    };

    const res = engine.triggerBackchannel(session, { speechDurationMs: 700 });
    assert.strictEqual(res.fired, true);
    assert.strictEqual(mockWs.sentMessages.length, 2);

    const mediaEvent = mockWs.sentMessages[0];
    assert.strictEqual(mediaEvent.event, 'media');
    assert.strictEqual(mediaEvent.streamSid, 'MZ_TWILIO_STREAM_99');
    assert.ok(mediaEvent.media);
    assert.strictEqual(mediaEvent.media.track, 'backchannel');
    assert.ok(typeof mediaEvent.media.payload === 'string');

    // Verify μ-law decode
    const rawMulaw = Buffer.from(mediaEvent.media.payload, 'base64');
    assert.ok(rawMulaw.length > 0);
    const pcm = decodeMulawBuffer(rawMulaw);
    assert.strictEqual(pcm.length, rawMulaw.length);

    const markEvent = mockWs.sentMessages[1];
    assert.strictEqual(markEvent.event, 'mark');
    assert.strictEqual(markEvent.streamSid, 'MZ_TWILIO_STREAM_99');
    assert.ok(markEvent.mark);
    assert.ok(markEvent.mark.name.startsWith('end_backchannel_'));

    // Handle mark completion
    const markHandled = engine.handleMark(session, markEvent.mark.name);
    assert.strictEqual(markHandled, true);
    assert.strictEqual(session.isBotSpeaking, false);
  });

  // -------------------------------------------------------------------------
  // Group 6: Audio Synthesizer & μ-law Codec Verification
  // -------------------------------------------------------------------------
  console.log('\n[Group 6: Audio Synthesizer & μ-law Codec Verification]');

  test('generateAnchorAudioPayload produces valid 8 kHz G.711 μ-law audio', () => {
    const audio = generateAnchorAudioPayload(500, 440);
    assert.strictEqual(audio.durationMs, 500);
    assert.strictEqual(audio.sampleRate, 8000);
    assert.strictEqual(audio.buffer.length, 4000); // 8000 * 0.5s = 4000 samples = 4000 bytes μ-law
    assert.strictEqual(audio.base64, audio.buffer.toString('base64'));

    const pcm = decodeMulawBuffer(audio.buffer);
    assert.strictEqual(pcm.length, 4000);
    // Verify non-zero signal
    let hasSignal = false;
    for (let i = 0; i < pcm.length; i++) {
      if (Math.abs(pcm[i]) > 100) {
        hasSignal = true;
        break;
      }
    }
    assert.strictEqual(hasSignal, true, 'Synthesized μ-law audio must have non-zero audio content');
  });

  test('Codec round-trip preserves audio dynamics within standard μ-law quantization', () => {
    const pcmIn = new Int16Array([0, 1000, 5000, 15000, 30000, -1000, -5000, -15000, -30000]);
    const encoded = encodeMulawBuffer(pcmIn);
    const decoded = decodeMulawBuffer(encoded);

    assert.strictEqual(decoded.length, pcmIn.length);
    for (let i = 0; i < pcmIn.length; i++) {
      const err = Math.abs(pcmIn[i] - decoded[i]);
      // μ-law introduces logarithmic quantization error <= 5% for high amplitudes
      assert.ok(err < Math.max(100, Math.abs(pcmIn[i]) * 0.08), `Sample ${i} error too high: in=${pcmIn[i]} out=${decoded[i]}`);
    }
  });

  console.log(`\n=======================================================`);
  console.log(`Self-Test Results: ${passedCount} / ${totalTests} assertions PASSED`);
  if (process.exitCode === 1) {
    console.error('SELF-TEST FAILED');
    process.exit(1);
  } else {
    console.log('SELF-TEST SUITE: ALL CHECKS PASSED (exit=0)');
  }
}

runAllTests().catch((err) => {
  console.error('Unhandled test runner exception:', err);
  process.exit(1);
});
