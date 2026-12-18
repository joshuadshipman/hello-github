'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { loadSchema, validate } = require('../../src/contracts/validate');
const { loadFixture } = require('../helpers/fixtures');

test('Action Record & Action Receipt Schemas (OMNI-FND-013)', async (suite) => {
  await suite.test('Schema files existence and zero process.env invariant', async (t) => {
    await t.test('action_record.schema.json and action_receipt.schema.json exist and contain no process.env', () => {
      const recPath = path.resolve(__dirname, '../../schemas/action_record.schema.json');
      const rcpPath = path.resolve(__dirname, '../../schemas/action_receipt.schema.json');

      assert.ok(fs.existsSync(recPath), 'action_record.schema.json must exist');
      assert.ok(fs.existsSync(rcpPath), 'action_receipt.schema.json must exist');

      const recContent = fs.readFileSync(recPath, 'utf8');
      const rcpContent = fs.readFileSync(rcpPath, 'utf8');

      assert.equal(recContent.match(/process\.env/g), null);
      assert.equal(rcpContent.match(/process\.env/g), null);
    });

    await t.test('loadSchema("action_record") and loadSchema("action_receipt") compile cleanly', () => {
      const s1 = loadSchema('action_record');
      const s2 = loadSchema('action_receipt');

      assert.equal(s1.title, 'ActionRecord');
      assert.equal(s2.title, 'ActionReceipt');
      assert.equal(s1.additionalProperties, false);
      assert.equal(s2.additionalProperties, false);
    });
  });

  await suite.test('DoD: Fixture validations', async (t) => {
    await t.test('validate("action_record", loadFixture("action_record.valid")) returns { ok: true }', () => {
      const valid = loadFixture('action_record.valid');
      const res = validate('action_record', valid);
      assert.deepEqual(res, { ok: true });
    });

    await t.test('validate("action_record", loadFixture("action_record.invalid_bad_id")) returns { ok: false }', () => {
      const bad = loadFixture('action_record.invalid_bad_id');
      const res = validate('action_record', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/action_id'));
    });

    await t.test('validate("action_record", loadFixture("action_record.invalid_status")) returns { ok: false }', () => {
      const bad = loadFixture('action_record.invalid_status');
      const res = validate('action_record', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/status'));
    });

    await t.test('validate("action_receipt", loadFixture("action_receipt.valid_external_ref")) returns { ok: true }', () => {
      const valid = loadFixture('action_receipt.valid_external_ref');
      const res = validate('action_receipt', valid);
      assert.deepEqual(res, { ok: true });
    });

    await t.test('validate("action_receipt", loadFixture("action_receipt.valid_local_record")) returns { ok: true }', () => {
      const valid = loadFixture('action_receipt.valid_local_record');
      const res = validate('action_receipt', valid);
      assert.deepEqual(res, { ok: true });
    });

    await t.test('validate("action_receipt", loadFixture("action_receipt.valid_failure")) returns { ok: true }', () => {
      const valid = loadFixture('action_receipt.valid_failure');
      const res = validate('action_receipt', valid);
      assert.deepEqual(res, { ok: true });
    });

    await t.test('validate("action_receipt", loadFixture("action_receipt.invalid_bad_id")) returns { ok: false }', () => {
      const bad = loadFixture('action_receipt.invalid_bad_id');
      const res = validate('action_receipt', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/receipt_id'));
    });

    await t.test('validate("action_receipt", loadFixture("action_receipt.invalid_success_no_ref")) returns { ok: false }', () => {
      const bad = loadFixture('action_receipt.invalid_success_no_ref');
      const res = validate('action_receipt', bad);
      assert.equal(res.ok, false);
    });
  });

  await suite.test('Conditional rule: SUCCESS requires external_ref OR evidence.local_record_id', async (t) => {
    const baseReceipt = () => loadFixture('action_receipt.valid_external_ref');

    await t.test('SUCCESS with external_ref provided passes', () => {
      const doc = {
        ...baseReceipt(),
        outcome: 'SUCCESS',
        external_ref: 'ext_payment_123',
        evidence: {}
      };
      assert.deepEqual(validate('action_receipt', doc), { ok: true });
    });

    await t.test('SUCCESS with evidence.local_record_id provided passes', () => {
      const doc = {
        ...baseReceipt(),
        outcome: 'SUCCESS',
        external_ref: null,
        evidence: { local_record_id: 'rec_456' }
      };
      assert.deepEqual(validate('action_receipt', doc), { ok: true });
    });

    await t.test('SUCCESS with neither external_ref nor local_record_id fails', () => {
      const doc = {
        ...baseReceipt(),
        outcome: 'SUCCESS',
        external_ref: null,
        evidence: { unrelated_key: 'foo' }
      };
      const res = validate('action_receipt', doc);
      assert.equal(res.ok, false);
    });

    await t.test('FAILURE with neither external_ref nor local_record_id passes', () => {
      const doc = {
        ...baseReceipt(),
        outcome: 'FAILURE',
        external_ref: null,
        evidence: { unrelated_key: 'foo' },
        error: { code: 'GATEWAY_ERROR', message: 'Downstream timeout' }
      };
      assert.deepEqual(validate('action_receipt', doc), { ok: true });
    });
  });

  await suite.test('Action record properties and constraints', async (t) => {
    const baseRecord = () => loadFixture('action_record.valid');

    await t.test('accepts all 7 canonical statuses', () => {
      const statuses = [
        'REQUESTED',
        'APPROVAL_PENDING',
        'RUNNING',
        'SUCCEEDED',
        'FAILED',
        'COMPENSATED',
        'DEAD_LETTERED'
      ];
      for (const st of statuses) {
        const doc = { ...baseRecord(), status: st };
        assert.deepEqual(validate('action_record', doc), { ok: true }, `Expected status ${st} to be valid`);
      }
    });

    await t.test('accepts null completed_at', () => {
      const doc = { ...baseRecord(), completed_at: null };
      assert.deepEqual(validate('action_record', doc), { ok: true });
    });

    await t.test('rejects negative attempts', () => {
      const doc = { ...baseRecord(), attempts: -1 };
      assert.equal(validate('action_record', doc).ok, false);
    });

    await t.test('rejects extra top-level properties in action_record', () => {
      const doc = { ...baseRecord(), extra_prop: 'bad' };
      assert.equal(validate('action_record', doc).ok, false);
    });
  });

  await suite.test('Action receipt digest and formatting constraints', async (t) => {
    const baseReceipt = () => loadFixture('action_receipt.valid_external_ref');

    await t.test('rejects malformed sha256 request_digest', () => {
      const bad = { ...baseReceipt(), request_digest: 'not-a-hash' };
      assert.equal(validate('action_receipt', bad).ok, false);
    });

    await t.test('accepts null response_digest', () => {
      const doc = { ...baseReceipt(), response_digest: null };
      assert.deepEqual(validate('action_receipt', doc), { ok: true });
    });

    await t.test('rejects extra top-level properties in action_receipt', () => {
      const doc = { ...baseReceipt(), extra_prop: 'bad' };
      assert.equal(validate('action_receipt', doc).ok, false);
    });
  });
});
