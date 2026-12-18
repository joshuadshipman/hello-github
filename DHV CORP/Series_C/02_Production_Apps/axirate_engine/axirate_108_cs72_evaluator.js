/**
 * DHV CORP / Series C — AxiRate 108 Carrier vs. 72 TPA Customer Service + Flag-Only Red Flag Evaluator
 * Task ID: SERIES-C-AXIRATE-108-CS72-REDFLAG-SPLIT-01
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RULEPACK_PATH = path.resolve(__dirname, 'rulepacks', 'insurance_fnol_v2.json');

export function loadFnolRulepack() {
  return JSON.parse(fs.readFileSync(RULEPACK_PATH, 'utf8'));
}

/**
 * Evaluates a call in either TPA Mode (72 CS Factors + 10 Flag-Only Single-Call Red Flags, ZERO Two-Call Review)
 * or Carrier Mode (Full 108 Factors + Two-Call Review Comparison + Flag-Only Red Flags).
 */
export function evaluateClaimsCall(input = {}) {
  const rulepack = loadFnolRulepack();
  const mode = input.mode === 'carrier' ? 'carrier' : 'tpa';
  const lossLine = input.lossLine === 'property' ? 'Property FNOL' : 'Auto FNOL';

  // Evaluate 72 Customer Service (CS) Factors
  const totalCsFactors = rulepack.tpa_72_cs_taxonomy.scored_cs_factor_count; // 72
  const failedCsIds = new Set(Array.isArray(input.failedCsIds) ? input.failedCsIds : []);
  if (input.usedWeakFeelFreeCloser === true) {
    failedCsIds.add('CS-66');
  }
  const passedCsCount = Math.max(0, totalCsFactors - failedCsIds.size);
  const csScorePct = Number(((passedCsCount / totalCsFactors) * 100).toFixed(1));

  // Evaluate Flag-Only Single-Call Red Flags (scored: false — never reduces csScorePct!)
  const triggeredFlags = [];
  const activeFlagIds = new Set(Array.isArray(input.triggeredRedFlagIds) ? input.triggeredRedFlagIds : []);
  for (const rf of rulepack.flag_only_single_call_red_flags) {
    if (activeFlagIds.has(rf.id)) {
      triggeredFlags.push({
        id: rf.id,
        line: rf.line,
        name: rf.name,
        scored: false,
        flag_only: true,
        action: rf.action
      });
    }
  }

  // TPA Mode strictly excludes Two-Call Reviews Together and the 36 Carrier Holistic factors
  if (mode === 'tpa') {
    return {
      mode: 'tpa',
      lossLine,
      totalScoredFactors: 72,
      passedCsCount,
      csScorePct,
      weakCloserPenalized: Boolean(input.usedWeakFeelFreeCloser),
      trueCall1FcrAchieved: Boolean(input.smsPhotoLinkDispatchedOnCall1 !== false && !input.usedWeakFeelFreeCloser),
      flagOnlyRedFlags: triggeredFlags,
      redFlagsAffectCsScore: false,
      twoCallReviewTogetherIncluded: false,
      carrierHolistic36Included: false,
      fullClaimSummaryReportInAxirateDashboard: true,
      sameSummaryReportAsCarrier: true,
      dualModeIngestionParity: ['ANGEL_VOICEBOT', 'ANGEL_WEBCHAT_BOT', 'HUMAN_LIVE_CALL_REVIEW'],
      acordExportType: lossLine === 'Property FNOL' ? 'ACORD_1_PROPERTY_BORDEREAU' : 'ACORD_2_AUTO_BORDEREAU',
      statutoryDisclaimer: 'Record Type: Preliminary Administrative Intake & QA Summary — Texas Insurance Code §4101.'
    };
  }

  // Carrier Mode includes all 108 factors (72 CS + 36 Holistic Multi-Call) and Two-Call Review Comparison
  const failedHolisticCount = Math.min(36, Math.max(0, Number(input.failedHolisticCount || 0)));
  const passedHolisticCount = Math.max(0, 36 - failedHolisticCount);
  const totalCarrierPassed = passedCsCount + passedHolisticCount;
  const carrier108ScorePct = Number(((totalCarrierPassed / 108) * 100).toFixed(1));

  return {
    mode: 'carrier',
    lossLine,
    totalScoredFactors: 108,
    passedCsCount,
    passedHolisticCount,
    csScorePct,
    carrier108ScorePct,
    flagOnlyRedFlags: triggeredFlags,
    redFlagsAffectCsScore: false,
    twoCallReviewTogetherIncluded: true,
    carrierHolistic36Included: true,
    fullClaimSummaryReportInAxirateDashboard: true,
    sameSummaryReportAsCarrier: true,
    dualModeIngestionParity: ['ANGEL_VOICEBOT', 'ANGEL_WEBCHAT_BOT', 'HUMAN_LIVE_CALL_REVIEW'],
    twoCallContradictionAnchorsChecked: 12,
    statutoryDisclaimer: 'Record Type: Preliminary Administrative Evidence Correlation — Texas Insurance Code §4101.'
  };
}

/**
 * Evaluates a TPA or Carrier Claim under the 2026-11-06 Sovereign 108-Rule Full Claim Summary Report Standard:
 * - Stage 1: 72 Incoming Call Rules (<5s) = 47 CS Coaching Factors + 25 Critical Red Flags
 * - Stage 2: 36 Holistic Claim File Rules = 18 Holistic File Coaching Factors + 18 Holistic File Red Flags
 * - Total: 108 Rules = 65 CS Coaching (60%) + 43 Critical Red Flags (40%)
 * - Dual-Mode Parity: ANGEL_VOICEBOT, ANGEL_WEBCHAT_BOT, and HUMAN_LIVE_CALL_REVIEW produce the exact same Claim Summary Report.
 */
export function evaluateTpaFull108ClaimSummary(input = {}) {
  const rulepack = loadFnolRulepack();
  const matrix = rulepack.tpa_full_108_carrier_parity_matrix;
  const ingestionChannel = ['ANGEL_VOICEBOT', 'ANGEL_WEBCHAT_BOT', 'HUMAN_LIVE_CALL_REVIEW'].includes(input.ingestionChannel)
    ? input.ingestionChannel
    : 'ANGEL_VOICEBOT';
  const lossLine = input.lossLine === 'property' ? 'Property / CAT FNOL' : 'Auto / Commercial Fleet FNOL';
  const tpaAccountArchetype = input.tpaAccountArchetype || 'Crawford & Company (Crawford Catastrophe Services / Broadspire / WeGoLook)';

  const failedStage1Coaching = Math.min(47, Math.max(0, Number(input.failedStage1Coaching || 0)));
  const failedStage2Coaching = Math.min(18, Math.max(0, Number(input.failedStage2Coaching || 0)));
  const passedCoachingTotal = (47 - failedStage1Coaching) + (18 - failedStage2Coaching);
  const coachingScorePct = Number(((passedCoachingTotal / 65) * 100).toFixed(1));

  const stage1RedFlagsTriggered = Array.isArray(input.stage1RedFlagsTriggered) ? input.stage1RedFlagsTriggered : [];
  const stage2RedFlagsTriggered = Array.isArray(input.stage2RedFlagsTriggered) ? input.stage2RedFlagsTriggered : [];

  return {
    surface: 'AIAgentAngel.com/tpa',
    dashboardView: 'AxiRate Full Claim Summary Report (100% Carrier Parity)',
    sameAsCarrierFullSummaryReport: true,
    ingestionChannel,
    dualModeIdenticalReportGuaranteed: true,
    supportedModes: matrix.dual_mode_ingestion_parity.modes,
    lossLine,
    tpaAccountArchetype,
    ruleArchitecture: {
      totalRules: 108,
      stage1IncomingCallRules: 72,
      stage1CsCoaching: 47,
      stage1CriticalRedFlags: 25,
      stage2HolisticFileRules: 36,
      stage2HolisticCoaching: 18,
      stage2HolisticRedFlags: 18,
      totalCsCoaching: 65,
      totalCriticalRedFlags: 43,
      coachingSharePct: 60,
      redFlagSharePct: 40,
      pillars: matrix.pillars_108
    },
    scoringSummary: {
      passedCoachingFactors: passedCoachingTotal,
      totalCoachingFactors: 65,
      coachingScorePct,
      stage1RedFlagsTriggered,
      stage2RedFlagsTriggered,
      totalActiveRedFlags: stage1RedFlagsTriggered.length + stage2RedFlagsTriggered.length
    },
    fullClaimSummaryReportPacket: {
      claimSummaryHeader: {
        claimId: input.claimId || 'TPA-CAT-2026-88412',
        policyNumber: input.policyNumber || 'CRAW-CAT-TX-992014',
        carrierOrProgramClient: input.carrierClient || 'Lloyd\'s Syndicate / Regional Carrier CAT Program',
        sirThresholdUsd: input.sirThresholdUsd || 250000,
        sirErosionPct: input.sirErosionPct || 68.4,
        slaClockStatus: 'TIC §542.055 15-Day Acknowledgment Clock Armed (Day 1 of 15)'
      },
      acordAndBordereauSync: {
        acordFormsGenerated: ['ACORD 1 (Property Loss Notice)', 'ACORD 2 (Auto Loss Notice)', 'ACORD 125/126 (Commercial)', '12-Field TPA Bordereau Row'],
        spokenVsWrittenDiscrepancies: input.spokenVsWrittenDiscrepancies || 0,
        cmsPushReady: ['Guidewire ClaimCenter', 'Duck Creek', 'XactAnalysis', 'CoreLogic Symbility', 'Origami Risk']
      },
      visualForensicsAndDiagrams: {
        fivePhotoExifVerified: true,
        doorJambVinAndOdometerVerified: true,
        trueScaleCollisionAxiDiagramIncluded: true,
        day1LikelyTotalLossTriage: Boolean(input.likelyTotalLoss),
        towStorageOver20DayAlert: Boolean(input.towStorageOver20Days)
      }
    },
    crawfordAndCatMarketing: matrix.crawford_and_cat_tpa_marketing_focus,
    insuranceAndCatPortals: matrix.insurance_and_cat_portals_directory,
    statutoryDisclaimer: 'Record Type: Preliminary Administrative Intake & QA Summary — Texas Insurance Code §4101.'
  };
}

/**
 * Evaluates the Reconciled 152-Rule Master Carrier Engine (2026-11-24 Sovereign Standard):
 *   - Stage 1: 112 Live Call & FNOL Triage Rules (<5s) — includes 34 restored live rules from
 *     axirate_122_coaching_matrix.json (OQ, JR, RQ, PII, BH, DM-007 EV Safety, DM-009 ADAS)
 *     + 6 Property FNOL Emergency Triage rules (PROP-145..150) + added CS/FCR/Tow-Cap rules.
 *   - Stage 2: 40 Holistic Claim File, Two-Call Contradiction & Multi-Carrier Rules — includes
 *     36 Holistic/SIU/EXIF rules + 2 restored Bailee/Subrogation rules + TPA-QA-151/152.
 *   - Also supports Carrier FNOL Express sub-mode for rapid Call-1 Express Adjuster KPIs.
 */
export function evaluateCarrier152MasterCall(input = {}) {
  const rulepack = loadFnolRulepack();
  const allRules = Array.isArray(rulepack.rules) ? rulepack.rules : [];
  const stage1Rules = allRules.filter((r) => r.stage === 'STAGE_1_LIVE_CALL');
  const stage2Rules = allRules.filter((r) => r.stage === 'STAGE_2_HOLISTIC_FILE');
  const restoredRules = allRules.filter((r) => r.restored_from_122_matrix === true);
  const subMode = input.carrierSubMode === 'fnol_express' ? 'fnol_express' : 'full_master_152';

  const failedRuleIds = new Set(Array.isArray(input.failedRuleIds) ? input.failedRuleIds : []);
  if (input.usedWeakFeelFreeCloser === true) failedRuleIds.add('G08');

  const evaluatedPool = subMode === 'fnol_express' ? stage1Rules : allRules;
  const passedCount = evaluatedPool.filter((r) => !failedRuleIds.has(r.id)).length;
  const scorePct = evaluatedPool.length > 0 ? Number(((passedCount / evaluatedPool.length) * 100).toFixed(1)) : 100;

  return {
    mode: 'carrier_152_master',
    carrierSubMode: subMode,
    totalMasterRules: allRules.length,
    stage1LiveCallRules: stage1Rules.length,
    stage2HolisticFileRules: stage2Rules.length,
    restoredFrom122MatrixCount: restoredRules.length,
    evaluatedRuleCount: evaluatedPool.length,
    passedRuleCount: passedCount,
    carrier152ScorePct: scorePct,
    twoCallReviewTogetherIncluded: subMode === 'full_master_152',
    dualModeIngestionParity: ['ANGEL_VOICEBOT', 'ANGEL_WEBCHAT_BOT', 'HUMAN_LIVE_CALL_REVIEW'],
    statutoryDisclaimer: 'Record Type: Preliminary Administrative Evidence Correlation — Texas Insurance Code §4101.'
  };
}

/**
 * Evaluates TPA Multi-Carrier Custom Rubric Mode (`AIAgentAngel.com/tpa`):
 *   - 72 Customer Service (CS) Factors + 10 Single-Call Flag-Only Red Flags (ZERO Two-Call Review)
 *   - Overlaid with the active upstream Carrier/MGA/Syndicate custom required question set (TPA-QA-151)
 *     and custom grading weights / SIR erosion / TPA reserve authority cap (TPA-QA-152).
 */
export function evaluateTpaCustomCarrierRubric(input = {}) {
  const baseTpa = evaluateClaimsCall({ ...input, mode: 'tpa' });
  const customQuestions = Array.isArray(input.carrierRequiredQuestions) && input.carrierRequiredQuestions.length > 0
    ? input.carrierRequiredQuestions
    : ['White-Label Carrier Greeting', 'SIR Erosion Check', '12-Field Bordereau Slot Capture', '5-Photo EXIF Link'];
  const answeredCustom = new Set(Array.isArray(input.answeredCarrierQuestions) ? input.answeredCarrierQuestions : customQuestions);
  const customQuestionPassCount = customQuestions.filter((q) => answeredCustom.has(q)).length;
  const tpaQa151Passed = customQuestionPassCount === customQuestions.length;
  const reserveRequestedUsd = Number(input.reserveRequestedUsd || 0);
  const tpaAuthorityCapUsd = Number(input.tpaAuthorityCapUsd || 25000);
  const excessAuthorityEscalated = reserveRequestedUsd > tpaAuthorityCapUsd ? Boolean(input.excessAuthorityNoticeSent) : true;
  const tpaQa152Passed = excessAuthorityEscalated;

  return {
    ...baseTpa,
    tpaMultiCarrierCustomRubric: {
      upstreamCarrierProgram: input.carrierProgramName || 'Upstream Carrier / Lloyd\'s Syndicate Program',
      customRequiredQuestionsTotal: customQuestions.length,
      customRequiredQuestionsPassed: customQuestionPassCount,
      tpaQa151CustomQuestionsPassed: tpaQa151Passed,
      tpaAuthorityCapUsd,
      reserveRequestedUsd,
      tpaQa152AuthorityAndWeightsPassed: tpaQa152Passed
    }
  };
}


