'use strict';

/**
 * SAKANA FUGU AUTOMATION, 1,000-OWNER SALES COACHING, GOV-ADJACENT DIGITAL FOUNDRY & MCKINSEY 3-STEP EXECUTIVE STORYTELLING ENGINE
 * Advances:
 *   - YTAPP-261102-1050 ("I Battle Tested Sakana Fugu's Fable Killer" -> Multi-Model Router Battle-Test & Sakana Fugu Automation Workflow Engine)
 *   - YTAPP-261102-1051 ("Coaching Over 1000 Business Owners Taught Me This" -> 1,000-Owner B2B Sales Coaching & Lean SMB Bottleneck Audit Engine)
 *   - YTAPP-261102-1052 ("Every Boring Business The Government WANTS You To Start" -> Gov-Adjacent Boring Business Workflow Digitizer & Series D High-Ticket Template Foundry)
 *   - YTAPP-261102-1053 ("The Only Web Design Video You Will Ever Need" -> Adaptive Surface & Multi-Device Responsive Layout Integrity Validator)
 *   - YTAPP-261102-1054 ("Storytelling in PowerPoint: Learn McKinsey's 3-Step Framework" -> McKinsey 3-Step Executive Deck & Board Storytelling Architect)
 *   - YTAPP-261102-1055 ("Claude Design just got MASSIVE Upgrades (2.0 Update)" -> Claude 2.0 Semantic Surface Token & Liquid-Glass Responsive Engine)
 */

const APPROVED_BRAND_HEX = Object.freeze({
  NAVY_CORE: '#172554',
  ROYAL_SAPPHIRE: '#3B82F6',
  SAPPHIRE_DEEP: '#1D4ED8',
  LIGHT_SURFACE_BG: '#EEF0F4',
  PANEL_WHITE: '#FFFFFF',
  PLATINUM_BORDER: '#E5E7EB',
});

const BANNED_HEX_PATTERNS = [
  /#008080/i, // teal
  /#14b8a6/i, // tailwind teal
  /#ffd700/i, // gold
  /#f59e0b/i, // amber/gold
  /#ffa500/i, // orange
  /#f97316/i, // tailwind orange
];

const BANNED_555_PHONE = /(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?555[-.\s]?\d{4}\b|\b555[-.\s]?\d{4}\b/;

/**
 * Sub-Engine A (YTAPP-261102-1050 & YTAPP-261102-1051):
 * Multi-Model Router Battle-Test (Sakana Fugu Automation) & 1,000-Owner B2B Sales Coaching Engine.
 * Enforces Law T1.33 (Ollama offline/disabled, Opus/Fable reserved for planning/validation, bulk work routed to active lanes),
 * Law T1.25g (Zero-Hallucinated-Lead + MX verified + zero 555 numbers), and Law T1.25h (<5 employees, <250k population lean SMBs).
 */
function evaluateSakanaFuguAndOwnerCoaching(spec = {}) {
  const violations = [];
  const models = Array.isArray(spec.models) ? spec.models : [];
  const prospect = spec.prospect || {};
  const coachingAudit = spec.coachingAudit || {};

  if (models.length === 0) {
    violations.push('MISSING_BATTLE_TEST_MODELS');
  }

  for (const m of models) {
    const provider = String(m.provider || '').toLowerCase();
    const role = String(m.role || '').toLowerCase();
    if (provider === 'ollama' && m.enabled !== false) {
      violations.push('LAW_T1_33_OLLAMA_MUST_REMAIN_DISABLED');
    }
    if ((provider === 'fable5' || provider === 'opus5') && role === 'bulk_worker') {
      violations.push(`LAW_T1_33_PREMIUM_MODEL_RESERVED_FOR_PLANNING_OR_VALIDATION:${provider}`);
    }
    if (typeof m.latencyMs !== 'number' || m.latencyMs <= 0 || m.latencyMs > 15000) {
      violations.push(`INVALID_MODEL_LATENCY_MS:${provider || 'unknown'}`);
    }
  }

  // Law T1.25g & T1.25h Lean SMB Coaching Audit validation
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

  const missedCallsPerWeek = Number(coachingAudit.missedCallsPerWeek || 0);
  const avgTicketUsd = Number(coachingAudit.avgTicketUsd || 0);
  const closeRate = Number(coachingAudit.closeRate || 0);

  if (missedCallsPerWeek <= 0 || avgTicketUsd <= 0 || closeRate <= 0 || closeRate > 1) {
    violations.push('INVALID_1000_OWNER_COACHING_METRICS');
  }

  const recoveredMonthlyRevenueUsd = Math.round(missedCallsPerWeek * 4.33 * avgTicketUsd * closeRate);

  return {
    valid: violations.length === 0,
    violations,
    activeModelCount: models.filter((m) => m.enabled !== false).length,
    recoveredMonthlyRevenueUsd,
    outboundMode: prospect.outboundMode || null,
  };
}

/**
 * Sub-Engine B (YTAPP-261102-1052 & YTAPP-261102-1054):
 * Gov-Adjacent Boring Business Workflow Digitizer (Series D) & McKinsey 3-Step Executive Storytelling Architect.
 * Enforces Series D Pre-Listing Substance Gate (stat.size > 0, >= 5 files in ZIP, zero TODO placeholders)
 * and McKinsey 3-Step Narrative (Situation -> Complication -> Resolution + MECE Action Titles).
 */
function evaluateGovAdjacentFoundryAndMcKinseyStorytelling(spec = {}) {
  const violations = [];
  const sku = spec.seriesDSku || {};
  const deck = spec.mckinseyDeck || {};

  // 1. Series D Gov-Adjacent Boring Business Workflow Digitizer
  if (!sku.skuId || !/^OPP-SD-\d+|^SKU-SD-/i.test(String(sku.skuId))) {
    violations.push('INVALID_SERIES_D_SKU_ID');
  }
  if (!sku.govAdjacentVertical || typeof sku.govAdjacentVertical !== 'string') {
    violations.push('MISSING_GOV_ADJACENT_VERTICAL');
  }
  if (typeof sku.zipBytes !== 'number' || sku.zipBytes < 4096) {
    violations.push('PRE_LISTING_SUBSTANCE_ZIP_BYTES_TOO_SMALL');
  }
  if (!Array.isArray(sku.includedArtifacts) || sku.includedArtifacts.length < 5) {
    violations.push('PRE_LISTING_SUBSTANCE_REQUIRES_AT_LEAST_5_ARTIFACTS');
  }
  if (sku.containsTodoPlaceholders === true) {
    violations.push('LAW_T3_13_TODO_PLACEHOLDERS_BANNED');
  }

  // 2. McKinsey 3-Step Storytelling Framework (Situation -> Complication -> Resolution)
  const steps = deck.threeStepFramework || {};
  if (!steps.situation || String(steps.situation).trim().length < 15) {
    violations.push('MCKINSEY_STEP_1_SITUATION_MISSING');
  }
  if (!steps.complication || String(steps.complication).trim().length < 15) {
    violations.push('MCKINSEY_STEP_2_COMPLICATION_MISSING');
  }
  if (!steps.resolution || String(steps.resolution).trim().length < 15) {
    violations.push('MCKINSEY_STEP_3_RESOLUTION_MISSING');
  }

  const slides = Array.isArray(deck.slides) ? deck.slides : [];
  if (slides.length < 3) {
    violations.push('MCKINSEY_DECK_REQUIRES_MINIMUM_3_SLIDES');
  }
  for (const slide of slides) {
    if (!slide.actionTitle || typeof slide.actionTitle !== 'string' || slide.actionTitle.trim().split(/\s+/).length < 4) {
      violations.push(`MCKINSEY_SLIDE_REQUIRES_ACTION_TITLE:${slide.id || 'unknown'}`);
    }
    if (slide.meceVerified !== true) {
      violations.push(`MCKINSEY_SLIDE_NOT_MECE_VERIFIED:${slide.id || 'unknown'}`);
    }
  }

  return {
    valid: violations.length === 0,
    violations,
    skuId: sku.skuId || null,
    artifactCount: Array.isArray(sku.includedArtifacts) ? sku.includedArtifacts.length : 0,
    slideCount: slides.length,
    narrativeComplete: Boolean(steps.situation && steps.complication && steps.resolution),
  };
}

/**
 * Sub-Engine C (YTAPP-261102-1053 & YTAPP-261102-1055):
 * Claude Design 2.0 Semantic Surface Token & Adaptive Multi-Device Responsive Layout Validator.
 * Enforces Law T4.2 / T4.2a / T4.2f / T4.2g:
 *   - Light Surface (`--bg: #EEF0F4`, `--panel: #FFFFFF`)
 *   - Tricolor palette (`#172554`, `#3B82F6`, `#E5E7EB`), zero banned teal/gold/orange
 *   - Two-Domain isolation (`aiagentangel.com` vs `agentangel.io`)
 *   - Zero literal arrow/checkmark glyphs (`->`, `✓`, `\2713`)
 *   - Responsive breakpoints (`mobile`, `tablet`, `desktop`, `ultrawide_8k`) with 100vh above-the-fold lock.
 */
function evaluateClaudeDesign2AndResponsiveWebSpec(spec = {}) {
  const violations = [];
  const tokens = spec.semanticTokens || {};
  const domain = String(spec.domain || '').toLowerCase();
  const contentCategory = String(spec.contentCategory || '').toLowerCase();
  const breakpoints = spec.breakpoints || {};
  const rawCssOrText = String(spec.rawCssOrText || '');

  if (String(tokens.bg || '').toUpperCase() !== APPROVED_BRAND_HEX.LIGHT_SURFACE_BG) {
    violations.push('LAW_T4_2A_LIGHT_SURFACE_BG_REQUIRED_EEF0F4');
  }
  if (String(tokens.panel || '').toUpperCase() !== APPROVED_BRAND_HEX.PANEL_WHITE) {
    violations.push('LAW_T4_2A_PANEL_WHITE_REQUIRED_FFFFFF');
  }
  if (String(tokens.navyCore || '').toUpperCase() !== APPROVED_BRAND_HEX.NAVY_CORE) {
    violations.push('LAW_T4_2_NAVY_CORE_REQUIRED_172554');
  }
  if (String(tokens.royalSapphire || '').toUpperCase() !== APPROVED_BRAND_HEX.ROYAL_SAPPHIRE) {
    violations.push('LAW_T4_2_ROYAL_SAPPHIRE_REQUIRED_3B82F6');
  }

  for (const rx of BANNED_HEX_PATTERNS) {
    if (rx.test(rawCssOrText) || rx.test(JSON.stringify(tokens))) {
      violations.push(`LAW_T4_2_BANNED_COLOR_TOKEN:${rx.source}`);
    }
  }

  // Two-Domain Split (Law T4.2)
  if (domain !== 'aiagentangel.com' && domain !== 'agentangel.io') {
    violations.push('LAW_T4_2_INVALID_DOMAIN');
  }
  if (domain === 'aiagentangel.com' && contentCategory !== 'claims_tpa_regulated') {
    violations.push('LAW_T4_2_DOMAIN_CONTAMINATION_CLAIMS_ONLY');
  }
  if (domain === 'agentangel.io' && contentCategory !== 'commercial_trades_services') {
    violations.push('LAW_T4_2_DOMAIN_CONTAMINATION_TRADES_ONLY');
  }

  // Law T4.2f Glyph Coverage
  if (/[→✓✔]|&rarr;|\\2713/.test(rawCssOrText)) {
    violations.push('LAW_T4_2F_BANNED_LITERAL_GLYPH');
  }

  // Responsive Breakpoints & Liquid Glass Elevation
  const requiredBreakpoints = ['mobile', 'tablet', 'desktop', 'ultrawide_8k'];
  for (const bp of requiredBreakpoints) {
    if (!breakpoints[bp] || breakpoints[bp].zeroVisualCollision !== true) {
      violations.push(`LAW_T3_4_RESPONSIVE_BREAKPOINT_INVALID:${bp}`);
    }
  }

  if (spec.fold100vhLocked !== true) {
    violations.push('LAW_T3_16_100VH_FOLD_LOCK_REQUIRED');
  }

  return {
    valid: violations.length === 0,
    violations,
    domain,
    verifiedBreakpointCount: requiredBreakpoints.filter(
      (bp) => breakpoints[bp] && breakpoints[bp].zeroVisualCollision === true
    ).length,
    liquidGlassCompliant: violations.length === 0 && Boolean(tokens.glassBackdropBlurPx >= 12),
  };
}

module.exports = {
  APPROVED_BRAND_HEX,
  evaluateSakanaFuguAndOwnerCoaching,
  evaluateGovAdjacentFoundryAndMcKinseyStorytelling,
  evaluateClaudeDesign2AndResponsiveWebSpec,
};
