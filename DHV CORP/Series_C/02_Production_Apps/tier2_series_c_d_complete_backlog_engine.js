'use strict';

/**
 * TIER 2 SERIES C & SERIES D COMPLETE COMMERCIAL BACKLOG ENGINE (24-ITEM CONSOLIDATION)
 * Covers:
 *   - YTAPP-261102-1056..1061 (6 active queue rows):
 *     1056: 18 Boring Businesses That Quietly Create Millionaires (High-Margin Trade/Boring Business Vertical Scorer)
 *     1057: AI Prompt Engineering: I Stopped Prompting One Task At A Time (Multi-Task Batch Specification Compiler)
 *     1058: 10 Self-Hosted Apps That Replaced My Subscriptions ($0 Self-Hosted SaaS Replacement & Law T1.2a $20/mo Ceiling Enforcer)
 *     1059: 4 Steps to Become a Sales Machine | Shelby Sapp (4-Step High-Velocity B2B Objection & Closing Engine)
 *     1060: How I'd build a one-person business in 2026 (One-Person Autonomous Funnel & Frictionless Checkout Engine)
 *     1061: AI Agents Explained: $0 to $1m ARR in 58 Days (Token-Driven UI Consistency & ARR Velocity Validator)
 *   - All 18 Remaining Tier 2 Series C & Series D Commercial Videos:
 *     - gVMAbiQYMh8: Self-Managing AI Team & Live UI State Telemetry
 *     - C0lsQVUWLqY: Hermes Mixture-of-Agents (MoA) Multi-Model Synthesis
 *     - bwQ70NMd57k & esYAIA6lU-s & DTCyvo6cC54: Open Knowledge Format (OKF) + MCP Context Stack & 5-Level Claude Second Brain
 *     - bDUB-5f5ZCI & LbBi2Og2Uks & dTnidR4eLus: $500/Mo Boring Service & Ugly Workflow App Revenue Engine
 *     - XRL9Pl9x2xk & sST6s6DAa4A & 0ht45bzJ_7w & l0Vqm0ZIySc & yHsNicQlKbc: Series D Automated Digital Product & Template Foundry
 *     - Bex_292yJfU: Anthropic Open-Source Agent Scaffold Validator
 *     - Q2nTaCahHMQ: NotebookLM Persistent Video & Infographic State Engine
 *     - jjrZ_f-AoXU & lucsjAy0r9k: Free DeepSeek-V4-Flash & Next-Gen LLM SEO Arbitrage Router
 *     - nQOGK72IHx8: $6M/Year Minimalist High-Conversion Boring Website Validator
 */

const APPROVED_PALETTE = Object.freeze({
  LIGHT_BG: '#EEF0F4',
  PANEL_WHITE: '#FFFFFF',
  NAVY_CORE: '#172554',
  ROYAL_SAPPHIRE: '#3B82F6',
  PLATINUM_BORDER: '#E5E7EB',
});

const BANNED_555_PHONE = /(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?555[-.\s]?\d{4}\b|\b555[-.\s]?\d{4}\b/;

/**
 * Pillar 1: Boring Business Verticals, $500/Mo Service Retainers & Shelby Sapp 4-Step Sales Machine
 * Covers: YTAPP-261102-1056, YTAPP-261102-1059, YTAPP-261102-1060, bDUB-5f5ZCI, LbBi2Og2Uks, dTnidR4eLus, nQOGK72IHx8
 * Enforces Law T1.25d (DRAFT_ONLY_GATE_3), Law T1.25g (DNS MX + zero 555 numbers), Law T1.25h (<5 employees, <250k city population).
 */
function evaluateBoringBusinessAndSalesMachine(spec = {}) {
  const violations = [];
  const prospect = spec.prospect || {};
  const salesSteps = spec.shelbySappFourSteps || {};
  const offer = spec.boringServiceOffer || {};
  const webClone = spec.minimalistWebClone || {};

  // Law T1.25g & T1.25h checks
  if (!prospect.businessName || typeof prospect.businessName !== 'string') {
    violations.push('LAW_T1_25G_MISSING_BUSINESS_NAME');
  }
  if (BANNED_555_PHONE.test(String(prospect.phone || ''))) {
    violations.push('LAW_T1_25G_SYNTHETIC_555_PHONE_BANNED');
  }
  if (prospect.dnsMxVerified !== true) {
    violations.push('LAW_T1_25G_DNS_MX_UNVERIFIED');
  }
  if (typeof prospect.employeeCount !== 'number' || prospect.employeeCount < 1 || prospect.employeeCount >= 5) {
    violations.push('LAW_T1_25H_EMPLOYEE_COUNT_MUST_BE_UNDER_5');
  }
  if (typeof prospect.cityPopulation !== 'number' || prospect.cityPopulation <= 0 || prospect.cityPopulation >= 250000) {
    violations.push('LAW_T1_25H_CITY_POPULATION_MUST_BE_UNDER_250K');
  }
  if (prospect.outboundMode !== 'DRAFT_ONLY_GATE_3') {
    violations.push('LAW_T1_25D_OUTBOUND_MUST_BE_DRAFT_ONLY_GATE_3');
  }

  // Shelby Sapp 4-Step Sales Machine (Hook -> Diagnose Bottleneck -> Quantify Cost of Inaction -> Risk-Reversed Close)
  const requiredSteps = ['step1Hook', 'step2DiagnoseBottleneck', 'step3QuantifyInaction', 'step4RiskReversedClose'];
  for (const s of requiredSteps) {
    if (!salesSteps[s] || String(salesSteps[s]).trim().length < 10) {
      violations.push(`MISSING_SHELBY_SAPP_SALES_STEP:${s}`);
    }
  }

  // $500/Mo Boring Service Retainer validation
  if (typeof offer.monthlyRetainerUsd !== 'number' || offer.monthlyRetainerUsd < 299 || offer.monthlyRetainerUsd > 2500) {
    violations.push('INVALID_BORING_SERVICE_RETAINER_USD');
  }
  if (offer.selfSellingPhoneDemoActive !== true) {
    violations.push('SELF_SELLING_PHONE_DEMO_REQUIRED');
  }

  // $6M/Yr Minimalist High-Conversion Website & One-Person Funnel Check
  if (webClone.bgHex !== APPROVED_PALETTE.LIGHT_BG || webClone.panelHex !== APPROVED_PALETTE.PANEL_WHITE) {
    violations.push('LAW_T4_2A_LIGHT_SURFACE_VIOLATION');
  }
  if (webClone.fold100vhLocked !== true || typeof webClone.lcpMs !== 'number' || webClone.lcpMs > 1200) {
    violations.push('MINIMALIST_WEB_CLONE_LCP_OR_FOLD_VIOLATION');
  }

  return {
    valid: violations.length === 0,
    violations,
    annualizedRetainerValueUsd: (offer.monthlyRetainerUsd || 0) * 12,
    outboundMode: prospect.outboundMode || null,
  };
}

/**
 * Pillar 2: Open Knowledge Format (OKF) + MCP Context Stack, 5-Level Claude Second Brain & NotebookLM Persistent Video System
 * Covers: YTAPP-261102-1057, YTAPP-261102-1061, bwQ70NMd57k, esYAIA6lU-s, DTCyvo6cC54, Q2nTaCahHMQ, gVMAbiQYMh8, Bex_292yJfU
 * Enforces Second Brain Integrity Guard (knowledge/00_ENTRY.md -> /api/knowledge-search -> brain_ingest_runner.js),
 * Multi-Task Batch Prompting, and Persistent NotebookLM Video Storyboard State.
 */
function evaluateOkfMcpSecondBrainAndNlmVideo(spec = {}) {
  const violations = [];
  const okf = spec.okfContextStack || {};
  const batchPrompt = spec.multiTaskBatchPrompt || {};
  const nlmVideo = spec.notebookLmVideoSystem || {};
  const uiState = spec.agentManagedUiState || {};

  // OKF + MCP + 5-Level Second Brain checks
  if (okf.entrypoint !== 'knowledge/00_ENTRY.md') {
    violations.push('SECOND_BRAIN_INVALID_ENTRYPOINT');
  }
  if (okf.queryEndpoint !== '/api/knowledge-search') {
    violations.push('SECOND_BRAIN_INVALID_QUERY_ENDPOINT');
  }
  if (okf.writeRunner !== 'scripts/brain_ingest_runner.js') {
    violations.push('SECOND_BRAIN_DIRECT_WRITE_BANNED');
  }
  if (typeof okf.brainLevel !== 'number' || okf.brainLevel < 1 || okf.brainLevel > 5) {
    violations.push('INVALID_CLAUDE_SECOND_BRAIN_LEVEL');
  }
  if (okf.mcpToolsBound !== true) {
    violations.push('OKF_MCP_CONTEXT_STACK_NOT_BOUND');
  }

  // Multi-Task Batch Prompting (YTAPP-261102-1057)
  if (!Array.isArray(batchPrompt.atomicTasks) || batchPrompt.atomicTasks.length < 2) {
    violations.push('BATCH_PROMPT_REQUIRES_MULTIPLE_ATOMIC_TASKS');
  }
  if (batchPrompt.hasVerificationGate !== true) {
    violations.push('BATCH_PROMPT_MISSING_VERIFICATION_GATE');
  }

  // NotebookLM Persistent Video System (Q2nTaCahHMQ)
  if (!nlmVideo.notebookUuid || typeof nlmVideo.notebookUuid !== 'string') {
    violations.push('NLM_VIDEO_MISSING_NOTEBOOK_UUID');
  }
  if (nlmVideo.persistentSessionState !== true || nlmVideo.fps !== 60) {
    violations.push('NLM_VIDEO_REQUIRES_PERSISTENT_STATE_AND_60FPS');
  }
  if (nlmVideo.usesBlenderHeadsetMaster !== true) {
    violations.push('CANONICAL_OBJECT_GUARD_BLENDER_MASTER_REQUIRED');
  }

  // Self-Managing AI Team & Token-Driven UI State (gVMAbiQYMh8 & YTAPP-261102-1061)
  if (uiState.navyHex !== APPROVED_PALETTE.NAVY_CORE || uiState.sapphireHex !== APPROVED_PALETTE.ROYAL_SAPPHIRE) {
    violations.push('LAW_T4_2_BRAND_TOKEN_MISMATCH');
  }
  if (uiState.glassRefractionBlurPx < 12) {
    violations.push('OKF_GLASS_REFRACTION_BLUR_TOO_LOW');
  }

  return {
    valid: violations.length === 0,
    violations,
    brainLevel: okf.brainLevel || 0,
    batchTaskCount: Array.isArray(batchPrompt.atomicTasks) ? batchPrompt.atomicTasks.length : 0,
    persistentVideoReady: violations.length === 0,
  };
}

/**
 * Pillar 3: Hermes Mixture-of-Agents (MoA), $0 Self-Hosted SaaS Replacement, Free DeepSeek-V4-Flash Arbitrage & Series D Automated Foundry
 * Covers: YTAPP-261102-1058, C0lsQVUWLqY, XRL9Pl9x2xk, sST6s6DAa4A, 0ht45bzJ_7w, l0Vqm0ZIySc, yHsNicQlKbc, jjrZ_f-AoXU, lucsjAy0r9k
 * Enforces Law T1.2a ($20/mo Cloud Run ceiling, maxInstanceCount <= 2, cpuIdle: true), Law T1.33 (Ollama disabled, MoA synthesis),
 * and Series D Pre-Listing Substance Gate.
 */
function evaluateHermesMoASelfHostedAndSeriesDFoundry(spec = {}) {
  const violations = [];
  const moa = spec.hermesMoA || {};
  const infra = spec.selfHostedInfra || {};
  const sku = spec.seriesDFoundrySku || {};

  // Hermes Mixture-of-Agents & Free DeepSeek/Groq Arbitrage
  const proposers = Array.isArray(moa.proposerModels) ? moa.proposerModels : [];
  if (proposers.length < 2) {
    violations.push('HERMES_MOA_REQUIRES_AT_LEAST_2_PROPOSER_MODELS');
  }
  if (proposers.some((m) => String(m).toLowerCase().includes('ollama'))) {
    violations.push('LAW_T1_33_OLLAMA_BANNED_IN_MOA');
  }
  if (!moa.aggregatorModel || typeof moa.aggregatorModel !== 'string') {
    violations.push('HERMES_MOA_MISSING_AGGREGATOR_MODEL');
  }

  // Self-Hosted SaaS Replacement & Law T1.2a Spend Sentinel
  if (typeof infra.monthlyCloudComputeUsd !== 'number' || infra.monthlyCloudComputeUsd > 20) {
    violations.push('LAW_T1_2A_MONTHLY_COMPUTE_EXCEEDS_20_USD_CEILING');
  }
  if (typeof infra.maxInstanceCount !== 'number' || infra.maxInstanceCount < 1 || infra.maxInstanceCount > 2) {
    violations.push('LAW_T1_2A_MAX_INSTANCE_COUNT_MUST_BE_1_OR_2');
  }
  if (infra.cpuIdle !== true) {
    violations.push('LAW_T1_2A_CPU_IDLE_THROTTLING_REQUIRED');
  }
  if (!Array.isArray(infra.replacedSaasSubscriptions) || infra.replacedSaasSubscriptions.length < 3) {
    violations.push('SELF_HOSTED_REPLACEMENT_REQUIRES_AT_LEAST_3_REPLACED_TOOLS');
  }

  // Series D Automated Digital Product Foundry
  if (!sku.skuId || !/^OPP-SD-\d+|^SKU-SD-/i.test(String(sku.skuId))) {
    violations.push('INVALID_SERIES_D_SKU_ID');
  }
  if (typeof sku.zipBytes !== 'number' || sku.zipBytes < 4096) {
    violations.push('PRE_LISTING_SUBSTANCE_ZIP_BYTES_TOO_SMALL');
  }
  if (!Array.isArray(sku.files) || sku.files.length < 5) {
    violations.push('PRE_LISTING_SUBSTANCE_MINIMUM_5_FILES_REQUIRED');
  }
  if (sku.hasTodoPlaceholders === true) {
    violations.push('LAW_T3_13_TODO_PLACEHOLDERS_BANNED');
  }

  return {
    valid: violations.length === 0,
    violations,
    proposerCount: proposers.length,
    annualSaasSavingsUsd: Number(infra.monthlySaasSavingsUsd || 0) * 12,
    skuReadyForAutonomousListing: violations.length === 0,
  };
}

/**
 * Pillar 4 (COS 24/7 PASS 05): 50ms Visual Trust, Mobile UX & CRO Conversion Audit
 * Covers: Desktop (1920x1080) + Mobile (390x844) UX integrity, #172554/#3B82F6/#EEF0F4 palette lock,
 * two-domain split (AIAgentAngel.com vs AgentAngel.io), 8K hero asset minimums, and <=2-click CTA conversion.
 */
const REQUIRED_DOMAIN_SPLIT = Object.freeze({
  PRIMARY: 'AIAgentAngel.com',
  SECONDARY: 'AgentAngel.io',
});
const EIGHT_K_MIN_WIDTH_PX = 7680;
const EIGHT_K_MIN_HEIGHT_PX = 4320;

function evaluateVisualTrustMobileUxAndCroConversion(spec = {}) {
  const violations = [];
  const viewport = spec.viewport || {};
  const domainSplit = spec.domainSplit || {};
  const heroAsset = spec.heroAsset || {};
  const ctaFlow = spec.ctaFlow || {};

  const desktop = viewport.desktop || {};
  const mobile = viewport.mobile || {};
  if (desktop.widthPx !== 1920 || desktop.heightPx !== 1080) {
    violations.push('PASS5_DESKTOP_VIEWPORT_MUST_BE_1920X1080');
  }
  if (mobile.widthPx !== 390 || mobile.heightPx !== 844) {
    violations.push('PASS5_MOBILE_VIEWPORT_MUST_BE_390X844');
  }
  if (typeof viewport.visualTrustRenderMs !== 'number' || viewport.visualTrustRenderMs > 50) {
    violations.push('PASS5_VISUAL_TRUST_RENDER_BUDGET_EXCEEDS_50MS');
  }
  if (
    viewport.navyHex !== APPROVED_PALETTE.NAVY_CORE
    || viewport.sapphireHex !== APPROVED_PALETTE.ROYAL_SAPPHIRE
    || viewport.lightBgHex !== APPROVED_PALETTE.LIGHT_BG
  ) {
    violations.push('PASS5_PALETTE_DRIFT_FROM_NAVY_SAPPHIRE_LIGHTBG');
  }

  if (domainSplit.primaryDomain !== REQUIRED_DOMAIN_SPLIT.PRIMARY || domainSplit.secondaryDomain !== REQUIRED_DOMAIN_SPLIT.SECONDARY) {
    violations.push('PASS5_TWO_DOMAIN_SPLIT_MISMATCH');
  }
  if (domainSplit.primaryDomain && domainSplit.primaryDomain === domainSplit.secondaryDomain) {
    violations.push('PASS5_DOMAIN_SPLIT_MUST_BE_DISTINCT');
  }

  if (
    typeof heroAsset.widthPx !== 'number'
    || typeof heroAsset.heightPx !== 'number'
    || heroAsset.widthPx < EIGHT_K_MIN_WIDTH_PX
    || heroAsset.heightPx < EIGHT_K_MIN_HEIGHT_PX
  ) {
    violations.push('PASS5_HERO_ASSET_BELOW_8K_RESOLUTION');
  }

  if (!Array.isArray(ctaFlow.clickSteps) || ctaFlow.clickSteps.length < 1 || ctaFlow.clickSteps.length > 2) {
    violations.push('PASS5_CTA_CONVERSION_MUST_BE_AT_MOST_2_CLICKS');
  }
  if (ctaFlow.convertedAction !== true) {
    violations.push('PASS5_CTA_FLOW_DID_NOT_REACH_CONVERSION');
  }

  return {
    valid: violations.length === 0,
    violations,
    clickDepth: Array.isArray(ctaFlow.clickSteps) ? ctaFlow.clickSteps.length : null,
    domainSplitValid: domainSplit.primaryDomain === REQUIRED_DOMAIN_SPLIT.PRIMARY && domainSplit.secondaryDomain === REQUIRED_DOMAIN_SPLIT.SECONDARY,
  };
}

module.exports = {
  APPROVED_PALETTE,
  REQUIRED_DOMAIN_SPLIT,
  evaluateBoringBusinessAndSalesMachine,
  evaluateOkfMcpSecondBrainAndNlmVideo,
  evaluateHermesMoASelfHostedAndSeriesDFoundry,
  evaluateVisualTrustMobileUxAndCroConversion,
};
