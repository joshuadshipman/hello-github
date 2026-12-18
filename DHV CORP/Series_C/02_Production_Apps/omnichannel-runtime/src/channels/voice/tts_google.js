'use strict';

const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Strips RIFF/WAVE header container and returns only the data chunk payload bytes.
 * If the buffer does not contain a RIFF/WAVE header, returns the buffer unchanged.
 *
 * @param {Buffer} buf
 * @returns {Buffer}
 */
function stripRiffContainer(buf) {
  if (!buf || buf.length < 12) return buf;

  // Check for RIFF....WAVE header
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WAVE') {
    let offset = 12;
    while (offset + 8 <= buf.length) {
      const chunkId = buf.toString('latin1', offset, offset + 4);
      const chunkSize = buf.readUInt32LE(offset + 4);
      offset += 8;
      if (chunkId === 'data') {
        return buf.subarray(offset, Math.min(buf.length, offset + chunkSize));
      }
      offset += chunkSize;
    }

    // Fallback: search for 'data' identifier
    const dataIdx = buf.indexOf(Buffer.from('data'));
    if (dataIdx !== -1 && dataIdx + 8 <= buf.length) {
      const chunkSize = buf.readUInt32LE(dataIdx + 4);
      return buf.subarray(dataIdx + 8, Math.min(buf.length, dataIdx + 8 + chunkSize));
    }
  }

  return buf;
}

/**
 * Creates a Google Cloud Text-to-Speech adapter with an injected client satisfying TtsPort.
 *
 * @param {Object} options
 * @param {{ synthesizeSpeech: Function }} options.ttsClient - Injected Google TTS client
 * @param {string} options.voiceName - Voice model name (e.g. 'es-US-Neural2-A')
 * @param {string} [options.languageCode='en-US'] - Default language code
 * @returns {import('./tts_port').TtsPort}
 */
function createGoogleTts({ ttsClient, voiceName, languageCode = 'en-US' } = {}) {
  if (!ttsClient || typeof ttsClient.synthesizeSpeech !== 'function') {
    throw new TypeError('ttsClient must implement synthesizeSpeech');
  }

  return {
    /**
     * Synthesizes text to an 8 kHz mu-law audio buffer.
     *
     * @param {string} text
     * @param {{ locale?: string, signal?: AbortSignal }} [options]
     * @returns {Promise<Buffer>}
     */
    async synthesize(text, options = {}) {
      const { locale, signal } = options;

      if (signal && signal.aborted) {
        throw new OmniError(ERROR_CODES.TIMEOUT, 'TTS request was aborted');
      }

      const activeLanguage = locale || languageCode;
      const request = {
        input: { text: String(text || '') },
        voice: {
          languageCode: activeLanguage,
          name: voiceName
        },
        audioConfig: {
          audioEncoding: 'MULAW',
          sampleRateHertz: 8000
        }
      };

      let response;
      try {
        response = await ttsClient.synthesizeSpeech(request, { signal });
      } catch (err) {
        if (err instanceof OmniError) {
          throw err;
        }
        if (err.name === 'AbortError' || (signal && signal.aborted)) {
          throw new OmniError(ERROR_CODES.TIMEOUT, 'TTS synthesis timed out', {
            originalError: err.message
          });
        }
        throw new OmniError(
          ERROR_CODES.PROVIDER_UNAVAILABLE,
          `Google TTS synthesis failed: ${err.message}`,
          { originalError: err.message, code: err.code }
        );
      }

      const resp = Array.isArray(response) ? response[0] : response;
      if (!resp || !resp.audioContent) {
        throw new OmniError(
          ERROR_CODES.PROVIDER_UNAVAILABLE,
          'Google TTS response missing audioContent'
        );
      }

      let audioBuf;
      if (Buffer.isBuffer(resp.audioContent)) {
        audioBuf = resp.audioContent;
      } else if (resp.audioContent instanceof Uint8Array) {
        audioBuf = Buffer.from(resp.audioContent);
      } else if (typeof resp.audioContent === 'string') {
        audioBuf = Buffer.from(resp.audioContent, 'base64');
      } else {
        throw new OmniError(
          ERROR_CODES.PROVIDER_UNAVAILABLE,
          'Unsupported audioContent type in Google TTS response'
        );
      }

      return stripRiffContainer(audioBuf);
    }
  };
}

module.exports = {
  createGoogleTts,
  stripRiffContainer
};
