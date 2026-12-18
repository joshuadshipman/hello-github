'use strict';

const { FRAME_BYTES, FRAME_MS, toFrames } = require('./audio');

/**
 * Creates a paced frame pump that sends 20 ms audio frames with drift correction.
 *
 * @param {Object} options
 * @param {(frame: Buffer) => void} options.send - Callback invoked for each 160-byte frame
 * @param {{ setTimeout: Function, clearTimeout: Function }} [options.timers] - Injected timers
 * @param {() => number} [options.now] - Injected clock returning millisecond timestamp
 * @returns {{
 *   play: (buf: Buffer) => Promise<{ completed: boolean }>,
 *   cancel: () => void,
 *   isPlaying: () => boolean
 * }}
 */
function createFramePump({ send, timers, now } = {}) {
  if (typeof send !== 'function') {
    throw new TypeError('send must be a function');
  }

  const clock = timers || {
    setTimeout: (...args) => globalThis.setTimeout(...args),
    clearTimeout: (...args) => globalThis.clearTimeout(...args)
  };
  const getTime = typeof now === 'function' ? now : () => Date.now();

  let playing = false;
  let timerId = null;
  let currentResolve = null;

  function cancel() {
    if (timerId !== null) {
      clock.clearTimeout(timerId);
      timerId = null;
    }
    if (playing) {
      playing = false;
      if (currentResolve) {
        const resolve = currentResolve;
        currentResolve = null;
        resolve({ completed: false });
      }
    }
  }

  function play(buf) {
    cancel();

    const frames = toFrames(buf);
    if (!frames || frames.length === 0) {
      return Promise.resolve({ completed: true });
    }

    return new Promise((resolve) => {
      playing = true;
      currentResolve = resolve;
      let idx = 0;
      let nextTime = getTime() + FRAME_MS;

      const tick = () => {
        timerId = null;
        if (!playing) return;

        if (idx >= frames.length) {
          playing = false;
          currentResolve = null;
          resolve({ completed: true });
          return;
        }

        send(frames[idx]);
        idx++;

        if (idx >= frames.length) {
          playing = false;
          currentResolve = null;
          resolve({ completed: true });
          return;
        }

        const currentTime = getTime();
        const drift = currentTime - nextTime;
        nextTime += FRAME_MS;
        const delay = Math.max(0, FRAME_MS - drift);
        timerId = clock.setTimeout(tick, delay);
      };

      timerId = clock.setTimeout(tick, FRAME_MS);
    });
  }

  return {
    play,
    cancel,
    isPlaying: () => playing
  };
}

module.exports = { createFramePump };
