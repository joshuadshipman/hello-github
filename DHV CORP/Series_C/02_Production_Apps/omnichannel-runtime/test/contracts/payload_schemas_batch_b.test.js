'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  BATCH_A_TYPES,
  BATCH_B_TYPES,
  ALL_PAYLOAD_TYPES,
  PAYLOAD_SCHEMAS_DIR,
  payloadSchemaName,
  loadPayloadSchema,
  validatePayload,
  assertValidPayload
} = require('../../src/contracts/payload_schemas');

const { EVENT_TYPES } = require('../../src/contracts/event_types');

const FIXTURES_DIR = path.resolve(__dirname, '../fixtures/payloads');

function loadPayloadFixture(type, variant) {
  const file = path.join(FIXTURES_DIR, `${type}.${variant}.json`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

test('Event Payload Schemas, Batch B (OMNI-FND-019)', async (suite) => {
  await suite.test('Module structure, invariant and existence checks', async (t) => {
    await t.test('payload_schemas.js contains zero process.env occurrences', () => {
      const modPath = path.resolve(__dirname, '../../src/contracts/payload_schemas.js');
      const content = fs.readFileSync(modPath, 'utf8');
      assert.equal(content.match(/process\.env/g), null);
    });

    await t.test('all 15 Batch B schema files physically exist on disk with zero process.env', () => {
      assert.equal(BATCH_B_TYPES.length, 15);
      for (const type of BATCH_B_TYPES) {
        const schemaFile = path.join(PAYLOAD_SCHEMAS_DIR, payloadSchemaName(type));
        assert.ok(fs.existsSync(schemaFile), `Schema file must exist: ${schemaFile}`);
        const content = fs.readFileSync(schemaFile, 'utf8');
        assert.equal(content.match(/process\.env/g), null);
      }
    });

    await t.test('ALL_PAYLOAD_TYPES exactly equals EVENT_TYPES (25 total canonical types)', () => {
      assert.equal(EVENT_TYPES.length, 25);
      assert.equal(ALL_PAYLOAD_TYPES.length, 25);
      assert.equal(BATCH_A_TYPES.length + BATCH_B_TYPES.length, 25);

      for (const et of EVENT_TYPES) {
        assert.ok(ALL_PAYLOAD_TYPES.includes(et), `ALL_PAYLOAD_TYPES must include ${et}`);
      }
    });

    await t.test('EVERY canonical EVENT_TYPES entry compiles cleanly via loadPayloadSchema', () => {
      for (const type of EVENT_TYPES) {
        const schema = loadPayloadSchema(type);
        assert.ok(schema, `Schema for ${type} must compile and return`);
        assert.equal(schema.type, 'object');
        assert.equal(schema.additionalProperties, false);
      }
    });

    await t.test('payloadSchemaName maps Batch B types to <type>.schema.json', () => {
      for (const type of BATCH_B_TYPES) {
        assert.equal(payloadSchemaName(type), `${type}.schema.json`);
      }
    });
  });

  await suite.test('DoD: Fixture validations for all 15 Batch B event types', async (t) => {
    for (const type of BATCH_B_TYPES) {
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

  await suite.test('Specific constraint edge cases for Batch B event types', async (t) => {
    await t.test('speech.transcript_final validates text and confidence bounds', () => {
      assert.deepEqual(validatePayload('speech.transcript_final', { text: 'hello', confidence: 0 }), { ok: true });
      assert.deepEqual(validatePayload('speech.transcript_final', { text: 'hello', confidence: 1 }), { ok: true });
      assert.deepEqual(validatePayload('speech.transcript_final', { text: 'hello', confidence: 0.85 }), { ok: true });
      assert.deepEqual(validatePayload('speech.transcript_final', { text: 'hello', confidence: null }), { ok: true });

      assert.equal(validatePayload('speech.transcript_final', { text: 'hello', confidence: -0.1 }).ok, false);
      assert.equal(validatePayload('speech.transcript_final', { text: 'hello', confidence: 1.1 }).ok, false);
      assert.equal(validatePayload('speech.transcript_final', { text: 'hello' }).ok, false);
      assert.equal(validatePayload('speech.transcript_final', { confidence: 0.5 }).ok, false);
    });

    await t.test('speech.barge_in validates non-negative latency_ms or null', () => {
      assert.deepEqual(validatePayload('speech.barge_in', { latency_ms: 0 }), { ok: true });
      assert.deepEqual(validatePayload('speech.barge_in', { latency_ms: 250.5 }), { ok: true });
      assert.deepEqual(validatePayload('speech.barge_in', { latency_ms: null }), { ok: true });

      assert.equal(validatePayload('speech.barge_in', { latency_ms: -5 }).ok, false);
      assert.equal(validatePayload('speech.barge_in', {}).ok, false);
      assert.equal(validatePayload('speech.barge_in', { latency_ms: 'fast' }).ok, false);
    });

    await t.test('dtmf.received validates string digits pattern ^[0-9*#]+$', () => {
      assert.deepEqual(validatePayload('dtmf.received', { digits: '1' }), { ok: true });
      assert.deepEqual(validatePayload('dtmf.received', { digits: '1234567890' }), { ok: true });
      assert.deepEqual(validatePayload('dtmf.received', { digits: '*#' }), { ok: true });
      assert.deepEqual(validatePayload('dtmf.received', { digits: '9*1#' }), { ok: true });

      assert.equal(validatePayload('dtmf.received', { digits: '12A' }).ok, false);
      assert.equal(validatePayload('dtmf.received', { digits: '1 2' }).ok, false);
      assert.equal(validatePayload('dtmf.received', { digits: '' }).ok, false);
      assert.equal(validatePayload('dtmf.received', { digits: 123 }).ok, false);
    });

    await t.test('workflow.state_changed validates wfs_ prefix and from/to steps', () => {
      const good = { workflow_state_id: 'wfs_abc123', from_step: 'step1', to_step: 'step2' };
      assert.deepEqual(validatePayload('workflow.state_changed', good), { ok: true });

      const goodInit = { workflow_state_id: 'wfs_abc123', from_step: null, to_step: 'start' };
      assert.deepEqual(validatePayload('workflow.state_changed', goodInit), { ok: true });

      assert.equal(validatePayload('workflow.state_changed', { ...good, workflow_state_id: 'bad_123' }).ok, false);
      assert.equal(validatePayload('workflow.state_changed', { ...good, from_step: 123 }).ok, false);
      assert.equal(validatePayload('workflow.state_changed', { workflow_state_id: 'wfs_abc123', from_step: null }).ok, false);
    });

    await t.test('action.requested validates act_ prefix and required properties', () => {
      const good = { action_id: 'act_123', name: 'check_status', version: '1.0.0' };
      assert.deepEqual(validatePayload('action.requested', good), { ok: true });

      assert.equal(validatePayload('action.requested', { action_id: 'bad_123', name: 'check', version: '1' }).ok, false);
      assert.equal(validatePayload('action.requested', { action_id: 'act_123', name: '', version: '1' }).ok, false);
      assert.equal(validatePayload('action.requested', { action_id: 'act_123', name: 'check' }).ok, false);
    });

    await t.test('action.succeeded validates act_ and rcp_ prefixes', () => {
      const good = { action_id: 'act_123', receipt_id: 'rcp_456' };
      assert.deepEqual(validatePayload('action.succeeded', good), { ok: true });

      assert.equal(validatePayload('action.succeeded', { action_id: 'bad_123', receipt_id: 'rcp_456' }).ok, false);
      assert.equal(validatePayload('action.succeeded', { action_id: 'act_123', receipt_id: 'bad_456' }).ok, false);
    });

    await t.test('action.failed validates act_, rcp_ prefixes and error_code', () => {
      const good = { action_id: 'act_123', receipt_id: 'rcp_456', error_code: 'TIMEOUT' };
      assert.deepEqual(validatePayload('action.failed', good), { ok: true });

      assert.equal(validatePayload('action.failed', { action_id: 'act_123', receipt_id: 'rcp_456' }).ok, false);
      assert.equal(validatePayload('action.failed', { action_id: 'act_123', receipt_id: 'rcp_456', error_code: '' }).ok, false);
    });

    await t.test('guardian.evaluated validates stage and outcome enums', () => {
      const stages = ['PRE_PROMPT', 'POST_MODEL', 'PRE_ACTION', 'PRE_DELIVERY'];
      const outcomes = ['PASS', 'BLOCK', 'MODIFY', 'ESCALATE'];

      for (const stage of stages) {
        for (const outcome of outcomes) {
          assert.deepEqual(validatePayload('guardian.evaluated', { stage, outcome, findings: [] }), { ok: true });
        }
      }

      assert.equal(validatePayload('guardian.evaluated', { stage: 'UNKNOWN', outcome: 'PASS', findings: [] }).ok, false);
      assert.equal(validatePayload('guardian.evaluated', { stage: 'PRE_PROMPT', outcome: 'ALLOW', findings: [] }).ok, false);
      assert.equal(validatePayload('guardian.evaluated', { stage: 'PRE_PROMPT', outcome: 'PASS', findings: 'none' }).ok, false);
    });

    await t.test('escalation.raised validates esc_ prefix, reason_code, and severity', () => {
      const good = { escalation_id: 'esc_123', reason_code: 'EMERGENCY', severity: 'HIGH' };
      assert.deepEqual(validatePayload('escalation.raised', good), { ok: true });

      assert.equal(validatePayload('escalation.raised', { escalation_id: 'bad_123', reason_code: 'EMERGENCY', severity: 'HIGH' }).ok, false);
      assert.equal(validatePayload('escalation.raised', { escalation_id: 'esc_123', reason_code: '', severity: 'HIGH' }).ok, false);
    });

    await t.test('handoff.requested validates hnd_ prefix', () => {
      assert.deepEqual(validatePayload('handoff.requested', { handoff_id: 'hnd_123' }), { ok: true });
      assert.equal(validatePayload('handoff.requested', { handoff_id: 'bad_123' }).ok, false);
    });

    await t.test('handoff.accepted validates hnd_ prefix and operator_id', () => {
      assert.deepEqual(validatePayload('handoff.accepted', { handoff_id: 'hnd_123', operator_id: 'op_1' }), { ok: true });
      assert.equal(validatePayload('handoff.accepted', { handoff_id: 'bad_123', operator_id: 'op_1' }).ok, false);
      assert.equal(validatePayload('handoff.accepted', { handoff_id: 'hnd_123', operator_id: '' }).ok, false);
    });

    await t.test('handoff.completed validates hnd_ prefix and optional disposition', () => {
      assert.deepEqual(validatePayload('handoff.completed', { handoff_id: 'hnd_123' }), { ok: true });
      assert.deepEqual(validatePayload('handoff.completed', { handoff_id: 'hnd_123', disposition: 'RESOLVED' }), { ok: true });
      assert.equal(validatePayload('handoff.completed', { handoff_id: 'bad_123' }).ok, false);
    });

    await t.test('consent.granted and consent.revoked validate con_ prefix', () => {
      assert.deepEqual(validatePayload('consent.granted', { consent_id: 'con_123' }), { ok: true });
      assert.deepEqual(validatePayload('consent.revoked', { consent_id: 'con_123' }), { ok: true });

      assert.equal(validatePayload('consent.granted', { consent_id: 'bad_123' }).ok, false);
      assert.equal(validatePayload('consent.revoked', { consent_id: 'bad_123' }).ok, false);
    });

    await t.test('model.invoked validates inv_ prefix', () => {
      assert.deepEqual(validatePayload('model.invoked', { invocation_id: 'inv_123' }), { ok: true });
      assert.equal(validatePayload('model.invoked', { invocation_id: 'bad_123' }).ok, false);
    });
  });
});
