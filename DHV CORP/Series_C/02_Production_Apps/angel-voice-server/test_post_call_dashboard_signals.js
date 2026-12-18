'use strict';
// Self-test for post_call_dashboard.js exports / trigger-alert routing. No network, no spend.
const assert = require('assert');
const m = require('./post_call_dashboard.js');
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

t('every documented export is defined', () => {
  for (const k of ['newCallToken','tokenMatches','recordCallArtifacts','enrichDemoCallRecord','validateAndSanitizeCallReportBeforeRelease','loadCallRecord','renderCallPage','handleDashboardRequest','persistRecordToFirestore','fetchRecordFromFirestore','toFirestoreDoc','fromFirestoreDoc','extractMultipartImageBuffer','loadRecordByShortCode','routeDashboardSignal','buildDashboardTelemetryRecord','validateDashboardTelemetryContract','checkBilingualDashboardParity','stressRouteDashboardSignals'])
    assert.strictEqual(typeof m[k], 'function', k);
});
t('token generation/compare', () => {
  const a = m.newCallToken(); assert.ok(a.length >= 32 && a !== m.newCallToken());
  assert.ok(m.tokenMatches(a, a)); assert.ok(!m.tokenMatches(a, a + 'x')); assert.ok(!m.tokenMatches('', a)); assert.ok(!m.tokenMatches(a, null));
});
t('firestore doc round trip', () => {
  const o = { a: 'x', b: 3, c: true, d: [1, 'two'], e: { f: 'g' } };
  assert.deepStrictEqual(m.fromFirestoreDoc(m.toFirestoreDoc(o)), o);
});
const cases = [
  ['Driver was injured with severe bleeding and taken by ambulance', 'SEVERITY_P0_EMERGENCY', 'en'],
  ['El conductor está herido y la ambulancia llegó', 'SEVERITY_P0_EMERGENCY', 'es'],
  ['Hit-and-run with VIN swap suspected and salvage title', 'FRAUD_GEO_ANOMALY', 'en'],
  ['Total loss due to catastrophic hail storm', 'WEATHER_CATASTROPHE_HAIL', 'en'],
  ['Daños por granizo severo', 'WEATHER_CATASTROPHE_HAIL', 'es'],
  ['Adverse driver insured with State Farm policy SF-994102', 'OSINT_CARRIER_SUBROGATION', 'en'],
  ['Cracked windshield from rock chip', 'COMPREHENSIVE_GLASS_ROADSIDE', 'en'],
  ['Low-speed rear-end collision in parking lot', 'ROUTINE_FIRST_PARTY_COLLISION', 'en'],
  ['Choque leve por detrás en el semáforo', 'ROUTINE_FIRST_PARTY_COLLISION', 'es'],
  ['Golpe leve en el estacionamiento', 'ROUTINE_FIRST_PARTY_COLLISION', 'es'],
  ['Standard dashboard summary request for verified active policy', 'DEFAULT_DASHBOARD_VIEW', 'en'],
];
for (const [txt, route, lang] of cases) t(`route ${route}/${lang}: ${txt.slice(0, 30)}`, () => {
  const r = m.routeDashboardSignal(txt);
  assert.strictEqual(r.routeId || 'DEFAULT_DASHBOARD_VIEW', route); assert.strictEqual(r.lang, lang);
});
t('injury flag object escalates P0', () => assert.strictEqual(m.routeDashboardSignal({ fnol: { injuryStatus: true } }).routeId, 'SEVERITY_P0_EMERGENCY'));
t('telemetry contract valid + rejects bad', () => {
  const rec = m.buildDashboardTelemetryRecord('Cracked windshield', 'telemetry_contract_verified', { callSid: 'CA12345678' });
  assert.ok(m.validateDashboardTelemetryContract(rec).valid);
  assert.ok(!m.validateDashboardTelemetryContract({ ...rec, matchedLang: 'fr' }).valid);
  assert.ok(!m.validateDashboardTelemetryContract(null).valid);
});
t('bilingual parity', () => assert.strictEqual(m.checkBilingualDashboardParity().parity, true));
t('stress 500 routes + contracts', () => assert.ok(m.stressRouteDashboardSignals(500).contractsValidated > 0));
t('multipart garbage does not throw', () => { m.extractMultipartImageBuffer(Buffer.from('nope'), 'multipart/form-data; boundary=x'); });
console.log(`SELF-TEST PASS ${n} checks`);
