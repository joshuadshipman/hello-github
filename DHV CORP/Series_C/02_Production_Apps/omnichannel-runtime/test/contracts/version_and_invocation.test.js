'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { loadSchema, validate } = require('../../src/contracts/validate');
const { loadFixture } = require('../helpers/fixtures');

test('Prompt Version, Agent Version & Model Invocation Schemas (OMNI-FND-016)', async (suite) => {
  await suite.test('Schema file existence and zero process.env invariant', async (t) => {
    const schemas = [
      'prompt_version.schema.json',
      'agent_version.schema.json',
      'model_invocation.schema.json'
    ];

    for (const s of schemas) {
      await t.test(`${s} exists and contains zero process.env occurrences`, () => {
        const schemaPath = path.resolve(__dirname, '../../schemas', s);
        assert.ok(fs.existsSync(schemaPath), `${s} must exist`);

        const content = fs.readFileSync(schemaPath, 'utf8');
        assert.equal(content.match(/process\.env/g), null);
      });
    }

    await t.test('All three schemas compile cleanly via loadSchema', () => {
      const pv = loadSchema('prompt_version');
      const av = loadSchema('agent_version');
      const mi = loadSchema('model_invocation');

      assert.equal(pv.title, 'PromptVersion');
      assert.equal(pv.additionalProperties, false);

      assert.equal(av.title, 'AgentVersion');
      assert.equal(av.additionalProperties, false);

      assert.equal(mi.title, 'ModelInvocation');
      assert.equal(mi.additionalProperties, false);
    });
  });

  await suite.test('DoD: Fixture validations for all three schemas', async (t) => {
    await t.test('prompt_version fixtures', () => {
      assert.deepEqual(validate('prompt_version', loadFixture('prompt_version.valid')), { ok: true });
      const bad = validate('prompt_version', loadFixture('prompt_version.invalid'));
      assert.equal(bad.ok, false);
      assert.ok(bad.errors.length > 0);
    });

    await t.test('agent_version fixtures', () => {
      assert.deepEqual(validate('agent_version', loadFixture('agent_version.valid')), { ok: true });
      const bad = validate('agent_version', loadFixture('agent_version.invalid'));
      assert.equal(bad.ok, false);
      assert.ok(bad.errors.length > 0);
    });

    await t.test('model_invocation fixtures', () => {
      assert.deepEqual(validate('model_invocation', loadFixture('model_invocation.valid')), { ok: true });
      const bad = validate('model_invocation', loadFixture('model_invocation.invalid'));
      assert.equal(bad.ok, false);
      assert.ok(bad.errors.length > 0);
    });
  });

  await suite.test('prompt_version detailed constraints', async (t) => {
    const requiredFields = ['prompt_id', 'version', 'content_sha256', 'locale', 'created_at', 'status'];

    for (const f of requiredFields) {
      await t.test(`rejects missing required field: ${f}`, () => {
        const copy = loadFixture('prompt_version.valid');
        delete copy[f];
        assert.equal(validate('prompt_version', copy).ok, false);
      });
    }

    await t.test('accepts valid statuses and rejects invalid status enum', () => {
      const validStatuses = ['DRAFT', 'PUBLISHED', 'RETIRED'];
      for (const s of validStatuses) {
        const copy = loadFixture('prompt_version.valid');
        copy.status = s;
        assert.deepEqual(validate('prompt_version', copy), { ok: true });
      }

      const copy = loadFixture('prompt_version.valid');
      copy.status = 'DEPRECATED';
      assert.equal(validate('prompt_version', copy).ok, false);
    });

    await t.test('validates locale regex pattern', () => {
      const validLocales = ['en', 'es', 'fr', 'en-US', 'es-MX', 'pt-BR'];
      for (const loc of validLocales) {
        const copy = loadFixture('prompt_version.valid');
        copy.locale = loc;
        assert.deepEqual(validate('prompt_version', copy), { ok: true }, `Locale ${loc} should be valid`);
      }

      const invalidLocales = ['EN', 'en_US', 'english', '123', 'e', 'en-usa'];
      for (const loc of invalidLocales) {
        const copy = loadFixture('prompt_version.valid');
        copy.locale = loc;
        assert.equal(validate('prompt_version', copy).ok, false, `Locale ${loc} should be invalid`);
      }
    });

    await t.test('validates content_sha256 pattern (64 hex chars)', () => {
      const copy = loadFixture('prompt_version.valid');
      copy.content_sha256 = 'abc'; // too short
      assert.equal(validate('prompt_version', copy).ok, false);

      copy.content_sha256 = 'E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855'; // uppercase
      assert.equal(validate('prompt_version', copy).ok, false);
    });

    await t.test('rejects version < 1', () => {
      const copy = loadFixture('prompt_version.valid');
      copy.version = 0;
      assert.equal(validate('prompt_version', copy).ok, false);
      copy.version = -1;
      assert.equal(validate('prompt_version', copy).ok, false);
    });

    await t.test('rejects unexpected properties', () => {
      const copy = loadFixture('prompt_version.valid');
      copy.extra = true;
      assert.equal(validate('prompt_version', copy).ok, false);
    });
  });

  await suite.test('agent_version detailed constraints', async (t) => {
    const requiredFields = [
      'agent_id',
      'version',
      'tenant_id',
      'prompt_refs',
      'workflow_ref',
      'model',
      'status',
      'published_at'
    ];

    for (const f of requiredFields) {
      await t.test(`rejects missing required field: ${f}`, () => {
        const copy = loadFixture('agent_version.valid');
        delete copy[f];
        assert.equal(validate('agent_version', copy).ok, false);
      });
    }

    await t.test('accepts valid statuses and rejects invalid status enum', () => {
      const validStatuses = ['DRAFT', 'PUBLISHED', 'ROLLED_BACK'];
      for (const s of validStatuses) {
        const copy = loadFixture('agent_version.valid');
        copy.status = s;
        assert.deepEqual(validate('agent_version', copy), { ok: true });
      }

      const copy = loadFixture('agent_version.valid');
      copy.status = 'ACTIVE';
      assert.equal(validate('agent_version', copy).ok, false);
    });

    await t.test('published_at accepts date-time or null', () => {
      const copy = loadFixture('agent_version.valid');
      copy.published_at = null;
      assert.deepEqual(validate('agent_version', copy), { ok: true });

      copy.published_at = '2026-10-02T15:30:00.000Z';
      assert.deepEqual(validate('agent_version', copy), { ok: true });

      copy.published_at = 'invalid-timestamp';
      assert.equal(validate('agent_version', copy).ok, false);
    });

    await t.test('validates prompt_refs items structure', () => {
      const copy = loadFixture('agent_version.valid');
      copy.prompt_refs = [];
      assert.deepEqual(validate('agent_version', copy), { ok: true }); // empty list allowed

      copy.prompt_refs = [{ prompt_id: 'p1', version: 0 }]; // version < 1
      assert.equal(validate('agent_version', copy).ok, false);

      copy.prompt_refs = [{ prompt_id: '' }]; // missing version
      assert.equal(validate('agent_version', copy).ok, false);
    });

    await t.test('validates workflow_ref structure and hash', () => {
      const copy = loadFixture('agent_version.valid');
      copy.workflow_ref.version = 0;
      assert.equal(validate('agent_version', copy).ok, false);

      copy.workflow_ref.version = 1;
      copy.workflow_ref.content_sha256 = 'short';
      assert.equal(validate('agent_version', copy).ok, false);
    });

    await t.test('validates model object structure', () => {
      const copy = loadFixture('agent_version.valid');
      delete copy.model.provider;
      assert.equal(validate('agent_version', copy).ok, false);
    });

    await t.test('rejects unexpected properties', () => {
      const copy = loadFixture('agent_version.valid');
      copy.unknown_prop = 'bad';
      assert.equal(validate('agent_version', copy).ok, false);
    });
  });

  await suite.test('model_invocation detailed constraints', async (t) => {
    const requiredFields = [
      'invocation_id',
      'tenant_id',
      'conversation_id',
      'provider',
      'model',
      'prompt_id',
      'prompt_version',
      'input_tokens',
      'output_tokens',
      'latency_ms',
      'first_token_ms',
      'cost_usd_estimate',
      'outcome',
      'created_at'
    ];

    for (const f of requiredFields) {
      await t.test(`rejects missing required field: ${f}`, () => {
        const copy = loadFixture('model_invocation.valid');
        delete copy[f];
        assert.equal(validate('model_invocation', copy).ok, false);
      });
    }

    await t.test('validates invocation_id regex pattern (^inv_[a-zA-Z0-9]+$)', () => {
      const copy = loadFixture('model_invocation.valid');
      copy.invocation_id = 'inv_12345abcdef';
      assert.deepEqual(validate('model_invocation', copy), { ok: true });

      copy.invocation_id = 'bad_prefix_123';
      assert.equal(validate('model_invocation', copy).ok, false);

      copy.invocation_id = 'inv_'; // empty suffix
      assert.equal(validate('model_invocation', copy).ok, false);
    });

    await t.test('accepts valid outcomes and rejects invalid outcome enum', () => {
      const validOutcomes = ['OK', 'ERROR', 'TIMEOUT'];
      for (const o of validOutcomes) {
        const copy = loadFixture('model_invocation.valid');
        copy.outcome = o;
        assert.deepEqual(validate('model_invocation', copy), { ok: true });
      }

      const copy = loadFixture('model_invocation.valid');
      copy.outcome = 'FAILED';
      assert.equal(validate('model_invocation', copy).ok, false);
    });

    await t.test('rejects negative numbers on token counts, latency, and cost', () => {
      const numFields = ['input_tokens', 'output_tokens', 'latency_ms', 'cost_usd_estimate'];
      for (const f of numFields) {
        const copy = loadFixture('model_invocation.valid');
        copy[f] = -1;
        assert.equal(validate('model_invocation', copy).ok, false, `${f} cannot be negative`);
      }

      const copyVersion = loadFixture('model_invocation.valid');
      copyVersion.prompt_version = 0;
      assert.equal(validate('model_invocation', copyVersion).ok, false, 'prompt_version minimum is 1');
    });

    await t.test('first_token_ms accepts non-negative number or null', () => {
      const copy = loadFixture('model_invocation.valid');
      copy.first_token_ms = null;
      assert.deepEqual(validate('model_invocation', copy), { ok: true });

      copy.first_token_ms = 0;
      assert.deepEqual(validate('model_invocation', copy), { ok: true });

      copy.first_token_ms = 45.8;
      assert.deepEqual(validate('model_invocation', copy), { ok: true });

      copy.first_token_ms = -5;
      assert.equal(validate('model_invocation', copy).ok, false);
    });

    await t.test('rejects unexpected properties', () => {
      const copy = loadFixture('model_invocation.valid');
      copy.extra_field = 123;
      assert.equal(validate('model_invocation', copy).ok, false);
    });
  });
});
