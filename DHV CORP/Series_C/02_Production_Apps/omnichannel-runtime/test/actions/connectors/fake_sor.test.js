'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  REQUIRED_SOR_METHODS,
  validateSystemOfRecordPort,
  assertSystemOfRecordPort
} = require('../../../src/actions/connectors/connector_port');
const { createFakeSystemOfRecord } = require('../../../src/actions/connectors/fake_sor');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

describe('SystemOfRecordPort and FakeSOR (OMNI-ACT-006)', () => {
  it('validates SystemOfRecordPort interface contract and throws on incomplete adapters', () => {
    assert.equal(REQUIRED_SOR_METHODS.length, 11);

    const validSor = createFakeSystemOfRecord();
    const validation = validateSystemOfRecordPort(validSor);
    assert.equal(validation.valid, true);
    assert.deepEqual(validation.missing, []);
    assert.doesNotThrow(() => assertSystemOfRecordPort(validSor));

    // Incomplete candidate
    const incomplete = { findCustomer: async () => ({}) };
    const invalidRes = validateSystemOfRecordPort(incomplete);
    assert.equal(invalidRes.valid, false);
    assert.equal(invalidRes.missing.length, 10);

    assert.throws(
      () => assertSystemOfRecordPort(incomplete),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });

  it('queries seeded customers, policies, and claims returning { external_ref, data }', async () => {
    const sor = createFakeSystemOfRecord();

    // 1. findCustomer by phone
    const byPhone = await sor.findCustomer({ phone: '+15552345678' });
    assert.equal(byPhone.external_ref, 'cus_sample_01');
    assert.equal(byPhone.data.matches, 1);
    assert.equal(byPhone.data.customer.name, 'John Doe');

    // 2. findCustomer by email
    const byEmail = await sor.findCustomer({ email: 'jane.smith@example.com' });
    assert.equal(byEmail.external_ref, 'cus_sample_02');
    assert.equal(byEmail.data.matches, 1);

    // 3. findCustomer non-existent
    const noMatch = await sor.findCustomer({ phone: '+19999999999' });
    assert.equal(noMatch.external_ref, null);
    assert.equal(noMatch.data.matches, 0);

    // 4. getPolicyOrCase
    const policyRes = await sor.getPolicyOrCase('pol_auto_9901');
    assert.equal(policyRes.external_ref, 'pol_auto_9901');
    assert.equal(policyRes.data.status, 'ACTIVE');

    await assert.rejects(
      () => sor.getPolicyOrCase('pol_nonexistent'),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.NOT_FOUND
    );

    // 5. getClaimOrServiceStatus
    const claimRes = await sor.getClaimOrServiceStatus('clm_auto_4401');
    assert.equal(claimRes.external_ref, 'clm_auto_4401');
    assert.equal(claimRes.data.status, 'IN_REVIEW');

    await assert.rejects(
      () => sor.getClaimOrServiceStatus('clm_missing'),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.NOT_FOUND
    );
  });

  it('executes creation and mutation methods with proper external_ref generation', async () => {
    const sor = createFakeSystemOfRecord();

    // 1. createLead
    const leadRes = await sor.createLead({
      name: 'Bob Miller',
      phone: '+15554443322',
      email: 'bob@example.com'
    });
    assert.ok(leadRes.external_ref.startsWith('lead_'));
    assert.equal(leadRes.data.name, 'Bob Miller');

    // 2. createIntake
    const intakeRes = await sor.createIntake({
      incident_date: '2026-10-01',
      vehicle_vin: '1HGCR2F83HA123456',
      description: 'Hail damage'
    });
    assert.ok(intakeRes.external_ref.startsWith('int_'));
    assert.equal(intakeRes.data.vehicle_vin, '1HGCR2F83HA123456');

    // 3. updateContact
    const contactRes = await sor.updateContact('cus_sample_01', {
      address: '789 Pine Rd, Fort Worth, TX'
    });
    assert.equal(contactRes.external_ref, 'cus_sample_01');
    assert.equal(contactRes.data.address, '789 Pine Rd, Fort Worth, TX');

    // 4. bookAppointment, rescheduleAppointment, cancelAppointment
    const bookRes = await sor.bookAppointment({
      customer_id: 'cus_sample_01',
      slot_time: '2026-10-20T10:00:00Z',
      service: 'REPAIR_ESTIMATE'
    });
    assert.ok(bookRes.external_ref.startsWith('apt_'));
    const aptId = bookRes.external_ref;
    assert.equal(bookRes.data.status, 'CONFIRMED');

    const reschedRes = await sor.rescheduleAppointment(aptId, {
      slot_time: '2026-10-22T14:00:00Z'
    });
    assert.equal(reschedRes.external_ref, aptId);
    assert.equal(reschedRes.data.status, 'RESCHEDULED');
    assert.equal(reschedRes.data.slot_time, '2026-10-22T14:00:00Z');

    const cancelRes = await sor.cancelAppointment(aptId);
    assert.equal(cancelRes.external_ref, aptId);
    assert.equal(cancelRes.data.status, 'CANCELLED');

    // 5. createTask
    const taskRes = await sor.createTask({
      title: 'Review insurance police report',
      due_at: '2026-10-05T18:00:00Z'
    });
    assert.ok(taskRes.external_ref.startsWith('tsk_'));
    assert.equal(taskRes.data.title, 'Review insurance police report');

    // 6. createTicket
    const ticketRes = await sor.createTicket({
      subject: 'Billing inquiry',
      category: 'BILLING',
      priority: 'HIGH'
    });
    assert.ok(ticketRes.external_ref.startsWith('tkt_'));
    assert.equal(ticketRes.data.priority, 'HIGH');
  });

  it('supports failNext switch control for targeted and global failure injection', async () => {
    const sor = createFakeSystemOfRecord();

    // Specific method failNext
    sor.failNext('createLead', new OmniError(ERROR_CODES.PROVIDER_UNAVAILABLE, 'Lead service unavailable'));

    // Other method works
    const customerRes = await sor.findCustomer({ phone: '+15552345678' });
    assert.equal(customerRes.data.matches, 1);

    // Targeted method fails once
    await assert.rejects(
      () => sor.createLead({ name: 'Failing lead' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.PROVIDER_UNAVAILABLE
    );

    // Targeted method recovers on next call
    const recovered = await sor.createLead({ name: 'Recovered lead' });
    assert.ok(recovered.external_ref);

    // Global failNext
    sor.failNext(new OmniError(ERROR_CODES.RATE_LIMITED, 'Rate limit reached'));
    await assert.rejects(
      () => sor.findCustomer({ name: 'John' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.RATE_LIMITED
    );

    // Recovers
    const okAgain = await sor.findCustomer({ name: 'John' });
    assert.equal(okAgain.data.matches, 1);
  });

  it('supports setLatency and setOutage controls', async () => {
    const sor = createFakeSystemOfRecord();

    // 1. Latency simulation
    sor.setLatency('findCustomer', 25);
    const start = Date.now();
    await sor.findCustomer({ phone: '+15552345678' });
    const elapsed = Date.now() - start;
    assert.ok(elapsed >= 20);

    // 2. Outage simulation
    sor.setOutage(true);
    await assert.rejects(
      () => sor.findCustomer({ phone: '+15552345678' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.PROVIDER_UNAVAILABLE
    );
    await assert.rejects(
      () => sor.createLead({ name: 'During outage' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.PROVIDER_UNAVAILABLE
    );

    // Disable outage
    sor.setOutage(false);
    const restored = await sor.findCustomer({ phone: '+15552345678' });
    assert.equal(restored.data.matches, 1);
  });

  it('records call history and supports getCallLog / clearCallLog', async () => {
    const sor = createFakeSystemOfRecord();
    sor.clearCallLog();
    assert.equal(sor.getCallLog().length, 0);

    await sor.findCustomer({ phone: '+15552345678' });
    await sor.createLead({ name: 'Logged Lead' });

    const log = sor.getCallLog();
    assert.equal(log.length, 2);
    assert.equal(log[0].method, 'findCustomer');
    assert.equal(log[0].success, true);
    assert.equal(log[1].method, 'createLead');
    assert.equal(log[1].success, true);

    sor.clearCallLog();
    assert.equal(sor.getCallLog().length, 0);
  });

  it('enforces multi-tenant data isolation and provides forTenant proxy', async () => {
    const sor = createFakeSystemOfRecord();

    const tenantA = sor.forTenant('ten_tenant_a');
    const tenantB = sor.forTenant('ten_tenant_b');

    // Create lead in Tenant A
    const leadA = await tenantA.createLead({ name: 'Tenant A Customer' });

    // Verify lead exists in Tenant A
    const allA = await tenantA.getCallLog();
    assert.ok(allA.length >= 1);

    // Verify Tenant B has separate stores
    const customerB = await tenantB.findCustomer({ phone: '+15550000000' });
    assert.equal(customerB.data.matches, 0);
  });
});
