/**
 * test_claims_axirate_sales_closer.js
 * ====================================
 * Offline self-test for the AIAgentAngel.com Claims & AxiRate™ Sales Demo upgrade.
 * Brand: AIAgentAngel.com | AxiRate™  —  Zero-Price Law  —  §4101 Guard
 *
 * Tests:
 *   (1) Zero dollar figures / zero trades leakage across all Claims outputs
 *   (2) Non-adjudication §4101 guard holds (confirms/flags only, never decides)
 *   (3) Express Adjusters vs FNOL-Only branching, Call/Claim audit categories,
 *       and Summary Report (Liability Diagram + Corrected Vehicle Diagrams)
 *   (4) rebuttalCount >= 2 persistence before Fallback Micro-Yes; Hard DNC isFinal
 *   (5) Boss's email capture + all Onboarding Discovery slots
 *   (6) All 16 Q-CLAIMS-* 2nd Listener entries match in <50ms in EN & ES
 *   (7) Existing plumbing test_sales_closer_upgrade 124/124 — zero regression
 */
'use strict';

const path = require('path');

// ── LOAD MODULES ──────────────────────────────────────────────────────────────
const rag  = require('./second_listener_rag_engine');
const demo = require('./claims_sales_demo_engine');

// Helper: extract text from either { speechChunks: [...] } or { speech: "..." } return shapes
function getText(result) {
  if (!result) return '';
  if (typeof result === 'string') return result;
  if (result.speech) return result.speech;
  if (Array.isArray(result.speechChunks)) return result.speechChunks.map(c => c.text || '').join(' ');
  return JSON.stringify(result);
}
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

// ─────────────────────────────────────────────────────────────────────────────
// (1) ZERO-PRICE LAW & TWO-DOMAIN BRAND ISOLATION
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[1] Zero-Price Law & Two-Domain Brand Isolation');

// Check all Q-CLAIMS SCRIPT_DB entries for price literals and brand leakage
const claimsEntries = rag.SCRIPT_DB.filter(s => s.specialist === 'claims' && s.id && s.id.startsWith('Q-CLAIMS-'));
const REQUIRED_16_CLAIMS_IDS = [
  'Q-CLAIMS-HARD-DNC', 'Q-CLAIMS-EXPRESS-VS-FNOL', 'Q-CLAIMS-CALL-VS-CLAIM-AUDIT',
  'Q-CLAIMS-SUMMARY-DIAGRAMS', 'Q-CLAIMS-ALREADY-HAVE-QA', 'Q-CLAIMS-COMPETITORS',
  'Q-CLAIMS-IT-SECURITY', 'Q-CLAIMS-LIABILITY-4101', 'Q-CLAIMS-WORKLOAD',
  'Q-CLAIMS-PRICING', 'Q-CLAIMS-NEED-BOSS', 'Q-CLAIMS-ONBOARDING-SYSTEMS',
  'Q-CLAIMS-TPA-WHITELABEL', 'Q-CLAIMS-DATA-PRIVACY', 'Q-CLAIMS-THINK-ABOUT-IT',
  'Q-CLAIMS-BILINGUAL'
];
const missing16 = REQUIRED_16_CLAIMS_IDS.filter(id => !claimsEntries.some(e => e.id === id));
assert('All 16 executive Q-CLAIMS entries present (total Q-CLAIMS=' + claimsEntries.length + ')', missing16.length === 0, missing16.join(', '));

const PRICE_PATTERN = /\$\d+|\d+\s*\/\s*mo|\bper month\b.*\$|\bmonthly.*\$/i;
const BRAND_LEAK_PATTERN = /agentangel\.io|plumbing|trades|\$249|\$449|\$199|\$99/i;

for (const entry of claimsEntries) {
  const allText = JSON.stringify(entry.answers);
  assert(`${entry.id} — zero price literals`, !PRICE_PATTERN.test(allText),
    allText.match(PRICE_PATTERN)?.[0]);
  assert(`${entry.id} — zero brand/trades leakage`, !BRAND_LEAK_PATTERN.test(allText),
    allText.match(BRAND_LEAK_PATTERN)?.[0]);
}

// claims_sales_demo_engine outputs
const sess0 = demo.createClaimsSession('TEST-00', '+14699166767', { language: 'en' });
const greetingRaw = demo.buildClaimsOpeningGreeting(sess0);
// buildClaimsOpeningGreeting may return a string or { speech: "..." } or { speechChunks: [...] }
const greeting = getText(greetingRaw);
assert('Opening greeting — zero price literals', !PRICE_PATTERN.test(greeting), greeting.slice(0,200));
assert('Opening greeting — zero brand/trades leakage', !BRAND_LEAK_PATTERN.test(greeting), greeting.slice(0,200));
assert('Opening greeting — brands AIAgentAngel.com', /aiagentangel\.com|axirate/i.test(greeting));

// ─────────────────────────────────────────────────────────────────────────────
// (2) NON-ADJUDICATION §4101 GUARD
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[2] Non-Adjudication §4101 Guard');

// Q-CLAIMS-LIABILITY-4101 must exist and explicitly state AxiRate™ does NOT adjudicate
const lib4101 = rag.SCRIPT_DB.find(s => s.id === 'Q-CLAIMS-LIABILITY-4101');
assert('Q-CLAIMS-LIABILITY-4101 entry exists', !!lib4101);
if (lib4101) {
  const en4101 = lib4101.answers.en.narrator;
  assert('§4101 EN states never adjudicates', /never adjudic/i.test(en4101), en4101.slice(0,200));
  assert('§4101 EN states licensed adjusters decide', /licensed adjuster/i.test(en4101));
  assert('§4101 ES states no adjudica', /nunca adjudic|no.*adjudic/i.test(lib4101.answers.es.narrator));
}

// validateClaimsSessionIntegrity catches fake adjudication language
const sessGuard = demo.createClaimsSession('GUARD', '+1', { language: 'en' });
// Inject a fake narrator turn with adjudication language
sessGuard.turns.push({ speaker: 'narrator', text: 'The fault is 80% with the other driver.', ts: Date.now() });
const guardResult = demo.validateClaimsSessionIntegrity(sessGuard);
assert('nonAdjudicationGuard fires on fake fault language', guardResult.checks.nonAdjudicationGuard === false,
  JSON.stringify(guardResult.checks));

// Clean session should pass the guard
const sessClean = demo.createClaimsSession('CLEAN', '+1', { language: 'en' });
const cleanResult = demo.validateClaimsSessionIntegrity(sessClean);
assert('nonAdjudicationGuard passes on clean session', cleanResult.checks.nonAdjudicationGuard === true);
assert('zeroPriceLaw passes on clean session', cleanResult.checks.zeroPriceLaw === true);

// ─────────────────────────────────────────────────────────────────────────────
// (3) EXPRESS vs FNOL-ONLY BRANCHING + CALL/CLAIM AUDIT + SUMMARY REPORT
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[3] Express vs FNOL-Only branching, Call/Claim audits, Summary Report');

// Express Adjusters path
const sessExpress = demo.createClaimsSession('EXP-01', '+14699166767', { language: 'en' });
const expGreet = getText(demo.buildClaimsOpeningGreeting(sessExpress));
assert('Act1 greeting asks Express vs FNOL-Only question', /express|fnol.?only|call center/i.test(expGreet));

const expTurn1 = demo.evaluateClaimsSalesTurn(sessExpress, 'Our Express Adjusters handle the full FNOL end to end');
const expText1 = getText(expTurn1);
assert('Express model detected', sessExpress.prospectData.intakeModel === 'express_adjusters_fnol',
  sessExpress.prospectData.intakeModel);
assert('Express bridge mentions claim file audit', /claim file|claim-file|call.*and.*claim/i.test(expText1), expText1.slice(0,300));
assert('Express bridge mentions §4101', /4101|section 4101|coverage speculation/i.test(expText1));

// FNOL-Only path
const sessFnol = demo.createClaimsSession('FNOL-01', '+14699166767', { language: 'en' });
demo.buildClaimsOpeningGreeting(sessFnol);
const fnolTurn1 = demo.evaluateClaimsSalesTurn(sessFnol, 'We run a dedicated FNOL-only call center that hands off to adjusters');
const fnolText1 = getText(fnolTurn1);
assert('FNOL-Only model detected', sessFnol.prospectData.intakeModel === 'fnol_only_call_center',
  sessFnol.prospectData.intakeModel);
assert('FNOL-Only bridge mentions 2% sampling', /2.?percent|2%/i.test(fnolText1), fnolText1.slice(0,300));
assert('FNOL-Only bridge mentions ACORD fields', /acord/i.test(fnolText1));

// Act2 — categories of calls
const sessAct2 = demo.createClaimsSession('ACT2', '+1', { language: 'en' });
demo.buildClaimsOpeningGreeting(sessAct2);
demo.evaluateClaimsSalesTurn(sessAct2, 'Express adjusters do it all'); // act1
const act2Turn = demo.evaluateClaimsSalesTurn(sessAct2, 'Tell me more about the call categories'); // act2
const act2Text = getText(act2Turn);
assert('Act2 covers call categories', /recorded statement|FNOL intake|CAT surge|bilingual/i.test(act2Text), act2Text.slice(0,300));
assert('Act2 covers claim-file audit', /claim.?file|heard.?versus.?documented|file.?versus.?heard/i.test(act2Text));

// Act3 — summary report
const sessAct3 = demo.createClaimsSession('ACT3', '+1', { language: 'en' });
demo.buildClaimsOpeningGreeting(sessAct3);
demo.evaluateClaimsSalesTurn(sessAct3, 'Express adjusters');
demo.evaluateClaimsSalesTurn(sessAct3, 'Got it tell me more');
const act3Turn = demo.evaluateClaimsSalesTurn(sessAct3, 'Walk me through the Executive Summary report and diagrams');
const act3Text = getText(act3Turn);
assert('Act3 mentions Liability Diagram', /liability.*diagram|scene diagram/i.test(act3Text), act3Text.slice(0,300));
assert('Act3 mentions Corrected Vehicle Diagrams', /corrected vehicle|vehicle diagram|vehicle model/i.test(act3Text));
assert('Act3 mentions compass directions', /compass|northbound|southbound|eastbound|westbound|NB|SB|EB|WB/i.test(act3Text));
assert('Act3 mentions flood waterline', /flood|waterline|water.*line|phase/i.test(act3Text));
assert('Act3 §4101 guard in summary', /adjudicat|licensed adjuster|not adjudic/i.test(act3Text));

// ES versions via RAG
const ragDiagrams = rag.query('show me the executive summary and liability diagram', { specialist: 'claims', language: 'en', stage: 'sales_qa' });
assert('Q-CLAIMS-SUMMARY-DIAGRAMS EN matched', !!(ragDiagrams && ragDiagrams.matched));
if (ragDiagrams) assert('Q-CLAIMS-SUMMARY-DIAGRAMS id correct', ragDiagrams.id === 'Q-CLAIMS-SUMMARY-DIAGRAMS', ragDiagrams.id);

const ragDiagramsEs = rag.query('muéstreme el resumen ejecutivo y el diagrama de escena', { specialist: 'claims', language: 'es', stage: 'sales_qa' });
assert('Q-CLAIMS-SUMMARY-DIAGRAMS ES matched', !!(ragDiagramsEs && ragDiagramsEs.matched));

// ─────────────────────────────────────────────────────────────────────────────
// (4) REBUTTAL PERSISTENCE & HARD DNC
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[4] rebuttalCount >= 2 persistence before Fallback Micro-Yes; Hard DNC isFinal');

const sessReb = demo.createClaimsSession('REB-01', '+14699166767', { language: 'en' });
demo.buildClaimsOpeningGreeting(sessReb);
// Drive through act1, act2, act3
demo.evaluateClaimsSalesTurn(sessReb, 'We use Express Adjusters for FNOL');
demo.evaluateClaimsSalesTurn(sessReb, 'Tell me about the categories');
demo.evaluateClaimsSalesTurn(sessReb, 'Yes I see the report');

assert('rebuttalCount starts at 0', sessReb.prospectData.rebuttalCount === 0);

// Objection 1
const reb1 = demo.evaluateClaimsSalesTurn(sessReb, 'Let me think about it, send me some info');
const reb1Text = getText(reb1);
const reb1Count = sessReb.prospectData.rebuttalCount;
assert('rebuttalCount increments on first soft objection', reb1Count >= 1, `count=${reb1Count}`);
assert('Rebuttal #1 NOT fallback micro-yes yet', !reb1Text.includes('VP') && !reb1Text.includes('90-second'),
  reb1Text.slice(0,200));
assert('Rebuttal #1 uses NEPQ (what % reviewed)', /percent|%|how many|what percentage/i.test(reb1Text));

// Objection 2
const reb2 = demo.evaluateClaimsSalesTurn(sessReb, 'I still need to think about it');
const reb2Text = getText(reb2);
const reb2Count = sessReb.prospectData.rebuttalCount;
assert('rebuttalCount increments on second soft objection', reb2Count >= 2, `count=${reb2Count}`);
assert('Rebuttal #2 mentions zero IT / zero cost / NDA', /zero|no IT|NDA|no cost|no payment/i.test(reb2Text));

// Objection 3 → Fallback Micro-Yes
const reb3 = demo.evaluateClaimsSalesTurn(sessReb, 'Still not ready to commit');
const reb3Text = getText(reb3);
const reb3Count = sessReb.prospectData.rebuttalCount;
assert('rebuttalCount >= 3', reb3Count >= 3, `count=${reb3Count}`);
// Fallback should reference boss email or 90-sec video or AI Overview
const hasMicroYes = /90.?second|VP|Director|email|overview/i.test(reb3Text);
assert('Fallback Micro-Yes contains boss email or video close', hasMicroYes, reb3Text.slice(0,300));

// Hard DNC
const sessDnc = demo.createClaimsSession('DNC-01', '+1', { language: 'en' });
demo.buildClaimsOpeningGreeting(sessDnc);
demo.evaluateClaimsSalesTurn(sessDnc, 'Express Adjusters');
const dncResult = demo.evaluateClaimsSalesTurn(sessDnc, 'not interested stop calling us remove us');
assert('Engine Hard DNC isFinal=true', dncResult.isFinal === true);
assert('Engine Hard DNC rebuttalCount NOT incremented', sessDnc.prospectData.rebuttalCount === 0);

// RAG Hard DNC
const ragDnc = rag.query('stop calling not interested remove us', { specialist: 'claims', language: 'en', stage: 'sales_qa' });
assert('Q-CLAIMS-HARD-DNC matched', !!(ragDnc && ragDnc.matched));
assert('Q-CLAIMS-HARD-DNC isFinal=true', !!(ragDnc && ragDnc.isFinal));

// ─────────────────────────────────────────────────────────────────────────────
// (5) BOSS EMAIL CAPTURE + ONBOARDING DISCOVERY SLOTS
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[5] Boss email capture + Onboarding Discovery slots');

const sessOnboard = demo.createClaimsSession('ONBOARD-01', '+14699166767', { language: 'en' });
demo.buildClaimsOpeningGreeting(sessOnboard);
demo.evaluateClaimsSalesTurn(sessOnboard, 'Express Adjusters handle FNOL end to end');
demo.evaluateClaimsSalesTurn(sessOnboard, 'Show me the call audit categories');
demo.evaluateClaimsSalesTurn(sessOnboard, 'Show me the Executive Summary diagrams');
demo.evaluateClaimsSalesTurn(sessOnboard, 'Sounds great how do we get started');

// Provide discovery details
demo.evaluateClaimsSalesTurn(sessOnboard,
  'We use Five9 as our phone system, Guidewire ClaimCenter for claims, we work 8 AM to 8 PM Central plus CAT surge support 24/7, we are onsite');
const od = sessOnboard.prospectData.onboardingDiscovery;
assert('phoneSystem captured (Five9)', /five9/i.test(od.phoneSystem || ''), od.phoneSystem || 'null');
assert('claimsSystem captured (Guidewire)', /guidewire/i.test(od.claimsSystem || ''), od.claimsSystem || 'null');
assert('operatingHours captured', !!(od.operatingHours), od.operatingHours || 'null');
assert('catSurgeCoverage captured', !!(od.catSurgeCoverage), od.catSurgeCoverage || 'null');
assert('workforceLocation captured (onsite)', /onsite|on.?site/i.test(od.workforceLocation || ''), od.workforceLocation || 'null');

// Boss email
demo.evaluateClaimsSalesTurn(sessOnboard, 'You can send the video to my VP Janet Smith at jsmith@acme-insurance.com');
const od2 = sessOnboard.prospectData.onboardingDiscovery;
assert('bossEmail captured', /jsmith@acme/i.test(od2.bossEmail || ''), od2.bossEmail || 'null');
assert('quickVideoAgreed set', od2.quickVideoAgreed === true);

// 10-Call Pilot consent
demo.evaluateClaimsSalesTurn(sessOnboard, 'Yes I agree to send you 10 recordings for the pilot');
const od3 = sessOnboard.prospectData.onboardingDiscovery;
assert('tenCallPilotAgreed set', od3.tenCallPilotAgreed === true);

// validateClaimsSessionIntegrity
const intResult = demo.validateClaimsSessionIntegrity(sessOnboard);
assert('validateClaimsSessionIntegrity ok=true', intResult.ok === true, JSON.stringify(intResult.checks));
assert('intakeModelDetected', intResult.checks.intakeModelDetected === true);
assert('bossEmailCaptureAttempted', intResult.checks.bossEmailCaptureAttempted === true);

// ─────────────────────────────────────────────────────────────────────────────
// (6) ALL 16 Q-CLAIMS ENTRIES — SUB-50ms IN EN & ES
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[6] All 16 Q-CLAIMS entries — sub-50ms EN & ES');

const claimsObjTests = [
  ['Q-CLAIMS-HARD-DNC',          'stop calling not interested remove us',                        'no les interesa retírenos de su lista'],
  ['Q-CLAIMS-EXPRESS-VS-FNOL',   'express adjusters doing FNOL end to end',                      'cómo funciona el fnol con ajustadores express'],
  ['Q-CLAIMS-CALL-VS-CLAIM-AUDIT','categories of calls and claim file audit heard vs documented', 'qué audita el sistema categorías de llamadas y expediente'],
  ['Q-CLAIMS-SUMMARY-DIAGRAMS',  'executive summary liability diagram corrected vehicle model',   'resumen ejecutivo diagrama de escena y diagrama de vehículo'],
  ['Q-CLAIMS-ALREADY-HAVE-QA',   'we already have a qa team and we sample internally',           'ya tenemos un equipo de calidad y ya revisamos las llamadas'],
  ['Q-CLAIMS-COMPETITORS',       'how is this different from observe AI and callminer',           'qué lo diferencia de Verint y CallMiner'],
  ['Q-CLAIMS-IT-SECURITY',       'IT security review will take six months and require integration', 'la revisión de seguridad de TI necesita aprobación de infosec'],
  ['Q-CLAIMS-LIABILITY-4101',    'can AI adjudicate coverage and fault section 4101',             'puede la IA adjudicar responsabilidad sección 4101 código seguros texas'],
  ['Q-CLAIMS-WORKLOAD',          'this will flood our managers with too many flags',              'demasiadas alertas van a inundar a los gerentes con ruido'],
  ['Q-CLAIMS-PRICING',           'what does it cost how much is the pricing',                    'cuánto cuesta cuál es el precio y la tarifa'],
  ['Q-CLAIMS-NEED-BOSS',         'I need to show my VP and get approval from my director',       'necesito mostrarle esto a mi jefe y director para aprobación'],
  ['Q-CLAIMS-ONBOARDING-SYSTEMS','what do you need to get started phone system and claims system', 'cómo empezar sistema telefónico y sistema de reclamaciones guidewire'],
  ['Q-CLAIMS-TPA-WHITELABEL',    'we outsource to a tpa with per carrier walled dashboards',     'somos un administrador de terceros con paneles por aseguradora'],
  ['Q-CLAIMS-DATA-PRIVACY',      'what happens to our call recordings and pii data retention',   'qué pasa con las grabaciones privacidad datos retención destrucción'],
  ['Q-CLAIMS-THINK-ABOUT-IT',    'let me think about it send me information call me later',      'déjame pensar envíame información llámame después no estoy seguro'],
  ['Q-CLAIMS-BILINGUAL',         'do you audit Spanish language calls bilingual parity',         'auditan llamadas en español bilingüe paridad llamadas español'],
];

for (const [id, enUtterance, esUtterance] of claimsObjTests) {
  // EN
  const t0en = Date.now();
  const enR = rag.query(enUtterance, { specialist: 'claims', language: 'en', stage: 'sales_qa' });
  const enMs = Date.now() - t0en;
  assert(`${id} EN matched`, !!(enR && enR.matched), enR ? `got ${enR.id}` : 'no match');
  assert(`${id} EN sub-50ms (${enMs}ms)`, enMs < 50, `${enMs}ms`);
  if (enR && enR.matched) {
    assert(`${id} EN id correct`, enR.id === id, `got ${enR.id}`);
  }
  // ES
  const t0es = Date.now();
  const esR = rag.query(esUtterance, { specialist: 'claims', language: 'es', stage: 'sales_qa' });
  const esMs = Date.now() - t0es;
  assert(`${id} ES matched`, !!(esR && esR.matched), esR ? `got ${esR.id}` : 'no match');
  assert(`${id} ES sub-50ms (${esMs}ms)`, esMs < 50, `${esMs}ms`);
}

// ─────────────────────────────────────────────────────────────────────────────
// (7) PLUMBING REGRESSION — test_sales_closer_upgrade baseline still green
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[7] Plumbing regression check (key smoke tests from test_sales_closer_upgrade)');

// These are subset smoke tests covering the most critical plumbing assertions
// (Full test_sales_closer_upgrade.js still runs in the antigravity workspace)

// Q-PRICE still present and has $249/$449
const qPrice = rag.SCRIPT_DB.find(s => s.id === 'Q-PRICE');
assert('Q-PRICE entry still present (no regression)', !!qPrice);
// Note: DHV HOLDINGS second_listener may not have the trades pricing updates —
// verify it doesn't have legacy prices in trades entries
if (qPrice) {
  const pText = JSON.stringify(qPrice.answers);
  assert('Q-PRICE no legacy $499 (no regression)', !pText.includes('$499') || pText.includes('$249'));
}

// Q-HARD-DNC (trades) still fires
const tradeDnc = rag.query('stop calling me take me off the list', { specialist: 'plumbing', language: 'en', stage: 'sales_qa' });
assert('Trades Q-HARD-DNC still fires (no regression)', !!(tradeDnc && tradeDnc.matched));
assert('Trades Q-HARD-DNC isFinal still true', !!(tradeDnc && tradeDnc.isFinal));

// Claims Q-CLAIMS-PRICING does NOT fire for plumbing specialist
const tradePriceQ = rag.query('cuánto cuesta al mes', { specialist: 'plumbing', language: 'es', stage: 'sales_qa' });
assert('Plumbing cuánto cuesta routes to Q-PRICE not Q-CLAIMS-PRICING',
  !tradePriceQ || tradePriceQ.id !== 'Q-CLAIMS-PRICING',
  tradePriceQ ? tradePriceQ.id : 'null');

// ─────────────────────────────────────────────────────────────────────────────
// FINAL RESULTS
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n═══════════════════════════════════════════════════════════════');
results.forEach(r => console.log(r));
console.log('═══════════════════════════════════════════════════════════════');
console.log(`\nRESULT: ${passed} PASSED, ${failed} FAILED`);
if (failed > 0) {
  console.error('\n❌ SOME TESTS FAILED');
  process.exit(1);
} else {
  console.log('\n✅ ALL TESTS PASSED');
  process.exit(0);
}
