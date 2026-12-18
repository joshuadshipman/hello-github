'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createFakeLlm } = require('../../src/agent/fake_llm');
const { OmniError, assertLlmPort } = require('../../src/agent/llm_port');

const REQ = {
  system: 'You are a receptionist.',
  messages: [{ role: 'user', content: 'hello there' }],
  maxTokens: 64,
  temperature: 0,
};

test('assertLlmPort accepts a generate-only port and rejects bad shapes', () => {
  assert.doesNotThrow(() => assertLlmPort({ generate: async () => ({}) }));
  assert.throws(() => assertLlmPort(null), (e) => e instanceof OmniError && e.code === 'VALIDATION_FAILED');
  assert.throws(() => assertLlmPort({}), (e) => e.code === 'VALIDATION_FAILED');
  assert.throws(
    () => assertLlmPort({ generate() {}, stream: 'nope' }),
    (e) => e.code === 'VALIDATION_FAILED',
  );
});

test('generate returns the LlmPort result shape', async () => {
  const llm = createFakeLlm({ script: ['Hi, how can I help?'] });
  const res = await llm.generate(REQ);
  assert.equal(res.text, 'Hi, how can I help?');
  assert.deepEqual(res.usage, { input_tokens: 6, output_tokens: 5 });
  assert.equal(res.model, 'fake-llm-1');
  assert.equal(res.provider, 'fake');
  assert.equal(res.first_token_ms, null);
});

test('two fakes built from the same script return deep-equal results', async () => {
  const script = ['one reply', { text: 'second reply', model: 'm2', provider: 'p2' }];
  const a = createFakeLlm({ script });
  const b = createFakeLlm({ script });
  const ra = [await a.generate(REQ), await a.generate(REQ)];
  const rb = [await b.generate(REQ), await b.generate(REQ)];
  assert.deepEqual(ra, rb);
  assert.equal(ra[1].provider, 'p2');
});

test('calls holds one entry per call with system, messages and meta, and no signal key', async () => {
  const llm = createFakeLlm({ script: ['a', 'b'] });
  const meta = { tenant: 't1' };
  await llm.generate({ ...REQ, meta, signal: new AbortController().signal });
  await llm.generate(REQ);
  assert.equal(llm.calls.length, 2);
  assert.deepEqual(llm.calls[0], { system: REQ.system, messages: REQ.messages, meta });
  assert.deepEqual(llm.calls[1], { system: REQ.system, messages: REQ.messages });
  for (const c of llm.calls) assert.equal('signal' in c, false);
});

test('an exhausted script rejects with PROVIDER_UNAVAILABLE', async () => {
  const llm = createFakeLlm({ script: ['only one'] });
  await llm.generate(REQ);
  await assert.rejects(llm.generate(REQ), (e) => e instanceof OmniError && e.code === 'PROVIDER_UNAVAILABLE');
});

test('an aborted signal rejects with TIMEOUT', async () => {
  const llm = createFakeLlm({ script: ['never'] });
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(llm.generate({ ...REQ, signal: ac.signal }), (e) => e.code === 'TIMEOUT');
});

test('abort during a delayed reply rejects with TIMEOUT', async () => {
  const llm = createFakeLlm({ script: ['slow'], delayMs: 10_000 });
  const ac = new AbortController();
  const pending = llm.generate({ ...REQ, signal: ac.signal });
  ac.abort();
  await assert.rejects(pending, (e) => e.code === 'TIMEOUT');
});

test('failWith makes every call reject with the given error', async () => {
  const llm = createFakeLlm({ script: ['x'], failWith: 'PROVIDER_UNAVAILABLE' });
  await assert.rejects(llm.generate(REQ), (e) => e.code === 'PROVIDER_UNAVAILABLE');
  assert.equal(llm.calls.length, 1);
});

test('stream yields word deltas that reassemble to the reply text', async () => {
  const llm = createFakeLlm({ script: ['Sure thing today'] });
  const deltas = [];
  for await (const part of llm.stream(REQ)) deltas.push(part.delta);
  assert.equal(deltas.join(''), 'Sure thing today');
  assert.equal(llm.calls.length, 1);
});
