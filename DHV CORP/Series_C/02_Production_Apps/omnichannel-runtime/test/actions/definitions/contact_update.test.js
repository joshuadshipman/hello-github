'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  contactUpdateDef,
  createContactUpdateHandler,
  createFakeContactConnector,
  formatContactReadback,
  maskSensitiveFields,
  deriveContactUpdateCompensation,
  isCustomerVerified
} = require('../../../src/actions/definitions/contact_update');
const { createActionRegistry } = require('../../../src/actions/registry');
const { assertValid } = require('../../../src/contracts/validate');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

describe('Action: contact.update (OMNI-ACT-016)', () => {
  const tenantCtx = Object.freeze({
    tenantId: 'ten_contact_prod',
    roles: ['agent']
  });

  const baseContact = Object.freeze({
    id: 'cnt_1001',
    first_name: 'Alice',
    last_name: 'Smith',
    phone: '+15551112222',
    email: 'alice.smith@example.com',
    address: '123 Main St, Austin, TX 78701'
  });

  describe('Contract and Schema Compliance', () => {
    it('passes canonical action_definition schema validation', () => {
      assertValid('action_definition', contactUpdateDef);
      assert.equal(contactUpdateDef.name, 'contact.update');
      assert.equal(contactUpdateDef.version, '1.0.0');
      assert.equal(contactUpdateDef.risk, 'MEDIUM');
      assert.equal(contactUpdateDef.confirmation_policy, 'CUSTOMER_CONFIRM');
      assert.equal(contactUpdateDef.required_permission, 'contacts:update');
      assert.equal(contactUpdateDef.human_approval_required, false);
      assert.deepEqual(contactUpdateDef.compensation, { action: 'contact.update' });
      assert.deepEqual(contactUpdateDef.idempotency.key_fields, ['contact_id', 'conversation_id']);
      assert.deepEqual(contactUpdateDef.audit_fields, [
        'contact_id',
        'fields_to_update',
        'customer_confirmed',
        'ok'
      ]);
    });

    it('registers cleanly into ActionRegistry with compiled IO schemas', () => {
      const registry = createActionRegistry();
      const handler = createContactUpdateHandler();
      const entry = registry.register(contactUpdateDef, handler);

      assert.ok(entry);
      assert.equal(typeof entry.validateInput, 'function');
      assert.equal(typeof entry.validateOutput, 'function');
    });

    it('contains zero occurrences of process.env and console.*', () => {
      const srcPath = path.resolve(__dirname, '../../../src/actions/definitions/contact_update.js');
      const src = fs.readFileSync(srcPath, 'utf8');
      assert.equal(src.includes('process.env'), false);
      assert.equal(/console\s*\.\s*(log|error|warn|info|debug)/.test(src), false);
    });
  });

  describe('Verification Requirement (VERIFIED)', () => {
    it('refuses execution if customer is not VERIFIED with PERMISSION_DENIED', async () => {
      const connector = createFakeContactConnector({
        seedContacts: [[baseContact.id, { ...baseContact }]]
      });
      const handler = createContactUpdateHandler({ connector });

      const input = {
        tenant_id: 'ten_contact_prod',
        conversation_id: 'cnv_test_01',
        contact_id: baseContact.id,
        fields_to_update: { phone: '+15559998888' },
        customer_confirmed: true,
        verification_state: 'UNVERIFIED'
      };

      await assert.rejects(
        async () => {
          await handler(input, { tenantCtx, customer: { verification_state: 'PENDING' } });
        },
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.PERMISSION_DENIED);
          assert.match(err.message, /Customer must be VERIFIED/);
          return true;
        }
      );
    });

    it('allows execution when customer verification_state is VERIFIED in input or ctx', async () => {
      const connector = createFakeContactConnector({
        seedContacts: [[baseContact.id, { ...baseContact }]]
      });
      const handler = createContactUpdateHandler({ connector });

      const input = {
        tenant_id: 'ten_contact_prod',
        conversation_id: 'cnv_test_01',
        contact_id: baseContact.id,
        fields_to_update: { phone: '+15559998888' },
        customer_confirmed: true,
        verification_state: 'VERIFIED'
      };

      const result = await handler(input, { tenantCtx });
      assert.equal(result.ok, true);
      assert.equal(result.status, 'UPDATED');
    });
  });

  describe('Confirmation Policy (CUSTOMER_CONFIRM) & Field Validation', () => {
    it('refuses execution when customer_confirmed is false or missing', async () => {
      const connector = createFakeContactConnector({
        seedContacts: [[baseContact.id, { ...baseContact }]]
      });
      const handler = createContactUpdateHandler({ connector });

      const input = {
        tenant_id: 'ten_contact_prod',
        conversation_id: 'cnv_test_01',
        contact_id: baseContact.id,
        fields_to_update: { phone: '+15559998888' },
        customer_confirmed: false,
        verification_state: 'VERIFIED'
      };

      await assert.rejects(
        async () => {
          await handler(input, { tenantCtx });
        },
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.match(err.message, /Customer confirmation is required/);
          return true;
        }
      );
    });

    it('refuses execution when tenant_id is missing', async () => {
      const handler = createContactUpdateHandler();
      const input = {
        conversation_id: 'cnv_test_01',
        contact_id: baseContact.id,
        fields_to_update: { phone: '+15559998888' },
        customer_confirmed: true,
        verification_state: 'VERIFIED'
      };

      await assert.rejects(
        async () => {
          await handler(input, {});
        },
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.match(err.message, /tenant_id is required/);
          return true;
        }
      );
    });

    it('refuses execution when conversation_id is missing', async () => {
      const handler = createContactUpdateHandler();
      const input = {
        tenant_id: 'ten_contact_prod',
        contact_id: baseContact.id,
        fields_to_update: { phone: '+15559998888' },
        customer_confirmed: true,
        verification_state: 'VERIFIED'
      };

      await assert.rejects(
        async () => {
          await handler(input, { tenantCtx });
        },
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.match(err.message, /conversation_id is required/);
          return true;
        }
      );
    });

    it('refuses execution when contact_id is missing', async () => {
      const handler = createContactUpdateHandler();
      const input = {
        tenant_id: 'ten_contact_prod',
        conversation_id: 'cnv_test_01',
        fields_to_update: { phone: '+15559998888' },
        customer_confirmed: true,
        verification_state: 'VERIFIED'
      };

      await assert.rejects(
        async () => {
          await handler(input, { tenantCtx });
        },
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.match(err.message, /contact_id is required/);
          return true;
        }
      );
    });

    it('refuses execution when fields_to_update is empty or missing', async () => {
      const handler = createContactUpdateHandler();
      const input = {
        tenant_id: 'ten_contact_prod',
        conversation_id: 'cnv_test_01',
        contact_id: baseContact.id,
        fields_to_update: {},
        customer_confirmed: true,
        verification_state: 'VERIFIED'
      };

      await assert.rejects(
        async () => {
          await handler(input, { tenantCtx });
        },
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.match(err.message, /fields_to_update must be a non-empty object/);
          return true;
        }
      );
    });
  });

  describe('Read-Back of the New Value', () => {
    it('generates verbal read-back text for updated values', async () => {
      const connector = createFakeContactConnector({
        seedContacts: [[baseContact.id, { ...baseContact }]]
      });
      const handler = createContactUpdateHandler({ connector });

      const input = {
        tenant_id: 'ten_contact_prod',
        conversation_id: 'cnv_test_01',
        contact_id: baseContact.id,
        fields_to_update: {
          phone: '+15559998888',
          email: 'alice.new@example.com'
        },
        customer_confirmed: true,
        verification_state: 'VERIFIED'
      };

      const result = await handler(input, { tenantCtx });
      assert.ok(result.read_back);
      assert.match(result.read_back, /phone is \+15559998888/);
      assert.match(result.read_back, /email is alice\.new@example\.com/);
    });
  });

  describe('Compensation Action & Receipt Evidence', () => {
    it('captures previous values in output and evidence for compensation', async () => {
      const connector = createFakeContactConnector({
        seedContacts: [[baseContact.id, { ...baseContact }]]
      });
      const handler = createContactUpdateHandler({ connector });
      const evidence = {};

      const input = {
        tenant_id: 'ten_contact_prod',
        conversation_id: 'cnv_test_01',
        contact_id: baseContact.id,
        fields_to_update: {
          phone: '+15559998888',
          email: 'alice.updated@example.com'
        },
        customer_confirmed: true,
        verification_state: 'VERIFIED'
      };

      const result = await handler(input, { tenantCtx, evidence });
      assert.equal(result.ok, true);

      // Verify previous values captured
      assert.equal(result.previous_fields.phone, baseContact.phone);
      assert.equal(result.previous_fields.email, baseContact.email);

      // Verify evidence captured and masked in logs
      assert.ok(evidence.previous_fields);
      assert.match(evidence.previous_fields.phone, /\*\*\*-\*\*\*-\d{4}/);
      assert.match(evidence.previous_fields.email, /\w{1,2}\*\*\*@example\.com/);

      // Verify raw previous fields preserved for compensation rollback
      assert.equal(evidence.raw_previous_fields.phone, baseContact.phone);
      assert.equal(evidence.raw_previous_fields.email, baseContact.email);
    });

    it('derives valid contact.update compensation input to rollback changes', async () => {
      const connector = createFakeContactConnector({
        seedContacts: [[baseContact.id, { ...baseContact }]]
      });
      const handler = createContactUpdateHandler({ connector });
      const evidence = {};

      const input = {
        tenant_id: 'ten_contact_prod',
        conversation_id: 'cnv_test_01',
        contact_id: baseContact.id,
        fields_to_update: { phone: '+15559998888' },
        customer_confirmed: true,
        verification_state: 'VERIFIED'
      };

      const result = await handler(input, { tenantCtx, evidence });
      assert.equal(result.ok, true);

      // Mock action record and receipt
      const actionRecord = {
        action_id: 'act_101',
        name: 'contact.update',
        tenant_id: 'ten_contact_prod',
        conversation_id: 'cnv_test_01',
        input,
        output: result
      };
      const receipt = {
        receipt_id: 'rcp_101',
        external_ref: baseContact.id,
        evidence
      };

      const compensationInput = deriveContactUpdateCompensation(actionRecord, receipt);
      assert.equal(compensationInput.contact_id, baseContact.id);
      assert.deepEqual(compensationInput.fields_to_update, { phone: baseContact.phone });
      assert.equal(compensationInput.customer_confirmed, true);
      assert.equal(compensationInput.verification_state, 'VERIFIED');

      // Execute compensation action
      const rollbackResult = await handler(compensationInput, { tenantCtx });
      assert.equal(rollbackResult.ok, true);

      // Verify contact was restored in connector
      const restored = await connector.getContact(baseContact.id);
      assert.equal(restored.phone, baseContact.phone);
    });
  });

  describe('PII Masking Helper', () => {
    it('masks emails, phones, and addresses accurately', () => {
      const masked = maskSensitiveFields({
        phone: '+15551234567',
        email: 'john.doe@company.org',
        address: '456 Elm St, Suite 200, Dallas, TX 75201',
        non_sensitive_field: 'Active'
      });

      assert.match(masked.phone, /\*\*\*-\*\*\*-\d{4}/);
      assert.match(masked.email, /jo\*\*\*@company\.org/);
      assert.match(masked.address, /\*\*\*, Suite 200, Dallas, TX 75201/);
      assert.equal(masked.non_sensitive_field, 'Active');
    });
  });
});
