'use strict';

const { WebSocketServer } = require('ws');
const { createFramePump } = require('./frame_pump');
const { createVoiceAdapter } = require('./voice_adapter');

/**
 * Attaches a WebSocketServer at path (default '/twilio/voice/stream') to an HTTP server.
 *
 * @param {import('http').Server} server - Node HTTP server instance
 * @param {Object} [options={}] - Configuration and dependency injection
 * @param {string} [options.path='/twilio/voice/stream'] - WebSocket mount path
 * @param {string} [options.authToken] - Required auth token for stream
 * @param {(token: string, context: Object) => boolean} [options.validateToken] - Custom token validator
 * @param {Object} [options.adapter] - Voice adapter instance
 * @param {(ctx: Object) => Object} [options.sttFactory] - STT instance factory
 * @param {Object} [options.tts] - Injected TTS port
 * @param {Object} [options.pump] - Injected FramePump
 * @param {Object} [options.timers] - Injected timer clock
 * @param {Object} [options.orchestrator] - Turn orchestrator
 * @param {Object} [options.conversations] - Conversation service
 * @param {string} [options.tenantId='default'] - Default tenant ID
 * @param {string} [options.locale='en'] - Default locale
 * @param {boolean} [options.recording=true] - Whether recording disclosure is active
 * @param {string} [options.greeting] - Greeting message
 * @returns {{ wss: WebSocketServer, close: (cb?: Function) => void }}
 */
function attachVoiceWebSocketServer(server, options = {}) {
  const mountPath = options.path || '/twilio/voice/stream';
  const adapter = options.adapter || createVoiceAdapter(options);
  const clock = options.timers || {
    setTimeout: (...args) => globalThis.setTimeout(...args),
    clearTimeout: (...args) => globalThis.clearTimeout(...args)
  };

  const wssConfig = {
    path: mountPath
  };
  if (server) {
    wssConfig.server = server;
  } else if (options.noServer) {
    wssConfig.noServer = true;
  } else if (options.port) {
    wssConfig.port = options.port;
  }

  const wss = new WebSocketServer(wssConfig);

  wss.on('connection', (ws, req) => {
    let urlToken = null;
    if (req && req.url) {
      try {
        const parsed = new URL(req.url, 'http://localhost');
        urlToken = parsed.searchParams.get('token') || parsed.searchParams.get('auth');
      } catch (_) {}
    }

    // If a token was provided in URL query parameters, validate it now
    if (urlToken !== null) {
      let valid = false;
      if (typeof options.validateToken === 'function') {
        valid = options.validateToken(urlToken, { req, stage: 'connect' });
      } else if (options.authToken !== undefined) {
        valid = (urlToken === options.authToken);
      } else {
        valid = true;
      }

      if (!valid) {
        try {
          ws.close(1008, 'Policy Violation');
        } catch (_) {}
        return; // NEVER invoke sttFactory!
      }
    }

    let session = null;

    const pump = options.pump || createFramePump({
      send: (frame) => {
        if (ws.readyState === 1 && session && session.streamSid) {
          try {
            ws.send(JSON.stringify({
              event: 'media',
              streamSid: session.streamSid,
              media: { payload: frame.toString('base64') }
            }));
          } catch (_) {}
        }
      },
      timers: clock
    });

    session = adapter.createSession({
      ws,
      pump,
      tts: options.tts,
      timers: clock,
      tenantId: options.tenantId || 'default',
      locale: options.locale || 'en',
      recording: options.recording !== false,
      greeting: options.greeting
    });

    ws.on('message', async (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch (_) {
        return;
      }

      switch (msg.event) {
        case 'connected':
          break;

        case 'start': {
          const startAuth = msg.start?.customParameters?.auth ||
                            msg.start?.customParameters?.token ||
                            urlToken;

          const requiresAuth = (options.authToken !== undefined) || (typeof options.validateToken === 'function');
          if (requiresAuth) {
            let valid = false;
            if (typeof options.validateToken === 'function') {
              valid = options.validateToken(startAuth, { msg, stage: 'start' });
            } else if (options.authToken !== undefined) {
              valid = (startAuth === options.authToken);
            }
            if (!valid) {
              try {
                ws.close(1008, 'Policy Violation');
              } catch (_) {}
              return; // NEVER invoke sttFactory!
            }
          }

          session.streamSid = msg.start?.streamSid || msg.streamSid || null;
          session.callSid = msg.start?.callSid || (session.streamSid ? `call_${session.streamSid}` : 'call_unknown');
          if (msg.start?.customParameters?.tenantId) {
            session.tenantId = msg.start.customParameters.tenantId;
          }
          if (msg.start?.customParameters?.locale) {
            session.locale = msg.start.customParameters.locale;
          }
          if (msg.start?.customParameters?.conversationId) {
            session.conversationId = msg.start.customParameters.conversationId;
          }
          if (msg.start?.customParameters?.sessionId) {
            session.sessionId = msg.start.customParameters.sessionId;
          } else {
            session.sessionId = session.callSid;
          }
          if (msg.start?.customParameters?.recording !== undefined) {
            session.recording = msg.start.customParameters.recording !== 'false' && msg.start.customParameters.recording !== false;
          }

          // ONLY invoke sttFactory AFTER valid authentication!
          if (typeof options.sttFactory === 'function') {
            session.stt = options.sttFactory({
              callSid: session.callSid,
              streamSid: session.streamSid,
              tenantId: session.tenantId,
              locale: session.locale
            });
            if (session.stt) {
              session.stt.on('speechStart', () => adapter.handleSpeechStart(session));
              session.stt.on('transcript', (text, meta) => adapter.handleInboundTranscript(session, text, meta));
            }
          }

          await adapter.startSession(session);
          break;
        }

        case 'media':
          if (session.stt && msg.media?.payload) {
            try {
              const buf = Buffer.from(msg.media.payload, 'base64');
              if (typeof session.stt.write === 'function') {
                session.stt.write(buf);
              }
            } catch (_) {}
          }
          break;

        case 'mark':
          break;

        case 'stop':
          adapter.finalizeSession(session, 'CALLER_HUNG_UP');
          break;
      }
    });

    ws.on('close', () => {
      adapter.finalizeSession(session, 'CALLER_HUNG_UP');
    });

    ws.on('error', () => {
      adapter.finalizeSession(session, 'ERROR');
    });
  });

  return {
    wss,
    close: (cb) => wss.close(cb)
  };
}

module.exports = {
  attachVoiceWebSocketServer,
  createVoiceWebSocketServer: (options = {}) => attachVoiceWebSocketServer(options.server, options)
};
