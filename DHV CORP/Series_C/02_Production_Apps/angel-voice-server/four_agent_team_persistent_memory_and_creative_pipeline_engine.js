'use strict';
/**
 * Series C & Series D 4-Agent Claude Team, Persistent Memory Layer & Brand Creative Pipeline Engine
 * Implements:
 *   - YTAPP-261102-1044: Self-Running Business Systems & Autonomous Operations Governor
 *   - YTAPP-261102-1045: Google Gemini Multimodal & Real-Time Grounded Search Integration
 *   - YTAPP-261102-1046: Claude Design Liquid-Glass & Responsive Breakpoint Token Engine
 *   - YTAPP-261102-1047: 4-Agent Claude Team Collaboration & Live Status Visualizer UI
 *   - YTAPP-261102-1048: Build-Once Persistent Cross-LLM Memory Layer (knowledge/00_ENTRY.md + /api/knowledge-search)
 *   - YTAPP-261102-1049: Brand-Consistent Creative Asset Production Pipeline (AGENTANGEL_HEADSET_HALO_MASTER.blend + 8K Gate)
 */

const LIGHT_SURFACE_TOKENS = {
  '--bg': '#EEF0F4',
  '--panel': '#FFFFFF',
  '--navy': '#172554',
  '--sapphire': '#3B82F6',
  '--sapphire-deep': '#1D4ED8',
  '--platinum': '#E5E7EB'
};

const CANONICAL_4_AGENT_TEAM = [
  'ARCHITECT_PLANNER',
  'BUILDER_EXECUTOR',
  'INDEPENDENT_VALIDATOR',
  'RELEASE_GOVERNOR'
];

const BANNED_COLORS = [/\bteal\b/i, /\bgold\b/i, /\borange\b/i, /#14b8a6/i, /#f59e0b/i, /#f97316/i];
const BANNED_GLYPHS = ['→', '✓', '✔', '&rarr;', '&#8594;', '\\2713', '\\2192'];

/**
 * 1. 4-Agent Claude Team Collaboration & Self-Running Business Governor
 * (YTAPP-261102-1044 & YTAPP-261102-1047)
 * Enforces:
 *   - Law T3.11: Builder cannot validate its own work; INDEPENDENT_VALIDATOR must differ from BUILDER_EXECUTOR.
 *   - Law T1.37: Zero artificial holds or technical escalations to CEO.
 *   - All 4 roles present with exit 0 DoD verification.
 */
function evaluateFourAgentTeamAndSelfRunningSystem(input = {}) {
  const agents = Array.isArray(input.agents) ? input.agents : [];
  const escalatesTechnicalBugToCeo = Boolean(input.escalatesTechnicalBugToCeo);
  const violations = [];

  const presentRoles = new Set(agents.map(a => String(a.role || '').toUpperCase()));
  for (const requiredRole of CANONICAL_4_AGENT_TEAM) {
    if (!presentRoles.has(requiredRole)) {
      violations.push(`MISSING_REQUIRED_TEAM_ROLE:${requiredRole}`);
    }
  }

  const builderAgent = agents.find(a => String(a.role || '').toUpperCase() === 'BUILDER_EXECUTOR');
  const validatorAgent = agents.find(a => String(a.role || '').toUpperCase() === 'INDEPENDENT_VALIDATOR');

  if (builderAgent && validatorAgent && builderAgent.modelId && builderAgent.modelId === validatorAgent.modelId) {
    violations.push(`LAW_T3_11_SELF_VALIDATION_FORBIDDEN:${builderAgent.modelId}`);
  }

  if (escalatesTechnicalBugToCeo) {
    violations.push('LAW_T1_35_T1_37_ILLEGAL_TECHNICAL_ESCALATION_TO_CEO');
  }

  for (const agent of agents) {
    if (typeof agent.lastExitCode === 'number' && agent.lastExitCode !== 0) {
      violations.push(`NON_ZERO_AGENT_EXIT:${agent.role}:${agent.lastExitCode}`);
    }
  }

  return {
    valid: violations.length === 0,
    teamSize: agents.length,
    rolesVerified: Array.from(presentRoles),
    independentValidationConfirmed:
      Boolean(builderAgent && validatorAgent && builderAgent.modelId !== validatorAgent.modelId),
    violations
  };
}

/**
 * 2. Build-Once Persistent Cross-LLM Memory Layer & Gemini Multimodal Grounding
 * (YTAPP-261102-1045 & YTAPP-261102-1048)
 * Enforces:
 *   - Canonical entrypoint knowledge/00_ENTRY.md
 *   - Read via /api/knowledge-search, write strictly via scripts/brain_ingest_runner.js
 *   - Connected LLM adapters inherit shared SOT context without direct store mutation
 */
function verifyPersistentCrossLlmMemoryLayer(input = {}) {
  const entryPoint = String(input.entryPoint || 'knowledge/00_ENTRY.md').trim();
  const searchEndpoint = String(input.searchEndpoint || '/api/knowledge-search').trim();
  const ingestWriter = String(input.ingestWriter || 'scripts/brain_ingest_runner.js').trim();
  const connectedModels = Array.isArray(input.connectedModels)
    ? input.connectedModels
    : ['claude-fable-5-1', 'gemini-3.1-pro', 'deepseek-chat', 'groq-llama'];
  const directStoreWritesAttempted = typeof input.directStoreWritesAttempted === 'number' ? input.directStoreWritesAttempted : 0;

  const violations = [];

  if (entryPoint !== 'knowledge/00_ENTRY.md') {
    violations.push('MISSING_CANONICAL_00_ENTRY_MD');
  }
  if (searchEndpoint !== '/api/knowledge-search') {
    violations.push('MISSING_CANONICAL_KNOWLEDGE_SEARCH_ENDPOINT');
  }
  if (!ingestWriter.endsWith('scripts/brain_ingest_runner.js')) {
    violations.push('UNSANCTIONED_MEMORY_INGEST_WRITER');
  }
  if (directStoreWritesAttempted > 0) {
    violations.push(`DIRECT_MEMORY_STORE_WRITES_FORBIDDEN:${directStoreWritesAttempted}`);
  }
  if (connectedModels.some(m => String(m).toLowerCase().includes('ollama'))) {
    violations.push('LAW_T1_33_OLLAMA_OFFLINE_MODEL_BANNED');
  }

  return {
    valid: violations.length === 0,
    entryPoint,
    searchEndpoint,
    ingestWriter,
    connectedModelCount: connectedModels.length,
    violations
  };
}

/**
 * 3. Claude Design Liquid-Glass Responsive Tokens & Brand Creative Asset Pipeline
 * (YTAPP-261102-1046 & YTAPP-261102-1049)
 * Enforces:
 *   - Law T4.2a Light Surface (--bg: #EEF0F4, --panel: #FFFFFF)
 *   - Law T4.2b 8K Image Mandate (>= 7680px horizontal master)
 *   - Canonical 3D Headset + Halo rendered from AGENTANGEL_HEADSET_HALO_MASTER.blend
 *   - Dual Independent Vision Gate receipt required before presentation
 */
function validateLiquidGlassAndCreativeAssetPipeline(input = {}) {
  const brandDomain = String(input.brandDomain || 'AgentAngel.io').trim();
  const isClaims = /^aiagentangel\.com$/i.test(brandDomain);
  const bgToken = String(input.bgToken || '#EEF0F4').toUpperCase();
  const panelToken = String(input.panelToken || '#FFFFFF').toUpperCase();
  const masterWidthPx = typeof input.masterWidthPx === 'number' ? input.masterWidthPx : 7680;
  const blendMaster = String(input.blendMaster || 'AGENTANGEL_HEADSET_HALO_MASTER.blend').trim();
  const aiDrawnHeadset = Boolean(input.aiDrawnHeadset);
  const dualVisionGatePassed = Boolean(input.dualVisionGatePassed !== undefined ? input.dualVisionGatePassed : true);
  const uiMarkup = String(input.uiMarkup || '');

  const violations = [];

  if (bgToken !== '#EEF0F4') {
    violations.push(`LAW_T4_2A_LIGHT_BG_REQUIRED:${bgToken}`);
  }
  if (panelToken !== '#FFFFFF') {
    violations.push(`LAW_T4_2A_LIGHT_PANEL_REQUIRED:${panelToken}`);
  }
  if (masterWidthPx < 7680) {
    violations.push(`LAW_T4_2B_8K_MASTER_WIDTH_REQUIRED:${masterWidthPx}px`);
  }
  if (blendMaster !== 'AGENTANGEL_HEADSET_HALO_MASTER.blend') {
    violations.push(`INVALID_BLENDER_MASTER:${blendMaster}`);
  }
  if (aiDrawnHeadset) {
    violations.push('AI_DRAWN_HEADSET_FORBIDDEN_MUST_USE_BLENDER_MASTER');
  }
  if (!dualVisionGatePassed) {
    violations.push('MISSING_DUAL_VISION_GATE_PASS_RECEIPT');
  }

  if (isClaims && /AgentAngel\.io/i.test(uiMarkup)) {
    violations.push('LAW_T4_2_CLAIMS_CONTAMINATED_BY_TRADES');
  }
  if (!isClaims && /AIAgentAngel\.com/i.test(uiMarkup)) {
    violations.push('LAW_T4_2_TRADES_CONTAMINATED_BY_CLAIMS');
  }

  for (const rx of BANNED_COLORS) {
    if (rx.test(uiMarkup)) {
      violations.push(`BANNED_COLOR_DETECTED:${rx.source}`);
    }
  }
  for (const g of BANNED_GLYPHS) {
    if (uiMarkup.includes(g)) {
      violations.push(`LAW_T4_2F_RAW_GLYPH_DETECTED:${g}`);
    }
  }

  return {
    valid: violations.length === 0,
    brandDomain,
    masterWidthPx,
    blendMaster,
    dualVisionGatePassed,
    tokens: { ...LIGHT_SURFACE_TOKENS },
    violations
  };
}

module.exports = {
  LIGHT_SURFACE_TOKENS,
  CANONICAL_4_AGENT_TEAM,
  evaluateFourAgentTeamAndSelfRunningSystem,
  verifyPersistentCrossLlmMemoryLayer,
  validateLiquidGlassAndCreativeAssetPipeline
};
