#!/usr/bin/env node
'use strict';
/**
 * PHRASE-HIT-01 selftest. Every fixture lives in os.tmpdir(); nothing here is a
 * measurement of the real cache (the real corpus/runtime/transcripts are absent
 * from the estate — S1 and S6 assert exactly that).
 *
 *   S1 real gate is RED (corpus absent + SOT lacks compliance intents)
 *   S2 seeded defects named individually; clean input untouched          (spec T2)
 *   S3 measure partition sums, 24 intents, observed ≤ reachable ≤ ceiling (T3/T4)
 *   S4 reachable count moves when matchTurn gains a branch               (T6)
 *   S5 scorer down → FATAL, non-zero, no receipt                         (AC-4/T5)
 *   S6 real measure refuses to run on absent substrate, no receipt
 *   S7 prepass forces slot-bearing turns dynamic before the model
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { prepass } = require('../lib/turn_classifier');

const CLI = path.join(__dirname, '..', 'run_phrase_hit.js');
const SOT = path.join(os.homedir(), 'scripts', 'voice_phrase_cache', 'phrase_cache_intents.json');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phrase-hit-selftest-'));
const results = [];

function run(args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', timeout: 600000 });
  return { code: r.status, out: r.stdout || '', err: r.stderr || '' };
}
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const listing = d => (fs.existsSync(d) ? fs.readdirSync(d).sort().join('|') : '<none>');

// ---------- fixtures
const sot = JSON.parse(fs.readFileSync(SOT, 'utf8')).intents;
const corpus = path.join(tmp, 'corpus');
fs.mkdirSync(corpus);
const phrases = Object.fromEntries(sot.map(i => [i.id, `Placeholder line for ${i.id.replace(/_/g, ' ')} at {business}.`]));
const good = { specialist: 'HVAC', language: 'en', status: 'DRAFT — not live until JD sign-off', phrases };
fs.writeFileSync(path.join(corpus, 'HVAC.en.json'), JSON.stringify(good, null, 2));
const seeded = JSON.parse(JSON.stringify(good));
seeded.specialist = 'PLUMBING';
seeded.phrases.greeting = '';
seeded.phrases.ask_caller_name = 'Hi, I am {bot_name}, may I have your name?';
fs.writeFileSync(path.join(corpus, 'PLUMBING.en.json'), JSON.stringify(seeded, null, 2));
const goodHash = sha(path.join(corpus, 'HVAC.en.json'));

const runtimeA = path.join(tmp, 'runtime_a.js');
const runtimeSrc = extra => `'use strict';
const PERSONA_MAP = { PLUMBING_DEMO: 'PLUMBING', HVAC: 'HVAC' };
const GOODBYE_RE = /\\b(goodbye|bye|adi[oó]s)\\b/i;
const enabled = () => process.env.PHRASE_CACHE_ENABLED === 'true';
function greeting(p) { return enabled() && PERSONA_MAP[p] ? { intent: 'greeting', text: 'Thanks for calling {business}.' } : null; }
function fallbackLine(p) { return enabled() && PERSONA_MAP[p] ? { intent: 'didnt_catch', text: 'Sorry, I did not catch that.' } : null; }
function matchTurn(p, u) {
  if (!enabled() || !PERSONA_MAP[p]) return null;
  if (GOODBYE_RE.test(u)) return { intent: 'thanks_goodbye', text: 'Thanks for calling, goodbye.' };
  ${extra}
  return null;
}
module.exports = { PERSONA_MAP, enabled, greeting, fallbackLine, matchTurn };
`;
fs.writeFileSync(runtimeA, runtimeSrc(''));
const runtimeB = path.join(tmp, 'runtime_b.js');
fs.writeFileSync(runtimeB, runtimeSrc(`if (/wrong number/i.test(u)) return { intent: 'wrong_number', text: 'No problem, you may have the wrong number.' };`));

const transcripts = path.join(tmp, 'transcripts');
fs.mkdirSync(transcripts);
fs.writeFileSync(path.join(transcripts, 'CALL_QUALITY_RECEIPT_fixture.json'), JSON.stringify({
  scenarios: [
    { name: 'PLUMBING_DEMO', lang: 'en', transcript: [
      { role: 'bot', text: 'Thanks for calling Acme Plumbing, how can I help?', stage: 'llm_direct' },
      { role: 'caller', text: 'My kitchen sink is leaking under the cabinet' },
      { role: 'bot', text: 'I can get a technician out to 412 Oak Street tomorrow at 9 am.', stage: 'llm_direct' },
      { role: 'caller', text: 'Okay thank you goodbye' },
      { role: 'bot', text: 'Thanks for calling, goodbye.', stage: 'cache_hit', intent: 'thanks_goodbye' },
    ] },
    { name: 'HVAC', lang: 'en', transcript: [
      { role: 'bot', text: 'Thanks for calling Acme Heating.', stage: 'cached_greeting' },
      { role: 'caller', text: 'Sorry I think I have the wrong number' },
      { role: 'bot', text: 'No problem, it sounds like you reached the wrong business. Have a good day.', stage: 'llm_direct' },
    ] },
  ],
}, null, 2));

(async () => {
  // S1
  const s1 = run(['--gate']);
  check('S1 real gate RED: corpus absent + SOT missing compliance intents',
    s1.code === 1 && /\[GATE\] CORPUS — ABSENT/.test(s1.out) && /\[GATE\] SOT — MISSING COMPLIANCE INTENT dnc_optout/.test(s1.out) && /FAIL:/.test(s1.out),
    `exit=${s1.code}; ${s1.out.trim().split('\n').slice(-1)[0]}`);

  // S2
  const s2 = run(['--gate', '--corpus', corpus]);
  const missingIntentLines = (s2.out.match(/MISSING INTENT (dnc_optout|recording_disclosure|ai_disclosure)/g) || []).length;
  check('S2 seeded defects named individually, clean file untouched',
    s2.code === 1 && /PLUMBING\.en\.greeting — EMPTY PHRASE/.test(s2.out) && /PLUMBING\.en\.ask_caller_name — ILLEGAL PLACEHOLDER \{bot_name\}/.test(s2.out)
      && missingIntentLines === 6 && !/HVAC\.en\.(greeting|ask_caller_name) —/.test(s2.out) && sha(path.join(corpus, 'HVAC.en.json')) === goodHash,
    `exit=${s2.code}; compliance MISSING INTENT lines=${missingIntentLines}; ${s2.out.trim().split('\n').slice(-1)[0]}`);

  // S3
  const resA = path.join(tmp, 'results_a');
  const s3 = run(['--measure', '--runtime', runtimeA, '--transcripts', transcripts, '--corpus', corpus, '--results', resA, '--provenance', 'fixture-selftest']);
  let recA = null;
  try { recA = JSON.parse(fs.readFileSync(path.join(resA, fs.readdirSync(resA).find(f => f.startsWith('PHRASE_HIT_RECEIPT_'))), 'utf8')); } catch (_) {}
  const rA = recA && recA.rates;
  check('S3 measure: partition sums, 24 byIntent ids, observed ≤ reachable ≤ ceiling',
    s3.code === 0 && /== N {3}OK/.test(s3.out) && recA && Object.keys(recA.byIntent).length === sot.length
      && rA.observed.n <= rA.reachableCeiling.n && rA.reachableCeiling.n <= rA.corpusCeiling.n
      && rA.observed.n === 2 && recA.n.turns === 5 && rA.genuinelyDynamic.n >= 1,
    `exit=${s3.code}; ${rA ? `N=${recA.n.turns} observed=${rA.observed.n} reachable=${rA.reachableCeiling.n} ceiling=${rA.corpusCeiling.n} dynamic=${rA.genuinelyDynamic.n} absent=${rA.cacheableAbsent.n}` : s3.err.trim()}`);
  if (s3.code === 0) console.log(s3.out.trim().split('\n').map(l => `    ${l}`).join('\n'));

  // S4
  const resB = path.join(tmp, 'results_b');
  const s4 = run(['--measure', '--runtime', runtimeB, '--transcripts', transcripts, '--corpus', corpus, '--results', resB, '--provenance', 'fixture-selftest']);
  let recB = null;
  try { recB = JSON.parse(fs.readFileSync(path.join(resB, fs.readdirSync(resB).find(f => f.startsWith('PHRASE_HIT_RECEIPT_'))), 'utf8')); } catch (_) {}
  check('S4 reachable tracks runtime code (extra matchTurn branch raises reachable)',
    s4.code === 0 && recA && recB && recB.rates.reachableCeiling.n === recA.rates.reachableCeiling.n + 1 && recB.byIntent.wrong_number.reachable === 1,
    `reachable A=${recA && recA.rates.reachableCeiling.n} B=${recB && recB.rates.reachableCeiling.n}`);

  // S5
  const resDown = path.join(tmp, 'results_down');
  const before = listing(resDown);
  const s5 = run(['--measure', '--runtime', runtimeA, '--transcripts', transcripts, '--results', resDown, '--ollama-url', 'http://127.0.0.1:9']);
  check('S5 scorer down → FATAL, non-zero, no receipt',
    s5.code === 4 && /\[PHRASE-HIT\] FATAL: local scorer unavailable at http:\/\/127\.0\.0\.1:9 after 3 attempts — refusing to write a receipt with null classifications/.test(s5.err) && listing(resDown) === before,
    `exit=${s5.code}; results before=${before} after=${listing(resDown)}`);

  // S6
  const realResults = path.join(__dirname, '..', 'results');
  const beforeReal = listing(realResults);
  const s6 = run(['--measure']);
  check('S6 real measure refuses on absent substrate, no receipt',
    s6.code === 3 && /measurement substrate absent/.test(s6.err) && listing(realResults) === beforeReal,
    `exit=${s6.code}; ${s6.err.trim().split('\n').join(' | ')}`);

  // S7
  const p1 = prepass('Your technician arrives at 9 am tomorrow.', []);
  const p2 = prepass('Thanks Maria, I have that noted.', ['Hi my name is Maria Lopez']);
  const p3 = prepass('Thanks for calling, goodbye.', ['Okay thank you goodbye']);
  check('S7 prepass forces slot-bearing turns dynamic, leaves static lines alone', p1 && p2 === 'caller_slot:Maria' && p3 === null, `p1=${p1} p2=${p2} p3=${p3}`);

  const failed = results.filter(r => !r.ok);
  console.log(`\nSELFTEST ${failed.length ? 'FAIL' : 'PASS'}: ${results.length - failed.length}/${results.length} (fixtures in ${tmp})`);
  if (!failed.length) fs.rmSync(tmp, { recursive: true, force: true });
  process.exitCode = failed.length ? 1 : 0;
})();
