'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  escalationNotifyDef,
  createEscalationNotifyHandler,
  createFakeNotifier,
  buildSafeEscalationSummary
} = require('../../../src/actions/definitions/escalation_notify');
const { createActionRegistry } = require('../../../src/actions/registry');
const { assertValid } = require('../../../src/contracts/validate');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

describe('Action: escalation.notify (OMNI-ACT-023)', () => {
  const tenantCtx = Object.freeze({
    tenantId: 'ten_esc_prod',
    roles: ['operator']
  });

  const baseContacts = Object.freeze([
    { channel: 'EMAIL', to: 'ops@tenant.com' },
    { channel: 'SMS', to: '+15550100999' },
    { channel: 'WEBHOOK', to: 'https://webhook.tenant.com/escalations' }
  ]);

  describe('Contract and Schema Compliance', () => {
    it('passes canonical action_definition schema validation', () => {
      assertValid('action_definition', escalationNotifyDef);
      assert.equal(escalationNotifyDef.name, 'escalation.notify');
      assert.equal(escalationNotifyDef.version, '1.0.0');
      assert.equal(escalationNotifyDef.risk, 'MEDIUM');
      assert.equal(escalationNotifyDef.confirmation_policy, 'NONE');
      assert.equal(escalationNotifyDef.required_permission, 'escalations:notify');
      assert.equal(escalationNotifyDef.human_approval_required, false);
      assert.deepEqual(escalationNotifyDef.compensation, { action: null });
      assert.deepEqual(escalationNotifyDef.idempotency.key_fields, ['escalation_id', 'conversation_id']);
      assert.deepEqual(escalationNotifyDef.audit_fields, [
        'escalation_id',
        'conversation_id',
        'channels_attempted',
        'delivered_count',
        'ok'
      ]);
      assert.equal(Object.isFrozen(escalationNotifyDef), true);
    });

    it('registers cleanly into ActionRegistry with compiled IO schemas', () => {
      const registry = createActionRegistry();
      const handler = createEscalationNotifyHandler();
      const entry = registry.register(escalationNotifyDef, handler);

      assert.ok(entry);
      assert.equal(typeof entry.validateInput, 'function');
      assert.equal(typeof entry.validateOutput, 'function');
    });

    it('contains zero occurrences of forbidden globals (process.env, console.*)', () => {
      const srcPath = path.resolve(__dirname, '../../../src/actions/definitions/escalation_notify.js');
      const src = fs.readFileSync(srcPath, 'utf8');
      assert.equal(src.includes('process.env'), false);
      assert.equal(/console\s*\.\s*(log|error|warn|info|debug)/.test(src), false);
    });
  });

  describe('Safe Escalation Summary & PII Exclusion', () => {
    it('builds safe escalation summary containing strictly ids, reason, severity, and link', () => {
      const input = {
        escalation_id: 'esc_safe_101',
        conversation_id: 'cnv_safe_202',
        tenant_id: 'ten_safe',
        reason: 'Customer requested human agent',
        severity: 'HIGH',
        console_link: '/console/conversations/cnv_safe_202',
        // Protected fields and arbitrary metadata
        phone: '+15551234567',
        customer_name: 'John Doe',
        details: {
          secret_token: 'secret_abc_123',
          internal_note: 'VIP customer account delinquent',
          ssn: '000-11-2222'
        }
      };

      const safe = buildSafeEscalationSummary(input, { tenantCtx });
      assert.deepEqual(Object.keys(safe).sort(), [
        'console_link',
        'conversation_id',
        'escalation_id',
        'reason',
        'severity',
        'tenant_id'
      ]);
      assert.equal(safe.escalation_id, 'esc_safe_101');
      assert.equal(safe.conversation_id, 'cnv_safe_202');
      assert.equal(safe.tenant_id, 'ten_safe');
      assert.equal(safe.reason, 'Customer requested human agent');
      assert.equal(safe.severity, 'HIGH');
      assert.equal(safe.console_link, '/console/conversations/cnv_safe_202');

      // Verify no protected fields leaked into safe summary
      assert.equal(safe.phone, undefined);
      assert.equal(safe.customer_name, undefined);
      assert.equal(safe.details, undefined);
      assert.equal(safe.secret_token, undefined);
    });

    it('asserts notifier calls never contain raw PII or secret tokens in subject or body', async () => {
      const notifier = createFakeNotifier();
      const handler = createEscalationNotifyHandler({ notifier });

      const input = {
        escalation_id: 'esc_pii_999',
        conversation_id: 'cnv_pii_888',
        reason: 'Policy dispute regarding deductible',
        severity: 'CRITICAL',
        contacts: baseContacts,
        // Highly sensitive payload fields
        details: {
          phone: '+15550100123',
          note: 'policy AB-1',
          credit_card: '4111-2222-3333-4444',
          secret_token: 'tok_super_secret_xyz'
        }
      };

      const evidence = {};
      const result = await handler(input, { tenantCtx, evidence });

      assert.equal(result.ok, true);
      assert.equal(result.status, 'DELIVERED');
      assert.equal(notifier.calls.length, 3);

      for (const call of notifier.calls) {
        assert.ok(typeof call.subject === 'string');
        assert.ok(typeof call.body === 'string');

        // Verify protected fields are absent from both subject and body
        assert.equal(call.subject.includes('+15550100123'), false);
        assert.equal(call.body.includes('+15550100123'), false);
        assert.equal(call.subject.includes('policy AB-1'), false);
        assert.equal(call.body.includes('policy AB-1'), false);
        assert.equal(call.body.includes('4111-2222-3333-4444'), false);
        assert.equal(call.body.includes('tok_super_secret_xyz'), false);

        // Verify required safe fields are present
        assert.ok(call.subject.includes('CRITICAL'));
        assert.ok(call.subject.includes('Policy dispute'));
        assert.ok(call.body.includes('cnv_pii_888'));
        assert.ok(call.body.includes('/console/conversations/cnv_pii_888'));
      }

      // Verify safe_payload returned also excluded details
      assert.equal(result.safe_payload.details, undefined);
      assert.equal(evidence.safe_payload, undefined);
    });
  });

  describe('Happy Path Notification Dispatch', () => {
    it('dispatches to all contacts and returns DELIVERED with evidence', async () => {
      const notifier = createFakeNotifier();
      const handler = createEscalationNotifyHandler({ notifier });

      const input = {
        escalation_id: 'esc_hp_001',
        conversation_id: 'cnv_hp_001',
        reason: 'Emergency water leak reported',
        severity: 'HIGH',
        contacts: baseContacts
      };

      const evidence = {};
      const result = await handler(input, { tenantCtx, evidence });

      assert.equal(result.ok, true);
      assert.equal(result.status, 'DELIVERED');
      assert.equal(result.escalation_id, 'esc_hp_001');
      assert.equal(result.conversation_id, 'cnv_hp_001');
      assert.equal(result.tenant_id, 'ten_esc_prod');
      assert.deepEqual(result.channels_attempted, ['EMAIL', 'SMS', 'WEBHOOK']);
      assert.equal(result.delivered_count, 3);
      assert.equal(result.failed_count, 0);
      assert.equal(result.idempotency_key, 'esc_hp_001:cnv_hp_001');

      // Evidence inspection
      assert.equal(evidence.escalation_id, 'esc_hp_001');
      assert.equal(evidence.all_ok, true);
      assert.equal(evidence.status, 'DELIVERED');
      assert.equal(evidence.delivered_count, 3);
      assert.equal(evidence.failed_count, 0);
      assert.equal(evidence.channel_results.length, 3);
      assert.ok(evidence.channel_results.every((r) => r.ok === true));
    });
  });

  describe('Partial Delivery Failure Invariant', () => {
    it('results in overall FAILED and ok: false when one channel fails (SMS)', async () => {
      const notifier = createFakeNotifier();
      const handler = createEscalationNotifyHandler({
        notifier,
        failChannels: ['SMS']
      });

      const input = {
        escalation_id: 'esc_part_002',
        conversation_id: 'cnv_part_002',
        reason: 'Negative sentiment threshold breached',
        severity: 'MEDIUM',
        contacts: baseContacts
      };

      const evidence = {};
      const result = await handler(input, { tenantCtx, evidence });

      assert.equal(result.ok, false);
      assert.equal(result.status, 'FAILED');
      assert.equal(result.delivered_count, 2);
      assert.equal(result.failed_count, 1);
      assert.equal(result.code, 'NOTIFICATION_PARTIAL_FAILURE');
      assert.match(result.message, /only partially delivered/);

      // Verify individual channel results
      assert.equal(result.results.length, 3);
      const emailResult = result.results.find((r) => r.channel === 'EMAIL');
      const smsResult = result.results.find((r) => r.channel === 'SMS');
      const webhookResult = result.results.find((r) => r.channel === 'WEBHOOK');

      assert.equal(emailResult.ok, true);
      assert.equal(smsResult.ok, false);
      assert.match(smsResult.error, /failed/i);
      assert.equal(webhookResult.ok, true);

      // Verify evidence recorded failure
      assert.equal(evidence.status, 'FAILED');
      assert.equal(evidence.all_ok, false);
      assert.equal(evidence.delivered_count, 2);
      assert.equal(evidence.failed_count, 1);
    });

    it('throws OmniError when throwOnFailure option is enabled and partial delivery occurs', async () => {
      const notifier = createFakeNotifier();
      const handler = createEscalationNotifyHandler({
        notifier,
        failChannels: ['WEBHOOK'],
        throwOnFailure: true
      });

      const input = {
        escalation_id: 'esc_throw_003',
        conversation_id: 'cnv_throw_003',
        reason: 'Legal escalation threatened',
        severity: 'CRITICAL',
        contacts: baseContacts
      };

      await assert.rejects(
        async () => {
          await handler(input, { tenantCtx });
        },
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.CONNECTOR_ERROR);
          assert.match(err.message, /partially delivered/);
          return true;
        }
      );
    });
  });

  describe('Validation and Edge Cases', () => {
    it('refuses when missing escalation_id', async () => {
      const handler = createEscalationNotifyHandler();
      await assert.rejects(
        async () => {
          await handler({ conversation_id: 'cnv_1', reason: 'Emergency' });
        },
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.match(err.message, /escalation_id is required/);
          return true;
        }
      );
    });

    it('refuses when missing conversation_id', async () => {
      const handler = createEscalationNotifyHandler();
      await assert.rejects(
        async () => {
          await handler({ escalation_id: 'esc_1', reason: 'Emergency' });
        },
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.match(err.message, /conversation_id is required/);
          return true;
        }
      );
    });

    it('refuses when missing reason', async () => {
      const handler = createEscalationNotifyHandler();
      await assert.rejects(
        async () => {
          await handler({ escalation_id: 'esc_1', conversation_id: 'cnv_1' });
        },
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.match(err.message, /reason is required/);
          return true;
        }
      );
    });

    it('refuses when no contacts are provided in input, ctx, or options', async () => {
      const handler = createEscalationNotifyHandler();
      await assert.rejects(
        async () => {
          await handler({
            escalation_id: 'esc_1',
            conversation_id: 'cnv_1',
            reason: 'Emergency',
            contacts: []
          });
        },
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.match(err.message, /At least one tenant contact is required/);
          return true;
        }
      );
    });

    it('refuses when notifier port is not configured with notify method', async () => {
      const handler = createEscalationNotifyHandler({ notifier: null });
      await assert.rejects(
        async () => {
          await handler(
            {
              escalation_id: 'esc_1',
              conversation_id: 'cnv_1',
              reason: 'Emergency',
              contacts: baseContacts
            },
            { notifier: {} }
          );
        },
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.CONFIG_MISSING);
          assert.match(err.message, /Notifier port is not configured/);
          return true;
        }
      );
    });
  });
});
