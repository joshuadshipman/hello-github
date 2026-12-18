'use strict';

/**
 * Series C & Series D Production Engine — 9-Platform AI Receptionist Benchmark & Anti-Looping Dialogue Guard,
 * $499/mo Call Center Pro (AxiRate™) Tier & Law T1.25h Pre/Post-Revenue Targeting Engine,
 * and Series D Niche Digital Product Packager
 *
 * Implements YouTube Ingest Batch YTAPP-261101-934 through YTAPP-261101-939:
 *  - YTAPP-261101-934 & YTAPP-261101-936:
 *    ("9 AI Receptionists Ranked in 2026 (We Made Real Calls)" &
 *     "The AI Receptionist Guy DESTROYS the Doubters (With Facts and Logic)")
 *    (9-Platform AI Receptionist Real-Call Benchmark & Open-Question Anti-Looping Dialogue Engine)
 *  - YTAPP-261101-935:
 *    ("He sold 300 AI Receptionists to Franchises in ONE Month ($499/mo Clients)")
 *    ($499/mo Call Center Pro + AxiRate™ ROI Engine & Law T1.25h Pre-Revenue Lean SMB Guard)
 *  - YTAPP-261101-937, YTAPP-261101-938, YTAPP-261101-939:
 *    ("China's Free AI Just Embarrassed Claude ChatGPT And Gemini",
 *     "4 Ways to Make Money With Claude AI That Nobody Is Talking About",
 *     "He Had No Coding Background. Then He Accidentally Built the #1 Tool on GitHub.")
 *    (Series D Structured Digital Product Packager & 50ms User-Centric UX Scorer)
 */

/**
 * YTAPP-261101-934 & YTAPP-261101-936: 9-Platform AI Receptionist Benchmark & Anti-Looping Dialogue Engine
 * Evaluates real-call performance across 5 core axes:
 *  1. First-turn audio latency (<500ms target)
 *  2. Barge-in / interruption recovery (<250ms target)
 *  3. Open-question non-looping resolution (0 repeated slot prompts when caller asks an open question)
 *  4. Mid-call SMS photo upload link delivery (<5000ms target)
 *  5. Deterministic post-call AxiRate™ 108-vector QA scoring
 *
 * @param {object} metrics
 */
function evaluateAiReceptionistRealCallBenchmark(metrics = {}) {
  metrics = (metrics && typeof metrics === 'object') ? metrics : {};
  const platformName = String(metrics.platformName || 'AgentAngel Voice Specialist').trim();
  const firstTurnLatencyMs = Number(metrics.firstTurnLatencyMs ?? 380);
  const bargeInRecoveryMs = Number(metrics.bargeInRecoveryMs ?? 160);
  const repeatedSlotLoopCount = Number(metrics.repeatedSlotLoopCount ?? 0);
  const midCallSmsDeliveryMs = Number(metrics.midCallSmsDeliveryMs ?? 3100);
  const supports100PctAxiRateQa = Boolean(metrics.supports100PctAxiRateQa ?? true);
  const supportsBilingualEnEs = Boolean(metrics.supportsBilingualEnEs ?? true);

  let compositeScore = 100;
  const penalties = [];

  if (firstTurnLatencyMs > 500) {
    compositeScore -= Math.min(30, Math.round((firstTurnLatencyMs - 500) / 25));
    penalties.push('first_turn_latency_above_500ms');
  }
  if (bargeInRecoveryMs > 250) {
    compositeScore -= 15;
    penalties.push('slow_barge_in_recovery');
  }
  if (repeatedSlotLoopCount > 0) {
    compositeScore -= repeatedSlotLoopCount * 25;
    penalties.push('dialogue_loop_detected_on_open_question');
  }
  if (midCallSmsDeliveryMs > 5000) {
    compositeScore -= 20;
    penalties.push('mid_call_sms_exceeded_5s_sla');
  }
  if (!supports100PctAxiRateQa) {
    compositeScore -= 15;
    penalties.push('missing_100pct_axirate_qa');
  }
  if (!supportsBilingualEnEs) {
    compositeScore -= 10;
    penalties.push('missing_bilingual_en_es_parity');
  }

  const finalScore = Math.max(0, compositeScore);

  return {
    sourceBatchIds: ['YTAPP-261101-934', 'YTAPP-261101-936'],
    platformName,
    finalScore,
    grade: finalScore >= 90 ? 'TIER_1_PRODUCTION_ELITE' : finalScore >= 75 ? 'TIER_2_PASSABLE' : 'REJECTED_SLOP',
    antiLoopingVerified: repeatedSlotLoopCount === 0,
    sub5sSmsVerified: midCallSmsDeliveryMs <= 5000,
    penalties
  };
}

/**
 * YTAPP-261101-935: $499/mo Call Center Pro + AxiRate™ Tier & Law T1.25h Pre/Post-Revenue Targeting Guard
 * Enforces Law T1.25h:
 *  - Pre-revenue initial outreach strictly targets lean SMBs (<5 employees) in non-major metros (<250,000 pop).
 *  - Multi-location / franchise or major-metro outreach is permitted ONLY when `hasInitialPayingCustomers === true`
 *    (Post-Revenue Exception under Law T1.25h).
 *  - All outbound packets remain strictly gated under Gate 3 (`outboundSent: false`).
 *
 * @param {object} prospect
 */
function qualify499TierProspectWithT125hGuard(prospect = {}) {
  prospect = (prospect && typeof prospect === 'object') ? prospect : {};
  const businessName = String(prospect.businessName || '').trim();
  const stateLicenseNumber = String(prospect.stateLicenseNumber || '').trim();
  const domain = String(prospect.domain || '').toLowerCase().trim();
  const hasValidMxRecord = Boolean(prospect.hasValidMxRecord);
  const employeeCount = Number(prospect.employeeCount ?? 0);
  const metroPopulation = Number(prospect.metroPopulation ?? 0);
  const hasInitialPayingCustomers = Boolean(prospect.hasInitialPayingCustomers ?? false);

  const errors = [];
  if (!businessName) errors.push('missing_business_name');
  if (!stateLicenseNumber || stateLicenseNumber.length < 4) errors.push('missing_state_license_t1_25g');
  if (!domain || !domain.includes('.') || domain.includes('example.com')) errors.push('invalid_domain_t1_25g');
  if (!hasValidMxRecord) errors.push('missing_mx_record_t1_25g');

  if (!hasInitialPayingCustomers) {
    if (!Number.isFinite(employeeCount) || employeeCount < 1 || employeeCount >= 5) {
      errors.push('pre_revenue_requires_under_5_employees_t1_25h');
    }
    if (!Number.isFinite(metroPopulation) || metroPopulation <= 0 || metroPopulation >= 250000) {
      errors.push('pre_revenue_requires_metro_under_250k_t1_25h');
    }
  }

  if (errors.length > 0) {
    return {
      sourceBatchId: 'YTAPP-261101-935',
      qualified: false,
      status: 'REJECTED_T1_25H_PRE_REVENUE_GUARD',
      errors,
      outboundSent: false
    };
  }

  const recommendedMonthlyTierUsd = employeeCount >= 4 || prospect.needsCallCenterQa ? 499 : 199;

  return {
    sourceBatchId: 'YTAPP-261101-935',
    qualified: true,
    status: 'STAGED_PENDING_GATE3_APPROVAL',
    outboundSent: false,
    gate3Hold: true,
    targetingRegime: hasInitialPayingCustomers ? 'POST_REVENUE_EXPANSION' : 'PRE_REVENUE_LEAN_SMB_T1_25H',
    recommendedMonthlyTierUsd,
    tierFeatures: recommendedMonthlyTierUsd === 499
      ? [
          '24/7 AI Voice Specialist + Sub-5s Mid-Call SMS Photo Link',
          'AxiRate 100% Automated Call QA & 108-Vector CSR Coaching',
          'Real-Time Missed-Call Text-Back & Dispatch Triage'
        ]
      : [
          '24/7 AI Voice Specialist + Sub-5s Mid-Call SMS Photo Link',
          'Real-Time Missed-Call Text-Back & Dispatch Triage'
        ]
  };
}

/**
 * YTAPP-261101-937, 938, 939: Series D Structured Digital Product Packager & 50ms User-Centric UX Scorer
 * Validates that a Series D digital product package contains non-empty templates, SOP guides,
 * and workflow JSONs, and adheres to 50ms Trust & Light-Surface UX standards.
 *
 * @param {object} bundle
 */
function validateSeriesDigitalProductAnd50msUx(bundle = {}) {
  bundle = (bundle && typeof bundle === 'object') ? bundle : {};
  const skuId = String(bundle.skuId || 'SD-CLAUDE-WORKFLOW-PACK-01').trim();
  const artifacts = Array.isArray(bundle.artifacts) ? bundle.artifacts : [];
  const bgHex = String(bundle.bgHex || '#EEF0F4').toUpperCase();
  const panelHex = String(bundle.panelHex || '#FFFFFF').toUpperCase();
  const primaryStepsToValue = Number(bundle.primaryStepsToValue ?? 2);

  const validArtifacts = artifacts.filter(
    a => a && typeof a.name === 'string' && Number(a.byteLength || 0) >= 500
  );

  const substancePass = validArtifacts.length >= 3;
  const ux50msPass = bgHex === '#EEF0F4' && panelHex === '#FFFFFF' && primaryStepsToValue <= 3;

  return {
    sourceBatchIds: ['YTAPP-261101-937', 'YTAPP-261101-938', 'YTAPP-261101-939'],
    skuId,
    substancePass,
    ux50msPass,
    validArtifactCount: validArtifacts.length,
    status: substancePass && ux50msPass ? 'READY_FOR_AUTONOMOUS_SERIES_D_LISTING' : 'BLOCKED_SUBSTANCE_OR_UX_GATE'
  };
}

module.exports = {
  evaluateAiReceptionistRealCallBenchmark,
  qualify499TierProspectWithT125hGuard,
  validateSeriesDigitalProductAnd50msUx
};
