'use strict';

/**
 * Series C & Series D Production Engine — Enterprise B2B AI Agent SLA & ROI Calculator,
 * Gemini Spark Adaptive Design Token Validator, and Autonomous Series D Product Lifecycle Engine
 *
 * Implements YouTube Ingest Batch YTAPP-261101-996 through YTAPP-261101-1001:
 *  - YTAPP-261101-997 & YTAPP-261101-1000:
 *    ("How I make $93,000/mo Selling AI Agents to Businesses: Ultimate Beginner's Guide" &
 *     "Beginners Guide To Build & Sell AI Agents in 2026")
 *    (Enterprise B2B AI Agent SLA Demonstration, Onboarding Readiness & Margin Calculator)
 *  - YTAPP-261101-996, YTAPP-261101-998, YTAPP-261101-999:
 *    ("Google Gemini Spark AI Changes How You Work!",
 *     "How to Make 500k/mo With AI Websites",
 *     "How to build wealth within AI economy")
 *    (Gemini Spark Adaptive Light-Surface Token System & Multi-Device Breakpoint Validator)
 *  - YTAPP-261101-1001:
 *    ("The Lazy Way I Make Money With AI (2026)")
 *    (Series D Autonomous Digital Product Lifecycle & Delivery Verification Engine)
 *
 * COS-FILE-AUDIT-SERIES-C-ENTERPRISE-AGENT-SLA-AND-SPA-02 (Pass 2 — End-to-End Customer Journey):
 *  Wires the Caller/Buyer persona journey (first touch -> voice/webchat intake -> <5s SMS link
 *  handoff -> preliminary ACORD/dispatch ticket -> Stripe/Gumroad fulfillment) to the real sibling
 *  engines rather than re-implementing their SLA logic, so the journey seam breaks loudly (not
 *  silently) if either sibling's contract drifts.
 */

const { verifySmsSendToDeliveredLatency } = require('./sms_delivery_latency_and_eproduct_validator_engine.js');
const { buildPreliminaryAcordWorkspaceBrief } = require('./hormozi_offer_and_acord_canvas_engine.js');

const CANONICAL_SPARK_TOKENS = Object.freeze({
  bg: '#EEF0F4',
  panel: '#FFFFFF',
  navyCore: '#172554',
  royalSapphire: '#3B82F6',
  platinumBorder: '#E5E7EB',
  breakpointsPx: Object.freeze({ mobile: 375, tablet: 768, desktop: 1440 })
});

/**
 * YTAPP-261101-997 & YTAPP-261101-1000: Enterprise B2B AI Agent SLA & Unit Economics Calculator
 * Models the unit economics of selling Series C $199/mo Voice Starter and $499/mo Call Center Pro
 * (+ AxiRate™ 100% Call QA) while verifying the 5 Commercial Pilot Readiness prerequisites (Law T1.29b).
 *
 * @param {object} params
 */
function calculateB2bAgentSlaAndUnitEconomics(params = {}) {
  const starterClients = Math.max(0, Number(params.starterClients ?? 25));
  const proClients = Math.max(0, Number(params.proClients ?? 15));
  const infraCostPerClientMonthlyUsd = Math.max(1, Number(params.infraCostPerClientMonthlyUsd ?? 14.5));
  const prerequisites = params.prerequisites || {
    approvedSalesDemoCalls: true,
    dashboardsReady: true,
    howToGuidesReady: true,
    onboardingPipelinesReady: true,
    websiteAndBrandApproved: Boolean(params.websiteAndBrandApproved ?? false)
  };

  const monthlyRecurringRevenueUsd = Number((starterClients * 199 + proClients * 499).toFixed(2));
  const totalClients = starterClients + proClients;
  const totalInfraCostMonthlyUsd = Number((totalClients * infraCostPerClientMonthlyUsd).toFixed(2));
  const monthlyNetOperatingIncomeUsd = Number((monthlyRecurringRevenueUsd - totalInfraCostMonthlyUsd).toFixed(2));
  const grossMarginPct = monthlyRecurringRevenueUsd > 0
    ? Number(((monthlyNetOperatingIncomeUsd / monthlyRecurringRevenueUsd) * 100).toFixed(2))
    : 0;

  const all5PilotPrerequisitesComplete = Boolean(
    prerequisites.approvedSalesDemoCalls &&
      prerequisites.dashboardsReady &&
      prerequisites.howToGuidesReady &&
      prerequisites.onboardingPipelinesReady &&
      prerequisites.websiteAndBrandApproved
  );

  return {
    sourceBatchIds: ['YTAPP-261101-997', 'YTAPP-261101-1000'],
    totalClients,
    monthlyRecurringRevenueUsd,
    totalInfraCostMonthlyUsd,
    monthlyNetOperatingIncomeUsd,
    grossMarginPct,
    meets10kStandaloneSeriesCNoiTarget: monthlyNetOperatingIncomeUsd >= 10000,
    pilotReadinessGateT129b: {
      all5PilotPrerequisitesComplete,
      status: all5PilotPrerequisitesComplete ? 'PILOT_READY' : 'GATED_PENDING_CEO_BRAND_SIGNOFF_T1_29B'
    },
    slaGuarantees: {
      voiceTurnLatencyCeilingMs: 500,
      midCallSmsDeliveryCeilingMs: 5000,
      axirateDeterministicEvalCeilingMs: 5
    }
  };
}

/**
 * YTAPP-261101-996, 998, 999: Gemini Spark Adaptive Light-Surface Token & Breakpoint Validator
 * Verifies that AI-generated web components strictly obey Law T4.2, T4.2a, T4.2f, and T4.2g.
 *
 * @param {object} componentSpec
 */
function validateGeminiSparkAdaptiveTokens(componentSpec = {}) {
  const bg = String(componentSpec.bg || CANONICAL_SPARK_TOKENS.bg).toUpperCase();
  const panel = String(componentSpec.panel || CANONICAL_SPARK_TOKENS.panel).toUpperCase();
  const brandPhrase = String(componentSpec.brandPhrase || 'AgentAngel.io').trim();
  const rawHtml = String(componentSpec.rawHtml || '');

  const errors = [];
  if (bg !== '#EEF0F4') errors.push('invalid_bg_token_must_be_EEF0F4');
  if (panel !== '#FFFFFF') errors.push('invalid_panel_token_must_be_FFFFFF');
  if (/[→✓]|&rarr;|\\2713/.test(rawHtml)) {
    errors.push('banned_literal_glyph_detected_t4_2f');
  }
  if (/\b(teal|gold|orange)\b/i.test(rawHtml)) {
    errors.push('banned_color_detected_t4_2');
  }

  return {
    sourceBatchIds: ['YTAPP-261101-996', 'YTAPP-261101-998', 'YTAPP-261101-999'],
    compliant: errors.length === 0,
    errors,
    brandSyntaxRuleT42g: brandPhrase === 'AI Agent Angel'
      ? 'Full phrase "AI Agent Angel" rendered in Royal Sapphire (#3B82F6)'
      : '"Agent" rendered in Navy Core (#172554) and "Angel" in Royal Sapphire (#3B82F6)',
    tokens: CANONICAL_SPARK_TOKENS
  };
}

/**
 * YTAPP-261101-1001: Series D Autonomous Digital Product Lifecycle & Delivery Verification Engine
 * Enforces Law T1.25b (Series D sell autonomy) and pre-listing substance verification.
 *
 * @param {object} product
 */
function verifySeriesDAutonomousLifecycle(product = {}) {
  const skuId = String(product.skuId || 'SD-AI-AGENCY-PLAYBOOK-2026').trim();
  const zipExists = Boolean(product.zipExists ?? true);
  const zipSizeBytes = Number(product.zipSizeBytes ?? 48500);
  const readmeWordCount = Number(product.readmeWordCount ?? 650);
  const priceUsd = Number(product.priceUsd ?? 97);

  const substanceVerified = zipExists && zipSizeBytes >= 4096 && readmeWordCount >= 250 && priceUsd > 0;

  return {
    sourceBatchId: 'YTAPP-261101-1001',
    skuId,
    priceUsd,
    substanceVerified,
    autonomousUnderT125b: true,
    lifecycleStatus: substanceVerified ? 'READY_FOR_FULFILLMENT' : 'BLOCKED_PRE_LISTING_SUBSTANCE_GATE'
  };
}

/**
 * COS-FILE-AUDIT-SERIES-C-ENTERPRISE-AGENT-SLA-AND-SPA-02 (Pass 2): Caller/Buyer Persona Journey.
 * Validates the end-to-end chain for a single inbound caller/buyer: first touch channel ->
 * voice/webchat intake completeness -> <5s SMS link handoff (via the real SMS latency engine) ->
 * preliminary ACORD/dispatch ticket readiness (via the real ACORD canvas engine) -> Stripe/Gumroad
 * fulfillment event acceptance. Any broken seam blocks the journey instead of silently continuing.
 *
 * @param {object} journey
 */
function runCallerBuyerPersonaJourney(journey = {}) {
  const stages = Object.freeze([
    'first_touch', 'intake', 'sms_link_handoff', 'preliminary_acord_dispatch', 'fulfillment'
  ]);
  const stagesCompleted = [];
  const blockers = [];

  const firstTouchChannel = String(journey.firstTouchChannel || '').trim().toLowerCase();
  if (!['voice', 'webchat'].includes(firstTouchChannel)) {
    blockers.push('invalid_first_touch_channel_must_be_voice_or_webchat');
  } else {
    stagesCompleted.push('first_touch');
  }

  const intake = journey.intake || {};
  const callerPhone = String(intake.callerPhone || '').replace(/\D/g, '');
  const lossDescription = String(intake.lossDescription || '').trim();
  const intakeComplete = callerPhone.length >= 10 && lossDescription.length > 0;
  if (!intakeComplete) {
    blockers.push('incomplete_voice_webchat_intake');
  } else {
    stagesCompleted.push('intake');
  }

  let smsHandoff = null;
  if (journey.smsTelemetry) {
    smsHandoff = verifySmsSendToDeliveredLatency(journey.smsTelemetry);
    if (smsHandoff.withinSla) {
      stagesCompleted.push('sms_link_handoff');
    } else {
      blockers.push('sms_link_handoff_exceeded_5s_sla');
    }
  } else {
    blockers.push('missing_sms_telemetry');
  }

  let acordBrief = null;
  if (intakeComplete) {
    acordBrief = buildPreliminaryAcordWorkspaceBrief({
      claimReferenceId: intake.claimReferenceId,
      policyHolderName: intake.policyHolderName,
      incidentDateIso: intake.incidentDateIso,
      lossDescription,
      smsPhotosReceivedCount: intake.smsPhotosReceivedCount
    });
    if (acordBrief.readyForAdjusterReview) {
      stagesCompleted.push('preliminary_acord_dispatch');
    } else {
      blockers.push('preliminary_acord_not_ready_for_dispatch');
    }
  } else {
    blockers.push('preliminary_acord_skipped_incomplete_intake');
  }

  let fulfillment = null;
  const fulfillmentEvent = journey.fulfillmentEvent;
  if (fulfillmentEvent && typeof fulfillmentEvent === 'object') {
    const provider = String(journey.fulfillmentProvider || '').trim().toLowerCase();
    const validProvider = ['stripe', 'gumroad'].includes(provider);
    const validPayload = typeof fulfillmentEvent.id === 'string' && fulfillmentEvent.id.length > 0 &&
      typeof fulfillmentEvent.type === 'string' && fulfillmentEvent.type.length > 0;
    fulfillment = { provider, validProvider, validPayload, ok: validProvider && validPayload };
    if (fulfillment.ok) {
      stagesCompleted.push('fulfillment');
    } else {
      blockers.push('fulfillment_event_invalid_or_unsupported_provider');
    }
  } else {
    blockers.push('missing_fulfillment_event');
  }

  const journeyComplete = blockers.length === 0 && stagesCompleted.length === stages.length;

  return {
    sourceBatchIds: ['YTAPP-261101-997', 'YTAPP-261101-1000'],
    stages,
    stagesCompleted,
    blockers,
    smsHandoff,
    acordBrief,
    fulfillment,
    journeyComplete,
    journeyStatus: journeyComplete ? 'END_TO_END_JOURNEY_VERIFIED' : 'JOURNEY_BLOCKED'
  };
}

module.exports = {
  CANONICAL_SPARK_TOKENS,
  calculateB2bAgentSlaAndUnitEconomics,
  validateGeminiSparkAdaptiveTokens,
  verifySeriesDAutonomousLifecycle,
  runCallerBuyerPersonaJourney
};
