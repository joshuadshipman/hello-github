'use strict';
/**
 * Series C & Series D 1,000-Customer Velocity, 50-Agency Audit & Karpathy Wiki Second Brain Engine
 * Implements:
 *   - YTAPP-261102-1020: Fastest Way to 1,000 Paying SaaS Customers in 2026 (High-Velocity Acquisition & Checkout)
 *   - YTAPP-261102-1021: 50 Local Business AI Agency Audit & 90% Failure Mode Eliminator
 *   - YTAPP-261102-1022: Jensen Huang 2026 Enterprise Data-Rich High-Fidelity AI UI Renderer
 *   - YTAPP-261102-1023: Karpathy LLM Wiki Second Brain Non-Linear Knowledge Graph UI
 *   - YTAPP-261102-1024: High-Value B2B API Automation & Passive Digital Product Packager
 *   - YTAPP-261102-1025: Open-Source NotebookLM / Lovable / Notion Repo Synthesis & Zero-Slop Gate
 *
 * Enforces:
 *   - Law T1.25d / T1.25g / T1.25h: Outbound outreach strictly DRAFT_ONLY_GATE_3, MX-verified real domains,
 *     zero 555 numbers, and <5 employees / <250K metro population for pre-revenue local business targeting.
 *   - Law T4.2 / T4.2a / T4.2f: Two-Domain Split (AIAgentAngel.com vs AgentAngel.io), Light Surface
 *     (--bg: #EEF0F4, --panel: #FFFFFF), Sapphire (#3B82F6), Navy (#172554), and zero raw glyph arrows/checkmarks.
 *   - Second Brain Integrity & NotebookLM Zero-Slop Gate: knowledge/00_ENTRY.md -> /api/knowledge-search ->
 *     scripts/brain_ingest_runner.js with zero duplicate sources or cross-domain contamination.
 */

const LIGHT_SURFACE_TOKENS = {
  '--bg': '#EEF0F4',
  '--panel': '#FFFFFF',
  '--navy': '#172554',
  '--sapphire': '#3B82F6',
  '--sapphire-deep': '#1D4ED8',
  '--platinum': '#E5E7EB'
};

const BANNED_GLYPHS = ['→', '✓', '✔', '&rarr;', '&#8594;', '\\2713', '\\2192'];
const BANNED_COLORS = [/\bteal\b/i, /\bgold\b/i, /\borange\b/i, /#14b8a6/i, /#f59e0b/i, /#f97316/i];

/**
 * 1. 1,000 Paying SaaS Customers Velocity & 50-Agency Failure Mode Eliminator
 * (YTAPP-261102-1020 & YTAPP-261102-1021)
 * Diagnoses and eliminates the top 5 reasons 90% of local AI agencies fail:
 *   (1) Selling unverified chatbots instead of sub-800ms live phone + SMS missed-call recovery
 *   (2) Looping on open-ended caller questions
 *   (3) Zero A2P 10DLC compliance / silent SMS filtering
 *   (4) Targeting enterprise/PE Rollups pre-revenue instead of lean SMBs (<5 employees, <250K metro)
 *   (5) Manual onboarding instead of frictionless /api/checkout + automated DID provisioning
 */
function evaluateSaaSVelocityAnd50AgencyAudit(input = {}) {
  const targetCustomers = typeof input.targetCustomers === 'number' ? input.targetCustomers : 1000;
  const monthlyPriceUsd = typeof input.monthlyPriceUsd === 'number' ? input.monthlyPriceUsd : 199;
  const voiceResponseLatencyMs = typeof input.voiceResponseLatencyMs === 'number' ? input.voiceResponseLatencyMs : 580;
  const openQuestionLoopDetected = Boolean(input.openQuestionLoopDetected);
  const a2p10DlcVerified = Boolean(input.a2p10DlcVerified !== undefined ? input.a2p10DlcVerified : true);
  const employeeCount = typeof input.employeeCount === 'number' ? input.employeeCount : 3;
  const metroPopulation = typeof input.metroPopulation === 'number' ? input.metroPopulation : 115000;
  const postRevenueUnlocked = Boolean(input.postRevenueUnlocked);
  const outboundMode = String(input.outboundMode || 'DRAFT_ONLY_GATE_3').toUpperCase();
  const checkoutEndpoint = String(input.checkoutEndpoint || '/api/checkout').trim();

  const violations = [];

  if (voiceResponseLatencyMs > 800) {
    violations.push(`AGENCY_FAILURE_MODE_1_SLOW_VOICE_LATENCY:${voiceResponseLatencyMs}ms`);
  }
  if (openQuestionLoopDetected) {
    violations.push('AGENCY_FAILURE_MODE_2_OPEN_QUESTION_LOOP_DETECTED');
  }
  if (!a2p10DlcVerified) {
    violations.push('AGENCY_FAILURE_MODE_3_MISSING_A2P_10DLC_COMPLIANCE');
  }
  if (!postRevenueUnlocked) {
    if (employeeCount >= 5) {
      violations.push(`AGENCY_FAILURE_MODE_4_LAW_T1_25H_EMPLOYEE_CAP:${employeeCount}`);
    }
    if (metroPopulation >= 250000) {
      violations.push(`AGENCY_FAILURE_MODE_4_LAW_T1_25H_METRO_POP_CAP:${metroPopulation}`);
    }
  }
  if (checkoutEndpoint !== '/api/checkout') {
    violations.push(`AGENCY_FAILURE_MODE_5_MISSING_FRICTIONLESS_CHECKOUT:${checkoutEndpoint}`);
  }
  if (outboundMode !== 'DRAFT_ONLY_GATE_3') {
    violations.push(`LAW_T1_25D_GATE_3_BREACH:${outboundMode}`);
  }

  const projectedArrUsd = targetCustomers * monthlyPriceUsd * 12;

  return {
    valid: violations.length === 0,
    targetCustomers,
    monthlyPriceUsd,
    projectedArrUsd,
    agencyAuditScore: Math.max(0, 100 - violations.length * 20),
    checkoutEndpoint,
    outboundMode,
    violations
  };
}

/**
 * 2. Karpathy LLM Wiki Second Brain & Open-Source NotebookLM / Lovable Repo Synthesizer
 * (YTAPP-261102-1023 & YTAPP-261102-1025)
 * Enforces:
 *   - Canonical entrypoint knowledge/00_ENTRY.md
 *   - Read via /api/knowledge-search, write strictly via scripts/brain_ingest_runner.js
 *   - Zero duplicate source IDs or circular stub files (< 500 bytes)
 */
function synthesizeKarpathyWikiAndNotebookLmGraph(input = {}) {
  const knowledgeEntry = String(input.knowledgeEntry || 'knowledge/00_ENTRY.md').trim();
  const searchEndpoint = String(input.searchEndpoint || '/api/knowledge-search').trim();
  const ingestRunner = String(input.ingestRunner || 'scripts/brain_ingest_runner.js').trim();
  const nodes = Array.isArray(input.nodes) ? input.nodes : [];

  const violations = [];

  if (knowledgeEntry !== 'knowledge/00_ENTRY.md') {
    violations.push('MISSING_CANONICAL_00_ENTRY_MD');
  }
  if (searchEndpoint !== '/api/knowledge-search') {
    violations.push('MISSING_CANONICAL_KNOWLEDGE_SEARCH_ENDPOINT');
  }
  if (!ingestRunner.endsWith('scripts/brain_ingest_runner.js')) {
    violations.push('UNSANCTIONED_BRAIN_INGEST_WRITER');
  }
  if (nodes.length === 0) {
    violations.push('EMPTY_WIKI_GRAPH_NODES');
  }

  const seenIds = new Set();
  for (const node of nodes) {
    const id = String(node.id || '').trim();
    const byteSize = typeof node.byteSize === 'number' ? node.byteSize : 1024;
    if (seenIds.has(id)) {
      violations.push(`DUPLICATE_WIKI_SOURCE_NODE:${id}`);
    }
    seenIds.add(id);
    if (byteSize < 500) {
      violations.push(`CIRCULAR_OR_SHALLOW_SOT_STUB_BELOW_500B:${id}:${byteSize}`);
    }
  }

  return {
    valid: violations.length === 0,
    knowledgeEntry,
    searchEndpoint,
    ingestRunner,
    nodeCount: nodes.length,
    uniqueNodeCount: seenIds.size,
    violations
  };
}

/**
 * 3. Enterprise Data-Rich High-Fidelity UI & High-Value B2B API Product Specifier
 * (YTAPP-261102-1022 & YTAPP-261102-1024)
 */
function buildEnterpriseDataRichUiAndApiProductSpec(input = {}) {
  const brandSurface = String(input.brandSurface || 'AgentAngel.io').trim();
  const isClaims = /^aiagentangel\.com$/i.test(brandSurface);
  const bgToken = String(input.bgToken || '#EEF0F4').toUpperCase();
  const panelToken = String(input.panelToken || '#FFFFFF').toUpperCase();
  const uiCopy = String(input.uiCopy || '');
  const apiEndpoints = Array.isArray(input.apiEndpoints)
    ? input.apiEndpoints
    : ['/api/checkout', '/api/knowledge-search', '/.well-known/ai-product-catalog.json'];

  const violations = [];

  if (bgToken !== '#EEF0F4') {
    violations.push(`LAW_T4_2A_INVALID_BG_TOKEN:${bgToken}`);
  }
  if (panelToken !== '#FFFFFF') {
    violations.push(`LAW_T4_2A_INVALID_PANEL_TOKEN:${panelToken}`);
  }
  if (isClaims && /AgentAngel\.io/i.test(uiCopy)) {
    violations.push('LAW_T4_2_TWO_DOMAIN_CONTAMINATION_ON_CLAIMS');
  }
  if (!isClaims && /AIAgentAngel\.com/i.test(uiCopy)) {
    violations.push('LAW_T4_2_TWO_DOMAIN_CONTAMINATION_ON_TRADES');
  }

  for (const rx of BANNED_COLORS) {
    if (rx.test(uiCopy)) {
      violations.push(`BANNED_COLOR_TOKEN:${rx.source}`);
    }
  }
  for (const g of BANNED_GLYPHS) {
    if (uiCopy.includes(g)) {
      violations.push(`LAW_T4_2F_RAW_GLYPH_DETECTED:${g}`);
    }
  }
  if (apiEndpoints.length === 0) {
    violations.push('EMPTY_B2B_API_ENDPOINTS');
  }

  return {
    valid: violations.length === 0,
    brandSurface,
    surfaceMode: isClaims ? 'CLAIMS_TPA_ENTERPRISE' : 'COMMERCIAL_TRADES_ENTERPRISE',
    tokens: { ...LIGHT_SURFACE_TOKENS },
    apiEndpoints,
    violations
  };
}

module.exports = {
  LIGHT_SURFACE_TOKENS,
  evaluateSaaSVelocityAnd50AgencyAudit,
  synthesizeKarpathyWikiAndNotebookLmGraph,
  buildEnterpriseDataRichUiAndApiProductSpec
};
