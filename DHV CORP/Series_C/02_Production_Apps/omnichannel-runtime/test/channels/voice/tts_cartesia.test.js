'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const { createCartesiaTts } = require('../../../src/channels/voice/tts_cartesia.js');
const { OmniError } = require('../../../src/errors/omni_error.js');

test('createCartesiaTts: validates required options', () => {
  assert.throws(() => createCartesiaTts({}), {
    name: 'TypeError',
    message: /apiKey is required/,
  });
  assert.throws(() => createCartesiaTts({ apiKey: 'key-1' }), {
    name: 'TypeError',
    message: /voiceId is required/,
  });
});

test('injected fetch receives exact URL, method, headers, and JSON body', async () => {
  let calledUrl = null;
  let calledOptions = null;

  const fakeAudioData = Buffer.from([0x01, 0x02, 0x03, 0x04]);

  const fetchImpl = async (url, options) => {
    calledUrl = url;
    calledOptions = options;
    return {
      ok: true,
      status: 200,
      arrayBuffer: async () => fakeAudioData.buffer.slice(
        fakeAudioData.byteOffset,
        fakeAudioData.byteOffset + fakeAudioData.byteLength
      ),
    };
  };

  const tts = createCartesiaTts({
    apiKey: 'test-api-key-12345',
    voiceId: 'voice-id-abcdef',
    model: 'sonic-3.5',
    version: '2026-03-01',
    fetchImpl,
  });

  const audio = await tts.synthesize('Hello world');

  assert.equal(calledUrl, 'https://api.cartesia.ai/tts/bytes');
  assert.equal(calledOptions.method, 'POST');
  assert.deepEqual(calledOptions.headers, {
    'Authorization': 'Bearer test-api-key-12345',
    'Cartesia-Version': '2026-03-01',
    'Content-Type': 'application/json',
  });

  const parsedBody = JSON.parse(calledOptions.body);
  assert.deepEqual(parsedBody, {
    model_id: 'sonic-3.5',
    transcript: 'Hello world',
    voice: { mode: 'id', id: 'voice-id-abcdef' },
    output_format: { container: 'raw', encoding: 'pcm_mulaw', sample_rate: 8000 },
    language: 'en',
  });

  assert.ok(Buffer.isBuffer(audio));
  assert.deepEqual(audio, fakeAudioData);
});

test('non-2xx 500 response: throws PROVIDER_UNAVAILABLE without echoing key or response body', async () => {
  const secretKey = 'super-secret-cartesia-key-xyz';
  const upstreamBody = 'upstream-detail-xyz';

  const fetchImpl = async () => ({
    ok: false,
    status: 500,
    text: async () => upstreamBody,
    arrayBuffer: async () => Buffer.from(upstreamBody).buffer,
  });

  const tts = createCartesiaTts({
    apiKey: secretKey,
    voiceId: 'voice-test',
    fetchImpl,
  });

  await assert.rejects(
    async () => {
      await tts.synthesize('Trigger error');
    },
    (err) => {
      assert.ok(err instanceof OmniError, 'must throw an instance of OmniError');
      assert.equal(err.code, 'PROVIDER_UNAVAILABLE');

      const errString = `${err.message} ${err.stack || ''} ${JSON.stringify(err)}`;
      assert.equal(
        errString.includes(upstreamBody),
        false,
        'must NOT contain upstream response body'
      );
      assert.equal(
        errString.includes(secretKey),
        false,
        'must NOT contain secret API key'
      );

      return true;
    }
  );
});

test('hanging request: rejects with code TIMEOUT after 4000ms clock advance', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const fetchImpl = (url, options) => new Promise((resolve, reject) => {
    if (options.signal) {
      options.signal.addEventListener('abort', () => {
        const abortErr = new Error('The operation was aborted');
        abortErr.name = 'AbortError';
        reject(abortErr);
      });
    }
  });

  const tts = createCartesiaTts({
    apiKey: 'test-key',
    voiceId: 'voice-timeout',
    fetchImpl,
    timeoutMs: 4000,
  });

  const synthPromise = tts.synthesize('Hanging request');

  t.mock.timers.tick(4000);

  await assert.rejects(
    synthPromise,
    (err) => {
      assert.ok(err instanceof OmniError, 'must be an OmniError');
      assert.equal(err.code, 'TIMEOUT');
      return true;
    }
  );
});

test('source file constraints: zero process.env, zero console.*, zero res.text(', () => {
  const srcPath = path.resolve(__dirname, '../../../src/channels/voice/tts_cartesia.js');
  const src = fs.readFileSync(srcPath, 'utf8');

  assert.equal(/process\.env/.test(src), false, 'zero process.env');
  assert.equal(/console\./.test(src), false, 'zero console.*');
  assert.equal(/res\.text\(/.test(src), false, 'zero res.text(');
});
