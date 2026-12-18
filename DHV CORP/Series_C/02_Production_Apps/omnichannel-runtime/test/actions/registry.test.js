'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');

const { createActionRegistry } = require('../../src/actions/registry');
const { validate } = require('../../src/contracts/validate');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

const validDef = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../fixtures/action_definition.valid.json'), 'utf8')
);
const invalidMissingRisk = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../fixtures/action_definition.invalid_missing_risk.json'), 'utf8')
);
const invalidPolicy = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../fixtures/action_definition.invalid_policy.json'), 'utf8')
);

describe('Action Definition Schema & Fixtures', () => {
  it('validates a complete and compliant action definition fixture', () => {
    const res = validate('action_definition', validDef);
    assert.equal(res.ok, true, `Validation failed: ${JSON.stringify(res.errors)}`);
  });

  it('rejects an action definition missing the required "risk" field', () => {
    const res = validate('action_definition', invalidMissingRisk);
    assert.equal(res.ok, false);
    const hasRiskError = res.errors.some(
      (e) => e.message.includes("'risk'") || e.path === '/risk'
    );
    assert.equal(hasRiskError, true);
  });

  it('rejects an action definition with an invalid confirmation_policy enum value', () => {
    const res = validate('action_definition', invalidPolicy);
    assert.equal(res.ok, false);
    const hasPolicyError = res.errors.some(
      (e) => e.path === '/confirmation_policy' || e.message.includes('allowed values')
    );
    assert.equal(hasPolicyError, true);
  });
});

describe('Action Registry', () => {
  it('creates an action registry instance with expected methods', () => {
    const registry = createActionRegistry();
    assert.equal(typeof registry.register, 'function');
    assert.equal(typeof registry.get, 'function');
    assert.equal(typeof registry.list, 'function');
    assert.equal(typeof registry.setEnabled, 'function');
    assert.equal(typeof registry.isEnabled, 'function');
  });

  it('successfully registers a valid action definition and handler', async () => {
    const registry = createActionRegistry();
    let handlerInvoked = false;

    const handler = async (input) => {
      handlerInvoked = true;
      return { booking_id: 'bk_123', status: 'CONFIRMED' };
    };

    const entry = registry.register(validDef, handler);
    assert.ok(entry);
    assert.equal(entry.def.name, 'book_appointment');
    assert.equal(entry.def.version, '1.0.0');
    assert.equal(typeof entry.handler, 'function');
    assert.equal(typeof entry.validateInput, 'function');
    assert.equal(typeof entry.validateOutput, 'function');

    // Test compiled IO validators
    assert.equal(entry.validateInput({ customer_id: 'cust_1', slot_time: '2026-10-02T10:00:00Z' }), true);
    assert.equal(entry.validateInput({ customer_id: 'cust_1' }), false);

    assert.equal(entry.validateOutput({ booking_id: 'bk_123', status: 'CONFIRMED' }), true);
    assert.equal(entry.validateOutput({ booking_id: 'bk_123' }), false);

    // Invoke handler
    const result = await entry.handler({ customer_id: 'cust_1', slot_time: '2026-10-02T10:00:00Z' });
    assert.equal(handlerInvoked, true);
    assert.equal(result.booking_id, 'bk_123');
  });

  it('rejects registration when definition is not an object', () => {
    const registry = createActionRegistry();
    assert.throws(
      () => registry.register(null, () => {}),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });

  it('rejects registration when handler is not a function', () => {
    const registry = createActionRegistry();
    assert.throws(
      () => registry.register(validDef, 'not-a-function'),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });

  it('rejects registration of an invalid action definition schema', () => {
    const registry = createActionRegistry();
    assert.throws(
      () => registry.register(invalidMissingRisk, () => {}),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    assert.throws(
      () => registry.register(invalidPolicy, () => {}),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });

  it('rejects registration when input_schema is invalid JSON schema', () => {
    const registry = createActionRegistry();
    const badSchemaDef = {
      ...validDef,
      input_schema: {
        type: 'invalid_type_name_here'
      }
    };
    assert.throws(
      () => registry.register(badSchemaDef, () => {}),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });

  it('rejects registration when output_schema is invalid JSON schema', () => {
    const registry = createActionRegistry();
    const badSchemaDef = {
      ...validDef,
      output_schema: {
        type: 12345
      }
    };
    assert.throws(
      () => registry.register(badSchemaDef, () => {}),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });

  it('retrieves registered action by name and version with get()', () => {
    const registry = createActionRegistry();
    const handler = () => {};
    registry.register(validDef, handler);

    const action = registry.get('book_appointment', '1.0.0');
    assert.ok(action);
    assert.equal(action.def.name, 'book_appointment');
    assert.equal(action.def.version, '1.0.0');
    assert.equal(action.handler, handler);

    // Omitted version retrieves latest registered version
    const latest = registry.get('book_appointment');
    assert.ok(latest);
    assert.equal(latest.def.version, '1.0.0');

    // Unknown action returns null
    assert.equal(registry.get('non_existent', '1.0.0'), null);
    assert.equal(registry.get('book_appointment', '2.0.0'), null);
    assert.equal(registry.get(''), null);
    assert.equal(registry.get(null), null);
  });

  it('supports versioned registration and retrieval', () => {
    const registry = createActionRegistry();
    const defV1 = { ...validDef, version: '1.0.0' };
    const defV2 = { ...validDef, version: '2.0.0' };

    registry.register(defV1, () => 'v1');
    registry.register(defV2, () => 'v2');

    const v1 = registry.get('book_appointment', '1.0.0');
    const v2 = registry.get('book_appointment', '2.0.0');
    const latest = registry.get('book_appointment');

    assert.equal(v1.handler(), 'v1');
    assert.equal(v2.handler(), 'v2');
    assert.equal(latest.handler(), 'v2');
  });

  it('lists registered action summaries with list()', () => {
    const registry = createActionRegistry();
    assert.deepEqual(registry.list(), []);

    registry.register(validDef, () => {});

    const cancelDef = {
      ...validDef,
      name: 'cancel_appointment',
      version: '1.0.0',
      risk: 'HIGH',
      confirmation_policy: 'HUMAN_APPROVAL',
      required_permission: 'appointments:cancel',
      human_approval_required: true
    };
    registry.register(cancelDef, () => {});

    const list = registry.list();
    assert.equal(list.length, 2);

    const book = list.find((a) => a.name === 'book_appointment');
    assert.ok(book);
    assert.equal(book.version, '1.0.0');
    assert.equal(book.risk, 'MEDIUM');
    assert.equal(book.confirmation_policy, 'CUSTOMER_CONFIRM');
    assert.equal(book.required_permission, 'appointments:write');
    assert.equal(book.human_approval_required, false);

    const cancel = list.find((a) => a.name === 'cancel_appointment');
    assert.ok(cancel);
    assert.equal(cancel.version, '1.0.0');
    assert.equal(cancel.risk, 'HIGH');
    assert.equal(cancel.confirmation_policy, 'HUMAN_APPROVAL');
    assert.equal(cancel.required_permission, 'appointments:cancel');
    assert.equal(cancel.human_approval_required, true);
  });

  it('manages multi-tenant enabled state with setEnabled() and isEnabled()', () => {
    const registry = createActionRegistry();
    registry.register(validDef, () => {});

    const tenantA = 'ten_tenant_alpha';
    const tenantB = 'ten_tenant_bravo';
    const actionName = 'book_appointment';

    // Default is true for all tenants
    assert.equal(registry.isEnabled(tenantA, actionName), true);
    assert.equal(registry.isEnabled(tenantB, actionName), true);

    // Disable for tenantA only
    registry.setEnabled(tenantA, actionName, false);
    assert.equal(registry.isEnabled(tenantA, actionName), false);
    assert.equal(registry.isEnabled(tenantB, actionName), true); // Tenant B unaffected

    // Re-enable for tenantA
    registry.setEnabled(tenantA, actionName, true);
    assert.equal(registry.isEnabled(tenantA, actionName), true);

    // Edge cases for setEnabled
    assert.throws(
      () => registry.setEnabled('', actionName, false),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
    assert.throws(
      () => registry.setEnabled(tenantA, '', false),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Edge cases for isEnabled
    assert.equal(registry.isEnabled('', actionName), false);
    assert.equal(registry.isEnabled(tenantA, ''), false);
  });
});
