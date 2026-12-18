'use strict';
/**
 * Series C & Series D n8n Voice Assistant, Claude Subagent Fan-Out & Hermes Obsidian OS Engine
 * Implements:
 *   - YTAPP-261102-1032: Generative Voice AI Assistant Webhook & n8n Automation Bridge (Replacing High-Cost TTS with Gemini Native TTS)
 *   - YTAPP-261102-1033: Claude Subagent Decomposition & Worktree Fan-Out Orchestrator (Enforcing Law T2.6 & Sovereign Fleet Lock)
 *   - YTAPP-261102-1034: 10x Structured UI Prompt & Design Token Compiler (Enforcing Law T4.2a Light Surface & Law T4.2f Glyphs)
 *   - YTAPP-261102-1035: $10,000 Step-by-Step Web AI & Liquid-Glass Token Audit Engine
 *   - YTAPP-261102-1036: 2026 Product-Led SaaS Marketing & Standalone Digital Asset Packager (Series D)
 *   - YTAPP-261102-1037: Hermes Agent OS + Knowledge Graph + Free API WebUI Synthesizer
 */

const LIGHT_SURFACE_TOKENS = {
  '--bg': '#EEF0F4',
  '--panel': '#FFFFFF',
  '--navy': '#172554',
  '--sapphire': '#3B82F6',
  '--sapphire-deep': '#1D4ED8',
  '--platinum': '#E5E7EB'
};

const BANNED_COLORS = [/\bteal\b/i, /\bgold\b/i, /\borange\b/i, /#14b8a6/i, /#f59e0b/i, /#f97316/i];
const BANNED_GLYPHS = ['→', '✓', '✔', '&rarr;', '&#8594;', '\\2713', '\\2192'];

/**
 * 1. Claude Subagent Fan-Out & Sovereign Fleet Lock Validator
 * (YTAPP-261102-1033 & YTAPP-261102-1037)
 * Enforces:
 *   - Law T2.6: Complex tasks (>= 2 subtasks) decomposed across isolated subagent lanes.
 *   - Sovereign Fleet Lock: Remote REST LLMs (Groq, DeepSeek) lacking shell access must NEVER be assigned
 *     PowerShell, Windows Task Scheduler, or kernel repair tasks.
 *   - Law T1.33: Ollama offline/disabled since 2026-09-30.
 *   - Second Brain Integrity: knowledge/00_ENTRY.md -> /api/knowledge-search -> scripts/brain_ingest_runner.js.
 */
function validateSubagentFanOutAndHermesOs(input = {}) {
  const subtasks = Array.isArray(input.subtasks) ? input.subtasks : [];
  const knowledgeEntry = String(input.knowledgeEntry || 'knowledge/00_ENTRY.md').trim();
  const searchApi = String(input.searchApi || '/api/knowledge-search').trim();
  const ingestRunner = String(input.ingestRunner || 'scripts/brain_ingest_runner.js').trim();

  const violations = [];

  if (subtasks.length < 2) {
    violations.push(`LAW_T2_6_FAN_OUT_REQUIRES_AT_LEAST_2_SUBTASKS:${subtasks.length}`);
  }
  if (knowledgeEntry !== 'knowledge/00_ENTRY.md') {
    violations.push('MISSING_CANONICAL_00_ENTRY_MD');
  }
  if (searchApi !== '/api/knowledge-search') {
    violations.push('MISSING_CANONICAL_KNOWLEDGE_SEARCH_API');
  }
  if (!ingestRunner.endsWith('scripts/brain_ingest_runner.js')) {
    violations.push('UNSANCTIONED_BRAIN_INGEST_WRITER');
  }

  for (const st of subtasks) {
    const lane = String(st.lane || '').toLowerCase();
    const requiresShell = Boolean(st.requiresShellOrScheduler);
    const hasDod = typeof st.dodCommand === 'string' && st.dodCommand.trim().length > 0;

    if (lane.includes('ollama')) {
      violations.push(`LAW_T1_33_OLLAMA_OFFLINE_ROUTING_BANNED:${st.id || 'subtask'}`);
    }
    if (requiresShell && (lane.includes('groq') || lane.includes('deepseek'))) {
      violations.push(`SOVEREIGN_FLEET_LOCK_SHELL_TASK_ON_REST_LLM:${st.id || 'subtask'}:${lane}`);
    }
    if (!hasDod) {
      violations.push(`MISSING_SUBAGENT_DOD_COMMAND:${st.id || 'subtask'}`);
    }
  }

  return {
    valid: violations.length === 0,
    subtaskCount: subtasks.length,
    knowledgeContract: {
      knowledgeEntry,
      searchApi,
      ingestRunner
    },
    violations
  };
}

/**
 * 2. 10x Structured UI Prompt Compiler & $10,000 Step-by-Step Liquid-Glass Audit
 * (YTAPP-261102-1034 & YTAPP-261102-1035)
 */
function runStructuredUiPromptAnd10kAudit(input = {}) {
  const brandDomain = String(input.brandDomain || 'AgentAngel.io').trim();
  const isClaims = /^aiagentangel\.com$/i.test(brandDomain);
  const bgToken = String(input.bgToken || '#EEF0F4').toUpperCase();
  const panelToken = String(input.panelToken || '#FFFFFF').toUpperCase();
  const navyToken = String(input.navyToken || '#172554').toUpperCase();
  const sapphireToken = String(input.sapphireToken || '#3B82F6').toUpperCase();
  const firstImpressionMs = typeof input.firstImpressionMs === 'number' ? input.firstImpressionMs : 35;
  const htmlContent = String(input.htmlContent || '');

  const violations = [];

  if (bgToken !== '#EEF0F4') {
    violations.push(`LAW_T4_2A_INVALID_BG_TOKEN:${bgToken}`);
  }
  if (panelToken !== '#FFFFFF') {
    violations.push(`LAW_T4_2A_INVALID_PANEL_TOKEN:${panelToken}`);
  }
  if (navyToken !== '#172554') {
    violations.push(`LAW_T4_2_INVALID_NAVY_TOKEN:${navyToken}`);
  }
  if (sapphireToken !== '#3B82F6') {
    violations.push(`LAW_T4_2_INVALID_SAPPHIRE_TOKEN:${sapphireToken}`);
  }
  if (firstImpressionMs > 50) {
    violations.push(`LAW_T3_18_50MS_TRUST_BREACH:${firstImpressionMs}ms`);
  }

  if (isClaims && /AgentAngel\.io/i.test(htmlContent)) {
    violations.push('LAW_T4_2_CLAIMS_SURFACE_CONTAMINATED_BY_TRADES');
  }
  if (!isClaims && /AIAgentAngel\.com/i.test(htmlContent)) {
    violations.push('LAW_T4_2_TRADES_SURFACE_CONTAMINATED_BY_CLAIMS');
  }

  for (const rx of BANNED_COLORS) {
    if (rx.test(htmlContent)) {
      violations.push(`BANNED_COLOR_DETECTED:${rx.source}`);
    }
  }
  for (const g of BANNED_GLYPHS) {
    if (htmlContent.includes(g)) {
      violations.push(`LAW_T4_2F_RAW_GLYPH_DETECTED:${g}`);
    }
  }

  return {
    valid: violations.length === 0,
    brandDomain,
    auditTierUsd: 10000,
    firstImpressionMs,
    tokens: { ...LIGHT_SURFACE_TOKENS },
    violations
  };
}

/**
 * 3. n8n Voice AI Assistant Bridge & 2026 Product-Led SaaS Marketing Packager
 * (YTAPP-261102-1032 & YTAPP-261102-1036)
 * Enforces:
 *   - Law T1.7 / T1.32: +19723099156 = COS Hermes ONLY; +14699166767 = Auto Claims Intake ONLY;
 *     Trade Specialists get separate dedicated DIDs.
 *   - Gemini Native TTS over legacy high-cost ElevenLabs per-character billing.
 *   - Series D Product-Led Growth asset substance (>= 10KB ZIP, /api/checkout, Gate 3 draft outreach).
 */
function evaluateN8nVoiceBridgeAndPlgMarketingAsset(input = {}) {
  const specialistType = String(input.specialistType || 'PLUMBING_DISPATCH').toUpperCase();
  const assignedDid = String(input.assignedDid || '+17543342877').trim();
  const ttsEngine = String(input.ttsEngine || 'gemini_native_tts').toLowerCase();
  const plgAssetSku = String(input.plgAssetSku || 'SD-PLG-SAAS-MARKETING-2026').trim();
  const zipBytes = typeof input.zipBytes === 'number' ? input.zipBytes : 112000;
  const outboundMode = String(input.outboundMode || 'DRAFT_ONLY_GATE_3').toUpperCase();

  const violations = [];

  if (assignedDid === '+19723099156' && specialistType !== 'COS_HERMES') {
    violations.push('LAW_T1_7_972_LINE_RESERVED_FOR_COS_HERMES_ONLY');
  }
  if (assignedDid === '+14699166767' && specialistType !== 'AUTO_CLAIMS_INTAKE') {
    violations.push('LAW_T1_7_T1_32_469_LINE_FROZEN_FOR_AUTO_CLAIMS_ONLY');
  }
  if (ttsEngine.includes('elevenlabs')) {
    violations.push('LEGACY_HIGH_COST_ELEVENLABS_TTS_REJECTED_USE_GEMINI_NATIVE_TTS');
  }
  if (zipBytes < 10240) {
    violations.push(`LAW_T0_7_INSUFFICIENT_PLG_ASSET_ZIP_BYTES:${zipBytes}`);
  }
  if (outboundMode !== 'DRAFT_ONLY_GATE_3') {
    violations.push(`LAW_T1_25D_GATE_3_BREACH:${outboundMode}`);
  }

  return {
    valid: violations.length === 0,
    specialistType,
    assignedDid,
    ttsEngine,
    plgAsset: {
      sku: plgAssetSku,
      zipBytes,
      checkoutRoute: '/api/checkout',
      outboundMode
    },
    violations
  };
}

module.exports = {
  LIGHT_SURFACE_TOKENS,
  validateSubagentFanOutAndHermesOs,
  runStructuredUiPromptAnd10kAudit,
  evaluateN8nVoiceBridgeAndPlgMarketingAsset
};
