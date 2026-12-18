'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { VoiceAdapter } = require('../../../src/channels/voice/voice_adapter');

function makeFakeSttFactory() {
  const calls = [];
  const instances = [];
  const factory = (opts) => {
    calls.push(opts);
    const instance = {
      opts,
      frames: [],
      ended: 0,
      write(frame) {
        this.frames.push(frame);
      },
      end() {
        this.ended += 1;
      },
    };
    instances.push(instance);
    return instance;
  };
  factory.calls = calls;
  factory.instances = instances;
  return factory;
}

function makeFakeTtsFactory() {
  const calls = [];
  const instances = [];
  const factory = (opts) => {
    calls.push(opts);
    const instance = {
      opts,
      synthesized: [],
      ended: 0,
      synthesize(text) {
        this.synthesized.push(text);
        return { text, locale: opts.locale, voiceId: opts.voiceId };
      },
      end() {
        this.ended += 1;
      },
    };
    instances.push(instance);
    return instance;
  };
  factory.calls = calls;
  factory.instances = instances;
  return factory;
}

function makeFakeSocket() {
  return {
    closeCalls: 0,
    close() {
      this.closeCalls += 1;
    },
  };
}

test('switches STT to es-US and TTS to Spanish voice on locale change', () => {
  const makeStt = makeFakeSttFactory();
  const makeTts = makeFakeTtsFactory();
  const socket = makeFakeSocket();

  const adapter = new VoiceAdapter({
    makeStt,
    makeTts,
    socket,
    defaultLocale: 'en',
    voiceConfig: {
      en: { voiceId: 'en-US-Voice-A' },
      es: { voiceId: 'es-US-Voice-B' },
    },
  });

  adapter.start();

  assert.equal(makeStt.calls.length, 1);
  assert.deepEqual(makeStt.calls[0], { languageCode: 'en-US' });

  const firstStt = makeStt.instances[0];

  // Scripted caller says "Español".
  adapter.onTranscript('Español');

  // STT recreated with es-US.
  assert.equal(makeStt.calls.length, 2);
  assert.deepEqual(makeStt.calls[1], { languageCode: 'es-US' });

  // Old STT ended exactly once.
  assert.equal(firstStt.ended, 1);

  // Next synthesize uses es locale and Spanish voice id.
  const result = adapter.synthesize('hola');
  assert.equal(result.locale, 'es');
  assert.equal(result.voiceId, 'es-US-Voice-B');

  // WebSocket never closed.
  assert.equal(socket.closeCalls, 0);
});

test('audio frames after switch reach only the new STT instance', () => {
  const makeStt = makeFakeSttFactory();
  const makeTts = makeFakeTtsFactory();
  const socket = makeFakeSocket();

  const adapter = new VoiceAdapter({
    makeStt,
    makeTts,
    socket,
    defaultLocale: 'en',
    voiceConfig: {
      en: { voiceId: 'en-US-Voice-A' },
      es: { voiceId: 'es-US-Voice-B' },
    },
  });

  adapter.start();

  const firstStt = makeStt.instances[0];

  adapter.onAudioFrame('frame-before');
  adapter.onTranscript('Español');

  const secondStt = makeStt.instances[1];

  adapter.onAudioFrame('frame-after-1');
  adapter.onAudioFrame('frame-after-2');

  assert.deepEqual(firstStt.frames, ['frame-before']);
  assert.deepEqual(secondStt.frames, ['frame-after-1', 'frame-after-2']);

  assert.equal(socket.closeCalls, 0);
});

test('no STT recreation and no locale.changed when voiceConfig lacks es', () => {
  const makeStt = makeFakeSttFactory();
  const makeTts = makeFakeTtsFactory();
  const socket = makeFakeSocket();

  const adapter = new VoiceAdapter({
    makeStt,
    makeTts,
    socket,
    defaultLocale: 'en',
    voiceConfig: {
      en: { voiceId: 'en-US-Voice-A' },
    },
  });

  adapter.start();

  const events = [];
  adapter.on('locale.changed', (evt) => events.push(evt));

  const firstStt = makeStt.instances[0];

  adapter.onTranscript('Español');

  // No recreation.
  assert.equal(makeStt.calls.length, 1);
  assert.equal(makeStt.instances.length, 1);

  // No locale.changed event.
  assert.equal(events.length, 0);

  // Old STT not ended.
  assert.equal(firstStt.ended, 0);

  // Locale unchanged.
  assert.equal(adapter.locale, 'en');

  // Socket untouched.
  assert.equal(socket.closeCalls, 0);
});

test('old STT end() called exactly once across repeated switches', () => {
  const makeStt = makeFakeSttFactory();
  const makeTts = makeFakeTtsFactory();
  const socket = makeFakeSocket();

  const adapter = new VoiceAdapter({
    makeStt,
    makeTts,
    socket,
    defaultLocale: 'en',
    voiceConfig: {
      en: { voiceId: 'en-US-Voice-A' },
      es: { voiceId: 'es-US-Voice-B' },
    },
  });

  adapter.start();

  const firstStt = makeStt.instances[0];

  adapter.onTranscript('Español');
  assert.equal(firstStt.ended, 1);

  // Switching back to en should end the es STT once, not the first one again.
  const secondStt = makeStt.instances[1];
  adapter.onTranscript('English');

  assert.equal(firstStt.ended, 1);
  assert.equal(secondStt.ended, 1);

  assert.equal(socket.closeCalls, 0);
});