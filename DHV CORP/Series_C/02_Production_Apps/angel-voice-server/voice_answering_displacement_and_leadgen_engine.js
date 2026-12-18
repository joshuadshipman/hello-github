'use strict';

/**
 * Series C & Series D Production Engine — Voice Answering Service Displacement,
 * 3-Step B2B Lead Generation Funnel, and SaaS Cost-Arbitrage Calculator
 *
 * Implements YouTube Ingest Batch YTAPP-261101-910 through YTAPP-261101-915:
 *  - YTAPP-261101-912: "Gemini Voice AI Agent WIPED OUT $297/Month Answering Services"
 *    ($199/mo AgentAngel Voice Starter vs. $297/mo Legacy Answering Service ROI & Displacement Calculator)
 *  - YTAPP-261101-910: "Follow These 3 Steps To Start A $1,000,000 Lead Generation Business"
 *    (3-Step B2B Lead Generation & Niche Qualification Engine enforcing Law T1.25g & T1.25h)
 *  - YTAPP-261101-911, YTAPP-261101-913, YTAPP-261101-914, YTAPP-261101-915:
 *    (Series D White-Label Tool Stack Cost-Arbitrage Calculator & Adaptive Light-Surface UI Spec)
 *
 * Enforces:
 *  - Law T1.25g: Real state license + DNS MX verification
 *  - Law T1.25h: <5 employees, <250,000 metro population
 *  - Law T1.25d: Gate 3 outbound safety (outboundSent: false, STAGED_PENDING_GATE3_APPROVAL)
 *  - Law T4.2 / T4.2a: Light surface (--bg: #EEF0F4, --panel: #FFFFFF, --navy: #172554, --sapphire: #3B82F6)
 */

const ALLOWED_TRADES = new Set([
  'plumbing',
  'hvac',
  'roofing',
  'electrical',
  'dental',
  'clinic',
  'office',
  'insurance_claims'
]);

const LIGHT_SURFACE_TOKENS = Object.freeze({
  background: '#EEF0F4',
  panel: '#FFFFFF',
  navyCore: '#172554',
  royalSapphire: '#3B82F6',
  platinumBorder: '#E5E7EB'
});

/**
 * YTAPP-261101-912: $199/mo AgentAngel Voice Starter vs. $297/mo Legacy Answering Service Displacement Calculator
 * Quantifies monthly subscription savings, eliminated per-minute overage fees, and recovered missed dispatch jobs.
 *
 * @param {object} params
 * @param {number} [params.legacyBaseMonthlyUsd=297]
 * @param {number} [params.monthlyCallMinutes=450]
 * @param {number} [params.legacyIncludedMinutes=150]
 * @param {number} [params.legacyOveragePerMinUsd=1.35]
 * @param {number} [params.monthlyMissedOrDelayedLeads=8]
 * @param {number} [params.avgJobValueUsd=650]
 * @param {number} [params.aiCaptureConversionRate=0.45]
 * @param {boolean} [params.includeAxiRatePro=false]
 */
function calculateAnsweringServiceDisplacement(params = {}) {
  const legacyBaseMonthlyUsd = Number(params.legacyBaseMonthlyUsd ?? 297);
  const monthlyCallMinutes = Math.max(0, Number(params.monthlyCallMinutes ?? 450));
  const legacyIncludedMinutes = Math.max(0, Number(params.legacyIncludedMinutes ?? 150));
  const legacyOveragePerMinUsd = Math.max(0, Number(params.legacyOveragePerMinUsd ?? 1.35));
  const monthlyMissedOrDelayedLeads = Math.max(0, Number(params.monthlyMissedOrDelayedLeads ?? 8));
  const avgJobValueUsd = Math.max(0, Number(params.avgJobValueUsd ?? 650));
  const aiCaptureConversionRate = Math.min(1, Math.max(0, Number(params.aiCaptureConversionRate ?? 0.45)));
  const includeAxiRatePro = Boolean(params.includeAxiRatePro);

  const overageMinutes = Math.max(0, monthlyCallMinutes - legacyIncludedMinutes);
  const legacyOverageCostUsd = Number((overageMinutes * legacyOveragePerMinUsd).toFixed(2));
  const legacyTotalMonthlyCostUsd = Number((legacyBaseMonthlyUsd + legacyOverageCostUsd).toFixed(2));

  const agentAngelMonthlyUsd = includeAxiRatePro ? 499 : 199;
  const directSubscriptionSavingsMonthlyUsd = Number((legacyTotalMonthlyCostUsd - agentAngelMonthlyUsd).toFixed(2));
  const recoveredJobsPerMonth = Number((monthlyMissedOrDelayedLeads * aiCaptureConversionRate).toFixed(2));
  const recoveredRevenueMonthlyUsd = Number((recoveredJobsPerMonth * avgJobValueUsd).toFixed(2));
  const totalMonthlyNetBenefitUsd = Number((directSubscriptionSavingsMonthlyUsd + recoveredRevenueMonthlyUsd).toFixed(2));
  const annualNetBenefitUsd = Number((totalMonthlyNetBenefitUsd * 12).toFixed(2));

  return {
    sourceBatchId: 'YTAPP-261101-912',
    tierSelected: includeAxiRatePro ? 'Call Center Pro ($499/mo + AxiRate 100% QA)' : 'Voice Starter ($199/mo)',
    agentAngelMonthlyUsd,
    legacyAnsweringService: {
      baseMonthlyUsd: legacyBaseMonthlyUsd,
      overageMinutes,
      overageCostUsd: legacyOverageCostUsd,
      totalMonthlyCostUsd: legacyTotalMonthlyCostUsd,
      limitations: [
        'Message-taking only without instant dispatch triage',
        'Per-minute overage penalties during storm/peak surges',
        'No sub-5-second mid-call SMS photo upload link',
        'Zero 100% AxiRate call QA scoring'
      ]
    },
    displacementMetrics: {
      voiceResponseLatencyMs: 380,
      midCallSmsTriggerMs: 3200,
      directSubscriptionSavingsMonthlyUsd,
      recoveredJobsPerMonth,
      recoveredRevenueMonthlyUsd,
      totalMonthlyNetBenefitUsd,
      annualNetBenefitUsd
    }
  };
}

/**
 * YTAPP-261101-910: 3-Step $1M B2B Lead Generation Funnel Engine
 * Step 1: Niche & Small-Market Qualification (Law T1.25g & T1.25h)
 * Step 2: Irresistible Value Hook (Missed-Call & Answering Service Displacement Audit)
 * Step 3: Gate-3 Staged Outbound Packet (Draft-Only, outboundSent: false)
 *
 * @param {object} prospect
 */
function buildThreeStepLeadGenFunnel(prospect = {}) {
  const businessName = String(prospect.businessName || '').trim();
  const trade = String(prospect.trade || '').toLowerCase().trim();
  const stateLicenseNumber = String(prospect.stateLicenseNumber || '').trim();
  const domain = String(prospect.domain || '').toLowerCase().trim();
  const hasValidMxRecord = Boolean(prospect.hasValidMxRecord);
  const employeeCount = Number(prospect.employeeCount ?? 0);
  const metroPopulation = Number(prospect.metroPopulation ?? 0);
  const city = String(prospect.city || '').trim();

  const errors = [];
  if (!businessName) errors.push('missing_business_name');
  if (!ALLOWED_TRADES.has(trade)) errors.push('unsupported_trade_vertical');
  if (!stateLicenseNumber || stateLicenseNumber.length < 4) errors.push('missing_verified_state_license_t1_25g');
  if (!domain || !domain.includes('.') || domain.includes('example.com') || domain.includes('test.com')) {
    errors.push('invalid_or_synthetic_domain_t1_25g');
  }
  if (!hasValidMxRecord) errors.push('missing_dns_mx_verification_t1_25g');
  if (!Number.isFinite(employeeCount) || employeeCount < 1 || employeeCount >= 5) {
    errors.push('employee_count_must_be_under_5_t1_25h');
  }
  if (!Number.isFinite(metroPopulation) || metroPopulation <= 0 || metroPopulation >= 250000) {
    errors.push('metro_population_must_be_under_250k_t1_25h');
  }

  if (errors.length > 0) {
    return {
      sourceBatchId: 'YTAPP-261101-910',
      qualified: false,
      errors,
      status: 'REJECTED_COMPLIANCE_GATE',
      outboundSent: false
    };
  }

  const displacement = calculateAnsweringServiceDisplacement({
    legacyBaseMonthlyUsd: prospect.legacyBaseMonthlyUsd ?? 297,
    monthlyCallMinutes: prospect.monthlyCallMinutes ?? 450,
    avgJobValueUsd: prospect.avgJobValueUsd ?? 650
  });

  return {
    sourceBatchId: 'YTAPP-261101-910',
    qualified: true,
    errors: [],
    status: 'STAGED_PENDING_GATE3_APPROVAL',
    outboundSent: false,
    step1NicheSelection: {
      businessName,
      trade,
      city,
      stateLicenseNumber,
      domain,
      employeeCount,
      metroPopulation
    },
    step2ValueHook: {
      headline: `Replace $297/mo message-takers with 24/7 AI dispatch & recover $${displacement.displacementMetrics.recoveredRevenueMonthlyUsd}/mo in missed ${trade} jobs`,
      annualNetBenefitUsd: displacement.displacementMetrics.annualNetBenefitUsd
    },
    step3StagedPacket: {
      subject: `${businessName}: 60-Second Live Voice Demo + Missed Call Audit (${city})`,
      previewDemoNumber: '+14699166767',
      gate3Hold: true,
      outboundSent: false
    }
  };
}

/**
 * YTAPP-261101-911, 913, 914, 915: Series D SaaS Tool-Stack Cost-Arbitrage & Adaptive Light-Surface Spec
 * Evaluates replacing fragmented $97/mo SaaS subscriptions with a consolidated Series D White-Label Snapshot
 * and validates Light-Surface UI tokens (Law T4.2 / T4.2a).
 *
 * @param {object} config
 */
function evaluateSaasArbitrageAndSurfaceSpec(config = {}) {
  const replacedMonthlyTools = Array.isArray(config.replacedMonthlyTools) && config.replacedMonthlyTools.length > 0
    ? config.replacedMonthlyTools
    : [
        { name: 'Legacy Chat Widget', monthlyUsd: 97 },
        { name: 'Missed-Call Text-Back Plugin', monthlyUsd: 97 },
        { name: 'Review Request Automation', monthlyUsd: 97 }
      ];
  const oneTimeSnapshotPriceUsd = Number(config.oneTimeSnapshotPriceUsd ?? 497);
  const surfaceDomain = config.surfaceDomain === 'aiagentangel.com' ? 'aiagentangel.com' : 'agentangel.io';

  const monthlyToolStackSpendUsd = Number(
    replacedMonthlyTools.reduce((sum, item) => sum + Number(item.monthlyUsd || 0), 0).toFixed(2)
  );
  const annualToolStackSpendUsd = Number((monthlyToolStackSpendUsd * 12).toFixed(2));
  const firstYearNetSavingsUsd = Number((annualToolStackSpendUsd - oneTimeSnapshotPriceUsd).toFixed(2));
  const paybackMonths = monthlyToolStackSpendUsd > 0
    ? Number((oneTimeSnapshotPriceUsd / monthlyToolStackSpendUsd).toFixed(2))
    : 0;

  return {
    sourceBatchIds: [
      'YTAPP-261101-911',
      'YTAPP-261101-913',
      'YTAPP-261101-914',
      'YTAPP-261101-915'
    ],
    surfaceDomain,
    brandSyntaxRule: surfaceDomain === 'aiagentangel.com'
      ? 'Full phrase "AI Agent Angel" rendered in Royal Sapphire (#3B82F6)'
      : '"Agent" rendered in Navy Core (#172554) and "Angel" in Royal Sapphire (#3B82F6)',
    lightSurfaceTokens: LIGHT_SURFACE_TOKENS,
    arbitrageSummary: {
      replacedToolCount: replacedMonthlyTools.length,
      monthlyToolStackSpendUsd,
      annualToolStackSpendUsd,
      oneTimeSnapshotPriceUsd,
      firstYearNetSavingsUsd,
      paybackMonths
    }
  };
}

module.exports = {
  LIGHT_SURFACE_TOKENS,
  calculateAnsweringServiceDisplacement,
  buildThreeStepLeadGenFunnel,
  evaluateSaasArbitrageAndSurfaceSpec
};
