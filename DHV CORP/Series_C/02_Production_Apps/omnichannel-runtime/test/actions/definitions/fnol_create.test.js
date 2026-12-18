'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {
  fnolCreateDef,
  createFnolCreateHandler,
  createFakeFnolConnector
} = require('../../../src/actions/definitions/fnol_create');
const { assertValid } = require('../../../src/contracts/validate');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

describe('Action: fnol.create (OMNI-ACT-015)', () => {
  const tenantCtx = Object.freeze({
    tenantId: 'ten_carrier_fnol',
    roles: ['claims_agent']
  });

  const validFnolInput = Object.freeze({
    caller_name: 'Sarah Connor',
    phone: '+14155552671',
    policy_number: 'POL-TX-2026-9901',
    vin: '1HGCR2F83HA123456',
    incident_date: '2026-10-01T14:30:00Z',
    incident_location: 'Interstate 35 near Exit 230, Austin, TX',
    vehicle_info: {
      year: 2022,
      make: 'Honda',
      model: 'Accord',
      color: 'Silver'
    },
    incident_summary: 'Rear-ended while stopped at traffic light; minor bumper damage; no injuries reported.',
    customer_confirmed: true,
    conversation_id: 'conv_fnol_live_771'
  });

  describe('Contract and Schema Compliance', () => {
    it('passes canonical action_definition schema validation', () => {
      assertValid('action_definition', fnolCreateDef);
      assert.equal(fnolCreateDef.name, 'fnol.create');
      assert.equal(fnolCreateDef.version, '1.0.0');
      assert.equal(fnolCreateDef.risk, 'HIGH');
      assert.equal(fnolCreateDef.confirmation_policy, 'CUSTOMER_CONFIRM');
      assert.equal(fnolCreateDef.required_permission, 'claims:create');
      assert.equal(fnolCreateDef.human_approval_required, false);
      assert.deepEqual(fnolCreateDef.idempotency.key_fields, ['tenant_id', 'conversation_id', 'incident_id']);
      assert.deepEqual(fnolCreateDef.audit_fields, ['claim_id', 'policy_number', 'vin', 'incident_date', 'ok']);
    });

    it('contains zero occurrences of process.env', () => {
      const srcPath = path.resolve(__dirname, '../../../src/actions/definitions/fnol_create.js');
      const src = fs.readFileSync(srcPath, 'utf8');
      assert.equal(src.includes('process.env'), false);
    });
  });

  describe('Happy Path Execution', () => {
    it('successfully processes valid confirmed FNOL intake and returns claim reference', async () => {
      const connector = createFakeFnolConnector();
      const handler = createFnolCreateHandler({ connector });
      const evidence = {};

      const result = await handler(validFnolInput, { tenantCtx, evidence });

      assert.equal(result.ok, true);
      assert.ok(result.claim_id.startsWith('clm_'));
      assert.equal(result.external_ref, result.claim_id);
      assert.ok(result.idempotency_key.includes('POL-TX-2026-9901'));
      assert.equal(evidence.claim_id, result.claim_id);
      assert.equal(evidence.external_ref, result.claim_id);
      assert.equal(evidence.policy_number, 'POL-TX-2026-9901');
      assert.equal(evidence.vin, '1HGCR2F83HA123456');

      const saved = connector.getIntake(result.claim_id);
      assert.ok(saved);
      assert.equal(saved.caller_name, 'Sarah Connor');
      assert.equal(saved.status, 'INTAKE_SUBMITTED');
    });

    it('accepts string vehicle_info and vin without policy_number', async () => {
      const connector = createFakeFnolConnector();
      const handler = createFnolCreateHandler({ connector });

      const input = {
        ...validFnolInput,
        policy_number: undefined,
        vin: '1HGCR2F83HA987654',
        vehicle_info: '2021 Ford F-150 Blue'
      };

      const result = await handler(input, { tenantCtx });
      assert.equal(result.ok, true);
      assert.ok(result.idempotency_key.includes('1HGCR2F83HA987654'));
    });

    it('accepts name alias for caller_name', async () => {
      const connector = createFakeFnolConnector();
      const handler = createFnolCreateHandler({ connector });

      const input = {
        ...validFnolInput,
        caller_name: undefined,
        name: 'John Connor'
      };

      const result = await handler(input, { tenantCtx });
      assert.equal(result.ok, true);
    });
  });

  describe('Customer Confirmation Policy Enforcement', () => {
    it('refuses with VALIDATION_FAILED when customer_confirmed is false', async () => {
      const handler = createFnolCreateHandler();

      const input = {
        ...validFnolInput,
        customer_confirmed: false
      };

      await assert.rejects(
        async () => handler(input, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.ok(err.details.unconfirmed_fields.includes('customer_confirmed'));
          return true;
        }
      );
    });

    it('refuses with VALIDATION_FAILED when customer_confirmed is omitted', async () => {
      const handler = createFnolCreateHandler();

      const input = { ...validFnolInput };
      delete input.customer_confirmed;

      await assert.rejects(
        async () => handler(input, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.ok(err.details.unconfirmed_fields.includes('customer_confirmed'));
          return true;
        }
      );
    });
  });

  describe('Missing Required Fields Refusal (Never Substitute Defaults)', () => {
    it('refuses on non-object input', async () => {
      const handler = createFnolCreateHandler();
      await assert.rejects(
        async () => handler(null, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          return true;
        }
      );
    });

    it('refuses and lists missing caller_name', async () => {
      const handler = createFnolCreateHandler();
      const input = { ...validFnolInput, caller_name: '', name: undefined };

      await assert.rejects(
        async () => handler(input, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.ok(err.details.missing_fields.includes('caller_name'));
          return true;
        }
      );
    });

    it('refuses and lists missing phone', async () => {
      const handler = createFnolCreateHandler();
      const input = { ...validFnolInput, phone: '   ' };

      await assert.rejects(
        async () => handler(input, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.ok(err.details.missing_fields.includes('phone'));
          return true;
        }
      );
    });

    it('refuses when both policy_number and vin are missing', async () => {
      const handler = createFnolCreateHandler();
      const input = {
        ...validFnolInput,
        policy_number: undefined,
        vin: ''
      };

      await assert.rejects(
        async () => handler(input, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.ok(err.details.missing_fields.includes('policy_number or vin'));
          return true;
        }
      );
    });

    it('refuses and lists missing incident_date and location', async () => {
      const handler = createFnolCreateHandler();
      const input = {
        ...validFnolInput,
        incident_date: '',
        incident_location: undefined
      };

      await assert.rejects(
        async () => handler(input, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.ok(err.details.missing_fields.includes('incident_date'));
          assert.ok(err.details.missing_fields.includes('incident_location'));
          return true;
        }
      );
    });

    it('refuses and lists missing vehicle_info and incident_summary', async () => {
      const handler = createFnolCreateHandler();
      const input = {
        ...validFnolInput,
        vehicle_info: {},
        incident_summary: '   '
      };

      await assert.rejects(
        async () => handler(input, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.ok(err.details.missing_fields.includes('vehicle_info'));
          assert.ok(err.details.missing_fields.includes('incident_summary'));
          return true;
        }
      );
    });

    it('accumulates multiple missing fields and unconfirmed status in a single refusal', async () => {
      const handler = createFnolCreateHandler();
      const input = {
        customer_confirmed: false
      };

      await assert.rejects(
        async () => handler(input, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.ok(err.details.unconfirmed_fields.includes('customer_confirmed'));
          assert.ok(err.details.missing_fields.includes('caller_name'));
          assert.ok(err.details.missing_fields.includes('phone'));
          assert.ok(err.details.missing_fields.includes('policy_number or vin'));
          assert.ok(err.details.missing_fields.includes('incident_date'));
          return true;
        }
      );
    });
  });

  describe('Downstream Connector Failure Propagation', () => {
    it('propagates downstream connector failures transparently', async () => {
      const connector = createFakeFnolConnector({
        shouldFail: true,
        errorCode: ERROR_CODES.PROVIDER_UNAVAILABLE,
        errorMessage: 'Guidewire ClaimCenter service unreachable'
      });
      const handler = createFnolCreateHandler({ connector });

      await assert.rejects(
        async () => handler(validFnolInput, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.PROVIDER_UNAVAILABLE);
          assert.ok(err.message.includes('Guidewire ClaimCenter'));
          return true;
        }
      );
    });

    it('throws CONFIG_MISSING when connector does not implement createIntake', async () => {
      const handler = createFnolCreateHandler({ connector: {} });

      await assert.rejects(
        async () => handler(validFnolInput, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.CONFIG_MISSING);
          return true;
        }
      );
    });
  });
});
