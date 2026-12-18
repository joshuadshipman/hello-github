'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { loadSchema, validate } = require('../../src/contracts/validate');
const { loadFixture } = require('../helpers/fixtures');

test('Workflow State Schema (OMNI-FND-012)', async (suite) => {
  await suite.test('Schema file existence and zero process.env invariant', async (t) => {
    await t.test('workflow_state.schema.json exists and contains zero process.env occurrences', () => {
      const schemaPath = path.resolve(__dirname, '../../schemas/workflow_state.schema.json');
      assert.ok(fs.existsSync(schemaPath), 'workflow_state.schema.json must exist');

      const content = fs.readFileSync(schemaPath, 'utf8');
      assert.equal(content.match(/process\.env/g), null);
    });

    await t.test('loadSchema("workflow_state") compiles and returns valid schema object', () => {
      const schema = loadSchema('workflow_state');
      assert.equal(schema.title, 'WorkflowState');
      assert.equal(schema.additionalProperties, false);
      assert.ok(schema.properties.fields);
    });
  });

  await suite.test('DoD: Fixture validations for workflow_state', async (t) => {
    await t.test('validate("workflow_state", loadFixture("workflow_state.valid")) returns { ok: true }', () => {
      const valid = loadFixture('workflow_state.valid');
      const res = validate('workflow_state', valid);
      assert.deepEqual(res, { ok: true });
    });

    await t.test('validate("workflow_state", loadFixture("workflow_state.invalid_bad_id")) returns { ok: false }', () => {
      const badId = loadFixture('workflow_state.invalid_bad_id');
      const res = validate('workflow_state', badId);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/workflow_state_id'));
    });

    await t.test('validate("workflow_state", loadFixture("workflow_state.invalid_field_name")) returns { ok: false }', () => {
      const badField = loadFixture('workflow_state.invalid_field_name');
      const res = validate('workflow_state', badField);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path.includes('Loss-Date') || e.message.includes('property name')));
    });

    await t.test('validate("workflow_state", loadFixture("workflow_state.invalid_source_event")) returns { ok: false }', () => {
      const badEvent = loadFixture('workflow_state.invalid_source_event');
      const res = validate('workflow_state', badEvent);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path.includes('/source_event_id')));
    });
  });

  await suite.test('DoD Requirements: Specific field and event constraints', async (t) => {
    const validBase = () => loadFixture('workflow_state.valid');

    await t.test('A field entry with an extra key is invalid', () => {
      const bad = validBase();
      bad.fields.caller_name.extra_unauthorized_key = 'bad_value';
      const res = validate('workflow_state', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.message.includes('additional') || e.path.includes('extra_unauthorized_key')));
    });

    await t.test('A field name "Loss-Date" is invalid', () => {
      const bad = validBase();
      bad.fields['Loss-Date'] = {
        value: '2026-10-01',
        confirmed: true,
        source_event_id: 'evt_01H8X001ABCDEF',
        updated_at: '2026-10-02T12:00:00.000Z'
      };
      const res = validate('workflow_state', bad);
      assert.equal(res.ok, false);
    });

    await t.test('A source_event_id that does not start with "evt_" is invalid', () => {
      const bad = validBase();
      bad.fields.caller_name.source_event_id = 'act_01H8X001ABCDEF';
      const res = validate('workflow_state', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/fields/caller_name/source_event_id'));
    });
  });

  await suite.test('Workflow state edge cases and lifecycle properties', async (t) => {
    const validBase = () => loadFixture('workflow_state.valid');

    await t.test('accepts all canonical status values', () => {
      for (const st of ['ACTIVE', 'COMPLETED', 'ABANDONED', 'ESCALATED']) {
        const doc = { ...validBase(), status: st };
        const res = validate('workflow_state', doc);
        assert.deepEqual(res, { ok: true }, `Expected status "${st}" to be valid`);
      }
    });

    await t.test('rejects unapproved status values', () => {
      const bad = { ...validBase(), status: 'PAUSED' };
      const res = validate('workflow_state', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/status'));
    });

    await t.test('accepts string and integer workflow_version', () => {
      const intVer = { ...validBase(), workflow_version: 2 };
      assert.deepEqual(validate('workflow_state', intVer), { ok: true });

      const strVer = { ...validBase(), workflow_version: '2.1.0-beta' };
      assert.deepEqual(validate('workflow_state', strVer), { ok: true });
    });

    await t.test('rejects missing required properties', () => {
      const required = [
        'workflow_state_id',
        'tenant_id',
        'conversation_id',
        'workflow_id',
        'workflow_version',
        'current_step',
        'status',
        'fields',
        'updated_at'
      ];

      for (const field of required) {
        const item = validBase();
        delete item[field];
        const res = validate('workflow_state', item);
        assert.equal(res.ok, false, `Expected failure when missing "${field}"`);
        assert.ok(res.errors.some((e) => e.message.includes(`must have required property '${field}'`)));
      }
    });

    await t.test('accepts empty fields object and empty history array', () => {
      const doc = {
        ...validBase(),
        fields: {},
        history: []
      };
      const res = validate('workflow_state', doc);
      assert.deepEqual(res, { ok: true });
    });

    await t.test('rejects extra unapproved top-level properties', () => {
      const bad = { ...validBase(), unknown_meta: 12345 };
      const res = validate('workflow_state', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/unknown_meta' || e.message.includes('additional')));
    });
  });
});
