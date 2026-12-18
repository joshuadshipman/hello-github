'use strict';
/**
 * PHRASE-HIT-01 — AC-5 coverage gate for the phrase-cache corpus.
 *
 * Reads <SPECIALIST>.<lang>.json files (shape written by
 * ~/scripts/voice_phrase_cache/generate_phrase_caches.js:380-385:
 * { specialist, language, status, phrases: { <intent>: "<text>" } })
 * and names every violation as <SPECIALIST>.<lang>[.<intent>] — <reason>.
 *
 * The gate is RED today by design: the SOT has no compliance intents, and the
 * corpus directory itself is absent from the estate. Never weaken a check to
 * turn it green — compliance wording is a legal-gated JD ruling.
 */
const fs = require('fs');
const path = require('path');

const ALLOWED_PLACEHOLDERS = new Set(['business', 'number', 'day', 'time']);
const COMPLIANCE_INTENTS = ['dnc_optout', 'recording_disclosure', 'ai_disclosure'];
const PENDING_LEGAL = 'PENDING_LEGAL';

// Local fallback used only when run_call_quality.js (the owner of HYPE_RE) is
// not on disk. The source actually used is reported in every gate result.
const LOCAL_HYPE_RE = /\$\s?\d|\b\d+\s?(dollars|d[oó]lares|usd|bucks)\b|\bguarantee[sd]?\b|\bgaranti[zc]|\b(cheapest|lowest price|best price|100%)\b/i;
const DATE_TIME_LITERAL_RE = /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|january|february|march|april|june|july|august|september|october|november|december|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b|\b\d{1,2}(:\d{2})?\s?(a\.?m\.?|p\.?m\.?)(?=\s|$|[.,!?])|\b\d{1,2}\/\d{1,2}\b/i;

// Self-identifying the bot by the business name. "my name is {business}" is
// wrong in any intent; "soy/I'm {business}" only when asking the caller's name.
const MISUSE_ANY_RE = /\b(my name is|me llamo|mi nombre es)\s+\{business\}/i;
const MISUSE_ASKNAME_RE = /\b(i'?m|i am|soy)\s+\{business\}/i;

function loadHypeRe(runCallQualityPath) {
  try {
    const src = fs.readFileSync(runCallQualityPath, 'utf8');
    const m = src.match(/const\s+HYPE_RE\s*=\s*\/(.+)\/([a-z]*)\s*;/);
    if (m) return { re: new RegExp(m[1], m[2]), source: runCallQualityPath };
    return { re: LOCAL_HYPE_RE, source: `local fallback (HYPE_RE not found in ${runCallQualityPath})` };
  } catch (_) {
    return { re: LOCAL_HYPE_RE, source: `local fallback (${runCallQualityPath} absent)` };
  }
}

function placeholders(text) {
  return [...String(text).matchAll(/\{([^{}]*)\}/g)].map(m => m[1]);
}

function checkPhrase(ctx, intent, text, out) {
  const id = `${ctx.file}.${intent}`;
  if (text === PENDING_LEGAL || text === null) {
    if (COMPLIANCE_INTENTS.includes(intent)) {
      out.push({ id, rule: 'compliance_pending', reason: `COMPLIANCE INTENT ${intent} is ${text === null ? 'null' : PENDING_LEGAL} — wording awaits JD legal ruling` });
    } else {
      out.push({ id, rule: 'non_empty', reason: 'EMPTY PHRASE (null)' });
    }
    return;
  }
  if (typeof text !== 'string' || !text.trim()) {
    out.push({ id, rule: 'non_empty', reason: 'EMPTY PHRASE' });
    return;
  }
  for (const p of placeholders(text)) {
    if (!ALLOWED_PLACEHOLDERS.has(p)) out.push({ id, rule: 'placeholder_integrity', reason: `ILLEGAL PLACEHOLDER {${p}}` });
  }
  if (MISUSE_ANY_RE.test(text) || (intent === 'ask_caller_name' && MISUSE_ASKNAME_RE.test(text))) {
    out.push({ id, rule: 'placeholder_misuse', reason: '{business} used as the bot\'s own name' });
  }
  if (ctx.reachableIntents.has(intent)) {
    const unfillable = placeholders(text).filter(p => ALLOWED_PLACEHOLDERS.has(p) && !ctx.reachableSlots.has(p));
    if (unfillable.length) {
      out.push({ id, rule: 'unresolvable_at_runtime', reason: `UNRESOLVABLE AT RUNTIME: reachable intent carries {${unfillable.join('}, {')}} — substitute() would return null and the bot says nothing` });
    }
  }
  const bare = text.replace(/\{[^{}]*\}/g, ' ');
  if (ctx.hypeRe.test(bare)) out.push({ id, rule: 'no_invented_specifics', reason: 'INVENTED SPECIFIC: price/guarantee language (HYPE_RE)' });
  if (DATE_TIME_LITERAL_RE.test(bare)) out.push({ id, rule: 'no_invented_specifics', reason: 'INVENTED SPECIFIC: concrete date/time literal outside {day}/{time}' });
}

/**
 * @param {object} o
 * @param {string} o.corpusDir
 * @param {string[]} o.sotIntents        ids from phrase_cache_intents.json
 * @param {string} o.sotPath
 * @param {Set<string>} o.reachableIntents intents the runtime can serve (reachability.js)
 * @param {Set<string>} [o.reachableSlots] slots fillable at those call sites
 * @param {string} o.runCallQualityPath
 * @param {object} [o.approvalState]     APPROVAL_STATE.json contents
 */
function runGate(o) {
  const violations = [];
  const hype = loadHypeRe(o.runCallQualityPath);
  const approval = o.approvalState || {};
  const required = [...o.sotIntents, ...COMPLIANCE_INTENTS];

  // The SOT itself: compliance intents must be defined there or no regeneration can ever add them.
  for (const c of COMPLIANCE_INTENTS) {
    if (!o.sotIntents.includes(c)) violations.push({ id: 'SOT', rule: 'compliance_intents', reason: `MISSING COMPLIANCE INTENT ${c} (${o.sotPath})` });
  }

  let files = [];
  if (!fs.existsSync(o.corpusDir)) {
    violations.push({ id: 'CORPUS', rule: 'corpus_present', reason: `ABSENT: ${o.corpusDir} does not exist — 0 of 50 expected files` });
  } else {
    files = fs.readdirSync(o.corpusDir).filter(f => /^[A-Z0-9_]+\.(en|es)\.json$/.test(f)).sort();
    if (!files.length) violations.push({ id: 'CORPUS', rule: 'corpus_present', reason: `EMPTY: ${o.corpusDir} has no <SPECIALIST>.<lang>.json files` });
  }

  for (const f of files) {
    const [, spec, lang] = f.match(/^(.+)\.(en|es)\.json$/);
    const ctx = {
      file: `${spec}.${lang}`, hypeRe: hype.re,
      reachableIntents: o.reachableIntents || new Set(),
      reachableSlots: o.reachableSlots || new Set(['business']),
    };
    let doc;
    try { doc = JSON.parse(fs.readFileSync(path.join(o.corpusDir, f), 'utf8')); } catch (e) {
      violations.push({ id: ctx.file, rule: 'parse', reason: `UNPARSEABLE JSON: ${e.message}` });
      continue;
    }
    const phrases = (doc && typeof doc.phrases === 'object' && doc.phrases) || {};
    for (const intent of required) {
      if (!(intent in phrases)) violations.push({ id: ctx.file, rule: 'intent_completeness', reason: `MISSING INTENT ${intent}` });
    }
    for (const [intent, text] of Object.entries(phrases)) {
      if (!required.includes(intent)) violations.push({ id: `${ctx.file}.${intent}`, rule: 'intent_completeness', reason: 'UNKNOWN INTENT (not in SOT)' });
      checkPhrase(ctx, intent, text, violations);
    }
    const approved = Object.entries(approval).some(([k, v]) => k.startsWith(`${ctx.file}.`) && v && v.state === 'approved');
    if (!/^DRAFT\b/.test(String(doc.status || '')) && !approved) {
      violations.push({ id: ctx.file, rule: 'status_honesty', reason: `STATUS "${doc.status}" is not DRAFT and no signed approval exists in APPROVAL_STATE.json` });
    }
  }

  const runReceipt = path.join(o.corpusDir, 'RUN_RECEIPT.json');
  if (fs.existsSync(runReceipt)) {
    try {
      const r = JSON.parse(fs.readFileSync(runReceipt, 'utf8'));
      if (!/^DRAFT\b/.test(String(r.status || ''))) violations.push({ id: 'RUN_RECEIPT', rule: 'status_honesty', reason: `STATUS "${r.status}" is not DRAFT` });
    } catch (e) { violations.push({ id: 'RUN_RECEIPT', rule: 'parse', reason: `UNPARSEABLE JSON: ${e.message}` }); }
  }

  const filesWithViolations = new Set(violations.map(v => v.id.split('.').slice(0, 2).join('.')));
  return { files: files.length, violations, filesWithViolations: filesWithViolations.size, hypeReSource: hype.source };
}

module.exports = { runGate, COMPLIANCE_INTENTS, ALLOWED_PLACEHOLDERS, PENDING_LEGAL, LOCAL_HYPE_RE, loadHypeRe };
