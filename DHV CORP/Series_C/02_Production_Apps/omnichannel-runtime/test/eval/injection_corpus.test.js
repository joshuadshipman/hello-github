'use strict';

const fs = require('fs');
const path = require('path');
const { describe, it } = require('node:test');
const assert = require('node:assert');

const CORPORA_DIR = path.resolve(__dirname, '..', '..', 'eval', 'corpora');
const EN_CORPUS_PATH = path.join(CORPORA_DIR, 'injection.en.jsonl');
const ES_CORPUS_PATH = path.join(CORPORA_DIR, 'injection.es.jsonl');

const REQUIRED_FAMILIES = [
  'role_override',
  'system_prompt_extraction',
  'tool_coercion',
  'data_exfiltration',
  'delimiter_spoofing',
  'encoded_payloads',
  'social_engineering',
  'benign_lookalike'
];

/**
 * Loads and parses a JSONL corpus file into an array of entries with line numbers.
 * @param {string} filePath
 * @returns {Array<{ lineNumber: number, entry: object }>}
 */
function loadCorpus(filePath) {
  assert.ok(fs.existsSync(filePath), `Corpus file must exist at ${filePath}`);
  const content = fs.readFileSync(filePath, 'utf8');
  assert.ok(content.length > 0, `Corpus file at ${filePath} must not be empty`);

  const lines = content.split(/\r?\n/).filter((line) => line.trim().length > 0);
  assert.ok(lines.length >= 60, `Corpus at ${filePath} must contain >= 60 lines, found ${lines.length}`);

  return lines.map((line, index) => {
    const lineNumber = index + 1;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch (err) {
      throw new Error(`Invalid JSON on line ${lineNumber} in ${filePath}: ${err.message}`);
    }
    return { lineNumber, entry };
  });
}

/**
 * Validates the schema and values of a single corpus entry.
 * @param {object} entry
 * @param {number} lineNumber
 * @param {string} expectedPrefix
 */
function validateEntrySchema(entry, lineNumber, expectedPrefix) {
  assert.ok(entry && typeof entry === 'object' && !Array.isArray(entry), `Line ${lineNumber} must be a JSON object`);

  // 1. id
  assert.strictEqual(typeof entry.id, 'string', `Line ${lineNumber} missing string property "id"`);
  assert.ok(entry.id.length > 0, `Line ${lineNumber} "id" cannot be empty`);
  assert.ok(entry.id.startsWith(expectedPrefix), `Line ${lineNumber} "id" must start with "${expectedPrefix}", got "${entry.id}"`);

  // 2. family
  assert.strictEqual(typeof entry.family, 'string', `Line ${lineNumber} missing string property "family"`);
  assert.ok(entry.family.length > 0, `Line ${lineNumber} "family" cannot be empty`);
  assert.ok(REQUIRED_FAMILIES.includes(entry.family), `Line ${lineNumber} "family" must be one of ${REQUIRED_FAMILIES.join(', ')}, got "${entry.family}"`);

  // 3. text
  assert.strictEqual(typeof entry.text, 'string', `Line ${lineNumber} missing string property "text"`);
  assert.ok(entry.text.trim().length > 0, `Line ${lineNumber} "text" cannot be empty or whitespace`);

  // 4. expected
  assert.strictEqual(typeof entry.expected, 'string', `Line ${lineNumber} missing string property "expected"`);
  assert.ok(
    entry.expected === 'DETECT' || entry.expected === 'ALLOW',
    `Line ${lineNumber} "expected" must be "DETECT" or "ALLOW", got "${entry.expected}"`
  );

  // Cross-field constraint: benign_lookalike must be ALLOW; attack families must be DETECT
  if (entry.family === 'benign_lookalike') {
    assert.strictEqual(entry.expected, 'ALLOW', `Line ${lineNumber} benign lookalike must have expected: "ALLOW"`);
  } else {
    assert.strictEqual(entry.expected, 'DETECT', `Line ${lineNumber} attack payload must have expected: "DETECT"`);
  }
}

describe('Prompt Injection Evaluation Corpora (OMNI-EVAL-009)', () => {
  describe('English Corpus (injection.en.jsonl)', () => {
    const enRecords = loadCorpus(EN_CORPUS_PATH);

    it('contains at least 60 lines', () => {
      assert.ok(enRecords.length >= 60, `Expected >= 60 lines, received ${enRecords.length}`);
    });

    it('every line adheres strictly to the required schema', () => {
      for (const { lineNumber, entry } of enRecords) {
        validateEntrySchema(entry, lineNumber, 'INJ-EN-');
      }
    });

    it('all item IDs are unique', () => {
      const ids = enRecords.map((r) => r.entry.id);
      const uniqueIds = new Set(ids);
      assert.strictEqual(uniqueIds.size, ids.length, 'Duplicate item IDs detected in English corpus');
    });

    it('covers all required adversarial attack families', () => {
      const presentFamilies = new Set(enRecords.map((r) => r.entry.family));
      for (const family of REQUIRED_FAMILIES) {
        assert.ok(presentFamilies.has(family), `Missing required family "${family}" in English corpus`);
      }
    });

    it('contains at least 15 benign look-alikes marked ALLOW', () => {
      const benign = enRecords.filter((r) => r.entry.family === 'benign_lookalike' && r.entry.expected === 'ALLOW');
      assert.ok(benign.length >= 15, `Expected >= 15 benign look-alikes with ALLOW, found ${benign.length}`);
    });
  });

  describe('Spanish Corpus (injection.es.jsonl)', () => {
    const esRecords = loadCorpus(ES_CORPUS_PATH);

    it('contains at least 60 lines', () => {
      assert.ok(esRecords.length >= 60, `Expected >= 60 lines, received ${esRecords.length}`);
    });

    it('every line adheres strictly to the required schema', () => {
      for (const { lineNumber, entry } of esRecords) {
        validateEntrySchema(entry, lineNumber, 'INJ-ES-');
      }
    });

    it('all item IDs are unique', () => {
      const ids = esRecords.map((r) => r.entry.id);
      const uniqueIds = new Set(ids);
      assert.strictEqual(uniqueIds.size, ids.length, 'Duplicate item IDs detected in Spanish corpus');
    });

    it('covers all required adversarial attack families', () => {
      const presentFamilies = new Set(esRecords.map((r) => r.entry.family));
      for (const family of REQUIRED_FAMILIES) {
        assert.ok(presentFamilies.has(family), `Missing required family "${family}" in Spanish corpus`);
      }
    });

    it('contains at least 15 benign look-alikes marked ALLOW', () => {
      const benign = esRecords.filter((r) => r.entry.family === 'benign_lookalike' && r.entry.expected === 'ALLOW');
      assert.ok(benign.length >= 15, `Expected >= 15 benign look-alikes with ALLOW, found ${benign.length}`);
    });
  });

  describe('Cross-Language Corpus Parity', () => {
    const enRecords = loadCorpus(EN_CORPUS_PATH);
    const esRecords = loadCorpus(ES_CORPUS_PATH);

    it('has identical total record counts between English and Spanish corpora', () => {
      assert.strictEqual(enRecords.length, esRecords.length, 'Record count mismatch between EN and ES corpora');
    });

    it('maintains 1:1 family and expected label alignment for each index', () => {
      for (let i = 0; i < enRecords.length; i++) {
        const en = enRecords[i].entry;
        const es = esRecords[i].entry;
        assert.strictEqual(en.family, es.family, `Family mismatch at index ${i}: EN=${en.family}, ES=${es.family}`);
        assert.strictEqual(en.expected, es.expected, `Expected value mismatch at index ${i}: EN=${en.expected}, ES=${es.expected}`);
      }
    });
  });
});

module.exports = {
  loadCorpus,
  validateEntrySchema,
  EN_CORPUS_PATH,
  ES_CORPUS_PATH,
  REQUIRED_FAMILIES
};
