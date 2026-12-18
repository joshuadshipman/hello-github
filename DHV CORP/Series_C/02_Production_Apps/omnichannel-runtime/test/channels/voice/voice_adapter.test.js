'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { WebSocket } = require('ws');

const {
  createVoiceAdapter,
  assertChannelAdapter,
  getDefaultDisclosure,
  DEFAULT_DISCLOSURES
} = require('../../../src/channels/voice/voice_adapter');
const { attachVoiceWebSocketServer } = require('../../../src/channels/voice/ws_server');
const { createDryTts } = require('../../../src/channels/voice/tts_dry');
const { createScriptedStt } = require('../../../src/channels/voice/stt_scripted');
const { createFramePump } = require('../../../src/channels/voice/frame_pump');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

test('Voice Channel Adapter & WS Server (OMNI-VOX-019)', async (suite) => {
  await suite.test('Code Invariants: ZERO process.env and ZERO console.*', () => {
    const adapterPath = path.resolve(__dirname, '../../../src/channels/voice/voice_adapter.js');
    const wsServerPath = path.resolve(__dirname, '../../../src/channels/voice/ws_server.js');

    const adapterCode = fs.readFileSync(adapterPath, 'utf8');
    const wsServerCode = fs.readFileSync(wsServerPath, 'utf8');

    assert.equal(
      adapterCode.match(/process\.env|console\./g),
      null,
      'voice_adapter.js must contain zero process.env and zero console.* occurrences'
    );

    assert.equal(
      wsServerCode.match(/process\.env|console\./g),
      null,
      'ws_server.js must contain zero process.env and zero console.* occurrences'
    );
  });

  await suite.test('DoD: assertChannelAdapter(adapter) satisfies ChannelAdapter interface', () => {
    const adapter = createVoiceAdapter();
    assert.equal(adapter.channel, 'VOICE');
    assert.equal(typeof adapter.toInboundEvent, 'function');
    assert.equal(typeof adapter.deliver, 'function');

    // Does not throw
    const asserted = assertChannelAdapter(adapter);
    assert.equal(asserted, adapter);

    // Rejects invalid channel
    assert.throws(
      () => assertChannelAdapter({ channel: 'FAX', toInboundEvent() {}, deliver() {} }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Rejects missing methods
    assert.throws(
      () => assertChannelAdapter({ channel: 'VOICE' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });

  await suite.test('adapter.toInboundEvent normalizes payload deterministically without tenant leakage', () => {
    const adapter = createVoiceAdapter();
    const payload = {
      callSid: 'CA1234567890',
      streamSid: 'MZ9876543210',
      transcript: 'I need plumbing repair',
      turnId: 1,
      confidence: 0.98
    };

    const ctxA = { tenantId: 'tenant_alpha', conversationId: 'conv_alpha_1', sessionId: 'sess_alpha_1' };
    const evt1 = adapter.toInboundEvent(payload, ctxA);
    const evt2 = adapter.toInboundEvent(payload, ctxA);

    assert.equal(evt1.channel, 'VOICE');
    assert.equal(evt1.type, 'speech.transcript_final');
    assert.equal(evt1.tenant_id, 'tenant_alpha');
    assert.equal(evt1.conversation_id, 'conv_alpha_1');
    assert.equal(evt1.payload.body, 'I need plumbing repair');
    assert.equal(evt1.payload.confidence, 0.98);

    // Deterministic idempotency key
    assert.equal(evt1.idempotency_key, evt2.idempotency_key);
    assert.ok(evt1.idempotency_key.includes('CA1234567890'));

    // Independent tenant context
    const ctxB = { tenantId: 'tenant_beta', conversationId: 'conv_beta_1', sessionId: 'sess_beta_1' };
    const evtB = adapter.toInboundEvent(payload, ctxB);
    assert.equal(evtB.tenant_id, 'tenant_beta');
    assert.equal(evtB.conversation_id, 'conv_beta_1');
  });

  await suite.test('adapter.deliver synthesizes speech and throws OmniError on failure', async () => {
    const dryTts = createDryTts();
    const playedFrames = [];
    const pump = {
      async play(buf) {
        playedFrames.push(buf);
        return { completed: true };
      }
    };

    const adapter = createVoiceAdapter({ tts: dryTts, pump });
    const outboundEvent = {
      event_id: 'evt_out_001',
      payload: { body: 'We have dispatched a technician.', message_id: 'msg_001' }
    };

    const res = await adapter.deliver('tenant_alpha', outboundEvent);
    assert.equal(res.provider_message_ref, 'msg_001');
    assert.equal(dryTts.texts.length, 1);
    assert.equal(dryTts.texts[0], 'We have dispatched a technician.');
    assert.equal(playedFrames.length, 1);

    // Throws OmniError when TTS fails
    const brokenAdapter = createVoiceAdapter({
      tts: {
        synthesize() {
          throw new Error('TTS service offline');
        }
      }
    });

    await assert.rejects(
      async () => brokenAdapter.deliver('tenant_alpha', outboundEvent),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });

  await suite.test('DoD: In dry TTS text log, the first entry of every call is the disclosure sentence of the conversation locale', async () => {
    // 1. English with recording enabled
    {
      const dryTts = createDryTts();
      const adapter = createVoiceAdapter({ tts: dryTts });
      const session = adapter.createSession({
        locale: 'en',
        recording: true,
        greeting: 'Thank you for calling Agent Angel.'
      });

      await adapter.startSession(session);

      assert.ok(dryTts.texts.length >= 1);
      assert.equal(
        dryTts.texts[0],
        DEFAULT_DISCLOSURES.en.recorded,
        'English call first entry must be exact recording disclosure sentence'
      );
      assert.equal(dryTts.texts[0], 'You are speaking with an A I assistant on a recorded line.');
      assert.equal(dryTts.texts[1], 'Thank you for calling Agent Angel.');
    }

    // 2. English with recording disabled
    {
      const dryTts = createDryTts();
      const adapter = createVoiceAdapter({ tts: dryTts });
      const session = adapter.createSession({
        locale: 'en',
        recording: false
      });

      await adapter.startSession(session);

      assert.equal(
        dryTts.texts[0],
        DEFAULT_DISCLOSURES.en.unrecorded,
        'English unrecorded call first entry must be exact unrecorded disclosure sentence'
      );
      assert.equal(dryTts.texts[0], 'You are speaking with an A I assistant.');
    }

    // 3. Spanish with recording enabled
    {
      const dryTts = createDryTts();
      const adapter = createVoiceAdapter({ tts: dryTts });
      const session = adapter.createSession({
        locale: 'es',
        recording: true,
        greeting: 'Gracias por llamar.'
      });

      await adapter.startSession(session);

      assert.equal(
        dryTts.texts[0],
        DEFAULT_DISCLOSURES.es.recorded,
        'Spanish call first entry must be exact recording disclosure sentence'
      );
      assert.equal(dryTts.texts[0], 'Está hablando con un asistente de inteligencia artificial en una línea grabada.');
      assert.equal(dryTts.texts[1], 'Gracias por llamar.');
    }

    // 4. Spanish with recording disabled
    {
      const dryTts = createDryTts();
      const adapter = createVoiceAdapter({ tts: dryTts });
      const session = adapter.createSession({
        locale: 'es',
        recording: false
      });

      await adapter.startSession(session);

      assert.equal(
        dryTts.texts[0],
        DEFAULT_DISCLOSURES.es.unrecorded,
        'Spanish unrecorded call first entry must be exact unrecorded disclosure sentence'
      );
      assert.equal(dryTts.texts[0], 'Está hablando con un asistente de inteligencia artificial.');
    }
  });

  await suite.test('DoD: Invalid token closed with 1008 and sttFactory is never called', async () => {
    let sttFactoryCalled = false;
    const server = http.createServer();
    const authToken = 'valid_secret_token_123';

    const wsService = attachVoiceWebSocketServer(server, {
      authToken,
      sttFactory: () => {
        sttFactoryCalled = true;
        return createScriptedStt();
      }
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    try {
      // 1. Connection with invalid token in query parameter
      {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/twilio/voice/stream?token=invalid_token`);
        const closePromise = new Promise((resolve) => {
          ws.on('close', (code, reason) => {
            resolve({ code, reason: reason.toString() });
          });
        });

        const closeResult = await closePromise;
        assert.equal(closeResult.code, 1008, 'Should close with 1008 Policy Violation on invalid query token');
        assert.equal(sttFactoryCalled, false, 'sttFactory must NEVER be called on invalid token');
      }

      // 2. Connection without query param, but start message with invalid token
      {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/twilio/voice/stream`);
        await new Promise((resolve) => ws.on('open', resolve));

        const closePromise = new Promise((resolve) => {
          ws.on('close', (code, reason) => {
            resolve({ code, reason: reason.toString() });
          });
        });

        ws.send(JSON.stringify({
          event: 'start',
          start: {
            streamSid: 'MZ_bad_auth',
            callSid: 'CA_bad_auth',
            customParameters: {
              auth: 'wrong_password'
            }
          }
        }));

        const closeResult = await closePromise;
        assert.equal(closeResult.code, 1008, 'Should close with 1008 Policy Violation on invalid start message auth');
        assert.equal(sttFactoryCalled, false, 'sttFactory must NEVER be called on invalid start token');
      }
    } finally {
      wsService.close();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await suite.test('DoD: Stop message causes exactly one endSession call', async () => {
    const endSessionCalls = [];
    const mockConversations = {
      async endSession(tenantId, sessionId, reason) {
        endSessionCalls.push({ tenantId, sessionId, reason });
      }
    };

    const server = http.createServer();
    const authToken = 'valid_token_xyz';

    const wsService = attachVoiceWebSocketServer(server, {
      authToken,
      conversations: mockConversations,
      tts: createDryTts(),
      sttFactory: () => createScriptedStt()
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    try {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/twilio/voice/stream?token=${authToken}`);
      await new Promise((resolve) => ws.on('open', resolve));

      // Send start message
      ws.send(JSON.stringify({
        event: 'start',
        start: {
          streamSid: 'MZ_valid_stream_01',
          callSid: 'CA_valid_call_01',
          customParameters: {
            tenantId: 'tenant_omega',
            sessionId: 'sess_omega_01'
          }
        }
      }));

      // Give event loop time to process start
      await new Promise((resolve) => setTimeout(resolve, 20));

      // Send stop message
      ws.send(JSON.stringify({
        event: 'stop',
        streamSid: 'MZ_valid_stream_01'
      }));

      // Give event loop time to process stop
      await new Promise((resolve) => setTimeout(resolve, 30));

      // Close the WebSocket connection (triggers 'close' event on server)
      ws.close();
      await new Promise((resolve) => ws.on('close', resolve));
      await new Promise((resolve) => setTimeout(resolve, 20));

      // Assert exactly one endSession call
      assert.equal(
        endSessionCalls.length,
        1,
        `Stop message followed by ws close must cause exactly one endSession call, got ${endSessionCalls.length}`
      );
      assert.equal(endSessionCalls[0].tenantId, 'tenant_omega');
      assert.equal(endSessionCalls[0].sessionId, 'sess_omega_01');
      assert.equal(endSessionCalls[0].reason, 'CALLER_HUNG_UP');
    } finally {
      wsService.close();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await suite.test('750ms utterance debounce merges split final transcripts and calls turn orchestrator', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });

    const inboundCalls = [];
    const mockOrchestrator = {
      async handleInbound(tenantId, inboundEvent) {
        inboundCalls.push({ tenantId, inboundEvent });
        return {
          outbound: [
            {
              event_id: 'evt_reply_1',
              type: 'message.sent',
              payload: { body: 'We can fix that leak today.' }
            }
          ]
        };
      }
    };

    const dryTts = createDryTts();
    const adapter = createVoiceAdapter({
      orchestrator: mockOrchestrator,
      tts: dryTts,
      debounceMs: 750
    });

    const session = adapter.createSession({
      callSid: 'CA_split_test',
      streamSid: 'MZ_split_test',
      tenantId: 'tenant_leak',
      locale: 'en'
    });

    await adapter.startSession(session);

    // Initial greeting in dry TTS
    assert.equal(dryTts.texts[0], 'You are speaking with an A I assistant on a recorded line.');

    // Split transcripts arriving within 750ms window
    adapter.handleInboundTranscript(session, 'my pipe');
    t.mock.timers.tick(200);

    adapter.handleInboundTranscript(session, 'is leaking badly');
    t.mock.timers.tick(300);

    adapter.handleInboundTranscript(session, 'in the kitchen');

    // Orchestrator has not yet been called (debouncing)
    assert.equal(inboundCalls.length, 0);

    // Advance remaining debounce time (750ms from last transcript)
    t.mock.timers.tick(750);

    // Event loop flush
    await Promise.resolve();

    // Orchestrator was called once with merged text
    assert.equal(inboundCalls.length, 1);
    assert.equal(inboundCalls[0].tenantId, 'tenant_leak');
    assert.equal(inboundCalls[0].inboundEvent.type, 'speech.transcript_final');
    assert.equal(inboundCalls[0].inboundEvent.payload.body, 'my pipe is leaking badly in the kitchen');

    // Bot response was synthesized via TTS
    assert.equal(dryTts.texts.length, 2);
    assert.equal(dryTts.texts[1], 'We can fix that leak today.');
  });

  await suite.test('Interruption / Barge-in cancels pump playback and sends Twilio clear event', async () => {
    let pumpCancelled = false;
    const sentWsMessages = [];

    const mockWs = {
      readyState: 1, // OPEN
      send(data) {
        sentWsMessages.push(JSON.parse(data));
      }
    };

    const mockPump = {
      play: () => new Promise(() => {}), // stays playing
      cancel: () => {
        pumpCancelled = true;
      }
    };

    const adapter = createVoiceAdapter({ pump: mockPump });
    const session = adapter.createSession({
      ws: mockWs,
      streamSid: 'MZ_barge_stream',
      callSid: 'CA_barge_call'
    });

    session.botSpeaking = true;
    adapter.handleSpeechStart(session);

    assert.equal(pumpCancelled, true, 'Barge-in must cancel pump playback');
    assert.equal(session.botSpeaking, false, 'botSpeaking state must be reset');
    assert.equal(sentWsMessages.length, 1);
    assert.equal(sentWsMessages[0].event, 'clear');
    assert.equal(sentWsMessages[0].streamSid, 'MZ_barge_stream');
  });

  await suite.test('Full Offline Integration: Mock WS + Scripted STT + Mock LLM + Dry TTS', async () => {
    const sentMediaFrames = [];
    const sentWsMessages = [];
    const endSessionCalls = [];

    const mockWs = {
      readyState: 1,
      send(data) {
        const parsed = JSON.parse(data);
        sentWsMessages.push(parsed);
        if (parsed.event === 'media') {
          sentMediaFrames.push(parsed.media.payload);
        }
      }
    };

    const dryTts = createDryTts();
    const mockLlm = {
      async generate({ prompt, context, step }) {
        return 'I have recorded your plumbing issue and scheduled dispatch.';
      }
    };

    const mockOrchestrator = {
      async handleInbound(tenantId, inboundEvent) {
        const text = inboundEvent.payload.body;
        const reply = await mockLlm.generate({ prompt: text });
        return {
          outbound: [
            {
              event_id: 'evt_resp_1',
              type: 'message.sent',
              payload: { body: reply }
            }
          ]
        };
      }
    };

    const mockConversations = {
      async endSession(tenantId, sessionId, reason) {
        endSessionCalls.push({ tenantId, sessionId, reason });
      }
    };

    const adapter = createVoiceAdapter({
      orchestrator: mockOrchestrator,
      conversations: mockConversations,
      tts: dryTts,
      debounceMs: 50
    });

    // Injected mock pump that records frames
    const pump = {
      async play(buf) {
        mockWs.send(JSON.stringify({
          event: 'media',
          streamSid: 'MZ_full_integration',
          media: { payload: buf.toString('base64') }
        }));
        return { completed: true };
      },
      cancel() {}
    };

    const session = adapter.createSession({
      ws: mockWs,
      callSid: 'CA_full_integration',
      streamSid: 'MZ_full_integration',
      tenantId: 'ten_full',
      locale: 'en',
      pump,
      greeting: 'Agent Angel customer service.'
    });

    // Scripted STT with deterministic transcript
    const scriptedStt = createScriptedStt({
      script: [
        { type: 'speechStart', delayMs: 10 },
        { type: 'transcript', text: 'Water heater is making loud banging noises', delayMs: 20 }
      ]
    });
    session.stt = scriptedStt;
    scriptedStt.on('speechStart', () => adapter.handleSpeechStart(session));
    scriptedStt.on('transcript', (text, meta) => adapter.handleInboundTranscript(session, text, meta));

    // 1. Start session
    await adapter.startSession(session);

    // First entry in dry TTS log must be disclosure sentence
    assert.equal(dryTts.texts[0], 'You are speaking with an A I assistant on a recorded line.');
    assert.equal(dryTts.texts[1], 'Agent Angel customer service.');

    // 2. Feed audio into scripted STT to trigger script
    scriptedStt.write(Buffer.alloc(320));

    // Wait for scripted STT + 50ms debounce + delivery
    for (let i = 0; i < 30; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (dryTts.texts.length >= 3) break;
    }

    // LLM response was generated and delivered via TTS
    assert.equal(dryTts.texts.length, 3);
    assert.equal(dryTts.texts[2], 'I have recorded your plumbing issue and scheduled dispatch.');
    assert.ok(sentMediaFrames.length >= 3, 'Media frames must be sent over WebSocket');

    // 3. Finalize on stop
    adapter.finalizeSession(session, 'CALLER_HUNG_UP');

    assert.equal(endSessionCalls.length, 1);
    assert.equal(endSessionCalls[0].sessionId, 'CA_full_integration');
    assert.equal(endSessionCalls[0].reason, 'CALLER_HUNG_UP');
  });
});
