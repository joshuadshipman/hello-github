'use strict';

/**
 * MCKINSEY 4 CONSULTING FRAMEWORKS & PRODUCT PRESENTATION ENGINE (SERIES C & SERIES D)
 * Advances YTAPP-261102-1089 ("Top 4 McKinsey Consulting Frameworks Explained (mini-class)")
 * Applied across BOTH:
 *   1. Series C Product Presentations & Pitch Decks (AIAgentAngel.com Carrier/TPA Decks + AgentAngel.io Commercial Trade Lookbooks)
 *   2. Series D B2B Digital Product Presentations (Gumroad/Stripe SKU Executive Lookbooks & ROI Decks)
 *   3. COS Executive Decision Briefings
 *
 * Enforces the 4 Canonical McKinsey Frameworks on every product presentation:
 *   - Framework 1: MECE Issue Tree (Mutually Exclusive, Collectively Exhaustive problem & ROI decomposition)
 *   - Framework 2: Minto Pyramid Principle (Answer-First Governing Thought -> 3 Supporting Pillars -> Verified Data Proof)
 *   - Framework 3: McKinsey 7-S Alignment (Strategy, Structure, Systems, Shared Values, Style, Staff/Agents, Skills)
 *   - Framework 4: 3-Horizon Growth & Value Waterfall (Horizon 1 Immediate Missed-Call Recovery -> Horizon 2 100% Call QA/AxiRate -> Horizon 3 Autonomous Multi-Trade Expansion)
 */

const APPROVED_BRAND_TOKENS = Object.freeze({
  CANVAS_COOL_SLATE: '#CFD8E8',
  CARD_SLATE: '#DCE4F2',
  HEADSET_MIDNIGHT_ROYAL_BLUE: '#0F1E4A',
  HEADSET_MIDNIGHT_DEEP: '#131F47',
  BRAND_ACCENT_PERIWINKLE: '#4F6BD8',
  BRAND_ACCENT_PERIWINKLE_LIGHT: '#93ADFF',
  BRAND_WORDMARK_FONT_SERIF: "Georgia, 'Cormorant Garamond', 'Times New Roman', serif",
  UI_BODY_FONT_SANS: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
});

/**
 * Strips control/non-printable characters (noisy-audio transcription artifacts) before
 * measuring meaningful text length, so garbage padding cannot satisfy length thresholds.
 */
function cleanAdversarialText(value) {
  return String(value == null ? '' : value).replace(/[\u0000-\u001F\u007F]+/g, ' ').trim();
}

/**
 * Parses adversarial/noisy numeric input (e.g. mid-sentence digit corrections like
 * "$1,200" or "1200 -> 1500") into a finite number, or null if unrecoverable.
 */
function parseAdversarialNumber(value) {
  if (value === undefined || value === null || value === '') return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const corrected = String(value).split('->').pop();
  const cleaned = corrected.replace(/[,$\s]/g, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Validates and structures a Series C or Series D Product Presentation against the Top 4 McKinsey Consulting Frameworks.
 */
function evaluateMcKinseyProductPresentation(spec = {}) {
  spec = (spec && typeof spec === 'object') ? spec : {};
  const violations = [];
  const productSeries = String(spec.productSeries || '').toUpperCase();
  const domain = String(spec.domain || '').toLowerCase();
  const meceTree = spec.meceIssueTree || {};
  const pyramid = spec.mintoPyramid || {};
  const sevenS = spec.sevenSAlignment || {};
  const waterfall = spec.valueWaterfall || {};
  const visualTokens = spec.visualTokens || {};

  // 1. Series & Domain Isolation Check (Series C Claims vs Trades vs Series D Digital Products)
  if (!['SERIES_C_CLAIMS', 'SERIES_C_TRADES', 'SERIES_D_EPRODUCT'].includes(productSeries)) {
    violations.push('INVALID_PRODUCT_SERIES_TARGET');
  }
  if (productSeries === 'SERIES_C_CLAIMS' && domain !== 'aiagentangel.com') {
    violations.push('LAW_T4_2_CLAIMS_PRESENTATION_MUST_USE_AIAGENTANGEL_COM');
  }
  if ((productSeries === 'SERIES_C_TRADES' || productSeries === 'SERIES_D_EPRODUCT') && domain !== 'agentangel.io') {
    violations.push('LAW_T4_2_TRADES_OR_SERIES_D_PRESENTATION_MUST_USE_AGENTANGEL_IO');
  }

  // 2. Framework 1: MECE Issue Tree (Mutually Exclusive, Collectively Exhaustive)
  const branches = Array.isArray(meceTree.branches) ? meceTree.branches : [];
  if (branches.length < 3) {
    violations.push('MCKINSEY_F1_MECE_REQUIRES_AT_LEAST_3_BRANCHES');
  }
  const seenBranchKeys = new Set();
  for (const b of branches) {
    if (!b || typeof b !== 'object') {
      violations.push('MCKINSEY_F1_MECE_MALFORMED_BRANCH_ENTRY');
      continue;
    }
    const key = String(b.category || '').trim().toLowerCase();
    if (!key) {
      violations.push('MCKINSEY_F1_MECE_EMPTY_BRANCH_CATEGORY');
    } else if (seenBranchKeys.has(key)) {
      violations.push(`MCKINSEY_F1_MECE_OVERLAPPING_BRANCH:${key}`);
    }
    seenBranchKeys.add(key);
  }
  if (meceTree.collectivelyExhaustiveVerified !== true) {
    violations.push('MCKINSEY_F1_MECE_NOT_COLLECTIVELY_EXHAUSTIVE');
  }

  // 3. Framework 2: Minto Pyramid Principle (Answer-First Governing Thought + Action-Title Slides)
  if (cleanAdversarialText(pyramid.governingThought).length < 20) {
    violations.push('MCKINSEY_F2_PYRAMID_MISSING_ANSWER_FIRST_GOVERNING_THOUGHT');
  }
  const keyLineArguments = Array.isArray(pyramid.keyLineArguments) ? pyramid.keyLineArguments : [];
  if (keyLineArguments.length < 3) {
    violations.push('MCKINSEY_F2_PYRAMID_REQUIRES_3_KEY_LINE_ARGUMENTS');
  }
  const slides = Array.isArray(pyramid.slides) ? pyramid.slides : [];
  if (slides.length < 3) {
    violations.push('MCKINSEY_F2_PYRAMID_REQUIRES_MINIMUM_3_PRODUCT_SLIDES');
  }
  for (const s of slides) {
    if (!s || typeof s !== 'object') {
      violations.push('MCKINSEY_F2_SLIDE_MALFORMED_ENTRY');
      continue;
    }
    if (!s.actionTitle || typeof s.actionTitle !== 'string' || cleanAdversarialText(s.actionTitle).split(/\s+/).filter(Boolean).length < 5) {
      violations.push(`MCKINSEY_F2_SLIDE_ACTION_TITLE_TOO_SHORT:${s.slideId || 'unknown'}`);
    }
    if (!s.quantifiedProofMetric || typeof s.quantifiedProofMetric !== 'string') {
      violations.push(`MCKINSEY_F2_SLIDE_MISSING_QUANTIFIED_PROOF:${s.slideId || 'unknown'}`);
    }
  }

  // 4. Framework 3: McKinsey 7-S Product Operational Readiness Alignment
  const required7S = ['strategy', 'structure', 'systems', 'sharedValues', 'style', 'staffAgents', 'skills'];
  for (const k of required7S) {
    if (!sevenS[k] || String(sevenS[k]).trim().length < 5) {
      violations.push(`MCKINSEY_F3_7S_MISSING_ELEMENT:${k}`);
    }
  }

  // 5. Framework 4: 3-Horizon ROI & Value Waterfall Chart Data
  // Numeric fields are parsed defensively because adversarial callers frequently self-correct
  // mid-sentence (e.g. "twelve hundred -- no, fifteen hundred" transcribed as "1200->1500")
  // or dictate comma/currency-formatted amounts during SMB price-objection exchanges.
  const parsedBaselineLeakageUsd = parseAdversarialNumber(waterfall.baselineMonthlyLeakageUsd);
  const parsedH1VoiceRecoveryUsd = parseAdversarialNumber(waterfall.horizon1VoiceIntakeRecoveryUsd);
  const parsedH2AxiRateQaGainUsd = parseAdversarialNumber(waterfall.horizon2AxiRateQaSavingsUsd);
  const parsedSubscriptionCostUsd = parseAdversarialNumber(waterfall.monthlySubscriptionCostUsd);

  if ([parsedBaselineLeakageUsd, parsedH1VoiceRecoveryUsd, parsedH2AxiRateQaGainUsd, parsedSubscriptionCostUsd].some((v) => v === null)) {
    violations.push('MCKINSEY_F4_WATERFALL_UNPARSEABLE_FINANCIAL_INPUT');
  }
  const baselineLeakageUsd = parsedBaselineLeakageUsd || 0;
  const h1VoiceRecoveryUsd = parsedH1VoiceRecoveryUsd || 0;
  const h2AxiRateQaGainUsd = parsedH2AxiRateQaGainUsd || 0;
  const subscriptionCostUsd = parsedSubscriptionCostUsd || 0;

  if (baselineLeakageUsd <= 0 || h1VoiceRecoveryUsd <= 0 || subscriptionCostUsd <= 0) {
    violations.push('MCKINSEY_F4_WATERFALL_INVALID_FINANCIAL_INPUTS');
  }
  const netMonthlyImpactUsd = h1VoiceRecoveryUsd + h2AxiRateQaGainUsd - subscriptionCostUsd;
  const roiMultiple = subscriptionCostUsd > 0 ? Number(((h1VoiceRecoveryUsd + h2AxiRateQaGainUsd) / subscriptionCostUsd).toFixed(2)) : 0;

  // 6. Brand Visual Token & Website Typography Compliance (Directive E2/E4 & PUBLIC_SURFACES_SOT)
  //    - Surface Canvas: Cool Slate (#CFD8E8 / #DCE4F2; zero stark #FFFFFF section backgrounds)
  //    - Primary Headset Blue: Midnight/Royal Blue (#0F1E4A / #131F47)
  //    - Brand Accent Color: Periwinkle (#4F6BD8 / #93ADFF)
  //    - Brand Name Font: Website Serif (Georgia, 'Cormorant Garamond', 'Times New Roman', serif)
  const validCanvas = [APPROVED_BRAND_TOKENS.CANVAS_COOL_SLATE, APPROVED_BRAND_TOKENS.CARD_SLATE].includes(visualTokens.canvasSlateHex);
  const validMidnight = [APPROVED_BRAND_TOKENS.HEADSET_MIDNIGHT_ROYAL_BLUE, APPROVED_BRAND_TOKENS.HEADSET_MIDNIGHT_DEEP].includes(visualTokens.midnightHex);
  const validPeriwinkle = [APPROVED_BRAND_TOKENS.BRAND_ACCENT_PERIWINKLE, APPROVED_BRAND_TOKENS.BRAND_ACCENT_PERIWINKLE_LIGHT].includes(visualTokens.periwinkleAccentHex);
  const validBrandFont = typeof visualTokens.brandNameFont === 'string' &&
    (visualTokens.brandNameFont.includes('Cormorant Garamond') || visualTokens.brandNameFont.includes('Georgia'));

  if (!validCanvas || !validMidnight || !validPeriwinkle || !validBrandFont) {
    violations.push('DIRECTIVE_E4_BRAND_PALETTE_OR_WEBSITE_FONT_MISMATCH');
  }

  return {
    valid: violations.length === 0,
    violations,
    productSeries,
    domain,
    slideCount: slides.length,
    netMonthlyImpactUsd,
    roiMultiple,
  };
}

module.exports = {
  APPROVED_BRAND_TOKENS,
  evaluateMcKinseyProductPresentation,
  cleanAdversarialText,
  parseAdversarialNumber,
};
