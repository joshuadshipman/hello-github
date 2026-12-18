'use strict';
/**
 * Regression test — INGEST-VOICE-JD-ONLY-01
 * Executes voice_latency_budget_guard.js at runtime (no regex/existence checks).
 * Zero-spend proof: global fetch and http/https/net request entry points are trapped;
 * any network attempt fails the test.
 * Run: node "DHV CORP/Series_C/02_Production_Apps/tests/test_voice_latency_budget_guard.js"
 */
const assert = require('assert');
const path = require('path');

// ---- $0 trap: any outbound network call is a test failure ----
let netAttempts = 0;
const trap = (name) => () => { netAttempts++; throw new Error(`NETWORK BLOCKED in test: ${name}`); };
global.fetch = trap('fetch');
for (const mod of ['http', 'https']) {
  const m = require(mod);
  m.request = trap(`${mod}.request`);
  m.get = trap(`${mod}.get`);
}
require('net').connect = trap('net.connect');

const G = require(path.join(__dirname, '..', 'angel-voice-server', 'voice_latency_budget_guard.js'));

const results = [];
async function t(name, fn) {
  try { await fn(); results.push([name, 'PASS']); }
  catch (e) { results.push([name, 'FAIL: ' + e.message]); }
}

(async () => {
  // 1. Token efficiency: a long 60-turn call must be trimmed under budget, keeping system + newest turns.
  await t('trim: long call bounded to prompt budget', () => {
    const sys = { role: 'system', content: 'You are Angel, a claims intake voice agent. '.repeat(10) };
    const convo = [];
    for (let i = 0; i < 60; i++) {
      convo.push({ role: i % 2 ? 'assistant' : 'user', content: `turn ${i} ` + 'policy number and loss details '.repeat(8) });
    }
    const full = [sys, ...convo];
    const fullTokens = full.reduce((n, m) => n + G.messageTokens(m), 0);
    const r = G.trimHistoryToBudget(full, { promptTokenBudget: 800 });
    assert.ok(fullTokens > 800 * 3, `fixture should be large (got ${fullTokens})`);
    assert.ok(r.tokens <= 800, `trimmed tokens ${r.tokens} must be <= 800`);
    assert.strictEqual(r.overBudget, false);
    assert.strictEqual(r.messages[0], sys, 'system prompt must be preserved first');
    assert.strictEqual(r.messages[r.messages.length - 1], convo[59], 'newest turn must be kept');
    assert.ok(r.droppedCount > 40, `expected most old turns dropped, dropped=${r.droppedCount}`);
    const reduction = 1 - r.tokens / fullTokens;
    assert.ok(reduction >= 0.6, `token reduction ${(reduction * 100).toFixed(1)}% must be >= 60%`);
    results.push(['  metric', `prompt tokens ${fullTokens} -> ${r.tokens} (${(reduction * 100).toFixed(1)}% saved)`]);
  });

  await t('trim: short call untouched', () => {
    const m = [{ role: 'system', content: 'sys' }, { role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }];
    const r = G.trimHistoryToBudget(m, { promptTokenBudget: 800 });
    assert.deepStrictEqual(r.messages, m);
    assert.strictEqual(r.droppedCount, 0);
  });

  await t('trim: minRecentTurns kept even if over budget (never drops the live question)', () => {
    const big = 'x'.repeat(8000);
    const r = G.trimHistoryToBudget([{ role: 'user', content: big }, { role: 'assistant', content: big }], { promptTokenBudget: 100, minRecentTurns: 1 });
    assert.strictEqual(r.messages.length, 1);
    assert.strictEqual(r.overBudget, true);
  });

  await t('trim: rejects bad input', () => {
    assert.throws(() => G.trimHistoryToBudget(null), TypeError);
    assert.throws(() => G.trimHistoryToBudget([], { promptTokenBudget: 0 }), RangeError);
  });

  // 2. Output cap for spoken replies.
  await t('voiceMaxOutputTokens caps at ceiling', () => {
    assert.strictEqual(G.voiceMaxOutputTokens(4096), G.DEFAULTS.maxOutputTokens);
    assert.strictEqual(G.voiceMaxOutputTokens(50), 50);
    assert.strictEqual(G.voiceMaxOutputTokens(undefined), G.DEFAULTS.maxOutputTokens);
    assert.strictEqual(G.voiceMaxOutputTokens(-5), G.DEFAULTS.maxOutputTokens);
  });

  // 3. Audio latency: a hung model call must be cut at the deadline with filler, and aborted.
  await t('withDeadline: hung model -> filler within deadline + abort signalled', async () => {
    let aborted = false;
    const t0 = Date.now();
    const r = await G.withDeadline((signal) => new Promise(() => {
      signal.addEventListener('abort', () => { aborted = true; });
    }), { turnDeadlineMs: 150 });
    const wall = Date.now() - t0;
    assert.strictEqual(r.timedOut, true);
    assert.strictEqual(r.value, G.DEFAULTS.fillerLine);
    assert.strictEqual(aborted, true, 'underlying call must be aborted');
    assert.ok(wall < 400, `dead air ${wall}ms must be bounded near 150ms deadline`);
    results.push(['  metric', `hung-call dead air capped at ${wall}ms (deadline 150ms)`]);
  });

  await t('withDeadline: fast model passes through', async () => {
    const r = await G.withDeadline(async () => 'Your claim number is ready.', { turnDeadlineMs: 500 });
    assert.strictEqual(r.timedOut, false);
    assert.strictEqual(r.value, 'Your claim number is ready.');
    assert.ok(r.latencyMs < 500);
  });

  await t('withDeadline: model error -> filler, error surfaced', async () => {
    const r = await G.withDeadline(async () => { throw new Error('upstream 503'); }, { turnDeadlineMs: 500 });
    assert.strictEqual(r.value, G.DEFAULTS.fillerLine);
    assert.strictEqual(r.error.message, 'upstream 503');
  });

  // 4. Telemetry.
  await t('LatencyTracker p50/p95 + breach', () => {
    const lt = new G.LatencyTracker({ p95BudgetMs: 1500, window: 100 });
    for (let i = 1; i <= 100; i++) lt.record(i * 10); // 10..1000ms
    let s = lt.summary();
    assert.strictEqual(s.p50, 500);
    assert.strictEqual(s.p95, 950);
    assert.strictEqual(s.breach, false);
    for (let i = 0; i < 20; i++) lt.record(3000);
    s = lt.summary();
    assert.strictEqual(s.count, 100, 'window bounded');
    assert.strictEqual(s.breach, true);
    lt.record('junk'); lt.record(-1);
    assert.strictEqual(lt.summary().count, 100);
  });

  // 5. Zero spend.
  await t('zero spend: no network attempts during run', () => {
    assert.strictEqual(netAttempts, 0, `network attempts: ${netAttempts}`);
  });

  let fail = 0;
  for (const [n, s] of results) { console.log(`${s.startsWith('FAIL') ? 'FAIL' : s === 'PASS' ? 'PASS' : 'INFO'} ${n}${s === 'PASS' ? '' : ' :: ' + s}`); if (s.startsWith('FAIL')) fail++; }
  const passCount = results.filter(r => r[1] === 'PASS').length;
  console.log(`RESULT ${passCount} passed, ${fail} failed, netAttempts=${netAttempts}, spend=$0.00`);
  process.exit(fail ? 1 : 0);
})();
