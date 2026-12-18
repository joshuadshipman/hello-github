'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { createPromptRegistry } = require('../../src/agent/prompt_registry');

const PROMPTS_DIR = path.resolve(__dirname, '../../prompts');
const SYSTEM_STRINGS_DIR = path.join(PROMPTS_DIR, 'system_strings');
const EN_PATH = path.join(SYSTEM_STRINGS_DIR, 'v1.en.md');
const ES_PATH = path.join(SYSTEM_STRINGS_DIR, 'v1.es.md');
const MANIFEST_PATH = path.join(SYSTEM_STRINGS_DIR, 'manifest.json');

function sha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

/**
 * Parses markdown file with "## <key_name>" sections into an ordered map of key -> value.
 * @param {string} rawContent
 * @returns {Array<{ key: string, value: string }>}
 */
function parseKeyedMarkdown(rawContent) {
  const entries = [];
  const regex = /^##\s+([^\r\n]+)\r?\n([\s\S]*?)(?=(?:^##\s+)|$)/gm;
  let match;
  while ((match = regex.exec(rawContent)) !== null) {
    const key = match[1].trim();
    const value = match[2].trim();
    entries.push({ key, value });
  }
  return entries;
}

test('system_strings markdown files parse to exactly 20 keys with identical order', () => {
  const enRaw = fs.readFileSync(EN_PATH, 'utf8');
  const esRaw = fs.readFileSync(ES_PATH, 'utf8');

  const enEntries = parseKeyedMarkdown(enRaw);
  const esEntries = parseKeyedMarkdown(esRaw);

  assert.equal(enEntries.length, 20, 'English file must have exactly 20 keys');
  assert.equal(esEntries.length, 20, 'Spanish file must have exactly 20 keys');

  for (let i = 0; i < 20; i++) {
    assert.equal(
      esEntries[i].key,
      enEntries[i].key,
      `Key index ${i} must match identically between English (${enEntries[i].key}) and Spanish (${esEntries[i].key})`
    );
  }
});

test('every Spanish system string is non-empty and differs from its English counterpart', () => {
  const enRaw = fs.readFileSync(EN_PATH, 'utf8');
  const esRaw = fs.readFileSync(ES_PATH, 'utf8');

  const enEntries = parseKeyedMarkdown(enRaw);
  const esEntries = parseKeyedMarkdown(esRaw);

  const enMap = new Map(enEntries.map((e) => [e.key, e.value]));
  const esMap = new Map(esEntries.map((e) => [e.key, e.value]));

  for (const [key, esVal] of esMap.entries()) {
    const enVal = enMap.get(key);
    assert.ok(esVal.length > 0, `Spanish value for key '${key}' must not be empty`);
    assert.notEqual(
      esVal,
      enVal,
      `Spanish value for key '${key}' must differ from English counterpart`
    );
  }
});

test('fallback.no_adjusting in English equals exact required legal intake disclaimer sentence', () => {
  const enRaw = fs.readFileSync(EN_PATH, 'utf8');
  const enEntries = parseKeyedMarkdown(enRaw);
  const entry = enEntries.find((e) => e.key === 'fallback.no_adjusting');

  assert.ok(entry, 'fallback.no_adjusting key must exist');
  assert.equal(
    entry.value,
    'I am an intake assistant. A licensed adjuster will review your policy and contact you.',
    'fallback.no_adjusting must match the required statutory clerical sentence exactly'
  );
});

test('prompt registry loads both English and Spanish system_strings with verified hashes', () => {
  const reg = createPromptRegistry({ dir: PROMPTS_DIR });

  const enPrompt = reg.get('system_strings', 1, 'en');
  assert.equal(enPrompt.prompt_id, 'system_strings');
  assert.equal(enPrompt.version, 1);
  assert.equal(enPrompt.locale, 'en');
  assert.equal(enPrompt.status, 'PUBLISHED');

  const esPrompt = reg.get('system_strings', 1, 'es');
  assert.equal(esPrompt.prompt_id, 'system_strings');
  assert.equal(esPrompt.version, 1);
  assert.equal(esPrompt.locale, 'es');
  assert.equal(esPrompt.status, 'PUBLISHED');

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const enManifest = manifest.versions.find((v) => v.locale === 'en' && v.version === 1);
  const esManifest = manifest.versions.find((v) => v.locale === 'es' && v.version === 1);

  assert.ok(enManifest, 'English manifest entry must exist');
  assert.ok(esManifest, 'Spanish manifest entry must exist');

  assert.equal(enPrompt.content_sha256, enManifest.content_sha256);
  assert.equal(esPrompt.content_sha256, esManifest.content_sha256);

  const validation = reg.validateManifest('system_strings');
  assert.equal(validation.valid, true, 'Manifest validation must pass');
  assert.equal(validation.versions.length, 2, 'Manifest must contain 2 versions');
});

test('system_strings catalog covers all required domain categories', () => {
  const enRaw = fs.readFileSync(EN_PATH, 'utf8');
  const enEntries = parseKeyedMarkdown(enRaw);
  const keys = new Set(enEntries.map((e) => e.key));

  const requiredPrefixes = [
    'disclosure.',
    'sms.',
    'verification.',
    'fallback.',
    'transfer.',
    'apology.',
    'callback.',
    'emergency.'
  ];

  for (const prefix of requiredPrefixes) {
    const hasCategory = Array.from(keys).some((k) => k.startsWith(prefix));
    assert.ok(hasCategory, `Missing required string category prefix: ${prefix}`);
  }

  assert.ok(keys.has('emergency.call_911'), 'Must include 911 emergency string');
  assert.ok(keys.has('apology.unknown_number'), 'Must include unknown-number apology');
});
