'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const { createPromptRegistry } = require('../../src/agent/prompt_registry');
const { OmniError } = require('../../src/contracts/errors');
const { assertValid } = require('../../src/contracts/validate');

const PROMPTS_DIR = path.resolve(__dirname, '../../prompts');

test('system_guardrails manifest loads and validates SHA-256 for English and Spanish', () => {
  const reg = createPromptRegistry({ dir: PROMPTS_DIR });
  const validation = reg.validateManifest('system_guardrails');
  assert.equal(validation.valid, true);
  assert.equal(validation.versions.length, 2);
});

test('latestPublished en prompt contains clerical intake and adjuster review disclaimer', () => {
  const reg = createPromptRegistry({ dir: PROMPTS_DIR });
  const prompt = reg.latestPublished('system_guardrails', 'en');
  assert.equal(prompt.prompt_id, 'system_guardrails');
  assert.equal(prompt.version, 1);
  assert.equal(prompt.locale, 'en');
  assert.equal(prompt.status, 'PUBLISHED');

  assert.ok(
    prompt.text.includes('I am an intake assistant. A licensed adjuster will review your policy and contact you.'),
    'Must contain exact licensed adjuster review sentence'
  );
  assert.ok(
    prompt.text.includes('automated administrative intake assistant'),
    'Must state administrative intake role'
  );
});

test('latestPublished es prompt starts with BARRERAS LEGALES and contains ajustador con licencia', () => {
  const reg = createPromptRegistry({ dir: PROMPTS_DIR });
  const prompt = reg.latestPublished('system_guardrails', 'es');
  assert.equal(prompt.prompt_id, 'system_guardrails');
  assert.equal(prompt.version, 1);
  assert.equal(prompt.locale, 'es');
  assert.equal(prompt.status, 'PUBLISHED');

  assert.ok(
    prompt.text.startsWith('BARRERAS LEGALES'),
    'Spanish prompt must start with BARRERAS LEGALES'
  );
  assert.ok(
    prompt.text.includes('ajustador con licencia'),
    'Spanish prompt must contain ajustador con licencia'
  );
});

test('changing one character of a prompt file makes get() throw VALIDATION_FAILED with SHA_MISMATCH', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'guardrails_test_'));
  try {
    const tempGuardrails = path.join(tempDir, 'system_guardrails');
    fs.mkdirSync(tempGuardrails, { recursive: true });

    const srcGuardrails = path.join(PROMPTS_DIR, 'system_guardrails');
    fs.copyFileSync(path.join(srcGuardrails, 'manifest.json'), path.join(tempGuardrails, 'manifest.json'));
    fs.copyFileSync(path.join(srcGuardrails, 'v1.es.md'), path.join(tempGuardrails, 'v1.es.md'));

    // Corrupt the English prompt by adding an extra character
    const origEn = fs.readFileSync(path.join(srcGuardrails, 'v1.en.md'), 'utf8');
    fs.writeFileSync(path.join(tempGuardrails, 'v1.en.md'), origEn + 'X');

    const reg = createPromptRegistry({ dir: tempDir });
    assert.throws(
      () => reg.get('system_guardrails', 1, 'en'),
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

test('prompt with only en returns NOT_FOUND / LOCALE_MISSING for es in direct get(), never silent English fallback', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'en_only_prompt_'));
  try {
    const promptPath = path.join(tempDir, 'en_only');
    fs.mkdirSync(promptPath, { recursive: true });

    const text = 'Hello English Only';
    const sha = require('crypto').createHash('sha256').update(text, 'utf8').digest('hex');
    fs.writeFileSync(path.join(promptPath, 'v1.en.md'), text);
    fs.writeFileSync(
      path.join(promptPath, 'manifest.json'),
      JSON.stringify({
        prompt_id: 'en_only',
        versions: [
          {
            prompt_id: 'en_only',
            version: 1,
            content_sha256: sha,
            locale: 'en',
            created_at: '2026-10-02T12:00:00.000Z',
            status: 'PUBLISHED'
          }
        ]
      })
    );

    const reg = createPromptRegistry({ dir: tempDir });

    // get('en_only', 1, 'en') succeeds
    const enPrompt = reg.get('en_only', 1, 'en');
    assert.equal(enPrompt.text, 'Hello English Only');

    // get('en_only', 1, 'es') must throw NOT_FOUND with LOCALE_MISSING
    assert.throws(
      () => reg.get('en_only', 1, 'es'),
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, 'NOT_FOUND');
        assert.equal(err.details?.reason, 'LOCALE_MISSING');
        return true;
      }
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('list() returns entries valid against prompt_version schema', () => {
  const reg = createPromptRegistry({ dir: PROMPTS_DIR });
  const entries = reg.list();
  const guardrailsEntries = entries.filter((e) => e.prompt_id === 'system_guardrails');
  assert.equal(guardrailsEntries.length, 2);

  for (const entry of guardrailsEntries) {
    assertValid('prompt_version', entry);
    assert.equal(entry.prompt_id, 'system_guardrails');
    assert.equal(entry.version, 1);
    assert.equal(entry.status, 'PUBLISHED');
    assert.match(entry.content_sha256, /^[a-f0-9]{64}$/);
    assert.ok(['en', 'es'].includes(entry.locale));
  }
});

test('register() and listVersions() manage versioned templates in memory', () => {
  const reg = createPromptRegistry();
  const entry = reg.register('customer_notice', 1, 'en', 'Dear {{customer_name}}, your claim {{claim_id}} is received.');
  assert.equal(entry.key, 'customer_notice');
  assert.equal(entry.version, 1);
  assert.equal(entry.locale, 'en');
  assert.equal(Object.isFrozen(entry), true);

  reg.register('customer_notice', 2, 'en', 'Updated: Hello {{customer_name}}, claim {{claim_id}} status: {{status}}');

  const versions = reg.listVersions('customer_notice');
  assert.deepEqual(versions, [1, 2]);
});

test('render() performs interpolation of {{var}} placeholders', () => {
  const reg = createPromptRegistry();
  reg.register('welcome', 1, 'en', 'Welcome {{name}}! Your appointment at {{clinic}} is confirmed.');

  const res = reg.render('welcome', 'en', 1, {
    name: 'Sarah Connor',
    clinic: 'Austin Central Care'
  });

  assert.equal(res.text, 'Welcome Sarah Connor! Your appointment at Austin Central Care is confirmed.');
  assert.equal(res.rendered_version, 1);
  assert.equal(res.locale_used, 'en');
  assert.equal(Object.isFrozen(res), true);
});

test('render() throws VALIDATION_FAILED naming missing_vars when required var is omitted', () => {
  const reg = createPromptRegistry();
  reg.register('order_status', 1, 'en', 'Order {{order_id}} for {{customer_name}} total: {{amount}}');

  assert.throws(
    () => {
      reg.render('order_status', 'en', 1, { customer_name: 'Bob' });
    },
    (err) => {
      assert.ok(err instanceof OmniError);
      assert.equal(err.code, 'VALIDATION_FAILED');
      assert.ok(Array.isArray(err.details?.missing_vars));
      assert.deepEqual(err.details.missing_vars.sort(), ['amount', 'order_id']);
      return true;
    }
  );
});

test('requesting locale es for a template that only has en falls back to en and returns rendered_version', () => {
  const reg = createPromptRegistry();
  reg.register('dispatch_alert', 1, 'en', 'Dispatching technician to {{address}} for {{job_type}}.');

  const res = reg.render('dispatch_alert', 'es', 1, {
    address: '400 Congress Ave',
    job_type: 'Plumbing Emergency'
  });

  assert.equal(res.locale_used, 'en');
  assert.equal(res.rendered_version, 1);
  assert.equal(res.text, 'Dispatching technician to 400 Congress Ave for Plumbing Emergency.');
});

test('two concurrent renders with different vars return their respective interpolations without mutating template', async () => {
  const reg = createPromptRegistry();
  reg.register('concurrent_test', 1, 'en', 'ID: {{id}}, User: {{user}}, Tier: {{tier}}');

  const p1 = Promise.resolve().then(() =>
    reg.render('concurrent_test', 'en', 1, { id: 'A-101', user: 'Agent Alice', tier: 'PRO' })
  );
  const p2 = Promise.resolve().then(() =>
    reg.render('concurrent_test', 'en', 1, { id: 'B-202', user: 'Agent Bob', tier: 'ENTERPRISE' })
  );

  const [res1, res2] = await Promise.all([p1, p2]);

  assert.equal(res1.text, 'ID: A-101, User: Agent Alice, Tier: PRO');
  assert.equal(res2.text, 'ID: B-202, User: Agent Bob, Tier: ENTERPRISE');

  // Verify stored template remains pristine
  const direct = reg.get('concurrent_test', 1, 'en');
  assert.equal(direct.text, 'ID: {{id}}, User: {{user}}, Tier: {{tier}}');
});

test('prompt_registry contains zero occurrences of process.env and console.*', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '../../src/agent/prompt_registry.js'), 'utf8');
  assert.equal(src.includes('process.env'), false);
  assert.equal(/console\s*\.\s*(log|error|warn|info|debug)/.test(src), false);
});
