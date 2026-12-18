'use strict';
// Regression test for trades_onboard_voice_turn_budget.js (INGEST-VOICE-ROW-6826).
// Run: node trades_onboard_voice_turn_budget.selftest.js  (exit 0 = pass)

const assert = require('assert');
const { performance } = require('perf_hooks');
const m = require('./trades_onboard_voice_turn_budget');

let pass = 0;
function t(name, fn) {
  try { fn(); pass++; console.log(`PASS ${name}`); }
  catch (e) { console.error(`FAIL ${name}: ${e.message}`); process.exitCode = 1; }
}

// 60-turn simulated onboarding call with verbose caller utterances.
const transcript = [];
for (let i = 0; i < 60; i++) {
  transcript.push({ role: i % 2 ? 'caller' : 'agent',
    text: `Turn ${i}: ` + 'we mostly do residential roofing repairs and storm work around the county '.repeat(3) });
}
const slots = { business_name: 'Shipman Roofing', trade: 'roofing', service_area: '' };

t('next missing slot is service_area', () => {
  const r = m.buildTurnContext({ slots, transcript });
  assert.strictEqual(r.nextSlot, 'service_area');
  assert.ok(r.prompt.includes('Which cities or zip codes'));
  assert.ok(r.prompt.includes('business_name=Shipman Roofing'));
  assert.strictEqual(r.complete, false);
});

t('token efficiency: bounded prompt, >=85% fewer tokens than full-transcript baseline', () => {
  const naive = transcript.map((x) => x.text).join('\n') + '\n' +
    m.ONBOARD_SLOTS.map((s) => s.ask).join('\n');
  const naiveTok = m.estimateTokens(naive);
  const r = m.buildTurnContext({ slots, transcript });
  const saved = 1 - r.tokens / naiveTok;
  console.log(`  naive=${naiveTok} tok, budgeted=${r.tokens} tok, saved=${(saved * 100).toFixed(1)}%`);
  assert.ok(r.tokens <= m.DEFAULTS.maxTokens);
  assert.ok(saved >= 0.85, `saved only ${saved}`);
  assert.ok(r.droppedTurns >= 56);
});

t('tight budget drops utterances but never slot state', () => {
  const r = m.buildTurnContext({ slots, transcript }, { maxTokens: 100 });
  assert.ok(r.tokens <= 100, `tokens=${r.tokens}`);
  assert.ok(r.prompt.includes('CONFIRMED: business_name=Shipman Roofing'));
  assert.ok(r.prompt.includes('ASK NEXT:'));
});

t('prompt size constant as call grows (no linear token growth)', () => {
  const a = m.buildTurnContext({ slots, transcript: transcript.slice(0, 10) }).tokens;
  const b = m.buildTurnContext({ slots, transcript }).tokens;
  assert.ok(Math.abs(a - b) <= 5, `a=${a} b=${b}`);
});

t('all slots filled -> complete', () => {
  const full = {};
  m.ONBOARD_SLOTS.forEach((s) => { full[s.key] = 'x'; });
  const r = m.buildTurnContext({ slots: full, transcript: [] });
  assert.strictEqual(r.complete, true);
  assert.strictEqual(r.nextSlot, null);
});

t('invalid budget rejected', () => {
  assert.throws(() => m.buildTurnContext({ slots }, { maxTokens: 10 }), RangeError);
  assert.throws(() => m.buildTurnContext({ slots }, { maxTokens: NaN }), RangeError);
});

t('TTS chunking: short first chunk, nothing lost', () => {
  const reply = 'Got it, Shipman Roofing. Thanks for that. Next, which cities or zip codes do you serve, ' +
    'and do you travel outside the county for large storm jobs or insurance claims work?';
  const chunks = m.chunkReplyForTts(reply);
  assert.ok(chunks.length >= 2);
  assert.ok(chunks[0].length <= m.DEFAULTS.firstChunkChars, `first=${chunks[0].length}`);
  chunks.slice(1).forEach((c) => assert.ok(c.length <= m.DEFAULTS.chunkChars));
  assert.strictEqual(chunks.join(' ').replace(/\s+/g, ' '), reply);
  const unbroken = m.chunkReplyForTts('x'.repeat(250));
  assert.strictEqual(unbroken.join(''), 'x'.repeat(250));
  assert.deepStrictEqual(m.chunkReplyForTts(''), []);
});

t('latency: turn build + chunk p95 < 1ms over 2000 iterations', () => {
  const samples = [];
  for (let i = 0; i < 2000; i++) {
    const s = performance.now();
    m.buildTurnContext({ slots, transcript });
    m.chunkReplyForTts('Great. Which cities or zip codes do you serve, and how far will you travel for storm work?');
    samples.push(performance.now() - s);
  }
  samples.sort((x, y) => x - y);
  const p95 = samples[Math.floor(samples.length * 0.95)];
  console.log(`  p95=${p95.toFixed(4)}ms`);
  assert.ok(p95 < 1, `p95=${p95}`);
});

t('zero spend: module has no network/child_process deps', () => {
  const src = require('fs').readFileSync(require.resolve('./trades_onboard_voice_turn_budget'), 'utf8');
  assert.ok(!/require\(['"](https?|net|child_process|axios|node-fetch|openai)['"]\)/.test(src));
  assert.ok(!/\bfetch\(/.test(src));
});

console.log(`${pass} passed, exit=${process.exitCode || 0}`);
