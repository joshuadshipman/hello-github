'use strict';

// windowsHide: true

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');
const { createFramePump } = require('./frame_pump');
const { DISCLOSURE_SENTENCES } = require('./disclosure');

const SUPPORTED_CHANNELS = Object.freeze(['SMS', 'VOICE', 'CHAT', 'EMAIL', 'WEB']);

/**
 * Asserts that adapter satisfies ChannelAdapter contract.
 *
 * @param {object} adapter
 * @returns {object} The same adapter
 * @throws {OmniError} code VALIDATION_FAILED
 */
function assertChannelAdapter(adapter) {
  const problems = [];
  if (!adapter || typeof adapter !== 'object') {
    problems.push('adapter must be an object');
  } else {
    if (!SUPPORTED_CHANNELS.includes(adapter.channel)) {
      problems.push(`channel must be one of ${SUPPORTED_CHANNELS.join(', ')}, got ${adapter.channel}`);
    }
    if (typeof adapter.toInboundEvent !== 'function') {
      problems.push('toInboundEvent must be a function');
    }
    if (typeof adapter.deliver !== 'function') {
      problems.push('deliver must be a function');
    }
  }
  if (problems.length > 0) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, `invalid channel adapter: ${problems.join('; ')}`, { problems });
  }
  return adapter;
}

// Sourced from ./disclosure.js so the legally-mandated wording has one owner.
const DEFAULT_DISCLOSURES = DISCLOSURE_SENTENCES;

/**
 * Resolves character-for-character disclosure sentence for locale and recording status.
 *
 * @param {string} [locale='en']
 * @param {{ recording?: boolean }} [options]
 * @returns {string}
 */
function getDefaultDisclosure(locale = 'en', { recording = true } = {}) {
  const norm = String(locale || 'en').toLowerCase().split(/[-_]/)[0];
  const dict = DEFAULT_DISCLOSURES[norm] || DEFAULT_DISCLOSURES.en;
  return recording ? dict.recorded : dict.unrecorded;
}

/**
 * Helper to record observations into various metrics collectors.
 *
 * @param {Object} metrics
 * @param {string} name
 * @param {number} val
 */
function recordMetric(metrics, name, val) {
  if (!metrics || typeof val !== 'number' || Number.isNaN(val)) return;
  if (metrics[name] && typeof metrics[name].observe === 'function') {
    metrics[name].observe(val);
  } else if (typeof metrics.observe === 'function') {
    metrics.observe(name, val);
  } else if (typeof metrics.record === 'function') {
    metrics.record(name, val);
  } else if (typeof metrics.histogram === 'function') {
    const h = metrics.histogram(name);
    if (h && typeof h.observe === 'function') h.observe(val);
  } else if (metrics[name] && typeof metrics[name] === 'object') {
    metrics[name].count = (metrics[name].count || 0) + 1;
    metrics[name].sum = (metrics[name].sum || 0) + val;
  }
}

/**
 * Safely extracts current time in milliseconds from injected clock or timers.
 *
 * @param {Object|Function} [clock]
 * @returns {number}
 */
function getClockTime(clock) {
  if (!clock) return 0;
  if (typeof clock === 'function') return clock();
  if (typeof clock.now === 'function') {
    const res = clock.now();
    return typeof res === 'number' ? res : res.getTime();
  }
  if (typeof clock.getTime === 'function') return clock.getTime();
  return 0;
}

/**
 * Creates turn timeline instrument for tracking stage boundaries and calculating voice latency metrics.
 *
 * @param {Object} [deps]
 * @param {Object|Function} [deps.clock]
 * @param {Object} [deps.metrics]
 * @param {Function} [deps.onFinish]
 * @returns {Object}
 */
function createTurnTimeline({ clock, metrics, onFinish } = {}) {
  const marks = {};
  let finished = false;
  let aborted = false;

  function mark(name, customTime) {
    if (finished || aborted) return;
    const t = customTime !== undefined ? customTime : getClockTime(clock);
    if (marks[name] === undefined) {
      marks[name] = t;
    }
  }

  function hasMark(name) {
    return marks[name] !== undefined;
  }

  function abort() {
    aborted = true;
  }

  function isAborted() {
    return aborted;
  }

  function finish() {
    if (finished || aborted) return null;
    finished = true;

    const observations = {};

    // 1. time_to_first_transcript_ms: speech_start -> first_transcript
    if (marks.speech_start !== undefined && (marks.first_transcript !== undefined || marks.transcript_first !== undefined)) {
      const ft = marks.first_transcript !== undefined ? marks.first_transcript : marks.transcript_first;
      observations.time_to_first_transcript_ms = ft - marks.speech_start;
    }

    // 2. endpointing_delay_ms: first_transcript / last_transcript -> transcript_final
    if (marks.transcript_final !== undefined && (marks.first_transcript !== undefined || marks.speech_end !== undefined || marks.last_transcript !== undefined)) {
      const endSpeech = marks.last_transcript !== undefined ? marks.last_transcript : (marks.speech_end !== undefined ? marks.speech_end : marks.first_transcript);
      observations.endpointing_delay_ms = marks.transcript_final - endSpeech;
    }

    // 3. llm_first_token_ms: llm_start -> llm_first_token
    if (marks.llm_start !== undefined && marks.llm_first_token !== undefined) {
      observations.llm_first_token_ms = marks.llm_first_token - marks.llm_start;
    }

    // 4. tts_first_byte_ms: tts_start -> tts_first_byte
    if (marks.tts_start !== undefined && marks.tts_first_byte !== undefined) {
      observations.tts_first_byte_ms = marks.tts_first_byte - marks.tts_start;
    }

    // 5. first_audio_ms: transcript_final (or tts_first_byte) -> first_frame_sent
    if (marks.first_frame_sent !== undefined && marks.transcript_final !== undefined) {
      observations.first_audio_ms = marks.first_frame_sent - marks.transcript_final;
    } else if (marks.first_frame_sent !== undefined && marks.tts_first_byte !== undefined) {
      observations.first_audio_ms = marks.first_frame_sent - marks.tts_first_byte;
    }

    if (metrics) {
      for (const [name, val] of Object.entries(observations)) {
        recordMetric(metrics, name, val);
      }
    }

    if (typeof onFinish === 'function') {
      try {
        onFinish(observations, marks);
      } catch (_) {}
    }

    return observations;
  }

  return {
    mark,
    hasMark,
    abort,
    isAborted,
    finish,
    marks
  };
}

/**
 * Builds the deterministic post-call handoff payload contract consumed by downstream
 * cross-system seams: the Groq/AxiRate 12-defect flywheel, verify_prospect_gate, and
 * Second Brain sync. All three consumers key off this single shape, so field names and
 * presence here are load-bearing for every subscriber, not just the one calling.
 *
 * @param {Object} session
 * @param {string} reason
 * @param {Array<{ stage: string, message: string }>} teardownErrors
 * @returns {Object}
 */
function buildPostCallHandoff(session, reason, teardownErrors) {
  const endedAt = getClockTime(session.clock) || Date.now();
  const startedAt = Number.isFinite(session.startedAt) ? session.startedAt : null;
  return {
    schema_version: 1,
    type: 'voice.call_ended',
    channel: 'VOICE',
    tenant_id: session.tenantId || 'default',
    conversation_id: session.conversationId || (session.callSid ? `conv_${session.callSid}` : null),
    session_id: session.sessionId || session.callSid || null,
    call_sid: session.callSid || null,
    reason: reason || 'CALLER_HUNG_UP',
    turn_count: Number.isFinite(session.turnId) ? session.turnId : 0,
    started_at: startedAt,
    ended_at: endedAt,
    duration_ms: startedAt !== null ? Math.max(0, endedAt - startedAt) : null,
    recording: session.recording !== false,
    teardown_errors: teardownErrors
  };
}

/**
 * Creates a Voice Channel Adapter connecting Twilio voice streams to turn orchestrator.
 *
 * @param {Object} [deps]
 * @param {Object} [deps.orchestrator] - Turn orchestrator instance
 * @param {Object} [deps.conversations] - Conversation service
 * @param {Object} [deps.tts] - Injected TTS port
 * @param {Object} [deps.pump] - Injected FramePump instance
 * @param {{ setTimeout: Function, clearTimeout: Function }} [deps.timers] - Injected timers
 * @param {Object} [deps.clock] - Clock instance
 * @param {Object} [deps.metrics] - Optional metrics registry for latency telemetry
 * @param {number} [deps.debounceMs=750] - Debounce window in ms for merging split transcripts
 * @param {string|Function} [deps.greeting] - Optional greeting text or generator
 * @param {Function} [deps.getDisclosure] - Custom disclosure resolver
 * @param {Function} [deps.onCallEnded] - Post-call handoff hook (Groq/AxiRate flywheel,
 *   verify_prospect_gate, Second Brain sync). Invoked exactly once per session with the
 *   contract built by buildPostCallHandoff. Errors are isolated and never rethrown.
 * @returns {object} ChannelAdapter implementation for VOICE
 */
function createVoiceAdapter(deps = {}) {
  const orchestrator = deps.orchestrator || null;
  const conversations = deps.conversations || null;
  const tts = deps.tts || null;
  const pump = deps.pump || null;
  const timers = deps.timers || {
    setTimeout: (...args) => globalThis.setTimeout(...args),
    clearTimeout: (...args) => globalThis.clearTimeout(...args)
  };
  const clock = deps.clock || null;
  const metrics = deps.metrics || null;
  const debounceMs = Number.isFinite(deps.debounceMs) ? deps.debounceMs : 750;
  const onCallEnded = typeof deps.onCallEnded === 'function' ? deps.onCallEnded : null;

  function getDisclosure(locale = 'en', opts = {}) {
    if (typeof deps.getDisclosure === 'function') {
      return deps.getDisclosure(locale, opts);
    }
    return getDefaultDisclosure(locale, opts);
  }

  function getGreeting(locale = 'en') {
    if (typeof deps.getGreeting === 'function') {
      return deps.getGreeting(locale);
    }
    if (typeof deps.greeting === 'string') {
      return deps.greeting;
    }
    return '';
  }

  /**
   * Normalizes provider payload into a speech.transcript_final inbound event.
   *
   * @param {Object} providerPayload
   * @param {{ tenantId?: string, conversationId?: string, sessionId?: string }} ctx
   * @returns {Object}
   */
  function toInboundEvent(providerPayload = {}, ctx = {}) {
    if (!providerPayload || typeof providerPayload !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'providerPayload must be an object');
    }

    const tenantId = ctx.tenantId || providerPayload.tenantId || 'default';
    const callSid = providerPayload.callSid || providerPayload.CallSid || 'call';
    const streamSid = providerPayload.streamSid || providerPayload.StreamSid || null;
    const conversationId = ctx.conversationId || providerPayload.conversationId || `conv_${callSid}`;
    const sessionId = ctx.sessionId || providerPayload.sessionId || callSid;
    const transcript = providerPayload.transcript || providerPayload.text || providerPayload.body || '';
    const turnId = providerPayload.turnId !== undefined ? providerPayload.turnId : (providerPayload.sequence || 0);

    const hash = crypto.createHash('sha256').update(String(transcript)).digest('hex').slice(0, 16);
    const idempotencyKey = providerPayload.idempotency_key || `voice:${callSid}:${turnId}:${hash}`;

    const occurredAt = providerPayload.occurred_at ||
      (clock && typeof clock.iso === 'function' ? clock.iso() : null) ||
      (clock && typeof clock.now === 'function'
        ? (typeof clock.now() === 'number'
          ? new Date(clock.now()).toISOString()
          : (typeof clock.now().toISOString === 'function' ? clock.now().toISOString() : null))
        : null) ||
      '2026-10-05T00:00:00.000Z';

    return {
      schema_version: 1,
      event_id: `evt_voice_${callSid}_${turnId}_${hash.slice(0, 8)}`,
      type: 'speech.transcript_final',
      channel: 'VOICE',
      tenant_id: tenantId,
      conversation_id: conversationId,
      session_id: sessionId,
      idempotency_key: idempotencyKey,
      actor: {
        kind: 'USER',
        id: providerPayload.from || null
      },
      occurred_at: occurredAt,
      payload: {
        body: transcript,
        confidence: Number.isFinite(providerPayload.confidence) ? providerPayload.confidence : 1.0,
        is_final: true,
        call_sid: callSid,
        stream_sid: streamSid
      }
    };
  }

  /**
   * Delivers outbound event to the caller by synthesizing via TTS and playing over FramePump.
   *
   * @param {string} tenantId
   * @param {Object} outboundEvent
   * @param {Object} [session={}]
   * @returns {Promise<{ provider_message_ref: string }|void>}
   */
  async function deliver(tenantId, outboundEvent, session = {}) {
    const text = outboundEvent?.payload?.body || outboundEvent?.payload?.text || '';
    if (!text || typeof text !== 'string' || text.trim() === '') {
      return;
    }

    try {
      const activeTts = session.tts || tts;
      if (!activeTts || typeof activeTts.synthesize !== 'function') {
        throw new Error('TTS instance with synthesize() is required');
      }

      if (session.timeline && typeof session.timeline.mark === 'function') {
        session.timeline.mark('tts_start');
      }

      const locale = session.locale || 'en';
      const audioBuf = await activeTts.synthesize(text, { locale });

      if (session.timeline && typeof session.timeline.mark === 'function') {
        session.timeline.mark('tts_first_byte');
      }

      const activePump = session.pump || pump;
      if (activePump && typeof activePump.play === 'function') {
        if (session.timeline && typeof session.timeline.mark === 'function') {
          session.timeline.mark('first_frame_sent');
        }
        await activePump.play(audioBuf);
      }

      if (session.timeline && typeof session.timeline.finish === 'function') {
        session.timeline.finish();
      }

      return {
        provider_message_ref: outboundEvent.payload?.message_id || outboundEvent.event_id || 'voice_delivered'
      };
    } catch (err) {
      if (err instanceof OmniError) throw err;
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, `Voice deliver failed: ${err.message}`, { cause: err });
    }
  }

  /**
   * Creates an active voice session object.
   *
   * @param {Object} [options={}]
   * @returns {Object}
   */
  function createSession(options = {}) {
    const sessionClock = options.clock || clock || options.timers || timers;
    const ws = options.ws || null;
    const sessionTts = options.tts || tts;
    const sessionPump = options.pump || pump;
    const sessionMetrics = options.metrics || metrics;

    const session = {
      ws,
      callSid: options.callSid || null,
      streamSid: options.streamSid || null,
      tenantId: options.tenantId || 'default',
      conversationId: options.conversationId || null,
      sessionId: options.sessionId || options.callSid || null,
      locale: options.locale || 'en',
      recording: options.recording !== false,
      greeting: options.greeting !== undefined ? options.greeting : getGreeting(options.locale),
      tts: sessionTts,
      pump: sessionPump,
      clock: sessionClock,
      metrics: sessionMetrics,
      stt: options.stt || null,
      bargeIn: options.bargeIn || null,
      timeline: null,
      started: false,
      startedAt: null,
      finalized: false,
      botSpeaking: false,
      turnId: 0,
      speechBuffer: [],
      debounceTimer: null,
      metadata: options.metadata || {}
    };

    session.speak = async function speak(text) {
      if (!text || session.finalized) return;
      session.botSpeaking = true;
      try {
        const fakeOutbound = {
          event_id: `evt_speak_${session.turnId}`,
          type: 'message.sent',
          payload: { body: text }
        };
        await deliver(session.tenantId, fakeOutbound, session);
      } finally {
        session.botSpeaking = false;
      }
    };

    return session;
  }

  /**
   * Starts a voice session: speaks mandatory AI disclosure as the first audio, then greeting.
   *
   * @param {Object} session
   * @returns {Promise<void>}
   */
  async function startSession(session) {
    if (!session || session.started || session.finalized) return;
    session.started = true;
    session.startedAt = getClockTime(session.clock);

    // 1. Mandatory AI disclosure spoken before any other audio
    const disclosure = getDisclosure(session.locale, { recording: session.recording });
    await session.speak(disclosure);

    // 2. Greeting spoken if present and distinct from disclosure
    const greeting = session.greeting;
    if (greeting && typeof greeting === 'string' && greeting.trim().length > 0 && greeting !== disclosure) {
      await session.speak(greeting.trim());
    }
  }

  /**
   * Handles STT speechStart event: barge-in clears playback and invalidates in-flight turn.
   *
   * @param {Object} session
   */
  function handleSpeechStart(session) {
    if (!session || session.finalized) return;

    if (session.debounceTimer) {
      session.clock.clearTimeout(session.debounceTimer);
      session.debounceTimer = null;
    }

    const wasPlaying = (session.pump && typeof session.pump.isPlaying === 'function' && session.pump.isPlaying()) || session.botSpeaking;

    if (wasPlaying) {
      if (session.bargeIn && typeof session.bargeIn.onSpeechStart === 'function') {
        session.bargeIn.onSpeechStart();
      } else {
        const speechStartAt = getClockTime(session.clock);
        if (session.pump && typeof session.pump.cancel === 'function') {
          session.pump.cancel();
        }
        if (session.ws && session.streamSid && session.ws.readyState === 1) {
          try {
            session.ws.send(JSON.stringify({
              event: 'clear',
              streamSid: session.streamSid
            }));
          } catch (_) {}
        }
        const clearSentAt = getClockTime(session.clock);
        const latency_ms = clearSentAt - speechStartAt;
        if (session.metrics) {
          recordMetric(session.metrics, 'barge_in_latency_ms', latency_ms);
        }
      }

      if (session.timeline && typeof session.timeline.abort === 'function') {
        session.timeline.abort();
      }
    }

    session.turnId++;
    if (session.pump && typeof session.pump.cancel === 'function') {
      session.pump.cancel();
    }
    session.botSpeaking = false;

    if (session.ws && session.streamSid && session.ws.readyState === 1 && !wasPlaying) {
      try {
        session.ws.send(JSON.stringify({
          event: 'clear',
          streamSid: session.streamSid
        }));
      } catch (_) {}
    }

    session.timeline = createTurnTimeline({
      clock: session.clock,
      metrics: session.metrics
    });
    session.timeline.mark('speech_start');
  }

  /**
   * Handles incoming transcript fragment with 750ms utterance debounce.
   *
   * @param {Object} session
   * @param {string} text
   * @param {Object} [meta={}]
   */
  function handleInboundTranscript(session, text, meta = {}) {
    if (!session || session.finalized) return;
    const str = typeof text === 'string' ? text.trim() : '';
    if (!str) return;

    if (!session.timeline) {
      session.timeline = createTurnTimeline({
        clock: session.clock,
        metrics: session.metrics
      });
      session.timeline.mark('speech_start');
    }
    session.timeline.mark('first_transcript');

    session.speechBuffer.push(str);

    if (session.debounceTimer) {
      session.clock.clearTimeout(session.debounceTimer);
      session.debounceTimer = null;
    }

    session.debounceTimer = session.clock.setTimeout(async () => {
      session.debounceTimer = null;
      if (session.finalized) return;

      const combinedText = session.speechBuffer.join(' ').trim();
      session.speechBuffer = [];
      if (!combinedText) return;

      session.turnId++;
      const currentTurnId = session.turnId;

      if (session.timeline && typeof session.timeline.mark === 'function') {
        session.timeline.mark('transcript_final');
      }
      const currentTimeline = session.timeline;

      const inboundEvent = toInboundEvent(
        {
          transcript: combinedText,
          callSid: session.callSid,
          streamSid: session.streamSid,
          turnId: currentTurnId,
          confidence: meta?.confidence ?? 1.0,
          occurred_at: meta?.occurred_at
        },
        {
          tenantId: session.tenantId,
          conversationId: session.conversationId || `conv_${session.callSid}`,
          sessionId: session.sessionId || session.callSid
        }
      );

      if (orchestrator && typeof orchestrator.handleInbound === 'function') {
        if (currentTimeline && typeof currentTimeline.mark === 'function') {
          currentTimeline.mark('llm_start');
        }
        const result = await orchestrator.handleInbound(session.tenantId, inboundEvent);

        if (session.finalized || session.turnId !== currentTurnId || (currentTimeline && currentTimeline.isAborted())) {
          return;
        }

        if (currentTimeline && typeof currentTimeline.mark === 'function') {
          currentTimeline.mark('llm_first_token');
        }

        if (result && Array.isArray(result.outbound)) {
          for (const outEvt of result.outbound) {
            if (session.finalized || session.turnId !== currentTurnId || (currentTimeline && currentTimeline.isAborted())) break;
            await deliver(session.tenantId, outEvt, session);
          }
        }
      }
    }, debounceMs);
  }

  /**
   * Finalizes a session: cancels pump/timers, ends STT, and calls conversations.endSession.
   * Idempotent: guaranteed to execute endSession exactly once per session.
   *
   * After local teardown completes, fires the post-call handoff hook (if supplied) exactly
   * once so downstream cross-system seams - the Groq/AxiRate 12-defect flywheel,
   * verify_prospect_gate, and Second Brain sync - observe a single, well-formed
   * voice.call_ended contract per call regardless of whether any teardown step failed.
   *
   * @param {Object} session
   * @param {string} [reason='CALLER_HUNG_UP']
   */
  function finalizeSession(session, reason = 'CALLER_HUNG_UP') {
    if (!session || session.finalized) return;
    session.finalized = true;

    const teardownErrors = [];

    if (session.debounceTimer) {
      session.clock.clearTimeout(session.debounceTimer);
      session.debounceTimer = null;
    }

    if (session.stt && typeof session.stt.end === 'function') {
      try {
        session.stt.end();
      } catch (err) {
        teardownErrors.push({ stage: 'stt.end', message: err && err.message ? err.message : String(err) });
      }
    }

    if (session.pump && typeof session.pump.cancel === 'function') {
      try {
        session.pump.cancel();
      } catch (err) {
        teardownErrors.push({ stage: 'pump.cancel', message: err && err.message ? err.message : String(err) });
      }
    }

    if (conversations && typeof conversations.endSession === 'function') {
      try {
        const sessId = session.sessionId || session.callSid || 'unknown_session';
        conversations.endSession(session.tenantId, sessId, reason);
      } catch (err) {
        teardownErrors.push({ stage: 'conversations.endSession', message: err && err.message ? err.message : String(err) });
      }
    }

    if (onCallEnded) {
      try {
        onCallEnded(buildPostCallHandoff(session, reason, teardownErrors));
      } catch (_) {
        // Hook failures must never prevent call teardown from completing.
      }
    }
  }

  const adapter = {
    channel: 'VOICE',
    toInboundEvent,
    deliver,
    getDisclosure,
    getGreeting,
    createSession,
    startSession,
    handleSpeechStart,
    handleInboundTranscript,
    finalizeSession
  };

  assertChannelAdapter(adapter);
  return adapter;
}

module.exports = {
  createVoiceAdapter,
  assertChannelAdapter,
  getDefaultDisclosure,
  DEFAULT_DISCLOSURES,
  createTurnTimeline,
  recordMetric,
  buildPostCallHandoff
};
