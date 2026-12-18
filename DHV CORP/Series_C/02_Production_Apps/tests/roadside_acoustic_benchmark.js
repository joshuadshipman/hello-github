/**
 * REDTEAM-VOICE-MEDIA-STREAMS-ROADSIDE-01
 * Twilio Media Streams Buffer Clear & Roadside Acoustic Hardening Benchmark
 * =========================================================================
 * DoD Verification Suite:
 * (1) WebSocket 'clear' event handling immediately flushes Twilio media output buffer upon caller speech onset;
 * (2) Barge-in lock prevents interruption of legally mandated regulatory disclosures or emergency safety instructions;
 * (3) Low-confidence ASR fallback triggers explicit confirmation turn and DTMF keypad input;
 * (4) Benchmark passes simulated roadside noise test corpus;
 * (5) Full end-to-end HTTP + WebSocket live integration verification.
 */

'use strict';

const assert = require('assert');
const http = require('http');
const net = require('net');
const WebSocket = require('ws');
const path = require('path');
const fs = require('fs');

function loadVoiceWebhookServer() {
  const candidates = [
    path.join(__dirname, 'voice_webhook_server.js'),
    path.join(__dirname, '..', 'voice_webhook_server.js'),
    path.join(__dirname, '..', '02_Production_Apps', 'voice_webhook_server.js'),
    path.join(process.cwd(), 'DHV CORP', 'Series_C', '02_Production_Apps', 'voice_webhook_server.js'),
    path.join('C:', 'Users', '17549', 'worktrees', '_lanes', 'foreman-gemini2', 'DHV CORP', 'Series_C', '02_Production_Apps', 'voice_webhook_server.js'),
    path.join('C:', 'Users', '17549', 'antigravity', 'DHV CORP', 'Series_C', '02_Production_Apps', 'voice_webhook_server.js')
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return require(c);
    }
  }
  return require('./voice_webhook_server');
}

const {
  server,
  wss,
  mediaStreamSessions,
  MediaStreamSession,
  RoadsideAcousticProcessor,
  decodeMulaw,
  encodeMulaw,
  buildMultiVoiceTXML,
  REGULATORY_DISCLOSURES,
  EMERGENCY_SAFETY_INSTRUCTIONS,
  isBargeInLockedChunk
} = loadVoiceWebhookServer();

let passedAssertions = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  passedAssertions++;
  console.log('  [PASS] ' + msg);
}

// =============================================================================
// SIMULATED ROADSIDE NOISE TEST CORPUS GENERATOR
// =============================================================================

function generateSinusoid(freq, durationSec, sampleRate = 8000, amp = 1000) {
  const N = Math.round(durationSec * sampleRate);
  const pcm = new Int16Array(N);
  for (let i = 0; i < N; i++) {
    pcm[i] = Math.round(amp * Math.sin(2 * Math.PI * freq * i / sampleRate));
  }
  return pcm;
}

function generateHighwayRumble(durationSec, sampleRate = 8000) {
  const N = Math.round(durationSec * sampleRate);
  const pcm = new Int16Array(N);
  // Mix of 55 Hz (tire cavity), 110 Hz (engine second harmonic), 165 Hz, and low noise
  for (let i = 0; i < N; i++) {
    const s55 = 1400 * Math.sin(2 * Math.PI * 55 * i / sampleRate);
    const s110 = 900 * Math.sin(2 * Math.PI * 110 * i / sampleRate);
    const s165 = 500 * Math.sin(2 * Math.PI * 165 * i / sampleRate);
    const noise = (Math.random() * 400) - 200;
    const val = s55 + s110 + s165 + noise;
    pcm[i] = Math.max(-32768, Math.min(32767, Math.round(val)));
  }
  return encodeMulaw(pcm);
}

function generateWindBuffet(durationSec, sampleRate = 8000) {
  const N = Math.round(durationSec * sampleRate);
  const pcm = new Int16Array(N);
  // High-amplitude turbulent shear gusts (20 Hz - 45 Hz)
  for (let i = 0; i < N; i++) {
    const s25 = 2800 * Math.sin(2 * Math.PI * 25 * i / sampleRate);
    const s40 = 1600 * Math.sin(2 * Math.PI * 40 * i / sampleRate);
    const burst = (Math.sin(2 * Math.PI * 1.5 * i / sampleRate) > 0.3) ? 1.5 : 0.4;
    const val = (s25 + s40) * burst;
    pcm[i] = Math.max(-32768, Math.min(32767, Math.round(val)));
  }
  return encodeMulaw(pcm);
}

function generateSpeechSignal(durationSec, sampleRate = 8000, amp = 3000) {
  const N = Math.round(durationSec * sampleRate);
  const pcm = new Int16Array(N);
  // Speech formant frequencies: 350 Hz (F1), 1200 Hz (F2), 2200 Hz (F3)
  for (let i = 0; i < N; i++) {
    const f1 = 0.5 * Math.sin(2 * Math.PI * 350 * i / sampleRate);
    const f2 = 0.3 * Math.sin(2 * Math.PI * 1200 * i / sampleRate);
    const f3 = 0.2 * Math.sin(2 * Math.PI * 2200 * i / sampleRate);
    const val = amp * (f1 + f2 + f3);
    pcm[i] = Math.max(-32768, Math.min(32767, Math.round(val)));
  }
  return encodeMulaw(pcm);
}

function generateDegradedRoadsideSpeech(snrDb, durationSec, sampleRate = 8000) {
  const N = Math.round(durationSec * sampleRate);
  const pcm = new Int16Array(N);
  const speechLinear = decodeMulaw(generateSpeechSignal(durationSec, sampleRate, 3200));
  const noiseLinear = decodeMulaw(generateHighwayRumble(durationSec, sampleRate));

  for (let i = 0; i < N; i++) {
    // In low SNR, noise amplitude matches or exceeds speech amplitude
    const val = speechLinear[i] + noiseLinear[i];
    pcm[i] = Math.max(-32768, Math.min(32767, Math.round(val)));
  }
  return encodeMulaw(pcm);
}

// Slice μ-law buffer into standard Twilio 20ms frames (160 bytes @ 8kHz)
function toFrames(mulawBuffer, frameSize = 160) {
  if (!mulawBuffer || !mulawBuffer.length) return [];
  const frames = [];
  for (let i = 0; i < mulawBuffer.length; i += frameSize) {
    frames.push(mulawBuffer.slice(i, i + frameSize));
  }
  return frames;
}

// Mock WebSocket helper for deterministic unit tests
class MockWebSocket {
  constructor() {
    this.readyState = 1; // OPEN
    this.sentMessages = [];
  }
  send(payload) {
    if (typeof payload === 'string') {
      try {
        this.sentMessages.push(JSON.parse(payload));
      } catch {
        this.sentMessages.push(payload);
      }
    } else if (Buffer.isBuffer(payload)) {
      try {
        this.sentMessages.push(JSON.parse(payload.toString('utf8')));
      } catch {
        this.sentMessages.push(payload);
      }
    } else {
      this.sentMessages.push(payload);
    }
  }
  close() {
    this.readyState = 3; // CLOSED
  }
}

// =============================================================================
// BENCHMARK EXECUTION SUITE
// =============================================================================

async function runBenchmark() {
  console.log('===============================================================================');
  console.log('BENCHMARK: REDTEAM-VOICE-MEDIA-STREAMS-ROADSIDE-01');
  console.log('Twilio Media Streams Buffer Clear & Roadside Acoustic Hardening');
  console.log('===============================================================================\n');

  // ---------------------------------------------------------------------------
  // TEST 1: Acoustic Hardening & Roadside Rumble / Wind Rejection (DoD 4)
  // ---------------------------------------------------------------------------
  console.log('[TEST 1] Roadside Acoustic Hardening & Wind / Rumble Rejection');
  {
    const processor = new RoadsideAcousticProcessor();

    // Verify High-pass Butterworth attenuation across low-frequency rumble
    const pcm30 = generateSinusoid(30, 0.5, 8000, 2000);
    const pcm60 = generateSinusoid(60, 0.5, 8000, 2000);
    const pcm1000 = generateSinusoid(1000, 0.5, 8000, 2000);

    const filtered30 = processor.filterPcm(pcm30);
    const filtered60 = processor.filterPcm(pcm60);
    const filtered1000 = processor.filterPcm(pcm1000);

    const rms30In = processor.calculateRms(pcm30);
    const rms30Out = processor.calculateRms(filtered30);
    const attenuation30Db = 20 * Math.log10(rms30Out / rms30In);
    ok(attenuation30Db < -30.0, `30 Hz wind rumble attenuated by ${attenuation30Db.toFixed(1)} dB (>30 dB target)`);

    const rms60In = processor.calculateRms(pcm60);
    const rms60Out = processor.calculateRms(filtered60);
    const attenuation60Db = 20 * Math.log10(rms60Out / rms60In);
    ok(attenuation60Db < -20.0, `60 Hz highway engine rumble attenuated by ${attenuation60Db.toFixed(1)} dB (>20 dB target)`);

    const rms1000In = processor.calculateRms(pcm1000);
    const rms1000Out = processor.calculateRms(filtered1000);
    const attenuation1000Db = 20 * Math.log10(rms1000Out / rms1000In);
    ok(Math.abs(attenuation1000Db) < 0.2, `1000 Hz speech formant passes without loss (${attenuation1000Db.toFixed(2)} dB)`);

    // Stream 2 seconds of pure highway rumble through processor
    const rumbleFrames = toFrames(generateHighwayRumble(2.0));
    let falseOnsets = 0;
    for (const frame of rumbleFrames) {
      const res = processor.processFrame(frame);
      if (res.speechOnset) falseOnsets++;
    }
    ok(falseOnsets === 0, `Zero false speech onset triggers during 2.0s of continuous highway rumble (${rumbleFrames.length} frames)`);

    // Stream 2 seconds of turbulent wind buffeting
    const windFrames = toFrames(generateWindBuffet(2.0));
    let windFalseOnsets = 0;
    for (const frame of windFrames) {
      const res = processor.processFrame(frame);
      if (res.speechOnset) windFalseOnsets++;
    }
    ok(windFalseOnsets === 0, `Zero false speech onset triggers during 2.0s of turbulent wind shear (${windFrames.length} frames)`);
  }

  // ---------------------------------------------------------------------------
  // TEST 2: Speech Onset Detection in Heavy Roadside Noise (DoD 4 & DoD 1)
  // ---------------------------------------------------------------------------
  console.log('\n[TEST 2] Speech Onset Detection in Heavy Roadside Noise (5 dB SNR)');
  {
    const processor = new RoadsideAcousticProcessor();

    // 1. Prime noise floor with 400ms of highway rumble
    const primeFrames = toFrames(generateHighwayRumble(0.4));
    for (const frame of primeFrames) processor.processFrame(frame);

    // 2. Caller begins speaking in 5 dB SNR roadside noise
    const speechFrames = toFrames(generateDegradedRoadsideSpeech(5, 1.0));
    let onsetDetectedAtFrame = -1;
    for (let i = 0; i < speechFrames.length; i++) {
      const res = processor.processFrame(speechFrames[i]);
      if (res.speechOnset && onsetDetectedAtFrame === -1) {
        onsetDetectedAtFrame = i;
      }
    }

    ok(onsetDetectedAtFrame >= 0, `Speech onset detected in heavy roadside noise at frame ${onsetDetectedAtFrame}`);
    const latencyMs = onsetDetectedAtFrame * 20;
    ok(latencyMs <= 80, `Speech onset detection latency is ${latencyMs}ms (<=80ms target, 3 frames hysteresis)`);
  }

  // ---------------------------------------------------------------------------
  // TEST 3: Roadside Hesitation Patience Endpointing (DoD 4)
  // ---------------------------------------------------------------------------
  console.log('\n[TEST 3] Hesitating Caller Endpointing Tolerance');
  {
    const processor = new RoadsideAcousticProcessor();
    // 1. Caller speaks for 600ms
    const speech1 = toFrames(generateSpeechSignal(0.6));
    for (const f of speech1) processor.processFrame(f);
    ok(processor.isSpeaking === true, 'Caller actively speaking after first utterance');

    // 2. Caller hesitates on highway shoulder for 2.2 seconds (ambient highway rumble)
    const pauseFrames = toFrames(generateHighwayRumble(2.2));
    let prematureCutoff = false;
    for (const f of pauseFrames) {
      const res = processor.processFrame(f);
      if (res.speechEnded) prematureCutoff = true;
    }
    ok(!prematureCutoff, 'Caller is NOT prematurely cut off during 2.2s roadside hesitation pause');
    ok(processor.isSpeaking === true, 'Speech session remains open during 2.2s hesitation pause');

    // 3. Caller speaks second utterance
    const speech2 = toFrames(generateSpeechSignal(0.8));
    for (const f of speech2) processor.processFrame(f);
    ok(processor.isSpeaking === true, 'Caller finishes second utterance without interruption');

    // 4. Extended silence (>3.0s) cleanly completes speech turn
    const silenceFrames = toFrames(generateHighwayRumble(3.2));
    let cleanlyEnded = false;
    for (const f of silenceFrames) {
      const res = processor.processFrame(f);
      if (res.speechEnded) cleanlyEnded = true;
    }
    ok(cleanlyEnded === true, 'Speech endpointing cleanly completes after extended silence (>2.8s threshold)');
  }

  // ---------------------------------------------------------------------------
  // TEST 4: WebSocket Clear Event Buffer Flush upon Speech Onset (DoD 1)
  // ---------------------------------------------------------------------------
  console.log('\n[TEST 4] WebSocket Clear Event Handling & Immediate Buffer Flush');
  {
    const mockWs = new MockWebSocket();
    const session = new MediaStreamSession('MZ_TEST_STREAM_01', 'CA_TEST_CALL_01', mockWs, { specialist: 'claims' });

    // Simulate bot speaking with 10 audio chunks queued in Twilio buffer
    const mockAudioChunks = Array.from({ length: 10 }, () => Buffer.alloc(160, 0x55));
    session.queueAudio(mockAudioChunks, { bargeInLock: false, trackId: 'bot_turn_1' });

    ok(session.isBotSpeaking === true, 'Bot speaking status is true while streaming audio');
    ok(mockWs.sentMessages.length === 11, `Sent 10 media chunks + 1 mark event to Twilio (sent: ${mockWs.sentMessages.length})`);

    // Reset captured messages to inspect clear event specifically
    mockWs.sentMessages = [];

    // Caller begins speaking -> process speech frame through MediaStreamSession
    const speechFrames = toFrames(generateSpeechSignal(0.2));
    for (const frame of speechFrames) {
      session.handleInboundMedia(frame.toString('base64'));
    }

    const clearMsg = mockWs.sentMessages.find(m => m.event === 'clear');
    ok(clearMsg !== undefined, 'Twilio Media Streams "clear" event message was sent to WebSocket');
    ok(clearMsg.streamSid === 'MZ_TEST_STREAM_01', `Clear event references correct streamSid: ${clearMsg.streamSid}`);
    ok(session.clearEventsSent >= 1, `clearEventsSent counter incremented: ${session.clearEventsSent}`);
    ok(session.isBotSpeaking === false, 'Bot speaking state immediately reset to false upon barge-in');
    ok(session.outboundQueue.length === 0, 'Outbound audio queue immediately flushed to 0 items');
  }

  // ---------------------------------------------------------------------------
  // TEST 5: Barge-In Lock for Regulatory Disclosures (DoD 2)
  // ---------------------------------------------------------------------------
  console.log('\n[TEST 5] Barge-In Lock: Statutory Regulatory Disclosures Protected');
  {
    const mockWs = new MockWebSocket();
    const session = new MediaStreamSession('MZ_TEST_STREAM_02', 'CA_TEST_CALL_02', mockWs, { specialist: 'claims' });

    // Queue statutory call recording disclosure with bargeInLock: true
    const disclosureChunks = Array.from({ length: 15 }, () => Buffer.alloc(160, 0x66));
    session.queueAudio(disclosureChunks, {
      bargeInLock: true,
      lockReason: 'regulatory_disclosure',
      trackId: 'statutory_notice_1'
    });

    ok(session.bargeInLocked === true, 'bargeInLocked is true while regulatory disclosure is active');
    ok(session.lockReason === 'regulatory_disclosure', `lockReason is ${session.lockReason}`);

    mockWs.sentMessages = [];

    // Caller speaks during the mandatory disclosure
    const speechFrames = toFrames(generateSpeechSignal(0.3));
    for (const frame of speechFrames) {
      session.handleInboundMedia(frame.toString('base64'));
    }

    const clearMsg = mockWs.sentMessages.find(m => m.event === 'clear');
    ok(clearMsg === undefined, 'No "clear" event sent during locked regulatory disclosure (barge-in blocked)');
    ok(session.bargeInSuppressions >= 1, `bargeInSuppressions recorded: ${session.bargeInSuppressions}`);
    ok(session.bargeInLocked === true, 'Barge-in remains locked while disclosure plays');

    // Simulate mark event completion from Twilio when playback reaches end
    session.handleMark('end_statutory_notice_1');
    ok(session.bargeInLocked === false, 'Barge-in unlocks immediately after disclosure mark event completes');

    // Reset speaking state for distinct second utterance after disclosure finishes
    session.roadsideProcessor.isSpeaking = false;
    session.roadsideProcessor.consecutiveActiveFrames = 0;

    // Subsequent speech onset now clears buffer as normal
    mockWs.sentMessages = [];
    session.isBotSpeaking = true; // Bot speaking subsequent conversational turn
    for (const frame of speechFrames) {
      session.handleInboundMedia(frame.toString('base64'));
    }
    const unlockedClear = mockWs.sentMessages.find(m => m.event === 'clear');
    ok(unlockedClear !== undefined, 'Standard conversational turn clears buffer upon speech onset after unlock');
  }

  // ---------------------------------------------------------------------------
  // TEST 6: Barge-In Lock for Emergency Safety Instructions (DoD 2)
  // ---------------------------------------------------------------------------
  console.log('\n[TEST 6] Barge-In Lock: Highway Hazard & Emergency Safety Instructions Protected');
  {
    const mockWs = new MockWebSocket();
    const session = new MediaStreamSession('MZ_TEST_STREAM_03', 'CA_TEST_CALL_03', mockWs, { specialist: 'claims' });

    // Queue 911 / highway hazard emergency safety instruction
    const safetyChunks = Array.from({ length: 12 }, () => Buffer.alloc(160, 0x77));
    session.queueAudio(safetyChunks, {
      isEmergencySafety: true,
      trackId: 'highway_hazard_01'
    });

    ok(session.bargeInLocked === true, 'bargeInLocked is true during emergency safety instruction');
    ok(session.lockReason === 'emergency_safety', `lockReason is ${session.lockReason}`);

    mockWs.sentMessages = [];

    // Noise burst / caller speech occurs
    const speechFrames = toFrames(generateSpeechSignal(0.3));
    for (const frame of speechFrames) {
      session.handleInboundMedia(frame.toString('base64'));
    }

    const clearMsg = mockWs.sentMessages.find(m => m.event === 'clear');
    ok(clearMsg === undefined, 'No "clear" event sent during emergency safety instruction (safety advice protected)');
    ok(session.bargeInSuppressions >= 1, `Emergency safety interruption suppressed: ${session.bargeInSuppressions}`);

    // Verify TwiML generation separates locked safety instructions outside <Gather>
    const chunks = [
      { voice: 'agent', text: EMERGENCY_SAFETY_INSTRUCTIONS.en.highwayHazard, isEmergencySafety: true },
      { voice: 'agent', text: 'Are you or your passengers in a safe location?' }
    ];
    const xml = buildMultiVoiceTXML(chunks, '/voice/handle', false, false, 'en');
    ok(xml.includes('<Say voice="Polly.Joanna-Neural">Safety instruction: If your vehicle is disabled in an active roadway'), 'Emergency instruction rendered in Say tag');
    const sayIdx = xml.indexOf(EMERGENCY_SAFETY_INSTRUCTIONS.en.highwayHazard);
    const gatherIdx = xml.indexOf('<Gather');
    ok(sayIdx < gatherIdx, 'Emergency safety Say tag is positioned BEFORE Gather to prevent PSTN barge-in interruption');
  }

  // ---------------------------------------------------------------------------
  // TEST 7: Low-Confidence ASR Fallback & DTMF Keypad Input (DoD 3)
  // ---------------------------------------------------------------------------
  console.log('\n[TEST 7] Low-Confidence ASR Fallback & DTMF Keypad Input');
  {
    // Part A: MediaStreamSession DTMF & Confirmation Handling
    const mockWs = new MockWebSocket();
    const session = new MediaStreamSession('MZ_TEST_STREAM_04', 'CA_TEST_CALL_04', mockWs);
    session.pendingConfirmation = {
      value: 'AXR-99201',
      slot: 'policyNumber',
      confidence: 0.28
    };

    // Caller enters DTMF '1' to confirm
    const confirmRes = session.handleDtmf('1');
    ok(confirmRes.action === 'confirm', 'DTMF 1 triggers confirm action');
    ok(confirmRes.value === 'AXR-99201', `Confirmed value is preserved: ${confirmRes.value}`);
    ok(session.pendingConfirmation === null, 'pendingConfirmation cleared after DTMF 1');

    // Caller enters DTMF '2' to reject
    session.pendingConfirmation = {
      value: 'Noisy Guess',
      slot: 'vehicleInfo',
      confidence: 0.15
    };
    const rejectRes = session.handleDtmf('2');
    ok(rejectRes.action === 'reject', 'DTMF 2 triggers reject action');
    ok(session.pendingConfirmation === null, 'pendingConfirmation cleared after DTMF 2');

    // Part B: TwiML & Helper Table verification (English & Spanish parity)
    ok(REGULATORY_DISCLOSURES.en.callRecording.includes('recorded for quality'), 'EN regulatory disclosure defined');
    ok(REGULATORY_DISCLOSURES.es.callRecording.includes('grabada para control'), 'ES regulatory disclosure defined');
    ok(isBargeInLockedChunk({ text: REGULATORY_DISCLOSURES.en.fraudWarning }), 'isBargeInLockedChunk recognizes fraud warning');
    ok(isBargeInLockedChunk({ text: EMERGENCY_SAFETY_INSTRUCTIONS.en.highwayHazard }), 'isBargeInLockedChunk recognizes highway hazard');
    ok(!isBargeInLockedChunk({ text: 'What is your vehicle make and model?' }), 'isBargeInLockedChunk permits standard questions');
  }

  // ---------------------------------------------------------------------------
  // TEST 8: Live HTTP & WebSocket Integration Test (DoD 1, 2, 3, 5)
  // ---------------------------------------------------------------------------
  console.log('\n[TEST 8] Live HTTP & WebSocket Integration on Ephemeral Port');
  {
    let startedHere = false;
    let clientWs = null;
    try {
      if (!server.listening) {
        await new Promise((resolve, reject) => {
          server.listen(0, '127.0.0.1', () => {
            startedHere = true;
            resolve();
          });
          server.once('error', reject);
        });
      }
      const addr = server.address();
      const port = (typeof addr === 'object' && addr) ? addr.port : null;
      assert.ok(port && port > 0, 'voice_webhook_server is actively listening');
      ok(port > 0, `voice_webhook_server active on port ${port}`);

    // Step A: POST low-confidence ASR to /voice/handle
    const postData = new URLSearchParams({
      CallSid: 'CA-LIVE-TEST-CONFIRM-' + Date.now(),
      From: '+15550009999',
      SpeechResult: 'Main Street Intersection',
      Confidence: '0.22' // Low confidence (<0.4 floor)
    }).toString();

    const twimlResponse = await new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1',
        port,
        path: '/voice/handle',
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(postData)
        }
      }, (res) => {
        let body = '';
        res.on('data', c => (body += c));
        res.on('end', () => resolve(body));
      });
      req.on('error', reject);
      req.write(postData);
      req.end();
    });

    ok(twimlResponse.includes('Main Street Intersection'), 'TwiML response quotes candidate speech');
    ok(twimlResponse.includes('press 1') || twimlResponse.includes('presione 1'), 'TwiML response prompts DTMF 1 for confirmation');
    ok(twimlResponse.includes('press 2') || twimlResponse.includes('presione 2'), 'TwiML response prompts DTMF 2 for rejection');
    ok(twimlResponse.includes('<Gather input="speech dtmf"'), 'TwiML response includes Gather with speech and dtmf input');

    // Step B: Live WebSocket connection to /media-stream
    const wsUrl = `ws://127.0.0.1:${port}/media-stream`;
    clientWs = new WebSocket(wsUrl);

    await new Promise((resolve, reject) => {
      clientWs.on('open', resolve);
      clientWs.on('error', reject);
    });
    ok(clientWs.readyState === WebSocket.OPEN, 'Connected to live /media-stream WebSocket');

    const streamSid = 'MZ-LIVE-TEST-' + Date.now();
    const liveMessagesReceived = [];
    clientWs.on('message', data => {
      try {
        liveMessagesReceived.push(JSON.parse(data.toString()));
      } catch (e) {}
    });

    // Send Twilio start event
    clientWs.send(JSON.stringify({
      event: 'start',
      streamSid,
      start: {
        streamSid,
        callSid: 'CA-LIVE-WS-TEST',
        customParameters: { specialist: 'claims', language: 'en' }
      }
    }));

    await new Promise(r => setTimeout(r, 100));

    // Access live MediaStreamSession on server
    // Using mediaStreamSessions from loadVoiceWebhookServer()
    const liveSession = mediaStreamSessions.get(streamSid);
    ok(liveSession !== undefined, `Live MediaStreamSession created on server for ${streamSid}`);

    // Queue audio on live session
    const mockChunks = Array.from({ length: 5 }, () => Buffer.alloc(160, 0x88));
    liveSession.queueAudio(mockChunks, { bargeInLock: false, trackId: 'live_track_1' });

    await new Promise(r => setTimeout(r, 50));
    ok(liveMessagesReceived.some(m => m.event === 'media'), 'Live WebSocket received media chunks from server');

    // Simulate speech onset -> verify clear event over live WebSocket
    const liveSpeechFrames = toFrames(generateSpeechSignal(0.2));
    for (const frame of liveSpeechFrames) {
      clientWs.send(JSON.stringify({
        event: 'media',
        streamSid,
        media: { payload: frame.toString('base64') }
      }));
    }

    await new Promise(r => setTimeout(r, 150));
    const liveClearMsg = liveMessagesReceived.find(m => m.event === 'clear');
    ok(liveClearMsg !== undefined, 'Live WebSocket received "clear" event upon caller speech onset');
    ok(liveClearMsg.streamSid === streamSid, `Live clear event references ${streamSid}`);

    // Close live WebSocket client
    if (clientWs && (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING)) {
      clientWs.close();
    }
    await new Promise(r => setTimeout(r, 100));
    ok(!mediaStreamSessions.has(streamSid), 'MediaStreamSession cleanly cleaned up on disconnect');
  } finally {
    if (clientWs && (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING)) {
      try { clientWs.close(); } catch {}
    }
    if (startedHere && server.listening) {
      await new Promise(r => server.close(r));
    }
  }
  }

  console.log('\n===============================================================================');
  console.log(`ALL ${passedAssertions} BENCHMARK ASSERTIONS PASSED! exit=0`);
  console.log('Roadside Acoustic Hardening & Twilio Media Streams Buffer Clear VERIFIED.');
  console.log('===============================================================================');
}

if (require.main === module) {
  runBenchmark().then(() => {
    process.exit(0);
  }).catch(err => {
    console.error('\nBENCHMARK FAILED:', err.message);
    console.error(err.stack);
    process.exit(1);
  });
}

module.exports = {
  runBenchmark,
  generateSinusoid,
  generateHighwayRumble,
  generateWindBuffet,
  generateSpeechSignal,
  generateDegradedRoadsideSpeech,
  toFrames,
  MockWebSocket,
  loadVoiceWebhookServer
};
