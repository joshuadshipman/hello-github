'use strict';
// INGEST-VOICE-VOICE-SMS-ROUTE-01: regression test for voice_ai_router.js
// hardening. Verifies (a) audio-latency-tier routing picks the fastest
// matching free provider, (b) $0-spend default can never leak into a paid
// provider, and (c) unknown cost/latency tiers are rejected instead of
// silently falling back (prevents mis-routing to a paid provider).

const assert = require('assert');
const { route, listProviders, PROVIDERS } = require('./voice_ai_router');

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

check('fast-latency preference routes synthesize to free, fast local-piper', () => {
  const result = route({ task: 'synthesize', preferLatency: 'fast' });
  assert.strictEqual(result.provider, 'local-piper');
  assert.strictEqual(result.latencyTier, 'fast');
  assert.strictEqual(result.costTier, 'free');
});

check('default request (no maxCostTier) never routes to a paid provider', () => {
  const result = route({ task: 'converse' });
  assert.strictEqual(result.costTier, 'free');
});

check('medium-latency preference for transcribe picks local-whisper over paid', () => {
  const result = route({ task: 'transcribe', preferLatency: 'medium' });
  assert.strictEqual(result.provider, 'local-whisper');
  assert.strictEqual(result.latencyTier, 'medium');
});

check('explicit maxCostTier=paid still prefers free when latency ties', () => {
  const result = route({ task: 'transcribe', maxCostTier: 'paid', preferLatency: 'medium' });
  assert.strictEqual(result.costTier, 'free');
});

check('unknown maxCostTier is rejected, not silently downgraded', () => {
  assert.throws(() => route({ task: 'converse', maxCostTier: 'crypto' }), /unknown maxCostTier/);
});

check('unknown preferLatency is rejected, not silently ignored', () => {
  assert.throws(() => route({ task: 'converse', preferLatency: 'instant' }), /unknown preferLatency/);
});

check('PROVIDERS catalog is frozen and cannot be mutated by a caller', () => {
  assert.throws(() => { PROVIDERS.push({ id: 'evil' }); }, TypeError);
  assert.throws(() => { PROVIDERS[0].costTier = 'paid'; }, TypeError);
});

check('mutating listProviders() result never leaks into real routing table', () => {
  const copy = listProviders();
  copy[0].capabilities.push('hacked-capability');
  assert.throws(() => route({ task: 'hacked-capability' }), /no provider available/);
});

check('route() rejects empty/whitespace task instead of matching nothing', () => {
  assert.throws(() => route({ task: '   ' }), /requires \{ task: string \}/);
});

console.log(`\n${passed} passed`);
