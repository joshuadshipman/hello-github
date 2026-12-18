'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  BATCH_A_TYPES,
  PAYLOAD_SCHEMAS_DIR,
  payloadSchemaName,
  loadPayloadSchema,
  validatePayload,
  assertValidPayload
} = require('../../src/contracts/payload_schemas');

const FIXTURES_DIR = path.resolve(__dirname, '../fixtures/payloads');

function loadPayloadFixture(type, variant) {
  const file = path.join(FIXTURES_DIR, `${type}.${variant}.json`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

test('Event Payload Schemas, Batch A (OMNI-FND-018)', async (suite) => {
  await suite.test('Module structure, invariant and existence checks', async (t) => {
    await t.test('payload_schemas.js contains zero process.env occurrences', () => {
      const modPath = path.resolve(__dirname, '../../src/contracts/payload_schemas.js');
      const content = fs.readFileSync(modPath, 'utf8');
      assert.equal(content.match(/process\.env/g), null);
    });

    await t.test('all 10 Batch A schema files physically exist on disk with zero process.env', () => {
      assert.equal(BATCH_A_TYPES.length, 10);
      for (const type of BATCH_A_TYPES) {
        const schemaFile = path.join(PAYLOAD_SCHEMAS_DIR, payloadSchemaName(type));
        assert.ok(fs.existsSync(schemaFile), `Schema file must exist: ${schemaFile}`);
        const content = fs.readFileSync(schemaFile, 'utf8');
        assert.equal(content.match(/process\.env/g), null);
      }
    });

    await t.test('payloadSchemaName maps event.type to <type>.schema.json', () => {
      for (const type of BATCH_A_TYPES) {
        assert.equal(payloadSchemaName(type), `${type}.schema.json`);
      }
    });

    await t.test('payloadSchemaName rejects empty strings and path traversal attempts', () => {
      assert.throws(() => payloadSchemaName(''), /non-empty string/);
      assert.throws(() => payloadSchemaName('../bad'), /Path traversal/);
      assert.throws(() => payloadSchemaName('sub/type'), /Path traversal/);
    });

    await t.test('all 10 schemas compile cleanly via loadPayloadSchema', () => {
      for (const type of BATCH_A_TYPES) {
        const schema = loadPayloadSchema(type);
        assert.ok(schema, `Schema for ${type} must compile and return`);
        assert.equal(schema.type, 'object');
        assert.equal(schema.additionalProperties, false);
      }
    });
  });

  await suite.test('DoD: Fixture validations for all 10 Batch A event types', async (t) => {
    for (const type of BATCH_A_TYPES) {
      await t.test(`validates "${type}" valid fixture passes`, () => {
        const valid = loadPayloadFixture(type, 'valid');
        const res = validatePayload(type, valid);
        assert.deepEqual(res, { ok: true }, `Valid fixture for ${type} failed: ${JSON.stringify(res.errors)}`);
        assert.equal(assertValidPayload(type, valid), true);
      });

      await t.test(`validates "${type}" invalid fixture fails`, () => {
        const invalid = loadPayloadFixture(type, 'invalid');
        const res = validatePayload(type, invalid);
        assert.equal(res.ok, false, `Invalid fixture for ${type} unexpectedly passed`);
        assert.ok(res.errors.length > 0);
        assert.throws(() => assertValidPayload(type, invalid));
      });
    }
  });

  await suite.test('Specific constraint edge cases per event type', async (t) => {
    await t.test('conversation.opened allows empty object or optional metadata', () => {
      assert.deepEqual(validatePayload('conversation.opened', {}), { ok: true });
      assert.deepEqual(validatePayload('conversation.opened', { metadata: { source: 'web' } }), { ok: true });
      assert.equal(validatePayload('conversation.opened', { metadata: 'bad' }).ok, false);
      assert.equal(validatePayload('conversation.opened', { extra: 1 }).ok, false);
    });

    await t.test('conversation.closed requires valid disposition enum', () => {
      const allowed = ['RESOLVED', 'ABANDONED', 'ESCALATED', 'TRANSFERRED', 'TIMEOUT', 'OTHER'];
      for (const disp of allowed) {
        assert.deepEqual(validatePayload('conversation.closed', { disposition: disp }), { ok: true });
      }
      assert.equal(validatePayload('conversation.closed', { disposition: 'UNKNOWN' }).ok, false);
      assert.equal(validatePayload('conversation.closed', {}).ok, false);
    });

    await t.test('session.started requires valid channel and provider_session_ref', () => {
      for (const ch of ['SMS', 'VOICE', 'EMAIL', 'CHAT']) {
        assert.deepEqual(validatePayload('session.started', { channel: ch, provider_session_ref: 'ref_1' }), { ok: true });
      }
      assert.equal(validatePayload('session.started', { channel: 'SLACK', provider_session_ref: 'ref_1' }).ok, false);
      assert.equal(validatePayload('session.started', { channel: 'SMS', provider_session_ref: '' }).ok, false);
      assert.equal(validatePayload('session.started', { channel: 'SMS' }).ok, false);
    });

    await t.test('session.ended requires valid reason and non-negative duration_ms', () => {
      const reasons = ['CALLER_HUNG_UP', 'AGENT_COMPLETED', 'TIMEOUT', 'ERROR', 'TRANSFERRED'];
      for (const r of reasons) {
        assert.deepEqual(validatePayload('session.ended', { reason: r, duration_ms: 1200 }), { ok: true });
      }
      assert.deepEqual(validatePayload('session.ended', { reason: 'TIMEOUT' }), { ok: true });
      assert.equal(validatePayload('session.ended', { reason: 'TIMEOUT', duration_ms: -1 }).ok, false);
      assert.equal(validatePayload('session.ended', { reason: 'DISCONNECT' }).ok, false);
    });

    await t.test('message.received requires message_id, body string, and attachment_ids array', () => {
      const good = { message_id: 'm_1', body: 'hello', attachment_ids: [] };
      assert.deepEqual(validatePayload('message.received', good), { ok: true });

      assert.equal(validatePayload('message.received', { message_id: '', body: 'hello', attachment_ids: [] }).ok, false);
      assert.equal(validatePayload('message.received', { message_id: 'm_1', body: 123, attachment_ids: [] }).ok, false);
      assert.equal(validatePayload('message.received', { message_id: 'm_1', body: 'hello', attachment_ids: [123] }).ok, false);
    });

    await t.test('message.sent requires message_id, body string, and evidence_refs array', () => {
      const good = { message_id: 'm_1', body: 'sent text', evidence_refs: ['evd_1'] };
      assert.deepEqual(validatePayload('message.sent', good), { ok: true });

      assert.equal(validatePayload('message.sent', { message_id: 'm_1', body: 'sent text' }).ok, false);
      assert.equal(validatePayload('message.sent', { message_id: 'm_1', body: 'sent text', evidence_refs: [null] }).ok, false);
    });

    await t.test('message.delivery_updated validates delivery_state and nullable provider_error_code', () => {
      const states = ['QUEUED', 'SENT', 'DELIVERED', 'UNDELIVERED', 'FAILED'];
      for (const st of states) {
        assert.deepEqual(validatePayload('message.delivery_updated', { message_id: 'm_1', delivery_state: st, provider_error_code: null }), { ok: true });
        assert.deepEqual(validatePayload('message.delivery_updated', { message_id: 'm_1', delivery_state: st, provider_error_code: 'ERR_30008' }), { ok: true });
      }
      assert.equal(validatePayload('message.delivery_updated', { message_id: 'm_1', delivery_state: 'DROPPED', provider_error_code: null }).ok, false);
      assert.equal(validatePayload('message.delivery_updated', { message_id: 'm_1', delivery_state: 'DELIVERED', provider_error_code: 123 }).ok, false);
    });

    await t.test('attachment.received validates attachment_id and optional metadata', () => {
      const minDoc = { attachment_id: 'att_123' };
      assert.deepEqual(validatePayload('attachment.received', minDoc), { ok: true });

      const fullDoc = { attachment_id: 'att_123', content_type: 'image/png', size_bytes: 4096, storage_uri: 's3://bucket/key' };
      assert.deepEqual(validatePayload('attachment.received', fullDoc), { ok: true });

      assert.equal(validatePayload('attachment.received', { attachment_id: '', size_bytes: -1 }).ok, false);
      assert.equal(validatePayload('attachment.received', {}).ok, false);
    });

    await t.test('csat.recorded validates integer score between 1 and 5 and nullable comment', () => {
      for (let s = 1; s <= 5; s++) {
        assert.deepEqual(validatePayload('csat.recorded', { score: s, comment: null }), { ok: true });
        assert.deepEqual(validatePayload('csat.recorded', { score: s, comment: `Score ${s}` }), { ok: true });
        assert.deepEqual(validatePayload('csat.recorded', { score: s }), { ok: true });
      }

      assert.equal(validatePayload('csat.recorded', { score: 0 }).ok, false);
      assert.equal(validatePayload('csat.recorded', { score: 6 }).ok, false);
      assert.equal(validatePayload('csat.recorded', { score: 3.5 }).ok, false);
      assert.equal(validatePayload('csat.recorded', { score: 4, comment: 123 }).ok, false);
    });

    await t.test('locale.changed validates language-region pattern on from and to', () => {
      const good1 = { from: 'en', to: 'es' };
      assert.deepEqual(validatePayload('locale.changed', good1), { ok: true });

      const good2 = { from: 'en-US', to: 'es-MX' };
      assert.deepEqual(validatePayload('locale.changed', good2), { ok: true });

      assert.equal(validatePayload('locale.changed', { from: 'EN', to: 'es' }).ok, false);
      assert.equal(validatePayload('locale.changed', { from: 'en-us', to: 'es-MX' }).ok, false);
      assert.equal(validatePayload('locale.changed', { from: 'eng', to: 'spa' }).ok, false);
      assert.equal(validatePayload('locale.changed', { from: 'en' }).ok, false);
    });
  });
});
