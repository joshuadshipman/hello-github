'use strict';

const { EventEmitter } = require('node:events');

/**
 * Deterministic scripted SttPort.
 *
 * `script` is an array of steps. Each step is scheduled relative to the previous one:
 *   { type: 'speechStart', delayMs? }
 *   { type: 'transcript', text: string, confidence?: number, delayMs? }
 *   { type: 'error', message: string, delayMs? }
 * `delayMs` defaults to `endpointMs`.
 *
 * The first write(buf) starts playback. Later writes only feed the audio clock and do not
 * change the script. end() cancels any pending steps and emits nothing further.
 *
 * Timers are injected so tests can drive them with mock timers; the defaults resolve
 * globalThis timers at call time so mocks installed after creation still apply.
 *
 * @param {{
 *   script?: Array<object>,
 *   endpointMs?: number,
 *   timers?: { setTimeout: Function, clearTimeout: Function }
 * }} [options]
 * @returns {import('./stt_port').SttPort}
 */
function createScriptedStt({ script = [], endpointMs = 300, timers } = {}) {
  const clock = timers || {
    setTimeout: (...args) => globalThis.setTimeout(...args),
    clearTimeout: (...args) => globalThis.clearTimeout(...args),
  };

  const port = new EventEmitter();
  let started = false;
  let ended = false;
  let pending = null;
  let index = 0;

  function scheduleNext() {
    if (ended || index >= script.length) {
      pending = null;
      return;
    }
    const step = script[index];
    const delay = Number.isFinite(step.delayMs) ? step.delayMs : endpointMs;
    pending = clock.setTimeout(() => {
      pending = null;
      if (ended) return;
      index += 1;
      emitStep(step);
      scheduleNext();
    }, delay);
  }

  function emitStep(step) {
    if (step.type === 'speechStart') {
      port.emit('speechStart');
    } else if (step.type === 'transcript') {
      port.emit('transcript', step.text, { confidence: step.confidence ?? 1 });
    } else if (step.type === 'error') {
      port.emit('error', new Error(step.message));
    }
  }

  port.write = function write(buf) {
    if (ended) throw new Error('write() after end()');
    if (!started) {
      started = true;
      scheduleNext();
    }
  };

  port.end = function end() {
    if (ended) return;
    ended = true;
    if (pending !== null) {
      clock.clearTimeout(pending);
      pending = null;
    }
  };

  return port;
}

module.exports = { createScriptedStt };
