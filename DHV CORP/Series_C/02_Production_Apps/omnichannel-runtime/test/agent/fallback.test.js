'use strict';

// windowsHide: true (circuit breaker and fallback invocations are pure in-process, not child_process)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const {
  withFallback,
  sttWithFallback,
  MAX_STT_BUFFER_BYTES,
  DEFAULT_LLM_APOLOGY
} = require('../../src/agent/fallback');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');
const { createBreaker } = require('../../src/observability/circuit_breaker');
const { fixedClock } = require('../../src/contracts/clock');

test('fallback: DoD assertion - A primary failing with PROVIDER_UNAVAILABLE is followed by a call to the secondary and lastServed().index is 1', async () => {
  // Test with LLM
  let primaryCalls = 0;
  let secondaryCalls = 0;

  const primaryLlm = {
    async generate(req) {
      primaryCalls++;
      throw new OmniError(ERROR_CODES.PROVIDER_UNAVAILABLE, 'Primary service down');
    }
  };

  const secondaryLlm = {
    async generate(req) {
      secondaryCalls++;
      return {
        text: 'Secondary response',
        usage: { input_tokens: 10, output_tokens: 5 },
        model: 'secondary-model',
        provider: 'secondary-provider'
      };
    }
  };

  const llmChain = withFallback(primaryLlm, [secondaryLlm]);
  const result = await llmChain.generate({ messages: [{ role: 'user', content: 'hello' }] });

  assert.equal(result.text, 'Secondary response');
  assert.equal(primaryCalls, 1);
  assert.equal(secondaryCalls, 1);
  assert.equal(llmChain.lastServed().index, 1, 'lastServed().index must be 1 when served by first secondary');

  // Test with TTS
  let primaryTtsCalls = 0;
  let secondaryTtsCalls = 0;

  const primaryTts = {
    async synthesize(text, opts) {
      primaryTtsCalls++;
      throw new OmniError(ERROR_CODES.PROVIDER_UNAVAILABLE, 'TTS down');
    }
  };

  const secondaryTts = {
    async synthesize(text, opts) {
      secondaryTtsCalls++;
      return Buffer.from([0x01, 0x02, 0x03]);
    }
  };

  const ttsChain = withFallback(primaryTts, [secondaryTts]);
  const audioBuf = await ttsChain.synthesize('hello');

  assert.deepEqual(audioBuf, Buffer.from([0x01, 0x02, 0x03]));
  assert.equal(primaryTtsCalls, 1);
  assert.equal(secondaryTtsCalls, 1);
  assert.equal(ttsChain.lastServed().index, 1, 'lastServed().index must be 1 when served by first secondary');
});

test('fallback: DoD assertion - A primary failing with VALIDATION_FAILED is not followed by any secondary call', async () => {
  let primaryCalls = 0;
  let secondaryCalls = 0;

  const primaryLlm = {
    async generate(req) {
      primaryCalls++;
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'Invalid input parameters');
    }
  };

  const secondaryLlm = {
    async generate(req) {
      secondaryCalls++;
      return { text: 'should not be called' };
    }
  };

  const chain = withFallback(primaryLlm, [secondaryLlm]);

  await assert.rejects(
    async () => {
      await chain.generate({ messages: [] });
    },
    (err) => {
      assert.ok(err instanceof OmniError);
      assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
      return true;
    }
  );

  assert.equal(primaryCalls, 1);
  assert.equal(secondaryCalls, 0, 'Secondary must never be called on VALIDATION_FAILED');
  assert.equal(chain.lastServed().index, 0);
});

test('fallback: DoD assertion - The recognizer test shows the secondary receiving at most 16000 bytes of replayed audio, in order, before new audio', async () => {
  class MockRecognizer extends EventEmitter {
    constructor(id) {
      super();
      this.id = id;
      this.receivedWrites = [];
      this.ended = false;
    }

    write(chunk) {
      this.receivedWrites.push(Buffer.from(chunk));
    }

    end() {
      this.ended = true;
    }
  }

  let primaryInstance = null;
  let secondaryInstance = null;

  const primaryFactory = () => {
    primaryInstance = new MockRecognizer('primary');
    return primaryInstance;
  };

  const secondaryFactory = () => {
    secondaryInstance = new MockRecognizer('secondary');
    return secondaryInstance;
  };

  const stt = sttWithFallback(primaryFactory, secondaryFactory);

  // Send chunks to primary totalling 25,000 bytes (more than 16,000 max):
  // Chunk 1: 5,000 bytes of 0x01
  // Chunk 2: 10,000 bytes of 0x02
  // Chunk 3: 10,000 bytes of 0x03
  const chunk1 = Buffer.alloc(5000, 1);
  const chunk2 = Buffer.alloc(10000, 2);
  const chunk3 = Buffer.alloc(10000, 3);

  stt.write(chunk1);
  stt.write(chunk2);
  stt.write(chunk3);

  // Primary received all 25,000 bytes
  const primaryTotal = primaryInstance.receivedWrites.reduce((acc, c) => acc + c.length, 0);
  assert.equal(primaryTotal, 25000);

  // Primary fails mid-call
  primaryInstance.emit('error', new Error('Primary STT stream disconnected'));

  // Assert secondary was created
  assert.ok(secondaryInstance !== null, 'Secondary recognizer must be created on primary failure');

  // Verify secondary received at most 16000 bytes of replayed audio
  const replayedTotal = secondaryInstance.receivedWrites.reduce((acc, c) => acc + c.length, 0);
  assert.equal(replayedTotal, MAX_STT_BUFFER_BYTES, `Expected exactly ${MAX_STT_BUFFER_BYTES} replayed bytes, got ${replayedTotal}`);
  assert.ok(replayedTotal <= 16000, 'Replayed audio must be at most 16000 bytes');

  // Verify order: should be tail 6000 bytes of chunk 2 (values 2), then 10,000 bytes of chunk 3 (values 3)
  const fullReplayed = Buffer.concat(secondaryInstance.receivedWrites);
  assert.equal(fullReplayed.length, 16000);
  // First 6,000 bytes must be 2
  for (let i = 0; i < 6000; i++) {
    assert.equal(fullReplayed[i], 2, `Byte ${i} must be 2`);
  }
  // Remaining 10,000 bytes must be 3
  for (let i = 6000; i < 16000; i++) {
    assert.equal(fullReplayed[i], 3, `Byte ${i} must be 3`);
  }

  // Now send new audio (2,000 bytes of 0x04)
  const chunkNew = Buffer.alloc(2000, 4);
  stt.write(chunkNew);

  // Secondary received the new audio after the replayed audio
  const newTotal = secondaryInstance.receivedWrites.reduce((acc, c) => acc + c.length, 0);
  assert.equal(newTotal, 18000);
  const lastWrite = secondaryInstance.receivedWrites[secondaryInstance.receivedWrites.length - 1];
  assert.deepEqual(lastWrite, chunkNew);

  // Assert lastServed reports secondary
  assert.equal(stt.lastServed().index, 1);
});

test('fallback: The final LLM fallback is a deterministic apology utterance when all providers fail', async () => {
  const p1 = {
    async generate() {
      throw new OmniError(ERROR_CODES.PROVIDER_UNAVAILABLE, 'P1 unavailable');
    },
    async *stream() {
      throw new OmniError(ERROR_CODES.PROVIDER_UNAVAILABLE, 'P1 stream unavailable');
    }
  };

  const p2 = {
    async generate() {
      throw new OmniError(ERROR_CODES.TIMEOUT, 'P2 timed out');
    },
    async *stream() {
      throw new OmniError(ERROR_CODES.TIMEOUT, 'P2 stream timed out');
    }
  };

  const chain = withFallback(p1, [p2]);

  // Generate fallback
  const result = await chain.generate({ messages: [{ role: 'user', content: 'test' }] });
  assert.equal(result.text, DEFAULT_LLM_APOLOGY);
  assert.equal(result.model, 'fallback-apology');
  assert.equal(result.provider, 'fallback');
  assert.equal(result.usage.input_tokens, 0);

  // Stream fallback
  const streamDeltas = [];
  for await (const chunk of chain.stream({ messages: [{ role: 'user', content: 'test' }] })) {
    streamDeltas.push(chunk.delta);
  }
  assert.equal(streamDeltas.join(''), DEFAULT_LLM_APOLOGY);
});

test('fallback: Circuit breaker integration via breakerFor', async () => {
  const clock = fixedClock('2026-10-05T12:00:00.000Z');
  const breaker1 = createBreaker({ failureThreshold: 1, coolDownMs: 30000, clock });

  let p1Calls = 0;
  let p2Calls = 0;

  const p1 = {
    async generate() {
      p1Calls++;
      throw new OmniError(ERROR_CODES.PROVIDER_UNAVAILABLE, 'P1 down');
    }
  };

  const p2 = {
    async generate() {
      p2Calls++;
      return { text: 'ok from p2' };
    }
  };

  const chain = withFallback(p1, [p2], {
    breakerFor: (provider, idx) => (idx === 0 ? breaker1 : null)
  });

  // Call 1: breaker1 trips to OPEN
  const res1 = await chain.generate({ messages: [] });
  assert.equal(res1.text, 'ok from p2');
  assert.equal(p1Calls, 1);
  assert.equal(p2Calls, 1);
  assert.equal(breaker1.state(), 'OPEN');

  // Call 2: breaker1 is OPEN, p1 is skipped immediately, p2 serves directly
  const res2 = await chain.generate({ messages: [] });
  assert.equal(res2.text, 'ok from p2');
  assert.equal(p1Calls, 1, 'p1 must not be called when breaker is OPEN');
  assert.equal(p2Calls, 2);
  assert.equal(chain.lastServed().index, 1);
});

test('fallback.js: clean room invariants - zero process.env and zero console.*', () => {
  const sourcePath = path.resolve(__dirname, '../../src/agent/fallback.js');
  const content = fs.readFileSync(sourcePath, 'utf8');

  assert.equal(content.includes('process.env'), false, 'fallback.js must not reference process.env');
  assert.equal(/console\.(log|warn|error|info|debug)/.test(content), false, 'fallback.js must not contain console.*');
});
