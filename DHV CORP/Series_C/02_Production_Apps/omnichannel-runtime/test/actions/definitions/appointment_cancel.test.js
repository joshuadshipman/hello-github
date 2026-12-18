'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  appointmentCancelDef,
  createAppointmentCancelHandler,
  createFakeAppointmentCancelConnector
} = require('../../../src/actions/definitions/appointment_cancel');
const { createFakeSystemOfRecord } = require('../../../src/actions/connectors/fake_sor');
const { createActionRegistry } = require('../../../src/actions/registry');
const { createActionExecutor } = require('../../../src/actions/executor');
const { assertValid } = require('../../../src/contracts/validate');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

describe('Action: appointment.cancel (OMNI-ACT-019)', () => {
  const tenantCtx = Object.freeze({
    tenantId: 'ten_appt_prod',
    roles: ['agent']
  });

  const fixedClock = {
    now: () => new Date('2026-10-05T14:00:00.000Z')
  };

  describe('Contract and Schema Compliance', () => {
    it('passes canonical action_definition schema validation', () => {
      assertValid('action_definition', appointmentCancelDef);
      assert.equal(appointmentCancelDef.name, 'appointment.cancel');
      assert.equal(appointmentCancelDef.version, '1.0.0');
      assert.equal(appointmentCancelDef.risk, 'MEDIUM');
      assert.equal(appointmentCancelDef.confirmation_policy, 'CUSTOMER_CONFIRM');
      assert.equal(appointmentCancelDef.required_permission, 'appointments:cancel');
      assert.equal(appointmentCancelDef.human_approval_required, false);
      assert.deepEqual(appointmentCancelDef.compensation, { action: null });
      assert.deepEqual(appointmentCancelDef.idempotency.key_fields, ['appointment_id', 'conversation_id']);
      assert.deepEqual(appointmentCancelDef.audit_fields, [
        'appointment_id',
        'reason',
        'ok'
      ]);
    });

    it('contains zero occurrences of process.env', () => {
      const srcPath = path.resolve(__dirname, '../../../src/actions/definitions/appointment_cancel.js');
      const src = fs.readFileSync(srcPath, 'utf8');
      assert.equal(src.includes('process.env'), false);
    });
  });

  describe('Structured Input Validation', () => {
    it('refuses non-object input', async () => {
      const handler = createAppointmentCancelHandler({ clock: fixedClock });
      await assert.rejects(
        () => handler(null, { tenantCtx }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
      await assert.rejects(
        () => handler('string', { tenantCtx }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });

    it('refuses when customer_confirmed is omitted or false', async () => {
      const handler = createAppointmentCancelHandler({ clock: fixedClock });

      // Omitted
      await assert.rejects(
        () => handler({
          appointment_id: 'apt_101',
          conversation_id: 'conv_101'
        }, { tenantCtx }),
        (err) => {
          assert.equal(err instanceof OmniError, true);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.match(err.message, /Customer confirmation is required/);
          return true;
        }
      );

      // Explicitly false
      await assert.rejects(
        () => handler({
          appointment_id: 'apt_101',
          conversation_id: 'conv_101',
          customer_confirmed: false
        }, { tenantCtx }),
        (err) => {
          assert.equal(err instanceof OmniError, true);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          return true;
        }
      );
    });

    it('refuses when appointment_id is missing or whitespace', async () => {
      const handler = createAppointmentCancelHandler({ clock: fixedClock });

      // Missing
      await assert.rejects(
        () => handler({
          customer_confirmed: true,
          conversation_id: 'conv_101'
        }, { tenantCtx }),
        (err) => {
          assert.equal(err instanceof OmniError, true);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.match(err.message, /appointment_id is required/);
          return true;
        }
      );

      // Whitespace
      await assert.rejects(
        () => handler({
          appointment_id: '   ',
          customer_confirmed: true,
          conversation_id: 'conv_101'
        }, { tenantCtx }),
        (err) => {
          assert.equal(err instanceof OmniError, true);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          return true;
        }
      );
    });

    it('refuses when conversation_id is missing or whitespace', async () => {
      const handler = createAppointmentCancelHandler({ clock: fixedClock });

      await assert.rejects(
        () => handler({
          appointment_id: 'apt_101',
          customer_confirmed: true
        }, { tenantCtx }),
        (err) => {
          assert.equal(err instanceof OmniError, true);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.match(err.message, /conversation_id is required/);
          return true;
        }
      );

      await assert.rejects(
        () => handler({
          appointment_id: 'apt_101',
          customer_confirmed: true,
          conversation_id: '   '
        }, { tenantCtx }),
        (err) => {
          assert.equal(err instanceof OmniError, true);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          return true;
        }
      );
    });
  });

  describe('Happy Path Execution & State Transitions', () => {
    it('cancels appointment successfully using fake connector', async () => {
      const connector = createFakeAppointmentCancelConnector({
        seedAppointments: [
          ['apt_seed_101', {
            id: 'apt_seed_101',
            status: 'CONFIRMED',
            service: 'plumbing_inspection',
            tenant_id: 'ten_appt_prod'
          }]
        ]
      });

      const handler = createAppointmentCancelHandler({
        connector,
        clock: fixedClock
      });

      const res = await handler({
        appointment_id: 'apt_seed_101',
        customer_confirmed: true,
        conversation_id: 'conv_live_888',
        reason: 'Customer no longer needs service'
      }, { tenantCtx });

      assert.equal(res.ok, true);
      assert.equal(res.appointment_id, 'apt_seed_101');
      assert.equal(res.external_ref, 'apt_seed_101');
      assert.equal(res.status, 'CANCELLED');
      assert.equal(res.reason, 'Customer no longer needs service');
      assert.equal(res.idempotency_key, 'apt_seed_101:conv_live_888');
      assert.equal(Object.isFrozen(res), true);

      // Verify stored record in connector
      const record = connector.getAppointment('apt_seed_101');
      assert.ok(record);
      assert.equal(record.status, 'CANCELLED');
      assert.equal(record.reason, 'Customer no longer needs service');
    });

    it('uses default reason when reason is omitted', async () => {
      const connector = createFakeAppointmentCancelConnector();
      const handler = createAppointmentCancelHandler({
        connector,
        clock: fixedClock
      });

      const res = await handler({
        appointment_id: 'apt_fresh_202',
        customer_confirmed: true,
        conversation_id: 'conv_live_999'
      }, { tenantCtx });

      assert.equal(res.ok, true);
      assert.equal(res.status, 'CANCELLED');
      assert.equal(res.reason, 'Requested by customer');
    });

    it('attaches evidence to context if evidence collector is provided', async () => {
      const connector = createFakeAppointmentCancelConnector();
      const handler = createAppointmentCancelHandler({
        connector,
        clock: fixedClock
      });

      const evidence = {};
      const res = await handler({
        appointment_id: 'apt_ev_303',
        customer_confirmed: true,
        conversation_id: 'conv_ev_111',
        reason: 'Duplicate booking'
      }, { tenantCtx, evidence });

      assert.equal(res.ok, true);
      assert.equal(evidence.appointment_id, 'apt_ev_303');
      assert.equal(evidence.cancellation_reason, 'Duplicate booking');
      assert.ok(evidence.cancelled_at);
    });
  });

  describe('Connector Failure Propagation', () => {
    it('propagates upstream OmniError from connector', async () => {
      const failingConnector = createFakeAppointmentCancelConnector({
        shouldFail: true,
        errorCode: ERROR_CODES.PROVIDER_UNAVAILABLE,
        errorMessage: 'Cal.com API gateway down'
      });

      const handler = createAppointmentCancelHandler({
        connector: failingConnector,
        clock: fixedClock
      });

      await assert.rejects(
        () => handler({
          appointment_id: 'apt_fail_01',
          customer_confirmed: true,
          conversation_id: 'conv_fail_01'
        }, { tenantCtx }),
        (err) => {
          assert.equal(err instanceof OmniError, true);
          assert.equal(err.code, ERROR_CODES.PROVIDER_UNAVAILABLE);
          assert.match(err.message, /Cal\.com API gateway down/);
          return true;
        }
      );
    });

    it('wraps generic connector errors in OmniError CONNECTOR_ERROR', async () => {
      const genericFailingConnector = {
        cancelAppointment: async () => {
          throw new Error('Raw socket ECONNRESET');
        }
      };

      const handler = createAppointmentCancelHandler({
        connector: genericFailingConnector,
        clock: fixedClock
      });

      await assert.rejects(
        () => handler({
          appointment_id: 'apt_fail_02',
          customer_confirmed: true,
          conversation_id: 'conv_fail_02'
        }, { tenantCtx }),
        (err) => {
          assert.equal(err instanceof OmniError, true);
          assert.equal(err.code, ERROR_CODES.CONNECTOR_ERROR);
          assert.match(err.message, /Raw socket ECONNRESET/);
          return true;
        }
      );
    });
  });

  describe('Integration with SystemOfRecordPort (fake_sor)', () => {
    it('cancels appointment in fake_sor and marks status CANCELLED', async () => {
      const sor = createFakeSystemOfRecord({
        seedData: {
          ten_appt_prod: {
            appointments: [
              {
                id: 'apt_sor_900',
                customer_id: 'cus_sample_01',
                slot_time: '2026-10-15T14:00:00Z',
                service: 'plumbing_inspection',
                status: 'CONFIRMED'
              }
            ]
          }
        }
      });

      const handler = createAppointmentCancelHandler({
        sor,
        clock: fixedClock
      });

      const res = await handler({
        appointment_id: 'apt_sor_900',
        customer_confirmed: true,
        conversation_id: 'conv_sor_900',
        tenant_id: 'ten_appt_prod'
      }, { tenantCtx });

      assert.equal(res.ok, true);
      assert.equal(res.appointment_id, 'apt_sor_900');
      assert.equal(res.status, 'CANCELLED');

      // Verify in SOR via call log
      const calls = sor.getCallLog();
      assert.ok(calls.length > 0);
      assert.equal(calls.some((c) => c.method === 'cancelAppointment' && c.success), true);
    });
  });

  describe('Registry and Action Executor Integration', () => {
    it('registers appointment.cancel and executes via registry and executor', async () => {
      const registry = createActionRegistry();
      const connector = createFakeAppointmentCancelConnector();
      const handler = createAppointmentCancelHandler({
        connector,
        clock: fixedClock
      });

      const entry = registry.register(appointmentCancelDef, handler);
      assert.ok(entry);
      assert.ok(registry.get('appointment.cancel'));

      const executor = createActionExecutor({
        registry,
        connector,
        clock: fixedClock
      });

      const execResult = await executor.execute(tenantCtx, {
        name: 'appointment.cancel',
        confirmed: true,
        input: {
          appointment_id: 'apt_exec_555',
          customer_confirmed: true,
          conversation_id: 'conv_exec_555'
        }
      });

      assert.equal(execResult.ok, true);
      assert.equal(execResult.status, 'SUCCEEDED');
      assert.equal(execResult.output.appointment_id, 'apt_exec_555');
      assert.equal(execResult.output.status, 'CANCELLED');
      assert.ok(execResult.receipt);
      assert.equal(execResult.receipt.outcome, 'SUCCESS');
    });
  });
});
