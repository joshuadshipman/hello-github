'use strict';
/**
 * Series C & Series D NotebookLM-to-Website, Pomelli DNA & Liquid-Glass Canvas Engine
 * Implements:
 *   - YTAPP-261101-1002: Gemini 3.5 Flash NotebookLM & Grounded Sources to Light-Surface Website Generator
 *   - YTAPP-261101-1003: Codex Autonomous Workflow & Multi-File Refactor Spec Validator
 *   - YTAPP-261101-1004: Google Pomelli Dual-Brand DNA Isolation & Campaign Asset Specifier
 *   - YTAPP-261101-1005: Liquid-Glass & Token-Based Telemetry Dashboard UI Validator
 *   - YTAPP-261101-1006: Hermes Agent Autonomous Security Audit & Interaction Visualizer
 *   - YTAPP-261101-1007: Structured Agent Canvas Workflow (Replacing Unstructured Chat Threads)
 *
 * Enforces:
 *   - Law T4.2 / T4.2a / T4.2f / T4.2g: Two-Domain Split (AIAgentAngel.com vs AgentAngel.io),
 *     Light Surface (--bg: #EEF0F4, --panel: #FFFFFF), Sapphire (#3B82F6), Navy (#172554),
 *     banned colors (teal, gold, orange), and zero literal glyph arrows/checkmarks.
 *   - Second Brain Integrity: Grounded sources must trace to knowledge/00_ENTRY.md and /api/knowledge-search
 *     with ingestion strictly routed through scripts/brain_ingest_runner.js.
 */

const CANONICAL_DOMAINS = {
  CLAIMS: {
    domain: 'AIAgentAngel.com',
    url: 'https://aiagentangel.com',
    brandPhrase: 'AI Agent Angel',
    audience: 'Insurance Carriers, TPAs & Regulated Claims Intake',
    allowedVerticals: ['auto_claims', 'property_claims', 'tpa_intake', 'axirate_qa', 'pi_texas_intake']
  },
  TRADES: {
    domain: 'AgentAngel.io',
    url: 'https://agentangel.io',
    brandPhrase: 'AgentAngel.io',
    audience: 'Commercial Trades & Services (Plumbing, HVAC, Roofing, Electrical, Dental/Clinic)',
    allowedVerticals: ['plumbing', 'hvac', 'roofing', 'electrical', 'dental_clinic', 'axirate_csr_qa']
  }
};

const LIGHT_SURFACE_TOKENS = {
  '--bg': '#EEF0F4',
  '--panel': '#FFFFFF',
  '--navy': '#172554',
  '--sapphire': '#3B82F6',
  '--sapphire-deep': '#1D4ED8',
  '--platinum': '#E5E7EB'
};

const BANNED_COLOR_PATTERNS = [
  /\bteal\b/i,
  /\bgold\b/i,
  /\borange\b/i,
  /#14b8a6/i,
  /#0d9488/i,
  /#f59e0b/i,
  /#f97316/i,
  /#eab308/i
];

const BANNED_RAW_GLYPHS = ['→', '✓', '✔', '&rarr;', '&#8594;', '\\2713', '\\2192'];

/**
 * 1. Gemini 3.5 Flash NotebookLM-to-Website & Pomelli Dual-Brand DNA Engine
 * (YTAPP-261101-1002 & YTAPP-261101-1004)
 */
function compileNotebookLmToBrandWebSpec(input = {}) {
  const brandKey = String(input.brandTarget || 'TRADES').toUpperCase() === 'CLAIMS' ? 'CLAIMS' : 'TRADES';
  const targetConfig = CANONICAL_DOMAINS[brandKey];
  const notebookUuid = String(input.notebookUuid || 'f7768792-6c39-4b59-83b9-cffcfde643d6').trim();
  const entryPoint = String(input.knowledgeEntry || 'knowledge/00_ENTRY.md').trim();
  const queryApi = String(input.queryEndpoint || '/api/knowledge-search').trim();
  const ingestScript = String(input.ingestRunner || 'scripts/brain_ingest_runner.js').trim();
  const rawSources = Array.isArray(input.sources) ? input.sources : [];
  const crossContaminationCheck = String(input.pageCopy || '');

  const violations = [];

  if (entryPoint !== 'knowledge/00_ENTRY.md') {
    violations.push('MISSING_CANONICAL_KNOWLEDGE_ENTRYPOINT_00_ENTRY_MD');
  }
  if (queryApi !== '/api/knowledge-search') {
    violations.push('MISSING_CANONICAL_KNOWLEDGE_SEARCH_ENDPOINT');
  }
  if (!ingestScript.endsWith('scripts/brain_ingest_runner.js')) {
    violations.push('UNSANCTIONED_BRAIN_INGEST_WRITER');
  }
  if (rawSources.length === 0) {
    violations.push('EMPTY_NOTEBOOKLM_GROUNDED_SOURCES');
  }

  // Enforce Two-Domain Isolation (Law T4.2): never mix Claims & Trades brands on one surface
  if (brandKey === 'CLAIMS' && /AgentAngel\.io/i.test(crossContaminationCheck)) {
    violations.push('TWO_DOMAIN_CONTAMINATION_TRADES_ON_CLAIMS_SURFACE');
  }
  if (brandKey === 'TRADES' && /AIAgentAngel\.com/i.test(crossContaminationCheck)) {
    violations.push('TWO_DOMAIN_CONTAMINATION_CLAIMS_ON_TRADES_SURFACE');
  }

  for (const rx of BANNED_COLOR_PATTERNS) {
    if (rx.test(crossContaminationCheck)) {
      violations.push(`BANNED_COLOR_DETECTED:${rx.source}`);
    }
  }

  for (const glyph of BANNED_RAW_GLYPHS) {
    if (crossContaminationCheck.includes(glyph)) {
      violations.push(`LAW_T4_2F_RAW_GLYPH_DETECTED:${glyph}`);
    }
  }

  const brandHeaderHtml =
    brandKey === 'CLAIMS'
      ? '<span class="brand-mark-claims" style="color:#1D4ED8;font-weight:700;">AI Agent Angel</span>'
      : '<span class="brand-mark-trades"><span style="color:#172554;font-weight:700;">Agent</span><span style="color:#3B82F6;font-weight:700;">Angel.io</span></span>';

  return {
    valid: violations.length === 0,
    brandKey,
    domain: targetConfig.domain,
    canonicalUrl: targetConfig.url,
    notebookUuid,
    knowledgeLineage: {
      entryPoint,
      queryApi,
      ingestScript,
      groundedSourceCount: rawSources.length
    },
    pomelliBrandDna: {
      surfaceTokens: { ...LIGHT_SURFACE_TOKENS },
      brandHeaderHtml,
      headsetProvenanceAsset: 'AGENTANGEL_HEADSET_HALO_MASTER.blend',
      axiRateEnabled: true
    },
    violations
  };
}

/**
 * 2. Liquid-Glass Telemetry & Hermes Autonomous Security Interaction Visualizer
 * (YTAPP-261101-1005 & YTAPP-261101-1006)
 */
function buildLiquidGlassSecurityTelemetryView(input = {}) {
  const themeTokens = Object.assign({}, LIGHT_SURFACE_TOKENS, input.tokens || {});
  const agentEvents = Array.isArray(input.agentEvents) ? input.agentEvents : [];
  const violations = [];

  if (String(themeTokens['--bg']).toUpperCase() !== '#EEF0F4') {
    violations.push('INVALID_LIGHT_BG_TOKEN_MUST_BE_EEF0F4');
  }
  if (String(themeTokens['--panel']).toUpperCase() !== '#FFFFFF') {
    violations.push('INVALID_PANEL_TOKEN_MUST_BE_FFFFFF');
  }
  if (String(themeTokens['--navy']).toUpperCase() !== '#172554') {
    violations.push('INVALID_NAVY_TOKEN_MUST_BE_172554');
  }
  if (String(themeTokens['--sapphire']).toUpperCase() !== '#3B82F6') {
    violations.push('INVALID_SAPPHIRE_TOKEN_MUST_BE_3B82F6');
  }

  let criticalFindings = 0;
  let autoRemediatedCount = 0;

  const normalizedTimeline = agentEvents.map((ev, index) => {
    const severity = String(ev.severity || 'INFO').toUpperCase();
    const remediated = Boolean(ev.autoRemediated);
    if (severity === 'CRITICAL' || severity === 'HIGH') {
      criticalFindings += 1;
    }
    if (remediated) {
      autoRemediatedCount += 1;
    }
    return {
      step: index + 1,
      agentRole: String(ev.agentRole || 'HERMES_SECURITY_AUDITOR'),
      vector: String(ev.vector || 'PROMPT_INJECTION_TRIPWIRE'),
      severity,
      autoRemediated: remediated,
      badgeColor: severity === 'CRITICAL' || severity === 'HIGH' ? '#172554' : '#3B82F6',
      iconClass: remediated ? 'gi-shield-check' : 'gi-activity'
    };
  });

  const unresolvedCritical = normalizedTimeline.filter(
    e => (e.severity === 'CRITICAL' || e.severity === 'HIGH') && !e.autoRemediated
  ).length;

  if (unresolvedCritical > 0) {
    violations.push(`UNRESOLVED_HIGH_SEVERITY_FINDINGS:${unresolvedCritical}`);
  }

  return {
    valid: violations.length === 0,
    liquidGlassSpec: {
      backdropFilter: 'blur(16px) saturate(180%)',
      background: 'rgba(255, 255, 255, 0.88)',
      border: '1px solid rgba(59, 130, 246, 0.22)',
      boxShadow: '0 12px 32px rgba(23, 37, 84, 0.08)',
      tokens: themeTokens
    },
    telemetrySummary: {
      totalEvents: normalizedTimeline.length,
      criticalFindings,
      autoRemediatedCount,
      unresolvedCritical
    },
    timeline: normalizedTimeline,
    violations
  };
}

/**
 * 3. Structured Agent Canvas & Codex Multi-Step Execution Engine
 * (YTAPP-261101-1003 & YTAPP-261101-1007)
 * Replaces brittle freeform AI chat threads with deterministic, schema-validated
 * multi-step execution canvases with DoD command verification.
 */
function evaluateStructuredAgentCanvasWorkflow(input = {}) {
  const workflowId = String(input.workflowId || 'CANVAS-SERIES-C-01').trim();
  const mode = String(input.mode || 'STRUCTURED_CANVAS').toUpperCase();
  const nodes = Array.isArray(input.nodes) ? input.nodes : [];
  const violations = [];

  if (mode === 'UNSTRUCTURED_CHAT_THREAD') {
    violations.push('UNSTRUCTURED_CHAT_THREAD_BANNED_FOR_PRODUCTION_WORKFLOWS');
  }
  if (nodes.length === 0) {
    violations.push('EMPTY_CANVAS_WORKFLOW_NODES');
  }

  const evaluatedNodes = nodes.map((node, idx) => {
    const nodeId = String(node.id || `NODE-${idx + 1}`);
    const hasSchema = Boolean(node.inputSchema && node.outputSchema);
    const hasDodCommand = typeof node.dodCommand === 'string' && node.dodCommand.trim().length > 0;
    const exitCode = typeof node.lastExitCode === 'number' ? node.lastExitCode : 1;

    if (!hasSchema) {
      violations.push(`MISSING_IO_SCHEMA:${nodeId}`);
    }
    if (!hasDodCommand) {
      violations.push(`MISSING_DOD_COMMAND:${nodeId}`);
    }
    if (exitCode !== 0) {
      violations.push(`NON_ZERO_EXIT:${nodeId}:${exitCode}`);
    }

    return {
      nodeId,
      stage: String(node.stage || 'EXECUTE'),
      hasSchema,
      dodCommand: node.dodCommand || null,
      verifiedExitZero: exitCode === 0
    };
  });

  const completionPct =
    evaluatedNodes.length > 0
      ? Math.round((evaluatedNodes.filter(n => n.verifiedExitZero && n.hasSchema).length / evaluatedNodes.length) * 100)
      : 0;

  return {
    valid: violations.length === 0,
    workflowId,
    mode,
    nodeCount: evaluatedNodes.length,
    completionPct,
    nodes: evaluatedNodes,
    violations
  };
}

module.exports = {
  CANONICAL_DOMAINS,
  LIGHT_SURFACE_TOKENS,
  compileNotebookLmToBrandWebSpec,
  buildLiquidGlassSecurityTelemetryView,
  evaluateStructuredAgentCanvasWorkflow
};
