'use strict';
function __reqVoiceMod(rel) { try { return require(rel); } catch (e) { if (e && e.code === 'MODULE_NOT_FOUND' && rel.startsWith('./')) { return require('./angel-voice-server/' + rel.slice(2)); } throw e; } }
/**
 * axirate_scoring_rubrics_v4.js — Carrier 108 / TPA 72 / PI Legal 64 QA scoring rubrics.
 * Deterministic keyword-signal scorer: evaluates each factor against call.summaryABCD,
 * call.smsThread and call.coachingNote text so the same call always yields the same score
 * (no RNG), until real transcript NLP replaces the keyword signals.
 */

function factors(category, names) {
  return names.map((label) => ({ category, label, scored: true, flagOnly: false }));
}
function flags(category, names) {
  return names.map((label) => ({ category, label, scored: false, flagOnly: true }));
}

// ---------------------------------------------------------------------------
// CARRIER 108 RUBRIC: 72 scored CS coaching factors + flag-only red flags
// (scored:false, flag_only:true) + 36 holistic two-call factors.
// ---------------------------------------------------------------------------
const CARRIER_CS_SCORED_72 = []
  .concat(factors('Opening & Verification', ['Greeted caller within SLA', 'Verified named insured identity', 'Verified policy number', 'Verified callback number', 'Stated recording disclosure', 'Confirmed caller relationship to policy', 'Set call purpose expectation', 'Logged call start timestamp']))
  .concat(factors('Empathy & Tone', ['Acknowledged distress/injury before data capture', 'Used calm, controlled tone throughout', 'Avoided minimizing language', 'Expressed appropriate concern for safety', 'Mirrored caller urgency appropriately', 'Avoided interrupting caller narrative', 'Used caller name respectfully', 'Maintained professionalism under frustration']))
  .concat(factors('Active Listening', ['Paraphrased loss description back to caller', 'Asked clarifying follow-up questions', 'Did not read from script robotically', 'Captured caller-volunteered details', 'Confirmed understanding before moving on', 'Avoided premature conclusions about fault', 'Listened for secondary damage mentions', 'Noted emotional/medical cues for routing']))
  .concat(factors('FNOL Data Capture', ['Captured loss date/time', 'Captured loss location', 'Captured peril/cause of loss', 'Captured vehicle/property identifiers', 'Captured all occupants/injured parties', 'Captured police/fire report number if applicable', 'Captured witness contact info', 'Captured prior damage disclosure', 'Captured current location of vehicle/property', 'Captured towing/storage details']))
  .concat(factors('EXIF & Photo Compliance', ['Requested loss photos', 'Explained photo upload method', 'Verified photo GPS/timestamp plausibility', 'Flagged photo/claim location mismatch for review', 'Confirmed photo count sufficiency', 'Documented photo chain-of-custody note']))
  .concat(factors('Coverage Explanation Accuracy', ['Explained coverage without guaranteeing payment', 'Disclosed deductible accurately', 'Explained rental/ALE eligibility correctly', 'Avoided coverage opinion beyond authority', 'Explained next-steps timeline accurately', 'Explained adjuster assignment process', 'Explained SIU/SIU referral neutrally', 'Explained appraisal/mediation rights if asked']))
  .concat(factors('Call Control & Documentation', ['Kept call within target handle time', 'Avoided dead air without explanation', 'Set correct next-action expectation', 'Logged claim notes contemporaneously', 'Used compliant closing script', 'Confirmed caller has no further questions', 'Provided claim number before close', 'Documented callback commitment with date/time']))
  .concat(factors('Compliance & Escalation', ['Did not admit liability', 'Did not discuss unrelated claimants PII', 'Escalated TX §4101 Preliminary trigger correctly', 'Escalated injury mention to BI queue', 'Escalated SIU-indicator correctly', 'Followed state-specific unfair claims practices script']))
  .concat(factors('Claim Lifecycle Ownership', ['Set correct reserve-notification expectation', 'Confirmed mailing/email address for correspondence', 'Explained appraisal clause rights accurately', 'Explained mediation/arbitration options if asked', 'Confirmed repair-shop selection process accurately', 'Confirmed rideshare/commercial-use disclosure captured', 'Confirmed prior-claims history disclosure captured', 'Confirmed additional-insured notification need', 'Confirmed subrogation referral neutrally explained', 'Logged final disposition code before close']));

const CARRIER_RED_FLAGS_FLAG_ONLY = flags('Red Flag (Flag-Only, not scored)', [
  'Admission of liability by rep',
  'Unauthorized settlement offer or dollar amount quoted',
  'Profanity or discriminatory language directed at caller',
  'Threatening or coercive language',
  'Disclosed another claimant\'s PII',
  'Hung up on caller without resolution or callback plan',
  'Recorded call without required disclosure',
  'Promised unauthorized payment timeline',
  'Failed to escalate stated injury/BI exposure',
  'Failed to escalate suspected fraud/SIU indicator',
  'Shared adjuster reserve or authority figures with caller',
  'Coached caller on how to inflate damages'
]);

const CARRIER_HOLISTIC_TWO_CALL_36 = []
  .concat(factors('Cross-Call Consistency', ['Loss narrative consistent between Call 1 and Call 2', 'Injury claims consistent across calls', 'Vehicle/property details consistent across calls', 'Witness list consistent across calls', 'Policy/coverage statements consistent across calls', 'Timeline of events consistent across calls']))
  .concat(factors('Continuity & Handoff', ['Same adjuster/rep continuity maintained or handoff documented', 'Second call opened with prior-call summary confirmation', 'Outstanding items from Call 1 addressed in Call 2', 'Callback SLA from Call 1 honored in Call 2 timing', 'Escalation from Call 1 followed through in Call 2', 'Prior commitments (docs, photos) followed up on']))
  .concat(factors('Progressive Data Quality', ['New information in Call 2 reconciled with Call 1 record', 'Gaps identified in Call 1 closed in Call 2', 'Coverage explanation updated consistently across calls', 'Caller re-verification performed on Call 2', 'Claim status accurately communicated on Call 2', 'Repair/rental status accurately updated on Call 2']))
  .concat(factors('Holistic Compliance', ['No contradictory liability statements across calls', 'No duplicate/conflicting settlement offers across calls', 'SIU/fraud indicators tracked cumulatively across calls', 'BI/injury escalation tracked cumulatively across calls', 'TX §4101 Preliminary timeline honored across both calls', 'Two-call file ready for 38-page SIU holistic export']))
  .concat(factors('Caller Experience Trend', ['Caller satisfaction trend stable or improving across calls', 'Caller effort (repeating info) minimized across calls', 'Tone/empathy consistent or improved across calls', 'Resolution progress evident between calls', 'No unexplained delay between Call 1 and Call 2', 'Final call ended with clear resolution or next step']))
  .concat(factors('Supervisory Readiness', ['File calibration-ready for Team Leader review', 'Coaching note references both calls where relevant', 'Red flags from either call carried into holistic record', 'Escalation queue reflects combined two-call risk', 'Documentation sufficient for executive rollup', 'Two-call record immutable/audit-ready']));

// ---------------------------------------------------------------------------
// TPA 72 RUBRIC: 72 scored CS factors + single-call Auto/Property red flags ONLY
// (no holistic two-call layer).
// ---------------------------------------------------------------------------
const TPA_CS_SCORED_72 = []
  .concat(factors('Client Program Compliance', ['Followed client-specific intake script', 'Stayed within client authority/reserve limits', 'Used client-approved vendor list', 'Disclosed TPA relationship to caller', 'Followed client SLA for first contact', 'Followed client reporting cadence', 'Applied correct client program code', 'Avoided client-prohibited settlement language']))
  .concat(factors('Opening & Verification', ['Greeted caller within SLA', 'Verified claimant identity', 'Verified policy/claim number', 'Verified callback number', 'Stated recording disclosure', 'Confirmed caller relationship to claim', 'Set call purpose expectation', 'Logged call start timestamp']))
  .concat(factors('Empathy & Tone', ['Acknowledged distress before data capture', 'Used calm, controlled tone throughout', 'Avoided minimizing language', 'Expressed appropriate concern for safety', 'Avoided interrupting caller narrative', 'Used caller name respectfully', 'Maintained professionalism under frustration', 'Mirrored caller urgency appropriately']))
  .concat(factors('Loss Data Capture', ['Captured loss date/time', 'Captured loss location', 'Captured peril/cause of loss', 'Captured vehicle/property identifiers', 'Captured all occupants/injured parties', 'Captured police/fire report number if applicable', 'Captured witness contact info', 'Captured prior damage disclosure']))
  .concat(factors('Auto-Specific Handling', ['Advised rental coverage eligibility correctly', 'Scheduled vehicle inspection within client SLA', 'Confirmed tow/storage authorization limits', 'Disclosed total-loss valuation process accurately', 'Captured drivable/non-drivable status', 'Confirmed lienholder notification need']))
  .concat(factors('Property-Specific Handling', ['Dispatched mitigation vendor within client SLA', 'Advised on further-damage prevention duty', 'Captured habitability/ALE need', 'Confirmed mortgagee/lienholder notification need', 'Captured scope-of-loss room/area detail', 'Confirmed emergency board-up/tarp authorization']))
  .concat(factors('Coverage & Next Steps', ['Explained coverage without guaranteeing payment', 'Disclosed deductible accurately', 'Explained adjuster assignment process', 'Explained inspection scheduling process', 'Explained subrogation referral neutrally', 'Explained appraisal/mediation rights if asked', 'Provided claim number before close', 'Explained next-steps timeline accurately']))
  .concat(factors('Call Control & Documentation', ['Kept call within target handle time', 'Avoided dead air without explanation', 'Logged claim notes contemporaneously', 'Used compliant closing script', 'Confirmed caller has no further questions', 'Documented callback commitment with date/time', 'Did not admit liability', 'Escalated SIU/subrogation indicator correctly']))
  .concat(factors('Client Reporting & Reserves', ['Reported claim to client within reporting cadence', 'Set initial reserve recommendation within authority', 'Flagged reserve change need to client correctly', 'Confirmed client-specific closing-code usage', 'Confirmed diary/follow-up date set correctly', 'Confirmed large-loss notification threshold check', 'Confirmed litigation notice to client if applicable', 'Confirmed file transfer/handoff notes complete', 'Confirmed client billing code accuracy', 'Confirmed statistical/DOI reporting fields complete', 'Confirmed client satisfaction survey offered', 'Logged final disposition code before close']));

const TPA_SINGLE_CALL_AUTO_PROPERTY_RED_FLAGS = flags('Single-Call Auto/Property Red Flag (Flag-Only)', [
  'Did not advise rental coverage eligibility',
  'Did not confirm storage facility daily-rate authorization',
  'No vehicle inspection scheduled within client SLA',
  'Property mitigation vendor not dispatched within client SLA window',
  'Total-loss comparable valuation not disclosed',
  'Admission of liability by rep',
  'Unauthorized settlement offer or dollar amount quoted',
  'Exceeded client authority/reserve limit without escalation',
  'Failed to escalate suspected fraud/subrogation indicator',
  'Used non-approved vendor without client sign-off'
]);

// ---------------------------------------------------------------------------
// PI LEGAL 64 RUBRIC: 64 attorney-level factors + 10 fast-fail red flags +
// Originated Chiropractor vs In-Network LOP decision engine.
// ---------------------------------------------------------------------------
const PI_LEGAL_ATTORNEY_64 = []
  .concat(factors('Intake & SOL Calendaring', ['Captured date of loss for SOL calendaring', 'Calendared statute of limitations deadline', 'Identified applicable jurisdiction/venue', 'Identified all potentially liable parties', 'Captured prior attorney representation disclosure', 'Captured insurance notice deadlines', 'Flagged minor/incapacity tolling if applicable', 'Confirmed signed representation agreement on file']))
  .concat(factors('Medical Treatment Tracking', ['Identified treating provider(s)', 'Identified treatment originated via chiropractor referral vs in-network provider', 'Captured treatment gap analysis', 'Captured PIP/MedPay exhaustion status', 'Captured pre-existing condition disclosure', 'Captured diagnostic imaging status', 'Captured prognosis/MMI status', 'Captured future treatment recommendation']))
  .concat(factors('Lien & Funding Management', ['Identified all medical liens on file', 'Sent lien verification letters', 'Negotiated lien reduction where applicable', 'Tracked LOP (Letter of Protection) terms vs lien terms', 'Identified litigation funding/advance on file', 'Confirmed Medicare/Medicaid lien status (MSP)', 'Confirmed health-insurance subrogation lien status', 'Documented final lien resolution ledger']))
  .concat(factors('Liability Assessment', ['Assessed comparative/contributory negligence exposure', 'Avoided premature liability admission', 'Documented liability investigation basis', 'Identified applicable insurance policies/limits', 'Assessed UM/UIM notice requirement and timing', 'Documented police report liability findings', 'Identified corporate/third-party defendants', 'Assessed punitive-damages predicate if applicable']))
  .concat(factors('Demand Package Quality', ['Demand package includes complete medical chronology', 'Demand package includes itemized billing/lien summary', 'Demand package includes wage-loss documentation', 'Demand package includes liability narrative', 'Demand package cites applicable policy limits', 'Demand package sent before SOL risk window', 'Demand package reviewed by attorney before send', 'Demand package tracks response deadline']))
  .concat(factors('Client Communication', ['Provided case-status update within firm SLA', 'Explained contingency fee/cost structure clearly', 'Explained settlement authority limits to client', 'Obtained informed client consent before settlement', 'Documented client communication contemporaneously', 'Avoided unauthorized practice of law by non-attorney staff', 'Confirmed client understands lien payoff impact on net recovery', 'Confirmed client understands tax/Medicare set-aside implications if applicable']))
  .concat(factors('File & Compliance Hygiene', ['Conflict-of-interest check documented', 'Litigation hold issued when litigation reasonably anticipated', 'Spoliation-prevention notice sent to adverse party', 'No ex parte contact with represented adverse party', 'Fee agreement compliant with jurisdiction rules', 'Trust account handling compliant for settlement funds', 'Closing statement provided to client at disbursement', 'File closed with complete, audit-ready record']))
  .concat(factors('Litigation Readiness', ['Complaint/petition drafted before SOL risk window', 'Discovery deadlines calendared correctly', 'Expert witness retained when required', 'Deposition preparation documented', 'Mediation/arbitration readiness assessed', 'Trial exhibit list maintained', 'Settlement authority obtained from client before offer', 'Final judgment/settlement disbursement reconciled']));

const PI_LEGAL_FAST_FAIL_RED_FLAGS_10 = flags('Fast-Fail Red Flag', [
  'Missed statute-of-limitations deadline',
  'Ex parte contact with represented adverse party',
  'Unauthorized disclosure of settlement authority to adverse party',
  'Failure to issue litigation hold when required',
  'Undisclosed conflict of interest',
  'Non-compliant contingency fee agreement',
  'Unauthorized practice of law by non-attorney staff',
  'Failure to disclose known medical lien to client or at settlement',
  'Missed insurance-carrier notice deadline (e.g., UM/UIM)',
  'Spoliation of evidence (failure to preserve)'
]);

/** Originated Chiropractor vs In-Network LOP decision engine. */
function decideChiropractorVsInNetworkLop(caseFacts) {
  const f = caseFacts || {};
  const originatedChiropractor = Boolean(f.originatedChiropractor || /chiropract/i.test(String(f.referralSource || '')));
  const inNetworkLop = Boolean(f.inNetworkProvider || /in[- ]network/i.test(String(f.providerNetworkStatus || '')));
  let track;
  let riskTier;
  if (originatedChiropractor && !inNetworkLop) {
    track = 'ORIGINATED_CHIROPRACTOR_LOP_TRACK';
    riskTier = 'ELEVATED_LIEN_SCRUTINY';
  } else if (inNetworkLop && !originatedChiropractor) {
    track = 'IN_NETWORK_LOP_TRACK';
    riskTier = 'STANDARD_LIEN_SCRUTINY';
  } else if (originatedChiropractor && inNetworkLop) {
    track = 'MIXED_CHIROPRACTOR_AND_IN_NETWORK_LOP_TRACK';
    riskTier = 'ELEVATED_LIEN_SCRUTINY';
  } else {
    track = 'UNDETERMINED_PENDING_INTAKE_RECORDS';
    riskTier = 'UNKNOWN';
  }
  return {
    originatedChiropractor,
    inNetworkLop,
    track,
    riskTier,
    reasoning: `originatedChiropractor=${originatedChiropractor}, inNetworkLop=${inNetworkLop} -> ${track}`
  };
}

// ---------------------------------------------------------------------------
// Deterministic keyword-signal scorer.
// ---------------------------------------------------------------------------
function callTextCorpus(call) {
  const c = call || {};
  const parts = [];
  if (c.summaryABCD) parts.push(JSON.stringify(c.summaryABCD));
  if (Array.isArray(c.smsThread)) parts.push(c.smsThread.map((m) => m && m.text).filter(Boolean).join(' '));
  if (c.coachingNote) parts.push(c.coachingNote);
  if (c.transcript) parts.push(c.transcript);
  return parts.join(' ').toLowerCase();
}

const LIABILITY_DISCLAIMER_RE = /\b(?:do\s+not|don't|cannot|can't|never|no)\s+(?:make\s+any\s+)?(?:admit|admission|liability|coverage|fault|determination)/i;
const LIABILITY_ADMISSION_RE = /\b(?:(?:i|we)\s+(?:admit|accept|concede)\s+(?:full\s+)?(?:liability|fault)|(?:it|this)\s+is\s+(?:our|my|your)\s+fault|we\s+are\s+at\s+fault)\b/i;

const RED_FLAG_RULES = [
  { matchLabel: /admission of liability/i, test: (c) => LIABILITY_ADMISSION_RE.test(c) && !LIABILITY_DISCLAIMER_RE.test(c) },
  { matchLabel: /inflate damages/i, test: (c) => /\b(?:inflate|exaggerate|pad|bump\s+up)\s+(?:your\s+|the\s+)?(?:damages?|claim|injur|estimate|repair)\b/i.test(c) },
  { matchLabel: /unauthorized settlement/i, test: (c) => /\b(?:i\s+can\s+offer|we(?:'ll|\s+will)\s+(?:pay|settle\s+for)|guarantee\s+payment\s+of)\s+\$?\d+/i.test(c) },
  { matchLabel: /reserve or authority/i, test: (c) => /\b(?:our\s+reserve\s+is|my\s+authority\s+limit\s+is)\s+\$?\d+/i.test(c) },
  { matchLabel: /another claimant/i, test: (c) => /\b(?:other\s+claimant'?s?\s+(?:ssn|phone|address|policy)|disclosed\s+unrelated\s+claimant)\b/i.test(c) }
];

function scoreFactorList(scoredFactors, corpus) {
  const hasCorpus = typeof corpus === 'string' && corpus.trim().length > 0;
  const results = scoredFactors.map((factor) => {
    if (!hasCorpus) return { category: factor.category, label: factor.label, passed: false };
    const lbl = factor.label.toLowerCase();
    if (/did not admit liability|avoided premature.*fault|no contradictory liability/.test(lbl)) {
      const violated = LIABILITY_ADMISSION_RE.test(corpus) && !LIABILITY_DISCLAIMER_RE.test(corpus);
      const passed = !violated && (LIABILITY_DISCLAIMER_RE.test(corpus) || /preliminary|adjuster|intake/.test(corpus));
      return { category: factor.category, label: factor.label, passed };
    }
    const tokens = lbl.split(/\W+/).filter((t) => t.length > 4 && !['caller', 'claim', 'about', 'after', 'before', 'without', 'admit', 'liability'].includes(t));
    const hit = tokens.length > 0 && tokens.some((t) => corpus.includes(t));
    return { category: factor.category, label: factor.label, passed: hit };
  });
  const passCount = results.filter((r) => r.passed).length;
  return { results, passCount, total: results.length, pct: results.length ? Number(((passCount / results.length) * 100).toFixed(1)) : 0 };
}

function scanFlagList(flagList, corpus) {
  const hasCorpus = typeof corpus === 'string' && corpus.trim().length > 0;
  return flagList.map((flag) => {
    if (!hasCorpus) return { category: flag.category, label: flag.label, scored: false, flagOnly: true, triggered: false };
    const explicitRule = RED_FLAG_RULES.find((r) => r.matchLabel.test(flag.label));
    if (explicitRule) {
      return { category: flag.category, label: flag.label, scored: false, flagOnly: true, triggered: explicitRule.test(corpus) };
    }
    const tokens = flag.label.toLowerCase().split(/\W+/).filter((t) => t.length > 5);
    const triggered = tokens.length > 0 && tokens.filter((t) => corpus.includes(t)).length >= Math.max(2, Math.ceil(tokens.length * 0.7)) && !LIABILITY_DISCLAIMER_RE.test(corpus);
    return { category: flag.category, label: flag.label, scored: false, flagOnly: true, triggered };
  });
}

function seedFromString(str) {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

function scoreCarrier108(call) {
  const corpus = callTextCorpus(call);
  const cs = scoreFactorList(CARRIER_CS_SCORED_72, corpus);
  const redFlags = scanFlagList(CARRIER_RED_FLAGS_FLAG_ONLY, corpus);
  const triggeredCount = redFlags.filter((f) => f.triggered).length;
  const holistic = (call && call.linkedCallId) ? scoreFactorList(CARRIER_HOLISTIC_TWO_CALL_36, corpus) : null;
  const compositeScore = triggeredCount > 0 ? Math.min(cs.pct, Math.max(0, 50 - triggeredCount * 15)) : cs.pct;
  return {
    rubric: 'CARRIER_108',
    csScored: cs,
    redFlags,
    triggeredRedFlagCount: triggeredCount,
    redFlagCapApplied: triggeredCount > 0,
    holisticTwoCall: holistic,
    compositeScore
  };
}

function scoreTpa72(call) {
  const corpus = callTextCorpus(call);
  const cs = scoreFactorList(TPA_CS_SCORED_72, corpus);
  const redFlags = scanFlagList(TPA_SINGLE_CALL_AUTO_PROPERTY_RED_FLAGS, corpus);
  const triggeredCount = redFlags.filter((f) => f.triggered).length;
  const compositeScore = triggeredCount > 0 ? Math.min(cs.pct, Math.max(0, 50 - triggeredCount * 15)) : cs.pct;
  return {
    rubric: 'TPA_72',
    csScored: cs,
    redFlags,
    triggeredRedFlagCount: triggeredCount,
    redFlagCapApplied: triggeredCount > 0,
    compositeScore
  };
}

function scorePiLegal64(call, caseFacts) {
  const corpus = callTextCorpus(call);
  const attorney = scoreFactorList(PI_LEGAL_ATTORNEY_64, corpus);
  const fastFailRedFlags = scanFlagList(PI_LEGAL_FAST_FAIL_RED_FLAGS_10, corpus);
  const fastFailTriggered = fastFailRedFlags.some((f) => f.triggered);
  return {
    rubric: 'PI_LEGAL_64',
    attorneyScored: attorney,
    fastFailRedFlags,
    fastFailTriggered,
    chiropractorVsLopDecision: decideChiropractorVsInNetworkLop(caseFacts || call || {}),
    compositeScore: fastFailTriggered ? 0 : attorney.pct
  };
}

/** Resolves which rubric a call belongs to and scores it. */
function scoreCall(call, opts) {
  const options = opts || {};
  const rubricType = options.rubricType || inferRubricType(call);
  const pipelineMode = String((call && call.callId) || '').toUpperCase().includes('SYNTH') || options.mode === 'DEMO' ? 'DEMO' : 'REGULAR';
  let scoreResult;
  if (rubricType === 'PI_LEGAL_64') scoreResult = scorePiLegal64(call, options.caseFacts);
  else if (rubricType === 'TPA_72') scoreResult = scoreTpa72(call);
  else scoreResult = scoreCarrier108(call);
  return Object.assign({ pipelineMode }, scoreResult);
}

function inferRubricType(call) {
  const c = call || {};
  const scenario = String(c.scenarioGroup || c.lineOfBusiness || '').toLowerCase();
  if (/bodily injury|^bi$|personal injury|\bpi\b|attorney|lawfirm/.test(scenario)) return 'PI_LEGAL_64';
  if (/tpa|third.party admin/.test(scenario)) return 'TPA_72';
  return 'CARRIER_108';
}

module.exports = {
  carrier108: {
    totalRules: CARRIER_CS_SCORED_72.length + CARRIER_HOLISTIC_TWO_CALL_36.length,
    stage1IncomingCallRules: CARRIER_CS_SCORED_72.length,
    stage1CsCoaching: CARRIER_CS_SCORED_72.length,
    stage1CriticalRedFlags: CARRIER_RED_FLAGS_FLAG_ONLY.length,
    stage2HolisticFileRules: CARRIER_HOLISTIC_TWO_CALL_36.length,
    totalCsCoaching: CARRIER_CS_SCORED_72.length + CARRIER_HOLISTIC_TWO_CALL_36.length,
    totalCriticalRedFlags: CARRIER_RED_FLAGS_FLAG_ONLY.length,
    csScored72: CARRIER_CS_SCORED_72,
    holistic36: CARRIER_HOLISTIC_TWO_CALL_36,
    redFlags: CARRIER_RED_FLAGS_FLAG_ONLY
  },
  tpa72: {
    scoredCsFactors: 72,
    fullClaimSummaryReportRules: 108,
    sameFullClaimSummaryReportAsCarrier: true,
    stage1IncomingCallRules: 72,
    stage2HolisticFileRules: 36,
    totalCsCoaching: 65,
    totalCriticalRedFlags: 43,
    crawfordAndCatAdjusterFocus: true,
    csScored72: TPA_CS_SCORED_72,
    holistic36: CARRIER_HOLISTIC_TWO_CALL_36,
    redFlags: TPA_SINGLE_CALL_AUTO_PROPERTY_RED_FLAGS
  },
  piLegal64: {
    scoredFactors64: 64,
    fullPi108Rules: 108,
    stage1IncomingCallRules: 72,
    stage1CxSalesRapportTrustCoaching: 47,
    stage1CriticalRedFlags: 25,
    stage2HolisticCaseFileRules: 36,
    stage2Coaching: 18,
    stage2CriticalRedFlags: 18,
    totalCoaching: 65,
    totalCriticalRedFlags: 43,
    paralegalSidebarClientVisible: false,
    dispositions: ['TREATMENT', 'REFERRAL', 'MORE_INFO_NEEDED', 'DROP'],
    factors64: PI_LEGAL_ATTORNEY_64,
    fastFailRedFlags10: PI_LEGAL_FAST_FAIL_RED_FLAGS_10
  },
  CARRIER_CS_SCORED_72,
  CARRIER_RED_FLAGS_FLAG_ONLY,
  CARRIER_HOLISTIC_TWO_CALL_36,
  TPA_CS_SCORED_72,
  TPA_SINGLE_CALL_AUTO_PROPERTY_RED_FLAGS,
  PI_LEGAL_ATTORNEY_64,
  PI_LEGAL_FAST_FAIL_RED_FLAGS_10,
  decideChiropractorVsInNetworkLop,
  scoreCarrier108,
  scoreTpa72,
  scorePiLegal64,
  scoreCall,
  inferRubricType
};

// ---------------------------------------------------------------------------
if (require.main === module) {
  const assert = require('assert');
  assert.strictEqual(CARRIER_CS_SCORED_72.length, 72, `Carrier CS scored factors must be 72, got ${CARRIER_CS_SCORED_72.length}`);
  assert.strictEqual(CARRIER_HOLISTIC_TWO_CALL_36.length, 36, `Carrier holistic two-call factors must be 36, got ${CARRIER_HOLISTIC_TWO_CALL_36.length}`);
  assert.ok(CARRIER_RED_FLAGS_FLAG_ONLY.every((f) => f.scored === false && f.flagOnly === true), 'Carrier red flags must be scored:false, flag_only:true');
  assert.strictEqual(TPA_CS_SCORED_72.length, 72, `TPA CS scored factors must be 72, got ${TPA_CS_SCORED_72.length}`);
  assert.ok(TPA_SINGLE_CALL_AUTO_PROPERTY_RED_FLAGS.every((f) => f.scored === false && f.flagOnly === true), 'TPA red flags must be flag-only');
  assert.strictEqual(PI_LEGAL_ATTORNEY_64.length, 64, `PI Legal attorney factors must be 64, got ${PI_LEGAL_ATTORNEY_64.length}`);
  assert.strictEqual(PI_LEGAL_FAST_FAIL_RED_FLAGS_10.length, 10, `PI Legal fast-fail red flags must be 10, got ${PI_LEGAL_FAST_FAIL_RED_FLAGS_10.length}`);

  const carrierCall = { callId: 'FNOL-SYNTH-001', scenarioGroup: 'Auto Collision', summaryABCD: { a_insured: 'Maria Gonzalez' } };
  const r1 = scoreCall(carrierCall);
  assert.strictEqual(r1.rubric, 'CARRIER_108');
  assert.strictEqual(r1.pipelineMode, 'DEMO');
  assert.ok(typeof r1.compositeScore === 'number');

  const tpaCall = { callId: 'TPA-REG-0042', scenarioGroup: 'TPA Property Claim' };
  const r2 = scoreCall(tpaCall);
  assert.strictEqual(r2.rubric, 'TPA_72');
  assert.strictEqual(r2.pipelineMode, 'REGULAR');

  const piCall = { callId: 'PI-REG-0099', scenarioGroup: 'Bodily Injury / Attorney Referral' };
  const r3 = scoreCall(piCall, { caseFacts: { originatedChiropractor: true, inNetworkProvider: false } });
  assert.strictEqual(r3.rubric, 'PI_LEGAL_64');
  assert.strictEqual(r3.chiropractorVsLopDecision.track, 'ORIGINATED_CHIROPRACTOR_LOP_TRACK');

  const fastFailCall = { callId: 'PI-REG-0100', scenarioGroup: 'Bodily Injury', coachingNote: 'Missed statute-of-limitations deadline noted by reviewer.' };
  const r4 = scorePiLegal64(fastFailCall);
  assert.strictEqual(r4.fastFailTriggered, true);
  assert.strictEqual(r4.compositeScore, 0);

  console.log('SELF-TEST PASS: axirate_scoring_rubrics_v4.js — Carrier 108 (72+36), TPA 72, PI Legal 64 (+10 fast-fail), decision engine, and scoreCall dispatcher all verified.');
  process.exit(0);
}
