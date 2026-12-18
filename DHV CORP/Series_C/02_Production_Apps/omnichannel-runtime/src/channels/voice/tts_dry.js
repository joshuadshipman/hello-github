'use strict';

const { FRAME_BYTES, FRAME_MS, SILENCE_BYTE } = require('./audio');

/**
 * Creates a deterministic DRY TTS double for testing.
 * Synthesizes silence proportional to word count (220 ms per word)
 * and records all synthesized texts in an audit log.
 *
 * @param {Object} [options]
 * @param {number} [options.msPerWord=220] - Milliseconds of audio per word
 * @param {number} [options.maxMs=6000] - Cap on generated silence duration
 * @returns {import('./tts_port').TtsPort & {
 *   records: Array<{ text: string, locale: string, timestamp: number, bytes: number }>,
 *   texts: Array<string>,
 *   calls: Array<{ text: string, options: any }>,
 *   clear: () => void
 * }}
 */
function createDryTts({ msPerWord = 220, maxMs = 6000 } = {}) {
  const records = [];
  const texts = [];
  const calls = [];

  return {
    records,
    texts,
    calls,

    clear() {
      records.length = 0;
      texts.length = 0;
      calls.length = 0;
    },

    /**
     * Synthesizes text to a buffer of mu-law silence (0xff) proportional to word count.
     *
     * @param {string} text - Text to synthesize
     * @param {{ locale?: string, signal?: AbortSignal }} [options]
     * @returns {Promise<Buffer>}
     */
    async synthesize(text, options = {}) {
      const { locale = 'en', signal } = options;

      if (signal && signal.aborted) {
        throw new Error('Synthesis aborted');
      }

      const str = String(text || '');
      const words = Math.max(1, str.trim().split(/\s+/).filter(Boolean).length);
      const ms = Math.min(maxMs, words * msPerWord);
      const frames = Math.max(1, Math.round(ms / FRAME_MS));
      const buf = Buffer.alloc(frames * FRAME_BYTES, SILENCE_BYTE);

      const record = {
        text: str,
        locale: String(locale),
        timestamp: Date.now(),
        bytes: buf.length
      };

      records.push(record);
      texts.push(str);
      calls.push({ text: str, options: { ...options } });

      return buf;
    }
  };
}

module.exports = { createDryTts };
