'use strict';
/**
 * voice_latency_budget_guard.js — INGEST-VOICE-JD-ONLY-01
 *
 * Latency + token hardening for the AA.IO voice agent core (angel-voice-server).
 * Pure, dependency-free, $0: this module performs NO network I/O and requires no
 * metered SDK. It wraps whatever LLM/TTS call the caller passes in.
 *
 * What it hardens:
 *   1. trimHistoryToBudget()  — bounds prompt tokens per turn. Keeps the system prompt
 *      and the newest turns that fit; drops the oldest middle turns first. Prompt size
 *      (and therefore time-to-first-token) stops growing linearly with call length.
 *   2. voiceMaxOutputTokens() — caps generated tokens for spoken replies (short phone
 *      answers), so TTS start latency is bounded.
 *   3. withDeadline()         — races a model call against a hard per-turn deadline.
 *      On timeout it aborts the call (AbortController) and returns a pre-baked filler
 *      line instead of leaving the caller in dead air.
 *   4. LatencyTracker         — rolling p50/p95 of turn latency with a breach flag
 *      against the configured budget, for post-call review telemetry.
 */

const DEFAULTS = Object.freeze({
  promptTokenBudget: 1800,     // max prompt tokens sent per voice turn
  minRecentTurns: 2,           // always keep at least the last N non-system messages
  maxOutputTokens: 160,        // ~2-3 spoken sentences
  turnDeadlineMs: 2500,        // hard per-turn model deadline
  p95BudgetMs: 1500,           // telemetry breach threshold
  fillerLine: 'One moment while I pull that up for you.',
});

/** Cheap deterministic token estimate (~4 chars/token, + per-message overhead). */
function estimateTokens(text) {
  if (text == null) return 0;
  const s = String(text);
  if (!s.length) return 0;
  return Math.ceil(s.length / 4);
}

function messageTokens(msg) {
  if (!msg || typeof msg !== 'object') return 0;
  const content = typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content ?? '');
  return estimateTokens(content) + 4; // role/framing overhead
}

/**
 * Trim a chat history to a prompt-token budget.
 * @param {Array<{role:string,content:any}>} messages
 * @param {{promptTokenBudget?:number,minRecentTurns?:number}} [opts]
 * @returns {{messages:Array, droppedCount:number, tokens:number, overBudget:boolean}}
 */
function trimHistoryToBudget(messages, opts = {}) {
  if (!Array.isArray(messages)) throw new TypeError('messages must be an array');
  const budget = Number.isFinite(opts.promptTokenBudget) ? opts.promptTokenBudget : DEFAULTS.promptTokenBudget;
  const minRecent = Number.isFinite(opts.minRecentTurns) ? opts.minRecentTurns : DEFAULTS.minRecentTurns;
  if (budget <= 0) throw new RangeError('promptTokenBudget must be > 0');

  const system = messages.filter(m => m && m.role === 'system');
  const convo = messages.filter(m => m && m.role !== 'system');

  let used = system.reduce((n, m) => n + messageTokens(m), 0);
  const kept = [];
  for (let i = convo.length - 1; i >= 0; i--) {
    const t = messageTokens(convo[i]);
    const mustKeep = kept.length < minRecent;
    if (!mustKeep && used + t > budget) break;
    kept.unshift(convo[i]);
    used += t;
  }
  return {
    messages: [...system, ...kept],
    droppedCount: convo.length - kept.length,
    tokens: used,
    overBudget: used > budget,
  };
}

/** Output-token cap for a spoken reply; never exceeds the hard voice ceiling. */
function voiceMaxOutputTokens(requested, opts = {}) {
  const ceiling = Number.isFinite(opts.maxOutputTokens) ? opts.maxOutputTokens : DEFAULTS.maxOutputTokens;
  const r = Number(requested);
  if (!Number.isFinite(r) || r <= 0) return ceiling;
  return Math.min(Math.floor(r), ceiling);
}

/**
 * Race fn(signal) against a deadline. On timeout: abort, resolve with filler.
 * @param {(signal:AbortSignal)=>Promise<any>} fn
 * @param {{turnDeadlineMs?:number, fillerLine?:string, now?:()=>number}} [opts]
 * @returns {Promise<{value:any, timedOut:boolean, error:Error|null, latencyMs:number}>}
 */
async function withDeadline(fn, opts = {}) {
  if (typeof fn !== 'function') throw new TypeError('fn must be a function');
  const deadline = Number.isFinite(opts.turnDeadlineMs) ? opts.turnDeadlineMs : DEFAULTS.turnDeadlineMs;
  const filler = opts.fillerLine || DEFAULTS.fillerLine;
  const now = opts.now || (() => Date.now());
  const ac = new AbortController();
  const t0 = now();
  let timer;
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => { ac.abort(); resolve({ __timeout: true }); }, deadline);
  });
  try {
    const out = await Promise.race([Promise.resolve().then(() => fn(ac.signal)), timeout]);
    const latencyMs = now() - t0;
    if (out && out.__timeout) return { value: filler, timedOut: true, error: null, latencyMs };
    return { value: out, timedOut: false, error: null, latencyMs };
  } catch (err) {
    return { value: filler, timedOut: false, error: err, latencyMs: now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

class LatencyTracker {
  constructor(opts = {}) {
    this.window = Number.isFinite(opts.window) ? opts.window : 200;
    this.p95BudgetMs = Number.isFinite(opts.p95BudgetMs) ? opts.p95BudgetMs : DEFAULTS.p95BudgetMs;
    this.samples = [];
  }
  record(ms) {
    const v = Number(ms);
    if (!Number.isFinite(v) || v < 0) return;
    this.samples.push(v);
    if (this.samples.length > this.window) this.samples.shift();
  }
  percentile(p) {
    if (!this.samples.length) return 0;
    const s = [...this.samples].sort((a, b) => a - b);
    const idx = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
    return s[idx];
  }
  summary() {
    const p95 = this.percentile(95);
    return { count: this.samples.length, p50: this.percentile(50), p95, budgetMs: this.p95BudgetMs, breach: p95 > this.p95BudgetMs };
  }
}

module.exports = {
  DEFAULTS, estimateTokens, messageTokens, trimHistoryToBudget,
  voiceMaxOutputTokens, withDeadline, LatencyTracker,
};
