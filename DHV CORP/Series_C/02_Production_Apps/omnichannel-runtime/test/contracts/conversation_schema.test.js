'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { loadSchema, validate } = require('../../src/contracts/validate');
const { loadFixture } = require('../helpers/fixtures');

test('Conversation Schema & Contracts (OMNI-FND-009)', async (suite) => {
  await suite.test('Schema file existence and zero process.env invariant', async (t) => {
    await t.test('conversation.schema.json exists and contains zero process.env occurrences', () => {
      const p = path.resolve(__dirname, '../../schemas/conversation.schema.json');
      assert.ok(fs.existsSync(p), 'conversation.schema.json must exist');
      assert.equal(fs.readFileSync(p, 'utf8').match(/process\.env/g), null);
    });

    await t.test('loadSchema("conversation") compiles and returns valid closed schema object', () => {
      const c = loadSchema('conversation');
      assert.equal(c.title, 'Conversation');
      assert.equal(c.additionalProperties, false);
      assert.ok(c.properties.conversation_id);
    });
  });

  await suite.test('DoD: Fixture validations for conversation', async (t) => {
    await t.test('validate("conversation", loadFixture("conversation.valid")) returns { ok: true }', () => {
      const res = validate('conversation', loadFixture('conversation.valid'));
      assert.deepEqual(res, { ok: true });
    });

    await t.test('validate("conversation", loadFixture("conversation.invalid_bad_id")) returns { ok: false }', () => {
      const res = validate('conversation', loadFixture('conversation.invalid_bad_id'));
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
    });

    await t.test('validate("conversation", loadFixture("conversation.invalid_bad_channel")) returns { ok: false }', () => {
      const res = validate('conversation', loadFixture('conversation.invalid_bad_channel'));
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
    });

    await t.test('validate("conversation", loadFixture("conversation.invalid_bad_status")) returns { ok: false }', () => {
      const res = validate('conversation', loadFixture('conversation.invalid_bad_status'));
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
    });

    await t.test('validate("conversation", loadFixture("conversation.invalid_bad_priority")) returns { ok: false }', () => {
      const res = validate('conversation', loadFixture('conversation.invalid_bad_priority'));
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
    });

    await t.test('validate("conversation", loadFixture("conversation.invalid_extra_prop")) returns { ok: false }', () => {
      const res = validate('conversation', loadFixture('conversation.invalid_extra_prop'));
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
    });
  });
});
