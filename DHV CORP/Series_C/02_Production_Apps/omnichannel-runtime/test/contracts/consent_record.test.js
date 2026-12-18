'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { loadSchema, validate } = require('../../src/contracts/validate');
const { loadFixture } = require('../helpers/fixtures');

test('Consent Record Schema & Invariants (OMNI-FND-015)', async (suite) => {
  await suite.test('Schema file existence and zero process.env invariant', async (t) => {
    await t.test('consent_record.schema.json exists and contains zero process.env occurrences', () => {
      const schemaPath = path.resolve(__dirname, '../../schemas/consent_record.schema.json');
      assert.ok(fs.existsSync(schemaPath), 'consent_record.schema.json must exist');

      const content = fs.readFileSync(schemaPath, 'utf8');
      assert.equal(content.match(/process\.env/g), null);
    });

    await t.test('loadSchema("consent_record") compiles and returns valid schema object', () => {
      const schema = loadSchema('consent_record');
      assert.equal(schema.title, 'ConsentRecord');
      assert.equal(schema.additionalProperties, false);
      assert.ok(schema.properties.consent_id);
      assert.ok(schema.properties.evidence);
      assert.ok(schema.properties.supersedes);
    });
  });

  await suite.test('DoD: Fixture validations for consent_record', async (t) => {
    await t.test('validate("consent_record", loadFixture("consent_record.valid")) returns { ok: true }', () => {
      const valid = loadFixture('consent_record.valid');
      const res = validate('consent_record', valid);
      assert.deepEqual(res, { ok: true });
    });

    await t.test('validate("consent_record", loadFixture("consent_record.invalid")) returns { ok: false }', () => {
      const invalid = loadFixture('consent_record.invalid');
      const res = validate('consent_record', invalid);
      assert.equal(res.ok, false);
      assert.ok(Array.isArray(res.errors));
      assert.ok(res.errors.some((e) => e.path === '/consent_id'));
    });
  });

  await suite.test('Required fields rejection', async (t) => {
    const requiredRootFields = [
      'consent_id',
      'tenant_id',
      'identifier_kind',
      'identifier_value',
      'channel',
      'purpose',
      'state',
      'evidence',
      'recorded_at',
      'supersedes'
    ];

    for (const field of requiredRootFields) {
      await t.test(`rejects missing root field: ${field}`, () => {
        const payload = loadFixture('consent_record.valid');
        delete payload[field];
        const res = validate('consent_record', payload);
        assert.equal(res.ok, false);
        assert.ok(res.errors.length > 0);
      });
    }

    const requiredEvidenceFields = ['source', 'text_version', 'text', 'captured_at'];
    for (const field of requiredEvidenceFields) {
      await t.test(`rejects missing evidence field: ${field}`, () => {
        const payload = loadFixture('consent_record.valid');
        delete payload.evidence[field];
        const res = validate('consent_record', payload);
        assert.equal(res.ok, false);
        assert.ok(res.errors.length > 0);
      });
    }
  });

  await suite.test('Enum validations', async (t) => {
    await t.test('rejects invalid identifier_kind', () => {
      const payload = loadFixture('consent_record.valid');
      payload.identifier_kind = 'CARRIER_PIN';
      const res = validate('consent_record', payload);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/identifier_kind'));
    });

    await t.test('rejects invalid channel', () => {
      const payload = loadFixture('consent_record.valid');
      payload.channel = 'WHATSAPP';
      const res = validate('consent_record', payload);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/channel'));
    });

    await t.test('rejects invalid purpose', () => {
      const payload = loadFixture('consent_record.valid');
      payload.purpose = 'SPAM';
      const res = validate('consent_record', payload);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/purpose'));
    });

    await t.test('rejects invalid state', () => {
      const payload = loadFixture('consent_record.valid');
      payload.state = 'OPT_OUT';
      const res = validate('consent_record', payload);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/state'));
    });

    await t.test('rejects invalid evidence source', () => {
      const payload = loadFixture('consent_record.valid');
      payload.evidence.source = 'TELEPATHY';
      const res = validate('consent_record', payload);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/evidence/source'));
    });

    await t.test('accepts all valid evidence sources', () => {
      const sources = ['WEB_FORM', 'INBOUND_KEYWORD', 'VERBAL', 'IMPORT', 'PROVIDER_ERROR'];
      for (const src of sources) {
        const payload = loadFixture('consent_record.valid');
        payload.evidence.source = src;
        const res = validate('consent_record', payload);
        assert.deepEqual(res, { ok: true }, `Source ${src} should be valid`);
      }
    });

    await t.test('accepts all valid channels and purposes and states', () => {
      const channels = ['SMS', 'VOICE', 'EMAIL'];
      const purposes = ['TRANSACTIONAL', 'MARKETING'];
      const states = ['GRANTED', 'REVOKED'];

      for (const channel of channels) {
        for (const purpose of purposes) {
          for (const state of states) {
            const payload = loadFixture('consent_record.valid');
            payload.channel = channel;
            payload.purpose = purpose;
            payload.state = state;
            const res = validate('consent_record', payload);
            assert.deepEqual(res, { ok: true });
          }
        }
      }
    });
  });

  await suite.test('Identifier format and type constraints', async (t) => {
    await t.test('validates E.164 phone when identifier_kind is PHONE_E164', () => {
      const valid = loadFixture('consent_record.valid');
      valid.identifier_kind = 'PHONE_E164';
      valid.identifier_value = '+14155552671';
      assert.deepEqual(validate('consent_record', valid), { ok: true });

      const invalid = loadFixture('consent_record.valid');
      invalid.identifier_kind = 'PHONE_E164';
      invalid.identifier_value = '4155552671'; // missing leading +
      assert.equal(validate('consent_record', invalid).ok, false);
    });

    await t.test('validates email format when identifier_kind is EMAIL', () => {
      const valid = loadFixture('consent_record.valid');
      valid.identifier_kind = 'EMAIL';
      valid.identifier_value = 'customer@example.com';
      valid.channel = 'EMAIL';
      assert.deepEqual(validate('consent_record', valid), { ok: true });

      const invalid = loadFixture('consent_record.valid');
      invalid.identifier_kind = 'EMAIL';
      invalid.identifier_value = 'not-an-email';
      assert.equal(validate('consent_record', invalid).ok, false);
    });

    await t.test('rejects invalid date-time in recorded_at and captured_at', () => {
      const badRec = loadFixture('consent_record.valid');
      badRec.recorded_at = 'not-a-date';
      assert.equal(validate('consent_record', badRec).ok, false);

      const badCap = loadFixture('consent_record.valid');
      badCap.evidence.captured_at = '2026/13/45';
      assert.equal(validate('consent_record', badCap).ok, false);
    });
  });

  await suite.test('Supersedes chaining and append-only invariant', async (t) => {
    await t.test('allows supersedes: null for initial grant', () => {
      const record = loadFixture('consent_record.valid');
      record.supersedes = null;
      assert.deepEqual(validate('consent_record', record), { ok: true });
    });

    await t.test('allows supersedes with valid con_ ID for subsequent record', () => {
      const record = loadFixture('consent_record.valid');
      record.consent_id = 'con_02H8X123456789';
      record.state = 'REVOKED';
      record.supersedes = 'con_01H8X999ABCDEF';
      assert.deepEqual(validate('consent_record', record), { ok: true });
    });

    await t.test('rejects invalid supersedes format', () => {
      const badId = loadFixture('consent_record.valid');
      badId.supersedes = 'invalid_id_format';
      assert.equal(validate('consent_record', badId).ok, false);

      const badType = loadFixture('consent_record.valid');
      badType.supersedes = 12345;
      assert.equal(validate('consent_record', badType).ok, false);
    });

    await t.test('demonstrates append-only chain invariance', () => {
      // Step 1: Initial grant
      const grantRecord = {
        consent_id: 'con_grant001',
        tenant_id: 'ten_tenant1',
        identifier_kind: 'PHONE_E164',
        identifier_value: '+15551234567',
        channel: 'SMS',
        purpose: 'MARKETING',
        state: 'GRANTED',
        evidence: {
          source: 'WEB_FORM',
          text_version: 'disclosure_v1',
          text: 'I agree to receive SMS marketing updates',
          provider_message_ref: null,
          source_event_id: null,
          captured_at: '2026-10-02T10:00:00.000Z',
          user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
        },
        recorded_at: '2026-10-02T10:00:01.000Z',
        supersedes: null
      };
      assert.deepEqual(validate('consent_record', grantRecord), { ok: true });

      // Step 2: Revocation appending new record superseding the grant
      const revokeRecord = {
        consent_id: 'con_revoke002',
        tenant_id: 'ten_tenant1',
        identifier_kind: 'PHONE_E164',
        identifier_value: '+15551234567',
        channel: 'SMS',
        purpose: 'MARKETING',
        state: 'REVOKED',
        evidence: {
          source: 'INBOUND_KEYWORD',
          text_version: 'keyword_stop_v1',
          text: 'STOP',
          provider_message_ref: 'SM987654321',
          source_event_id: 'evt_msg_stop_123',
          captured_at: '2026-10-02T11:00:00.000Z',
          user_agent: null
        },
        recorded_at: '2026-10-02T11:00:01.000Z',
        supersedes: grantRecord.consent_id
      };
      assert.deepEqual(validate('consent_record', revokeRecord), { ok: true });
      assert.equal(revokeRecord.supersedes, grantRecord.consent_id);
    });
  });

  await suite.test('Strictness and additionalProperties ban', async (t) => {
    await t.test('rejects additional root properties', () => {
      const payload = loadFixture('consent_record.valid');
      payload.unexpected_root_property = 'illegal';
      const res = validate('consent_record', payload);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path.includes('unexpected_root_property')));
    });

    await t.test('rejects additional evidence properties', () => {
      const payload = loadFixture('consent_record.valid');
      payload.evidence.unexpected_evidence_property = 'illegal';
      const res = validate('consent_record', payload);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path.includes('unexpected_evidence_property')));
    });
  });
});
