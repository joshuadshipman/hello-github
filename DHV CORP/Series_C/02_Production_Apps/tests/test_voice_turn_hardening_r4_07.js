'use strict';
// Regression test: INGEST-VOICE-CEO-WCP-AUDIT-R4-07 - token efficiency + audio-latency guard. Zero network, $0.
const assert = require('assert');
const path = require('path');
const { spawnSync } = require('child_process');
const modPath = path.join(__dirname, '..', 'angel-voice-server', 'voice_turn_hardening.js');
const H = require(modPath);

(async () => {
  // 1. Module's own self-test must exit 0 in a child process.
  const r = spawnSync(process.execPath, [modPath, '--self-test'], { encoding: 'utf8', timeout: 20000 });
  assert.strictEqual(r.status, 0, 'self-test exit code: ' + r.status + ' ' + r.stderr);
  assert.ok(/SELF-TEST PASS: (\d+)\/\1 assertions/.test(r.stdout), 'self-test summary line');

  // 2. Token efficiency regression: a 60-turn call must compact to <=1000 tokens, >=85% saved, pins intact.
  const turns = [{ role: 'system', content: 'Angel intake agent. Non-adjudicating.' }, { role: 'user', pinned: true, content: 'SLOT vin=1HGCM82633A004352' }];
  for (let i = 0; i < 60; i++) turns.push({ role: i % 2 ? 'assistant' : 'user', content: `t${i} ` + 'the claimant describes the loss in detail '.repeat(15) });
  const c = H.compactTranscript(turns, { maxTokens: 1000 });
  const saved = 1 - c.tokensAfter / c.tokensBefore;
  assert.ok(c.tokensAfter <= 1000 && saved >= 0.85, `token savings ${(saved * 100).toFixed(1)}%`);
  assert.ok(c.turns.some((t) => t.content.includes('1HGCM82633A004352')), 'pinned slot preserved');

  // 3. Latency regression: slow LLM stage must fall back inside the budget (no dead air).
  const t0 = Date.now();
  const res = await H.withDeadline(() => new Promise((ok) => setTimeout(() => ok('late'), 1500)), H.DEFAULT_LATENCY_BUDGET_MS.llm / 4, 'filler');
  const wall = Date.now() - t0;
  assert.ok(res.timedOut && res.value === 'filler' && wall < 400, 'fallback wall=' + wall);

  // 4. Zero spend: module must not import network/paid-API libs.
  const src = require('fs').readFileSync(modPath, 'utf8');
  assert.ok(!/require\(['"](https?|net|tls|dgram|node-fetch|axios|openai|@google)/.test(src) && !/\bfetch\(/.test(src), 'no network imports');

  console.log(`TEST PASS test_voice_turn_hardening_r4_07: savings=${(saved * 100).toFixed(1)}% tokens ${c.tokensBefore}->${c.tokensAfter}, fallback wall=${wall}ms, zero-network`);
})().catch((e) => { console.error('TEST FAIL', e && e.stack || e); process.exit(1); });
