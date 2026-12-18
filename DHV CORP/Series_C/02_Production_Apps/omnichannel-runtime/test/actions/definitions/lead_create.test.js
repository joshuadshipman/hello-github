'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  leadCreateDef,
  createLeadCreateHandler,
  createFakeLeadConnector
} = require('../../../src/actions/definitions/lead_create');
const { createFakeSystemOfRecord } = require('../../../src/actions/connectors/fake_sor');
const { createActionRegistry } = require('../../../src/actions/registry');
const { createActionExecutor } = require('../../../src/actions/executor');
const { assertValid } = require('../../../src/contracts/validate');

describe('Action: lead.create (OMNI-ACT-014)', () => {
  const tenantCtx = Object.freeze({
    tenantId: 'ten_leads_prod',
    roles: ['agent']
  });

  describe('Contract and Schema Compliance', () => {
    it('passes canonical action_definition schema validation', () => {
      assertValid('action_definition', leadCreateDef);
      assert.equal(leadCreateDef.name, 'lead.create');
      assert.equal(leadCreateDef.version, '1.0.0');
      assert.equal(leadCreateDef.risk, 'LOW');
      assert.equal(leadCreateDef.confirmation_policy, 'NONE');
      assert.equal(leadCreateDef.required_permission, 'leads:create');
      assert.equal(leadCreateDef.human_approval_required, false);
      assert.deepEqual(leadCreateDef.idempotency.key_fields, ['phone', 'conversation_id']);
      assert.deepEqual(leadCreateDef.audit_fields, ['lead_id', 'phone', 'conversation_id', 'ok']);
    });

    it('contains zero occurrences of process.env', () => {
      const srcPath = path.resolve(__dirname, '../../../src/actions/definitions/lead_create.js');
      const src = fs.readFileSync(srcPath, 'utf8');
      assert.equal(src.includes('process.env'), false);
    });
  });

  describe('Structured Input Validation', () => {
    const validBase = {
      name: 'Marcus Vance',
      phone: '+1 (972) 309-9156',
      email: 'marcus.vance@agentangel.io',
      conversation_id: 'conv_live_4401'
    };

    it('returns INVALID_INPUT on non-object input', async () => {
      const handler = createLeadCreateHandler();
      const res = await handler(null, { tenantCtx });
      assert.equal(res.ok, false);
      assert.equal(res.code, 'INVALID_INPUT');
    });

    it('returns MISSING_NAME on missing or empty name', async () => {
      const handler = createLeadCreateHandler();
      const res1 = await handler({ ...validBase, name: undefined }, { tenantCtx });
      assert.equal(res1.ok, false);
      assert.equal(res1.code, 'MISSING_NAME');

      const res2 = await handler({ ...validBase, name: '   ' }, { tenantCtx });
      assert.equal(res2.ok, false);
      assert.equal(res2.code, 'MISSING_NAME');
    });

    it('accepts businessName when name is omitted', async () => {
      const handler = createLeadCreateHandler();
      const res = await handler({
        businessName: 'Dallas Premier Plumbing LLC',
        phone: '9723099156',
        email: 'info@agentangel.io',
        conversation_id: 'conv_88'
      }, { tenantCtx });
      assert.equal(res.ok, true);
      assert.ok(res.lead_id);
    });

    it('returns MISSING_PHONE on missing phone', async () => {
      const handler = createLeadCreateHandler();
      const res = await handler({ ...validBase, phone: undefined }, { tenantCtx });
      assert.equal(res.ok, false);
      assert.equal(res.code, 'MISSING_PHONE');
    });

    it('returns INVALID_PHONE when digits are less than 10', async () => {
      const handler = createLeadCreateHandler();
      const res = await handler({ ...validBase, phone: '309-9156' }, { tenantCtx });
      assert.equal(res.ok, false);
      assert.equal(res.code, 'INVALID_PHONE');
    });

    it('returns INVALID_PHONE when digits exceed 15', async () => {
      const handler = createLeadCreateHandler();
      const res = await handler({ ...validBase, phone: '+12345678901234567' }, { tenantCtx });
      assert.equal(res.ok, false);
      assert.equal(res.code, 'INVALID_PHONE');
    });

    it('returns MISSING_EMAIL on missing email', async () => {
      const handler = createLeadCreateHandler();
      const res = await handler({ ...validBase, email: undefined }, { tenantCtx });
      assert.equal(res.ok, false);
      assert.equal(res.code, 'MISSING_EMAIL');
    });

    it('returns INVALID_EMAIL on malformed email format', async () => {
      const handler = createLeadCreateHandler();
      const res = await handler({ ...validBase, email: 'not-an-email' }, { tenantCtx });
      assert.equal(res.ok, false);
      assert.equal(res.code, 'INVALID_EMAIL');
    });

    it('returns MISSING_CONVERSATION_ID on missing conversation_id', async () => {
      const handler = createLeadCreateHandler();
      const res = await handler({ ...validBase, conversation_id: undefined }, { tenantCtx });
      assert.equal(res.ok, false);
      assert.equal(res.code, 'MISSING_CONVERSATION_ID');
    });
  });

  describe('Lead Connector Contract & Idempotency', () => {
    const validPayload = {
      name: 'Sarah Jenkins',
      phone: '+1 (469) 916-6767',
      email: 'sarah.jenkins@agentangel.io',
      conversation_id: 'conv_inquiry_1923'
    };

    it('creates lead with fake connector and returns lead ID', async () => {
      const fakeConnector = createFakeLeadConnector();
      const handler = createLeadCreateHandler({ connector: fakeConnector });
      const evidence = {};

      const res = await handler(validPayload, { tenantCtx, evidence });
      assert.equal(res.ok, true);
      assert.ok(res.lead_id.startsWith('lead_'));
      assert.equal(res.external_ref, res.lead_id);
      assert.equal(res.idempotency_key, '14699166767:conv_inquiry_1923');

      // Evidence inspection
      assert.equal(evidence.lead_id, res.lead_id);
      assert.equal(evidence.phone, '14699166767');
      assert.equal(evidence.conversation_id, 'conv_inquiry_1923');

      // Stored lead inspection
      const stored = fakeConnector.getLead(res.lead_id);
      assert.ok(stored);
      assert.equal(stored.name, 'Sarah Jenkins');
      assert.equal(stored.email, 'sarah.jenkins@agentangel.io');
    });

    it('integrates seamlessly with SystemOfRecord fake_sor', async () => {
      const fakeSor = createFakeSystemOfRecord({ defaultTenant: 'ten_leads_prod' });
      const handler = createLeadCreateHandler({ connector: fakeSor });

      const res = await handler(validPayload, { tenantCtx });
      assert.equal(res.ok, true);
      assert.ok(res.lead_id);
      assert.equal(res.external_ref, res.lead_id);
      assert.equal(res.data.status, 'NEW');
      assert.equal(res.data.name, 'Sarah Jenkins');
    });

    it('preserves deterministic idempotency key across multiple invocations', async () => {
      const handler = createLeadCreateHandler();
      const res1 = await handler(validPayload, { tenantCtx });
      const res2 = await handler(validPayload, { tenantCtx });

      assert.equal(res1.idempotency_key, res2.idempotency_key);
      assert.equal(res1.idempotency_key, '14699166767:conv_inquiry_1923');
    });
  });

  describe('Executor Integration', () => {
    it('executes lead.create through createActionExecutor', async () => {
      const fakeConnector = createFakeLeadConnector();
      const handler = createLeadCreateHandler({ connector: fakeConnector });

      const registry = createActionRegistry();
      registry.register(leadCreateDef, handler);

      const executor = createActionExecutor({
        registry,
        connector: fakeConnector
      });

      const result = await executor.execute(tenantCtx, {
        name: 'lead.create',
        input: {
          name: 'Marcus Vance',
          phone: '+19723099156',
          email: 'marcus.vance@agentangel.io',
          conversation_id: 'conv_estate_ops'
        }
      });

      assert.equal(result.ok, true);
      assert.equal(result.output.ok, true);
      assert.ok(result.output.lead_id);
      assert.ok(result.receipt);
      assert.equal(result.receipt.outcome, 'SUCCESS');
      assert.equal(result.receipt.external_ref, result.output.lead_id);
    });
  });
});
