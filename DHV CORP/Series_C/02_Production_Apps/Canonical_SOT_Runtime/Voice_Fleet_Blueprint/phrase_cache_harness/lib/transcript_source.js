'use strict';
/**
 * PHRASE-HIT-01 — single source of bot turns for all rates.
 *
 * Reads CALL_QUALITY_RECEIPT_*.json (scenarios[].transcript[], role 'bot' |
 * 'caller'). Per transcript entry the optional fields `stage` (the engine's
 * [LATENCY] stage: cache_hit | cached_greeting | cached_fallback | llm_direct |
 * llm_deferred_heartbeat), `intent`, and `fallback` (router fallback) are
 * honoured. Scenario-level `persona` and `lang` default to scenario name / 'en'.
 */
const fs = require('fs');
const path = require('path');

const CACHE_STAGES = ['cache_hit', 'cached_greeting', 'cached_fallback'];

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function loadTurns(transcriptsDir) {
  const out = { sources: [], calls: 0, turns: [] };
  if (typeof transcriptsDir !== 'string' || !transcriptsDir) return out;
  if (!fs.existsSync(transcriptsDir) || !fs.statSync(transcriptsDir).isDirectory()) return out;
  const files = fs.readdirSync(transcriptsDir)
    .filter(f => /^CALL_QUALITY_RECEIPT_.*\.json$/.test(f))
    .filter(f => fs.statSync(path.join(transcriptsDir, f)).isFile())
    .sort();
  for (const f of files) {
    let doc;
    try { doc = JSON.parse(fs.readFileSync(path.join(transcriptsDir, f), 'utf8')); } catch (e) {
      throw new Error(`unparseable transcript receipt ${f}: ${e.message}`);
    }
    out.sources.push(f);
    if (!isPlainObject(doc) || !Array.isArray(doc.scenarios)) continue;
    for (const [si, sc] of doc.scenarios.entries()) {
      if (!isPlainObject(sc)) continue;
      const callId = `${f}#${sc.name || si}`;
      const persona = sc.persona || sc.name || callId;
      const lang = sc.lang || 'en';
      let botIndex = 0;
      let precedingCaller = null;
      const callerTexts = [];
      let hadBot = false;
      const transcript = Array.isArray(sc.transcript) ? sc.transcript : [];
      for (const e of transcript) {
        if (!isPlainObject(e)) continue;
        if (e.role === 'caller' || e.role === 'user') {
          precedingCaller = String(e.text || '');
          callerTexts.push(precedingCaller);
          continue;
        }
        if (e.role !== 'bot') continue;
        hadBot = true;
        out.turns.push({
          callId, persona, lang, index: botIndex++, text: String(e.text || ''),
          precedingCaller, callerTexts: callerTexts.slice(),
          stage: e.stage || null, intent: e.intent || null, fallback: !!e.fallback,
        });
        precedingCaller = null;
      }
      if (hadBot) out.calls++;
    }
  }
  return out;
}

module.exports = { loadTurns, CACHE_STAGES };
