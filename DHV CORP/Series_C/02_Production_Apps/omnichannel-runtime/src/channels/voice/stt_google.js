'use strict';

const { EventEmitter } = require('node:events');

/**
 * Google streaming speech-to-text adapter for the voice channel.
 * The speech client is injected: this module never requires a Google package,
 * so tests run offline against a fake client stream. Mirrors LiveSTT in
 * PA/FNOL_Voice_Bridge/pipeline.js.
 *
 * Implements the SttPort contract (EventEmitter with write(buf) and end()).
 *
 * Events emitted (matches the SttPort contract in ./stt_port.js):
 *   'speechStart' - first interim result of an utterance; no payload.
 *   'transcript'  - final result: (text, { confidence }).
 *   'error'       - stream error (stream is dropped and recreated on next write)
 *
 * Streams are created lazily: a write after an error or end opens a new stream.
 */
class GoogleStt extends EventEmitter {
  /**
   * @param {{
   *   speechClient: { streamingRecognize: Function },
   *   languageCode?: string
   * }} options
   */
  constructor({ speechClient, languageCode } = {}) {
    super();
    if (!speechClient || typeof speechClient.streamingRecognize !== 'function') {
      throw new Error('createGoogleStt: speechClient.streamingRecognize is required');
    }

    this._speechClient = speechClient;
    this._languageCode = languageCode;
    this._stream = null;
    this._inUtterance = false;
  }

  _buildConfigRequest() {
    const config = {
      encoding: 'MULAW',
      sampleRateHertz: 8000,
      model: 'phone_call',
      useEnhanced: true,
    };
    if (this._languageCode !== undefined) {
      config.languageCode = this._languageCode;
    }
    return {
      streamingConfig: {
        config,
        interimResults: true,
      },
    };
  }

  _handleData(current, data) {
    if (current !== this._stream) return; // ignore late events from a dropped stream
    const result = data && data.results && data.results[0];
    const alt = result && result.alternatives && result.alternatives[0];
    if (!alt) return;

    if (!result.isFinal) {
      if (!this._inUtterance) {
        this._inUtterance = true;
        this.emit('speechStart');
      }
      return;
    }

    this._inUtterance = false;
    this.emit('transcript', alt.transcript, { confidence: alt.confidence });
  }

  _handleDrop(current) {
    if (current !== this._stream) return;
    this._stream = null;
    this._inUtterance = false;
  }

  _openStream() {
    const current = this._speechClient.streamingRecognize();
    this._stream = current;
    this._inUtterance = false;

    current.on('data', (data) => this._handleData(current, data));
    current.on('error', (err) => {
      if (current === this._stream) {
        if (this.listenerCount('error') > 0) {
          this.emit('error', err);
        }
      }
      this._handleDrop(current);
    });
    current.on('end', () => this._handleDrop(current));

    current.write(this._buildConfigRequest());
    return current;
  }

  /**
   * Send one audio chunk (Buffer of MULAW 8 kHz audio), opening a stream if needed.
   * @param {Buffer | Uint8Array} audioChunk
   */
  write(audioChunk) {
    const current = this._stream || this._openStream();
    current.write({ audioContent: audioChunk });
  }

  /**
   * Close the current stream, if any. The next write opens a new one.
   */
  end() {
    const current = this._stream;
    if (!current) return;
    this._stream = null;
    this._inUtterance = false;
    current.end();
  }
}

/**
 * Factory creating a Google streaming STT port over an injected client.
 *
 * @param {{
 *   speechClient: { streamingRecognize: Function },
 *   languageCode?: string
 * }} options
 * @returns {GoogleStt}
 */
function createGoogleStt(options) {
  return new GoogleStt(options);
}

module.exports = { createGoogleStt, GoogleStt };
