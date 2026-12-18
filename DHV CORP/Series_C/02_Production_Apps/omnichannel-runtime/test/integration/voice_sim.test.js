'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { EventEmitter } = require('node:events');
const WebSocket = require('ws');

const { attachVoiceWebSocketServer } = require('../../src/channels/voice/ws_server');
const { createVoiceAdapter } = require('../../src/channels/voice/voice_adapter');
const { createDryTts } = require('../../src/channels/voice/tts_dry');
const { ensureDisclosure } = require('../../src/channels/voice/disclosure');

/**
 * Pretend Twilio Media Streams simulator client.
 * Connects over WebSocket, simulates Twilio events (connected, start, media, stop),
 * and collects inbound server messages (media, clear, mark).
 */
class PretendTwilioSimulator {
  constructor(url) {
    this.url = url;
    this.ws = null;
    this.messages = [];
    this.mediaFrames = [];
    this.clearEvents = [];
    this.closeCode = null;
    this.closeReason = null;
    this._waiters = [];
  }

  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url);
      this.ws.on('open', () => resolve());
      this.ws.on('error', (err) => reject(err));
      this.ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString('utf8'));
          this.messages.push(msg);
          if (msg.event === 'media') {
            this.mediaFrames.push(msg);
          } else if (msg.event === 'clear') {
            this.clearEvents.push(msg);
          }
          this._checkWaiters();
        } catch (_) {}
      });
      this.ws.on('close', (code, reason) => {
        this.closeCode = code;
        this.closeReason = reason ? reason.toString('utf8') : '';
        this._checkWaiters();
      });
    });
  }

  _checkWaiters() {
    for (let i = this._waiters.length - 1; i >= 0; i--) {
      const { predicate, resolve } = this._waiters[i];
      if (predicate(this)) {
        this._waiters.splice(i, 1);
        resolve();
      }
    }
  }

  waitFor(predicate, timeoutMs = 5000, label = 'condition') {
    if (predicate(this)) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      let poll = null;
      const timer = setTimeout(() => {
        if (poll) clearInterval(poll);
        reject(new Error(`Timed out after ${timeoutMs}ms waiting for ${label}`));
      }, timeoutMs);

      poll = setInterval(() => {
        if (predicate(this)) {
          clearTimeout(timer);
          clearInterval(poll);
          resolve();
        }
      }, 20);

      this._waiters.push({
        predicate,
        resolve: () => {
          clearTimeout(timer);
          if (poll) clearInterval(poll);
          resolve();
        }
      });
    });
  }

  send(obj) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        return reject(new Error('WebSocket is not connected'));
      }
      this.ws.send(JSON.stringify(obj), (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  close() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch (_) {}
    }
  }
}

test('voice_sim: bad token in start message closes connection with code 1008 Policy Violation', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `ws://127.0.0.1:${port}/twilio/voice/stream`;

  const voiceWs = attachVoiceWebSocketServer(server, {
    authToken: 'valid_secure_token_secret'
  });

  const client = new PretendTwilioSimulator(url);

  try {
    await client.connect();
    await client.send({
      event: 'start',
      start: {
        streamSid: 'MZ_bad_sim_stream',
        callSid: 'CA_bad_sim_call',
        customParameters: {
          auth: 'unauthorized_token_attempt'
        }
      }
    });

    await client.waitFor((c) => c.closeCode !== null);
    assert.equal(client.closeCode, 1008);
    assert.equal(client.closeReason, 'Policy Violation');
  } finally {
    client.close();
    await new Promise((resolve) => voiceWs.close(resolve));
    await new Promise((resolve) => server.close(resolve));
  }
});

test('voice_sim: valid start, greeting disclosure, reply turn, barge-in clear, and stop finalization', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `ws://127.0.0.1:${port}/twilio/voice/stream`;

  const dryTts = createDryTts({ msPerWord: 20, maxMs: 2000 });

  let finalizedCall = null;
  const conversationsMock = {
    endSession: (tenantId, sessionId, reason) => {
      finalizedCall = { tenantId, sessionId, reason };
    }
  };

  let inboundEventReceived = null;
  const orchestratorMock = {
    handleInbound: async (tenantId, inboundEvent) => {
      inboundEventReceived = { tenantId, inboundEvent };
      return {
        outbound: [
          {
            event_id: 'evt_bot_reply_001',
            type: 'message.sent',
            payload: {
              body: 'I can certainly help you file an auto damage claim right now. Please tell me your policy number or address.'
            }
          }
        ]
      };
    }
  };

  let writeInvocations = 0;

  const sttFactory = () => {
    const stt = new EventEmitter();
    stt.ended = false;

    stt.write = function write() {
      if (stt.ended) return;
      writeInvocations++;
      if (writeInvocations === 1) {
        setImmediate(() => {
          stt.emit('speechStart');
          stt.emit('transcript', 'I need help filing an insurance claim for vehicle damage');
        });
      } else if (writeInvocations >= 2) {
        setImmediate(() => {
          stt.emit('speechStart');
        });
      }
    };

    stt.end = function end() {
      stt.ended = true;
    };

    return stt;
  };

  const streamSid = 'MZ_valid_sim_stream_42';
  const callSid = 'CA_valid_sim_call_99';
  const tenantId = 'tenant_carrier_claims';
  const validToken = 'valid_secure_token_secret';

  const adapter = createVoiceAdapter({
    orchestrator: orchestratorMock,
    conversations: conversationsMock,
    tts: dryTts,
    debounceMs: 25,
    greeting: ensureDisclosure('How can I help you today?', 'en', { recording: true })
  });

  const voiceWs = attachVoiceWebSocketServer(server, {
    adapter,
    authToken: validToken,
    sttFactory,
    tts: dryTts,
    tenantId,
    recording: true
  });

  const client = new PretendTwilioSimulator(url);

  try {
    await client.connect();

    await client.send({ event: 'connected', protocol: 'Call', version: '1.0.0' });

    await client.send({
      event: 'start',
      start: {
        streamSid,
        callSid,
        customParameters: {
          auth: validToken,
          tenantId,
          recording: 'true'
        }
      }
    });

    await client.waitFor((c) => c.mediaFrames.length > 0, 5000, 'greeting media frames');

    assert.ok(dryTts.texts.length > 0, 'dryTts must have recorded spoken texts');
    const disclosureFound = dryTts.texts.some((txt) =>
      txt.includes('You are speaking with an A I assistant on a recorded line.')
    );
    assert.equal(disclosureFound, true, 'greeting must contain mandatory disclosure text in dryTts log');

    const initialMediaCount = client.mediaFrames.length;
    const voicedAudioPayload = Buffer.alloc(160, 0x00).toString('base64');

    await client.send({
      event: 'media',
      streamSid,
      media: {
        payload: voicedAudioPayload
      }
    });

    await client.waitFor((c) => c.mediaFrames.length >= initialMediaCount + 3, 5000, 'reply media frames');

    assert.ok(inboundEventReceived !== null, 'orchestrator must have received inbound event');
    assert.equal(inboundEventReceived.tenantId, tenantId);
    assert.equal(inboundEventReceived.inboundEvent.type, 'speech.transcript_final');
    assert.equal(
      inboundEventReceived.inboundEvent.payload.body,
      'I need help filing an insurance claim for vehicle damage'
    );

    const replyFound = dryTts.texts.some((txt) =>
      txt.includes('auto damage claim')
    );
    assert.equal(replyFound, true, 'dryTts must have synthesized bot reply turn');

    const clearCountBefore = client.clearEvents.length;
    await client.send({
      event: 'media',
      streamSid,
      media: {
        payload: voicedAudioPayload
      }
    });

    await client.waitFor((c) => c.clearEvents.length > clearCountBefore, 5000, 'barge-in clear event');

    assert.ok(client.clearEvents.length > clearCountBefore, 'barge-in must produce a clear event');
    assert.equal(client.clearEvents[0].event, 'clear');
    assert.equal(client.clearEvents[0].streamSid, streamSid);

    await client.send({
      event: 'stop',
      streamSid
    });

    await client.waitFor(() => finalizedCall !== null, 5000, 'session finalization');

    assert.ok(finalizedCall !== null, 'conversations.endSession must be called on stop');
    assert.equal(finalizedCall.tenantId, tenantId);
    assert.equal(finalizedCall.sessionId, callSid);
    assert.equal(finalizedCall.reason, 'CALLER_HUNG_UP');
  } finally {
    client.close();
    await new Promise((resolve) => voiceWs.close(resolve));
    await new Promise((resolve) => server.close(resolve));
  }
});
