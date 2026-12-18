'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { loadSchema, validate } = require('../../src/contracts/validate');
const { loadFixture } = require('../helpers/fixtures');

test('Escalation & Handoff Package Schemas (OMNI-FND-014)', async (suite) => {
  await suite.test('Schema files existence and zero process.env invariant', async (t) => {
    await t.test('escalation.schema.json and handoff_package.schema.json exist and contain no process.env', () => {
      const escPath = path.resolve(__dirname, '../../schemas/escalation.schema.json');
      const hndPath = path.resolve(__dirname, '../../schemas/handoff_package.schema.json');

      assert.ok(fs.existsSync(escPath), 'escalation.schema.json must exist');
      assert.ok(fs.existsSync(hndPath), 'handoff_package.schema.json must exist');

      const escContent = fs.readFileSync(escPath, 'utf8');
      const hndContent = fs.readFileSync(hndPath, 'utf8');

      assert.equal(escContent.match(/process\.env/g), null);
      assert.equal(hndContent.match(/process\.env/g), null);
    });

    await t.test('loadSchema("escalation") and loadSchema("handoff_package") compile cleanly', () => {
      const s1 = loadSchema('escalation');
      const s2 = loadSchema('handoff_package');

      assert.equal(s1.title, 'Escalation');
      assert.equal(s2.title, 'HandoffPackage');
      assert.equal(s1.additionalProperties, false);
      assert.equal(s2.additionalProperties, false);
      assert.ok(s1.properties.escalation_id);
      assert.ok(s2.properties.handoff_id);
    });
  });

  await suite.test('DoD: Fixture validations for escalation and handoff_package', async (t) => {
    await t.test('validate("escalation", loadFixture("escalation.valid")) returns { ok: true }', () => {
      const valid = loadFixture('escalation.valid');
      const res = validate('escalation', valid);
      assert.deepEqual(res, { ok: true });
    });

    await t.test('validate("escalation", loadFixture("escalation.invalid")) returns { ok: false }', () => {
      const bad = loadFixture('escalation.invalid');
      const res = validate('escalation', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
    });

    await t.test('validate("handoff_package", loadFixture("handoff_package.valid")) returns { ok: true }', () => {
      const valid = loadFixture('handoff_package.valid');
      const res = validate('handoff_package', valid);
      assert.deepEqual(res, { ok: true });
    });

    await t.test('validate("handoff_package", loadFixture("handoff_package.invalid")) returns { ok: false }', () => {
      const bad = loadFixture('handoff_package.invalid');
      const res = validate('handoff_package', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
    });
  });

  await suite.test('Escalation schema properties and constraints', async (t) => {
    const validEsc = () => loadFixture('escalation.valid');

    await t.test('enforces escalation_id pattern ^esc_[a-zA-Z0-9]+$', () => {
      const good = { ...validEsc(), escalation_id: 'esc_abc123XYZ' };
      assert.deepEqual(validate('escalation', good), { ok: true });

      const badPrefix = { ...validEsc(), escalation_id: 'bad_abc123' };
      assert.equal(validate('escalation', badPrefix).ok, false);

      const emptySuffix = { ...validEsc(), escalation_id: 'esc_' };
      assert.equal(validate('escalation', emptySuffix).ok, false);

      const invalidChars = { ...validEsc(), escalation_id: 'esc_abc-123' };
      assert.equal(validate('escalation', invalidChars).ok, false);
    });

    await t.test('accepts all 9 canonical reason codes', () => {
      const reasons = [
        'EMERGENCY',
        'INJURY',
        'LEGAL',
        'HUMAN_REQUEST',
        'NEGATIVE_SENTIMENT',
        'GUARDIAN_BLOCKED',
        'ACTION_FAILURE',
        'POLICY',
        'OTHER'
      ];
      for (const r of reasons) {
        const doc = { ...validEsc(), reason_code: r };
        assert.deepEqual(validate('escalation', doc), { ok: true }, `Expected reason_code "${r}" to be valid`);
      }
    });

    await t.test('rejects unapproved reason code', () => {
      const bad = { ...validEsc(), reason_code: 'UNAPPROVED_REASON' };
      const res = validate('escalation', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/reason_code'));
    });

    await t.test('accepts all 4 severities', () => {
      for (const sev of ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']) {
        const doc = { ...validEsc(), severity: sev };
        assert.deepEqual(validate('escalation', doc), { ok: true }, `Expected severity "${sev}" to be valid`);
      }
    });

    await t.test('rejects unapproved severity', () => {
      const bad = { ...validEsc(), severity: 'URGENT' };
      const res = validate('escalation', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/severity'));
    });

    await t.test('accepts all 3 statuses', () => {
      for (const st of ['OPEN', 'ACKNOWLEDGED', 'RESOLVED']) {
        const doc = { ...validEsc(), status: st };
        assert.deepEqual(validate('escalation', doc), { ok: true }, `Expected status "${st}" to be valid`);
      }
    });

    await t.test('rejects unapproved status', () => {
      const bad = { ...validEsc(), status: 'PENDING' };
      const res = validate('escalation', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/status'));
    });

    await t.test('validates raised_by kind and nullable id', () => {
      const kinds = ['CUSTOMER', 'AGENT_AI', 'AGENT_HUMAN', 'SYSTEM'];
      for (const k of kinds) {
        const withNullId = { ...validEsc(), raised_by: { kind: k, id: null } };
        assert.deepEqual(validate('escalation', withNullId), { ok: true });

        const withStrId = { ...validEsc(), raised_by: { kind: k, id: 'actor_123' } };
        assert.deepEqual(validate('escalation', withStrId), { ok: true });

        const withNoId = { ...validEsc(), raised_by: { kind: k } };
        assert.deepEqual(validate('escalation', withNoId), { ok: true });
      }

      const badKind = { ...validEsc(), raised_by: { kind: 'ROBOT', id: 'bot_1' } };
      assert.equal(validate('escalation', badKind).ok, false);

      const badIdType = { ...validEsc(), raised_by: { kind: 'CUSTOMER', id: 12345 } };
      assert.equal(validate('escalation', badIdType).ok, false);
    });

    await t.test('accepts optional details object or omitting details', () => {
      const withoutDetails = validEsc();
      delete withoutDetails.details;
      assert.deepEqual(validate('escalation', withoutDetails), { ok: true });

      const withDetails = { ...validEsc(), details: { custom_flag: true, meta: { num: 42 } } };
      assert.deepEqual(validate('escalation', withDetails), { ok: true });

      const nonObjectDetails = { ...validEsc(), details: 'invalid-string' };
      assert.equal(validate('escalation', nonObjectDetails).ok, false);
    });

    await t.test('rejects missing required properties in escalation', () => {
      const required = [
        'escalation_id',
        'tenant_id',
        'conversation_id',
        'reason_code',
        'severity',
        'raised_at',
        'status'
      ];
      for (const field of required) {
        const doc = validEsc();
        delete doc[field];
        const res = validate('escalation', doc);
        assert.equal(res.ok, false, `Expected failure when missing "${field}"`);
        assert.ok(res.errors.some((e) => e.message.includes(`must have required property '${field}'`)));
      }
    });

    await t.test('rejects extra unapproved top-level properties in escalation', () => {
      const bad = { ...validEsc(), unapproved_field: 'leak' };
      const res = validate('escalation', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/unapproved_field' || e.message.includes('additional')));
    });
  });

  await suite.test('Handoff package schema properties and constraints', async (t) => {
    const validHnd = () => loadFixture('handoff_package.valid');

    await t.test('enforces handoff_id pattern ^hnd_[a-zA-Z0-9]+$', () => {
      const good = { ...validHnd(), handoff_id: 'hnd_abc123XYZ' };
      assert.deepEqual(validate('handoff_package', good), { ok: true });

      const badPrefix = { ...validHnd(), handoff_id: 'bad_hnd123' };
      assert.equal(validate('handoff_package', badPrefix).ok, false);

      const emptySuffix = { ...validHnd(), handoff_id: 'hnd_' };
      assert.equal(validate('handoff_package', emptySuffix).ok, false);

      const invalidChars = { ...validHnd(), handoff_id: 'hnd_abc-123' };
      assert.equal(validate('handoff_package', invalidChars).ok, false);
    });

    await t.test('rejects missing any of the 20 required properties (including 16 sections)', () => {
      const required = [
        'handoff_id',
        'tenant_id',
        'conversation_id',
        'created_at',
        'customer_identity',
        'verification_state',
        'transcript',
        'interaction_summary',
        'intent',
        'sentiment',
        'urgency',
        'risk_flags',
        'collected_information',
        'actions_attempted',
        'action_receipts',
        'action_failures',
        'knowledge_evidence',
        'recommended_next_step',
        'escalation_reason',
        'callback'
      ];

      for (const field of required) {
        const doc = validHnd();
        delete doc[field];
        const res = validate('handoff_package', doc);
        assert.equal(res.ok, false, `Expected failure when missing section "${field}"`);
        assert.ok(res.errors.some((e) => e.message.includes(`must have required property '${field}'`)));
      }
    });

    await t.test('validates risk_flags is strictly an array of strings', () => {
      const emptyFlags = { ...validHnd(), risk_flags: [] };
      assert.deepEqual(validate('handoff_package', emptyFlags), { ok: true });

      const badTypesInFlags = { ...validHnd(), risk_flags: ['FLAG_OK', 12345] };
      const res = validate('handoff_package', badTypesInFlags);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path.includes('/risk_flags')));
    });

    await t.test('validates callback object and null variants', () => {
      const nullCallback = { ...validHnd(), callback: null };
      assert.deepEqual(validate('handoff_package', nullCallback), { ok: true });

      const numOnlyCallback = { ...validHnd(), callback: { number: '+15551234567' } };
      assert.deepEqual(validate('handoff_package', numOnlyCallback), { ok: true });

      const nullTimeCallback = { ...validHnd(), callback: { number: '+15551234567', preferred_time: null } };
      assert.deepEqual(validate('handoff_package', nullTimeCallback), { ok: true });

      const strTimeCallback = { ...validHnd(), callback: { number: '+15551234567', preferred_time: '2026-10-02T15:00:00Z' } };
      assert.deepEqual(validate('handoff_package', strTimeCallback), { ok: true });

      const missingNumber = { ...validHnd(), callback: { preferred_time: '2026-10-02T15:00:00Z' } };
      assert.equal(validate('handoff_package', missingNumber).ok, false);

      const extraKeyInCallback = { ...validHnd(), callback: { number: '+15551234567', notes: 'extra' } };
      assert.equal(validate('handoff_package', extraKeyInCallback).ok, false);

      const stringCallback = { ...validHnd(), callback: '+15551234567' };
      assert.equal(validate('handoff_package', stringCallback).ok, false);
    });

    await t.test('validates minimal default package with empty collections passes', () => {
      const minimalPkg = {
        handoff_id: 'hnd_minimal001',
        tenant_id: 'tenant_default',
        conversation_id: 'conv_minimal001',
        created_at: '2026-10-02T12:00:00.000Z',
        customer_identity: {},
        verification_state: 'UNVERIFIED',
        transcript: [],
        interaction_summary: '',
        intent: 'UNKNOWN',
        sentiment: 'NEUTRAL',
        urgency: 'LOW',
        risk_flags: [],
        collected_information: {},
        actions_attempted: [],
        action_receipts: [],
        action_failures: [],
        knowledge_evidence: [],
        recommended_next_step: 'Await customer message',
        escalation_reason: 'NONE',
        callback: null
      };

      assert.deepEqual(validate('handoff_package', minimalPkg), { ok: true });
    });

    await t.test('rejects extra unapproved top-level properties in handoff_package', () => {
      const bad = { ...validHnd(), unexpected_field: 999 };
      const res = validate('handoff_package', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/unexpected_field' || e.message.includes('additional')));
    });
  });
});
