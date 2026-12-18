'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  customerLookupDef,
  createCustomerLookupHandler
} = require('../../../src/actions/definitions/customer_lookup');
const { createFakeSystemOfRecord } = require('../../../src/actions/connectors/fake_sor');
const { createActionRegistry } = require('../../../src/actions/registry');
const { createActionExecutor } = require('../../../src/actions/executor');
const { assertValid } = require('../../../src/contracts/validate');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

describe('Action: customer.lookup (OMNI-ACT-010)', () => {
  const tenantCtx = {
    tenantId: 'ten_lookup_test',
    roles: ['agent']
  };

  const seedCustomers = [
    {
      id: 'cust_alice_01',
      tenant_id: 'ten_lookup_test',
      first_name: 'Alice',
      last_name: 'Smith',
      name: 'Alice Smith',
      phone: '+15551234567',
      email: 'alice.smith@example.com',
      dob: '1985-04-12'
    },
    {
      id: 'cust_bob_02',
      tenant_id: 'ten_lookup_test',
      first_name: 'Bob',
      last_name: 'Smith',
      name: 'Bob Smith',
      phone: '+15559876543',
      email: 'bob.smith@example.com',
      dob: '1990-09-23'
    },
    {
      id: 'cust_charlie_03',
      tenant_id: 'ten_lookup_test',
      first_name: 'Charlie',
      last_name: 'Smith',
      name: 'Charlie Smith',
      phone: '+15553334444',
      email: 'charlie.smith@example.com',
      dob: '1978-11-05'
    }
  ];

  function createTestEnvironment(customSeed) {
    const fakeSor = createFakeSystemOfRecord({
      defaultTenant: 'ten_lookup_test',
      seedData: {
        ten_lookup_test: {
          customers: customSeed || seedCustomers,
          policies: [],
          claims: []
        }
      }
    });

    const registry = createActionRegistry();
    const handler = createCustomerLookupHandler({ connector: fakeSor });
    registry.register(customerLookupDef, handler);

    const executor = createActionExecutor({
      registry,
      connector: fakeSor
    });

    return { fakeSor, registry, handler, executor };
  }

  describe('Contract and Schema Compliance', () => {
    it('passes canonical action_definition schema validation', () => {
      assertValid('action_definition', customerLookupDef);
      assert.equal(customerLookupDef.name, 'customer.lookup');
      assert.equal(customerLookupDef.version, '1.0.0');
      assert.equal(customerLookupDef.risk, 'LOW');
      assert.equal(customerLookupDef.confirmation_policy, 'NONE');
      assert.equal(customerLookupDef.human_approval_required, false);
      assert.deepEqual(customerLookupDef.audit_fields, ['matches']);
    });
  });

  describe('Lookup Scenarios and Invariants', () => {
    it('returns { matches: 0, customer_ref: null } when no customer matches query', async () => {
      const { executor } = createTestEnvironment();

      const result = await executor.execute(tenantCtx, {
        name: 'customer.lookup',
        input: { phone: '+15550009999' }
      });

      assert.equal(result.ok, true);
      assert.equal(result.status, 'SUCCEEDED');
      assert.deepEqual(result.output, {
        matches: 0,
        customer_ref: null
      });

      // Receipt validation: external_ref is null, local_record_id provided
      assert.ok(result.receipt);
      assert.equal(result.receipt.outcome, 'SUCCESS');
      assert.equal(result.receipt.external_ref, null);
      assert.ok(result.receipt.evidence.local_record_id);
      assert.equal(result.receipt.evidence.matches, 0);
    });

    it('returns { matches: 1, customer_ref: id } when exactly one customer matches', async () => {
      const { executor } = createTestEnvironment();

      const result = await executor.execute(tenantCtx, {
        name: 'customer.lookup',
        input: { phone: '+15551234567' }
      });

      assert.equal(result.ok, true);
      assert.equal(result.status, 'SUCCEEDED');
      assert.deepEqual(result.output, {
        matches: 1,
        customer_ref: 'cust_alice_01'
      });

      // Receipt external_ref populated
      assert.ok(result.receipt);
      assert.equal(result.receipt.outcome, 'SUCCESS');
      assert.equal(result.receipt.external_ref, 'cust_alice_01');
      assert.equal(result.receipt.evidence.matches, 1);
    });

    it('INVARIANT: when matches > 1, NEVER auto-selects and sets customer_ref = null', async () => {
      const { executor } = createTestEnvironment();

      // Searching for "Smith" matches Alice, Bob, and Charlie (3 matches)
      const result = await executor.execute(tenantCtx, {
        name: 'customer.lookup',
        input: { name: 'Smith' }
      });

      assert.equal(result.ok, true);
      assert.equal(result.status, 'SUCCEEDED');
      assert.equal(result.output.matches, 3);
      assert.equal(result.output.customer_ref, null);

      // Receipt external_ref must be null, never guessing or auto-selecting
      assert.ok(result.receipt);
      assert.equal(result.receipt.external_ref, null);
      assert.ok(result.receipt.evidence.local_record_id);
      assert.equal(result.receipt.evidence.matches, 3);
    });

    it('INVARIANT: receipt evidence holds match count only ({ matches }) and NO PII', async () => {
      const { executor } = createTestEnvironment();
      const testPhone = '+15551234567';
      const testEmail = 'alice.smith@example.com';
      const testName = 'Alice Smith';

      const result = await executor.execute(tenantCtx, {
        name: 'customer.lookup',
        input: {
          phone: testPhone,
          email: testEmail,
          name: testName
        }
      });

      assert.equal(result.ok, true);
      const evidence = result.receipt.evidence;

      // Evidence contains match count
      assert.equal(evidence.matches, 1);

      // Strictly verify NO PII in evidence
      assert.equal(evidence.phone, undefined);
      assert.equal(evidence.email, undefined);
      assert.equal(evidence.name, undefined);
      assert.equal(evidence.dob, undefined);

      const evidenceJson = JSON.stringify(evidence);
      assert.equal(evidenceJson.includes(testPhone), false);
      assert.equal(evidenceJson.includes(testEmail), false);
      assert.equal(evidenceJson.includes('Alice'), false);
    });
  });

  describe('Configuration & Error Handling', () => {
    it('throws CONFIG_MISSING when connector is not provided', async () => {
      const handlerWithoutConnector = createCustomerLookupHandler({});
      const registry = createActionRegistry();
      registry.register(customerLookupDef, handlerWithoutConnector);
      const executor = createActionExecutor({ registry });

      const result = await executor.execute(tenantCtx, {
        name: 'customer.lookup',
        input: { phone: '123' }
      });

      assert.equal(result.ok, false);
      assert.equal(result.error.code, ERROR_CODES.CONFIG_MISSING);
    });

    it('throws VALIDATION_FAILED when connector does not implement findCustomer', async () => {
      const invalidConnector = {};
      const handler = createCustomerLookupHandler({ connector: invalidConnector });
      const registry = createActionRegistry();
      registry.register(customerLookupDef, handler);
      const executor = createActionExecutor({ registry });

      const result = await executor.execute(tenantCtx, {
        name: 'customer.lookup',
        input: { phone: '123' }
      });

      assert.equal(result.ok, false);
      assert.equal(result.error.code, ERROR_CODES.VALIDATION_FAILED);
    });

    it('propagates connector outage errors properly', async () => {
      const { fakeSor, executor } = createTestEnvironment();
      fakeSor.setOutage(true);

      const result = await executor.execute(tenantCtx, {
        name: 'customer.lookup',
        input: { phone: '+15551234567' }
      });

      assert.equal(result.ok, false);
      assert.equal(result.status, 'DEAD_LETTERED');
      assert.equal(result.error.code, ERROR_CODES.PROVIDER_UNAVAILABLE);
    });
  });

  describe('Multi-Tenant Isolation', () => {
    it('isolates customer lookups across tenants', async () => {
      const fakeSor = createFakeSystemOfRecord({
        seedData: {
          ten_company_x: {
            customers: [{ id: 'cust_x', name: 'Xavier', phone: '+15551111111' }],
            policies: [],
            claims: []
          },
          ten_company_y: {
            customers: [{ id: 'cust_y', name: 'Yolanda', phone: '+15552222222' }],
            policies: [],
            claims: []
          }
        }
      });

      const registry = createActionRegistry();
      registry.register(customerLookupDef, createCustomerLookupHandler({ connector: fakeSor }));
      const executor = createActionExecutor({ registry, connector: fakeSor });

      // Company X searching for Yolanda (+15552222222) returns 0 matches
      const resX = await executor.execute('ten_company_x', {
        name: 'customer.lookup',
        input: { phone: '+15552222222' }
      });
      assert.equal(resX.output.matches, 0);

      // Company Y searching for Yolanda returns 1 match
      const resY = await executor.execute('ten_company_y', {
        name: 'customer.lookup',
        input: { phone: '+15552222222' }
      });
      assert.equal(resY.output.matches, 1);
      assert.equal(resY.output.customer_ref, 'cust_y');
    });
  });
});
