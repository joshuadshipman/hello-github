'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

const { createGoogleStt } = require('../../../RT/src/channels/voice/stt_google.js');

// Fake of the duplex stream returned by speechClient.streamingRecognize().
function makeFakeStream(recorded) {
  const stream = new EventEmitter();
  stream.write = (msg) => {
    recorded.push(msg);
    return true;
  };
  stream.end = () => stream.emit('end');
  return stream;
}

function makeFakeClient() {
  const streams = [];
  const written = [];
  const speechClient = {
    streamingRecognize() {
      const recorded = [];
      const stream = makeFakeStream(recorded);
      streams.push({ stream, recorded });
      return stream;
    },
  };
  return { speechClient, streams, written };
}

const interim = (text) => ({
  results: [{ isFinal: false, alternatives: [{ transcript: text, confidence: 0 }] }],
});
const final = (text, confidence) => ({
  results: [{ isFinal: true, alternatives: [{ transcript: text, confidence }] }],
});

test('first write opens a stream with the MULAW phone_call enhanced config', () => {
  const { speechClient, streams } = makeFakeClient();
  const stt = createGoogleStt({ speechClient, languageCode: 'es-US' });
  const chunk = Buffer.from([1, 2, 3]);
  stt.write(chunk);

  assert.equal(streams.length, 1);
  assert.deepStrictEqual(streams[0].recorded, [
    {
      streamingConfig: {
        config: {
          encoding: 'MULAW',
          sampleRateHertz: 8000,
          model: 'phone_call',
          useEnhanced: true,
          languageCode: 'es-US',
        },
        interimResults: true,
      },
    },
    { audioContent: chunk },
  ]);
});

test('first interim emits speechStart once; final emits transcript with confidence', () => {
  const { speechClient, streams } = makeFakeClient();
  const stt = createGoogleStt({ speechClient, languageCode: 'es-US' });
  const starts = [];
  const transcripts = [];
  stt.on('speechStart', (e) => starts.push(e));
  stt.on('transcript', (e) => transcripts.push(e));

  stt.write(Buffer.from([0]));
  const s = streams[0].stream;
  s.emit('data', interim('hola'));
  s.emit('data', interim('hola que'));
  assert.equal(starts.length, 1);
  assert.equal(transcripts.length, 0);

  s.emit('data', final('hola que tal', 0.93));
  assert.deepStrictEqual(transcripts, [
    { text: 'hola que tal', confidence: 0.93, isFinal: true },
  ]);

  // Next utterance starts a fresh speechStart.
  s.emit('data', interim('otra'));
  assert.equal(starts.length, 2);
});

test('after a stream error a later write creates a second stream', () => {
  const { speechClient, streams } = makeFakeClient();
  const stt = createGoogleStt({ speechClient, languageCode: 'es-US' });
  const errors = [];
  stt.on('error', (e) => errors.push(e));

  stt.write(Buffer.from([0]));
  assert.equal(streams.length, 1);

  streams[0].stream.emit('error', new Error('UNAVAILABLE'));
  assert.equal(errors.length, 1);
  assert.equal(streams.length, 1, 'error alone does not open a stream');

  stt.write(Buffer.from([9]));
  assert.equal(streams.length, 2, 'later write creates a second stream');
  assert.deepStrictEqual(streams[1].recorded[0].streamingConfig.config.languageCode, 'es-US');
  assert.deepStrictEqual(streams[1].recorded[1], { audioContent: Buffer.from([9]) });
});

test('after a stream end a later write creates a new stream', () => {
  const { speechClient, streams } = makeFakeClient();
  const stt = createGoogleStt({ speechClient });

  stt.write(Buffer.from([0]));
  streams[0].stream.emit('end');
  stt.write(Buffer.from([1]));
  assert.equal(streams.length, 2);
  assert.equal(
    Object.prototype.hasOwnProperty.call(streams[1].recorded[0].streamingConfig.config, 'languageCode'),
    false,
    'languageCode omitted when not provided',
  );
});

test('events from a dropped stream are ignored', () => {
  const { speechClient, streams } = makeFakeClient();
  const stt = createGoogleStt({ speechClient, languageCode: 'es-US' });
  const transcripts = [];
  stt.on('transcript', (e) => transcripts.push(e));

  stt.write(Buffer.from([0]));
  const old = streams[0].stream;
  old.emit('error', new Error('boom'));
  stt.write(Buffer.from([1]));
  old.emit('data', final('stale', 0.5));
  assert.deepStrictEqual(transcripts, []);
});

test('constructor rejects a client without streamingRecognize', () => {
  assert.throws(() => createGoogleStt({ speechClient: {} }), /streamingRecognize is required/);
});
