'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createPromptRegistry } = require('../../src/agent/prompt_registry');
const { OmniError } = require('../../src/contracts/errors');
const { validateTradesPrompt } = require('../../scripts/trades_prompt_gate');

const PROMPTS_DIR = path.resolve(__dirname, '../../prompts');

test('trades prompt manifest loads and validates SHA-256 for English and Spanish', () => {
  const gateResult = validateTradesPrompt();
  assert.equal(gateResult.valid, true);
  assert.equal(gateResult.results.length, 2);

  const reg = createPromptRegistry({ dir: PROMPTS_DIR });
  const validation = reg.validateManifest('trades_intake');
  assert.equal(validation.valid, true);
  assert.equal(validation.versions.length, 2);
});

test('latestPublished en prompt contains clerical intake, AI disclosure, and TX Ins Code 4101 compliance', () => {
  const reg = createPromptRegistry({ dir: PROMPTS_DIR });
  const prompt = reg.latestPublished('trades_intake', 'en');
  assert.equal(prompt.prompt_id, 'trades_intake');
  assert.equal(prompt.version, 1);
  assert.equal(prompt.locale, 'en');
  assert.equal(prompt.status, 'PUBLISHED');

  assert.ok(prompt.text.includes('automated AI intake assistant'), 'AI disclosure must be present');
  assert.ok(prompt.text.includes('Texas Insurance Code §4101'), 'Texas Insurance Code §4101 must be cited');
  assert.ok(prompt.text.includes('clerical intake conduit'), 'Clerical intake classification must be stated');
  assert.ok(prompt.text.includes('I am an intake assistant. A licensed adjuster will review your policy and contact you.'), 'Adjuster review disclaimer required');
  assert.ok(prompt.text.includes('EMERGENCY'), 'Emergency triage guidance required');
});

test('latestPublished es prompt contains Spanish clerical intake, AI disclosure, and no-coverage terms', () => {
  const reg = createPromptRegistry({ dir: PROMPTS_DIR });
  const prompt = reg.latestPublished('trades_intake', 'es');
  assert.equal(prompt.prompt_id, 'trades_intake');
  assert.equal(prompt.version, 1);
  assert.equal(prompt.locale, 'es');
  assert.equal(prompt.status, 'PUBLISHED');

  assert.ok(prompt.text.includes('inteligencia artificial'), 'Spanish AI disclosure must be present');
  assert.ok(prompt.text.includes('Código de Seguros de Texas §4101'), 'Spanish §4101 compliance must be present');
  assert.ok(prompt.text.includes('Soy un asistente de admisión. Un ajustador con licencia o gerente de servicio revisará su póliza y se comunicará con usted.'), 'Spanish adjuster disclaimer required');
  assert.ok(prompt.text.includes('EMERGENCIA'), 'Spanish emergency triage guidance required');
});

test('detects SHA-256 mismatch and throws VALIDATION_FAILED with SHA_MISMATCH', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trades_prompt_test_'));
  try {
    const tempTrades = path.join(tempDir, 'trades_intake');
    fs.mkdirSync(tempTrades, { recursive: true });

    // Copy manifest and English prompt
    const srcTrades = path.join(PROMPTS_DIR, 'trades_intake');
    fs.copyFileSync(path.join(srcTrades, 'manifest.json'), path.join(tempTrades, 'manifest.json'));
    fs.copyFileSync(path.join(srcTrades, 'v1.es.md'), path.join(tempTrades, 'v1.es.md'));

    // Corrupt the English prompt by appending extra character
    const origEn = fs.readFileSync(path.join(srcTrades, 'v1.en.md'), 'utf8');
    fs.writeFileSync(path.join(tempTrades, 'v1.en.md'), origEn + '\nCORRUPTED CONTENT');

    const reg = createPromptRegistry({ dir: tempDir });
    assert.throws(
      () => reg.get('trades_intake', 1, 'en'),
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, 'VALIDATION_FAILED');
        assert.equal(err.details?.reason, 'SHA_MISMATCH');
        return true;
      }
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('missing locale returns NOT_FOUND with LOCALE_MISSING (no silent English fallback)', () => {
  const reg = createPromptRegistry({ dir: PROMPTS_DIR });
  assert.throws(
    () => reg.get('trades_intake', 1, 'fr'),
    (err) => {
      assert.ok(err instanceof OmniError);
      assert.equal(err.code, 'NOT_FOUND');
      assert.equal(err.details?.reason, 'LOCALE_MISSING');
      return true;
    }
  );

  assert.throws(
    () => reg.latestPublished('trades_intake', 'de'),
    (err) => {
      assert.ok(err instanceof OmniError);
      assert.equal(err.code, 'NOT_FOUND');
      assert.equal(err.details?.reason, 'LOCALE_MISSING');
      return true;
    }
  );
});

test('list() returns all published prompt entries matching schema', () => {
  const reg = createPromptRegistry({ dir: PROMPTS_DIR });
  const entries = reg.list();
  const tradesEntries = entries.filter((e) => e.prompt_id === 'trades_intake');
  assert.equal(tradesEntries.length, 2);

  for (const entry of tradesEntries) {
    assert.equal(entry.prompt_id, 'trades_intake');
    assert.equal(entry.version, 1);
    assert.equal(entry.status, 'PUBLISHED');
    assert.match(entry.content_sha256, /^[a-f0-9]{64}$/);
    assert.ok(['en', 'es'].includes(entry.locale));
  }
});
