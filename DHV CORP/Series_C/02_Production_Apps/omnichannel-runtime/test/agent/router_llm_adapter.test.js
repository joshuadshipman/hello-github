'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRouterLlm } = require('../../src/agent/router_llm_adapter');
const { OmniError } = require('../../src/errors/omni_error');

const MESSAGES = [
  { role: 'user', content: 'hello' },
  { role: 'assistant', content: 'hi' },
  { role: 'user', content: 'I had an accident' }
];

function stubRouter(reply = { text: 'ok' }) {
  const calls = [];
  return {
    calls,
    generate: async (req) => {
      calls.push(req);
      return reply;
    }
  };
}

test('forwards exactly the router keys with omnichannel attribution and allowPaid false', async () => {
  const router = stubRouter();
  const llm = createRouterLlm({ router });
  const out = await llm.generate(MESSAGES, { system: 'sys', maxTokens: 50, temperature: 0.2 });
  assert.equal(out, 'ok');
  assert.equal(router.calls.length, 1);
  const req = router.calls[0];
  assert.deepEqual(Object.keys(req).sort(), ['agent', 'allowPaid', 'maxTokens', 'prompt', 'series', 'system', 'temperature'].sort());
  assert.equal(req.agent, 'omnichannel-runtime');
  assert.equal(req.series, 'C');
  assert.equal(req.allowPaid, false);
  assert.equal(req.system, 'sys');
  assert.equal(req.maxTokens, 50);
  assert.equal(req.temperature, 0.2);
});

test('flattens messages into the caller/agent transcript', async () => {
  const router = stubRouter();
  await createRouterLlm({ router }).generate(MESSAGES);
  assert.equal(router.calls[0].prompt, 'Caller: hello\nAgent: hi\nCaller: I had an accident\nAgent:');
});

test('allowPaid is only true when explicitly requested', async () => {
  const router = stubRouter();
  await createRouterLlm({ router }).generate(MESSAGES, { allowPaid: true });
  assert.equal(router.calls[0].allowPaid, true);
});

test('maps timeout errors to OmniError TIMEOUT', async () => {
  const router = { generate: async () => { throw Object.assign(new Error('request timed out'), { code: 'ETIMEDOUT' }); } };
  await assert.rejects(createRouterLlm({ router }).generate(MESSAGES), (err) => {
    assert.ok(err instanceof OmniError);
    assert.equal(err.code, 'TIMEOUT');
    return true;
  });
});

test('maps other router failures to OmniError PROVIDER_UNAVAILABLE', async () => {
  const router = { generate: async () => { throw new Error('all providers failed'); } };
  await assert.rejects(createRouterLlm({ router }).generate(MESSAGES), (err) => {
    assert.ok(err instanceof OmniError);
    assert.equal(err.code, 'PROVIDER_UNAVAILABLE');
    return true;
  });
});

test('rejects a router without generate', () => {
  assert.throws(() => createRouterLlm({ router: {} }), /requires router.generate/);
});
