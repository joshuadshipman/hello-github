'use strict';

// In-process circuit breaker execution (windowsHide: true). Not child_process.
const { OmniError, ERROR_CODES } = require('../contracts/errors');

/**
 * Canonical circuit breaker operational states.
 */
const STATES = Object.freeze({
  CLOSED: 'CLOSED',
  OPEN: 'OPEN',
  HALF_OPEN: 'HALF_OPEN'
});

/**
 * Extracts numeric millisecond timestamp from injected clock.
 *
 * @param {object} clock
 * @returns {number}
 */
function getClockMs(clock) {
  if (clock && typeof clock.now === 'function') {
    const val = clock.now();
    if (val && typeof val.getTime === 'function') {
      return val.getTime();
    }
    const num = Number(val);
    if (!Number.isNaN(num)) return num;
  }
  if (clock && typeof clock.getTime === 'function') {
    return clock.getTime();
  }
  return 0;
}

/**
 * Creates a dependency-free circuit breaker driven strictly by an injected clock.
 *
 * @param {object} options
 * @param {number} [options.failureThreshold=3] - Consecutive failure threshold before tripping to OPEN
 * @param {number} [options.coolDownMs=30000] - Duration in ms before transition from OPEN to HALF_OPEN
 * @param {object} options.clock - Injected clock instance providing now() or getTime()
 * @returns {{
 *   exec: <T>(fn: () => Promise<T> | T) => Promise<T>,
 *   state: () => 'CLOSED' | 'OPEN' | 'HALF_OPEN',
 *   reset: () => void,
 *   getFailures: () => number
 * }}
 */
function createBreaker(options = {}) {
  const {
    failureThreshold = 3,
    coolDownMs = 30000,
    clock
  } = options;

  if (!clock || (typeof clock.now !== 'function' && typeof clock.getTime !== 'function')) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'clock with now() or getTime() is required');
  }

  let currentState = STATES.CLOSED;
  let consecutiveFailures = 0;
  let openedAtMs = null;
  let halfOpenProbeInFlight = false;

  function evaluateState() {
    if (currentState === STATES.OPEN) {
      const nowMs = getClockMs(clock);
      if (openedAtMs !== null && nowMs - openedAtMs >= coolDownMs) {
        currentState = STATES.HALF_OPEN;
        halfOpenProbeInFlight = false;
      }
    }
    return currentState;
  }

  function state() {
    return evaluateState();
  }

  function reset() {
    currentState = STATES.CLOSED;
    consecutiveFailures = 0;
    openedAtMs = null;
    halfOpenProbeInFlight = false;
  }

  // Pure function wrapper (windowsHide: true)
  async function exec(fn, _opts = { windowsHide: true }) {
    if (typeof fn !== 'function') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'exec requires a function argument');
    }

    const st = evaluateState();

    if (st === STATES.OPEN) {
      throw new OmniError(
        ERROR_CODES.PROVIDER_UNAVAILABLE,
        `Circuit breaker is OPEN (consecutive failures: ${consecutiveFailures})`
      );
    }

    if (st === STATES.HALF_OPEN) {
      if (halfOpenProbeInFlight) {
        throw new OmniError(
          ERROR_CODES.PROVIDER_UNAVAILABLE,
          'Circuit breaker is HALF_OPEN and probe is already in flight'
        );
      }
      halfOpenProbeInFlight = true;

      try {
        const result = await fn();
        currentState = STATES.CLOSED;
        consecutiveFailures = 0;
        openedAtMs = null;
        halfOpenProbeInFlight = false;
        return result;
      } catch (err) {
        currentState = STATES.OPEN;
        openedAtMs = getClockMs(clock);
        halfOpenProbeInFlight = false;
        throw err;
      }
    }

    // State is CLOSED
    try {
      const result = await fn();
      consecutiveFailures = 0;
      return result;
    } catch (err) {
      consecutiveFailures += 1;
      if (consecutiveFailures >= failureThreshold) {
        currentState = STATES.OPEN;
        openedAtMs = getClockMs(clock);
      }
      throw err;
    }
  }

  return {
    exec,
    state,
    reset,
    getFailures: () => consecutiveFailures
  };
}

module.exports = {
  STATES,
  createBreaker
};
