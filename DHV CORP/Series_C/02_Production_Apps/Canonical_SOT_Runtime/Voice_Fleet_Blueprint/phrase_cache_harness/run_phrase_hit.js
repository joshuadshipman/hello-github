#!/usr/bin/env node
'use strict';
/**
 * PHRASE-HIT-01 — Voice phrase-cache hit-rate & coverage harness.
 *
 *   --gate      AC-5 conformance gate. Exit 1 when any violation (RED today, by design).
 *   --measure   AC-1..4 observed / reachable / corpus-ceiling / dynamic partition.
 *               Exit 3 substrate absent · exit 4 local scorer unavailable · exit 5 partition broken.
 *               No receipt is written on any non-zero exit.
 *   --all       gate then measure; exit = first non-zero.
 *
 * Overrides: --corpus <dir> --transcripts <dir> --runtime <file> --sot <file>
 *            --results <dir> --ollama-url <url> --model <name> --provenance <tag>
 *
 * $0: local Ollama only. Never wires the cache, never writes Twilio/routing config.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const { runGate, COMPLIANCE_INTENTS } = require('./lib/coverage_gate');
const { loadRuntime, personaMap, servableIntent, reachableIntentSet } = require('./lib/reachability');
const { loadTurns, CACHE_STAGES } = require('./lib/transcript_source');
const { classifyTurn, assertScorer, ScorerUnavailable, DEFAULT_OLLAMA_URL, DEFAULT_MODEL } = require('./lib/turn_classifier');

const BLUEPRINT = path.resolve(__dirname, '..');
const SERIES_C = path.resolve(__dirname, '..', '..', '..');
const TOTAL_SPECIALISTS = 25;

function parseArgs(argv) {
  const a = { mode: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--gate' || k === '--measure' || k === '--all') a.mode = k.slice(2);
    else if (k.startsWith('--')) a[k.slice(2)] = argv[++i];
  }
  return {
    mode: a.mode,
    corpus: path.resolve(a.corpus || path.join(BLUEPRINT, 'phrase_cache')),
    transcripts: path.resolve(a.transcripts || path.join(BLUEPRINT, 'call_quality_harness', 'results')),
    runtime: path.resolve(a.runtime || path.join(SERIES_C, '02_Production_Apps', 'Enterprise_Core', 'Brains', 'phrase_cache_runtime.js')),
    runCallQuality: path.join(BLUEPRINT, 'call_quality_harness', 'run_call_quality.js'),
    sot: path.resolve(a.sot || path.join(os.homedir(), 'scripts', 'voice_phrase_cache', 'phrase_cache_intents.json')),
    results: path.resolve(a.results || path.join(__dirname, 'results')),
    ollamaUrl: a['ollama-url'] || DEFAULT_OLLAMA_URL,
    model: a.model || DEFAULT_MODEL,
    provenance: a.provenance || 'synthetic-uat',
  };
}

function loadSot(p) {
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (!Array.isArray(j.intents) || !j.intents.length) throw new Error(`SOT ${p} has no intents[]`);
  return j.intents;
}

const pct = (n, d) => (d ? ((100 * n) / d).toFixed(1) : '0.0');

// ---------------------------------------------------------------- gate
const PROBE_UTTERANCES = {
  en: ['Okay thank you goodbye', 'Can you hold on a second', 'Sorry, what did you say?', 'I think I have the wrong number', 'How much does it cost?', 'This is an emergency', 'Please stop calling me', 'Is this call recorded?', 'Am I talking to a robot?'],
  es: ['Gracias, adiós', 'Un momento por favor', '¿Perdón, qué dijo?', 'Creo que me equivoqué de número', '¿Cuánto cuesta?', 'Es una emergencia', 'No me llamen más', '¿Se está grabando la llamada?', '¿Hablo con un robot?'],
};

function gateReachable(opts) {
  if (!fs.existsSync(opts.runtime)) return { set: new Set(), source: `runtime absent (${opts.runtime}) — unresolvable-at-runtime check has no reachable intents to test` };
  const rt = loadRuntime(opts.runtime);
  const probes = [];
  for (const persona of Object.keys(personaMap(rt))) {
    for (const lang of Object.keys(PROBE_UTTERANCES)) {
      probes.push({ persona, lang, index: 0, fallback: true, precedingCaller: null });
      for (const u of PROBE_UTTERANCES[lang]) probes.push({ persona, lang, index: 1, fallback: false, precedingCaller: u });
    }
  }
  return { set: reachableIntentSet(rt, probes), source: opts.runtime };
}

function gate(opts) {
  const sot = loadSot(opts.sot);
  const reach = gateReachable(opts);
  let approvalState = {};
  const ap = path.join(__dirname, 'results', 'APPROVAL_STATE.json');
  if (fs.existsSync(ap)) approvalState = JSON.parse(fs.readFileSync(ap, 'utf8'));
  const r = runGate({
    corpusDir: opts.corpus, sotIntents: sot.map(i => i.id), sotPath: opts.sot,
    reachableIntents: reach.set, runCallQualityPath: opts.runCallQuality, approvalState,
  });
  console.log(`[GATE] corpus: ${opts.corpus}`);
  console.log(`[GATE] SOT: ${opts.sot} (${sot.length} intents; compliance required: ${COMPLIANCE_INTENTS.join(', ')})`);
  console.log(`[GATE] reachable intents from: ${reach.source} → [${[...reach.set].join(', ')}]`);
  console.log(`[GATE] HYPE_RE source: ${r.hypeReSource}`);
  for (const v of r.violations) console.log(`[GATE] ${v.id} — ${v.reason}`);
  if (r.violations.length) {
    console.log(`[GATE] FAIL: ${r.files} files, ${r.violations.length} violations across ${r.filesWithViolations} files/sources`);
    return 1;
  }
  console.log(`[GATE] PASS: ${r.files} files, 0 violations`);
  return 0;
}

// ---------------------------------------------------------------- measure
async function measure(opts) {
  const sot = loadSot(opts.sot);
  const sotIds = sot.map(i => i.id);

  const missing = [];
  if (!fs.existsSync(opts.runtime)) missing.push(`runtime ${opts.runtime}`);
  const src = loadTurns(opts.transcripts);
  if (!src.turns.length) missing.push(`bot turns: no CALL_QUALITY_RECEIPT_*.json with scenarios[].transcript[] under ${opts.transcripts}`);
  if (missing.length) {
    console.error(`[PHRASE-HIT] FATAL: measurement substrate absent — refusing to write a receipt:\n  - ${missing.join('\n  - ')}`);
    return 3;
  }

  try { await assertScorer(opts.ollamaUrl, opts.model); } catch (e) {
    if (e instanceof ScorerUnavailable) { console.error(e.message); return 4; }
    throw e;
  }

  const rt = loadRuntime(opts.runtime);
  const pmap = personaMap(rt);
  const corpusPresent = fs.existsSync(opts.corpus);

  const blankIntent = () => ({ observed: 0, reachable: 0, corpusCeiling: 0 });
  const byIntent = Object.fromEntries(sotIds.map(id => [id, blankIntent()]));
  const absentIntents = Object.fromEntries(COMPLIANCE_INTENTS.map(id => [id, 0]));
  const bySpecialist = {};
  const byLanguage = {};
  const b = { observed: 0, reachableOnly: 0, corpusOnly: 0, corpusOnlyAsMapped: 0, dynamic: 0, absent: 0 };
  const misses = [];

  for (const t of src.turns) {
    const spec = pmap[t.persona] || `UNMAPPED:${t.persona}`;
    const bs = (bySpecialist[spec] = bySpecialist[spec] || { turns: 0, observed: 0, reachable: 0, corpusCeiling: 0 });
    const bl = (byLanguage[t.lang] = byLanguage[t.lang] || { turns: 0, observed: 0, reachable: 0, corpusCeiling: 0 });
    bs.turns++; bl.turns++;
    const bump = (intent, level) => {
      const levels = { observed: ['observed', 'reachable', 'corpusCeiling'], reachable: ['reachable', 'corpusCeiling'], corpusCeiling: ['corpusCeiling'] }[level];
      for (const l of levels) { bs[l]++; bl[l]++; if (byIntent[intent]) byIntent[intent][l]++; }
    };

    const served = servableIntent(rt, t);
    if (t.stage && CACHE_STAGES.includes(t.stage)) {
      b.observed++;
      bump(t.intent || (served && served.intent) || (t.stage === 'cached_greeting' ? 'greeting' : t.stage === 'cached_fallback' ? 'didnt_catch' : null), 'observed');
      continue;
    }
    if (served) {
      b.reachableOnly++;
      bump(served.intent, 'reachable');
      misses.push({ callId: t.callId, index: t.index, text: t.text, class: 'cacheable_reachable_not_served', intent: served.intent, reason: `runtime ${served.site} serves ${served.intent}; engine did not log a cache stage` });
      continue;
    }
    const c = await classifyTurn(t, sot, { url: opts.ollamaUrl, model: opts.model }).catch(e => { if (e instanceof ScorerUnavailable) return e; throw e; });
    if (c instanceof ScorerUnavailable) { console.error(c.message); return 4; }
    misses.push({ callId: t.callId, index: t.index, text: t.text, class: c.cls, intent: c.intent, reason: c.reason });
    if (c.cls === 'cacheable_unreachable') {
      b.corpusOnly++;
      if (pmap[t.persona]) b.corpusOnlyAsMapped++;
      bump(c.intent, 'corpusCeiling');
    } else if (c.cls === 'cacheable_absent') {
      b.absent++; absentIntents[c.intent]++;
    } else {
      b.dynamic++;
    }
  }

  const N = src.turns.length;
  const a = b.observed;
  const reach = a + b.reachableOnly;
  const ceil = reach + b.corpusOnly;
  const ceilMapped = reach + b.corpusOnlyAsMapped;
  const d = b.dynamic;
  const e = b.absent;
  const sums = a + (reach - a) + (ceil - reach) + d + e === N;
  const ordered = a <= reach && reach <= ceil && ceilMapped <= ceil;
  const intentsComplete = sotIds.every(id => id in byIntent) && Object.keys(byIntent).length === sotIds.length;

  console.log(`[PHRASE-HIT] transcripts analysed: ${N} bot turns across ${src.calls} calls (${src.sources.length} receipt files, provenance ${opts.provenance})`);
  console.log(`[PHRASE-HIT] observed hit rate   : ${a}/${N}  (${pct(a, N)}%)  <- instrumented cache_hit + cached_greeting + cached_fallback`);
  console.log(`[PHRASE-HIT] reachable ceiling   : ${reach}/${N}  (${pct(reach, N)}%)  <- current matcher, derived from runtime code`);
  console.log(`[PHRASE-HIT] corpus ceiling      : ${ceil}/${N}  (${pct(ceil, N)}%)  <- all ${sotIds.length} intents, matcher extended, all specialists mapped`);
  console.log(`[PHRASE-HIT]   as-mapped ceiling : ${ceilMapped}/${N}  (${pct(ceilMapped, N)}%)  <- only personas in the runtime map`);
  console.log(`[PHRASE-HIT] genuinely dynamic   : ${d}/${N}  (${pct(d, N)}%)  <- caller-specific, never cacheable`);
  console.log(`[PHRASE-HIT] cacheable, absent   : ${e}/${N}  (${pct(e, N)}%)  <- intent the corpus lacks (compliance)`);
  if (!sums || !ordered || !intentsComplete) {
    console.error(`[PHRASE-HIT] FATAL: partition invariant broken — sums=${sums} ordered=${ordered} byIntent24=${intentsComplete}; no receipt written`);
    return 5;
  }
  console.log(`[PHRASE-HIT] a + (b-a) + (c-b) + d + e == N   OK`);

  const mappedSpecs = new Set(Object.values(pmap));
  const headline = `The phrase cache serves ${pct(a, N)}% of bot turns today. Its current matcher tops out at ${pct(reach, N)}%. ` +
    `The ${sotIds.length}-intent corpus could serve ${pct(ceil, N)}% if the matcher were extended — a ${(Number(pct(ceil, N)) - Number(pct(reach, N))).toFixed(1)} point ` +
    `gap worth an unsized amount of engineering (n=${N} ${opts.provenance} turns; not a COGS basis). ${pct(d, N)}% of turns can never be cached.`;

  const runTag = new Date().toISOString().replace(/[:.]/g, '-');
  const receipt = {
    item: 'PHRASE-HIT-01', runTag, generatedAt: new Date().toISOString(),
    transcriptProvenance: opts.provenance,
    cogsWarning: 'Ratio on a thin transcript base. Do NOT book a TTS-savings COGS assumption from this number.',
    inputs: { transcripts: opts.transcripts, sources: src.sources, runtime: opts.runtime, sot: opts.sot, corpus: opts.corpus, corpusPresent },
    scorer: { url: opts.ollamaUrl, model: opts.model, paidCalls: 0 },
    n: { turns: N, calls: src.calls },
    rates: {
      observed: { n: a, pct: Number(pct(a, N)) },
      reachableCeiling: { n: reach, pct: Number(pct(reach, N)) },
      corpusCeiling: { n: ceil, pct: Number(pct(ceil, N)) },
      corpusCeilingAsMapped: { n: ceilMapped, pct: Number(pct(ceilMapped, N)) },
      genuinelyDynamic: { n: d, pct: Number(pct(d, N)) },
      cacheableAbsent: { n: e, pct: Number(pct(e, N)) },
    },
    partitionCheck: 'a + (b-a) + (c-b) + d + e == N',
    personaCoverage: `${mappedSpecs.size}/${TOTAL_SPECIALISTS} specialists mapped`,
    byIntent, absentIntents, bySpecialist, byLanguage, misses,
    latencyVerdict: `not run — AC-6 needs call_quality_harness/run_call_quality.js (${fs.existsSync(opts.runCallQuality) ? 'present, not invoked by --measure' : 'absent from estate'})`,
    headline,
  };
  fs.mkdirSync(opts.results, { recursive: true });
  const receiptPath = path.join(opts.results, `PHRASE_HIT_RECEIPT_${runTag}.json`);
  fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2));
  fs.appendFileSync(path.join(opts.results, 'PHRASE_HIT_LEDGER.jsonl'), JSON.stringify({
    runTag, provenance: opts.provenance, turns: N, calls: src.calls, observed: a, reachable: reach, corpusCeiling: ceil, dynamic: d, absent: e, receipt: path.basename(receiptPath),
  }) + '\n');
  console.log(`[PHRASE-HIT] RECEIPT: ${receiptPath}`);
  console.log(`[PHRASE-HIT] ${headline}`);
  return 0;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.mode) {
    console.error('usage: node run_phrase_hit.js --gate | --measure | --all [--corpus d] [--transcripts d] [--runtime f] [--sot f] [--results d] [--ollama-url u] [--model m] [--provenance tag]');
    return 2;
  }
  if (opts.mode === 'gate') return gate(opts);
  if (opts.mode === 'measure') return measure(opts);
  const g = gate(opts);
  const m = await measure(opts);
  return g || m;
}

main().then(code => { process.exitCode = code; }, err => { console.error(`[PHRASE-HIT] FATAL: ${err.stack || err.message}`); process.exitCode = 1; });
