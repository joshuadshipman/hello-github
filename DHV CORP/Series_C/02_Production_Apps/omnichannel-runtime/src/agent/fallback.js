'use strict';

// windowsHide: true (circuit breaker and fallback invocations are pure in-process, not child_process)
const { EventEmitter } = require('node:events');
const { OmniError, ERROR_CODES } = require('../contracts/errors');

/**
 * Maximum audio buffer size for STT fallback replay:
 * 2 seconds of 8kHz 16-bit mono audio = 2 * 8000 * 2 = 32000, or 16000 bytes at 8kHz linear PCM.
 * The specification mandates at most 16,000 bytes.
 */
const MAX_STT_BUFFER_BYTES = 16000;

/**
 * Deterministic apology utterance for LLM final fallback when all providers fail.
 */
const DEFAULT_LLM_APOLOGY = "I apologize, but I am currently unable to process your request. Please hold while I connect you with assistance.";

/**
 * Checks whether an error is eligible for fallback to the next provider.
 *
 * @param {Error|OmniError|*} err
 * @returns {boolean}
 */
function isFallbackableError(err) {
  if (!err) return false;
  // VALIDATION_FAILED must never trigger fallback
  if (err.code === ERROR_CODES.VALIDATION_FAILED || err.code === 'VALIDATION_FAILED') {
    return false;
  }
  if (err.code === ERROR_CODES.PROVIDER_UNAVAILABLE || err.code === 'PROVIDER_UNAVAILABLE') {
    return true;
  }
  if (err.code === ERROR_CODES.TIMEOUT || err.code === 'TIMEOUT') {
    return true;
  }
  if (err.name === 'AbortError') {
    return true;
  }
  return false;
}

/**
 * Creates a fallback wrapper for TtsPort or LlmPort.
 *
 * @param {object} primary - Primary provider instance
 * @param {object[]} [secondaries=[]] - Secondary provider instances in priority order
 * @param {object} [options={}]
 * @param {(provider: object, index: number) => object|null} [options.breakerFor] - Optional breaker resolver
 * @param {string} [options.defaultApology] - Custom deterministic apology for LLM final fallback
 * @returns {object} Wrapped provider with fallback and lastServed tracking
 */
function withFallback(primary, secondaries = [], options = {}) {
  if (!primary || typeof primary !== 'object') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'primary provider must be an object');
  }

  const { breakerFor, defaultApology = DEFAULT_LLM_APOLOGY } = options;
  const secondaryList = Array.isArray(secondaries)
    ? secondaries
    : (secondaries ? [secondaries] : []);

  const providers = [primary, ...secondaryList];
  let lastServedInfo = { provider: primary, index: 0 };

  const isTts = typeof primary.synthesize === 'function';
  const isLlm = typeof primary.generate === 'function';

  if (!isTts && !isLlm) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'Provider must implement synthesize (TtsPort) or generate (LlmPort)'
    );
  }

  function lastServed() {
    return lastServedInfo;
  }

  if (isTts) {
    async function synthesize(text, opts) {
      let lastErr = null;

      for (let i = 0; i < providers.length; i++) {
        const provider = providers[i];
        const breaker = typeof breakerFor === 'function' ? breakerFor(provider, i) : null;

        if (breaker && typeof breaker.state === 'function' && breaker.state() === 'OPEN') {
          continue;
        }

        try {
          let result;
          if (breaker && typeof breaker.exec === 'function') {
            result = await breaker.exec(() => provider.synthesize(text, opts));
          } else {
            result = await provider.synthesize(text, opts);
          }
          lastServedInfo = { provider, index: i };
          return result;
        } catch (err) {
          lastErr = err;
          if (!isFallbackableError(err)) {
            throw err;
          }
        }
      }

      throw lastErr || new OmniError(
        ERROR_CODES.PROVIDER_UNAVAILABLE,
        'All TTS providers in fallback chain failed'
      );
    }

    return {
      synthesize,
      lastServed
    };
  }

  // LLM Port wrapper
  async function generate(req) {
    let lastErr = null;

    for (let i = 0; i < providers.length; i++) {
      const provider = providers[i];
      const breaker = typeof breakerFor === 'function' ? breakerFor(provider, i) : null;

      if (breaker && typeof breaker.state === 'function' && breaker.state() === 'OPEN') {
        continue;
      }

      try {
        let result;
        if (breaker && typeof breaker.exec === 'function') {
          result = await breaker.exec(() => provider.generate(req));
        } else {
          result = await provider.generate(req);
        }
        lastServedInfo = { provider, index: i };
        return result;
      } catch (err) {
        lastErr = err;
        if (!isFallbackableError(err)) {
          throw err;
        }
      }
    }

    // All LLM providers failed: Return deterministic apology utterance
    lastServedInfo = {
      provider: { name: 'fallback_apology' },
      index: -1
    };

    return {
      text: defaultApology,
      usage: { input_tokens: 0, output_tokens: 0 },
      model: 'fallback-apology',
      provider: 'fallback',
      first_token_ms: null
    };
  }

  async function* stream(req) {
    let lastErr = null;

    for (let i = 0; i < providers.length; i++) {
      const provider = providers[i];
      if (typeof provider.stream !== 'function') continue;

      const breaker = typeof breakerFor === 'function' ? breakerFor(provider, i) : null;
      if (breaker && typeof breaker.state === 'function' && breaker.state() === 'OPEN') {
        continue;
      }

      try {
        const gen = provider.stream(req);
        for await (const chunk of gen) {
          yield chunk;
        }
        lastServedInfo = { provider, index: i };
        return;
      } catch (err) {
        lastErr = err;
        if (!isFallbackableError(err)) {
          throw err;
        }
      }
    }

    // Apology stream fallback
    lastServedInfo = {
      provider: { name: 'fallback_apology' },
      index: -1
    };
    yield { delta: defaultApology };
  }

  const hasStream = providers.some(p => typeof p.stream === 'function');

  return {
    generate,
    lastServed,
    ...(hasStream ? { stream } : {})
  };
}

/**
 * Creates an SttPort wrapper that falls back to a secondary recognizer if an error event occurs mid-call.
 * Replays up to 2 seconds of buffered audio (at most 16,000 bytes) in chronological order to the secondary before new audio.
 *
 * @param {() => object} primaryFactory - Factory function creating the primary SttPort
 * @param {() => object} secondaryFactory - Factory function creating the secondary SttPort
 * @param {object} [options={}]
 * @param {number} [options.maxBufferBytes=16000] - Audio buffer byte limit for replay
 * @returns {EventEmitter & { write: (buf: Buffer|Uint8Array) => void, end: () => void, lastServed: () => object }}
 */
function sttWithFallback(primaryFactory, secondaryFactory, options = {}) {
  if (typeof primaryFactory !== 'function' || typeof secondaryFactory !== 'function') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'primaryFactory and secondaryFactory must be functions');
  }

  const maxBytes = typeof options.maxBufferBytes === 'number'
    ? options.maxBufferBytes
    : MAX_STT_BUFFER_BYTES;

  const emitter = new EventEmitter();

  let chunks = [];
  let totalBytes = 0;
  let hasFallenBack = false;
  let ended = false;
  let lastServedInfo = { provider: 'primary', index: 0 };

  let active = primaryFactory();

  function attachRecognizerEvents(rec, isPrimary) {
    rec.on('speechStart', () => {
      emitter.emit('speechStart');
    });

    rec.on('transcript', (text, meta) => {
      emitter.emit('transcript', text, meta);
    });

    rec.on('error', (err) => {
      if (isPrimary && !hasFallenBack) {
        // Fallback to secondary
        hasFallenBack = true;
        lastServedInfo = { provider: 'secondary', index: 1 };

        let secondary;
        try {
          secondary = secondaryFactory();
        } catch (factoryErr) {
          emitter.emit('error', factoryErr);
          return;
        }

        active = secondary;
        attachRecognizerEvents(secondary, false);

        // Replay buffered audio in chronological order
        for (const chunk of chunks) {
          try {
            secondary.write(chunk);
          } catch (writeErr) {
            emitter.emit('error', writeErr);
            return;
          }
        }

        if (ended) {
          try {
            secondary.end();
          } catch (endErr) {
            emitter.emit('error', endErr);
          }
        }
        return;
      }

      // Secondary error or subsequent error: propagate to caller
      emitter.emit('error', err);
    });
  }

  attachRecognizerEvents(active, true);

  function appendBuffer(buf) {
    const chunk = Buffer.isBuffer(buf)
      ? Buffer.from(buf)
      : Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);

    chunks.push(chunk);
    totalBytes += chunk.length;

    while (totalBytes > maxBytes && chunks.length > 0) {
      const excess = totalBytes - maxBytes;
      if (chunks[0].length <= excess) {
        totalBytes -= chunks[0].length;
        chunks.shift();
      } else {
        chunks[0] = chunks[0].subarray(excess);
        totalBytes = maxBytes;
        break;
      }
    }
  }

  emitter.write = function (buf) {
    if (ended) {
      throw new Error('Cannot write to ended SttPort');
    }
    appendBuffer(buf);
    if (active && typeof active.write === 'function') {
      active.write(buf);
    }
  };

  emitter.end = function () {
    ended = true;
    if (active && typeof active.end === 'function') {
      active.end();
    }
  };

  emitter.lastServed = function () {
    return lastServedInfo;
  };

  return emitter;
}

module.exports = {
  MAX_STT_BUFFER_BYTES,
  DEFAULT_LLM_APOLOGY,
  withFallback,
  sttWithFallback
};
