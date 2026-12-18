'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { loadSchema, validate } = require('../../src/contracts/validate');
const { loadFixture } = require('../helpers/fixtures');

test('Evaluation Run & Audit Event Schemas (OMNI-FND-017)', async (suite) => {
  await suite.test('Schema files existence and zero process.env invariant', async (t) => {
    await t.test('evaluation_run.schema.json and audit_event.schema.json exist and contain no process.env', () => {
      const evrPath = path.resolve(__dirname, '../../schemas/evaluation_run.schema.json');
      const audPath = path.resolve(__dirname, '../../schemas/audit_event.schema.json');

      assert.ok(fs.existsSync(evrPath), 'evaluation_run.schema.json must exist');
      assert.ok(fs.existsSync(audPath), 'audit_event.schema.json must exist');

      const evrContent = fs.readFileSync(evrPath, 'utf8');
      const audContent = fs.readFileSync(audPath, 'utf8');

      assert.equal(evrContent.match(/process\.env/g), null);
      assert.equal(audContent.match(/process\.env/g), null);
    });

    await t.test('loadSchema("evaluation_run") and loadSchema("audit_event") compile cleanly', () => {
      const s1 = loadSchema('evaluation_run');
      const s2 = loadSchema('audit_event');

      assert.equal(s1.title, 'EvaluationRun');
      assert.equal(s2.title, 'AuditEvent');
      assert.equal(s1.additionalProperties, false);
      assert.equal(s2.additionalProperties, false);
      assert.ok(s1.properties.run_id);
      assert.ok(s2.properties.audit_id);
    });
  });

  await suite.test('DoD: Fixture validations for evaluation_run and audit_event', async (t) => {
    await t.test('validate("evaluation_run", loadFixture("evaluation_run.valid")) returns { ok: true }', () => {
      const valid = loadFixture('evaluation_run.valid');
      const res = validate('evaluation_run', valid);
      assert.deepEqual(res, { ok: true });
    });

    await t.test('validate("evaluation_run", loadFixture("evaluation_run.invalid")) returns { ok: false }', () => {
      const bad = loadFixture('evaluation_run.invalid');
      const res = validate('evaluation_run', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
    });

    await t.test('validate("audit_event", loadFixture("audit_event.valid")) returns { ok: true }', () => {
      const valid = loadFixture('audit_event.valid');
      const res = validate('audit_event', valid);
      assert.deepEqual(res, { ok: true });
    });

    await t.test('validate("audit_event", loadFixture("audit_event.invalid")) returns { ok: false }', () => {
      const bad = loadFixture('audit_event.invalid');
      const res = validate('audit_event', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
    });
  });

  await suite.test('Evaluation run schema properties and constraints', async (t) => {
    const validEvr = () => loadFixture('evaluation_run.valid');

    await t.test('enforces run_id pattern ^evr_[a-zA-Z0-9]+$', () => {
      const good = { ...validEvr(), run_id: 'evr_abc123XYZ' };
      assert.deepEqual(validate('evaluation_run', good), { ok: true });

      const badPrefix = { ...validEvr(), run_id: 'bad_abc123' };
      assert.equal(validate('evaluation_run', badPrefix).ok, false);

      const emptySuffix = { ...validEvr(), run_id: 'evr_' };
      assert.equal(validate('evaluation_run', emptySuffix).ok, false);

      const invalidDash = { ...validEvr(), run_id: 'evr_abc-123' };
      assert.equal(validate('evaluation_run', invalidDash).ok, false);
    });

    await t.test('enforces git_sha pattern ^[a-f0-9]{40}$', () => {
      const good = { ...validEvr(), git_sha: '0123456789abcdef0123456789abcdef01234567' };
      assert.deepEqual(validate('evaluation_run', good), { ok: true });

      const tooShort = { ...validEvr(), git_sha: '0123456789abcdef' };
      assert.equal(validate('evaluation_run', tooShort).ok, false);

      const upperCase = { ...validEvr(), git_sha: 'A1B2C3D4E5F67890123456789ABCDEF012345678' };
      assert.equal(validate('evaluation_run', upperCase).ok, false);
    });

    await t.test('accepts string or null agent_version', () => {
      const withNull = { ...validEvr(), agent_version: null };
      assert.deepEqual(validate('evaluation_run', withNull), { ok: true });

      const withStr = { ...validEvr(), agent_version: '2.0.0-rc.1' };
      assert.deepEqual(validate('evaluation_run', withStr), { ok: true });

      const badType = { ...validEvr(), agent_version: 12345 };
      assert.equal(validate('evaluation_run', badType).ok, false);
    });

    await t.test('validates totals non-negative integers', () => {
      const zeroTotals = {
        ...validEvr(),
        totals: { scenarios: 0, passed: 0, failed: 0, skipped: 0 }
      };
      assert.deepEqual(validate('evaluation_run', zeroTotals), { ok: true });

      const negTotals = {
        ...validEvr(),
        totals: { scenarios: -1, passed: 0, failed: 0, skipped: 0 }
      };
      assert.equal(validate('evaluation_run', negTotals).ok, false);

      const missingTotalsField = {
        ...validEvr(),
        totals: { scenarios: 10, passed: 10, failed: 0 }
      };
      assert.equal(validate('evaluation_run', missingTotalsField).ok, false);
    });

    await t.test('validates results array and status enum', () => {
      for (const st of ['PASSED', 'FAILED', 'SKIPPED']) {
        const doc = {
          ...validEvr(),
          results: [{ scenario_id: 'scen_1', status: st, failures: [] }]
        };
        assert.deepEqual(validate('evaluation_run', doc), { ok: true });
      }

      const badStatus = {
        ...validEvr(),
        results: [{ scenario_id: 'scen_1', status: 'UNKNOWN', failures: [] }]
      };
      assert.equal(validate('evaluation_run', badStatus).ok, false);
    });

    await t.test('validates gate object properties', () => {
      const goodPass = { ...validEvr(), gate: { name: 'GATE_1', passed: true } };
      assert.deepEqual(validate('evaluation_run', goodPass), { ok: true });

      const goodFail = { ...validEvr(), gate: { name: 'GATE_1', passed: false } };
      assert.deepEqual(validate('evaluation_run', goodFail), { ok: true });

      const badPassType = { ...validEvr(), gate: { name: 'GATE_1', passed: 'yes' } };
      assert.equal(validate('evaluation_run', badPassType).ok, false);

      const missingName = { ...validEvr(), gate: { passed: true } };
      assert.equal(validate('evaluation_run', missingName).ok, false);
    });

    await t.test('rejects missing required properties in evaluation_run', () => {
      const required = [
        'run_id',
        'git_sha',
        'started_at',
        'finished_at',
        'agent_version',
        'totals',
        'results',
        'gate'
      ];
      for (const field of required) {
        const doc = validEvr();
        delete doc[field];
        const res = validate('evaluation_run', doc);
        assert.equal(res.ok, false, `Expected failure when missing "${field}"`);
        assert.ok(res.errors.some((e) => e.message.includes(`must have required property '${field}'`)));
      }
    });

    await t.test('rejects extra unapproved top-level properties in evaluation_run', () => {
      const bad = { ...validEvr(), unapproved_field: 'leak' };
      const res = validate('evaluation_run', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/unapproved_field' || e.message.includes('additional')));
    });
  });

  await suite.test('Audit event schema properties and constraints', async (t) => {
    const validAud = () => loadFixture('audit_event.valid');

    await t.test('enforces audit_id pattern ^aud_[a-zA-Z0-9]+$', () => {
      const good = { ...validAud(), audit_id: 'aud_abc123XYZ' };
      assert.deepEqual(validate('audit_event', good), { ok: true });

      const badPrefix = { ...validAud(), audit_id: 'bad_abc123' };
      assert.equal(validate('audit_event', badPrefix).ok, false);

      const emptySuffix = { ...validAud(), audit_id: 'aud_' };
      assert.equal(validate('audit_event', emptySuffix).ok, false);

      const invalidDash = { ...validAud(), audit_id: 'aud_abc-123' };
      assert.equal(validate('audit_event', invalidDash).ok, false);
    });

    await t.test('accepts string or null tenant_id and rejects empty string', () => {
      const withNullTenant = { ...validAud(), tenant_id: null };
      assert.deepEqual(validate('audit_event', withNullTenant), { ok: true });

      const withStrTenant = { ...validAud(), tenant_id: 'tenant_custom_1' };
      assert.deepEqual(validate('audit_event', withStrTenant), { ok: true });

      const emptyTenant = { ...validAud(), tenant_id: '' };
      assert.equal(validate('audit_event', emptyTenant).ok, false);
    });

    await t.test('validates actor object structure and enums', () => {
      for (const kind of ['CUSTOMER', 'AGENT_AI', 'AGENT_HUMAN', 'SYSTEM']) {
        const doc1 = { ...validAud(), actor: { kind, id: 'id_123' } };
        assert.deepEqual(validate('audit_event', doc1), { ok: true });

        const doc2 = { ...validAud(), actor: { kind, id: null } };
        assert.deepEqual(validate('audit_event', doc2), { ok: true });
      }

      const badKind = { ...validAud(), actor: { kind: 'ROBOT', id: 'id_123' } };
      assert.equal(validate('audit_event', badKind).ok, false);

      const missingId = { ...validAud(), actor: { kind: 'SYSTEM' } };
      assert.equal(validate('audit_event', missingId).ok, false);
    });

    await t.test('validates target object structure', () => {
      const goodTarget = { ...validAud(), target: { type: 'session', id: 'sess_123' } };
      assert.deepEqual(validate('audit_event', goodTarget), { ok: true });

      const emptyType = { ...validAud(), target: { type: '', id: 'sess_123' } };
      assert.equal(validate('audit_event', emptyType).ok, false);

      const emptyId = { ...validAud(), target: { type: 'session', id: '' } };
      assert.equal(validate('audit_event', emptyId).ok, false);
    });

    await t.test('enforces prev_hash and hash pattern ^[a-f0-9]{64}$', () => {
      const valid64Hex = 'a'.repeat(64);
      const good = { ...validAud(), prev_hash: valid64Hex, hash: valid64Hex };
      assert.deepEqual(validate('audit_event', good), { ok: true });

      const badPrevHash = { ...validAud(), prev_hash: 'short-hash' };
      assert.equal(validate('audit_event', badPrevHash).ok, false);

      const badHash = { ...validAud(), hash: 'A'.repeat(64) };
      assert.equal(validate('audit_event', badHash).ok, false);
    });

    await t.test('rejects missing required properties in audit_event', () => {
      const required = [
        'audit_id',
        'tenant_id',
        'actor',
        'action',
        'target',
        'occurred_at',
        'details',
        'prev_hash',
        'hash'
      ];
      for (const field of required) {
        const doc = validAud();
        delete doc[field];
        const res = validate('audit_event', doc);
        assert.equal(res.ok, false, `Expected failure when missing "${field}"`);
        assert.ok(res.errors.some((e) => e.message.includes(`must have required property '${field}'`)));
      }
    });

    await t.test('rejects extra unapproved top-level properties in audit_event', () => {
      const bad = { ...validAud(), unapproved_field: 'leak' };
      const res = validate('audit_event', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/unapproved_field' || e.message.includes('additional')));
    });
  });
});
