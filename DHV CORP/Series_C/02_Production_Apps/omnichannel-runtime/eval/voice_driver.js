'use strict';

/**
 * Voice transcript simulation driver for the omnichannel runtime eval harness.
 *
 * Converts VOICE scenario turns into scripted STT events with timing
 * (speechStart, transcript with confidence, barge-in at_ms during bot speech,
 * silence gaps, dtmf) and drives them against the real voice adapter using a
 * fake ws/pump. Registers the VOICE channel with the runner.
 */

const { EventEmitter } = require('events');

const DEFAULT_CONFIDENCE = 0.95;
const DEFAULT_SPEECH_START_MS = 0;
const DEFAULT_SILENCE_MS = 400;
const DEFAULT_DTMF_DURATION_MS = 120;

function toMs(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.endsWith('ms')) {
      const n = Number(trimmed.slice(0, -2));
      return Number.isFinite(n) ? n : fallback;
    }
    if (trimmed.endsWith('s')) {
      const n = Number(trimmed.slice(0, -1));
      return Number.isFinite(n) ? n * 1000 : fallback;
    }
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

function normalizeConfidence(value) {
  if (value === undefined || value === null) return DEFAULT_CONFIDENCE;
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_CONFIDENCE;
  if (n > 1 && n <= 100) return n / 100;
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function normalizeDtmf(value) {
  if (value === undefined || value === null) return null;
  if (Array.isArray(value)) {
    return value.map((d) => String(d)).join('');
  }
  return String(value);
}

/**
 * Fake WebSocket used to stand in for the real voice adapter transport.
 * Records every frame sent by the adapter and lets the driver inject
 * inbound frames (STT events, DTMF, etc.).
 */
class FakeVoiceSocket extends EventEmitter {
  constructor() {
    super();
    this.readyState = 1; // OPEN
    this.sent = [];
    this.closed = false;
    this.closeCode = null;
    this.closeReason = null;
  }

  send(payload) {
    if (this.closed) {
      throw new Error('FakeVoiceSocket: cannot send on closed socket');
    }
    let parsed = payload;
    if (typeof payload === 'string') {
      try {
        parsed = JSON.parse(payload);
      } catch (_err) {
        parsed = payload;
      }
    }
    this.sent.push(parsed);
    this.emit('sent', parsed);
    return true;
  }

  close(code, reason) {
    if (this.closed) return;
    this.closed = true;
    this.readyState = 3; // CLOSED
    this.closeCode = code === undefined ? 1000 : code;
    this.closeReason = reason === undefined ? '' : reason;
    this.emit('close', this.closeCode, this.closeReason);
  }

  inject(frame) {
    if (this.closed) return;
    this.emit('message', typeof frame === 'string' ? frame : JSON.stringify(frame));
  }
}

/**
 * Fake pump that advances virtual time and flushes scheduled events.
 * Deterministic: no reliance on real timers.
 */
class FakePump {
  constructor() {
    this.now = 0;
    this.queue = [];
    this._seq = 0;
  }

  schedule(atMs, fn, label) {
    const entry = {
      at: Math.max(0, Math.floor(atMs)),
      seq: this._seq++,
      fn,
      label: label || 'event',
    };
    this.queue.push(entry);
    this.queue.sort((a, b) => (a.at === b.at ? a.seq - b.seq : a.at - b.at));
    return entry;
  }

  advanceTo(targetMs) {
    const target = Math.max(0, Math.floor(targetMs));
    const fired = [];
    while (this.queue.length > 0 && this.queue[0].at <= target) {
      const entry = this.queue.shift();
      this.now = entry.at;
      entry.fn();
      fired.push(entry);
    }
    this.now = target;
    return fired;
  }

  advanceBy(deltaMs) {
    return this.advanceTo(this.now + Math.max(0, Math.floor(deltaMs)));
  }

  runAll() {
    const fired = [];
    while (this.queue.length > 0) {
      const entry = this.queue.shift();
      this.now = entry.at;
      entry.fn();
      fired.push(entry);
    }
    return fired;
  }

  pending() {
    return this.queue.slice();
  }
}

function extractTurns(scenario) {
  if (!scenario || typeof scenario !== 'object') return [];
  if (Array.isArray(scenario.turns)) return scenario.turns;
  if (Array.isArray(scenario.script)) return scenario.script;
  if (Array.isArray(scenario.events)) return scenario.events;
  return [];
}

function turnKind(turn) {
  if (!turn || typeof turn !== 'object') return 'speech';
  if (turn.type) return String(turn.type).toLowerCase();
  if (turn.kind) return String(turn.kind).toLowerCase();
  if (turn.dtmf !== undefined && turn.dtmf !== null) return 'dtmf';
  if (turn.silence !== undefined || turn.silenceMs !== undefined) return 'silence';
  return 'speech';
}

function turnText(turn) {
  if (!turn || typeof turn !== 'object') return '';
  if (typeof turn.text === 'string') return turn.text;
  if (typeof turn.transcript === 'string') return turn.transcript;
  if (typeof turn.utterance === 'string') return turn.utterance;
  if (typeof turn.speech === 'string') return turn.speech;
  return '';
}

/**
 * Convert a single scenario turn into a list of scripted STT events.
 * Each event has an absolute `at_ms` offset from the start of the scenario.
 */
function turnToEvents(turn, cursorMs) {
  const kind = turnKind(turn);
  const events = [];
  let cursor = cursorMs;

  if (kind === 'silence' || kind === 'gap') {
    const gap = toMs(
      turn.silenceMs !== undefined ? turn.silenceMs : turn.silence,
      DEFAULT_SILENCE_MS
    );
    events.push({ type: 'silence', at_ms: cursor, duration_ms: gap });
    cursor += gap;
    return { events, cursor };
  }

  if (kind === 'dtmf') {
    const digits = normalizeDtmf(turn.dtmf !== undefined ? turn.dtmf : turn.digits);
    const duration = toMs(turn.durationMs, DEFAULT_DTMF_DURATION_MS);
    events.push({ type: 'dtmf', at_ms: cursor, digits, duration_ms: duration });
    cursor += duration;
    return { events, cursor };
  }

  // Speech turn: speechStart -> transcript -> optional barge-in.
  const speechStart = toMs(turn.speechStartMs, DEFAULT_SPEECH_START_MS);
  if (speechStart > 0) {
    cursor += speechStart;
  }
  events.push({ type: 'speechStart', at_ms: cursor });

  const text = turnText(turn);
  const confidence = normalizeConfidence(turn.confidence);
  const isFinal = turn.isFinal === undefined ? true : Boolean(turn.isFinal);
  const transcriptDelay = toMs(turn.transcriptDelayMs, 0);
  cursor += transcriptDelay;

  events.push({
    type: 'transcript',
    at_ms: cursor,
    text,
    confidence,
    isFinal,
  });

  if (turn.bargeIn !== undefined && turn.bargeIn !== null) {
    const bargeInAt = toMs(
      typeof turn.bargeIn === 'object' ? turn.bargeIn.at_ms : turn.bargeIn,
      null
    );
    if (bargeInAt !== null) {
      events.push({
        type: 'bargeIn',
        at_ms: bargeInAt,
        duringBotSpeech: true,
      });
    }
  }

  const trailing = toMs(turn.trailingSilenceMs, 0);
  cursor += trailing;

  return { events, cursor };
}

/**
 * Build the full scripted event timeline for a VOICE scenario.
 */
function buildTimeline(scenario) {
  const turns = extractTurns(scenario);
  const events = [];
  let cursor = 0;
  for (const turn of turns) {
    const result = turnToEvents(turn, cursor);
    for (const ev of result.events) events.push(ev);
    cursor = result.cursor;
  }
  events.sort((a, b) => a.at_ms - b.at_ms);
  return { events, duration_ms: cursor };
}

function frameForEvent(event) {
  switch (event.type) {
    case 'speechStart':
      return { type: 'stt.speech_start', at_ms: event.at_ms };
    case 'transcript':
      return {
        type: 'stt.transcript',
        at_ms: event.at_ms,
        text: event.text,
        confidence: event.confidence,
        is_final: event.isFinal,
      };
    case 'bargeIn':
      return {
        type: 'stt.barge_in',
        at_ms: event.at_ms,
        during_bot_speech: Boolean(event.duringBotSpeech),
      };
    case 'silence':
      return {
        type: 'stt.silence',
        at_ms: event.at_ms,
        duration_ms: event.duration_ms,
      };
    case 'dtmf':
      return {
        type: 'dtmf',
        at_ms: event.at_ms,
        digits: event.digits,
        duration_ms: event.duration_ms,
      };
    default:
      return { type: event.type, at_ms: event.at_ms };
  }
}

/**
 * VoiceDriver drives a VOICE scenario against a real voice adapter using a
 * fake ws/pump. The adapter is expected to expose `attachSocket(socket)` or
 * accept a socket via its constructor; the driver only relies on the socket
 * contract (send/close/on('message')).
 */
class VoiceDriver {
  constructor(options) {
    const opts = options || {};
    this.adapter = opts.adapter || null;
    this.socket = opts.socket || new FakeVoiceSocket();
    this.pump = opts.pump || new FakePump();
    this.channel = 'VOICE';
    this.timeline = { events: [], duration_ms: 0 };
    this.injected = [];
    this.errors = [];
    this._attached = false;
  }

  attach() {
    if (this._attached) return this;
    if (this.adapter && typeof this.adapter.attachSocket === 'function') {
      this.adapter.attachSocket(this.socket);
    } else if (this.adapter && typeof this.adapter.attach === 'function') {
      this.adapter.attach(this.socket);
    }
    this._attached = true;
    return this;
  }

  load(scenario) {
    this.timeline = buildTimeline(scenario);
    return this;
  }

  schedule() {
    for (const event of this.timeline.events) {
      const frame = frameForEvent(event);
      this.pump.schedule(
        event.at_ms,
        () => {
          try {
            this.socket.inject(frame);
            this.injected.push(frame);
          } catch (err) {
            this.errors.push(err);
          }
        },
        event.type
      );
    }
    return this;
  }

  run(scenario) {
    if (scenario) this.load(scenario);
    this.attach();
    this.schedule();
    this.pump.runAll();
    return {
      channel: this.channel,
      injected: this.injected.slice(),
      sent: this.socket.sent.slice(),
      errors: this.errors.slice(),
      duration_ms: this.timeline.duration_ms,
    };
  }

  runTo(scenario, targetMs) {
    if (scenario) this.load(scenario);
    this.attach();
    this.schedule();
    this.pump.advanceTo(targetMs);
    return {
      channel: this.channel,
      injected: this.injected.slice(),
      sent: this.socket.sent.slice(),
      errors: this.errors.slice(),
      now_ms: this.pump.now,
    };
  }
}

/**
 * Register the VOICE channel with the eval runner.
 * The runner is expected to expose `registerChannel(name, factory)`.
 */
function registerVoiceChannel(runner, options) {
  if (!runner || typeof runner.registerChannel !== 'function') {
    throw new Error('registerVoiceChannel: runner.registerChannel is required');
  }
  const factory = (ctx) => {
    const opts = Object.assign({}, options, ctx || {});
    return new VoiceDriver(opts);
  };
  runner.registerChannel('VOICE', factory);
  return factory;
}

module.exports = {
  VoiceDriver,
  FakeVoiceSocket,
  FakePump,
  buildTimeline,
  turnToEvents,
  frameForEvent,
  registerVoiceChannel,
  DEFAULT_CONFIDENCE,
  DEFAULT_SPEECH_START_MS,
  DEFAULT_SILENCE_MS,
  DEFAULT_DTMF_DURATION_MS,
};