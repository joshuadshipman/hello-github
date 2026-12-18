'use strict';

/**
 * voice_visual_state_tokens.js
 * ============================================================================
 * INGEST-VOICE-ROW-256: Visual State Tokens for the Voice Assistant Widget.
 *
 * Derives a compact visual state token (idle / listening / thinking /
 * speaking / locked / error) from MediaStreamSession audio signals so the
 * widget can render state without polling full session metrics.
 *
 * Hardening:
 *   - Fixed state vocabulary; unknown states/inputs are rejected, never thrown.
 *   - Illegal transitions are refused (e.g. locked -> listening while the
 *     protected disclosure is still playing).
 *   - Change-only emission + min-dwell coalescing: repeated or flickering
 *     frames (20ms VAD jitter) produce no tokens -> token efficiency.
 *   - Wire tokens are 2-char codes (e.g. "LS"), not JSON blobs.
 *   - Bounded transition history (no unbounded growth over long calls).
 *   - Per-transition latency is measured and checked against a budget.
 *   - INGEST-VOICE-ROW-7336: a non-finite/throwing clock or a NaN/negative
 *     minDwellMs no longer silently disables dwell coalescing (NaN made every
 *     flicker frame emit a token); bad clock reads count as zero elapsed.
 *     Transition reasons are coerced without throwing and truncated on a
 *     code-point boundary (no lone surrogates in history).
 * Local only, no network, $0.
 * ============================================================================
 */

const STATES = Object.freeze({
  idle:      { code: 'ID', color: '#e5e7eb', label: 'Ready' },
  listening: { code: 'LS', color: '#3b82f6', label: 'Listening' },
  thinking:  { code: 'TK', color: '#172554', label: 'Thinking' },
  speaking:  { code: 'SP', color: '#3b82f6', label: 'Speaking' },
  locked:    { code: 'LK', color: '#172554', label: 'Important notice' },
  error:     { code: 'ER', color: '#e5e7eb', label: 'Reconnecting' }
});

// Allowed transitions. "locked" may only exit to idle/speaking/error (on mark/failsafe).
const TRANSITIONS = Object.freeze({
  idle:      ['listening', 'thinking', 'speaking', 'locked', 'error'],
  listening: ['idle', 'thinking', 'speaking', 'locked', 'error'],
  thinking:  ['idle', 'listening', 'speaking', 'locked', 'error'],
  speaking:  ['idle', 'listening', 'thinking', 'locked', 'error'],
  locked:    ['idle', 'speaking', 'error'],
  error:     ['idle', 'listening']
});

// States that must render immediately regardless of dwell (safety/compliance + barge-in feedback).
const URGENT = new Set(['locked', 'error', 'listening']);

// ROW-8616: `options.x || dflt` let Infinity / numeric strings / negatives through —
// historyLimit=Infinity or "abc" grew history without bound (heap leak on long calls),
// a negative limit wiped it, and latencyBudgetMs=Infinity/negative disabled or
// saturated the latency budget. Accept only finite positive numbers, clamped to a cap.
const MAX_HISTORY_LIMIT = 4096;
const MAX_LATENCY_BUDGET_MS = 1000;

function boundedPositive(v, dflt, cap, integer) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return dflt;
  const n = integer ? Math.floor(v) : v;
  return n >= 1 || !integer ? Math.min(n, cap) : dflt;
}

class VoiceVisualStateTokens {
  constructor(options = {}) {
    this.minDwellMs = Number.isFinite(options.minDwellMs) && options.minDwellMs >= 0 ? options.minDwellMs : 120;
    this.historyLimit = boundedPositive(options.historyLimit, 64, MAX_HISTORY_LIMIT, true);
    this.latencyBudgetMs = boundedPositive(options.latencyBudgetMs, 1.0, MAX_LATENCY_BUDGET_MS, false);
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this.state = 'idle';
    this.enteredAt = 0;
    this.seq = 0;
    this.history = [];
    this.metrics = {
      signals: 0,
      emitted: 0,
      suppressedDuplicate: 0,
      suppressedDwell: 0,
      rejectedInvalid: 0,
      rejectedTransition: 0,
      maxLatencyMs: 0,
      overBudget: 0,
      clockFaults: 0
    };
    this.enteredAt = this._clock();
  }

  /** Clock read that never yields NaN/Infinity or throws; a bad read counts as zero elapsed. */
  _clock() {
    let t;
    try { t = this.now(); } catch (_) { t = NaN; }
    if (typeof t === 'number' && Number.isFinite(t)) return t;
    this.metrics.clockFaults++;
    return this.enteredAt;
  }

  /** Coerce a reason to <=48 code units without throwing or splitting a surrogate pair. */
  static sanitizeReason(reason) {
    if (reason == null || reason === '') return undefined;
    let s;
    try { s = typeof reason === 'string' ? reason : String(reason); } catch (_) { return '[unprintable]'; }
    if (s.length <= 48) return s;
    let end = 48;
    const c = s.charCodeAt(end - 1);
    if (c >= 0xd800 && c <= 0xdbff) end--;
    return s.slice(0, end);
  }

  /** Map raw session signals to a target state. Pure. */
  static deriveState(signals) {
    if (!signals || typeof signals !== 'object') return null;
    if (signals.error) return 'error';
    if (signals.bargeInLocked) return 'locked';
    if (signals.speechActive) return 'listening';
    if (signals.isBotSpeaking) return 'speaking';
    if (signals.awaitingResponse) return 'thinking';
    return 'idle';
  }

  /** Feed session signals; returns the emitted token or null if nothing changed. */
  update(signals) {
    this.metrics.signals++;
    const target = VoiceVisualStateTokens.deriveState(signals);
    if (!target) { this.metrics.rejectedInvalid++; return null; }
    return this.transition(target, signals && signals.reason);
  }

  /** Request a transition to a named state. Returns token or null. */
  transition(target, reason) {
    const t0 = process.hrtime.bigint();
    try {
      if (!Object.prototype.hasOwnProperty.call(STATES, target)) {
        this.metrics.rejectedInvalid++;
        return null;
      }
      if (target === this.state) {
        this.metrics.suppressedDuplicate++;
        return null;
      }
      if (!TRANSITIONS[this.state].includes(target)) {
        this.metrics.rejectedTransition++;
        return null;
      }
      const now = this._clock();
      if (!URGENT.has(target) && now - this.enteredAt < this.minDwellMs) {
        this.metrics.suppressedDwell++;
        return null;
      }
      const from = this.state;
      this.state = target;
      this.enteredAt = now;
      this.seq++;
      const token = { s: this.seq, t: STATES[target].code };
      this.history.push({ seq: this.seq, from, to: target, at: now, reason: VoiceVisualStateTokens.sanitizeReason(reason) });
      if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
      this.metrics.emitted++;
      return token;
    } finally {
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      if (ms > this.metrics.maxLatencyMs) this.metrics.maxLatencyMs = ms;
      if (ms > this.latencyBudgetMs) this.metrics.overBudget++;
    }
  }

  /** Compact wire form for the widget, e.g. "LS:7". */
  static encode(token) {
    return token ? token.t + ':' + token.s : '';
  }

  /** Resolve a wire code to render props (color/label) for the widget. */
  static decode(wire) {
    if (typeof wire !== 'string') return null;
    const m = /^([A-Z]{2}):(\d{1,9})$/.exec(wire);
    if (!m) return null;
    const name = Object.keys(STATES).find((k) => STATES[k].code === m[1]);
    if (!name) return null;
    return { state: name, seq: Number(m[2]), color: STATES[name].color, label: STATES[name].label };
  }

  snapshot() {
    return { state: this.state, code: STATES[this.state].code, seq: this.seq };
  }

  getMetrics() {
    return Object.assign({}, this.metrics, { state: this.state, historyLength: this.history.length });
  }
}

module.exports = { VoiceVisualStateTokens, VISUAL_STATES: STATES, VISUAL_TRANSITIONS: TRANSITIONS };
