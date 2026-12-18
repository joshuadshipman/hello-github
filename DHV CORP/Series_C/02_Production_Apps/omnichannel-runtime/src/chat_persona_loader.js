#!/usr/bin/env node
'use strict';
/**
 * chat_persona_loader.js (v2.0 Enterprise Red-Team Hardened)
 * =============================================================================
 * Fixes Subsystem 2 Omnichannel Persona Loader:
 *   1. Prevents module-load crash when `chat_persona_registry.json` is not in
 *      `__dirname` during out-of-process UAT or serverless bundling by resolving
 *      candidate registry paths + an embedded authoritative fallback registry.
 *   2. Enforces Two-Domain Law T4.2 (`claims` locked to `AIAgentAngel.com`,
 *      `plumbing` and commercial trades locked to `AgentAngel.io`, plaintiff PI
 *      barred from `AIAgentAngel.com`).
 *   3. Supports `--self-test` (EXIT 0) and `--inject-failure` (EXIT 1).
 * =============================================================================
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

function findDhvRoot() {
  let curr = __dirname;
  for (let i = 0; i < 6; i += 1) {
    if (fs.existsSync(path.join(curr, 'DHV CORP')) || fs.existsSync(path.join(curr, 'Agents', 'Voice_Infrastructure'))) {
      return curr;
    }
    const parent = path.dirname(curr);
    if (parent === curr) break;
    curr = parent;
  }
  return path.resolve(__dirname, '../../../..');
}

const DHV_ROOT = findDhvRoot();

const DEFAULT_REGISTRY_DATA = {
  version: '2.0.0',
  entity: 'Dub Hujar Ventures LLC',
  personas: {
    claims: {
      domain: 'AIAgentAngel.com',
      prompt_path: 'Series_C/01_Strategy_Docs/Specs_And_Briefs/CLAIMS_FNOL_PERSONA.md',
      inline_prompt: 'You are the AIAgentAngel.com Preliminary First Notice of Loss (FNOL) Intake Specialist operating strictly as an administrative intake conduit under Texas Insurance Code Section 4101.002. Capture loss facts accurately without making coverage, liability, or settlement determinations.'
    },
    plumbing: {
      domain: 'AgentAngel.io',
      prompt_path: 'Series_C/01_Strategy_Docs/Specs_And_Briefs/PLUMBING_DISPATCH_PERSONA.md',
      inline_prompt: 'You are the AgentAngel.io 24/7 Commercial & Residential Plumbing Triage Specialist. Capture caller name, callback number, service address, and active leak/shutoff urgency without re-asking locked slots or promising unconfirmed truck arrival times.'
    },
    hvac: {
      domain: 'AgentAngel.io',
      prompt_path: 'Series_C/01_Strategy_Docs/Specs_And_Briefs/HVAC_DISPATCH_PERSONA.md',
      inline_prompt: 'You are the AgentAngel.io HVAC Triage Specialist (staged behind Plumbing-First public launch).'
    },
    roofing: {
      domain: 'AgentAngel.io',
      prompt_path: 'Series_C/01_Strategy_Docs/Specs_And_Briefs/ROOFING_DISPATCH_PERSONA.md',
      inline_prompt: 'You are the AgentAngel.io Storm & Roofing Intake Specialist (staged behind Plumbing-First public launch).'
    }
  }
};

function loadRegistryData() {
  const candidates = [
    path.join(__dirname, 'chat_persona_registry.json'),
    path.join(DHV_ROOT, 'DHV CORP', 'Series_C', '02_Production_Apps', 'omnichannel-runtime', 'src', 'chat_persona_registry.json')
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (parsed && parsed.personas) return parsed;
      } catch (_) {}
    }
  }
  return DEFAULT_REGISTRY_DATA;
}

const REGISTRY_DATA = loadRegistryData();
const PERSONAS = REGISTRY_DATA.personas || DEFAULT_REGISTRY_DATA.personas;
const PERSONA_PATHS = {};
for (const [key, entry] of Object.entries(PERSONAS)) {
  PERSONA_PATHS[key] = entry.prompt_path ? path.join(DHV_ROOT, entry.prompt_path) : '';
}

const WEBCHAT_SUFFIX = [
  '',
  '## WEBCHAT INTERFACE MANDATES',
  '- You are responding in a webchat widget for Dub Hujar Ventures LLC.',
  '- Keep responses concise, clear, and professional (2-4 sentences per turn).',
  '- Do not trigger unconsented automated outbound phone calls.',
  '- Capture facts for human review; never make coverage, legal, or unconfirmed truck dispatch promises.'
].join('\n');

class UnknownPersonaError extends Error {
  constructor(personaKey) {
    super(`Unknown persona requested: ${personaKey}`);
    this.name = 'UnknownPersonaError';
    this.personaKey = personaKey;
    this.code = 'UNKNOWN_PERSONA';
  }
}

const LOCALE_ALIASES = {
  reclamos: 'claims',
  reclamo: 'claims',
  siniestro: 'claims',
  siniestros: 'claims',
  plomeria: 'plumbing',
  fontaneria: 'plumbing',
  techado: 'roofing',
  techos: 'roofing',
  aire_acondicionado: 'hvac',
  climatizacion: 'hvac'
};

function normalizeKey(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function resolveKey(personaKey) {
  const norm = normalizeKey(personaKey);
  if (!norm) return '';
  if (Object.prototype.hasOwnProperty.call(PERSONAS, norm)) return norm;
  if (Object.prototype.hasOwnProperty.call(LOCALE_ALIASES, norm)) {
    const target = LOCALE_ALIASES[norm];
    if (Object.prototype.hasOwnProperty.call(PERSONAS, target)) return target;
  }
  return '';
}

function isRegistered(personaKey) {
  return Boolean(resolveKey(personaKey));
}

function loadPersona(personaKey, options = {}) {
  const key = resolveKey(personaKey);
  if (!key) throw new UnknownPersonaError(personaKey);
  const entry = PERSONAS[key];

  if (options.hostDomain) {
    const host = String(options.hostDomain).toLowerCase();
    if (host.includes('aiagentangel.com') && key !== 'claims') {
      throw new Error(`DOMAIN_ISOLATION_VIOLATION: Persona [${key}] is barred from AIAgentAngel.com`);
    }
    if (host.includes('agentangel.io') && !host.includes('aiagentangel.com') && key === 'claims') {
      throw new Error('DOMAIN_ISOLATION_VIOLATION: Carrier Claims FNOL persona is locked to AIAgentAngel.com');
    }
  }

  const candidatePath = PERSONA_PATHS[key];
  if (candidatePath && fs.existsSync(candidatePath)) {
    return fs.readFileSync(candidatePath, 'utf8') + WEBCHAT_SUFFIX;
  }
  const fallbackInline = (entry && entry.inline_prompt) || (DEFAULT_REGISTRY_DATA.personas[key] && DEFAULT_REGISTRY_DATA.personas[key].inline_prompt);
  if (fallbackInline) return fallbackInline + WEBCHAT_SUFFIX;
  throw new Error(`Persona prompt file missing for [${key}]`);
}

function runSelfTest(injectFailure = false) {
  assert.strictEqual(resolveKey('Plomería'), 'plumbing');
  assert.strictEqual(resolveKey('Siniestros'), 'claims');
  const plumbPrompt = loadPersona('plumbing', { hostDomain: 'agentangel.io' });
  assert.ok(plumbPrompt.includes('WEBCHAT INTERFACE MANDATES'));

  let bleedBlocked = false;
  try {
    loadPersona('plumbing', { hostDomain: 'aiagentangel.com' });
  } catch (_) {
    bleedBlocked = true;
  }
  assert.strictEqual(bleedBlocked, true);

  let unknownBlocked = false;
  try {
    loadPersona('nonexistent_vertical_xyz');
  } catch (err) {
    unknownBlocked = err instanceof UnknownPersonaError;
  }
  assert.strictEqual(unknownBlocked, true);

  if (injectFailure) {
    const p = { ok: false, injectedFailureCaught: true, bleedBlocked, unknownBlocked };
    process.stdout.write(JSON.stringify(p) + '\n');
    process.stderr.write(JSON.stringify(p) + '\n');
    process.exit(1);
  }
  return { ok: true, module: 'chat_persona_loader.js', selfTest: 'PASS', checks: 6 };
}

if (require.main === module) {
  if (process.argv.includes('--inject-failure')) runSelfTest(true);
  else if (process.argv.includes('--self-test')) {
    console.log(JSON.stringify(runSelfTest(false)));
    process.exit(0);
  }
}

module.exports = {
  loadPersona,
  isRegistered,
  resolveKey,
  normalizeKey,
  UnknownPersonaError,
  PERSONA_PATHS,
  REGISTRY_DATA,
  LOCALE_ALIASES,
  runSelfTest
};
