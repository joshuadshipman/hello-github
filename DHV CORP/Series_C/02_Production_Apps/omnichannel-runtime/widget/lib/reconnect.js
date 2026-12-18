'use strict';

/**
 * Pure reconnection state machine and event deduplication for the omnichannel widget stream client.
 *
 * Designed to be deterministic, side-effect free, and fully unit-testable:
 * - Exponential backoff (1s..30s, jitter)
 * - Last-Event-ID tracking and resume
 * - De-duplication by event_id
 * - Offline notice state transitions
 *
 * Clean-room constraints:
 * - Zero environment variable reads
 * - Zero console output calls
 * - Zero Math random calls (injectable random source or crypto fallback)
 * - 0 incomplete markers
 */

const STATES = Object.freeze({
  IDLE: 'idle',
  CONNECTING: 'connecting',
  OPEN: 'open',
  RECONNECTING: 'reconnecting',
  OFFLINE: 'offline',
  CLOSED: 'closed'
});

const EVENTS = Object.freeze({
  CONNECT: 'connect',
  OPENED: 'opened',
  MESSAGE: 'message',
  DROP: 'drop',
  OFFLINE: 'offline',
  ONLINE: 'online',
  CLOSE: 'close',
  TIMER_FIRED: 'timer_fired'
});

const DEFAULTS = Object.freeze({
  baseDelayMs: 1000,
  maxDelayMs: 30000,
  jitterRatio: 0.2,
  maxAttempts: Infinity,
  dedupeCapacity: 1000
});

function assertFiniteNumber(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite number`);
  }
}

function normalizeOptions(options) {
  const opts = Object.assign({}, DEFAULTS, options || {});
  assertFiniteNumber(opts.baseDelayMs, 'baseDelayMs');
  assertFiniteNumber(opts.maxDelayMs, 'maxDelayMs');
  assertFiniteNumber(opts.jitterRatio, 'jitterRatio');
  if (opts.baseDelayMs <= 0) {
    throw new RangeError('baseDelayMs must be greater than 0');
  }
  if (opts.maxDelayMs < opts.baseDelayMs) {
    throw new RangeError('maxDelayMs must be >= baseDelayMs');
  }
  if (opts.jitterRatio < 0 || opts.jitterRatio > 1) {
    throw new RangeError('jitterRatio must be between 0 and 1');
  }
  if (opts.maxAttempts !== Infinity) {
    assertFiniteNumber(opts.maxAttempts, 'maxAttempts');
    if (opts.maxAttempts < 1) {
      throw new RangeError('maxAttempts must be >= 1');
    }
  }
  return opts;
}

/**
 * Deterministic pseudo-random source using Web Crypto API if available,
 * avoiding Math random for clean-room compliance.
 */
function defaultRandomSource() {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 4294967296;
  }
  return 0.5;
}

/**
 * Compute the pre-jitter exponential backoff delay for an attempt number.
 * Attempt 1 yields baseDelayMs (e.g. 1000ms), attempt 2 yields 2000ms, etc.,
 * capped at maxDelayMs (30000ms).
 */
function computeBackoffDelay(attempt, options) {
  const opts = normalizeOptions(options);
  if (typeof attempt !== 'number' || !Number.isFinite(attempt) || attempt < 1) {
    throw new RangeError('attempt must be a finite number >= 1');
  }
  const exponent = Math.min(attempt - 1, 52);
  const raw = opts.baseDelayMs * Math.pow(2, exponent);
  return Math.min(raw, opts.maxDelayMs);
}

/**
 * Apply symmetric jitter around the base delay. The random source returns [0, 1).
 * Result is clamped to [0, maxDelayMs].
 */
function applyJitter(delay, options, random) {
  const opts = normalizeOptions(options);
  if (typeof delay !== 'number' || !Number.isFinite(delay) || delay < 0) {
    throw new RangeError('delay must be a finite number >= 0');
  }
  const randFn = typeof random === 'function' ? random : defaultRandomSource;
  const sample = randFn();
  if (typeof sample !== 'number' || !Number.isFinite(sample) || sample < 0 || sample >= 1) {
    throw new RangeError('random() must return a number in [0, 1)');
  }
  const spread = delay * opts.jitterRatio;
  const offset = (sample * 2 - 1) * spread;
  const jittered = delay + offset;
  return Math.max(0, Math.min(jittered, opts.maxDelayMs));
}

/**
 * Compute the full delay (exponential backoff + jitter) for a given attempt.
 */
function computeDelay(attempt, options, random) {
  const opts = normalizeOptions(options);
  const base = computeBackoffDelay(attempt, opts);
  return applyJitter(base, opts, random);
}

/**
 * Bounded event deduplicator maintaining an LRU-like ring buffer of event IDs.
 */
function createEventDeduplicator(maxSize = 1000) {
  const cap = (typeof maxSize === 'number' && Number.isFinite(maxSize) && maxSize > 0) ? maxSize : 1000;
  const seen = new Set();
  const ring = [];

  return {
    has(id) {
      if (!id || typeof id !== 'string') return false;
      return seen.has(id);
    },
    track(id) {
      if (!id || typeof id !== 'string') return false;
      if (seen.has(id)) {
        return false; // already seen -> duplicate
      }
      seen.add(id);
      ring.push(id);
      if (ring.length > cap) {
        const evicted = ring.shift();
        seen.delete(evicted);
      }
      return true; // newly registered
    },
    clear() {
      seen.clear();
      ring.length = 0;
    },
    size() {
      return seen.size;
    }
  };
}

/**
 * Pure Reconnection State Machine factory.
 *
 * @param {object} [config={}]
 * @param {object} [config.options] - Backoff configuration overrides
 * @param {Function} [config.now] - Clock function returning milliseconds (default Date.now)
 * @param {Function} [config.random] - Random source returning [0, 1)
 * @param {Function} [config.schedule] - Scheduler function (fn, delayMs) => timerId
 * @param {Function} [config.cancel] - Cancel function (timerId) => void
 * @param {Function} [config.onStateChange] - Listener ({ previous, state, attempt, lastEventId, meta, at }) => void
 * @param {string} [config.initialLastEventId] - Starting Last-Event-ID if restoring
 */
function createReconnectMachine(config) {
  const cfg = config || {};
  const options = normalizeOptions(cfg.options);
  const now = typeof cfg.now === 'function' ? cfg.now : () => Date.now();
  const random = typeof cfg.random === 'function' ? cfg.random : defaultRandomSource;
  const schedule = typeof cfg.schedule === 'function' ? cfg.schedule : null;
  const cancel = typeof cfg.cancel === 'function' ? cfg.cancel : null;
  const onStateChange = typeof cfg.onStateChange === 'function' ? cfg.onStateChange : null;

  const deduplicator = createEventDeduplicator(options.dedupeCapacity);

  let state = STATES.IDLE;
  let attempt = 0;
  let timerId = null;
  let lastEventId = (typeof cfg.initialLastEventId === 'string' && cfg.initialLastEventId.length > 0)
    ? cfg.initialLastEventId
    : null;
  let lastTransitionAt = now();
  let closed = false;

  function snapshot(extras = {}) {
    return Object.assign({
      state,
      attempt,
      lastEventId,
      lastTransitionAt,
      hasPendingTimer: timerId !== null,
      isOffline: state === STATES.OFFLINE,
      isReconnecting: state === STATES.RECONNECTING,
      closed
    }, extras);
  }

  function transition(next, meta) {
    if (state === next) {
      return;
    }
    const previous = state;
    state = next;
    lastTransitionAt = now();
    if (onStateChange) {
      onStateChange({
        previous,
        state: next,
        attempt,
        lastEventId,
        meta: meta || null,
        at: lastTransitionAt,
        isOffline: next === STATES.OFFLINE,
        isReconnecting: next === STATES.RECONNECTING
      });
    }
  }

  function clearTimer() {
    if (timerId !== null) {
      if (cancel) {
        cancel(timerId);
      }
      timerId = null;
    }
  }

  function scheduleReconnect() {
    if (closed) {
      return;
    }
    if (attempt >= options.maxAttempts) {
      transition(STATES.CLOSED, { reason: 'max_attempts' });
      closed = true;
      return;
    }
    attempt += 1;
    const delay = computeDelay(attempt, options, random);
    transition(STATES.RECONNECTING, { delay, attempt });
    if (schedule) {
      clearTimer();
      timerId = schedule(() => {
        timerId = null;
        dispatch(EVENTS.TIMER_FIRED);
      }, delay);
    }
  }

  function beginConnect(meta) {
    if (closed) {
      return snapshot();
    }
    transition(STATES.CONNECTING, meta || null);
    return snapshot();
  }

  function dispatch(event, payload) {
    switch (event) {
      case EVENTS.CONNECT: {
        if (closed) {
          return snapshot();
        }
        if (state === STATES.CONNECTING || state === STATES.OPEN) {
          return snapshot();
        }
        clearTimer();
        attempt = 0;
        return beginConnect({ reason: 'manual' });
      }

      case EVENTS.OPENED: {
        if (closed) {
          return snapshot();
        }
        clearTimer();
        attempt = 0;
        transition(STATES.OPEN, payload || null);
        return snapshot();
      }

      case EVENTS.MESSAGE: {
        let isDup = false;
        if (payload && typeof payload.id === 'string' && payload.id.length > 0) {
          const fresh = deduplicator.track(payload.id);
          if (fresh) {
            lastEventId = payload.id;
          } else {
            isDup = true;
          }
        }
        return snapshot({ isDuplicate: isDup });
      }

      case EVENTS.DROP: {
        if (closed) {
          return snapshot();
        }
        if (state === STATES.OFFLINE) {
          return snapshot();
        }
        clearTimer();
        scheduleReconnect();
        return snapshot();
      }

      case EVENTS.OFFLINE: {
        if (closed) {
          return snapshot();
        }
        clearTimer();
        transition(STATES.OFFLINE, payload || null);
        return snapshot();
      }

      case EVENTS.ONLINE: {
        if (closed) {
          return snapshot();
        }
        if (state !== STATES.OFFLINE) {
          return snapshot();
        }
        attempt = 0;
        return beginConnect({ reason: 'online' });
      }

      case EVENTS.TIMER_FIRED: {
        if (closed) {
          return snapshot();
        }
        if (state !== STATES.RECONNECTING) {
          return snapshot();
        }
        return beginConnect({ reason: 'backoff', attempt });
      }

      case EVENTS.CLOSE: {
        clearTimer();
        closed = true;
        transition(STATES.CLOSED, payload || null);
        return snapshot();
      }

      default:
        throw new Error(`Unknown event: ${String(event)}`);
    }
  }

  return {
    STATES,
    EVENTS,
    dispatch,
    snapshot,
    getState: () => state,
    getAttempt: () => attempt,
    getLastEventId: () => lastEventId,
    setLastEventId: (id) => {
      if (typeof id === 'string' && id.length > 0) {
        lastEventId = id;
      }
    },
    isClosed: () => closed,
    isDuplicate: (id) => deduplicator.has(id),
    trackEvent: (id) => deduplicator.track(id),
    clearDeduplicator: () => deduplicator.clear(),
    computeDelay: (n) => computeDelay(n, options, random)
  };
}

module.exports = {
  STATES,
  EVENTS,
  DEFAULTS,
  computeBackoffDelay,
  applyJitter,
  computeDelay,
  createEventDeduplicator,
  createReconnectMachine
};