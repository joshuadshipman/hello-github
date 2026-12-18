'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

const { createReceiptWriter, canonicalJson, computeDigest } = require('../../src/actions/receipts');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');
const { fixedClock } = require('../../src/contracts/clock');

describe('Action Receipt Writer', () => {
  const dummyAction = {
    action_id: 'act_12345678-1234-4234-8234-123456789abc',
    tenant_id: 'ten_tenant_alpha',
    name: 'book_appointment'
  };

  it('computes deterministic digests using canonicalJson', () => {
    const obj1 = { b: 2, a: 1 };
    const obj2 = { a: 1, b: 2 };
    assert.equal(canonicalJson(obj1), '{"a":1,"b":2}');
    assert.equal(canonicalJson(obj2), '{"a":1,"b":2}');
    assert.equal(computeDigest(obj1), computeDigest(obj2));

    const expectedDigest = crypto.createHash('sha256').update('{"a":1,"b":2}').digest('hex');
    assert.equal(computeDigest(obj1), expectedDigest);
  });

  it('creates a SUCCESS receipt with externalRef', () => {
    const clock = fixedClock('2026-10-02T12:00:00.000Z');
    const writer = createReceiptWriter({ clock });

    const reqPayload = { slot: '10:00', client: 'Alice' };
    const resPayload = { confirmationNumber: 'CONF-999' };

    const receipt = writer.success({
      action: dummyAction,
      attempt: 1,
      externalSystem: 'google_calendar',
      externalRef: 'gcal_event_998877',
      request: reqPayload,
      response: resPayload,
      evidence: { latency_ms: 120 }
    });

    assert.ok(receipt);
    assert.ok(receipt.receipt_id.startsWith('rcp_'));
    assert.equal(receipt.action_id, dummyAction.action_id);
    assert.equal(receipt.tenant_id, dummyAction.tenant_id);
    assert.equal(receipt.outcome, 'SUCCESS');
    assert.equal(receipt.external_system, 'google_calendar');
    assert.equal(receipt.external_ref, 'gcal_event_998877');
    assert.equal(receipt.request_digest, computeDigest(reqPayload));
    assert.equal(receipt.response_digest, computeDigest(resPayload));
    assert.equal(receipt.attempt, 1);
    assert.equal(receipt.error, null);
    assert.equal(receipt.evidence.latency_ms, 120);
    assert.equal(receipt.issued_at, '2026-10-02T12:00:00.000Z');
  });

  it('creates a SUCCESS receipt with evidence.local_record_id (externalRef null)', () => {
    const writer = createReceiptWriter();

    const receipt = writer.success({
      action: dummyAction,
      attempt: 2,
      externalSystem: 'internal_db',
      externalRef: null,
      request: { user_id: 'u1' },
      evidence: { local_record_id: 'rec_loc_5544' }
    });

    assert.ok(receipt);
    assert.equal(receipt.outcome, 'SUCCESS');
    assert.equal(receipt.external_ref, null);
    assert.equal(receipt.evidence.local_record_id, 'rec_loc_5544');
    assert.equal(receipt.attempt, 2);
  });

  it('throws when SUCCESS receipt has neither externalRef nor evidence.local_record_id', () => {
    const writer = createReceiptWriter();

    assert.throws(
      () => {
        writer.success({
          action: dummyAction,
          attempt: 1,
          externalSystem: 'external_api',
          externalRef: null,
          request: {},
          evidence: { notes: 'missing local_record_id' }
        });
      },
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });

  it('creates a FAILURE receipt with error details', () => {
    const clock = fixedClock('2026-10-02T12:30:00.000Z');
    const writer = createReceiptWriter({ clock });

    const receipt = writer.failure({
      action: dummyAction,
      attempt: 1,
      externalSystem: 'stripe_billing',
      request: { amount: 5000 },
      error: { code: 'CARD_DECLINED', message: 'Insufficient funds on credit card' },
      evidence: { trace_id: 'tr_112233' }
    });

    assert.ok(receipt);
    assert.ok(receipt.receipt_id.startsWith('rcp_'));
    assert.equal(receipt.outcome, 'FAILURE');
    assert.equal(receipt.external_system, 'stripe_billing');
    assert.equal(receipt.external_ref, null);
    assert.equal(receipt.error.code, 'CARD_DECLINED');
    assert.equal(receipt.error.message, 'Insufficient funds on credit card');
    assert.equal(receipt.evidence.trace_id, 'tr_112233');
    assert.equal(receipt.issued_at, '2026-10-02T12:30:00.000Z');
  });

  it('creates a FAILURE receipt with string error', () => {
    const writer = createReceiptWriter();

    const receipt = writer.failure({
      action: dummyAction,
      attempt: 1,
      externalSystem: 'twilio_sms',
      error: 'Connection timed out'
    });

    assert.equal(receipt.outcome, 'FAILURE');
    assert.equal(receipt.error.code, 'ACTION_FAILED');
    assert.equal(receipt.error.message, 'Connection timed out');
  });

  it('enforces immutability: putting or generating duplicate receipt_id throws IDEMPOTENCY_CONFLICT', () => {
    const writer = createReceiptWriter();
    const fixedId = 'rcp_fixed_test_id_12345';

    const r1 = writer.success({
      action: dummyAction,
      externalSystem: 'salesforce',
      externalRef: 'sf_001',
      receiptId: fixedId
    });
    assert.equal(r1.receipt_id, fixedId);

    // Attempting to overwrite or store again with same receiptId must throw
    assert.throws(
      () => {
        writer.success({
          action: dummyAction,
          externalSystem: 'salesforce',
          externalRef: 'sf_002',
          receiptId: fixedId
        });
      },
      (err) => err instanceof OmniError && err.code === ERROR_CODES.IDEMPOTENCY_CONFLICT
    );

    assert.throws(
      () => {
        writer.put(r1);
      },
      (err) => err instanceof OmniError && err.code === ERROR_CODES.IDEMPOTENCY_CONFLICT
    );
  });

  it('tracks hasSuccessReceipt properly for tenants and actions', () => {
    const writer = createReceiptWriter();
    const actionA = {
      action_id: 'act_aaaaaaaa-1111-2222-3333-444455556666',
      tenant_id: 'ten_tenant_alpha'
    };
    const actionB = {
      action_id: 'act_bbbbbbbb-1111-2222-3333-444455556666',
      tenant_id: 'ten_tenant_bravo'
    };

    assert.equal(writer.hasSuccessReceipt(actionA.tenant_id, actionA.action_id), false);
    assert.equal(writer.hasSuccessReceipt(actionB.tenant_id, actionB.action_id), false);

    // Failure receipt does NOT mark success
    writer.failure({
      action: actionA,
      externalSystem: 'crm',
      error: 'Network failure'
    });
    assert.equal(writer.hasSuccessReceipt(actionA.tenant_id, actionA.action_id), false);

    // Success receipt marks success
    writer.success({
      action: actionA,
      externalSystem: 'crm',
      externalRef: 'crm_9988'
    });
    assert.equal(writer.hasSuccessReceipt(actionA.tenant_id, actionA.action_id), true);
    assert.equal(writer.hasSuccessReceipt(actionB.tenant_id, actionB.action_id), false); // Tenant B remains false
  });

  it('retrieves receipts with tenant isolation via getReceipt', () => {
    const writer = createReceiptWriter();
    const receipt = writer.success({
      action: dummyAction,
      externalSystem: 'external_svc',
      externalRef: 'ref_123'
    });

    // Valid retrieval by owning tenant
    const retrieved = writer.getReceipt('ten_tenant_alpha', receipt.receipt_id);
    assert.ok(retrieved);
    assert.equal(retrieved.receipt_id, receipt.receipt_id);

    // Unknown receipt returns null
    assert.equal(writer.getReceipt('ten_tenant_alpha', 'rcp_non_existent'), null);

    // Retrieval by another tenant throws TENANT_SCOPE_VIOLATION
    assert.throws(
      () => {
        writer.getReceipt('ten_intruder', receipt.receipt_id);
      },
      (err) => err instanceof OmniError && err.code === ERROR_CODES.TENANT_SCOPE_VIOLATION
    );
  });

  it('validates required inputs for success and failure', () => {
    const writer = createReceiptWriter();

    assert.throws(
      () => writer.success({ action: null }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    assert.throws(
      () => writer.success({ action: { action_id: 'act_1' } }), // missing tenant_id
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    assert.throws(
      () => writer.success({ action: dummyAction, externalSystem: '' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    assert.throws(
      () => writer.failure({ action: null }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });
});
