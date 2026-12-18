'use strict';

const { OmniError } = require('../../errors/omni_error.js');

const DEFAULT_MODEL = 'sonic-3.5';
const DEFAULT_VERSION = '2026-03-01';
const DEFAULT_TIMEOUT_MS = 4000;
const CARTESIA_TTS_ENDPOINT = 'https://api.cartesia.ai/tts/bytes';

// Supported bilingual EN/ES surface (Pass 7). Locale variants collapse to
// their base tag so Jarvis/JEV routing can key off a fixed 2-value enum
// instead of parsing arbitrary BCP-47 strings.
const SUPPORTED_LANGUAGES = Object.freeze(['en', 'es']);

/**
 * Normalizes a caller-supplied language/locale tag (e.g. 'es-MX', 'en-US')
 * to the base language used in the Cartesia payload and telemetry signal.
 * Deterministic, non-LLM: pure string mapping, no inference.
 * @param {string} lang
 * @returns {'en'|'es'}
 */
function normalizeLanguage(lang) {
  if (typeof lang !== 'string' || lang.length === 0) {
    throw new TypeError('language must be a non-empty string');
  }
  const base = lang.split('-')[0].toLowerCase();
  if (!SUPPORTED_LANGUAGES.includes(base)) {
    throw new TypeError(`unsupported language: ${lang} (supported: ${SUPPORTED_LANGUAGES.join(', ')})`);
  }
  return base;
}

/**
 * Emits a deterministic, non-LLM telemetry signal for cross-module
 * consumers (Jarvis/JEV routing, dashboards). Never throws: a misbehaving
 * telemetry sink must not take down a live voice call.
 * @param {Function|undefined} onTelemetry
 * @param {object} event
 */
function emitTelemetry(onTelemetry, event) {
  if (typeof onTelemetry !== 'function') return;
  try {
    onTelemetry({ provider: 'cartesia', channel: 'voice_tts', ts: Date.now(), ...event });
  } catch (e) {
    // Telemetry sink failures are swallowed by design (see docstring above).
  }
}

/**
 * Creates a Cartesia TTS port adapter.
 *
 * @param {object} params
 * @param {string} params.apiKey
 * @param {string} params.voiceId
 * @param {string} [params.model]
 * @param {string} [params.version]
 * @param {Function} [params.fetchImpl]
 * @param {number} [params.timeoutMs]
 * @param {Function} [params.onTelemetry] - receives deterministic signal events
 * @returns {{ synthesize: (text: string, opts?: object) => Promise<Buffer> }}
 */
function createCartesiaTts({
  apiKey,
  voiceId,
  model = DEFAULT_MODEL,
  version = DEFAULT_VERSION,
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  onTelemetry,
} = {}) {
  if (!apiKey || typeof apiKey !== 'string') {
    throw new TypeError('apiKey is required');
  }
  if (!voiceId || typeof voiceId !== 'string') {
    throw new TypeError('voiceId is required');
  }
  if (typeof timeoutMs !== 'number' || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError('timeoutMs must be a positive finite number');
  }
  if (onTelemetry !== undefined && typeof onTelemetry !== 'function') {
    throw new TypeError('onTelemetry must be a function when provided');
  }

  return {
    async synthesize(text, opts = {}) {
      if (typeof text !== 'string') {
        throw new TypeError('text must be a string');
      }

      // Each call owns its own controller/timer/flags -- no shared mutable
      // state across concurrent synthesize() invocations, so high-concurrency
      // callers (barge-in storms, multi-call stress) stay isolated per-call.
      const lang = normalizeLanguage((opts && (opts.language || opts.locale)) || 'en');
      const startedAt = Date.now();
      emitTelemetry(onTelemetry, { event: 'synthesize_start', lang, textLength: text.length });

      const controller = new AbortController();
      let timedOut = false;
      let externallyAborted = false;

      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);

      if (opts.signal && typeof opts.signal.addEventListener === 'function') {
        // Caller-initiated cancellation (e.g. voice barge-in) must stay
        // distinguishable from a provider outage so upstream fallback/retry
        // logic (agent/fallback.js) does not mistake an interrupted turn for
        // a dead provider and burn a redundant synthesize call.
        opts.signal.addEventListener(
          'abort',
          () => {
            externallyAborted = true;
            controller.abort();
          },
          { once: true }
        );
      }

      try {
        const payload = {
          model_id: model,
          transcript: text,
          voice: { mode: 'id', id: voiceId },
          output_format: { container: 'raw', encoding: 'pcm_mulaw', sample_rate: 8000 },
          language: lang,
        };

        const res = await fetchImpl(CARTESIA_TTS_ENDPOINT, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Cartesia-Version': version,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        clearTimeout(timer);

        if (!res.ok) {
          throw new OmniError('PROVIDER_UNAVAILABLE', `Cartesia TTS HTTP ${res.status}`);
        }

        const arrayBuf = await res.arrayBuffer();
        const buf = Buffer.from(arrayBuf);
        emitTelemetry(onTelemetry, {
          event: 'synthesize_result',
          lang,
          ok: true,
          bytes: buf.length,
          durationMs: Date.now() - startedAt,
        });
        return buf;
      } catch (err) {
        clearTimeout(timer);

        if (timedOut) {
          const omniErr = new OmniError('TIMEOUT', 'Cartesia TTS request timed out');
          emitTelemetry(onTelemetry, {
            event: 'synthesize_result',
            lang,
            ok: false,
            code: omniErr.code,
            durationMs: Date.now() - startedAt,
          });
          throw omniErr;
        }

        if (externallyAborted) {
          emitTelemetry(onTelemetry, {
            event: 'synthesize_result',
            lang,
            ok: false,
            code: 'ABORTED',
            durationMs: Date.now() - startedAt,
          });
          throw err;
        }

        const omniErr = err instanceof OmniError
          ? err
          : new OmniError('PROVIDER_UNAVAILABLE', 'Cartesia TTS request failed');
        emitTelemetry(onTelemetry, {
          event: 'synthesize_result',
          lang,
          ok: false,
          code: omniErr.code,
          durationMs: Date.now() - startedAt,
        });
        throw omniErr;
      }
    },
  };
}

module.exports = { createCartesiaTts, normalizeLanguage, SUPPORTED_LANGUAGES };