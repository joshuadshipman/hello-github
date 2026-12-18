'use strict';
/**
 * voice_turn_hardening.js - AA.IO angel-voice-server turn hardening (CEO-WCP-AUDIT-R4-07, Release 4 Stage F)
 *
 * Dependency-free, zero-network, $0. Three production controls for the live voice loop:
 *   1. sanitizeUtterance   - strips control chars / ASR stutter / oversized input before it reaches the LLM.
 *   2. compactTranscript   - deterministic token-budget compaction of conversation history
 *                            (system prompt + slot facts pinned, oldest turns folded into 1 summary line).
 *   3. withDeadline / evaluateLatency - hard per-turn latency budget with fallback so a slow stage
 *                            can never leave dead air on the phone line.
 *
 *   node voice_turn_hardening.js --self-test
 */

const TOKEN_CHARS = 4; // conservative GPT/Gemini-style estimate: ~4 chars per token
const DEFAULT_LATENCY_BUDGET_MS = Object.freeze({ asr: 300, llm: 600, tts: 250, total: 1000 });

function estimateTokens(text) {
  if (text === undefined || text === null) return 0;
  const s = String(text);
  return s.length === 0 ? 0 : Math.ceil(s.length / TOKEN_CHARS);
}

function sanitizeUtterance(raw, { maxChars = 1200 } = {}) {
  if (raw === undefined || raw === null) return '';
  let s = String(raw);
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' '); // control chars (keep \t \n \r)
  s = s.replace(/[\u200B-\u200F\u2028-\u202E\u2060\uFEFF]/g, '');       // zero-width / bidi override
  s = s.replace(/\s+/g, ' ').trim();
  // ASR stutter: "I I I need need help" -> "I need help" (collapse 3+ consecutive identical words to 1)
  s = s.replace(/\b([\p{L}\p{N}']+)(?:\s+\1\b){2,}/giu, '$1');
  if (s.length > maxChars) s = s.slice(0, maxChars).replace(/\s+\S*$/, '') + ' [truncated]';
  return s;
}

/**
 * turns: [{ role: 'system'|'user'|'assistant', content: string, pinned?: boolean }]
 * Returns { turns, tokensBefore, tokensAfter, droppedTurns, compacted }.
 * Pinned turns (system prompt, captured claim slots) are never removed or altered.
 * The most recent `keepLast` unpinned turns are kept verbatim; older unpinned turns are folded
 * into ONE deterministic summary turn (no LLM call, so $0 and fully reproducible).
 */
function compactTranscript(turns, { maxTokens = 1500, keepLast = 4, summaryMaxChars = 400 } = {}) {
  if (!Array.isArray(turns)) throw new TypeError('ERR_TURNS_NOT_ARRAY');
  const norm = turns.map((t) => ({
    role: t.role === 'system' || t.role === 'assistant' ? t.role : 'user',
    content: String(t.content === undefined || t.content === null ? '' : t.content),
    pinned: t.role === 'system' || t.pinned === true
  }));
  const sum = (arr) => arr.reduce((n, t) => n + estimateTokens(t.content) + 4, 0); // +4 role/format overhead
  const tokensBefore = sum(norm);
  if (tokensBefore <= maxTokens) {
    return { turns: norm, tokensBefore, tokensAfter: tokensBefore, droppedTurns: 0, compacted: false };
  }
  const unpinnedIdx = norm.map((t, i) => (t.pinned ? -1 : i)).filter((i) => i >= 0);
  const tail = new Set(unpinnedIdx.slice(-keepLast));
  const folded = unpinnedIdx.filter((i) => !tail.has(i));
  let summary = folded
    .map((i) => `${norm[i].role === 'assistant' ? 'A' : 'U'}: ${norm[i].content.replace(/\s+/g, ' ').trim()}`)
    .join(' | ');
  if (summary.length > summaryMaxChars) summary = summary.slice(0, summaryMaxChars - 1) + '\u2026';
  const out = [];
  let summaryPlaced = folded.length === 0;
  norm.forEach((t, i) => {
    if (t.pinned || tail.has(i)) {
      out.push(t);
    } else if (!summaryPlaced) {
      out.push({ role: 'system', content: `Earlier conversation (compacted): ${summary}`, pinned: false, compactedSummary: true });
      summaryPlaced = true;
    }
  });
  // Hard guarantee: if still over budget, shrink the verbatim tail from the oldest end (never pinned).
  let tokensAfter = sum(out);
  let droppedTail = 0;
  while (tokensAfter > maxTokens) {
    const idx = out.findIndex((t) => !t.pinned && !t.compactedSummary);
    if (idx < 0) break;
    out.splice(idx, 1);
    droppedTail += 1;
    tokensAfter = sum(out);
  }
  return { turns: out, tokensBefore, tokensAfter, droppedTurns: folded.length + droppedTail, compacted: true };
}

/** Race `work` (a promise or function returning one) against a deadline; resolve to fallback on timeout. */
function withDeadline(work, ms, fallback) {
  let timer;
  const started = Date.now();
  const p = typeof work === 'function' ? Promise.resolve().then(work) : Promise.resolve(work);
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ timedOut: true, value: fallback, elapsedMs: Date.now() - started }), ms);
  });
  const done = p.then(
    (value) => ({ timedOut: false, value, elapsedMs: Date.now() - started }),
    (error) => ({ timedOut: false, error, value: fallback, elapsedMs: Date.now() - started })
  );
  return Promise.race([done, timeout]).then((r) => { clearTimeout(timer); return r; });
}

function evaluateLatency(stageMs, budget = DEFAULT_LATENCY_BUDGET_MS) {
  const violations = [];
  let total = 0;
  for (const stage of Object.keys(stageMs || {})) {
    const v = Number(stageMs[stage]);
    if (!Number.isFinite(v) || v < 0) { violations.push({ stage, reason: 'INVALID_TIMING' }); continue; }
    total += v;
    if (budget[stage] !== undefined && v > budget[stage]) violations.push({ stage, ms: v, budgetMs: budget[stage], reason: 'STAGE_OVER_BUDGET' });
  }
  if (total > budget.total) violations.push({ stage: 'total', ms: total, budgetMs: budget.total, reason: 'TOTAL_OVER_BUDGET' });
  return { ok: violations.length === 0, totalMs: total, violations };
}

async function selfTest() {
  const assert = require('assert');
  let n = 0;
  const ok = (name, cond) => { assert.ok(cond, name); n += 1; console.log(`  PASS ${name}`); };

  ok('sanitize strips control + zero-width chars', sanitizeUtterance('hel\u0000lo\u200B  wor\u202Eld') === 'hel lo world');
  ok('sanitize collapses ASR stutter', sanitizeUtterance('I I I need need need help') === 'I need help');
  ok('sanitize keeps legit double words', sanitizeUtterance('that that is fine') === 'that that is fine');
  ok('sanitize truncates oversized input', sanitizeUtterance('word '.repeat(2000), { maxChars: 100 }).length <= 112);
  ok('sanitize null-safe', sanitizeUtterance(null) === '' && sanitizeUtterance(undefined) === '');

  const big = [{ role: 'system', content: 'You are Angel, a claims intake agent.' }, { role: 'user', pinned: true, content: 'SLOT policy=POL-TX-884920' }];
  for (let i = 0; i < 40; i++) big.push({ role: i % 2 ? 'assistant' : 'user', content: `turn ${i} ` + 'lorem ipsum dolor sit amet '.repeat(20) });
  const c = compactTranscript(big, { maxTokens: 600, keepLast: 4 });
  ok('compaction reduces tokens under budget', c.tokensBefore > 3000 && c.tokensAfter <= 600 && c.compacted === true);
  ok('compaction pins system prompt + slot facts', c.turns[0].content.startsWith('You are Angel') && c.turns.some((t) => t.content === 'SLOT policy=POL-TX-884920'));
  ok('compaction keeps most recent turn verbatim', c.turns[c.turns.length - 1].content === big[big.length - 1].content);
  ok('compaction emits exactly one summary turn', c.turns.filter((t) => t.compactedSummary).length === 1);
  const small = compactTranscript(big.slice(0, 4), { maxTokens: 600 });
  ok('compaction is a no-op under budget', small.compacted === false && small.turns.length === 4);
  const reduction = 1 - c.tokensAfter / c.tokensBefore;
  ok(`token efficiency >= 80% reduction on 40-turn call (got ${(reduction * 100).toFixed(1)}%)`, reduction >= 0.8);
  assert.throws(() => compactTranscript('nope'), /ERR_TURNS_NOT_ARRAY/); n += 1; console.log('  PASS compaction rejects non-array');

  const fast = await withDeadline(() => new Promise((r) => setTimeout(() => r('hi'), 20)), 300, 'FALLBACK');
  ok('withDeadline returns fast result', fast.timedOut === false && fast.value === 'hi');
  const slow = await withDeadline(() => new Promise((r) => setTimeout(() => r('late'), 400)), 60, 'One moment, let me check on that.');
  ok('withDeadline falls back on slow stage (<= 200ms wall)', slow.timedOut === true && slow.value.startsWith('One moment') && slow.elapsedMs < 200);
  const boom = await withDeadline(() => Promise.reject(new Error('llm down')), 300, 'FALLBACK');
  ok('withDeadline falls back on rejection', boom.value === 'FALLBACK' && boom.error.message === 'llm down');

  ok('latency within budget passes', evaluateLatency({ asr: 200, llm: 450, tts: 200 }).ok === true);
  const bad = evaluateLatency({ asr: 200, llm: 900, tts: 300 });
  ok('latency flags stage + total overrun', !bad.ok && bad.violations.some((v) => v.stage === 'llm') && bad.violations.some((v) => v.stage === 'total'));
  ok('latency flags invalid timing', evaluateLatency({ asr: -5 }).violations[0].reason === 'INVALID_TIMING');

  console.log(`SELF-TEST PASS: ${n}/${n} assertions (zero network, zero spend)`);
}

module.exports = { estimateTokens, sanitizeUtterance, compactTranscript, withDeadline, evaluateLatency, DEFAULT_LATENCY_BUDGET_MS, selfTest };

if (require.main === module && process.argv.includes('--self-test')) {
  selfTest().then(() => process.exit(0)).catch((e) => { console.error('SELF-TEST FAIL:', e && e.stack || e); process.exit(1); });
}
