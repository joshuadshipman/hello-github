#!/usr/bin/env node
'use strict';

/**
 * gate.js - Series C Integration Builder (ib) Zero-Spend & Quality Gate
 * 
 * Verifies that:
 * 1. Zero metered keys are present (T1.2 zero-spend law)
 * 2. Only local LLMs (mistral, qwen2.5-coder) are used with cost_usd === 0
 * 3. Schema mappings compile, execute safely in VM sandbox, and pass fixture validation
 * 4. Execution time is within 120s budget
 * 5. Deterministic gate receipt is generated and persisted
 */

// Capture process.env snapshot before any required modules (e.g. ollama_bridge) can delete keys
const INITIAL_ENV = Object.assign({}, process.env);

const fs = require('node:fs');
const path = require('node:path');

const METERED_KEYS = [
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'GROQ_API_KEY',
  'CEREBRAS_API_KEY'
];

/**
 * Check that no metered external API keys are active in the environment.
 * @param {Record<string, string|undefined>} [env=process.env]
 * @returns {string[]} List of forbidden keys found (empty if clean)
 */
function checkMeteredKeys(env = process.env) {
  if (!env || typeof env !== 'object') return [];
  const found = METERED_KEYS.filter(k => Boolean(env[k]));
  if (found.length > 0) {
    throw new Error('metered keys present: ' + found.join(', '));
  }
  return found;
}

const { buildIntegration, validate, compile, apply, helpers } = require('./chains');
const { schemaFromRecords, assertSpec } = require('./schema');

/**
 * Safely parse and filter usage records from usage.jsonl.
 * A malformed line is skipped rather than discarding the whole log, so a single
 * corrupt entry can never hide other (possibly non-local/paid) usage from the gate.
 * @param {string} usagePath
 * @returns {Array<object>}
 */
function readUsageLog(usagePath) {
  if (!usagePath || typeof usagePath !== 'string' || !fs.existsSync(usagePath)) {
    return [];
  }
  let raw;
  try {
    const stat = fs.statSync(usagePath);
    if (!stat.isFile()) return [];
    raw = fs.readFileSync(usagePath, 'utf8').trim();
  } catch (err) {
    return [];
  }
  if (!raw) return [];

  const records = [];
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      records.push(JSON.parse(trimmed));
    } catch (err) {
      // Skip the malformed line only; do not discard already-parsed records.
    }
  }
  return records;
}

/**
 * Evaluate pass/fail conditions for integration builder run.
 * @param {object} params
 * @returns {boolean}
 */
function evaluateGate(params = {}) {
  const { result, nonLocal, ms, maxMs = 120000 } = params || {};
  const passedResult = Boolean(result && result.pass);
  const passedLocal = Array.isArray(nonLocal) && nonLocal.length === 0;
  const passedTime = typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 && ms <= maxMs;
  return passedResult && passedLocal && passedTime;
}

/**
 * Run gate validation.
 * @param {object} [options]
 * @param {string} [options.fixturePath]
 * @param {string} [options.usagePath]
 * @param {string} [options.receiptDir]
 * @param {boolean} [options.mock]
 * @param {boolean} [options.offline]
 * @param {number} [options.maxMs]
 * @param {Record<string, string|undefined>} [options.env]
 * @returns {Promise<object>} Gate receipt
 */
async function runGate(options = {}) {
  const env = options.env || INITIAL_ENV;
  checkMeteredKeys(env);

  const maxMs = options.maxMs || 120000;
  const isMock = Boolean(options.mock || options.offline || options.dryRun);

  // Robust fixture path resolution
  const candidateFixtures = [
    options.fixturePath,
    path.resolve(__dirname, 'fixtures/claims_to_crm.json'),
    path.resolve(process.cwd(), 'ib/fixtures/claims_to_crm.json'),
    path.resolve(process.cwd(), 'DHV CORP/Series_C/02_Production_Apps/ib/fixtures/claims_to_crm.json')
  ].filter(Boolean);

  let fixturePath = candidateFixtures.find(p => fs.existsSync(p));
  if (!fixturePath) {
    throw new Error('Fixture not found in candidate paths: ' + candidateFixtures.join(', '));
  }

  let fx;
  try {
    fx = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
  } catch (err) {
    throw new Error('Failed to parse fixture at ' + fixturePath + ': ' + err.message);
  }

  const t0 = Date.now();
  let spec;
  let result;

  if (isMock) {
    // Deterministic mock execution for offline testing and verification
    const source = schemaFromRecords(fx.sourceSystem, fx.sourceEntity, fx.sourceRecords);
    const target = schemaFromRecords(fx.targetSystem, fx.targetEntity, fx.targetRecords);
    
    // Deterministic rule mappings matching claims_to_crm
    const mockMaps = [
      { target: 'dealname', source: 'clm_no', transform: null, confidence: 1.0, rationale: 'direct match' },
      { target: 'closedate', source: 'loss_dt', transform: 'h.date(src.loss_dt)', confidence: 1.0, rationale: 'date format' },
      { target: 'contact_name', source: null, transform: 'h.concat(src.insured_first, src.insured_last)', confidence: 1.0, rationale: 'first + last' },
      { target: 'amount', source: 'reserve', transform: 'h.num(src.reserve)', confidence: 1.0, rationale: 'currency parse' },
      { target: 'loss_type', source: 'cat', transform: 'h.upper(src.cat)', confidence: 1.0, rationale: 'category mapping, normalized to uppercase enum' }
    ];

    spec = assertSpec({
      id: 'mock-spec-' + Date.now(),
      createdAt: new Date().toISOString(),
      model: 'qwen2.5-coder:7b',
      source,
      target,
      maps: mockMaps,
      unmapped: [],
      version: 1
    });

    result = validate(spec, fx.sourceRecords, fx.targetRecords);
  } else {
    const res = await buildIntegration(fx);
    spec = res.spec;
    result = res.result;
  }

  const ms = Date.now() - t0;

  // Usage path resolution
  const candidateUsage = [
    options.usagePath,
    path.resolve(process.cwd(), 'data/integration_builder/usage.jsonl'),
    path.resolve(__dirname, '../../../../data/integration_builder/usage.jsonl')
  ].filter(Boolean);

  const usageFile = options.usagePath || candidateUsage.find(p => fs.existsSync(p)) || candidateUsage[0];
  const usage = readUsageLog(usageFile);

  // Non-local models or nonzero costs are strictly forbidden
  const nonLocal = usage.filter(u => {
    const isAllowedModel = /^(mistral|qwen2\.5-coder)/.test(u.model);
    const isZeroCost = u.cost_usd === 0;
    return !isAllowedModel || !isZeroCost;
  });

  const pass = evaluateGate({ result, nonLocal, ms, maxMs });

  const receipt = {
    ts: new Date().toISOString(),
    pass,
    ms,
    rounds: spec.version,
    model: spec.model,
    unmapped: spec.unmapped || [],
    result,
    nonLocal,
    offline: isMock
  };

  // Receipt path resolution and safe writing
  const receiptDir = options.receiptDir || path.resolve(process.cwd(), 'data/integration_builder');
  try {
    fs.mkdirSync(receiptDir, { recursive: true });
    const receiptFile = path.join(receiptDir, `GATE_RECEIPT_${receipt.ts.slice(0, 10)}.json`);
    fs.writeFileSync(receiptFile, JSON.stringify(receipt, null, 2), 'utf8');
    receipt.receiptFile = receiptFile;
  } catch (writeErr) {
    // Non-fatal if receipt directory cannot be written in restricted env
    receipt.writeError = writeErr.message;
  }

  return receipt;
}

// CLI execution
if (require.main === module) {
  (async () => {
    try {
      const args = process.argv.slice(2);
      const isMock = args.includes('--mock') || args.includes('--offline') || args.includes('--self-test') || args.includes('--dry-run');
      const receipt = await runGate({ mock: isMock, env: INITIAL_ENV });
      console.log(JSON.stringify(receipt, null, 2));
      process.exit(receipt.pass ? 0 : 1);
    } catch (err) {
      console.error(JSON.stringify({ error: err.message, stack: err.stack }, null, 2));
      process.exit(1);
    }
  })();
}

module.exports = {
  checkMeteredKeys,
  readUsageLog,
  evaluateGate,
  runGate,
  METERED_KEYS,
  INITIAL_ENV
};
