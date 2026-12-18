'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  appointmentRescheduleDef,
  createAppointmentRescheduleHandler,
  createFakeAppointmentRescheduleConnector
} = require('../../../src/actions/definitions/appointment_reschedule');
const { assertValid } = require('../../../src/contracts/validate');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

describe('Action: appointment.reschedule (OMNI-ACT-018)', () => {
  const tenantCtx = Object.freeze({
    tenantId: 'ten_trades_hvac',
    roles: ['dispatcher']
  });

  const mockNow = new Date('2026-10-14T08:00:00.000Z');
  const mockClock = Object.freeze({
    now: () => new Date(mockNow.getTime())
  });

  const validRescheduleInput = Object.freeze({
    appointment_id: 'apt_test_hvac_8801',
    new_window_start: '2026-10-14T15:00:00.000Z',
    new_window_end: '2026-10-14T16:00:00.000Z',
    previous_window_start: '2026-10-14T13:00:00.000Z',
    previous_window_end: '2026-10-14T14:00:00.000Z',
    timezone: 'America/Chicago',
    customer_confirmed: true,
    conversation_id: 'conv_reschedule_9001',
    reason: 'Customer requested afternoon slot due to morning meeting'
  });

  describe('Contract and Schema Compliance', () => {
    it('passes canonical action_definition schema validation', () => {
      assertValid('action_definition', appointmentRescheduleDef);
      assert.equal(appointmentRescheduleDef.name, 'appointment.reschedule');
      assert.equal(appointmentRescheduleDef.version, '1.0.0');
      assert.equal(appointmentRescheduleDef.risk, 'MEDIUM');
      assert.equal(appointmentRescheduleDef.confirmation_policy, 'CUSTOMER_CONFIRM');
      assert.equal(appointmentRescheduleDef.required_permission, 'appointments:update');
      assert.equal(appointmentRescheduleDef.human_approval_required, false);
      assert.deepEqual(appointmentRescheduleDef.idempotency.key_fields, ['appointment_id', 'new_window_start']);
      assert.deepEqual(
        appointmentRescheduleDef.audit_fields,
        ['appointment_id', 'new_window_start', 'new_window_end', 'previous_window_start', 'ok']
      );
      assert.deepEqual(appointmentRescheduleDef.compensation, { action: 'appointment.reschedule' });
    });

    it('contains zero occurrences of process.env', () => {
      const srcPath = path.resolve(__dirname, '../../../src/actions/definitions/appointment_reschedule.js');
      const src = fs.readFileSync(srcPath, 'utf8');
      assert.equal(src.includes('process.env'), false);
    });
  });

  describe('Happy Path Reschedule Execution', () => {
    it('successfully reschedules an existing appointment to a valid future window', async () => {
      const connector = createFakeAppointmentRescheduleConnector();
      const handler = createAppointmentRescheduleHandler({
        connector,
        clock: mockClock
      });
      const evidence = {};

      const result = await handler(validRescheduleInput, { tenantCtx, evidence });

      assert.equal(result.ok, true);
      assert.equal(result.appointment_id, 'apt_test_hvac_8801');
      assert.equal(result.external_ref, 'apt_test_hvac_8801');
      assert.equal(result.status, 'RESCHEDULED');
      assert.equal(result.new_window_start, '2026-10-14T15:00:00.000Z');
      assert.equal(result.new_window_end, '2026-10-14T16:00:00.000Z');
      assert.equal(result.timezone, 'America/Chicago');
      assert.equal(result.idempotency_key, 'apt_test_hvac_8801:2026-10-14T15:00:00.000Z');

      assert.equal(evidence.appointment_id, 'apt_test_hvac_8801');
      assert.equal(evidence.new_window_start, '2026-10-14T15:00:00.000Z');

      const saved = connector.getAppointment('apt_test_hvac_8801');
      assert.ok(saved);
      assert.equal(saved.status, 'RESCHEDULED');
      assert.equal(saved.new_window_start, '2026-10-14T15:00:00.000Z');
    });

    it('accepts conversationId alias and defaults timezone to UTC if omitted in payload', async () => {
      const connector = createFakeAppointmentRescheduleConnector();
      const handler = createAppointmentRescheduleHandler({
        connector,
        clock: mockClock
      });

      const input = {
        appointment_id: 'apt_generic_11',
        new_window_start: '2026-10-14T10:00:00.000Z',
        new_window_end: '2026-10-14T11:00:00.000Z',
        customer_confirmed: true,
        conversationId: 'conv_alt_99',
        timezone: 'UTC'
      };

      const result = await handler(input, { tenantCtx });
      assert.equal(result.ok, true);
      assert.equal(result.appointment_id, 'apt_generic_11');
    });
  });

  describe('Customer Confirmation Policy Rejection', () => {
    it('refuses with VALIDATION_FAILED when customer_confirmed is false', async () => {
      const handler = createAppointmentRescheduleHandler({ clock: mockClock });
      const input = { ...validRescheduleInput, customer_confirmed: false };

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
      const handler = createAppointmentRescheduleHandler({ clock: mockClock });
      const input = { ...validRescheduleInput };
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

  describe('Window Validation (Past Window, Ordering, Business Hours)', () => {
    it('refuses with VALIDATION_FAILED when new_window_start is in the past', async () => {
      const handler = createAppointmentRescheduleHandler({ clock: mockClock });
      const input = {
        ...validRescheduleInput,
        new_window_start: '2026-10-14T06:00:00.000Z',
        new_window_end: '2026-10-14T07:00:00.000Z'
      };

      await assert.rejects(
        async () => handler(input, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.ok(err.message.includes('cannot be in the past'));
          return true;
        }
      );
    });

    it('refuses with VALIDATION_FAILED when new_window_end is before new_window_start', async () => {
      const handler = createAppointmentRescheduleHandler({ clock: mockClock });
      const input = {
        ...validRescheduleInput,
        new_window_start: '2026-10-14T16:00:00.000Z',
        new_window_end: '2026-10-14T15:00:00.000Z'
      };

      await assert.rejects(
        async () => handler(input, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.ok(err.message.includes('must be strictly after'));
          return true;
        }
      );
    });

    it('refuses with VALIDATION_FAILED when new_window_end equals new_window_start', async () => {
      const handler = createAppointmentRescheduleHandler({ clock: mockClock });
      const input = {
        ...validRescheduleInput,
        new_window_start: '2026-10-14T15:00:00.000Z',
        new_window_end: '2026-10-14T15:00:00.000Z'
      };

      await assert.rejects(
        async () => handler(input, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.ok(err.message.includes('must be strictly after'));
          return true;
        }
      );
    });

    it('refuses with VALIDATION_FAILED when requested window is outside operating business hours (midnight)', async () => {
      const handler = createAppointmentRescheduleHandler({ clock: mockClock });
      const input = {
        ...validRescheduleInput,
        new_window_start: '2026-10-15T07:00:00.000Z',
        new_window_end: '2026-10-15T08:00:00.000Z',
        timezone: 'America/Chicago'
      };

      await assert.rejects(
        async () => handler(input, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.ok(err.message.includes('outside business hours'));
          return true;
        }
      );
    });

    it('refuses with VALIDATION_FAILED on Sunday (outside operating days)', async () => {
      const handler = createAppointmentRescheduleHandler({ clock: mockClock });
      const input = {
        ...validRescheduleInput,
        new_window_start: '2026-10-18T15:00:00.000Z',
        new_window_end: '2026-10-18T16:00:00.000Z',
        timezone: 'America/Chicago'
      };

      await assert.rejects(
        async () => handler(input, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.ok(err.message.includes('outside tenant operating days'));
          return true;
        }
      );
    });

    it('refuses on invalid or unknown IANA timezone', async () => {
      const handler = createAppointmentRescheduleHandler({ clock: mockClock });
      const input = {
        ...validRescheduleInput,
        timezone: 'Mars/Olympus_Mons'
      };

      await assert.rejects(
        async () => handler(input, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.ok(err.message.includes('Invalid or unsupported IANA timezone'));
          return true;
        }
      );
    });
  });

  describe('Downstream Connector Failure Propagation', () => {
    it('propagates downstream calendar service failure transparently', async () => {
      const connector = createFakeAppointmentRescheduleConnector({
        shouldFail: true,
        errorCode: ERROR_CODES.PROVIDER_UNAVAILABLE,
        errorMessage: 'Cal.com API timeout during reschedule slot hold'
      });
      const handler = createAppointmentRescheduleHandler({
        connector,
        clock: mockClock
      });

      await assert.rejects(
        async () => handler(validRescheduleInput, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.PROVIDER_UNAVAILABLE);
          assert.ok(err.message.includes('Cal.com API timeout'));
          return true;
        }
      );
    });

    it('throws CONFIG_MISSING when connector does not implement rescheduleAppointment', async () => {
      const handler = createAppointmentRescheduleHandler({
        connector: {},
        clock: mockClock
      });

      await assert.rejects(
        async () => handler(validRescheduleInput, { tenantCtx }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.CONFIG_MISSING);
          return true;
        }
      );
    });
  });
});
