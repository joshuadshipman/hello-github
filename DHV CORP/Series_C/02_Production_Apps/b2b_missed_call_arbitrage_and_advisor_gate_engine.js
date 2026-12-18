'use strict';

/**
 * Series C & Series D — SMB Missed-Call Revenue Arbitrage Calculator (YTAPP-261101-858),
 * Law T1.29b 5-Prerequisite Commercial Pilot Advisor Gate (YTAPP-261101-861),
 * and Multi-Engine AEO/MEO Demand-Gen Snippet Builder (YTAPP-261101-856, 857, 859, 860)
 */

const REGULATED_VERTICALS = new Set(['claims', 'auto_fnol', 'tpa', 'insurance', 'texas_pi_legal']);

function parseFiniteNumber(val, defaultVal, invalidFallback) {
  if (val === undefined) return defaultVal;
  const n = Number(val);
  return Number.isFinite(n) ? n : invalidFallback;
}

/**
 * Calculates deterministic SMB contractor missed-call revenue leakage and ROI
 * across Founding ($100/mo), Standard ($199/mo), and Call Center Pro ($499/mo) tiers.
 */
function calculateSmbMissedCallRevenueArbitrage(metrics = {}) {
  const m = (metrics && typeof metrics === 'object') ? metrics : {};
  const trade = String(m.trade || 'plumbing').trim().toLowerCase() || 'plumbing';
  const rawMissed = parseFiniteNumber(m.missedCallsPerWeek, 8, 0);
  const missedCallsPerWeek = Math.max(0, rawMissed);
  const rawTicket = parseFiniteNumber(m.avgTicketUsd, 450, 50);
  const avgTicketUsd = Math.max(50, rawTicket);
  const rawClose = parseFiniteNumber(m.closeRateOnRecovered, 0.35, 0.05);
  const closeRateOnRecovered = Math.min(1, Math.max(0.05, rawClose));
  const employeeCount = parseFiniteNumber(m.employeeCount, 3, 0);
  const metroPopulation = parseFiniteNumber(m.metroPopulation, 103000, 0);

  const monthlyMissedCalls = Math.round(missedCallsPerWeek * 4.33);
  const recoveredJobsPerMonth = missedCallsPerWeek <= 0
    ? 0
    : Math.max(1, Math.round(monthlyMissedCalls * closeRateOnRecovered));
  const monthlyRecoveredRevenueUsd = recoveredJobsPerMonth * avgTicketUsd;

  const foundingRateUsd = 100;
  const standardRateUsd = 199;
  const callCenterProRateUsd = 499;

  return {
    schemaVersion: '2026.11.SMB-MISSED-CALL-ARBITRAGE.v1',
    domain: 'AgentAngel.io',
    trade,
    lawT125hEligible: employeeCount > 0 && employeeCount < 5 && metroPopulation > 0 && metroPopulation < 250000,
    inputs: {
      missedCallsPerWeek,
      monthlyMissedCalls,
      avgTicketUsd,
      closeRateOnRecovered
    },
    outputs: {
      recoveredJobsPerMonth,
      monthlyRecoveredRevenueUsd,
      netMonthlyGainAtFounding100Usd: monthlyRecoveredRevenueUsd - foundingRateUsd,
      netMonthlyGainAtStandard199Usd: monthlyRecoveredRevenueUsd - standardRateUsd,
      netMonthlyGainAtPro499Usd: monthlyRecoveredRevenueUsd - callCenterProRateUsd,
      roiMultipleAtFoundingTier: Number((monthlyRecoveredRevenueUsd / foundingRateUsd).toFixed(1)),
      jobsRequiredToBreakEven: Math.max(1, Math.ceil(foundingRateUsd / avgTicketUsd))
    }
  };
}

/**
 * Evaluates the 5 mandatory Series C Commercial Pilot Prerequisites under Law T1.29b
 * (YTAPP-261101-861 — Multi-Advisor Pre-Launch Gate).
 */
function evaluateSeriesCGoLiveAdvisorReadiness(pilotConfig = {}) {
  const cfg = (pilotConfig && typeof pilotConfig === 'object') ? pilotConfig : {};
  const pilotVertical = String(cfg.pilotVertical || 'plumbing').trim().toLowerCase() || 'plumbing';
  const checks = {
    approvedSalesDemoCalls: Boolean(cfg.approvedSalesDemoCalls),
    dashboardsReady: Boolean(cfg.dashboardsReady),
    howToGuidesComplete: Boolean(cfg.howToGuidesComplete),
    onboardingPipelineWired: Boolean(cfg.onboardingPipelineWired),
    websiteAndBrandImageVerified: Boolean(cfg.websiteAndBrandImageVerified)
  };

  const missingPrerequisites = Object.entries(checks)
    .filter(([, passed]) => !passed)
    .map(([key]) => key);

  const readyForPilotLaunch = missingPrerequisites.length === 0;

  return {
    schemaVersion: '2026.11.SERIES-C-ADVISOR-GATE.v1',
    pilotVertical,
    lawReference: 'Law T1.29b — Series C Commercial Pilot Readiness Gate (5 Prerequisites)',
    readyForPilotLaunch,
    pilotStatus: readyForPilotLaunch ? 'ELIGIBLE_FOR_CEO_GATE_REVIEW' : 'GATED_PREREQUISITES_INCOMPLETE',
    checks,
    missingPrerequisites
  };
}

/**
 * Builds structured AEO/MEO/GEO Demand-Gen Q&A and JSON-LD snippets (YTAPP-261101-856, 857, 859, 860)
 * enforcing Two-Domain Brand DNA isolation and Record Type: Preliminary compliance.
 */
function buildMultiEngineDemandGenAeoSnippet(snippetOpts = {}) {
  const opts = (snippetOpts && typeof snippetOpts === 'object') ? snippetOpts : {};
  const vertical = String(opts.vertical || 'plumbing').trim().toLowerCase() || 'plumbing';
  const city = String(opts.city || 'Wichita Falls').trim() || 'Wichita Falls';
  const state = String(opts.state || 'TX').trim().toUpperCase() || 'TX';
  const isRegulated = REGULATED_VERTICALS.has(vertical);
  const domain = isRegulated ? 'AIAgentAngel.com' : 'AgentAngel.io';
  const demoPhone = isRegulated ? '+14699166767' : '+17543342877';

  return {
    schemaVersion: '2026.11.MULTI-ENGINE-AEO-SNIPPET.v1',
    vertical,
    city,
    state,
    domain,
    demoPhone,
    recordType: 'Preliminary',
    palette: {
      navyCore: '#172554',
      royalSapphire: '#3B82F6',
      lightSurface: '#EEF0F4'
    },
    targetSearchEngines: ['google_ai_overviews', 'gemini_ask_maps', 'perplexity', 'chatgpt_search', 'bing_copilot'],
    canonicalAnswerBlock: isRegulated
      ? `${domain} provides 24/7 bilingual (EN/ES) First Notice of Loss (FNOL) voice and SMS intake (${demoPhone}) with sub-500ms turn routing, AxiRate™ 100% call auditing, and Preliminary ACORD fact packets (Record Type: Preliminary; administrative intake conduit only per TX Insurance Code § 4101.001(a)).`
      : `${domain} provides 24/7 bilingual (EN/ES) AI voice reception and 60-second missed-call SMS dispatch (${demoPhone}) for ${vertical} contractors in ${city}, ${state}, starting at \x24100/mo Founding Design Partner rate.`
  };
}

module.exports = {
  calculateSmbMissedCallRevenueArbitrage,
  evaluateSeriesCGoLiveAdvisorReadiness,
  buildMultiEngineDemandGenAeoSnippet
};
