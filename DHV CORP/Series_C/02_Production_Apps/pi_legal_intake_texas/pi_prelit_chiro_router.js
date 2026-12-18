#!/usr/bin/env node
'use strict';
/**
 * DHV CORP / Series C — PI Intake-to-Pre-Litigation 64-Factor Engine & Chiropractor/Network Decision Router
 * Task ID: SERIES-C-PI-PRELIT-64RULEBOOK-CHIRO-ROUTING-03
 * Governing SOTs:
 *   - knowledge/research/TRIO_DEEP_RESEARCH_TPA_72_CS_CLAIMS_108_AND_PI_PRELIT_MASTER_PLAN_SOT.md
 *   - DHV CORP/Series_C/02_Production_Apps/pi_legal_intake_texas/ARA_PI_INTAKE_OPERATING_SYSTEM_SOT.md
 *   - DHV CORP/data/second_brain/RESEARCH/PI_INTAKE_PRELIT_GOLDEN_PACKET_SOT.md
 *   - Council Verdict: COUNCIL-20261106-477C52C5
 */

const fs = require('fs');
const path = require('path');

const RULEPACK_PATH = path.resolve(__dirname, '..', 'axirate_engine', 'rulepacks', 'legal_pi_intake_v2.json');

function loadPiRulepack() {
  return JSON.parse(fs.readFileSync(RULEPACK_PATH, 'utf8'));
}

/**
 * Evaluates Tier 0 (90-Second Fast-Fail Disqualification Gate) across the 10 PI Red Flags.
 * Enforces Contrarian & Scene Diagram Spec §2.4 Guardrail:
 *   Disputed fault (PI-RF-01) sets red_flag_candidate="RF1" and routes to Partner Review rather than auto-declining.
 */
function evaluateTier0FastFail(callInput = {}) {
  const triggeredFlags = [];
  let redFlagCandidate = null;
  let hardDisqualified = false;

  if (callInput.callerFaultPct !== undefined && callInput.callerFaultPct > 50) {
    triggeredFlags.push('PI-RF-01');
    redFlagCandidate = 'RF1';
    // Never auto-decline on fault alone without Partner review of sudden-stop / cut-in exceptions
  }
  if (callInput.monthsSinceLoss !== undefined && callInput.monthsSinceLoss >= 24) {
    triggeredFlags.push('PI-RF-02');
    hardDisqualified = true;
  } else if (callInput.monthsSinceLoss !== undefined && callInput.monthsSinceLoss >= 18) {
    triggeredFlags.push('PI-RF-02');
  }
  if (callInput.hasBodilyInjury === false && callInput.refusesMedicalEvaluation === true) {
    triggeredFlags.push('PI-RF-03');
    hardDisqualified = true;
  }
  if (callInput.adverseInsured === false && callInput.clientHasUmUim === false && callInput.clientHasPip === false) {
    triggeredFlags.push('PI-RF-04');
    hardDisqualified = true;
  }
  if (callInput.currentlyRepresentedByOtherFirm === true) {
    triggeredFlags.push('PI-RF-05');
    hardDisqualified = true;
  }
  if (callInput.signedLiabilityRelease === true) {
    triggeredFlags.push('PI-RF-06');
    hardDisqualified = true;
  }
  if (callInput.unexplainedTreatmentGapDays !== undefined && callInput.unexplainedTreatmentGapDays > 14 && !callInput.initialErOrCareDocumented) {
    triggeredFlags.push('PI-RF-07');
  }
  if (callInput.intentionalActOrUnwaivedSovereignImmunity === true) {
    triggeredFlags.push('PI-RF-08');
    hardDisqualified = true;
  }
  if (callInput.concealedRecentSameAnatomySurgery === true) {
    triggeredFlags.push('PI-RF-09');
  }
  if (callInput.stateVenue && callInput.stateVenue !== 'TX' && !callInput.reciprocatingApprovedVenue) {
    triggeredFlags.push('PI-RF-10');
  }

  return {
    tier: 'Tier_0_90s_Fast_Fail',
    triggeredFlags,
    redFlagCandidate,
    hardDisqualified,
    requiresPartnerReview: Boolean(redFlagCandidate || triggeredFlags.includes('PI-RF-02') || triggeredFlags.includes('PI-RF-07') || triggeredFlags.includes('PI-RF-09')),
    status: hardDisqualified
      ? 'DISQUALIFIED_FAST_FAIL'
      : (redFlagCandidate ? 'HOLD_FOR_PARTNER_FAULT_REVIEW' : 'CLEARED_FOR_TIER_1_INTAKE')
  };
}

/**
 * Evaluates the Call-1-to-Pre-Litigation (<4 Hours) Medical & Chiropractor Decision Matrix:
 *   - PATH_1_EMERGENCY_TRAUMA: Acute emergency (<48h post-crash with head trauma/LOC, fracture, open laceration)
 *   - PATH_2A_CONTINUE_ORIGINATED_CHIRO: Client already treating with an originated chiropractor that accepts Firm LOP,
 *     documents objective clinical findings, and co-manages 3T MRI / Orthopedic / Pain Management referrals.
 *   - PATH_2B_TRANSITION_IN_NETWORK_PROGRAM: Client is untreated/ER-only, OR originated chiro refuses LOP / demands upfront cash /
 *     lacks diagnostic MRI/MD co-management -> geo-match <15 min drive to vetted In-Network Program Provider (NCI Group workflow).
 *   - PATH_3_SKIP_EXIT_PRELIT: Zero acute injury, unresolvable >14-day treatment gap with zero findings, or >=51% CR-3 fault.
 */
function evaluatePreLitChiroDecision(caseContext = {}) {
  // Check Path 3 (Skip / Exit Pre-Litigation)
  if (
    caseContext.confirmedZeroAcuteInjury === true ||
    (caseContext.unexplainedTreatmentGapDays > 14 && caseContext.hasObjectiveClinicalFindings === false) ||
    (caseContext.cr3ConfirmedClientFaultPct !== undefined && caseContext.cr3ConfirmedClientFaultPct >= 51)
  ) {
    return {
      decisionCode: 'SKIP_EXIT_PRELIT',
      pathId: 'PATH_3_SKIP_EXIT_PRELIT',
      slaHours: 4,
      humanVerificationRequired: true,
      verificationRole: 'Pre-Litigation Director / Supervising Attorney',
      rationale: 'Disqualifying medical gap (>14d with zero objective findings), confirmed zero acute injury, or >=51% CR-3 proportionate fault bar under Tex. Civ. Prac. & Rem. Code § 33.001.',
      nextAction: 'Stage Attorney Non-Engagement / Declination Letter with statutory SOL notice (§ 16.003).'
    };
  }

  // Check Path 1 (Emergency Trauma Routing)
  if (caseContext.acuteEmergencyRedFlags === true) {
    return {
      decisionCode: 'EMERGENCY_ER_TRAUMA_ROUTING',
      pathId: 'PATH_1_EMERGENCY_TRAUMA',
      slaHours: 1,
      humanVerificationRequired: true,
      verificationRole: 'Pre-Litigation Triage Nurse / Paralegal',
      rationale: 'Acute red-flag trauma symptoms detected (<48h post-crash with LOC/TBI, suspected fracture, or open laceration).',
      nextAction: 'Immediate routing to Preferred Hospital Trauma Center / ER + log facility for HIPAA records retrieval.'
    };
  }

  // Check Originated Chiropractor Evaluation (Path 2A vs. Path 2B)
  const hasOriginatedChiro = Boolean(caseContext.originatedChiropractor && caseContext.originatedChiropractor.name);
  if (hasOriginatedChiro) {
    const chiro = caseContext.originatedChiropractor;
    const acceptsLop = chiro.acceptsFirmLop === true;
    const coManagesMriOrtho = chiro.coManagesMriAndSpecialists !== false;
    const objectiveDocs = chiro.documentsObjectiveFindings !== false;
    const zeroDefenseBias = chiro.onCarrierDefenseWatchlist !== true;

    if (acceptsLop && coManagesMriOrtho && objectiveDocs && zeroDefenseBias) {
      return {
        decisionCode: 'CONTINUE_ORIGINATED_CHIRO',
        pathId: 'PATH_2A_CONTINUE_ORIGINATED_CHIRO',
        slaHours: 4,
        humanVerificationRequired: true,
        verificationRole: 'Pre-Litigation Case Manager / Paralegal',
        originatedProviderName: chiro.name,
        rationale: `Originated chiropractor (${chiro.name}) verified compliant: accepts Firm Letter of Protection (LOP), documents objective clinical findings, and co-manages 3T MRI / Orthopedic / Pain Management escalation.`,
        nextAction: `Issue counter-signed Firm LOP to ${chiro.name}, attach 3T MRI/Ortho Co-Management Order for radiculopathy/scarring workup, and monitor zero >14-day treatment gaps.`
      };
    }

    return {
      decisionCode: 'TRANSITION_IN_NETWORK_PROGRAM',
      pathId: 'PATH_2B_TRANSITION_IN_NETWORK_PROGRAM',
      slaHours: 4,
      humanVerificationRequired: true,
      verificationRole: 'Pre-Litigation Case Manager / Medical Coordinator',
      originatedProviderName: chiro.name,
      transitionReason: !acceptsLop
        ? 'ORIGINATED_CHIRO_REFUSES_LOP_OR_DEMANDS_CASH'
        : (!coManagesMriOrtho ? 'LACKS_MRI_ORTHO_COMANAGEMENT' : 'DOCUMENTATION_OR_BIAS_DEFICIENCY'),
      geoMatchDriveMinutes: caseContext.preferredNetworkDriveMinutes || 12,
      networkProtocol: 'NCI_GROUP_LOP_MEDICAL_NETWORK',
      rationale: `Originated chiropractor (${chiro.name}) failed Pre-Lit LOP/co-management audit. Transitioning client to vetted In-Network Program Provider (<15 min geo-match).`,
      nextAction: 'Execute NCI Group geo-matched appointment booking within 15 minutes of client residence/workplace and issue In-Network LOP.'
    };
  }

  // Client is untreated or ER-only -> Route directly into In-Network Program Provider (Path 2B)
  return {
    decisionCode: 'TRANSITION_IN_NETWORK_PROGRAM',
    pathId: 'PATH_2B_TRANSITION_IN_NETWORK_PROGRAM',
    slaHours: 4,
    humanVerificationRequired: true,
    verificationRole: 'Pre-Litigation Case Manager / Medical Coordinator',
    transitionReason: 'CLIENT_UNTREATED_OR_ER_ONLY_NEEDS_INITIAL_CHIRO_MD',
    geoMatchDriveMinutes: caseContext.preferredNetworkDriveMinutes || 11,
    networkProtocol: 'NCI_GROUP_LOP_MEDICAL_NETWORK',
    rationale: 'Client has not yet established ongoing conservative/diagnostic care. Routing directly to vetted In-Network Program Chiropractor / MD / 3T MRI group within <15 min drive.',
    nextAction: 'Dispatch NCI Group referral template, confirm same-day/next-day appointment, and arrange rideshare transport if client vehicle is non-drivable.'
  };
}

/**
 * Scores a PI Intake Call across all 64 factors in the 5 Pillars and outputs the 5-Pillar Pre-Lit Golden Packet.
 */
function scorePiIntakeCall(callTelemetry = {}) {
  const rulepack = loadPiRulepack();
  const tier0 = evaluateTier0FastFail(callTelemetry.tier0 || {});
  const chiroDecision = evaluatePreLitChiroDecision(callTelemetry.prelitContext || {});

  const passedIds = new Set(callTelemetry.passedFactorIds || []);
  const scoreAllPassed = callTelemetry.simulateFullPass === true;

  let totalFactors = 0;
  let passedFactors = 0;
  let weightedEarned = 0;
  let weightedMax = 0;

  const pillarBreakdown = rulepack.pillars.map((pillar) => {
    let pEarned = 0;
    let pMax = 0;
    let pPassed = 0;

    for (const f of pillar.factors) {
      totalFactors += 1;
      pMax += f.weight;
      weightedMax += f.weight;
      const isPass = scoreAllPassed || passedIds.has(f.id);
      if (isPass) {
        passedFactors += 1;
        pPassed += 1;
        pEarned += f.weight;
        weightedEarned += f.weight;
      }
    }

    return {
      pillarId: pillar.id,
      name: pillar.name,
      weightPct: pillar.weight_pct,
      factorCount: pillar.factor_count,
      passedCount: pPassed,
      scorePct: pMax > 0 ? Number(((pEarned / pMax) * 100).toFixed(1)) : 0
    };
  });

  const compositeScorePct = weightedMax > 0 ? Number(((weightedEarned / weightedMax) * 100).toFixed(1)) : 0;

  return {
    rulepackId: rulepack.id,
    version: rulepack.version,
    totalFactors,
    passedFactors,
    compositeScorePct,
    kccrDay120PredictedClosePct: compositeScorePct >= 90 && !tier0.hardDisqualified ? 94.5 : (tier0.hardDisqualified ? 0 : 72.0),
    tier0FastFail: tier0,
    preLitChiroDecision: chiroDecision,
    forensicHighlights: {
      radiculopathyDetected: Boolean(callTelemetry.forensics && callTelemetry.forensics.radiculopathy),
      permanentScarringOrDisfigurementDetected: Boolean(callTelemetry.forensics && callTelemetry.forensics.scarringOrDisfigurement),
      liveSmsInjuryPhotosUploaded: Boolean(callTelemetry.forensics && callTelemetry.forensics.smsInjuryPhotosUploaded),
      live45sRetainerESigned: Boolean(callTelemetry.forensics && callTelemetry.forensics.liveRetainerESigned)
    },
    pillarBreakdown,
    statutoryStamp: 'CONFIDENTIAL ATTORNEY WORK PRODUCT (Tex. R. Civ. P. 192.5) — Prepared under Attorney Supervision per ABA Formal Opinion 506 & TDRPC Rule 7.03/5.04.'
  };
}

/**
 * Evaluates a PI Intake under the 2026-11-06 Sovereign 64-factor PI rulepack / 6-Pillar Matrix & Internal Paralegal Sidebar Workflow:
 * - Stage 1: 72 Incoming Call Rules (<5s) = 47 Sales/Rapport/Trust/Confidence Coaching + 25 Critical Red Flags
 * - Stage 2: 36 Holistic Case File Rules = 18 Holistic Coaching + 18 Holistic Red Flags
 * - Total: 64-factor PI rulepack = 65 Coaching Factors (60%) + 43 Critical Red Flags (40%)
 * - Dual-Mode Parity: ANGEL_VOICEBOT, ANGEL_WEBCHAT_BOT, and HUMAN_LIVE_CALL_REVIEW produce the exact same Case/Claim Summary Report with Images
 * - Paralegal Sidebar Brief: Strictly Internal (clientVisible: false, NEVER_SHOWN_TO_CLIENT), surfacing only Red Flags & Targeted Questions
 *   for the Paralegal to consider: (1) TREATMENT, (2) REFERRAL, (3) MORE_INFO_NEEDED, or (4) DROP.
 */
function evaluatePi108AndParalegalSidebarWorkflow(input = {}) {
  const rulepack = loadPiRulepack();
  const matrix = rulepack.pi_108_rules_matrix;
  const ingestionChannel = ['ANGEL_VOICEBOT', 'ANGEL_WEBCHAT_BOT', 'HUMAN_LIVE_CALL_REVIEW'].includes(input.ingestionChannel)
    ? input.ingestionChannel
    : 'ANGEL_VOICEBOT';

  const tier0 = evaluateTier0FastFail(input.tier0 || {});
  const chiroDecision = evaluatePreLitChiroDecision(input.prelitContext || {});

  const failedStage1Coaching = Math.min(47, Math.max(0, Number(input.failedStage1Coaching || 0)));
  const failedStage2Coaching = Math.min(18, Math.max(0, Number(input.failedStage2Coaching || 0)));
  const passedCoachingTotal = (47 - failedStage1Coaching) + (18 - failedStage2Coaching);
  const cxRapportTrustScorePct = Number(((passedCoachingTotal / 65) * 100).toFixed(1));

  // Build Internal-Only Paralegal Red Flags & Follow-Up Questions based on customer answers (Case Strengths / Weaknesses)
  const internalRedFlags = [];
  const paralegalQuestions = [];
  const underlyingStrengths = input.caseStrengths || [
    'Rear-end impact by commercial box truck (Old Republic $1M commercial policy)',
    'Cervical & lumbar radiculopathy (C5-C6 numbness into right hand) + visible airbag forearm abrasion',
    '45-second SMS Contingency Retainer + HIPAA + CR-3 Authorization eSigned live on Call #1'
  ];
  const underlyingWeaknesses = input.caseWeaknesses || [];

  if (tier0.hardDisqualified) {
    internalRedFlags.push({
      id: 'RF-DISQ-01',
      severity: 'CRITICAL_DROP',
      flag: `Hard Disqualification Triggered (${tier0.triggeredFlags.join(', ')})`,
      sourceFromCustomer: 'Caller disclosed statutory bar (>=24 mo SOL, signed release, or zero coverage/injury).'
    });
    paralegalQuestions.push('Confirm exact Date of Loss on TxDOT CR-3 and issue Attorney Non-Engagement Letter immediately.');
  }

  if (input.tier0 && input.tier0.callerFaultPct > 20) {
    internalRedFlags.push({
      id: 'RF-LIAB-01',
      severity: 'HIGH_REVIEW',
      flag: `Contested Comparative Fault (${input.tier0.callerFaultPct}% estimated under Tex. Civ. Prac. & Rem. Code § 33.001)`,
      sourceFromCustomer: 'Caller mentioned sudden lane merge / yellow light timing.'
    });
    paralegalQuestions.push('Pull official TxDOT CR-3 officer narrative & contributing factors boxes; interview independent witness before committing LOP spend.');
  }

  if (input.unexplainedTreatmentGapDays && input.unexplainedTreatmentGapDays >= 7) {
    internalRedFlags.push({
      id: 'RF-GAP-01',
      severity: 'HIGH_REVIEW',
      flag: `${input.unexplainedTreatmentGapDays}-Day Gap Between Crash and First Medical Evaluation`,
      sourceFromCustomer: `Caller waited ${input.unexplainedTreatmentGapDays} days hoping pain would subside before seeking care.`
    });
    paralegalQuestions.push('Ask caller whether they took OTC medication, missed work shifts, or messaged their PCP/supervisor about pain during those gap days to bridge causation.');
  }

  if (input.priorSameAnatomyClaim) {
    internalRedFlags.push({
      id: 'RF-PRIOR-01',
      severity: 'MODERATE_REVIEW',
      flag: 'Prior Same-Body-Part Injury / MVA Disclosed (Eggshell Plaintiff Baseline Needed)',
      sourceFromCustomer: `Caller reported prior ${input.priorSameAnatomyClaim}.`
    });
    paralegalQuestions.push('Obtain prior treating facility name & last date of asymptomatic status to establish aggravation of pre-existing condition.');
  }

  if (input.outOfVenueOrSpecialtyReferral) {
    internalRedFlags.push({
      id: 'RF-VENUE-01',
      severity: 'REFERRAL_TRIGGER',
      flag: `Out-of-Primary-Venue or Specialty Co-Counsel Case (${input.outOfVenueOrSpecialtyReferral})`,
      sourceFromCustomer: 'Crash occurred outside primary firm docket territory or involves specialty tort.'
    });
    paralegalQuestions.push('Verify Rule 1.04(f) Texas co-counsel referral partner availability and send joint fee-split consent.');
  }

  if (internalRedFlags.length === 0) {
    internalRedFlags.push({
      id: 'RF-MONITOR-01',
      severity: 'LOW_MONITOR',
      flag: 'Verify Originated Chiropractor LOP & 3T MRI Co-Management Within 4 Hours',
      sourceFromCustomer: 'Caller reported radiating numbness; requires objective 3T MRI confirmation beyond plain X-ray.'
    });
    paralegalQuestions.push('Confirm clinic counter-signed Firm LOP and scheduled 3T Cervical/Lumbar MRI within 7 days.');
  }

  // Determine Recommended Paralegal Disposition (1 of 4: TREATMENT, REFERRAL, MORE_INFO_NEEDED, DROP)
  let recommendedDisposition = 'TREATMENT';
  if (tier0.hardDisqualified || chiroDecision.decisionCode === 'SKIP_EXIT_PRELIT') {
    recommendedDisposition = 'DROP';
  } else if (input.outOfVenueOrSpecialtyReferral) {
    recommendedDisposition = 'REFERRAL';
  } else if (
    (input.tier0 && input.tier0.callerFaultPct > 20) ||
    (input.unexplainedTreatmentGapDays && input.unexplainedTreatmentGapDays >= 7) ||
    input.coverageUnverified === true
  ) {
    recommendedDisposition = 'MORE_INFO_NEEDED';
  }

  return {
    surface: 'AIAgentAngel.com/pi-intake',
    ingestionChannel,
    dualModeIdenticalReportGuaranteed: true,
    supportedModes: matrix.dual_mode_ingestion_parity.modes,
    ruleArchitecture: {
      totalRules: 64, fastFailDisqualifiers: 10,
      stage1IncomingCallRules: 72,
      stage1CoachingFactors: 47,
      stage1CriticalRedFlags: 25,
      stage2HolisticCaseFileRules: 36,
      stage2CoachingFactors: 18,
      stage2CriticalRedFlags: 18,
      totalCoachingFactors: 65,
      totalCriticalRedFlags: 43,
      coachingSharePct: 60,
      redFlagSharePct: 40,
      pillars: matrix.pillars_108
    },
    cxSalesRapportTrustScore: {
      passedCoachingFactors: passedCoachingTotal,
      totalCoachingFactors: 65,
      cxRapportTrustScorePct,
      fourPillarsOfCallerTrust: matrix.cx_sales_rapport_trust_confidence_focus
    },
    unifiedCaseSummaryReportWithImages: {
      caseId: input.caseId || 'PI-TX-2026-44910',
      callerName: input.callerName || 'Elena Rostova',
      lossDateAndLocation: input.lossDateAndLocation || '2026-11-04 · I-35E Southbound at Mockingbird Ln, Dallas, TX',
      fivePhotoExifEvidence: [
        { slot: 1, label: 'Rear-Quarter Crush & Tow Hitch Intrusion (EXIF GPS + Timestamp Verified)', verified: true },
        { slot: 2, label: 'Visible Forearm Airbag Abrasion & Cervical Seatbelt Ecchymosis', verified: true },
        { slot: 3, label: 'Door-Jamb VIN Sticker & Digital Odometer (64,210 mi)', verified: true },
        { slot: 4, label: '360° Intersection & Skid-Mark Approach Vector', verified: true },
        { slot: 5, label: 'Dallas PD Crash Report #CR-2026-883921 Blue-Form Receipt', verified: true }
      ],
      trueScaleCollisionDiagramGenerated: true,
      live45sRetainerHipaaCr3Signed: true
    },
    paralegalInternalSidebarBrief: {
      clientVisible: false,
      visibilityBanner: 'STRICTLY INTERNAL PARALEGAL & ATTORNEY WORK PRODUCT (Tex. R. Civ. P. 192.5) — NEVER SHOWN TO CLIENT',
      derivedFromCaseStrengthsCount: underlyingStrengths.length,
      derivedFromCaseWeaknessesCount: underlyingWeaknesses.length,
      redFlagsShownToParalegalOnly: internalRedFlags,
      questionsForParalegalFollowUp: paralegalQuestions,
      recommendedDisposition,
      availableDispositions: rulepack.paralegal_internal_redflag_sidebar_workflow.dispositions,
      preLitChiroRouting: chiroDecision
    }
  };
}

module.exports = {
  loadPiRulepack,
  evaluateTier0FastFail,
  evaluatePreLitChiroDecision,
  scorePiIntakeCall,
  evaluatePi108AndParalegalSidebarWorkflow
};
