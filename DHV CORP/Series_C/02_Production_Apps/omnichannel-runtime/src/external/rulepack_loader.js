'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_RULEPACK_DIR = path.join('AXI', 'rulepacks');

const REQUIRED_TOP_LEVEL_FIELDS = [
  'rulepack_id',
  'vertical',
  'title',
  'version',
  'scale',
  'categories',
  'rules',
];

const REQUIRED_RULE_FIELDS = [
  'id',
  'category',
  'kind',
  'weight',
  'criterion',
  'cues',
];

const AUDITABILITY = Object.freeze({
  AUDITABLE: 'AUDITABLE',
  NOT_AUDITABLE: 'NOT_AUDITABLE',
});

// Deterministic, non-LLM signal routes for cross-module telemetry (Jarvis/JEV).
// Routing is a pure function of rule.kind/weight -- no network, no model calls.
const SIGNAL_ROUTES = Object.freeze({
  JARVIS: 'jarvis',
  JEV: 'jev',
});

const JARVIS_ROUTE_KINDS = Object.freeze(['disqualifier', 'escalation']);
const JARVIS_ROUTE_WEIGHT_THRESHOLD = 8;

class RulepackLoadError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'RulepackLoadError';
    this.details = details || null;
  }
}

function isPlainObject(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value)
  );
}

function resolveRulepackDir(config) {
  const configured =
    config && typeof config.rulepackDir === 'string' && config.rulepackDir.trim() !== ''
      ? config.rulepackDir.trim()
      : null;

  const dir = configured || DEFAULT_RULEPACK_DIR;
  return path.resolve(dir);
}

function readJsonFile(filePath) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    throw new RulepackLoadError(
      `Unable to read rulepack file: ${filePath}`,
      { filePath, cause: err && err.message ? err.message : String(err) }
    );
  }

  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new RulepackLoadError(
      `Invalid JSON in rulepack file: ${filePath}`,
      { filePath, cause: err && err.message ? err.message : String(err) }
    );
  }
}

function validateTopLevel(pack, filePath) {
  if (!isPlainObject(pack)) {
    throw new RulepackLoadError(
      `Rulepack must be a JSON object: ${filePath}`,
      { filePath }
    );
  }

  const missing = REQUIRED_TOP_LEVEL_FIELDS.filter(
    (field) => !(field in pack)
  );

  if (missing.length > 0) {
    throw new RulepackLoadError(
      `Rulepack missing required top-level fields (${missing.join(', ')}): ${filePath}`,
      { filePath, missing }
    );
  }

  if (!Array.isArray(pack.categories)) {
    throw new RulepackLoadError(
      `Rulepack "categories" must be an array: ${filePath}`,
      { filePath }
    );
  }

  if (!Array.isArray(pack.rules)) {
    throw new RulepackLoadError(
      `Rulepack "rules" must be an array: ${filePath}`,
      { filePath }
    );
  }
}

function validateRule(rule, index, filePath) {
  if (!isPlainObject(rule)) {
    throw new RulepackLoadError(
      `Rule at index ${index} must be an object: ${filePath}`,
      { filePath, index }
    );
  }

  const missing = REQUIRED_RULE_FIELDS.filter(
    (field) => !(field in rule)
  );

  if (missing.length > 0) {
    throw new RulepackLoadError(
      `Rule at index ${index} missing required fields (${missing.join(', ')}): ${filePath}`,
      { filePath, index, missing }
    );
  }

  if (typeof rule.id !== 'string' || rule.id.trim() === '') {
    throw new RulepackLoadError(
      `Rule at index ${index} has an invalid "id": ${filePath}`,
      { filePath, index }
    );
  }

  if (!Array.isArray(rule.cues)) {
    throw new RulepackLoadError(
      `Rule "${rule.id}" has a non-array "cues": ${filePath}`,
      { filePath, ruleId: rule.id }
    );
  }

  if ('cues_es' in rule && rule.cues_es !== null && !Array.isArray(rule.cues_es)) {
    throw new RulepackLoadError(
      `Rule "${rule.id}" has a non-array "cues_es": ${filePath}`,
      { filePath, ruleId: rule.id }
    );
  }
}

function assertNoDuplicateRuleIds(rules, filePath) {
  const seen = new Set();
  const duplicates = new Set();

  for (const rule of rules) {
    if (seen.has(rule.id)) {
      duplicates.add(rule.id);
    } else {
      seen.add(rule.id);
    }
  }

  if (duplicates.size > 0) {
    throw new RulepackLoadError(
      `Rulepack contains duplicate rule ids (${Array.from(duplicates).join(', ')}): ${filePath}`,
      { filePath, duplicates: Array.from(duplicates) }
    );
  }
}

function hasSpanishCues(rule) {
  return (
    Array.isArray(rule.cues_es) &&
    rule.cues_es.some((cue) => typeof cue === 'string' && cue.trim() !== '')
  );
}

function annotateAuditability(rule) {
  const auditableForSpanish = hasSpanishCues(rule);

  return Object.freeze({
    ...rule,
    auditability: Object.freeze({
      en: AUDITABILITY.AUDITABLE,
      es: auditableForSpanish
        ? AUDITABILITY.AUDITABLE
        : AUDITABILITY.NOT_AUDITABLE,
    }),
  });
}

/**
 * Deterministic, non-LLM signal route for a single rule. Pure function of
 * rule.kind/weight so concurrent callers always get the same answer for the
 * same rule -- safe to call from Jarvis and JEV without coordination.
 */
function routeRuleSignal(rule) {
  if (!isPlainObject(rule) || typeof rule.kind !== 'string' || rule.kind.trim() === '') {
    throw new RulepackLoadError(
      'Cannot route signal for a rule without a valid "kind"',
      { rule }
    );
  }

  const kind = rule.kind.toLowerCase();
  const weight = typeof rule.weight === 'number' && Number.isFinite(rule.weight) ? rule.weight : 0;

  if (JARVIS_ROUTE_KINDS.includes(kind) || weight >= JARVIS_ROUTE_WEIGHT_THRESHOLD) {
    return SIGNAL_ROUTES.JARVIS;
  }

  return SIGNAL_ROUTES.JEV;
}

/**
 * Deterministic EN/ES bilingual parity summary for a loaded rulepack.
 */
function computeBilingualParity(pack) {
  const totalRules = pack.rules.length;
  const esAuditableCount = pack.rules.filter(
    (rule) => rule.auditability && rule.auditability.es === AUDITABILITY.AUDITABLE
  ).length;

  return Object.freeze({
    total_rules: totalRules,
    es_auditable_count: esAuditableCount,
    es_not_auditable_count: totalRules - esAuditableCount,
    ratio: totalRules === 0 ? 0 : esAuditableCount / totalRules,
  });
}

/**
 * Cross-module telemetry contract: a stable, serializable shape other
 * modules (OSINT/Mirofish, dashboards) can depend on without importing
 * internal rulepack structures directly.
 */
function buildTelemetryContract(pack) {
  return Object.freeze({
    rulepack_id: pack.rulepack_id,
    vertical: pack.vertical,
    version: pack.version,
    rule_count: pack.rules.length,
    categories: pack.categories.slice(),
    bilingual_parity: computeBilingualParity(pack),
  });
}

function normalizeRulepack(pack, filePath) {
  validateTopLevel(pack, filePath);

  pack.rules.forEach((rule, index) => validateRule(rule, index, filePath));
  assertNoDuplicateRuleIds(pack.rules, filePath);

  const rules = Object.freeze(pack.rules.map(annotateAuditability));

  return Object.freeze({
    rulepack_id: pack.rulepack_id,
    vertical: pack.vertical,
    title: pack.title,
    version: pack.version,
    scale: pack.scale,
    categories: Object.freeze(pack.categories.slice()),
    rules,
    source: Object.freeze({
      filePath,
      readOnly: true,
    }),
  });
}

function listRulepackFiles(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    throw new RulepackLoadError(
      `Unable to read rulepack directory: ${dir}`,
      { dir, cause: err && err.message ? err.message : String(err) }
    );
  }

  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.json'))
    .map((entry) => path.join(dir, entry.name))
    .sort();
}

function loadRulepackFile(filePath) {
  const pack = readJsonFile(filePath);
  return normalizeRulepack(pack, filePath);
}

function loadRulepacks(config) {
  const dir = resolveRulepackDir(config);
  const files = listRulepackFiles(dir);

  const packs = files.map((filePath) => loadRulepackFile(filePath));

  const byId = new Map();
  for (const pack of packs) {
    if (byId.has(pack.rulepack_id)) {
      throw new RulepackLoadError(
        `Duplicate rulepack_id "${pack.rulepack_id}" found in directory: ${dir}`,
        { dir, rulepackId: pack.rulepack_id }
      );
    }
    byId.set(pack.rulepack_id, pack);
  }

  return packs;
}

function loadRulepackById(rulepackId, config) {
  const packs = loadRulepacks(config);
  const match = packs.find((pack) => pack.rulepack_id === rulepackId);

  if (!match) {
    throw new RulepackLoadError(
      `Rulepack not found: ${rulepackId}`,
      { rulepackId }
    );
  }

  return match;
}

function getAuditableRules(pack, language) {
  const lang = typeof language === 'string' ? language.toLowerCase() : 'en';

  if (lang !== 'es') {
    return pack.rules.slice();
  }

  return pack.rules.filter(
    (rule) => rule.auditability && rule.auditability.es === AUDITABILITY.AUDITABLE
  );
}

function getNotAuditableRules(pack, language) {
  const lang = typeof language === 'string' ? language.toLowerCase() : 'en';

  if (lang !== 'es') {
    return [];
  }

  return pack.rules.filter(
    (rule) => rule.auditability && rule.auditability.es === AUDITABILITY.NOT_AUDITABLE
  );
}

module.exports = {
  AUDITABILITY,
  SIGNAL_ROUTES,
  DEFAULT_RULEPACK_DIR,
  RulepackLoadError,
  resolveRulepackDir,
  loadRulepackFile,
  loadRulepacks,
  loadRulepackById,
  getAuditableRules,
  getNotAuditableRules,
  routeRuleSignal,
  computeBilingualParity,
  buildTelemetryContract,
};