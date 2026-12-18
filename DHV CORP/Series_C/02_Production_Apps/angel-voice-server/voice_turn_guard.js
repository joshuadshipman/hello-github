'use strict';
/**
 * voice_turn_guard.js - AA.IO voice core hardening (HERMES-COS-972-01).
 *
 * Dependency-free, $0, no network. Three guards applied to every live voice turn:
 *   1. Token efficiency  - trimHistoryToTokenBudget(): keeps system prompt + newest turns inside a fixed
 *                          token budget (telephony turns must not re-send the whole call each time).
 *   2. TTS-safe output   - sanitizeForSpeech(): strips markdown / emoji / URLs / control chars that TTS
 *                          reads aloud as noise, and caps reply length (voice replies must be short).
 *   3. Audio latency     - createLatencyBudget() + runWithDeadline(): hard per-turn deadline; when the model
 *                          call overruns, a filler/fallback line is returned so there is never dead air.
 *
 *   node voice_turn_guard.js --self-test   -> exit 0/1
 */

const DEFAULTS = Object.freeze({
  historyTokenBudget: 1200,   // tokens of conversation history re-sent per turn (excl. system prompt)
  maxReplyChars: 320,         // ~2-3 spoken sentences
  maxReplyTokens: 90,         // cap to pass as max_tokens to the LLM
  turnDeadlineMs: 1500,       // end-of-speech -> first audio budget
  fallbackLine: 'One moment please, I am still with you.'
});

/** Deterministic, offline token estimate (~4 chars/token, min 1 per non-empty string). */
function estimateTokens(text) {
  const s = String(text == null ? '' : text);
  if (!s) return 0;
  return Math.max(1, Math.ceil(s.length / 4));
}

function messageTokens(m) {
  return 4 + estimateTokens(m && m.content); // 4 = per-message role/framing overhead
}

/**
 * Keep every system message, then add newest non-system turns until the budget is exhausted.
 * Never drops the newest user turn (it is always kept even if it alone exceeds the budget).
 * Returns { messages, droppedCount, tokensBefore, tokensAfter }.
 */
function trimHistoryToTokenBudget(messages, budget = DEFAULTS.historyTokenBudget) {
  if (!Array.isArray(messages)) throw new TypeError('ERR_VOICE_MESSAGES_NOT_ARRAY');
  if (!Number.isFinite(budget) || budget <= 0) throw new RangeError('ERR_VOICE_BAD_BUDGET');
  const system = messages.filter((m) => m && m.role === 'system');
  const turns = messages.filter((m) => m && m.role !== 'system');
  const tokensBefore = messages.reduce((n, m) => n + messageTokens(m), 0);

  const kept = [];
  let used = 0;
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = messageTokens(turns[i]);
    const isNewest = i === turns.length - 1;
    if (used + t > budget && !isNewest) break; // contiguous suffix only: no holes in the dialogue
    kept.unshift(turns[i]);
    used += t;
  }
  // Never start history with an assistant turn orphaned from its user prompt.
  while (kept.length > 1 && kept[0].role === 'assistant') { kept.shift(); }

  const out = system.concat(kept);
  const tokensAfter = out.reduce((n, m) => n + messageTokens(m), 0);
  return { messages: out, droppedCount: messages.length - out.length, tokensBefore, tokensAfter };
}

/** Make LLM text safe and short for TTS. Cuts at a sentence boundary when over the cap. */
function sanitizeForSpeech(text, maxChars = DEFAULTS.maxReplyChars) {
  let s = String(text == null ? '' : text);
  s = s.replace(/```[\s\S]*?```/g, ' ')                       // code fences
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')                 // markdown links/images -> label (before raw URLs)
    .replace(/https?:\/\/\S+/gi, ' ')                          // raw URLs are unreadable aloud
    .replace(/[*_`#>~|]+/g, '')                                // markdown emphasis/headers/quotes
    .replace(/^\s*[-+]\s+/gm, '')                              // bullets
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '') // emoji / dingbats
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')  // control chars
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length <= maxChars) return s;
  const window = s.slice(0, maxChars);
  const cut = Math.max(window.lastIndexOf('. '), window.lastIndexOf('? '), window.lastIndexOf('! '));
  if (cut >= Math.floor(maxChars * 0.4)) return window.slice(0, cut + 1).trim();
  const sp = window.lastIndexOf(' ');
  return (sp > 0 ? window.slice(0, sp) : window).trim() + '.';
}

/** Per-turn latency budget with an injectable clock (for deterministic tests). */
function createLatencyBudget(deadlineMs = DEFAULTS.turnDeadlineMs, now = Date.now) {
  const start = now();
  return {
    elapsedMs: () => now() - start,
    remainingMs: () => Math.max(0, deadlineMs - (now() - start)),
    exceeded: () => now() - start > deadlineMs
  };
}

/**
 * Run an async producer under a hard deadline. On timeout/error resolve with the fallback line so
 * the caller always has something to speak. Returns { text, timedOut, errored, elapsedMs }.
 */
function runWithDeadline(producer, opts = {}) {
  const deadlineMs = opts.deadlineMs == null ? DEFAULTS.turnDeadlineMs : opts.deadlineMs;
  const fallback = opts.fallbackLine || DEFAULTS.fallbackLine;
  const maxChars = opts.maxChars || DEFAULTS.maxReplyChars;
  const t0 = Date.now();
  return new Promise((resolve) => {
    let settled = false;
    const finish = (r) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(Object.assign({ elapsedMs: Date.now() - t0 }, r));
    };
    const timer = setTimeout(() => finish({ text: fallback, timedOut: true, errored: false }), deadlineMs);
    Promise.resolve().then(producer).then(
      (txt) => {
        const clean = sanitizeForSpeech(txt, maxChars);
        finish(clean ? { text: clean, timedOut: false, errored: false } : { text: fallback, timedOut: false, errored: true });
      },
      () => finish({ text: fallback, timedOut: false, errored: true })
    );
  });
}

/** One-call helper: trimmed messages + max_tokens cap ready to hand to the LLM client. */
function prepareVoiceTurn(messages, opts = {}) {
  const trimmed = trimHistoryToTokenBudget(messages, opts.historyTokenBudget || DEFAULTS.historyTokenBudget);
  return { messages: trimmed.messages, max_tokens: opts.maxReplyTokens || DEFAULTS.maxReplyTokens, stats: trimmed };
}

// ---------------------------------------------------------------------------
async function selfTest() {
  const assert = require('assert');
  let pass = 0;
  const ok = (name, cond) => { assert.ok(cond, name); pass++; console.log(`  PASS ${name}`); };

  // --- token efficiency regression: a 60-turn call must shrink >= 60% and stay within budget
  const msgs = [{ role: 'system', content: 'You are Angel, a claims intake voice agent.' }];
  for (let i = 0; i < 60; i++) {
    msgs.push({ role: 'user', content: `Turn ${i}: ` + 'caller detail '.repeat(12) });
    msgs.push({ role: 'assistant', content: `Ack ${i}. ` + 'agent reply '.repeat(8) });
  }
  msgs.push({ role: 'user', content: 'What is my claim number?' });
  const r = trimHistoryToTokenBudget(msgs, 1200);
  const sysTok = messageTokens(msgs[0]);
  ok('token budget: history fits budget (+system)', r.tokensAfter <= 1200 + sysTok);
  ok(`token efficiency: >=60% reduction (${r.tokensBefore} -> ${r.tokensAfter})`, r.tokensAfter <= r.tokensBefore * 0.4);
  ok('system prompt preserved first', r.messages[0].role === 'system');
  ok('newest user turn preserved last', r.messages[r.messages.length - 1].content === 'What is my claim number?');
  ok('no orphan assistant turn leads history', r.messages[1].role === 'user');
  const small = trimHistoryToTokenBudget(msgs.slice(0, 3), 1200);
  ok('short call untouched (0 dropped)', small.droppedCount === 0 && small.messages.length === 3);
  const huge = trimHistoryToTokenBudget([{ role: 'system', content: 's' }, { role: 'user', content: 'x'.repeat(40000) }], 100);
  ok('oversized newest turn still kept', huge.messages.length === 2);
  assert.throws(() => trimHistoryToTokenBudget('nope'), /ERR_VOICE_MESSAGES_NOT_ARRAY/); pass++; console.log('  PASS rejects non-array');
  assert.throws(() => trimHistoryToTokenBudget([], 0), /ERR_VOICE_BAD_BUDGET/); pass++; console.log('  PASS rejects bad budget');
  const prep = prepareVoiceTurn(msgs);
  ok('prepareVoiceTurn caps max_tokens at 90', prep.max_tokens === 90 && prep.messages.length < msgs.length);

  // --- TTS sanitation
  const dirty = '**Great!** 😀 See https://x.io/a for [details](http://y.z). ```code``` - item\u0007 one';
  const clean = sanitizeForSpeech(dirty);
  ok('sanitize strips markdown/url/emoji/control', !/[*`]|https?:|😀|\u0007|\]\(/.test(clean) && clean.includes('details'));
  const longTxt = 'This is a sentence. '.repeat(40);
  const cut = sanitizeForSpeech(longTxt);
  ok('sanitize caps length at sentence boundary', cut.length <= 320 && cut.endsWith('.'));
  ok('sanitize null-safe', sanitizeForSpeech(null) === '');

  // --- latency budget (injected clock => deterministic)
  let t = 1000; const clock = () => t;
  const lb = createLatencyBudget(1500, clock);
  t += 900;
  ok('latency budget: not exceeded at 900ms, 600ms remaining', !lb.exceeded() && lb.remainingMs() === 600);
  t += 700;
  ok('latency budget: exceeded at 1600ms', lb.exceeded() && lb.remainingMs() === 0);

  // --- real-timer deadline regression (audio latency): slow model => fallback within deadline+50ms
  const slow = await runWithDeadline(() => new Promise((res) => setTimeout(() => res('late answer'), 800)), { deadlineMs: 120 });
  ok(`slow producer -> fallback (timedOut, ${slow.elapsedMs}ms)`, slow.timedOut === true && slow.text === DEFAULTS.fallbackLine && slow.elapsedMs < 120 + 150);
  const fast = await runWithDeadline(async () => '**Got it.** Your claim number is 123.', { deadlineMs: 500 });
  ok('fast producer -> sanitized text, no timeout', !fast.timedOut && fast.text === 'Got it. Your claim number is 123.');
  const boom = await runWithDeadline(() => { throw new Error('llm down'); }, { deadlineMs: 500 });
  ok('throwing producer -> fallback, errored', boom.errored === true && boom.text === DEFAULTS.fallbackLine);
  const empty = await runWithDeadline(async () => '   ', { deadlineMs: 500 });
  ok('empty model output -> fallback', empty.errored === true && empty.text === DEFAULTS.fallbackLine);

  // --- zero spend: module has no network / child_process / paid-API imports
  const src = require('fs').readFileSync(__filename, 'utf8');
  const imports = (src.match(/require\(['"][^'"]+['"]\)/g) || []).map((x) => x.replace(/require\(['"]|['"]\)/g, ''));
  ok(`zero spend: only assert/fs imports (${[...new Set(imports)].join(',')})`, imports.every((m) => ['assert', 'fs'].includes(m)));

  console.log(`SELF-TEST PASS: ${pass}/${pass} assertions`);
}

if (require.main === module) {
  if (process.argv.includes('--self-test')) {
    selfTest().then(() => process.exit(0)).catch((e) => { console.error('SELF-TEST FAIL:', e && e.stack || e); process.exit(1); });
  } else {
    console.log('voice_turn_guard: library module; run with --self-test');
  }
}

module.exports = { DEFAULTS, estimateTokens, trimHistoryToTokenBudget, sanitizeForSpeech, createLatencyBudget, runWithDeadline, prepareVoiceTurn, selfTest };
