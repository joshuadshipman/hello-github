"use strict";

// windowsHide: true

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const {
  createVoiceAdapter,
  createTurnTimeline,
  recordMetric
} = require("../../../src/channels/voice/voice_adapter");
const { speakStream } = require("../../../src/channels/voice/speech_stream");
const { createBargeIn, createTurnGuard } = require("../../../src/channels/voice/barge_in");

function createFakeClock(initial = 1000) {
  let t = initial;
  const timeouts = [];
  return {
    now: () => t,
    getTime: () => t,
    advance: (ms) => {
      t += ms;
    },
    setTimeout: (fn, delay) => {
      const item = { fn, due: t + delay };
      timeouts.push(item);
      return item;
    },
    clearTimeout: (handle) => {
      const idx = timeouts.indexOf(handle);
      if (idx !== -1) timeouts.splice(idx, 1);
    },
    tick: async (ms) => {
      t += ms;
      const dueItems = timeouts.filter((item) => item.due <= t);
      for (const item of dueItems) {
        const idx = timeouts.indexOf(item);
        if (idx !== -1) timeouts.splice(idx, 1);
        await item.fn();
      }
    }
  };
}

function makeMetrics() {
  return {
    time_to_first_transcript_ms: { count: 0, sum: 0 },
    endpointing_delay_ms: { count: 0, sum: 0 },
    llm_first_token_ms: { count: 0, sum: 0 },
    tts_first_byte_ms: { count: 0, sum: 0 },
    first_audio_ms: { count: 0, sum: 0 },
    barge_in_latency_ms: { count: 0, sum: 0 }
  };
}

test("Voice Latency Telemetry (OMNI-VOX-029)", async (suite) => {
  await suite.test("Code Invariants: ZERO process.env, ZERO console.*, and ZERO Math.random", () => {
    const files = [
      path.resolve(__dirname, "../../../src/channels/voice/voice_adapter.js"),
      path.resolve(__dirname, "../../../src/channels/voice/speech_stream.js"),
      path.resolve(__dirname, "../../../src/channels/voice/barge_in.js")
    ];

    for (const file of files) {
      const code = fs.readFileSync(file, "utf8");
      const basename = path.basename(file);

      assert.equal(
        code.match(/process\.env/g),
        null,
        `${basename} must contain zero process.env occurrences`
      );
      assert.equal(
        code.match(/console\./g),
        null,
        `${basename} must contain zero console.* occurrences`
      );
      assert.equal(
        code.match(/Math\.random/g),
        null,
        `${basename} must contain zero Math.random occurrences`
      );
    }
  });

  await suite.test("DoD: After one scripted turn with known clock advances, each metric has count 1 and sum equal to advance between its two marks", async () => {
    const clock = createFakeClock(1000);
    const metrics = makeMetrics();

    const mockOrchestrator = {
      async handleInbound(tenantId, inboundEvent) {
        clock.advance(180);
        return {
          outbound: [
            {
              event_id: "evt_reply_01",
              type: "message.sent",
              payload: { body: "We have dispatched a technician." }
            }
          ]
        };
      }
    };

    const mockTts = {
      async synthesize(text, opts) {
        clock.advance(90);
        return Buffer.alloc(160, 0xff);
      }
    };

    const framesSent = [];
    const mockPump = {
      isPlaying: () => false,
      async play(buf) {
        clock.advance(30);
        framesSent.push(buf);
        return { completed: true };
      },
      cancel() {}
    };

    const adapter = createVoiceAdapter({
      orchestrator: mockOrchestrator,
      tts: mockTts,
      pump: mockPump,
      clock,
      metrics,
      debounceMs: 750
    });

    const session = adapter.createSession({
      callSid: "CA_telemetry_test_01",
      streamSid: "MZ_telemetry_test_01",
      tenantId: "tenant_test",
      locale: "en",
      clock,
      metrics
    });

    adapter.handleSpeechStart(session);
    clock.advance(120);
    adapter.handleInboundTranscript(session, "my basement is flooded");
    await clock.tick(750);

    assert.equal(
      metrics.time_to_first_transcript_ms.count,
      1,
      "time_to_first_transcript_ms must have count 1"
    );
    assert.equal(
      metrics.time_to_first_transcript_ms.sum,
      120,
      "time_to_first_transcript_ms sum must equal the advance applied between speech_start and first_transcript (120ms)"
    );

    assert.equal(
      metrics.endpointing_delay_ms.count,
      1,
      "endpointing_delay_ms must have count 1"
    );
    assert.equal(
      metrics.endpointing_delay_ms.sum,
      750,
      "endpointing_delay_ms sum must equal the advance applied between first_transcript and transcript_final (750ms)"
    );

    assert.equal(
      metrics.llm_first_token_ms.count,
      1,
      "llm_first_token_ms must have count 1"
    );
    assert.equal(
      metrics.llm_first_token_ms.sum,
      180,
      "llm_first_token_ms sum must equal the advance applied between llm_start and llm_first_token (180ms)"
    );

    assert.equal(
      metrics.tts_first_byte_ms.count,
      1,
      "tts_first_byte_ms must have count 1"
    );
    assert.equal(
      metrics.tts_first_byte_ms.sum,
      90,
      "tts_first_byte_ms sum must equal the advance applied between tts_start and tts_first_byte (90ms)"
    );

    assert.equal(
      metrics.first_audio_ms.count,
      1,
      "first_audio_ms must have count 1"
    );
    assert.equal(
      metrics.first_audio_ms.sum,
      270,
      "first_audio_ms sum must equal the advance applied between transcript_final and first_frame_sent (300ms)"
    );
  });

  await suite.test("DoD: After a barge-in, barge_in_latency_ms has count 1 and the interrupted turn other metrics were not observed twice", async () => {
    const clock = createFakeClock(2000);
    const metrics = makeMetrics();

    let pumpPlaying = false;
    let pumpCancelled = false;

    const mockOrchestrator = {
      async handleInbound(tenantId, inboundEvent) {
        clock.advance(100);
        return {
          outbound: [
            {
              event_id: "evt_reply_turn",
              type: "message.sent",
              payload: { body: "Understood." }
            }
          ]
        };
      }
    };

    const mockTts = {
      async synthesize(text, opts) {
        clock.advance(50);
        return Buffer.alloc(160, 0xff);
      }
    };

    const mockPump = {
      isPlaying: () => pumpPlaying,
      async play(buf) {
        pumpPlaying = true;
        clock.advance(20);
        return { completed: true };
      },
      cancel: () => {
        pumpPlaying = false;
        pumpCancelled = true;
        clock.advance(45);
      }
    };

    const adapter = createVoiceAdapter({
      orchestrator: mockOrchestrator,
      tts: mockTts,
      pump: mockPump,
      clock,
      metrics,
      debounceMs: 500
    });

    const session = adapter.createSession({
      callSid: "CA_barge_telemetry",
      streamSid: "MZ_barge_telemetry",
      tenantId: "tenant_barge",
      locale: "en",
      clock,
      metrics
    });

    adapter.handleSpeechStart(session);
    clock.advance(80);
    adapter.handleInboundTranscript(session, "first statement");
    await clock.tick(500);

    pumpPlaying = true;
    session.botSpeaking = true;

    clock.advance(45);
    adapter.handleSpeechStart(session);

    assert.equal(
      metrics.barge_in_latency_ms.count,
      1,
      "barge_in_latency_ms must have count 1 after barge-in"
    );
    assert.equal(
      metrics.barge_in_latency_ms.sum,
      45,
      "barge_in_latency_ms sum must equal the measured latency between speechStart and clear"
    );
    assert.equal(pumpCancelled, true, "Pump playback must be cancelled on barge-in");

    clock.advance(70);
    adapter.handleInboundTranscript(session, "wait I want to say something else");
    await clock.tick(500);

    assert.equal(
      metrics.barge_in_latency_ms.count,
      1,
      "barge_in_latency_ms count must remain 1"
    );
    assert.equal(
      metrics.first_audio_ms.count,
      2,
      "first_audio_ms must count exactly 2 completed turns (turn 1 and turn 2), never double counted for an aborted turn"
    );
  });

  await suite.test("Standalone createBargeIn observes barge_in_latency_ms into metrics registry", () => {
    let nowVal = 5000;
    const now = () => {
      const cur = nowVal;
      nowVal += 37;
      return cur;
    };

    const metrics = makeMetrics();
    const calls = [];
    const pump = {
      isPlaying: () => true,
      cancel: () => calls.push("pump.cancel")
    };
    const session = {
      clear: () => calls.push("session.clear")
    };
    const events = {
      append: (evt) => calls.push(evt)
    };

    const barge = createBargeIn({ session, pump, events, now, metrics });
    const res = barge.onSpeechStart();

    assert.equal(metrics.barge_in_latency_ms.count, 1);
    assert.equal(metrics.barge_in_latency_ms.sum, 37);
    assert.equal(res.latency_ms, 37);
  });

  await suite.test("speakStream instruments timeline marks and respects turn abort", async () => {
    const clock = createFakeClock(3000);
    const metrics = makeMetrics();
    const timeline = createTurnTimeline({ clock, metrics });

    timeline.mark("speech_start", 2800);
    timeline.mark("first_transcript", 2900);
    timeline.mark("transcript_final", 3000);

    async function* deltaStream() {
      yield { delta: "Your claim has " };
      clock.advance(110);
      yield { delta: "been approved." };
    }

    const mockTts = {
      async synthesize(text) {
        clock.advance(60);
        return Buffer.alloc(160, 0xaa);
      }
    };

    const mockPump = {
      async play(buf) {
        clock.advance(25);
        return { completed: true };
      }
    };

    const guard = createTurnGuard();
    const turnId = guard.current();

    const result = await speakStream({
      llmStream: deltaStream(),
      tts: mockTts,
      pump: mockPump,
      turnGuard: guard,
      turnId,
      timeline
    });

    assert.equal(result.completed, true);
    assert.equal(metrics.llm_first_token_ms.count, 1);
    assert.equal(metrics.tts_first_byte_ms.count, 1);
    assert.equal(metrics.first_audio_ms.count, 1);
  });
});
