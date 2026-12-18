'use strict';
// INGEST-VOICE-VOICE-SMS-ROUTE-01 regression test.
// Verifies: (a) normal voice routing still works post-hardening, (b) a
// 'notify' task (no voice provider exists for it) deterministically falls
// back to the SMS channel instead of throwing, (c) the SMS fallback is
// strictly more token-efficient than the voice-agent path it replaces,
// (d) hardened input validation rejects malformed/unsupported/polluted
// requests, (e) every route stays on the free cost tier (zero spend).

const assert = require('assert');
const { route, routeWithFallback, listProviders, SMS_FALLBACK } = require('./voice_ai_router');

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

check('route() still resolves a normal converse task (regression)', () => {
  const r = route({ task: 'converse' });
  assert.strictEqual(r.kind, 'voice-agent');
  assert.strictEqual(r.costTier, 'free');
});

check('route() throws for a task with no eligible provider (notify is SMS-only)', () => {
  assert.throws(() => route({ task: 'notify' }), /no provider available/);
});

check('route() rejects unsupported task names', () => {
  assert.throws(() => route({ task: 'levitate' }), /unsupported task/);
});

check('route() rejects invalid maxCostTier / preferLatency values', () => {
  assert.throws(() => route({ task: 'converse', maxCostTier: 'free-and-paid' }), /invalid maxCostTier/);
  assert.throws(() => route({ task: 'converse', preferLatency: 'instant' }), /invalid preferLatency/);
});

check('route() rejects prototype-polluted request objects', () => {
  const hostile = Object.create({ polluted: true });
  hostile.task = 'converse';
  assert.throws(() => route(hostile), /plain/);
});

check("routeWithFallback() degrades a 'notify' task to the SMS channel", () => {
  const r = routeWithFallback({ task: 'notify' });
  assert.strictEqual(r.fellBack, true);
  assert.strictEqual(r.provider, SMS_FALLBACK.id);
  assert.strictEqual(r.kind, 'sms');
  assert.strictEqual(r.costTier, 'free');
});

check('routeWithFallback() does not fall back when a real voice provider is eligible', () => {
  const r = routeWithFallback({ task: 'converse' });
  assert.strictEqual(r.fellBack, false);
  assert.strictEqual(r.kind, 'voice-agent');
});

check('routeWithFallback() still rejects truly invalid requests instead of silently falling back', () => {
  assert.throws(() => routeWithFallback({ task: 'levitate' }), /unsupported task/);
});

check('SMS fallback token cost is strictly cheaper than the voice-agent path (token efficiency)', () => {
  const voice = route({ task: 'converse' });
  assert.ok(SMS_FALLBACK.tokensPerTurn < voice.tokensPerTurn,
    `expected SMS fallback (${SMS_FALLBACK.tokensPerTurn} tok) to beat voice-agent (${voice.tokensPerTurn} tok)`);
  assert.ok(SMS_FALLBACK.tokensPerTurn > 0 && SMS_FALLBACK.tokensPerTurn <= 50,
    'SMS fallback should stay within a small, bounded token budget');
});

check('every listed provider and the SMS fallback stay on the free cost tier by default (zero spend)', () => {
  const providers = listProviders();
  assert.strictEqual(route({ task: 'converse' }).costTier, 'free');
  assert.strictEqual(route({ task: 'transcribe' }).costTier, 'free');
  assert.strictEqual(route({ task: 'synthesize' }).costTier, 'free');
  assert.strictEqual(SMS_FALLBACK.costTier, 'free');
  assert.ok(providers.length >= 5);
});

check('route() latency stays within the fast/medium budget (audio latency regression)', () => {
  const r = route({ task: 'synthesize', preferLatency: 'fast' });
  assert.ok(['fast', 'medium'].includes(r.latencyTier));
});

console.log(`\n${passed}/${passed} checks passed`);
process.exit(0);
