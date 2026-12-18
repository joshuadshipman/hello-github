'use strict';
/**
 * PI Intake Demo Flow Engine (SC-LEGAL-PI-INTAKE-FABLE51-01)
 *
 * Local, deterministic architecture of the live demo flow described in
 * PI_INTAKE_BOT_INTERVIEW_BLUEPRINT.md §3 and ARA_PI_INTAKE_OPERATING_SYSTEM_SOT.md:
 *   1. 2:14 AM inbound crash scenario
 *   2. 3 Intake Acceptance Criteria + 10 disqualification red flags
 *   3. SMS retainer delivery  -> DRY-RUN payload only (outbound send is Gate 3; never sent here)
 *   4. FNOL reconstruction dossier (Litify-ready summary, SVG scene diagram, CRIS stub, clinic route)
 *
 * The bot is an administrative intake conduit only: every result carries
 * attorneyReviewRequired=true (SOT Part IV — final acceptance is attorney-only).
 * Open JD decisions (8-question interview) are surfaced, not guessed.
 */

const TX_SOL_DAYS = 730;           // 2-year Texas PI statute of limitations
const TX_TORT_CLAIMS_NOTICE_DAYS = 180;
const TREATMENT_GAP_MAX_DAYS = 14;

const RED_FLAGS = [
  ['RF01_SOLE_FAULT', c => c.callerAdmitsMajorityFault === true],
  ['RF02_NO_INJURY', c => (c.injuries || []).length === 0],
  ['RF03_TREATMENT_GAP', c => c.treatmentGapDays != null && c.treatmentGapDays > TREATMENT_GAP_MAX_DAYS && !c.treatmentGapExplained],
  ['RF04_ALREADY_REPRESENTED', c => c.representedByOtherAttorney === true && !c.hasWithdrawalLetter],
  ['RF05_SOL_EXPIRED', c => c.daysSinceIncident > TX_SOL_DAYS],
  ['RF06_TORT_CLAIMS_NOTICE_EXPIRED', c => c.governmentVehicle === true && c.daysSinceIncident > TX_TORT_CLAIMS_NOTICE_DAYS],
  ['RF07_NO_INSURANCE_ANYWHERE', c => !c.atFaultHasBI && !hasFirstPartyCoverage(c)],
  ['RF08_SIGNED_RELEASE', c => c.signedReleaseOrCashedCheck === true],
  ['RF09_WORKERS_COMP_EXCLUSIVE', c => c.workersCompOnly === true],
  ['RF10_CALLER_DUI_RECKLESS', c => c.callerCitedDuiOrReckless === true],
];

function hasFirstPartyCoverage(c) {
  return ['UM', 'UIM', 'MedPay', 'PIP'].some(k => (c.callerCoverage || []).includes(k));
}

function evaluateCriteria(c) {
  const criteria = {
    C1_OTHER_DRIVER_AT_FAULT: c.otherDriverAtFault === true && c.callerAdmitsMajorityFault !== true,
    C2_SOME_INSURANCE: c.atFaultHasBI === true || hasFirstPartyCoverage(c),
    C3_MEDICAL_PATHWAY: c.acknowledgesLatentInjury === true && c.agreesToMedicalEvaluation === true && c.agreesNotToRushSettlement === true,
  };
  const redFlags = RED_FLAGS.filter(([, test]) => test(c)).map(([id]) => id);
  const allCriteria = Object.values(criteria).every(Boolean);
  const humanReview = c.callerIsMinor === true || c.callerIsPregnant === true;
  let decision;
  if (redFlags.length) decision = 'DECLINE_RED_FLAG';
  else if (!allCriteria) decision = 'NOT_ACCEPTED_CRITERIA_UNMET';
  else if (humanReview) decision = 'CONDITIONAL_ACCEPT_HUMAN_REVIEW';
  else decision = 'CONDITIONAL_ACCEPT';
  return { criteria, redFlags, decision, attorneyReviewRequired: true };
}

// SOT §E triage + geo-routing. Clinic DB is a curated mock until JD answers Q5.
const MOCK_CLINICS = [
  { id: 'DFW-ER-01', type: 'ER', name: 'Preferred ER (DFW demo)', zips: ['752', '751', '760', '761'] },
  { id: 'DFW-CHIRO-01', type: 'CHIRO_MRI_LOP', name: 'Preferred Chiro/MRI under LOP (DFW demo)', zips: ['752', '751', '760', '761'] },
  { id: 'HOU-ER-01', type: 'ER', name: 'Preferred ER (Houston demo)', zips: ['770', '772', '773', '774'] },
  { id: 'HOU-CHIRO-01', type: 'CHIRO_MRI_LOP', name: 'Preferred Chiro/MRI under LOP (Houston demo)', zips: ['770', '772', '773', '774'] },
];
const SEVERE = ['fracture', 'broken_bone', 'laceration', 'head_trauma'];

function routeClinic(c) {
  if (c.callerIsMinor || c.callerIsPregnant) return { route: 'HUMAN_REVIEW', clinic: null, reason: 'minor_or_expecting_mother' };
  const severe = (c.injuries || []).some(i => SEVERE.includes(i));
  const needsER = severe || (c.hoursSinceIncident < 48 && !c.visitedER);
  const type = needsER ? 'ER' : 'CHIRO_MRI_LOP';
  const prefix = String(c.zip || '').slice(0, 3);
  const clinic = MOCK_CLINICS.find(k => k.type === type && k.zips.includes(prefix)) || null;
  return { route: type, clinic, reason: severe ? 'severe_injury' : needsER ? 'under_48h_no_er' : 'soft_tissue_lop', dataSource: 'MOCK_CLINIC_DB_PENDING_JD_Q5' };
}

// Step 3 — SMS retainer delivery. Builds the payload; sending is Gate 3 (outbound) and is never done here.
function buildRetainerSms(c, opts = {}) {
  const link = `${opts.baseUrl || 'http://localhost:0/legal/retainer-sign'}?demo=1&intake=${encodeURIComponent(c.intakeId)}`;
  return {
    dryRun: true,
    gate: 'GATE_3_OUTBOUND_SEND_NOT_EXECUTED',
    to: c.callerPhone ? c.callerPhone.replace(/\d(?=\d{4})/g, '*') : null,
    body: `${opts.brand || '[BRAND PENDING JD Q1]'}: Your Relentless Protection Agreement is ready. Contingency only — no upfront cost. Sign here: ${link} Reply STOP to opt out.`,
    eSignProvider: opts.eSignProvider || 'PENDING_JD_Q3',
    targetSignSeconds: 45,
  };
}

const COLLISION_VECTORS = {
  rear_end: { a: [200, 120, 200, 60], b: [200, 200, 200, 130], label: 'Rear-end: V2 strikes rear of V1' },
  t_bone: { a: [60, 120, 180, 120], b: [200, 220, 200, 135], label: 'T-bone: V2 strikes side of V1' },
  head_on: { a: [200, 40, 200, 110], b: [200, 220, 200, 135], label: 'Head-on: opposing lanes' },
  sideswipe: { a: [170, 220, 170, 60], b: [230, 220, 215, 80], label: 'Sideswipe: same direction lane change' },
  left_turn: { a: [200, 220, 200, 120], b: [60, 110, 180, 120], label: 'Left-turn: V2 turns across V1 path' },
};

function sceneSvg(type) {
  const v = COLLISION_VECTORS[type];
  if (!v) throw new Error(`unknown collision type: ${type}`);
  const arrow = (p, color) => `<line x1="${p[0]}" y1="${p[1]}" x2="${p[2]}" y2="${p[3]}" stroke="${color}" stroke-width="4" marker-end="url(#h)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="260" viewBox="0 0 400 260">` +
    `<defs><marker id="h" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#111"/></marker></defs>` +
    `<rect width="400" height="260" fill="#f4f4f4"/><rect x="150" y="0" width="100" height="260" fill="#555"/>` +
    arrow(v.a, '#1f6feb') + arrow(v.b, '#d1242f') +
    `<text x="10" y="20" font-family="sans-serif" font-size="12">V1 (caller, blue) / V2 (other, red)</text>` +
    `<text x="10" y="250" font-family="sans-serif" font-size="12">${v.label}</text></svg>`;
}

function buildFnolDossier(c, evaluation, clinic) {
  return {
    intakeId: c.intakeId,
    litifySummary: {
      incidentAt: c.incidentAt,
      location: c.location,
      collisionType: c.collisionType,
      injuries: c.injuries,
      criteria: evaluation.criteria,
      redFlags: evaluation.redFlags,
      decision: evaluation.decision,
      attorneyReviewRequired: true,
      language: c.language || 'en',
    },
    sceneDiagramSvg: sceneSvg(c.collisionType),
    txdotCrisStub: { source: 'TxDOT CRIS', status: 'STUB_NOT_QUERIED', query: { crashDate: c.incidentAt.slice(0, 10), county: c.county, roadway: c.roadway } },
    clinicReferral: clinic,
    counterAdjusterShield: ['REJECT_QUICK_LOWBALL', 'NO_RECORDED_STATEMENT_WITHOUT_COUNSEL', 'NO_BLANKET_MEDICAL_AUTH'],
  };
}

// The 2:14 AM demo scenario from the blueprint (rear-end on I-35, Dallas, neck pain).
function scenario214am() {
  return {
    intakeId: 'DEMO-0214',
    incidentAt: '2026-10-20T02:14:00-05:00',
    hoursSinceIncident: 0.2, daysSinceIncident: 0,
    location: 'I-35E northbound, Dallas TX', roadway: 'IH0035E', county: 'Dallas', zip: '75207',
    collisionType: 'rear_end',
    otherDriverAtFault: true, callerAdmitsMajorityFault: false,
    atFaultHasBI: true, callerCoverage: ['PIP'],
    injuries: ['neck_pain'], visitedER: false,
    acknowledgesLatentInjury: true, agreesToMedicalEvaluation: true, agreesNotToRushSettlement: true,
    treatmentGapDays: null, representedByOtherAttorney: false, governmentVehicle: false,
    signedReleaseOrCashedCheck: false, workersCompOnly: false, callerCitedDuiOrReckless: false,
    callerIsMinor: false, callerIsPregnant: false,
    callerPhone: '+12145550100', language: 'en',
  };
}

const OPEN_JD_DECISIONS = ['Q1_BRAND_PERSONA', 'Q2_DEMO_DID', 'Q3_ESIGN_PROVIDER', 'Q4_DIAGRAM_ENGINE', 'Q5_CLINIC_DB', 'Q6_SECOND_OBJECTION_TARGET', 'Q7_PRICING', 'Q8_MCP_ROLLOUT'];

function runDemo(c = scenario214am(), opts = {}) {
  const evaluation = evaluateCriteria(c);
  const clinic = routeClinic(c);
  const accepted = evaluation.decision.startsWith('CONDITIONAL_ACCEPT');
  return {
    steps: ['INBOUND_ANSWER', 'EMPATHY_CHECKIN', 'CRITERIA_AND_RED_FLAGS', accepted ? 'AUTHORITY_CLOSE' : 'COURTEOUS_DECLINE', accepted ? 'SMS_RETAINER_DRY_RUN' : null, 'FNOL_DOSSIER'].filter(Boolean),
    evaluation,
    sms: accepted ? buildRetainerSms(c, opts) : null,
    dossier: buildFnolDossier(c, evaluation, clinic),
    openJdDecisions: OPEN_JD_DECISIONS,
  };
}

module.exports = { evaluateCriteria, routeClinic, buildRetainerSms, sceneSvg, buildFnolDossier, scenario214am, runDemo, RED_FLAGS, COLLISION_VECTORS, OPEN_JD_DECISIONS };

if (require.main === module) {
  const r = runDemo();
  const { sceneDiagramSvg, ...rest } = r.dossier;
  console.log(JSON.stringify({ ...r, dossier: { ...rest, sceneDiagramSvgBytes: sceneDiagramSvg.length } }, null, 2));
}
