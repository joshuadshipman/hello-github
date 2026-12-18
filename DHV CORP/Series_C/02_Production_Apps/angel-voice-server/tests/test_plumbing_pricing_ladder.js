'use strict';
// Item 6: the permitted plumbing price points are Standard 249, Team + AxiRate 449, Founding (no number), Multi-truck custom quote.
// No 99 / 100 / 199 / 299 / 499 figures, no 14-day free trial, no 5-job guarantee anywhere in plumbing-reachable copy. Local only.
process.env.UAT_SIDE_EFFECTS = 'off'; process.env.SKIP_ARCHIVE_DISK_IO = 'true';
const assert = require('assert');
const E = require('./_plumb_env');
const { ck, done } = E.runner('pricing_ladder');
const queueUntouched = E.guardQueue();
const tiers = require(E.path.join(E.SPEC_DIR, 'trades_pricing_tiers.js'));
const RETIRED = /\$\s?(?:99|100|149|199|299|499)\b|\b(?:14|fourteen)[- ]day\b|free trial|\bzero[- ]card\b|prueba gratu|14 d[ií]as|five[- ]job|5[- ]job/i;
const dollars = t => (String(t).match(/\$\s?\d[\d,]*/g) || []).map(x => x.replace(/\s/g, ''));
const LADDER = new Set(['$249', '$449']);
function allStrings(o, out, seen) {
  out = out || []; seen = seen || new Set();
  if (o == null || seen.has(o)) return out;
  if (typeof o === 'string') { out.push(o); return out; }
  if (typeof o === 'function') return out;
  if (typeof o === 'object') { seen.add(o); for (const k of Object.keys(o)) { out.push(k); allStrings(o[k], out, seen); } }
  return out;
}
ck('tiers module: every string in the exported pricing data has no retired price/trial text', () => {
  const bad = allStrings(Object.assign({}, tiers)).filter(s => RETIRED.test(s));
  assert.deepStrictEqual(bad.slice(0, 5), [], 'retired pricing in tiers data');
});
ck('tiers module: the only dollar amounts anywhere in the data are 249 and 449', () => {
  const found = new Set(allStrings(Object.assign({}, tiers)).flatMap(dollars));
  for (const d of found) assert.ok(LADDER.has(d), 'unexpected price ' + d);
  assert.ok(found.has('$249') && found.has('$449'), 'ladder prices missing: ' + [...found]);
});
ck('tiers module: Founding tier exists with NO public number', () => {
  const f = (tiers.TIER_BY_ID && tiers.TIER_BY_ID.founding) || null;
  assert.ok(f, 'founding tier missing');
  assert.ok(f.monthlyUsd == null && f.priceMinMonthly == null && f.priceMaxMonthly == null, 'founding has a number');
});
ck('tiers module: pricingAnswer (EN+ES) states only the ladder', () => {
  const fn = tiers.pricingAnswer;
  assert.strictEqual(typeof fn, 'function', 'pricingAnswer missing');
  for (const lang of ['en', 'es']) {
    for (const q of ['how much does it cost', 'what is the founding rate', 'what about multiple trucks', 'is there a free trial']) {
      let a; try { a = fn({ question: q, lang, trucks: q.includes('trucks') ? 4 : 1 }); } catch (_) { a = fn(q, lang); }
      const txt = typeof a === 'string' ? a : JSON.stringify(a);
      assert.ok(!RETIRED.test(txt), lang + ' / ' + q + ' => retired pricing: ' + txt.slice(0, 200));
      for (const d of dollars(txt)) assert.ok(LADDER.has(d), lang + ' / ' + q + ' => ' + d);
    }
  }
});
ck('engine: plumbing price question gets only ladder dollar amounts (EN + ES)', () => {
  const m = E.engines();
  for (const [lang, q] of [['en', 'how much does this cost per month'], ['es', 'cuánto cuesta al mes']]) {
    const { s } = E.plumbingSession(m);
    if (lang === 'es') m.evaluateTurn(s, '', { language: 'es', digits: '2' });
    const t = E.sp(m.evaluateTurn(s, q, { language: lang }));
    assert.ok(!RETIRED.test(t), lang + ' retired pricing in engine reply: ' + t.slice(0, 240));
    for (const d of dollars(t)) assert.ok(LADDER.has(d), lang + ' engine reply quotes ' + d + ': ' + t.slice(0, 240));
  }
});
ck('server plumbing QA path: no retired price/trial strings in the plumbing sales/QA replies', () => {
  const src = E.fs.readFileSync(E.path.join(E.APP_DIR, 'voice_webhook_server.js'), 'utf8');
  const bad = src.split('\n').map((l, i) => [i + 1, l])
    .filter(([, l]) => /(?:Q_PLUMBING_COST|Q_SKEPTICAL_ROI_OBJECTION_PLUMBING|trialSmsBody|replyText\s*=|Awesome!|Excelente decisi|Founding|\$249|\$449)/.test(l) || /^\s*(?:'|`|\?|:)\s*.*(?:\$249|Founding)/.test(l))
    .filter(([, l]) => /\$\s?(?:99|100|199|299|499)\b|14-day|14-Day|14 d[ií]as|free trial|prueba gratu/.test(l)).map(([n]) => n);
  assert.deepStrictEqual(bad, [], 'retired pricing on server lines ' + bad.join(','));
});
ck('RAG second-listener plumbing answers: no retired price/trial strings', () => {
  const src = E.fs.readFileSync(E.path.join(E.APP_DIR, 'second_listener_rag_engine.js'), 'utf8');
  const bad = src.split('\n').map((l, i) => [i + 1, l])
    .filter(([, l]) => !/^\s*(\/\/|\*)/.test(l) && /(narrator|anchor|text):/.test(l) && /\$\s?(?:99|100|199|299|499)\b|14-day|free trial|prueba gratu|14 d[ií]as|zero-card/i.test(l)).map(([n]) => n);
  assert.deepStrictEqual(bad, [], 'retired pricing in RAG answers at lines ' + bad.join(','));
});
ck('no queue rows written by the test run', () => assert.ok(queueUntouched(), 'AI_FIX_QUEUE.md changed'));
done(); process.exit(process.exitCode || 0);
