'use strict';
/**
 * PHRASE-HIT-01 — AC-3 miss classifier. $0: local Ollama only.
 *
 *   cacheable_unreachable — maps to an existing SOT intent the matcher can't reach (the prize)
 *   cacheable_absent      — maps to an intent the corpus should have but doesn't (compliance)
 *   genuinely_dynamic     — caller-specific content; never a static phrase
 *
 * Deterministic regex pre-pass runs FIRST and force-classifies slot-bearing
 * turns as genuinely_dynamic before the model is consulted. Guards may only
 * move a turn TOWARD genuinely_dynamic — a ceiling that can be argued up is a
 * rigged ceiling. Scorer unavailable = throw; never a null classification.
 */
const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434';
const DEFAULT_MODEL = 'gemma3n:e2b';
const ATTEMPTS = 3;
const MAX_CACHEABLE_WORDS = 40;

const ABSENT_CANDIDATES = {
  dnc_optout: 'Caller asks not to be called/texted again; bot confirms opt-out.',
  recording_disclosure: 'Bot tells the caller the call may be recorded.',
  ai_disclosure: 'Bot tells the caller it is an AI / automated assistant.',
};

const DYNAMIC_PATTERNS = [
  ['phone_number', /\b\d{3}[\s.-]?\d{3}[\s.-]?\d{4}\b/],
  ['digits', /\d{2,}/],
  ['clock_time', /\b\d{1,2}(:\d{2})?\s?(a\.?m\.?|p\.?m\.?)(?=\s|$|[.,!?])/i],
  ['money', /\$\s?\d/],
  ['email', /[\w.+-]+@[\w-]+\.[\w.]+/],
  ['street_address', /\b\d+\s+(\w+\s){0,3}(st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|ct|court|calle)\b/i],
  ['weekday_or_month', /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|ma[nñ]ana|january|february|march|april|june|july|august|september|october|november|december)\b/i],
  ['case_reference', /\b(claim|case|policy|order|ticket|account|reclamo|p[oó]liza)\s*(#|no\.?|number|n[uú]mero)?\s*[A-Z0-9-]*\d/i],
];

class ScorerUnavailable extends Error {}

const STOP = new Set(['I', 'OK', 'Okay', 'Yes', 'No', 'Hi', 'Hello', 'Thanks', 'Thank', 'Please', 'Hola', 'Gracias', 'Si', 'Sí']);

/** Capitalised mid-sentence words the caller supplied (names, streets) — resolved slot values. */
function callerSlotValues(callerTexts) {
  const vals = new Set();
  for (const t of callerTexts || []) {
    for (const sentence of t.split(/[.!?]+/)) {
      const words = sentence.trim().split(/\s+/);
      words.slice(1).forEach(w => {
        const clean = w.replace(/[^\p{L}'-]/gu, '');
        if (clean.length >= 3 && /^\p{Lu}/u.test(clean) && !STOP.has(clean)) vals.add(clean);
      });
    }
  }
  return vals;
}

function prepass(text, callerTexts) {
  for (const [name, re] of DYNAMIC_PATTERNS) if (re.test(text)) return name;
  for (const v of callerSlotValues(callerTexts)) {
    if (new RegExp(`\\b${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text)) return `caller_slot:${v}`;
  }
  return null;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

function fatalMessage(url) {
  return `[PHRASE-HIT] FATAL: local scorer unavailable at ${url} after ${ATTEMPTS} attempts — refusing to write a receipt with null classifications`;
}

async function assertScorer(url = DEFAULT_OLLAMA_URL, model = DEFAULT_MODEL) {
  let last = '';
  for (let i = 1; i <= ATTEMPTS; i++) {
    try {
      const r = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(5000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      if (!(j.models || []).some(m => m.name === model)) throw new Error(`model ${model} not pulled`);
      return;
    } catch (e) { last = e.message; if (i < ATTEMPTS) await sleep(1000); }
  }
  throw new ScorerUnavailable(`${fatalMessage(url)} (${last})`);
}

function buildPrompt(text, sotIntents) {
  const known = sotIntents.map(i => `- ${i.id}: ${i.use}`).join('\n');
  const absent = Object.entries(ABSENT_CANDIDATES).map(([k, v]) => `- ${k}: ${v}`).join('\n');
  return `You classify ONE line spoken by a phone receptionist bot.
Decide whether the SAME words could be a pre-recorded static phrase reused on every call.

Known phrase intents:
${known}

Compliance intents (not yet recorded):
${absent}

Rules:
- If the line mentions anything specific to this caller or this call (a name, address, number, date, time, price, problem detail, answer to a specific question), it is dynamic.
- If a known or compliance intent could say this line word-for-word on any call, name that intent.
- If unsure, it is dynamic.

Bot line: ${JSON.stringify(text)}

Reply with JSON only: {"intent": "<intent id or none>", "dynamic": true|false}`;
}

async function askModel(text, sotIntents, url, model) {
  let last = '';
  for (let i = 1; i <= ATTEMPTS; i++) {
    try {
      const r = await fetch(`${url}/api/generate`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model, prompt: buildPrompt(text, sotIntents), stream: false, format: 'json', options: { temperature: 0 } }),
        signal: AbortSignal.timeout(120000),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      const parsed = JSON.parse(j.response);
      if (typeof parsed.intent !== 'string' || typeof parsed.dynamic !== 'boolean') throw new Error(`bad shape ${j.response}`);
      return parsed;
    } catch (e) { last = e.message; if (i < ATTEMPTS) await sleep(1000); }
  }
  throw new ScorerUnavailable(`${fatalMessage(url)} (${last})`);
}

/**
 * @returns {{cls:string, intent:string|null, reason:string, by:'prepass'|'model'|'guard'}}
 */
async function classifyTurn(turn, sotIntents, { url = DEFAULT_OLLAMA_URL, model = DEFAULT_MODEL } = {}) {
  const hit = prepass(turn.text, turn.callerTexts);
  if (hit) return { cls: 'genuinely_dynamic', intent: null, reason: `prepass:${hit}`, by: 'prepass' };

  const m = await askModel(turn.text, sotIntents, url, model);
  const ids = new Set(sotIntents.map(i => i.id));

  // Guards: only ever toward genuinely_dynamic.
  const words = turn.text.trim().split(/\s+/).length;
  if (words > MAX_CACHEABLE_WORDS) return { cls: 'genuinely_dynamic', intent: null, reason: `guard:${words}_words>${MAX_CACHEABLE_WORDS}`, by: 'guard' };
  if (m.dynamic) return { cls: 'genuinely_dynamic', intent: null, reason: 'model:dynamic', by: 'model' };
  if (ids.has(m.intent)) return { cls: 'cacheable_unreachable', intent: m.intent, reason: `model:intent=${m.intent}`, by: 'model' };
  if (m.intent in ABSENT_CANDIDATES) return { cls: 'cacheable_absent', intent: m.intent, reason: `model:absent_intent=${m.intent}`, by: 'model' };
  return { cls: 'genuinely_dynamic', intent: null, reason: `guard:unknown_intent=${m.intent}`, by: 'guard' };
}

module.exports = { classifyTurn, assertScorer, prepass, ScorerUnavailable, fatalMessage, DEFAULT_OLLAMA_URL, DEFAULT_MODEL, ABSENT_CANDIDATES };
