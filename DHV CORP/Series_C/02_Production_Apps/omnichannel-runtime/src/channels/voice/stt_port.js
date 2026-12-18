'use strict';

const { EventEmitter } = require('node:events');

/**
 * Speech-to-text port.
 *
 * An SttPort is an EventEmitter that accepts audio and reports recognition results.
 *
 * Events:
 *   "speechStart"            - speech onset detected; no payload.
 *   "transcript" (text, {confidence}) - recognised text; confidence is a number in [0, 1].
 *   "error" (err)            - recognition failure.
 *
 * Methods:
 *   write(buf)  - push a chunk of audio (Buffer or Uint8Array).
 *   end()       - signal end of audio; no further writes are accepted.
 *
 * @typedef {EventEmitter & {
 *   write: (buf: Buffer | Uint8Array) => void,
 *   end: () => void
 * }} SttPort
 */

const DEFAULT_LATENCY_BUDGET_MS = 50;

/**
 * Throws unless `port` satisfies the SttPort contract. Returns the same instance on success.
 *
 * Property access on `port` is attacker-controllable (getters, Proxies); any throw while
 * probing the shape is treated as a contract violation rather than left to crash the caller.
 *
 * @param {unknown} port
 * @returns {SttPort}
 */
function assertSttPort(port) {
  if (!(port instanceof EventEmitter)) {
    throw new TypeError('SttPort must be an EventEmitter');
  }

  let writeFn;
  let endFn;
  let onFn;
  let emitFn;
  try {
    writeFn = port.write;
    endFn = port.end;
    onFn = port.on;
    emitFn = port.emit;
  } catch {
    throw new TypeError('SttPort property access must not throw');
  }

  if (typeof writeFn !== 'function') {
    throw new TypeError('SttPort must implement write(buf)');
  }
  if (typeof endFn !== 'function') {
    throw new TypeError('SttPort must implement end()');
  }
  if (typeof onFn !== 'function' || typeof emitFn !== 'function') {
    throw new TypeError('SttPort must implement EventEmitter#on and #emit');
  }
  return port;
}

/**
 * Wraps an SttPort so that:
 *   1. Synchronous throws from the underlying write()/end() never escape to the caller -
 *      they are isolated and re-emitted as "error" events, so a single malformed audio
 *      chunk cannot crash the host process (and with it, any concurrent Stripe/Gumroad/
 *      Twilio revenue-dispatch work sharing the same event loop).
 *   2. Any write()/end() call whose synchronous portion exceeds `budgetMs` emits a
 *      non-fatal "latencyBudgetExceeded" event with a deterministic, monotonic duration
 *      (measured via process.hrtime.bigint(), immune to wall-clock adjustments) instead of
 *      silently stalling the call-handling loop.
 *
 * The wrapper fails closed: it runs assertSttPort() first, so a non-conformant port never
 * reaches production dial/transcript flows.
 *
 * @param {unknown} port
 * @param {{ budgetMs?: number }} [options]
 * @returns {SttPort}
 */
function wrapSttPortWithLatencyGuard(port, options = {}) {
  const verified = assertSttPort(port);
  const budgetMs = Number.isFinite(options.budgetMs) && options.budgetMs > 0
    ? options.budgetMs
    : DEFAULT_LATENCY_BUDGET_MS;

  function guard(methodName, fn, args) {
    const startedAt = process.hrtime.bigint();
    try {
      return fn.apply(verified, args);
    } catch (err) {
      verified.emit('error', err instanceof Error ? err : new Error(String(err)));
      return undefined;
    } finally {
      const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      if (elapsedMs > budgetMs) {
        verified.emit('latencyBudgetExceeded', {
          method: methodName,
          elapsedMs,
          budgetMs
        });
      }
    }
  }

  const originalWrite = verified.write;
  const originalEnd = verified.end;

  verified.write = function guardedWrite(...args) {
    return guard('write', originalWrite, args);
  };
  verified.end = function guardedEnd(...args) {
    return guard('end', originalEnd, args);
  };

  return verified;
}

module.exports = { assertSttPort, wrapSttPortWithLatencyGuard, DEFAULT_LATENCY_BUDGET_MS };
