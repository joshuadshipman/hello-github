'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { loadSchema, validate } = require('../../src/contracts/validate');
const { loadFixture } = require('../helpers/fixtures');

test('Customer & Identifier Schemas (OMNI-FND-008)', async (suite) => {
  await suite.test('Schema file existence and zero process.env invariant', async (t) => {
    await t.test('customer.schema.json exists and contains zero process.env occurrences', () => {
      const p = path.resolve(__dirname, '../../schemas/customer.schema.json');
      assert.ok(fs.existsSync(p), 'customer.schema.json must exist');
      assert.equal(fs.readFileSync(p, 'utf8').match(/process\.env/g), null);
    });

    await t.test('customer_identifier.schema.json exists and contains zero process.env occurrences', () => {
      const p = path.resolve(__dirname, '../../schemas/customer_identifier.schema.json');
      assert.ok(fs.existsSync(p), 'customer_identifier.schema.json must exist');
      assert.equal(fs.readFileSync(p, 'utf8').match(/process\.env/g), null);
    });

    await t.test('Schemas compile and return valid closed schema objects', () => {
      const c = loadSchema('customer');
      assert.equal(c.title, 'Customer');
      assert.equal(c.additionalProperties, false);

      const ci = loadSchema('customer_identifier');
      assert.equal(ci.title, 'CustomerIdentifier');
      assert.equal(ci.additionalProperties, false);
    });
  });

  await suite.test('Customer schema validations', async (t) => {
    await t.test('validate("customer", loadFixture("customer.valid")) returns { ok: true }', () => {
      const res = validate('customer', loadFixture('customer.valid'));
      assert.deepEqual(res, { ok: true });
    });

    await t.test('validate("customer", loadFixture("customer.valid_no_display_name")) returns { ok: true }', () => {
      const res = validate('customer', loadFixture('customer.valid_no_display_name'));
      assert.deepEqual(res, { ok: true });
    });

    await t.test('validate("customer", loadFixture("customer.invalid_empty_display_name")) returns { ok: false }', () => {
      const res = validate('customer', loadFixture('customer.invalid_empty_display_name'));
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
    });

    await t.test('validate("customer", loadFixture("customer.invalid_bad_id")) returns { ok: false }', () => {
      const res = validate('customer', loadFixture('customer.invalid_bad_id'));
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
    });
  });

  await suite.test('Customer Identifier schema validations', async (t) => {
    await t.test('validate("customer_identifier", loadFixture("customer_identifier.valid")) returns { ok: true }', () => {
      const res = validate('customer_identifier', loadFixture('customer_identifier.valid'));
      assert.deepEqual(res, { ok: true });
    });

    await t.test('validate("customer_identifier", loadFixture("customer_identifier.invalid_bad_kind")) returns { ok: false }', () => {
      const res = validate('customer_identifier', loadFixture('customer_identifier.invalid_bad_kind'));
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
    });

    await t.test('validate("customer_identifier", loadFixture("customer_identifier.invalid_bad_id")) returns { ok: false }', () => {
      const res = validate('customer_identifier', loadFixture('customer_identifier.invalid_bad_id'));
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
    });
  });
});
