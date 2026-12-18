'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { createGoogleTts, stripRiffContainer } = require('../../../src/channels/voice/tts_google');
const { assertTtsPort } = require('../../../src/channels/voice/tts_port');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

function makeWavRiffBuffer(payload) {
  const fmtChunkSize = 16;
  const dataChunkSize = payload.length;
  const totalFileSize = 4 + (8 + fmtChunkSize) + (8 + dataChunkSize);

  const header = Buffer.alloc(12);
  header.write('RIFF', 0);
  header.writeUInt32LE(totalFileSize, 4);
  header.write('WAVE', 8);

  const fmt = Buffer.alloc(8 + fmtChunkSize);
  fmt.write('fmt ', 0);
  fmt.writeUInt32LE(fmtChunkSize, 4);
  fmt.writeUInt16LE(7, 8); // mu-law
  fmt.writeUInt16LE(1, 10); // mono
  fmt.writeUInt32LE(8000, 12);
  fmt.writeUInt32LE(8000, 16);
  fmt.writeUInt16LE(1, 20);
  fmt.writeUInt16LE(8, 22);

  const dataHeader = Buffer.alloc(8);
  dataHeader.write('data', 0);
  dataHeader.writeUInt32LE(dataChunkSize, 4);

  return Buffer.concat([header, fmt, dataHeader, payload]);
}

test('tts_google: source module contains zero @google, process.env, and console.', () => {
  const sourcePath = path.resolve(__dirname, '../../../src/channels/voice/tts_google.js');
  const source = fs.readFileSync(sourcePath, 'utf8');

  assert.equal(
    source.match(/@google/g),
    null,
    'tts_google.js must not contain require of @google packages'
  );
  assert.equal(
    source.includes('process.env'),
    false,
    'tts_google.js must not contain process.env'
  );
  assert.equal(
    source.match(/console\./g),
    null,
    'tts_google.js must not contain console.*'
  );
});

test('tts_google: input validation and TtsPort contract satisfaction', () => {
  assert.throws(() => createGoogleTts({}), /ttsClient must implement synthesizeSpeech/);
  assert.throws(
    () => createGoogleTts({ ttsClient: {} }),
    /ttsClient must implement synthesizeSpeech/
  );

  const fakeClient = { synthesizeSpeech: async () => [{ audioContent: Buffer.alloc(160) }] };
  const adapter = createGoogleTts({
    ttsClient: fakeClient,
    voiceName: 'es-US-Neural2-A',
    languageCode: 'es-US'
  });

  assert.strictEqual(assertTtsPort(adapter), adapter);
});

test('tts_google: DoD assertion - fake client receives exact request object for es-US with configured voice name', async () => {
  let recordedRequest = null;
  const fakeClient = {
    async synthesizeSpeech(request) {
      recordedRequest = request;
      return [{ audioContent: Buffer.alloc(320, 0xaa) }];
    }
  };

  const adapter = createGoogleTts({
    ttsClient: fakeClient,
    voiceName: 'es-US-Neural2-B',
    languageCode: 'es-US'
  });

  await adapter.synthesize('Hola mundo');

  assert.deepStrictEqual(recordedRequest, {
    input: { text: 'Hola mundo' },
    voice: {
      languageCode: 'es-US',
      name: 'es-US-Neural2-B'
    },
    audioConfig: {
      audioEncoding: 'MULAW',
      sampleRateHertz: 8000
    }
  });
});

test('tts_google: DoD assertion - response wrapped in RIFF/data container returns only payload bytes; without container returns unchanged', async () => {
  const payload = Buffer.from([0x10, 0x20, 0x30, 0x40, 0x50, 0x60, 0x70, 0x80]);

  // Test 1: Without container -> returns raw buffer unchanged
  const rawClient = {
    async synthesizeSpeech() {
      return [{ audioContent: payload }];
    }
  };
  const rawAdapter = createGoogleTts({
    ttsClient: rawClient,
    voiceName: 'en-US-Neural2-F'
  });
  const uncontainerized = await rawAdapter.synthesize('Raw test');
  assert.deepStrictEqual(uncontainerized, payload);

  // Test 2: Wrapped in RIFF/WAVE container -> returns only payload bytes
  const wavBuffer = makeWavRiffBuffer(payload);
  const containerClient = {
    async synthesizeSpeech() {
      return [{ audioContent: wavBuffer }];
    }
  };
  const containerAdapter = createGoogleTts({
    ttsClient: containerClient,
    voiceName: 'en-US-Neural2-F'
  });
  const stripped = await containerAdapter.synthesize('Container test');
  assert.deepStrictEqual(stripped, payload);
});

test('tts_google: maps client failure to OmniError PROVIDER_UNAVAILABLE', async () => {
  const failingClient = {
    async synthesizeSpeech() {
      const err = new Error('Google Cloud TTS service connection failed');
      err.code = 14;
      throw err;
    }
  };

  const adapter = createGoogleTts({
    ttsClient: failingClient,
    voiceName: 'en-US-Standard-A'
  });

  await assert.rejects(
    async () => {
      await adapter.synthesize('Error test');
    },
    (err) => {
      return (
        err instanceof OmniError &&
        err.code === ERROR_CODES.PROVIDER_UNAVAILABLE &&
        err.message.includes('Google TTS synthesis failed')
      );
    }
  );
});

test('tts_google: maps abort/timeout to OmniError TIMEOUT', async () => {
  const hangingClient = {
    async synthesizeSpeech() {
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      throw err;
    }
  };

  const adapter = createGoogleTts({
    ttsClient: hangingClient,
    voiceName: 'en-US-Standard-A'
  });

  const controller = new AbortController();
  controller.abort();

  await assert.rejects(
    async () => {
      await adapter.synthesize('Timeout test', { signal: controller.signal });
    },
    (err) => {
      return err instanceof OmniError && err.code === ERROR_CODES.TIMEOUT;
    }
  );
});
