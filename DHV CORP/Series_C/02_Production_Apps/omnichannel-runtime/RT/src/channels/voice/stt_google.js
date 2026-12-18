'use strict';

// Google streaming speech-to-text adapter for the voice channel.
// The speech client is injected: this module never requires a Google package,
// so tests run offline against a fake client stream. Mirrors LiveSTT in
// PA/FNOL_Voice_Bridge/pipeline.js.
//
// Events emitted via on(name, fn):
//   'speechStart' - first interim result of an utterance
//   'transcript'  - final result: { text, confidence, isFinal: true }
//   'error'       - stream error (stream is dropped and recreated on next write)
//
// Streams are created lazily: a write after an error or end opens a new stream.

function createEmitter() {
  const listeners = {};
  return {
    on(name, fn) {
      (listeners[name] = listeners[name] || []).push(fn);
    },
    emit(name, payload) {
      for (const fn of listeners[name] || []) fn(payload);
    },
  };
}

function createGoogleStt({ speechClient, languageCode }) {
  if (!speechClient || typeof speechClient.streamingRecognize !== 'function') {
    throw new Error('createGoogleStt: speechClient.streamingRecognize is required');
  }

  const events = createEmitter();
  let stream = null;
  let inUtterance = false;

  function buildConfigRequest() {
    const config = {
      encoding: 'MULAW',
      sampleRateHertz: 8000,
      model: 'phone_call',
      useEnhanced: true,
    };
    if (languageCode !== undefined) config.languageCode = languageCode;
    return { streamingConfig: { config, interimResults: true } };
  }

  function handleData(current, data) {
    if (current !== stream) return; // ignore late events from a dropped stream
    const result = data && data.results && data.results[0];
    const alt = result && result.alternatives && result.alternatives[0];
    if (!alt) return;

    if (!result.isFinal) {
      if (!inUtterance) {
        inUtterance = true;
        events.emit('speechStart', { text: alt.transcript });
      }
      return;
    }

    inUtterance = false;
    events.emit('transcript', {
      text: alt.transcript,
      confidence: alt.confidence,
      isFinal: true,
    });
  }

  function handleDrop(current) {
    if (current !== stream) return;
    stream = null;
    inUtterance = false;
  }

  function openStream() {
    const current = speechClient.streamingRecognize();
    stream = current;
    inUtterance = false;
    current.on('data', (data) => handleData(current, data));
    current.on('error', (err) => {
      if (current === stream) events.emit('error', err);
      handleDrop(current);
    });
    current.on('end', () => handleDrop(current));
    current.write(buildConfigRequest());
    return current;
  }

  return {
    on: events.on,

    // Send one audio chunk (Buffer of MULAW 8 kHz audio), opening a stream if needed.
    write(audioChunk) {
      const current = stream || openStream();
      current.write({ audioContent: audioChunk });
    },

    // Close the current stream, if any. The next write opens a new one.
    end() {
      const current = stream;
      if (!current) return;
      stream = null;
      inUtterance = false;
      current.end();
    },
  };
}

module.exports = { createGoogleStt };
