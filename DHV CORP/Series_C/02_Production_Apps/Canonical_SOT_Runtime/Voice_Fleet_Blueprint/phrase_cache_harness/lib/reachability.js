'use strict';
/**
 * PHRASE-HIT-01 — what the CURRENT matcher can serve, derived from the code.
 *
 * Loads the phrase-cache runtime module and probes its three call sites
 * (greeting at turn 0, fallbackLine on router fallback, matchTurn mid-call)
 * per turn. Nothing here is a hardcoded intent list: extend matchTurn and the
 * reachable count moves (selftest S4 proves it).
 *
 * Runtime contract probed (spec §0 / phrase_cache_runtime.js):
 *   enabled() · greeting(persona, lang) · fallbackLine(persona, lang)
 *   matchTurn(persona, callerUtterance, lang) → { intent, text } | string | null
 *   PERSONA_MAP | PERSONA_TO_SPECIALIST : { <persona>: <SPECIALIST> }
 */
const path = require('path');

function loadRuntime(runtimePath) {
  const abs = path.resolve(runtimePath);
  // Probing needs the env gate open in THIS process only. No file or config write.
  process.env.PHRASE_CACHE_ENABLED = 'true';
  delete require.cache[require.resolve(abs)];
  return require(abs);
}

function personaMap(rt) {
  return rt.PERSONA_MAP || rt.PERSONA_TO_SPECIALIST || {};
}

function intentOf(result, fallbackIntent) {
  if (!result) return null;
  if (typeof result === 'string') return result.trim() ? fallbackIntent : null;
  if (typeof result === 'object') return result.intent || fallbackIntent;
  return null;
}

function safe(fn) {
  try { return fn(); } catch (_) { return null; }
}

/** Intent the runtime would serve for this bot turn, or null. */
function servableIntent(rt, turn) {
  if (turn.index === 0 && typeof rt.greeting === 'function') {
    const i = intentOf(safe(() => rt.greeting(turn.persona, turn.lang)), 'greeting');
    if (i) return { intent: i, site: 'greeting' };
  }
  if (turn.fallback && typeof rt.fallbackLine === 'function') {
    const i = intentOf(safe(() => rt.fallbackLine(turn.persona, turn.lang)), 'didnt_catch');
    if (i) return { intent: i, site: 'fallbackLine' };
  }
  if (turn.precedingCaller && typeof rt.matchTurn === 'function') {
    const i = intentOf(safe(() => rt.matchTurn(turn.persona, turn.precedingCaller, turn.lang)), null);
    if (i) return { intent: i, site: 'matchTurn' };
  }
  return null;
}

/** Aggregate reachable-intent set over a list of turns (used by the gate's unresolvable check). */
function reachableIntentSet(rt, turns) {
  const set = new Set();
  for (const t of turns) {
    const s = servableIntent(rt, t);
    if (s) set.add(s.intent);
  }
  return set;
}

module.exports = { loadRuntime, personaMap, servableIntent, reachableIntentSet };
