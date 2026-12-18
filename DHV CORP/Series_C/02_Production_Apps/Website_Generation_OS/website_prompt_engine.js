'use strict';

/**
 * website_prompt_engine.js
 * Master executable engine for the 25 Verticals Website Generation Prompt System.
 * Series C Production App — Dub Hujar Ventures LLC / AgentAngel.io
 */

const fs = require('fs');
const path = require('path');

const CATALOG_PATH = path.join(__dirname, 'prompt_templates_catalog.json');
let _catalogCache = null;

const BRAND_LAW = {
  name: "AgentAngel.io Enterprise Brand Standard (Vanguard 2026)",
  colors: {
    primarySapphire: "#3B82F6",
    royalSapphireDark: "#1D4ED8",
    navyCore: "#172554",
    platinumBorder: "#E5E7EB",
    surfaceLight: "#EEF0F4",
    panelWhite: "#FFFFFF",
    textMain: "#0B0F19",
    textMuted: "#475569"
  },
  bannedColors: [
    "#008080",
    "#14B8A6",
    "#06B6D4",
    "#0D9488",
    "#2DD4BF"
  ]
};

const DOMAIN_LAW = {
  consumerDomain: "AIAgentAngel.com",
  enterpriseDomain: "AgentAngel.io"
};

function loadCatalog() {
  if (!_catalogCache) {
    const raw = fs.readFileSync(CATALOG_PATH, 'utf8');
    _catalogCache = JSON.parse(raw);
  }
  return _catalogCache;
}

/**
 * Retrieves vertical configuration by ID or 1-based number (1-25)
 * @param {string|number} idOrNum
 * @returns {object|null}
 */
function getVertical(idOrNum) {
  const catalog = loadCatalog();
  if (typeof idOrNum === 'number') {
    return catalog.find(v => v.number === idOrNum) || null;
  }
  const cleanId = String(idOrNum).toLowerCase().trim();
  return catalog.find(v => v.id.toLowerCase() === cleanId || String(v.number) === cleanId) || null;
}

/**
 * Returns all 25 target verticals with metadata
 * @returns {Array<object>}
 */
function getAllVerticals() {
  return loadCatalog();
}

/**
 * Generates the complete Tier 1 Reference-Driven Generation Prompt
 * @param {string|number} idOrNum
 * @param {object} [options]
 * @returns {string}
 */
function generateTier1Prompt(idOrNum, options) {
  const opts = options || {};
  const v = getVertical(idOrNum);
  if (!v) throw new Error('Vertical not found for: ' + idOrNum);
  let prompt = v.tier1.masterPrompt;
  if (opts.customPhone) {
    prompt = prompt.replace(/\+18005550199/g, opts.customPhone);
  }
  if (opts.customBusinessName) {
    prompt = prompt.replace(new RegExp(v.title, 'g'), opts.customBusinessName);
  }
  return prompt;
}

/**
 * Generates the complete Tier 2 Multi-Agent Critique Prompts
 * @param {string|number} idOrNum
 * @returns {{ designCritic: string, croCritic: string, complianceCritic: string }}
 */
function generateTier2CritiquePrompts(idOrNum) {
  const v = getVertical(idOrNum);
  if (!v) throw new Error('Vertical not found for: ' + idOrNum);
  return {
    designCritic: v.tier2.designCriticPrompt,
    croCritic: v.tier2.croCriticPrompt,
    complianceCritic: v.tier2.complianceCriticPrompt
  };
}

/**
 * Generates a Tier 3 Modular OS Mutation Directive
 * @param {string|number} idOrNum
 * @param {string} mutationType - 'mutateHeroLayout' | 'swapConversionWidget' | 'injectAgentAngelVoiceBridge' | 'hardenCompliance'
 * @returns {string}
 */
function generateTier3MutationDirective(idOrNum, mutationType) {
  const v = getVertical(idOrNum);
  if (!v) throw new Error('Vertical not found for: ' + idOrNum);
  const directive = v.tier3.mutationDirectives[mutationType];
  if (!directive) {
    const valid = Object.keys(v.tier3.mutationDirectives).join(', ');
    throw new Error('Invalid mutationType: "' + mutationType + '". Valid options: ' + valid);
  }
  return directive;
}

/**
 * Resolves the Series C two-domain split for a vertical.
 * 24/7 emergency-dispatch verticals route to the fast consumer acquisition
 * domain (AIAgentAngel.com); scheduled/B2B verticals route to the enterprise
 * trust domain (AgentAngel.io).
 * @param {string|number} idOrNum
 * @returns {string}
 */
function resolveDomainForVertical(idOrNum) {
  const v = getVertical(idOrNum);
  if (!v) throw new Error('Vertical not found for: ' + idOrNum);
  return v.emergencyMode ? DOMAIN_LAW.consumerDomain : DOMAIN_LAW.enterpriseDomain;
}

/**
 * Pass 5 Audit: 50ms Visual Trust, Mobile UX (390x844/1920x1080) & CRO Conversion.
 * Validates palette law, 8K asset standard, mobile-first/WCAG directives,
 * <=2-click CTA conversion structure, and the two-domain split resolution.
 * @param {string|number} idOrNum
 * @returns {{ valid: boolean, errors: Array<string>, domain: string, verticalId: string }}
 */
function validatePass5VisualTrustMobileCro(idOrNum) {
  const v = getVertical(idOrNum);
  if (!v) throw new Error('Vertical not found for: ' + idOrNum);
  const prompt = v.tier1.masterPrompt;
  const errors = [];

  if (!/width=device-width|Mobile-first/i.test(prompt)) {
    errors.push('Vertical ' + v.id + ' missing mobile-first/390x844 viewport directive');
  }
  if (!/WCAG 2\.2 AA/.test(prompt)) {
    errors.push('Vertical ' + v.id + ' missing WCAG 2.2 AA contrast compliance directive');
  }
  if (!prompt.includes(BRAND_LAW.colors.primarySapphire) || !prompt.includes(BRAND_LAW.colors.navyCore) || !prompt.includes(BRAND_LAW.colors.surfaceLight)) {
    errors.push('Vertical ' + v.id + ' missing mandatory 50ms visual trust palette tokens (#172554/#3B82F6/#EEF0F4)');
  }
  BRAND_LAW.bannedColors.forEach(c => {
    if (prompt.toUpperCase().includes(c.toUpperCase())) {
      errors.push('Vertical ' + v.id + ' contains banned color: ' + c);
    }
  });
  if (!/8K photorealistic/i.test(prompt)) {
    errors.push('Vertical ' + v.id + ' missing 8K photorealistic visual asset standard directive');
  }
  if (!/HERO SECTION/i.test(prompt) || !/Call-to-Action/i.test(prompt)) {
    errors.push('Vertical ' + v.id + ' missing hero-section primary CTA required for <=2-click conversion path');
  }
  if (!/INTERACTIVE CONVERSION ENGINE/i.test(prompt)) {
    errors.push('Vertical ' + v.id + ' missing one-click-reachable interactive conversion widget');
  }

  const domain = resolveDomainForVertical(idOrNum);
  if (domain !== DOMAIN_LAW.consumerDomain && domain !== DOMAIN_LAW.enterpriseDomain) {
    errors.push('Vertical ' + v.id + ' failed two-domain split resolution');
  }

  return { valid: errors.length === 0, errors: errors, domain: domain, verticalId: v.id };
}

/**
 * Validates integrity of all 25 verticals in the catalog
 * Enforces zero-slop, brand law colors, and presence of all 3 tiers.
 * @returns {{ valid: boolean, errors: Array<string>, checkedCount: number }}
 */
function validateCatalogIntegrity() {
  const catalog = loadCatalog();
  const errors = [];
  const requiredVerticalCount = 25;

  if (catalog.length !== requiredVerticalCount) {
    errors.push('Catalog must contain exactly ' + requiredVerticalCount + ' verticals, found ' + catalog.length);
  }

  const seenNumbers = new Set();
  const seenIds = new Set();
  const bannedColors = ["#008080", "#14B8A6", "#06B6D4", "#0D9488", "#2DD4BF"];

  catalog.forEach(v => {
    if (v.number < 1 || v.number > 25) {
      errors.push('Vertical ' + v.id + ' has invalid number: ' + v.number);
    }
    if (seenNumbers.has(v.number)) {
      errors.push('Duplicate vertical number: ' + v.number);
    }
    seenNumbers.add(v.number);

    if (seenIds.has(v.id)) {
      errors.push('Duplicate vertical id: ' + v.id);
    }
    seenIds.add(v.id);

    if (!v.tier1 || !v.tier1.masterPrompt || v.tier1.masterPrompt.length < 500) {
      errors.push('Vertical ' + v.id + ' has missing or truncated Tier 1 prompt');
    }

    if (!v.tier2 || !v.tier2.designCriticPrompt || !v.tier2.croCriticPrompt || !v.tier2.complianceCriticPrompt) {
      errors.push('Vertical ' + v.id + ' has missing Tier 2 critique prompts');
    }

    if (!v.tier3 || !v.tier3.activeComponents || v.tier3.activeComponents.length < 8) {
      errors.push('Vertical ' + v.id + ' has fewer than 8 active modular components');
    }
    if (!v.tier3.mutationDirectives || Object.keys(v.tier3.mutationDirectives).length < 4) {
      errors.push('Vertical ' + v.id + ' missing required mutation directives');
    }

    const rawStr = JSON.stringify(v);
    bannedColors.forEach(color => {
      if (rawStr.toUpperCase().includes(color.toUpperCase())) {
        errors.push('Vertical ' + v.id + ' violates Brand Law: contains banned color ' + color);
      }
    });

    if (!v.brandLaw.colors.primarySapphire || !v.brandLaw.colors.navyCore || !v.brandLaw.colors.surfaceLight) {
      errors.push('Vertical ' + v.id + ' missing mandatory brand colors');
    }
  });

  return {
    valid: errors.length === 0,
    errors: errors,
    checkedCount: catalog.length
  };
}

/**
 * Exports complete markdown single-source-of-truth documentation
 * @param {string} outputPath
 */
function exportMarkdownCatalog(outputPath) {
  const catalog = loadCatalog();
  const lines = [];

  lines.push('# 25 SMB Target Verticals — Website Generation Prompt System');
  lines.push('<!-- Canonical SOT for Series C Website Generation OS (Dub Hujar Ventures LLC) -->');
  lines.push('<!-- Architectural Protocol: Three-Tier Reference Generation + Multi-Agent Critique + Modular OS -->');
  lines.push('');
  lines.push('## Executive Summary & Architecture');
  lines.push('This system provides the complete production-grade prompt templates for all 25 DHV SMB Target Verticals.');
  lines.push('It implements the Jack Roberts Three-Tier AI Website Workflow:');
  lines.push('1. **Tier 1 — Reference-Driven Generation Engine**: Compiles deep vertical ICP, 50ms trust hooks, service matrices, and conversion widgets into unified master prompts.');
  lines.push('2. **Tier 2 — Multi-Agent Adversarial Critique Engine**: Tri-agent review system (Design & Aesthetics Critic, CRO & Behavioral Economics Critic, and Regulatory & Domain Compliance Critic).');
  lines.push('3. **Tier 3 — Modular Component Operating System**: Hot-swappable atomic component schemas, state tokens, and programmatic mutation directives.');
  lines.push('');
  lines.push('### Brand Law Governance (GEMINI.md T4)');
  lines.push('- **Palette**: Primary Sapphire (`#3B82F6`), Royal Dark (`#1D4ED8`), Navy Core (`#172554`), Platinum (`#E5E7EB`), Light Surface (`#EEF0F4`), Panel White (`#FFFFFF`).');
  lines.push('- **Zero-Teal Mandate**: Banned hexes strictly blocked (`#008080`, `#14B8A6`, `#06B6D4`, `#0D9488`, `#2DD4BF`).');
  lines.push('- **Typography**: Barlow (Headers) + Public Sans (Body) + Space Mono (Data/Badges).');
  lines.push('- **Visual Fidelity**: 8K photorealistic PBR liquid glass (IOR 1.5), dark blue silhouettes.');
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 25 Target Verticals Master Directory');
  lines.push('| # | Vertical Title | Category | Emergency Dispatch? | Conversion Widget Type | Primary Hook |');
  lines.push('|---|---|---|---|---|---|');

  catalog.forEach(v => {
    const widgetComp = v.tier3.activeComponents.find(c => c.type === 'ConversionEngineModule');
    const widgetType = widgetComp ? widgetComp.config.widgetType : 'Interactive';
    lines.push('| #' + String(v.number).padStart(2, '0') + ' | **' + v.title + '** | ' + v.category + ' | ' + (v.emergencyMode ? 'Yes (24/7)' : 'No (Scheduled)') + ' | ' + widgetType + ' | ' + v.primaryHook + ' |');
  });

  lines.push('');
  lines.push('---');
  lines.push('');

  catalog.forEach(v => {
    lines.push('## Vertical #' + String(v.number).padStart(2, '0') + ': ' + v.title);
    lines.push('- **ID**: `' + v.id + '`');
    lines.push('- **Category**: ' + v.category);
    lines.push('- **ICP**: ' + v.icp);
    lines.push('- **50ms Primary Hook**: *"' + v.primaryHook + '"*');
    lines.push('');
    lines.push('### Tier 1: Master Generation Prompt');
    lines.push('```markdown');
    lines.push(v.tier1.masterPrompt);
    lines.push('```');
    lines.push('');
    lines.push('### Tier 2: Multi-Agent Critique Prompts');
    lines.push('#### 1. Design & Aesthetic Critic Prompt');
    lines.push('```markdown');
    lines.push(v.tier2.designCriticPrompt);
    lines.push('```');
    lines.push('');
    lines.push('#### 2. CRO & Conversion Critic Prompt');
    lines.push('```markdown');
    lines.push(v.tier2.croCriticPrompt);
    lines.push('```');
    lines.push('');
    lines.push('#### 3. Regulatory & Domain Compliance Critic Prompt');
    lines.push('```markdown');
    lines.push(v.tier2.complianceCriticPrompt);
    lines.push('```');
    lines.push('');
    lines.push('### Tier 3: Modular Operating System & Component Manifest');
    lines.push('- **Active Components Count**: ' + v.tier3.activeComponents.length);
    lines.push('- **Component Types**: ' + v.tier3.activeComponents.map(c => c.type).join(', '));
    lines.push('');
    lines.push('#### Programmatic Mutation Directives');
    Object.entries(v.tier3.mutationDirectives).forEach(([k, val]) => {
      lines.push('##### Directive: `' + k + '`');
      lines.push('```');
      lines.push(val);
      lines.push('```');
    });
    lines.push('');
    lines.push('---');
    lines.push('');
  });

  fs.writeFileSync(outputPath, lines.join('\n'), 'utf8');
  console.log('[SUCCESS] Exported Markdown Documentation to: ' + outputPath + ' (' + fs.statSync(outputPath).size + ' bytes)');
}

// CLI handler
if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.includes('--validate')) {
    const result = validateCatalogIntegrity();
    console.log('=== 25 Verticals Prompt Catalog Validation ===');
    console.log('Checked Verticals: ' + result.checkedCount + '/25');
    console.log('Valid: ' + (result.valid ? 'YES (100% PASS)' : 'NO (FAIL)'));
    if (result.errors.length > 0) {
      console.error('Errors found:');
      result.errors.forEach(e => console.error(' - ' + e));
      process.exit(1);
    }
    console.log('Zero slop, zero banned colors, full 3-tier coverage confirmed.');
    process.exit(0);
  } else if (args.includes('--export-md')) {
    const outIdx = args.indexOf('--export-md') + 1;
    const target = args[outIdx] || path.join(__dirname, '..', '..', '01_Strategy_Docs', '25_VERTICALS_WEBSITE_PROMPT_SYSTEM_SOT.md');
    exportMarkdownCatalog(target);
    process.exit(0);
  } else if (args.includes('--list')) {
    const catalog = loadCatalog();
    console.log('=== 25 Target Verticals Directory ===');
    catalog.forEach(v => {
      console.log('[' + String(v.number).padStart(2, '0') + '] ' + v.id.padEnd(28) + ' | ' + v.title.padEnd(30) + ' | ' + v.category);
    });
    process.exit(0);
  } else {
    console.log('Usage:');
    console.log('  node website_prompt_engine.js --validate');
    console.log('  node website_prompt_engine.js --list');
    console.log('  node website_prompt_engine.js --export-md [outputPath]');
  }
}

module.exports = {
  getVertical,
  getAllVerticals,
  generateTier1Prompt,
  generateTier2CritiquePrompts,
  generateTier3MutationDirective,
  validateCatalogIntegrity,
  exportMarkdownCatalog,
  resolveDomainForVertical,
  validatePass5VisualTrustMobileCro,
  BRAND_LAW,
  DOMAIN_LAW
};
