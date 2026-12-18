'use strict';
const assert = require('assert');
const E = require('./pi_demo_flow_engine');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const base = () => E.scenario214am();

t('2:14 AM scenario meets all 3 criteria, no red flags, conditional accept', () => {
  const r = E.runDemo();
  assert.deepStrictEqual(Object.values(r.evaluation.criteria), [true, true, true]);
  assert.deepStrictEqual(r.evaluation.redFlags, []);
  assert.strictEqual(r.evaluation.decision, 'CONDITIONAL_ACCEPT');
  assert.strictEqual(r.evaluation.attorneyReviewRequired, true);
  assert.ok(r.steps.includes('SMS_RETAINER_DRY_RUN'));
});

t('SMS retainer is dry-run only, masked phone, STOP opt-out, no send', () => {
  const s = E.runDemo().sms;
  assert.strictEqual(s.dryRun, true);
  assert.strictEqual(s.gate, 'GATE_3_OUTBOUND_SEND_NOT_EXECUTED');
  assert.strictEqual(s.to, '+*******0100');
  assert.match(s.body, /Reply STOP/);
  assert.match(s.body, /intake=DEMO-0214/);
});

t('FNOL dossier: SVG diagram, CRIS stub, ER route for <48h no-ER caller', () => {
  const d = E.runDemo().dossier;
  assert.match(d.sceneDiagramSvg, /^<svg[\s\S]*Rear-end[\s\S]*<\/svg>$/);
  assert.strictEqual(d.txdotCrisStub.status, 'STUB_NOT_QUERIED');
  assert.strictEqual(d.txdotCrisStub.query.crashDate, '2026-10-20');
  assert.strictEqual(d.clinicReferral.route, 'ER');
  assert.strictEqual(d.clinicReferral.clinic.id, 'DFW-ER-01');
});

t('all 5 collision diagram types render', () => {
  for (const k of Object.keys(E.COLLISION_VECTORS)) assert.match(E.sceneSvg(k), /<\/svg>$/);
  assert.throws(() => E.sceneSvg('nope'));
});

t('each of the 10 red flags independently declines', () => {
  const mut = {
    RF01_SOLE_FAULT: { callerAdmitsMajorityFault: true },
    RF02_NO_INJURY: { injuries: [] },
    RF03_TREATMENT_GAP: { treatmentGapDays: 21 },
    RF04_ALREADY_REPRESENTED: { representedByOtherAttorney: true },
    RF05_SOL_EXPIRED: { daysSinceIncident: 800 },
    RF06_TORT_CLAIMS_NOTICE_EXPIRED: { governmentVehicle: true, daysSinceIncident: 200 },
    RF07_NO_INSURANCE_ANYWHERE: { atFaultHasBI: false, callerCoverage: [] },
    RF08_SIGNED_RELEASE: { signedReleaseOrCashedCheck: true },
    RF09_WORKERS_COMP_EXCLUSIVE: { workersCompOnly: true },
    RF10_CALLER_DUI_RECKLESS: { callerCitedDuiOrReckless: true },
  };
  assert.strictEqual(Object.keys(mut).length, E.RED_FLAGS.length);
  for (const [id, m] of Object.entries(mut)) {
    const r = E.runDemo({ ...base(), ...m });
    assert.ok(r.evaluation.redFlags.includes(id), id);
    assert.strictEqual(r.evaluation.decision, 'DECLINE_RED_FLAG', id);
    assert.strictEqual(r.sms, null, `${id} must not produce retainer`);
  }
});

t('explained treatment gap / withdrawal letter do not flag', () => {
  assert.deepStrictEqual(E.evaluateCriteria({ ...base(), treatmentGapDays: 21, treatmentGapExplained: true }).redFlags, []);
  assert.deepStrictEqual(E.evaluateCriteria({ ...base(), representedByOtherAttorney: true, hasWithdrawalLetter: true }).redFlags, []);
});

t('medical pathway unmet -> not accepted, no SMS', () => {
  const r = E.runDemo({ ...base(), agreesNotToRushSettlement: false });
  assert.strictEqual(r.evaluation.decision, 'NOT_ACCEPTED_CRITERIA_UNMET');
  assert.strictEqual(r.sms, null);
});

t('UM-only coverage satisfies C2', () => {
  assert.strictEqual(E.evaluateCriteria({ ...base(), atFaultHasBI: false, callerCoverage: ['UM'] }).criteria.C2_SOME_INSURANCE, true);
});

t('minor caller -> human review route', () => {
  const r = E.runDemo({ ...base(), callerIsMinor: true });
  assert.strictEqual(r.evaluation.decision, 'CONDITIONAL_ACCEPT_HUMAN_REVIEW');
  assert.strictEqual(r.dossier.clinicReferral.route, 'HUMAN_REVIEW');
});

t('soft tissue after 48h routes to chiro/MRI LOP (Houston)', () => {
  const c = E.routeClinic({ ...base(), hoursSinceIncident: 72, zip: '77002' });
  assert.strictEqual(c.route, 'CHIRO_MRI_LOP');
  assert.strictEqual(c.clinic.id, 'HOU-CHIRO-01');
});

t('8 JD interview decisions surfaced as open', () => {
  assert.strictEqual(E.runDemo().openJdDecisions.length, 8);
});

console.log(`# ${n}/11 passed`);
