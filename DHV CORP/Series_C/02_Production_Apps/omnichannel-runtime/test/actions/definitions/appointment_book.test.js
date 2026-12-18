'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  appointmentBookDef,
  createAppointmentBookHandler,
  createFakeAppointmentConnector,
  isValidIanaTimezone,
  checkBusinessHours
} = require('../../../src/actions/definitions/appointment_book');
const { createFakeSystemOfRecord } = require('../../../src/actions/connectors/fake_sor');
const { createActionRegistry } = require('../../../src/actions/registry');
const { createActionExecutor } = require('../../../src/actions/executor');
const { assertValid } = require('../../../src/contracts/validate');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

describe('Action: appointment.book (OMNI-ACT-017)', () => {
  const tenantCtx = Object.freeze({
    tenantId: 'ten_appt_prod',
    roles: ['agent']
  });

  // Monday Oct 5 2026, 09:00 CDT is 14:00 UTC
  const fixedClock = {
    now: () => new Date('2026-10-05T14:00:00.000Z')
  };

  describe('Contract and Schema Compliance', () => {
    it('passes canonical action_definition schema validation', () => {
      assertValid('action_definition', appointmentBookDef);
      assert.equal(appointmentBookDef.name, 'appointment.book');
      assert.equal(appointmentBookDef.version, '1.0.0');
      assert.equal(appointmentBookDef.risk, 'MEDIUM');
      assert.equal(appointmentBookDef.confirmation_policy, 'CUSTOMER_CONFIRM');
      assert.equal(appointmentBookDef.required_permission, 'appointments:create');
      assert.equal(appointmentBookDef.human_approval_required, false);
      assert.deepEqual(appointmentBookDef.compensation, { action: 'appointment.cancel' });
      assert.deepEqual(appointmentBookDef.idempotency.key_fields, ['conversation_id', 'window_start']);
      assert.deepEqual(appointmentBookDef.audit_fields, [
        'appointment_id',
        'service',
        'window_start',
        'window_end',
        'ok'
      ]);
    });

    it('contains zero occurrences of process.env', () => {
      const srcPath = path.resolve(__dirname, '../../../src/actions/definitions/appointment_book.js');
      const src = fs.readFileSync(srcPath, 'utf8');
      assert.equal(src.includes('process.env'), false);
    });
  });

  describe('Timezone & Business Hours Helper Utilities', () => {
    it('validates IANA timezones accurately', () => {
      assert.equal(isValidIanaTimezone('America/Chicago'), true);
      assert.equal(isValidIanaTimezone('America/New_York'), true);
      assert.equal(isValidIanaTimezone('UTC'), true);
      assert.equal(isValidIanaTimezone('Mars/BaseAlpha'), false);
      assert.equal(isValidIanaTimezone(''), false);
      assert.equal(isValidIanaTimezone(null), false);
    });

    it('validates window against standard business hours (08:00 - 18:00)', () => {
      // 10:00 - 11:00 on Monday CDT -> inside business hours
      const startValid = new Date('2026-10-05T15:00:00.000Z'); // 10:00 CDT
      const endValid = new Date('2026-10-05T16:00:00.000Z');   // 11:00 CDT
      const resOk = checkBusinessHours(startValid, endValid, 'America/Chicago');
      assert.equal(resOk.ok, true);

      // 07:00 - 08:00 CDT -> starts before 08:00
      const startEarly = new Date('2026-10-05T12:00:00.000Z'); // 07:00 CDT
      const endEarly = new Date('2026-10-05T13:00:00.000Z');   // 08:00 CDT
      const resEarly = checkBusinessHours(startEarly, endEarly, 'America/Chicago');
      assert.equal(resEarly.ok, false);

      // 18:00 - 19:00 CDT -> ends after 18:00
      const startLate = new Date('2026-10-05T23:00:00.000Z');  // 18:00 CDT
      const endLate = new Date('2026-10-06T00:00:00.000Z');    // 19:00 CDT
      const resLate = checkBusinessHours(startLate, endLate, 'America/Chicago');
      assert.equal(resLate.ok, false);

      // Weekend (Sunday Oct 4 2026) -> outside default days [1..5]
      const startSun = new Date('2026-10-04T15:00:00.000Z');
      const endSun = new Date('2026-10-04T16:00:00.000Z');
      const resSun = checkBusinessHours(startSun, endSun, 'America/Chicago');
      assert.equal(resSun.ok, false);
    });
  });

  describe('Structured Input Validation & Past-Time Rejection', () => {
    const validBase = {
      service: 'plumbing_emergency_inspection',
      window_start: '2026-10-05T15:00:00.000Z', // 10:00 CDT
      window_end: '2026-10-05T16:00:00.000Z',   // 11:00 CDT
      timezone: 'America/Chicago',
      contact: {
        name: 'Marcus Vance',
        phone: '+19723099156',
        email: 'marcus.vance@agentangel.io'
      },
      conversation_id: 'conv_book_401'
    };

    it('rejects non-object input', async () => {
      const handler = createAppointmentBookHandler({ clock: fixedClock });
      await assert.rejects(
        async () => handler(null, { tenantCtx, clock: fixedClock }),
        /Input must be an object/
      );
    });

    it('rejects missing or empty service', async () => {
      const handler = createAppointmentBookHandler({ clock: fixedClock });
      await assert.rejects(
        async () => handler({ ...validBase, service: '' }, { tenantCtx, clock: fixedClock }),
        /service is required/
      );
    });

    it('rejects invalid or unsupported timezone', async () => {
      const handler = createAppointmentBookHandler({ clock: fixedClock });
      await assert.rejects(
        async () => handler({ ...validBase, timezone: 'Fictional/City' }, { tenantCtx, clock: fixedClock }),
        /Invalid or unsupported IANA timezone/
      );
    });

    it('rejects past timestamps relative to fixedClock', async () => {
      const handler = createAppointmentBookHandler({ clock: fixedClock });
      // Clock is at 2026-10-05T14:00:00Z. Start time at 13:00Z is in the past.
      const pastInput = {
        ...validBase,
        window_start: '2026-10-05T13:00:00.000Z',
        window_end: '2026-10-05T13:30:00.000Z'
      };

      await assert.rejects(
        async () => handler(pastInput, { tenantCtx, clock: fixedClock }),
        /window_start .* cannot be in the past/
      );
    });

    it('rejects window_end when less than or equal to window_start', async () => {
      const handler = createAppointmentBookHandler({ clock: fixedClock });
      const invertedInput = {
        ...validBase,
        window_start: '2026-10-05T16:00:00.000Z',
        window_end: '2026-10-05T15:00:00.000Z'
      };

      await assert.rejects(
        async () => handler(invertedInput, { tenantCtx, clock: fixedClock }),
        /window_end .* must be strictly after window_start/
      );
    });

    it('rejects missing or empty contact object', async () => {
      const handler = createAppointmentBookHandler({ clock: fixedClock });
      await assert.rejects(
        async () => handler({ ...validBase, contact: {} }, { tenantCtx, clock: fixedClock }),
        /contact must contain at least name, phone, or email/
      );
    });

    it('rejects missing conversation_id', async () => {
      const handler = createAppointmentBookHandler({ clock: fixedClock });
      await assert.rejects(
        async () => handler({ ...validBase, conversation_id: '' }, { tenantCtx, clock: fixedClock }),
        /conversation_id is required/
      );
    });
  });

  describe('Business Hours Enforcement & Tenant Overrides', () => {
    const baseInput = {
      service: 'hvac_tuneup',
      timezone: 'America/Chicago',
      contact: { name: 'Sarah Jenkins', phone: '+14699166767' },
      conversation_id: 'conv_tuneup_99'
    };

    it('rejects appointment outside standard business hours in future', async () => {
      const handler = createAppointmentBookHandler({ clock: fixedClock });
      // Tuesday Oct 6: 06:00 CDT to 07:00 CDT (11:00 UTC to 12:00 UTC) -> outside 08:00 - 18:00
      const earlyMorningFuture = {
        ...baseInput,
        window_start: '2026-10-06T11:00:00.000Z',
        window_end: '2026-10-06T12:00:00.000Z'
      };

      await assert.rejects(
        async () => handler(earlyMorningFuture, { tenantCtx, clock: fixedClock }),
        /Appointment window outside business hours/
      );
    });

    it('accepts appointment with custom tenant business hours override', async () => {
      const handler = createAppointmentBookHandler({ clock: fixedClock });
      // Tuesday Oct 6: 06:00 CDT with custom business hours starting at 05:00
      const earlyMorningCustom = {
        ...baseInput,
        window_start: '2026-10-06T11:00:00.000Z',
        window_end: '2026-10-06T12:00:00.000Z',
        business_hours: {
          start: '05:00',
          end: '22:00',
          days: [1, 2, 3, 4, 5]
        }
      };

      const res = await handler(earlyMorningCustom, { tenantCtx, clock: fixedClock });
      assert.equal(res.ok, true);
      assert.ok(res.appointment_id);
    });
  });

  describe('Connector Contract & Idempotency', () => {
    const validBooking = {
      service: 'commercial_roof_assessment',
      window_start: '2026-10-05T17:00:00.000Z', // 12:00 CDT
      window_end: '2026-10-05T18:00:00.000Z',   // 13:00 CDT
      timezone: 'America/Chicago',
      contact: {
        name: 'David Keller',
        phone: '+18173099156',
        email: 'david.keller@agentangel.io'
      },
      conversation_id: 'conv_roof_301'
    };

    it('creates appointment with fake connector and sets receipt evidence', async () => {
      const fakeConnector = createFakeAppointmentConnector();
      const handler = createAppointmentBookHandler({ connector: fakeConnector, clock: fixedClock });
      const evidence = {};

      const res = await handler(validBooking, { tenantCtx, evidence, clock: fixedClock });
      assert.equal(res.ok, true);
      assert.ok(res.appointment_id.startsWith('apt_'));
      assert.equal(res.external_ref, res.appointment_id);
      assert.equal(res.idempotency_key, 'conv_roof_301:2026-10-05T17:00:00.000Z');

      // Evidence verified
      assert.equal(evidence.appointment_id, res.appointment_id);
      assert.equal(evidence.external_ref, res.appointment_id);
      assert.equal(evidence.service, 'commercial_roof_assessment');
      assert.equal(evidence.idempotency_key, res.idempotency_key);

      // Stored record verified
      const record = fakeConnector.getAppointment(res.appointment_id);
      assert.ok(record);
      assert.equal(record.service, 'commercial_roof_assessment');
      assert.equal(record.status, 'CONFIRMED');
    });

    it('integrates seamlessly with SystemOfRecord fake_sor', async () => {
      const fakeSor = createFakeSystemOfRecord({ defaultTenant: 'ten_appt_prod' });
      const handler = createAppointmentBookHandler({ connector: fakeSor, clock: fixedClock });

      const res = await handler(validBooking, { tenantCtx, clock: fixedClock });
      assert.equal(res.ok, true);
      assert.ok(res.appointment_id);
      assert.equal(res.external_ref, res.appointment_id);
      assert.equal(res.data.status, 'CONFIRMED');
    });

    it('preserves deterministic idempotency key across multiple invocations', async () => {
      const handler = createAppointmentBookHandler({ clock: fixedClock });
      const res1 = await handler(validBooking, { tenantCtx, clock: fixedClock });
      const res2 = await handler(validBooking, { tenantCtx, clock: fixedClock });

      assert.equal(res1.idempotency_key, res2.idempotency_key);
      assert.equal(res1.idempotency_key, 'conv_roof_301:2026-10-05T17:00:00.000Z');
    });
  });

  describe('Executor Integration', () => {
    it('requires customer confirmation when confirmed flag is not provided', async () => {
      const fakeConnector = createFakeAppointmentConnector();
      const handler = createAppointmentBookHandler({ connector: fakeConnector, clock: fixedClock });

      const registry = createActionRegistry();
      registry.register(appointmentBookDef, handler);

      const executor = createActionExecutor({
        registry,
        connector: fakeConnector,
        clock: fixedClock
      });

      const unconfirmedRes = await executor.execute(tenantCtx, {
        name: 'appointment.book',
        input: {
          service: 'electrical_panel_upgrade',
          window_start: '2026-10-05T19:00:00.000Z',
          window_end: '2026-10-05T20:00:00.000Z',
          timezone: 'America/Chicago',
          contact: { name: 'Robert Miller', phone: '+19723099156' },
          conversation_id: 'conv_exec_unconf'
        }
      });

      assert.equal(unconfirmedRes.status, 'CONFIRMATION_REQUIRED');
      assert.equal(unconfirmedRes.ok, false);
      assert.equal(unconfirmedRes.error.code, 'CONFIRMATION_REQUIRED');
    });

    it('executes appointment.book through createActionExecutor with confirmed: true', async () => {
      const fakeConnector = createFakeAppointmentConnector();
      const handler = createAppointmentBookHandler({ connector: fakeConnector, clock: fixedClock });

      const registry = createActionRegistry();
      registry.register(appointmentBookDef, handler);

      const executor = createActionExecutor({
        registry,
        connector: fakeConnector,
        clock: fixedClock
      });

      const result = await executor.execute(tenantCtx, {
        name: 'appointment.book',
        confirmed: true,
        input: {
          service: 'electrical_panel_upgrade',
          window_start: '2026-10-05T19:00:00.000Z', // 14:00 CDT
          window_end: '2026-10-05T20:00:00.000Z',   // 15:00 CDT
          timezone: 'America/Chicago',
          contact: {
            name: 'Robert Miller',
            phone: '+19723099156'
          },
          conversation_id: 'conv_exec_panel_11'
        }
      });

      assert.equal(result.ok, true);
      assert.equal(result.status, 'SUCCEEDED');
      assert.equal(result.output.ok, true);
      assert.ok(result.output.appointment_id);
      assert.ok(result.receipt);
      assert.equal(result.receipt.outcome, 'SUCCESS');
      assert.equal(result.receipt.external_ref, result.output.appointment_id);
    });
  });
});
