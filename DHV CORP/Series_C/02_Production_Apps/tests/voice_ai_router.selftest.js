'use strict';
const assert = require('assert');
const { route, listProviders } = require('./voice_ai_router.js');

// 1. default routing stays within $0 (free) tier
const r1 = route({ task: 'converse' });
assert.strictEqual(r1.costTier, 'free', 'default route must stay free-tier ($0 gate)');
assert.strictEqual(r1.provider, 'local-llm-agent');

// 2. latency preference is honored among free candidates
const r2 = route({ task: 'synthesize', preferLatency: 'fast' });
assert.strictEqual(r2.provider, 'local-piper');

// 3. paid tier only used when explicitly requested
const r3 = route({ task: 'transcribe', maxCostTier: 'paid', preferLatency: 'fast' });
assert.strictEqual(r3.costTier, 'paid');
assert.strictEqual(r3.provider, 'cloud-premium-stt');

// 4. unroutable task throws
assert.throws(() => route({ task: 'nonexistent-capability' }));

// 5. invalid input throws
assert.throws(() => route({}));

// 6. provider registry is non-empty and well-formed
const providers = listProviders();
assert.ok(providers.length >= 3);
for (const p of providers) {
  assert.ok(p.id && p.kind && p.costTier && p.latencyTier && Array.isArray(p.capabilities));
}

console.log('voice_ai_router.selftest.js: ALL PASS (6/6)');
