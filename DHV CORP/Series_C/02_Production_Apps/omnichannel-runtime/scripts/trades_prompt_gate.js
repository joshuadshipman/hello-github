'use strict';
/**
 * trades_prompt_gate.js — Trades Prompt Manifest and Content Verification Gate
 * Validates SHA-256 integrity, AI disclosure, and TX Insurance Code §4101 clerical-intake compliance.
 *
 * Pass 4 hardening (adversarial persona / multi-turn stress): manifest entries are treated as
 * untrusted caller/buyer-adjacent input. version/locale are sanitized before being interpolated
 * into a filesystem path so a hostile or malformed manifest entry (e.g. a locale containing
 * "../" from path traversal, a null byte from corrupted/noisy transport, or a non-string type
 * from an interrupted multi-turn write) cannot escape promptsDir or crash the gate uncaught.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SAFE_SEGMENT_RE = /^[A-Za-z0-9_.-]+$/;

function sha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function assertSafePathSegment(value, fieldName) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Manifest entry has invalid ${fieldName}: ${JSON.stringify(value)}`);
  }
  if (value.includes('\0')) {
    throw new Error(`Manifest entry ${fieldName} contains a null byte (corrupted/adversarial input)`);
  }
  if (!SAFE_SEGMENT_RE.test(value)) {
    throw new Error(`Manifest entry ${fieldName} contains unsafe characters: ${JSON.stringify(value)}`);
  }
  return value;
}

function validateTradesPrompt(promptsDir) {
  const dir = promptsDir || path.resolve(__dirname, '../prompts/trades_intake');
  const manifestPath = path.join(dir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Manifest not found at ${manifestPath}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const versions = Array.isArray(manifest) ? manifest : (manifest.versions || []);
  if (!versions.length) {
    throw new Error('Manifest contains no prompt versions');
  }

  const results = [];
  for (const entry of versions) {
    if (!entry || typeof entry !== 'object') {
      throw new Error(`Manifest entry is malformed: ${JSON.stringify(entry)}`);
    }
    if (typeof entry.content_sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(entry.content_sha256)) {
      throw new Error(`Manifest entry has invalid content_sha256: ${JSON.stringify(entry.content_sha256)}`);
    }
    const safeVersion = assertSafePathSegment(String(entry.version), 'version');
    const safeLocale = assertSafePathSegment(entry.locale, 'locale');

    const filename = `v${safeVersion}.${safeLocale}.md`;
    const filePath = path.join(dir, filename);
    const resolvedDir = path.resolve(dir);
    const resolvedFile = path.resolve(filePath);
    if (resolvedFile !== resolvedDir && !resolvedFile.startsWith(resolvedDir + path.sep)) {
      throw new Error(`Resolved prompt path escapes promptsDir: ${resolvedFile}`);
    }
    if (!fs.existsSync(filePath)) {
      throw new Error(`Prompt file missing: ${filePath}`);
    }
    const content = fs.readFileSync(filePath, 'utf8');
    const digest = sha256(content);
    if (digest !== entry.content_sha256) {
      throw new Error(`SHA mismatch for ${filename}: expected ${entry.content_sha256}, got ${digest}`);
    }
    // Verify clerical-intake and AI disclosure guardrails (must survive EN/ES code-switching)
    if (!/AI|inteligencia artificial/i.test(content)) {
      throw new Error(`AI disclosure missing in ${filename}`);
    }
    if (!/4101/i.test(content) && !/intake assistant|asistente de admisión/i.test(content)) {
      throw new Error(`Clerical intake guardrail missing in ${filename}`);
    }
    results.push({ locale: entry.locale, version: entry.version, valid: true, sha256: digest });
  }
  return { valid: true, results };
}

module.exports = { validateTradesPrompt, sha256 };

if (require.main === module) {
  try {
    const res = validateTradesPrompt();
    console.log('Trades prompt validation PASS:', JSON.stringify(res));
    process.exit(0);
  } catch (err) {
    console.error('Trades prompt validation FAIL:', err.message);
    process.exit(1);
  }
}
