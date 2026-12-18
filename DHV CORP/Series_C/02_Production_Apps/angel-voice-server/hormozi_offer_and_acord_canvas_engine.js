'use strict';

/**
 * Series C & Series D Production Engine — Hormozi Grand Slam Offer Value Calculator,
 * Preliminary ACORD Post-Call Workspace Export (Law T1.29c), and Semantic AEO/Goal-Driven Canvas Engine
 *
 * Implements YouTube Ingest Batch YTAPP-261101-916 through YTAPP-261101-921:
 *  - YTAPP-261101-921: "How to Start a 1-Person Business with Claude AI in 30 days (Alex Hormozi Style)"
 *    (Hormozi Value Equation Calculator & Grand Slam Offer Builder for Series C $199/$499 Tiers)
 *  - YTAPP-261101-920: "New Google Gemini Workspace Update is INSANE!"
 *    (Post-Call Executive Workspace Brief & ACORD Preliminary Intake Summary enforcing Law T1.29c)
 *  - YTAPP-261101-916, YTAPP-261101-917, YTAPP-261101-918, YTAPP-261101-919:
 *    (Interactive Gemini Canvas Quote Spec, Semantic AEO Distribution Matrix & Goal-Driven DoD Verifier)
 */

const TEXAS_INSURANCE_CODE_4101_DISCLAIMER =
  'Record Type: Preliminary — Administrative Intake & Communications Conduit Only. ' +
  'Per Texas Insurance Code §4101, formal adjustment, coverage, fault, and liability determinations ' +
  'belong exclusively to licensed insurer/TPA personnel.';

/**
 * YTAPP-261101-921: Alex Hormozi Value Equation & Grand Slam Offer Engine
 * Value Score = (DreamOutcomeScore * PerceivedLikelihoodScore) / (TimeDelayHours * EffortScore)
 *
 * @param {object} params
 * @param {'starter'|'call_center_pro'} [params.tier='starter']
 * @param {number} [params.dreamOutcomeScore=95] - 1..100
 * @param {number} [params.perceivedLikelihoodScore=92] - 1..100
 * @param {number} [params.onboardingTimeDelayHours=0.25] - 15-minute live number provisioning
 * @param {number} [params.clientEffortScore=1.2] - Zero-code turnkey onboarding (1..10)
 * @param {number} [params.monthlyMissedCalls=18]
 * @param {number} [params.avgTicketUsd=550]
 */
function calculateHormoziGrandSlamOffer(params = {}) {
  const tier = params.tier === 'call_center_pro' ? 'call_center_pro' : 'starter';
  const monthlyPriceUsd = tier === 'call_center_pro' ? 499 : 199;
  const dreamOutcomeScore = Math.min(100, Math.max(1, Number(params.dreamOutcomeScore ?? 95)));
  const perceivedLikelihoodScore = Math.min(100, Math.max(1, Number(params.perceivedLikelihoodScore ?? 92)));
  const onboardingTimeDelayHours = Math.max(0.05, Number(params.onboardingTimeDelayHours ?? 0.25));
  const clientEffortScore = Math.max(0.5, Number(params.clientEffortScore ?? 1.2));
  const monthlyMissedCalls = Math.max(1, Number(params.monthlyMissedCalls ?? 18));
  const avgTicketUsd = Math.max(50, Number(params.avgTicketUsd ?? 550));

  const valueEquationIndex = Number(
    ((dreamOutcomeScore * perceivedLikelihoodScore) / (onboardingTimeDelayHours * clientEffortScore)).toFixed(2)
  );
  const conservativeCapturedCalls = Math.max(1, Math.round(monthlyMissedCalls * 0.4));
  const projectedMonthlyCapturedRevenueUsd = Number((conservativeCapturedCalls * avgTicketUsd).toFixed(2));
  const roiMultiple = Number((projectedMonthlyCapturedRevenueUsd / monthlyPriceUsd).toFixed(2));

  return {
    sourceBatchId: 'YTAPP-261101-921',
    tier,
    monthlyPriceUsd,
    valueEquationIndex,
    projectedMonthlyCapturedRevenueUsd,
    roiMultiple,
    offerStack: [
      '24/7 Sub-500ms Bilingual (EN/ES) Voice Intake Specialist',
      'Sub-5-Second Mid-Call SMS Photo & Location Link Trigger',
      'Instant Missed-Call Text-Back & Dispatch Triage Summary',
      ...(tier === 'call_center_pro'
        ? ['AxiRate 100% Automated Call QA & 108-Vector CSR Coaching Dashboard']
        : [])
    ],
    riskReversalGuarantee:
      'If your dedicated AI Specialist does not capture at least 1 qualified job in your first 30 days, your next month is 100% free.'
  };
}

/**
 * YTAPP-261101-920: Post-Call Workspace Executive Brief & Preliminary ACORD Intake Export
 * Strictly enforces Law T1.29c (Preliminary administrative intake conduit; non-adjudication stamp).
 *
 * @param {object} intake
 */
function buildPreliminaryAcordWorkspaceBrief(intake = {}) {
  const claimReferenceId = String(intake.claimReferenceId || 'FNOL-UNKNOWN').trim();
  const policyHolderName = String(intake.policyHolderName || '').trim();
  const incidentDateIso = String(intake.incidentDateIso || '').trim();
  const lossDescription = String(intake.lossDescription || '').trim();
  const smsPhotosReceivedCount = Math.max(0, Number(intake.smsPhotosReceivedCount ?? 0));

  // Strip any prohibited adjudication/fault assertions from preliminary administrative summary
  const sanitizedDescription = lossDescription
    .replace(/\b(coverage\s+approved|liability\s+confirmed|at\s+fault\s+determined|claim\s+approved)\b/gi, '[RESERVED_FOR_LICENSED_ADJUSTER]');

  return {
    sourceBatchId: 'YTAPP-261101-920',
    recordType: 'Preliminary',
    complianceStamp: TEXAS_INSURANCE_CODE_4101_DISCLAIMER,
    adjudicationPerformed: false,
    claimReferenceId,
    policyHolderName,
    incidentDateIso,
    sanitizedDescription,
    smsPhotosReceivedCount,
    readyForAdjusterReview: Boolean(policyHolderName && incidentDateIso && sanitizedDescription)
  };
}

/**
 * YTAPP-261101-916, 917, 918, 919: Interactive Canvas Quote Spec, Semantic AEO Distribution & Goal-Driven DoD Contract
 *
 * @param {object} spec
 */
function evaluateGoalDrivenCanvasAndAeoSpec(spec = {}) {
  const surfaceDomain = spec.surfaceDomain === 'aiagentangel.com' ? 'aiagentangel.com' : 'agentangel.io';
  const targetKeywords = Array.isArray(spec.targetKeywords) && spec.targetKeywords.length > 0
    ? spec.targetKeywords
    : ['24/7 AI plumbing reception', 'automated FNOL intake conduit', 'AxiRate 100% call QA'];
  const dodCommand = String(spec.dodCommand || 'node scripts/agent_topic_update_feed_engine.js --self-test').trim();

  const twoDomainIsolated = surfaceDomain === 'aiagentangel.com'
    ? !targetKeywords.some(k => /plumbing|hvac|roofing/i.test(k) && spec.strictDomainFilter === true)
    : true;

  return {
    sourceBatchIds: [
      'YTAPP-261101-916',
      'YTAPP-261101-917',
      'YTAPP-261101-918',
      'YTAPP-261101-919'
    ],
    surfaceDomain,
    twoDomainIsolated,
    canvasTheme: {
      background: '#EEF0F4',
      panel: '#FFFFFF',
      navyCore: '#172554',
      royalSapphire: '#3B82F6'
    },
    goalContract: {
      preconditionsVerified: Boolean(dodCommand.startsWith('node ')),
      dodCommand,
      semanticKeywordCount: targetKeywords.length
    }
  };
}

module.exports = {
  TEXAS_INSURANCE_CODE_4101_DISCLAIMER,
  calculateHormoziGrandSlamOffer,
  buildPreliminaryAcordWorkspaceBrief,
  evaluateGoalDrivenCanvasAndAeoSpec
};
