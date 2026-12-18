'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  policyOrCaseLookupDef,
  createPolicyOrCaseLookupHandler,
  sanitizeAndRedactRecord,
  redactPiiValue,
  isCustomerVerified
} = require('../../../src/actions/definitions/policy_or_case_lookup');
const { createFakeSystemOfRecord } = require('../../../src/actions/connectors/fake_sor');
const { createActionRegistry } = require('../../../src/actions/registry');
const { createActionExecutor } = require('../../../src/actions/executor');
const { assertValid } = require('../../../src/contracts/validate');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

describe('Action: policy_or_case.lookup (OMNI-ACT-012)', () => {
  const tenantCtx = {
    tenantId: 'ten_lookup_test',
    roles: ['agent']
  };

  const seedPolicies = [
    {
      id: 'pol_auto_9901',
      customer_id: 'cus_alice_01',
      policy_number: 'PA-9901-TEX',
      coverage: 'COMPREHENSIVE',
      status: 'ACTIVE',
      effective_date: '2026-01-01',
      expiration_date: '2027-01-01',
      assigned_contact: {
        name: 'Sarah Connor',
        phone: '+15551234567'
      },
      ssn: '123-45-6789',
      credit_card: '4111-2222-3333-4444',
      bank_account: '9876543210'
    }
  ];

  const seedClaims = [
    {
      id: 'clm_auto_4401',
      customer_id: 'cus_alice_01',
      policy_id: 'pol_auto_9901',
      claim_number: 'CLM-4401-TEX',
      status: 'IN_REVIEW',
      incident_date: '2026-09-15',
      description: 'Minor collision at intersection',
      adjuster: 'Mark Vance',
      social_security: '987-65-4321',
      card_number: '5500-0000-0000-1234'
    }
  ];

  function createTestEnvironment() {
    const fakeSor = createFakeSystemOfRecord({
      defaultTenant: 'ten_lookup_test',
      seedData: {
        ten_lookup_test: {
          customers: [
            {
              id: 'cus_alice_01',
              tenant_id: 'ten_lookup_test',
              name: 'Alice Smith',
              verification_state: 'VERIFIED',
              identifier: { verified: true }
            }
          ],
          policies: seedPolicies,
          claims: seedClaims
        }
      }
    });

    const handler = createPolicyOrCaseLookupHandler({ connector: fakeSor });
    const registry = createActionRegistry();
    registry.register(policyOrCaseLookupDef, handler);

    const executor = createActionExecutor({
      registry,
      connector: fakeSor
    });

    return { fakeSor, handler, registry, executor };
  }

  describe('Contract and Schema Compliance', () => {
    it('passes canonical action_definition schema validation', () => {
      assertValid('action_definition', policyOrCaseLookupDef);
      assert.equal(policyOrCaseLookupDef.name, 'policy_or_case.lookup');
      assert.equal(policyOrCaseLookupDef.version, '1.0.0');
      assert.equal(policyOrCaseLookupDef.risk, 'LOW');
      assert.equal(policyOrCaseLookupDef.confirmation_policy, 'NONE');
      assert.equal(policyOrCaseLookupDef.required_permission, 'records.read');
      assert.equal(policyOrCaseLookupDef.human_approval_required, false);
      assert.deepEqual(policyOrCaseLookupDef.audit_fields, ['search_kind', 'found', 'protected']);
    });

    it('correctly detects verified and unverified customers', () => {
      assert.equal(isCustomerVerified({ verified: true }), true);
      assert.equal(isCustomerVerified({}, { customer: { verification_state: 'VERIFIED' } }), true);
      assert.equal(isCustomerVerified({}, { customer: { verification_state: 'UNVERIFIED' } }), false);
      assert.equal(isCustomerVerified({}, {}), false);
    });
  });

  describe('Verification Enforcement Gate', () => {
    it('refuses lookup with PERMISSION_DENIED if customer is not verified', async () => {
      const { handler } = createTestEnvironment();

      await assert.rejects(
        () => handler(
          { search_kind: 'POLICY', query: 'pol_auto_9901' },
          { tenantCtx, customer: { verification_state: 'UNVERIFIED' } }
        ),
        (err) => {
          assert.equal(err.code, ERROR_CODES.PERMISSION_DENIED);
          assert.match(err.message, /Customer must be VERIFIED/);
          return true;
        }
      );
    });

    it('refuses lookup when no customer verification context is provided', async () => {
      const { handler } = createTestEnvironment();

      await assert.rejects(
        () => handler(
          { search_kind: 'POLICY', query: 'pol_auto_9901' },
          { tenantCtx }
        ),
        (err) => {
          assert.equal(err.code, ERROR_CODES.PERMISSION_DENIED);
          return true;
        }
      );
    });
  });

  describe('Lookup Scenarios and Invariants', () => {
    it('looks up existing policy by ID and returns redacted protected record', async () => {
      const { handler } = createTestEnvironment();

      const ctx = {
        tenantCtx,
        customer: { id: 'cus_alice_01', verification_state: 'VERIFIED' },
        evidence: {}
      };

      const res = await handler(
        { search_kind: 'POLICY', query: 'pol_auto_9901' },
        ctx
      );

      assert.equal(res.found, true);
      assert.equal(res.protected, true);
      assert.ok(res.record);
      assert.equal(res.record.id, 'pol_auto_9901');
      assert.equal(res.record.status, 'ACTIVE');
      assert.equal(res.record.coverage, 'COMPREHENSIVE');
      assert.equal(res.record.protected, true);

      // Verify PII redactions
      assert.equal(res.record.ssn, '***-**-6789');
      assert.equal(res.record.credit_card, '**** **** **** 4444');
      assert.equal(res.record.bank_account, '*****3210');

      // Evidence invariant
      assert.equal(ctx.evidence.found, true);
      assert.equal(ctx.evidence.record_id, 'pol_auto_9901');
      assert.equal(ctx.evidence.search_kind, 'POLICY');
    });

    it('looks up existing policy by policy number', async () => {
      const { handler } = createTestEnvironment();

      const ctx = {
        tenantCtx,
        customer: { id: 'cus_alice_01', verification_state: 'VERIFIED' }
      };

      const res = await handler(
        { search_kind: 'POLICY', query: 'PA-9901-TEX' },
        ctx
      );

      assert.equal(res.found, true);
      assert.equal(res.record.id, 'pol_auto_9901');
      assert.equal(res.record.policy_number, 'PA-9901-TEX');
    });

    it('looks up existing claim by claim ID', async () => {
      const { handler } = createTestEnvironment();

      const ctx = {
        tenantCtx,
        customer: { id: 'cus_alice_01', verification_state: 'VERIFIED' }
      };

      const res = await handler(
        { search_kind: 'CLAIM', query: 'clm_auto_4401' },
        ctx
      );

      assert.equal(res.found, true);
      assert.equal(res.record.id, 'clm_auto_4401');
      assert.equal(res.record.status, 'IN_REVIEW');
      assert.equal(res.record.social_security, '***-**-4321');
      assert.equal(res.record.card_number, '**** **** **** 1234');
    });

    it('looks up policy or claim by customer reference', async () => {
      const { handler } = createTestEnvironment();

      const ctx = {
        tenantCtx,
        customer: { id: 'cus_alice_01', verification_state: 'VERIFIED' }
      };

      const res = await handler(
        { search_kind: 'CUSTOMER_REF', query: 'cus_alice_01' },
        ctx
      );

      assert.equal(res.found, true);
      assert.equal(res.record.id, 'pol_auto_9901');
      assert.equal(res.record.customer_id, 'cus_alice_01');
    });

    it('returns found: false and record: null for non-existent queries', async () => {
      const { handler } = createTestEnvironment();

      const ctx = {
        tenantCtx,
        customer: { id: 'cus_alice_01', verification_state: 'VERIFIED' },
        evidence: {}
      };

      const res = await handler(
        { search_kind: 'POLICY', query: 'non_existent_pol' },
        ctx
      );

      assert.equal(res.found, false);
      assert.equal(res.record, null);
      assert.equal(res.protected, true);
      assert.equal(ctx.evidence.found, false);
    });
  });

  describe('PII Redaction Functionality', () => {
    it('redacts SSN patterns embedded within arbitrary text', () => {
      assert.equal(redactPiiValue('Caller provided SSN 123-45-6789 on call'), 'Caller provided SSN ***-**-6789 on call');
      assert.equal(redactPiiValue('Credit card 4111-2222-3333-4444 on file'), 'Credit card **** **** **** 4444 on file');
    });

    it('sanitizes nested records and redacts financial tokens', () => {
      const raw = {
        id: 'pol_nested',
        status: 'ACTIVE',
        description: 'Customer with SSN 111-22-3333 filed note',
        bank_routing: '123456789',
        unapproved_token: 'should_be_stripped'
      };

      const sanitized = sanitizeAndRedactRecord(raw);
      assert.equal(sanitized.id, 'pol_nested');
      assert.equal(sanitized.status, 'ACTIVE');
      assert.equal(sanitized.description, 'Customer with SSN ***-**-3333 filed note');
      assert.equal(sanitized.bank_routing, '*****6789');
      assert.equal(sanitized.unapproved_token, undefined);
      assert.equal(sanitized.protected, true);
    });
  });

  describe('Input Validation', () => {
    it('rejects empty query with VALIDATION_FAILED', async () => {
      const { handler } = createTestEnvironment();
      await assert.rejects(
        () => handler(
          { search_kind: 'POLICY', query: '   ' },
          { tenantCtx, customer: { verification_state: 'VERIFIED' } }
        ),
        (err) => {
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.match(err.message, /query is required/);
          return true;
        }
      );
    });

    it('rejects unsupported search_kind with VALIDATION_FAILED', async () => {
      const { handler } = createTestEnvironment();
      await assert.rejects(
        () => handler(
          { search_kind: 'INVALID', query: '123' },
          { tenantCtx, customer: { verification_state: 'VERIFIED' } }
        ),
        (err) => {
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.match(err.message, /search_kind must be POLICY, CLAIM, or CUSTOMER_REF/);
          return true;
        }
      );
    });
  });

  describe('Executor Integration', () => {
    it('executes policy_or_case.lookup through createActionExecutor', async () => {
      const { executor } = createTestEnvironment();

      const result = await executor.execute(
        { ...tenantCtx, customer: { verification_state: 'VERIFIED' } },
        {
          name: 'policy_or_case.lookup',
          input: {
            search_kind: 'POLICY',
            query: 'pol_auto_9901',
            verified: true
          }
        }
      );

      assert.equal(result.ok, true);
      assert.equal(result.output.found, true);
      assert.equal(result.output.record.id, 'pol_auto_9901');
      assert.equal(result.output.record.status, 'ACTIVE');
      assert.equal(result.output.protected, true);

      // Verify receipt external_ref is record ID
      assert.ok(result.receipt);
      assert.equal(result.receipt.outcome, 'SUCCESS');
      assert.equal(result.receipt.external_ref, 'pol_auto_9901');
    });
  });
});
