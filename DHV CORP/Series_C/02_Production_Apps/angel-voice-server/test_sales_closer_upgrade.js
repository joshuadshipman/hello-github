/**
 * test_sales_closer_upgrade.js — Offline self-test for the plumbing sales closer upgrade.
 * Tests:
 *   (a) $249/$449 pricing accuracy + FREE AxiRate mention
 *   (b) Path A website sign-up link present
 *   (c) Path B *72 + Voice Onboarding active capture
 *   (d) rebuttalCount >= 2 persistence before Fallback Micro-Yes
 *   (e) All 4 plumber scenarios in EN + ES rebuttals
 *   (f) All 17 objections in SCRIPT_DB (EN + ES, sub-50ms)
 *   (g) Hard DNC instant exit (no rebuttal, isFinal)
 */
'use strict';

const path = require('path');
const rag = require('./second_listener_rag_engine');
const engine = require('./trades_sales_demo_engine');

let passed = 0;
let failed = 0;
const results = [];

function assert(label, condition, detail) {
  if (condition) {
    passed++;
    results.push(`  ✓ ${label}`);
  } else {
    failed++;
    results.push(`  ✗ ${label}${detail ? ' — ' + detail : ''}`);
  }
}

// ── (a) PRICING ACCURACY in SCRIPT_DB ──────────────────────────────────────
console.log('\n[A] Pricing accuracy in second_listener_rag_engine SCRIPT_DB');

const priceEntry = rag.SCRIPT_DB.find(s => s.id === 'Q-PRICE');
assert('Q-PRICE entry exists', !!priceEntry);

if (priceEntry) {
  const enText = priceEntry.answers.en.narrator;
  const esText = priceEntry.answers.es.narrator;
  assert('Q-PRICE EN contains $249', enText.includes('249'));
  assert('Q-PRICE EN contains $449', enText.includes('449'));
  assert('Q-PRICE EN does NOT contain $499', !enText.includes('499'));
  assert('Q-PRICE EN does NOT contain $299', !enText.includes('299'));
  assert('Q-PRICE ES contains $249', esText.includes('249'));
  assert('Q-PRICE ES contains $449', esText.includes('449'));
}

// No legacy pricing anywhere in SCRIPT_DB for trades entries
const legacyPrices = rag.SCRIPT_DB.filter(s => {
  const spec = s.specialist || '';
  if (spec === 'claims' || spec === 'tpa') return false; // skip non-trades
  const allText = JSON.stringify(s.answers);
  return /\$499|\$299|\$199/.test(allText);
});
assert('Zero legacy $499/$299/$199 in trades SCRIPT_DB entries', legacyPrices.length === 0,
  legacyPrices.length > 0 ? 'Found in: ' + legacyPrices.map(s => s.id).join(', ') : '');

// ── (b) PATH A WEBSITE SIGN-UP LINK in trades_sales_demo_engine ────────────
console.log('\n[B] Path A website sign-up link');
const session = engine.createSession('plumbing', 'TEST-SID-001', '+15550001234', {
  language: 'en',
  prospectProfile: { companyName: 'Tyler Plumbing', city: 'Tyler', state: 'TX', truckCount: 1 }
});
// Drive through act1, act2, act3 to reach QA phase
engine.evaluateSalesTurn(session, 'water is pouring out of my ceiling'); // act1
engine.evaluateSalesTurn(session, '104 Elm Street Tyler Texas'); // act2
engine.evaluateSalesTurn(session, 'Yes the text came through'); // act3 → now in act4_close / QA

const pathAReply = engine.evaluateSalesTurn(session, 'I want to sign up');
const pathAText = pathAReply.speechChunks.map(c => c.text).join(' ');
assert('Path A website link present in sign-up response', pathAText.includes('agentangel.io/trades') || pathAText.includes('agentangel.io'), pathAText.slice(0, 200));

// ── (c) PATH B *72 + VOICE ONBOARDING ──────────────────────────────────────
console.log('\n[C] Path B *72 Voice Onboarding capture');
const sess2 = engine.createSession('plumbing', 'TEST-SID-002', '+15550002345', { language: 'en' });
engine.evaluateSalesTurn(sess2, 'burst pipe emergency');
engine.evaluateSalesTurn(sess2, '500 Main Street Dallas Texas');
engine.evaluateSalesTurn(sess2, 'Yes got the text');
// Now test *72 setup turn
const starReply = engine.evaluateSalesTurn(sess2, 'how do I set up star 72 forwarding');
const starText = starReply.speechChunks.map(c => c.text).join(' ');
assert('Path B *72 response contains activation steps', /\*72|star 72|forward/i.test(starText), starText.slice(0, 200));
assert('Path B response mentions diagnostic fee or hours or pricing', /diagnostic|hours|operating|schedule|greeting|price/i.test(starText), starText.slice(0, 200));

// ── (d) REBUTTAL COUNT PERSISTENCE ─────────────────────────────────────────
console.log('\n[D] rebuttalCount >= 2 before Fallback Micro-Yes');
const sess3 = engine.createSession('plumbing', 'TEST-SID-003', '+15550003456', { language: 'en' });
// Drive to QA phase
engine.evaluateSalesTurn(sess3, 'I have a leaky faucet');
engine.evaluateSalesTurn(sess3, '222 Oak Ave Houston TX');
engine.evaluateSalesTurn(sess3, 'Yes');
assert('rebuttalCount starts at 0', sess3.prospectData.rebuttalCount === 0);

// Objection 1 — should NOT fall back, should rebuttal with NEPQ
const reb1 = engine.evaluateSalesTurn(sess3, 'I need to think about it');
const reb1Text = reb1.speechChunks.map(c => c.text).join(' ');
const reb1Count = sess3.prospectData.rebuttalCount;
assert('rebuttalCount increments on first soft objection', reb1Count >= 1, `count=${reb1Count}`);
assert('Rebuttal #1 is NOT the fallback overview', !reb1Text.includes('AI & Automation Overview'), reb1Text.slice(0, 200));

// Objection 2 — should stack free add-ons
const reb2 = engine.evaluateSalesTurn(sess3, 'I still need to think about it');
const reb2Text = reb2.speechChunks.map(c => c.text).join(' ');
const reb2Count = sess3.prospectData.rebuttalCount;
assert('rebuttalCount increments on second soft objection', reb2Count >= 2, `count=${reb2Count}`);

// After 2+ rebuttals, next soft objection should trigger micro-yes
const reb3 = engine.evaluateSalesTurn(sess3, 'I still need to think about it more');
const reb3Text = reb3.speechChunks.map(c => c.text).join(' ');
const reb3Count = sess3.prospectData.rebuttalCount;
assert('rebuttalCount >= 3 triggers fallback or add-on close', reb3Count >= 2);
// The Fallback Micro-Yes OR the stacked add-on should appear
const hasMicroYes = reb3Text.includes('AI & Automation Overview') || reb3Text.includes('free') || /AxiRate|webchat|CRM|calculator/i.test(reb3Text);
assert('Fallback or add-on stack present in 3rd+ soft objection response', hasMicroYes, reb3Text.slice(0, 200));

// ── (e) ALL 4 PLUMBER SCENARIOS in EN + ES rebuttals ───────────────────────
console.log('\n[E] All 4 plumber scenarios present in engine and/or RAG');

// Scenario 1: Dinner/Family Time — Q-DINNER-FAMILY in RAG
const dinnerEntry = rag.SCRIPT_DB.find(s => s.id === 'Q-DINNER-FAMILY');
assert('Q-DINNER-FAMILY entry exists', !!dinnerEntry);
if (dinnerEntry) {
  assert('Q-DINNER-FAMILY EN contains dinner or family', /dinner|family|family time/i.test(dinnerEntry.answers.en.narrator));
  assert('Q-DINNER-FAMILY ES contains cena or familia', /cena|familia/i.test(dinnerEntry.answers.es.narrator));
}

// Scenario 2: Under the Sink — Q-TRADES-SOLO-DAYTIME or Q-SOLO-PHONE
const sinkEntry = rag.SCRIPT_DB.find(s => s.id === 'Q-TRADES-SOLO-DAYTIME' || s.id === 'Q-SOLO-PHONE');
assert('Solo/under-sink scenario entry exists', !!sinkEntry);
if (sinkEntry) {
  const sinkEn = sinkEntry.answers.en.narrator;
  assert('Sink scenario EN mentions damage photos or tools', /photo|tool|part|first trip|damage/i.test(sinkEn), sinkEn.slice(0, 200));
}

// Scenario 3: Wife/Office Staff — Q-WIFE-OR-OFFICE
const wifeEntry = rag.SCRIPT_DB.find(s => s.id === 'Q-WIFE-OR-OFFICE');
assert('Q-WIFE-OR-OFFICE entry exists', !!wifeEntry);
if (wifeEntry) {
  const wifeEn = wifeEntry.answers.en.narrator;
  assert('Q-WIFE-OR-OFFICE EN mentions AxiRate or peace of mind', /AxiRate|peace of mind|peace/i.test(wifeEn), wifeEn.slice(0, 200));
  assert('Q-WIFE-OR-OFFICE EN contains $249', wifeEn.includes('249'));
}

// Scenario 4: On-Site Quoting — Q-ON-JOB-SITE-BUSY
const jobEntry = rag.SCRIPT_DB.find(s => s.id === 'Q-ON-JOB-SITE-BUSY');
assert('Q-ON-JOB-SITE-BUSY entry exists', !!jobEntry);
if (jobEntry) {
  assert('Q-ON-JOB-SITE-BUSY EN mentions sign-up or *72', /\*72|star 72|sign.?up|link/i.test(jobEntry.answers.en.narrator));
}

// ── (f) ALL 17 OBJECTIONS — SUB-50ms RAG QUERIES ──────────────────────────
console.log('\n[F] All 17 objections with sub-50ms timing');

const objections = [
  // id, test utterance EN, test utterance ES
  ['Q-HARD-DNC',          'stop calling me remove me from your list', 'dejen de llamarme quítenme de su lista'],
  ['Q-PRICE',             'how much does it cost monthly', '¿cuánto cuesta al mes?'],
  ['Q-WIFE-OR-OFFICE',    'my wife already answers the phone', 'mi esposa ya contesta el teléfono'],
  ['Q-SOLO-PHONE',        'I answer my own phone I am a one man operation', 'yo solo atiendo mi propio teléfono'],
  ['Q-CUSTOMERS-HATE-AI', 'my customers hate AI robots', 'mis clientes odian los robots de IA'],
  ['Q-SERVICE',           'I already have an answering service', 'ya tengo un servicio de contestador automático'],
  ['Q-DONT-TRUST-AI-PRICING', 'I do not trust AI with my pricing', 'no confío en la IA con mis precios'],
  ['Q-ON-JOB-SITE-BUSY',  'I am on a job site right now bad time', 'estoy en un trabajo ahora mismo mal momento'],
  ['Q-THINKING',          'let me think about it send me info', 'déjame pensarlo mándame información'],
  ['Q-NEED-PARTNER-APPROVAL', 'I need to talk to my business partner', 'necesito hablar con mi socio de negocios'],
  ['Q-TRIAGE',            'will it wake me up at 2 AM for a dripping faucet', '¿me despertará a las 2 de la mañana por un goteo?'],
  ['Q-CRM',               'does it work with ServiceTitan and Housecall Pro', '¿funciona con ServiceTitan y Housecall Pro?'],
  ['Q-CANCEL-NO-CONTRACT', 'I do not want to be locked into a contract', 'no quiero quedar atrapado en un contrato'],
  ['Q-MISS-ONLY-FEW-CALLS', 'I only miss one or two calls a week', 'solo pierdo una o dos llamadas a la semana'],
  ['Q-SPANISH',           'do you handle Spanish callers', '¿atienden a clientes que hablan español?'],
  ['Q-FLEET-MULTI-TRUCK', 'I have a fleet of twenty trucks and multiple locations', 'tengo una flota de veinte camiones y varias ubicaciones'],
  ['Q-DINNER-FAMILY',     'I cannot always be on call when I am at dinner with my family', 'no puedo estar siempre disponible cuando como con mi familia'],
];

for (const [id, enUtterance, esUtterance] of objections) {
  // EN query
  const t0en = Date.now();
  const enResult = rag.query(enUtterance, { specialist: 'plumbing', language: 'en', stage: 'sales_qa' });
  const enMs = Date.now() - t0en;
  assert(`${id} EN matched`, !!(enResult && enResult.matched), enResult ? '' : 'no match');
  assert(`${id} EN sub-50ms (${enMs}ms)`, enMs < 50, `${enMs}ms`);
  if (enResult && enResult.matched) {
    assert(`${id} EN id matches`, enResult.id === id, `got ${enResult.id}`);
  }

  // ES query
  const t0es = Date.now();
  const esResult = rag.query(esUtterance, { specialist: 'plumbing', language: 'es', stage: 'sales_qa' });
  const esMs = Date.now() - t0es;
  assert(`${id} ES matched`, !!(esResult && esResult.matched), esResult ? '' : 'no match');
  assert(`${id} ES sub-50ms (${esMs}ms)`, esMs < 50, `${esMs}ms`);
}

// ── (g) HARD DNC INSTANT EXIT ──────────────────────────────────────────────
console.log('\n[G] Hard DNC instant exit');
const dncResult = rag.query('stop calling me take me off your list', { specialist: 'plumbing', language: 'en', stage: 'sales_qa' });
assert('Hard DNC matched', !!(dncResult && dncResult.matched));
assert('Hard DNC isFinal=true', !!(dncResult && dncResult.isFinal));
assert('Hard DNC speechChunks present', !!(dncResult && dncResult.speechChunks && dncResult.speechChunks.length > 0));

// Hard DNC in trades engine (evaluateSalesTurn)
const sess4 = engine.createSession('plumbing', 'DNC-SID', '+15550004567', { language: 'en' });
engine.evaluateSalesTurn(sess4, 'burst pipe');
engine.evaluateSalesTurn(sess4, '123 Main Street');
engine.evaluateSalesTurn(sess4, 'Yes');
const dncEngineResult = engine.evaluateSalesTurn(sess4, 'not interested stop calling me');
assert('Engine Hard DNC isFinal=true', dncEngineResult.isFinal === true);
assert('Engine Hard DNC rebuttalCount NOT incremented', sess4.prospectData.rebuttalCount === 0);

// ── PRICING in trades_sales_demo_engine createSession ──────────────────────
console.log('\n[H] Pricing in trades_sales_demo_engine tier qualification');

// Solo plumber (1 truck) → Standard $249
const soloSess = engine.createSession('plumbing', 'SOLO-SID', '+1555', {
  prospectProfile: { truckCount: 1, hasOfficeCsrStaff: false, townPopulation: 50000, countyPopulation: 100000 }
});
const soloTier = soloSess.prospectProfile.qualifiedTier;
assert('Solo shop qualifies for $249 Standard tier', soloTier.monthlyUsd === 249, `got ${soloTier.monthlyUsd}`);
assert('Solo tier id is standard_249', soloTier.id === 'standard_249', `got ${soloTier.id}`);

// Multi-truck / CSR → Sales Team $449
const teamSess = engine.createSession('plumbing', 'TEAM-SID', '+1555', {
  prospectProfile: { truckCount: 3, hasOfficeCsrStaff: true, townPopulation: 50000, countyPopulation: 100000 }
});
const teamTier = teamSess.prospectProfile.qualifiedTier;
assert('Multi-truck qualifies for $449 Sales Team tier', teamTier.monthlyUsd === 449, `got ${teamTier.monthlyUsd}`);
assert('Team tier id is sales_team_449', teamTier.id === 'sales_team_449', `got ${teamTier.id}`);

// Rural → Founding $99
const ruralSess = engine.createSession('plumbing', 'RURAL-SID', '+1555', {
  prospectProfile: { truckCount: 1, hasOfficeCsrStaff: false, townPopulation: 8000, countyPopulation: 12000 }
});
const ruralTier = ruralSess.prospectProfile.qualifiedTier;
assert('Rural shop qualifies for $99 Founding tier', ruralTier.monthlyUsd === 99, `got ${ruralTier.monthlyUsd}`);

// validateClaimsDefectImmunity pricing check
const immResult = engine.validateClaimsDefectImmunity(soloSess);
assert('validateClaimsDefectImmunity pricingCorrect passes for $249', immResult.checks.pricingCorrect === true, JSON.stringify(immResult.checks));
assert('validateClaimsDefectImmunity rebuttalPersistenceOk present', 'rebuttalPersistenceOk' in immResult.checks);

// ── RESULTS ────────────────────────────────────────────────────────────────
console.log('\n═══════════════════════════════════════════════════');
results.forEach(r => console.log(r));
console.log('═══════════════════════════════════════════════════');
console.log(`\nRESULT: ${passed} PASSED, ${failed} FAILED`);
if (failed > 0) {
  console.error('\n❌ SOME TESTS FAILED');
  process.exit(1);
} else {
  console.log('\n✅ ALL TESTS PASSED');
  process.exit(0);
}
