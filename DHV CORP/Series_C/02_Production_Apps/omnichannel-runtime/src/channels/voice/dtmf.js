'use strict';

/**
 * Creates a DTMF capture controller and keypad collector.
 *
 * Captures telephony keypad signals, records dtmf.received events with
 * sequential idempotency keys, and provides collect() for buffered multi-digit capture.
 *
 * @param {Object} options
 * @param {Object} [options.session] - Telephony session emitting or calling dtmf
 * @param {{ append: Function }|Array} [options.events] - Event log or array
 * @param {{ setTimeout: Function, clearTimeout: Function }} [options.timers] - Injected timers
 * @param {string} [options.baseKey='dtmf'] - Prefix for idempotency keys
 * @returns {{
 *   collect: (options?: { maxDigits?: number, terminator?: string|null, timeoutMs?: number, signal?: AbortSignal }) => Promise<string|null>,
 *   handleDigit: (digit: string) => void,
 *   getCounter: () => number,
 *   cleanup: () => void
 * }}
 */
function createDtmfCollector({ session, events, timers, baseKey = 'dtmf' } = {}) {
  const clock = timers || {
    setTimeout: (...args) => globalThis.setTimeout(...args),
    clearTimeout: (...args) => globalThis.clearTimeout(...args)
  };

  let counter = 0;
  let activeCollection = null;

  function appendEvent(char) {
    counter += 1;
    const key = `${baseKey}:${counter}`;
    const event = {
      type: 'dtmf.received',
      payload: { digits: char, digit: char },
      idempotency_key: key,
      idempotencyKey: key
    };

    if (events) {
      if (typeof events.append === 'function') {
        events.append(event);
      } else if (Array.isArray(events)) {
        events.push(event);
      }
    }
  }

  function handleDigit(digit) {
    if (digit === null || digit === undefined) return;
    const str = String(digit);
    if (str.length === 0) return;

    for (const char of str) {
      appendEvent(char);

      if (activeCollection) {
        const { terminator, maxDigits, resolve, timerId } = activeCollection;

        if (terminator && char === terminator) {
          if (timerId) clock.clearTimeout(timerId);
          const result = activeCollection.digits;
          activeCollection = null;
          resolve(result);
          continue;
        }

        activeCollection.digits += char;

        if (typeof maxDigits === 'number' && maxDigits > 0 && activeCollection.digits.length >= maxDigits) {
          if (timerId) clock.clearTimeout(timerId);
          const result = activeCollection.digits;
          activeCollection = null;
          resolve(result);
        }
      }
    }
  }

  let cleanupSession = null;
  if (session) {
    if (typeof session.on === 'function') {
      session.on('dtmf', handleDigit);
      cleanupSession = () => {
        if (typeof session.removeListener === 'function') {
          session.removeListener('dtmf', handleDigit);
        } else if (typeof session.off === 'function') {
          session.off('dtmf', handleDigit);
        }
      };
    } else if (typeof session.addListener === 'function') {
      session.addListener('dtmf', handleDigit);
      cleanupSession = () => {
        if (typeof session.removeListener === 'function') {
          session.removeListener('dtmf', handleDigit);
        }
      };
    }

    if (typeof session.dtmf === 'function') {
      const orig = session.dtmf.bind(session);
      session.dtmf = function(d) {
        handleDigit(d);
        return orig(d);
      };
    } else {
      session.dtmf = handleDigit;
    }
  }

  function collect({ maxDigits, terminator = '#', timeoutMs, signal } = {}) {
    if (activeCollection) {
      if (activeCollection.timerId) clock.clearTimeout(activeCollection.timerId);
      activeCollection.resolve(null);
      activeCollection = null;
    }

    return new Promise((resolve) => {
      let timerId = null;

      if (typeof timeoutMs === 'number' && timeoutMs >= 0) {
        timerId = clock.setTimeout(() => {
          if (activeCollection && activeCollection.resolve === resolve) {
            const result = activeCollection.digits.length > 0 ? activeCollection.digits : null;
            activeCollection = null;
            resolve(result);
          }
        }, timeoutMs);
      }

      if (signal) {
        if (signal.aborted) {
          if (timerId) clock.clearTimeout(timerId);
          resolve(null);
          return;
        }
        signal.addEventListener('abort', () => {
          if (activeCollection && activeCollection.resolve === resolve) {
            if (activeCollection.timerId) clock.clearTimeout(activeCollection.timerId);
            activeCollection = null;
            resolve(null);
          }
        }, { once: true });
      }

      activeCollection = {
        digits: '',
        maxDigits,
        terminator,
        timerId,
        resolve
      };
    });
  }

  function cleanup() {
    if (activeCollection) {
      if (activeCollection.timerId) clock.clearTimeout(activeCollection.timerId);
      activeCollection.resolve(null);
      activeCollection = null;
    }
    if (cleanupSession) {
      cleanupSession();
      cleanupSession = null;
    }
  }

  return {
    collect,
    handleDigit,
    onDtmf: handleDigit,
    getCounter: () => counter,
    cleanup
  };
}

module.exports = {
  createDtmfCollector
};
