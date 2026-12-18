'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { loadSchema, validate } = require('../../src/contracts/validate');
const { loadFixture } = require('../helpers/fixtures');

test('Tenant Schema (OMNI-FND-007)', async (suite) => {
  await suite.test('Schema file existence and zero process.env invariant', async (t) => {
    await t.test('tenant.schema.json exists and contains zero process.env occurrences', () => {
      const schemaPath = path.resolve(__dirname, '../../schemas/tenant.schema.json');
      assert.ok(fs.existsSync(schemaPath), 'tenant.schema.json must exist');
      const content = fs.readFileSync(schemaPath, 'utf8');
      assert.equal(content.match(/process\.env/g), null);
    });

    await t.test('loadSchema("tenant") compiles and returns valid closed schema object', () => {
      const schema = loadSchema('tenant');
      assert.equal(schema.title, 'Tenant');
      assert.equal(schema.additionalProperties, false);
      assert.ok(schema.properties.tenant_id);
    });
  });

  await suite.test('DoD: Fixture validations for tenant', async (t) => {
    await t.test('validate("tenant", loadFixture("tenant.valid")) returns { ok: true }', () => {
      const valid = loadFixture('tenant.valid');
      const res = validate('tenant', valid);
      assert.deepEqual(res, { ok: true });
    });

    await t.test('validate("tenant", loadFixture("tenant.invalid_bad_id")) returns { ok: false }', () => {
      const badId = loadFixture('tenant.invalid_bad_id');
      const res = validate('tenant', badId);
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
    });

    await t.test('validate("tenant", loadFixture("tenant.invalid_extra_prop")) returns { ok: false }', () => {
      const extra = loadFixture('tenant.invalid_extra_prop');
      const res = validate('tenant', extra);
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
    });

    await t.test('validate("tenant", loadFixture("tenant.invalid_bad_status")) returns { ok: false }', () => {
      const badStatus = loadFixture('tenant.invalid_bad_status');
      const res = validate('tenant', badStatus);
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
    });
  });
});
