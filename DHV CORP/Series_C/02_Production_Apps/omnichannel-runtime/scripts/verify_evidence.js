#!/usr/bin/env node
'use strict';

/**
 * COS 24/7 FILE-BY-FILE AUDIT & ENHANCEMENT
 * Module: verify_evidence.js
 * Path: DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/scripts/verify_evidence.js
 *
 * Deterministic evidence verifier for omnichannel capability matrices and evidence registries.
 * Resolves cited paths, verifies physical file existence and symbol presence,
 * handles edge cases (cross-platform separators, quoted paths, line suffixes, invalid rows),
 * and reports structured verification metrics.
 *
 * Pass 4 (Adversarial Persona & Multi-Turn Stress): hardened against noisy caller/buyer
 * transcript evidence -- interrupted speech, mid-sentence digit corrections, EN/ES
 * code-switching, noisy roadside audio artifacts, and SMB price-objection strings.
 *
 * Pass 5 (50ms Visual Trust, Mobile UX & CRO Conversion): adds deterministic metadata
 * checks for cited visual-trust/CRO evidence rows -- Desktop (1920x1080) / Mobile
 * (390x844) viewport integrity, the #172554/#3B82F6/#EEF0F4 brand palette, the
 * two-domain split (AIAgentAngel.com vs AgentAngel.io), 8K asset resolution tags,
 * and <=2-click CTA conversion depth. These checks run independently of (and in
 * addition to) the existing path/symbol resolution seam.
 */

const fs = require('fs');
const path = require('path');

const PREFIXES = {
  'APP/': 'DHV CORP/Series_C/02_Production_Apps/agentangel-io/',
  'PA/': 'DHV CORP/Series_C/02_Production_Apps/',
  'SHARED/': 'DHV CORP/_Shared/',
  'AXI/': 'DHV CORP/Governance/FABLE5_RUN_2026-07-16/axirate_engine/',
  'RT/': 'DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/',
  'SCRIPTS/': 'scripts/',
  'TESTS/': 'tests/'
};

const SKIP_PLACEHOLDERS = new Set(['', '—', '-', 'n/a', 'none', 'null', 'undefined']);

// Control characters that noisy audio-to-text pipelines occasionally leak into
// cited paths/symbols (NUL, vertical tab, form feed, etc). Tabs/newlines are
// stripped separately by whitespace-collapse during fuzzy symbol matching.
const CONTROL_CHARS_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F]/g;

// Pass 5: 50ms Visual Trust, Mobile UX & CRO Conversion constants.
const BRAND_PALETTE_HEX = new Set(['#172554', '#3b82f6', '#eef0f4']);
const VALID_VIEWPORTS = new Set(['1920x1080', '390x844']);
const VALID_DOMAINS = new Set(['aiagentangel.com', 'agentangel.io']);
const REQUIRED_8K_RESOLUTION = '7680x4320';
const MAX_CTA_CLICKS = 2;

/**
 * Collapses runs of whitespace and normalizes unicode composition so that
 * EN/ES code-switched accents (composed vs decomposed) and noisy transcript
 * artifacts (extra pauses, double spaces, stray line breaks) compare equal.
 * Also strips the same stray control-character noise that noisy roadside
 * audio-to-text pipelines leak into cited symbols, matching the control-char
 * handling already applied to cited paths in resolveFilePath -- this keeps
 * the two normalization seams consistent for the same adversarial transcripts.
 *
 * @param {string} s
 * @returns {string}
 */
function normalizeForFuzzyMatch(s) {
  return String(s).normalize('NFC').replace(CONTROL_CHARS_RE, '').replace(/\s+/g, ' ').trim();
}

/**
 * Checks whether a cited symbol is present in file content, first via an
 * exact substring match, then via a fuzzy fallback that tolerates unicode
 * normalization differences and collapsed whitespace from noisy transcripts.
 *
 * @param {string} fileContent
 * @param {string} citedSymbol
 * @returns {boolean}
 */
function symbolMatches(fileContent, citedSymbol) {
  if (!citedSymbol) return false;
  if (fileContent.includes(citedSymbol)) return true;
  return normalizeForFuzzyMatch(fileContent).includes(normalizeForFuzzyMatch(citedSymbol));
}

/**
 * Resolves a cited relative or prefixed file path against candidate root directories.
 *
 * @param {string} relPath - Cited path (e.g., 'PA/voice_server.js:45' or 'APP/index.html')
 * @param {string} [baseDir=process.cwd()] - Base directory to resolve from
 * @param {string[]|null} [customRoots=null] - Optional explicit search roots
 * @returns {string|null} Full resolved file path or null if not found
 */
function resolveFilePath(relPath, baseDir = process.cwd(), customRoots = null) {
  if (typeof relPath !== 'string') {
    return null;
  }

  // Strip line/column numbers (e.g., :42, :42:10) and enclosing quotes/whitespace.
  // Normalize unicode composition and drop stray control-character noise first
  // so EN/ES code-switched accents and noisy-audio artifacts resolve consistently.
  let clean = relPath.normalize('NFC').replace(CONTROL_CHARS_RE, '').trim().replace(/^["']|["']$/g, '').replace(/:\d+(?::\d+)?.*$/, '').trim();
  if (!clean) {
    return null;
  }

  // Normalize slashes for prefix matching
  const forwardClean = clean.replace(/\\/g, '/');

  for (const [prefix, target] of Object.entries(PREFIXES)) {
    if (forwardClean.startsWith(prefix)) {
      clean = target + forwardClean.slice(prefix.length);
      break;
    }
  }

  // Normalize to OS-specific path separators
  clean = path.normalize(clean);

  // If absolute path provided
  if (path.isAbsolute(clean)) {
    try {
      return fs.existsSync(clean) ? clean : null;
    } catch {
      return null;
    }
  }

  const userProfile = process.env.USERPROFILE || 'C:\\Users\\17549';
  const roots = customRoots || [
    baseDir,
    path.resolve(baseDir, '..'),
    path.resolve(baseDir, 'DHV CORP'),
    path.resolve(userProfile, 'antigravity'),
    path.resolve(userProfile, 'worktrees/_lanes/foreman-gemini2'),
    path.resolve(userProfile, 'worktrees/_lanes/omnichannel-plan'),
    path.resolve(userProfile, 'worktrees/_landing-main'),
    path.resolve(baseDir, '../worktrees/_lanes/omnichannel-plan'),
    path.resolve(baseDir, '../worktrees/_landing-main')
  ];

  for (const root of roots) {
    if (!root) continue;
    try {
      const full = path.resolve(root, clean);
      if (fs.existsSync(full)) {
        return full;
      }
    } catch {
      // Ignore root resolution errors and continue
    }
  }

  return null;
}

/**
 * Validates Pass 5 visual-trust/CRO metadata on an evidence row: viewport,
 * brand palette, two-domain split, 8K asset resolution tag, and CTA click
 * depth. Each field is optional -- only fields present on the row are
 * checked, so rows unrelated to the visual-trust layer are unaffected.
 *
 * @param {object} row
 * @returns {Array<{type: string, detail: string}>} issues found (empty if clean)
 */
function validateVisualTrustMetadata(row) {
  const issues = [];

  if (typeof row.viewport === 'string' && row.viewport.trim()) {
    const viewport = row.viewport.trim().toLowerCase();
    if (!VALID_VIEWPORTS.has(viewport)) {
      issues.push({
        type: 'VIEWPORT_MISMATCH',
        detail: `Viewport '${row.viewport}' is not one of the required Desktop/Mobile breakpoints (1920x1080, 390x844)`
      });
    }
  }

  if (Array.isArray(row.palette) && row.palette.length) {
    const badHex = row.palette.filter(
      (hex) => typeof hex !== 'string' || !BRAND_PALETTE_HEX.has(hex.trim().toLowerCase())
    );
    if (badHex.length) {
      issues.push({
        type: 'PALETTE_MISMATCH',
        detail: `Palette value(s) [${badHex.join(', ')}] are outside the brand palette (#172554, #3B82F6, #EEF0F4)`
      });
    }
  }

  if (typeof row.domain === 'string' && row.domain.trim()) {
    const domain = row.domain.trim().toLowerCase();
    if (!VALID_DOMAINS.has(domain)) {
      issues.push({
        type: 'DOMAIN_MISMATCH',
        detail: `Domain '${row.domain}' is not part of the two-domain split (AIAgentAngel.com, AgentAngel.io)`
      });
    }
  }

  if (typeof row.assetResolution === 'string' && row.assetResolution.trim()) {
    const resolution = row.assetResolution.trim().toLowerCase();
    if (resolution !== REQUIRED_8K_RESOLUTION) {
      issues.push({
        type: 'ASSET_RESOLUTION_MISMATCH',
        detail: `Asset resolution '${row.assetResolution}' does not meet the required 8K spec (${REQUIRED_8K_RESOLUTION})`
      });
    }
  }

  if (row.ctaClicks !== undefined && row.ctaClicks !== null) {
    const clicks = Number(row.ctaClicks);
    if (!Number.isFinite(clicks) || clicks > MAX_CTA_CLICKS || clicks < 0) {
      issues.push({
        type: 'CTA_DEPTH_EXCEEDED',
        detail: `CTA conversion path of ${row.ctaClicks} click(s) exceeds the <=${MAX_CTA_CLICKS}-click requirement`
      });
    }
  }

  return issues;
}

/**
 * Verifies an array of capability evidence rows or an inventory file path.
 *
 * Supports `row.symbolAlternates` (string[]) alongside `row.symbol` to model
 * multi-turn adversarial evidence where a caller/buyer restates a cited value
 * mid-conversation (e.g. a mid-sentence digit correction) -- any one of the
 * cited symbol or its alternates being present in the target file counts as
 * verified evidence.
 *
 * Also supports Pass 5 visual-trust/CRO metadata fields (`viewport`,
 * `palette`, `domain`, `assetResolution`, `ctaClicks`) which are validated
 * independently of path/symbol resolution via validateVisualTrustMetadata.
 *
 * @param {Array|object|string} inventorySource - Array of rows, object with items/evidence, or file path string
 * @param {object} [options={}] - Options (baseDir, customRoots)
 * @returns {object} { total, verified, skipped, misses, success }
 */
function verifyEvidence(inventorySource, options = {}) {
  const baseDir = options.baseDir || process.cwd();
  const customRoots = options.customRoots || null;

  let items;
  if (Array.isArray(inventorySource)) {
    items = inventorySource;
  } else if (inventorySource && typeof inventorySource === 'object') {
    if (Array.isArray(inventorySource.items)) {
      items = inventorySource.items;
    } else if (Array.isArray(inventorySource.evidence)) {
      items = inventorySource.evidence;
    } else if (Array.isArray(inventorySource.capabilities)) {
      items = inventorySource.capabilities;
    } else {
      throw new TypeError('Inventory object must contain an items, evidence, or capabilities array');
    }
  } else if (typeof inventorySource === 'string') {
    const invPath = path.resolve(baseDir, inventorySource);
    if (!fs.existsSync(invPath)) {
      throw new Error(`Inventory file not found: ${invPath}`);
    }
    const raw = fs.readFileSync(invPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      items = parsed;
    } else if (parsed && typeof parsed === 'object') {
      items = parsed.items || parsed.evidence || parsed.capabilities;
      if (!Array.isArray(items)) {
        throw new TypeError('Parsed inventory JSON must be an array or contain items/evidence/capabilities');
      }
    } else {
      throw new TypeError('Inventory JSON must evaluate to an array or container object');
    }
  } else {
    throw new TypeError('Invalid inventorySource: must be an array, object, or file path string');
  }

  const misses = [];
  let verified = 0;
  let skipped = 0;

  for (let i = 0; i < items.length; i++) {
    const row = items[i];
    const rowIndex = i + 1;

    if (!row || typeof row !== 'object') {
      misses.push({
        index: rowIndex,
        capability: `Row ${rowIndex}`,
        type: 'INVALID_ROW',
        path: '',
        detail: `Row ${rowIndex} is not a valid object`
      });
      continue;
    }

    const capability = String(row.capability || row.name || `Row ${rowIndex}`).trim();
    const citedPath = typeof row.path === 'string' ? row.path.trim() : '';
    const citedSymbol = typeof row.symbol === 'string' ? row.symbol.trim() : '';
    const symbolAlternates = Array.isArray(row.symbolAlternates)
      ? row.symbolAlternates.filter((s) => typeof s === 'string' && s.trim().length > 0)
      : [];

    const visualTrustIssues = validateVisualTrustMetadata(row);
    if (visualTrustIssues.length) {
      for (const issue of visualTrustIssues) {
        misses.push({
          index: rowIndex,
          capability,
          type: issue.type,
          path: citedPath,
          detail: issue.detail
        });
      }
      continue;
    }

    if (!citedPath || SKIP_PLACEHOLDERS.has(citedPath.toLowerCase())) {
      skipped++;
      continue;
    }

    const resolved = resolveFilePath(citedPath, baseDir, customRoots);
    if (!resolved) {
      misses.push({
        index: rowIndex,
        capability,
        type: 'FILE_NOT_FOUND',
        path: citedPath,
        detail: `File does not exist: ${citedPath}`
      });
      continue;
    }

    try {
      const stat = fs.statSync(resolved);
      if (stat.isDirectory()) {
        if (citedSymbol || symbolAlternates.length) {
          misses.push({
            index: rowIndex,
            capability,
            type: 'SYMBOL_IN_DIRECTORY',
            path: citedPath,
            symbol: citedSymbol,
            detail: `Cannot check symbol in a directory: ${citedPath}`
          });
          continue;
        }
      } else if (stat.isFile()) {
        if (citedSymbol || symbolAlternates.length) {
          const fileContent = fs.readFileSync(resolved, 'utf8');
          const candidates = citedSymbol ? [citedSymbol, ...symbolAlternates] : symbolAlternates;
          const found = candidates.some((candidate) => symbolMatches(fileContent, candidate));
          if (!found) {
            misses.push({
              index: rowIndex,
              capability,
              type: 'SYMBOL_NOT_FOUND',
              path: citedPath,
              symbol: citedSymbol || candidates.join(' | '),
              detail: `Symbol '${citedSymbol || candidates.join(' | ')}' not found in file: ${citedPath}`
            });
            continue;
          }
        }
      }
    } catch (readErr) {
      misses.push({
        index: rowIndex,
        capability,
        type: 'FILE_UNREADABLE',
        path: citedPath,
        detail: `Error reading file ${citedPath}: ${readErr.message}`
      });
      continue;
    }

    verified++;
  }

  return {
    total: items.length,
    verified,
    skipped,
    misses,
    success: misses.length === 0
  };
}

/**
 * CLI execution handler with programmatic return support.
 *
 * @param {string[]} [argv=process.argv.slice(2)] - Arguments to run with
 * @returns {object} { exitCode, result }
 */
function runCli(argv = process.argv.slice(2)) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('Usage: node verify_evidence.js [inventoryPath] [--inventory <path>] [--base-dir <dir>] [--json]');
    return { exitCode: 0, result: null };
  }

  const isJson = argv.includes('--json');
  let inventoryPath = path.resolve(__dirname, '../docs/evidence/capability_evidence.json');
  let baseDir = process.cwd();

  const baseDirIdx = argv.indexOf('--base-dir');
  if (baseDirIdx !== -1 && argv[baseDirIdx + 1]) {
    baseDir = path.resolve(argv[baseDirIdx + 1]);
  }

  if (argv.length > 0 && !argv[0].startsWith('--')) {
    inventoryPath = path.resolve(argv[0]);
  } else {
    const invIdx = argv.indexOf('--inventory');
    if (invIdx !== -1 && argv[invIdx + 1]) {
      inventoryPath = path.resolve(argv[invIdx + 1]);
    }
  }

  try {
    const result = verifyEvidence(inventoryPath, { baseDir });

    if (isJson) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      if (result.misses.length > 0) {
        console.error(`Verification FAILED with ${result.misses.length} misses:`);
        for (const m of result.misses) {
          console.error(`  [MISS] Row ${m.index} (${m.capability}): ${m.detail}`);
        }
      } else {
        console.log(`[VERIFY-EVIDENCE] Verified ${result.verified} cited items (${result.skipped} skipped without paths) out of ${result.total} total capabilities.`);
      }
      console.log(`total=${result.total} verified=${result.verified} skipped=${result.skipped} misses=${result.misses.length}`);
    }

    const exitCode = result.misses.length > 0 ? 1 : 0;
    if (require.main === module) {
      process.exit(exitCode);
    }
    return { exitCode, result };
  } catch (err) {
    if (isJson) {
      console.log(JSON.stringify({ error: err.message, total: 0, verified: 0, skipped: 0, misses: 1 }, null, 2));
    } else {
      console.error(`[VERIFY-EVIDENCE] Fatal error: ${err.message}`);
      console.log('total=0 verified=0 skipped=0 misses=1');
    }
    if (require.main === module) {
      process.exit(1);
    }
    return { exitCode: 1, error: err };
  }
}

if (require.main === module) {
  runCli();
}

module.exports = {
  verifyEvidence,
  resolveFilePath,
  runCli,
  symbolMatches,
  normalizeForFuzzyMatch,
  validateVisualTrustMetadata,
  PREFIXES,
  SKIP_PLACEHOLDERS,
  BRAND_PALETTE_HEX,
  VALID_VIEWPORTS,
  VALID_DOMAINS,
  REQUIRED_8K_RESOLUTION,
  MAX_CTA_CLICKS
};
