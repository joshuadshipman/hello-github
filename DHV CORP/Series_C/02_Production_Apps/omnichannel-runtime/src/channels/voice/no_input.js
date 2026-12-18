'use strict';

/**
 * Creates a silence and no-input recovery monitor for the voice channel.
 *
 * Drives reprompt sequence on silence:
 * - arm(): arms timer after bot finishes speaking
 * - disarm(): cancels timer on caller input (speech onset or DTMF)
 * - First two expiries call onReprompt(n) (re-asking the current question)
 * - Third expiry calls onGiveUp() (offer callback/transfer, then terminate)
 *
 * Driven strictly by injected timers.
 *
 * @param {object} [options={}]
 * @param {{ setTimeout: Function, clearTimeout: Function }} [options.timers]
 * @param {(repromptCount: number) => void} [options.onReprompt]
 * @param {() => void} [options.onGiveUp]
 * @param {number} [options.silenceMs=7000]
 * @param {number} [options.maxReprompts=2]
 * @returns {{
 *   arm: () => void,
 *   disarm: () => void,
 *   reset: () => void,
 *   isArmed: () => boolean,
 *   getRepromptCount: () => number
 * }}
 */
function createNoInputMonitor({
  timers,
  onReprompt,
  onGiveUp,
  silenceMs = 7000,
  maxReprompts = 2,
} = {}) {
  const clock = timers || {
    setTimeout: (...args) => globalThis.setTimeout(...args),
    clearTimeout: (...args) => globalThis.clearTimeout(...args),
  };

  let timerId = null;
  let repromptCount = 0;
  let givenUp = false;

  function disarm() {
    if (timerId !== null) {
      clock.clearTimeout(timerId);
      timerId = null;
    }
  }

  function handleTimeout() {
    timerId = null;
    repromptCount += 1;

    if (repromptCount <= maxReprompts) {
      if (typeof onReprompt === 'function') {
        onReprompt(repromptCount);
      }
    } else {
      givenUp = true;
      if (typeof onGiveUp === 'function') {
        onGiveUp();
      }
    }
  }

  function arm() {
    if (givenUp) return;
    disarm();
    timerId = clock.setTimeout(handleTimeout, silenceMs);
  }

  function reset() {
    disarm();
    repromptCount = 0;
    givenUp = false;
  }

  return {
    arm,
    disarm,
    reset,
    isArmed: () => timerId !== null,
    getRepromptCount: () => repromptCount,
  };
}

module.exports = { createNoInputMonitor };
