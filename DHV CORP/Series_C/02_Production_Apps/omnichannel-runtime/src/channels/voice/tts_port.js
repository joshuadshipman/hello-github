'use strict';

/**
 * Text-to-speech port interface.
 *
 * A TtsPort synthesizes text to a raw 8 kHz mono mu-law audio buffer.
 *
 * Methods:
 *   synthesize(text, { locale, signal }) -> Promise<Buffer>
 *
 * @typedef {{
 *   synthesize: (text: string, options?: { locale?: string, signal?: AbortSignal }) => Promise<Buffer>
 * }} TtsPort
 */

/**
 * Throws TypeError unless `port` satisfies the TtsPort contract.
 *
 * @param {unknown} port
 * @returns {TtsPort}
 */
function assertTtsPort(port) {
  if (!port || (typeof port !== 'object' && typeof port !== 'function')) {
    throw new TypeError('TtsPort must be an object');
  }
  if (typeof port.synthesize !== 'function') {
    throw new TypeError('TtsPort must implement synthesize(text, { locale, signal })');
  }
  return port;
}

module.exports = { assertTtsPort };
