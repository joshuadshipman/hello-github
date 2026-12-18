'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createQuietHoursGate, FIFTEEN_MINUTES_MS } = require('../../src/consent/quiet_hours_gate');
const { ERROR_CODES, OmniError } = require('../../src/contracts/errors');

const TO = '+15555550199';
const T0_ISO = '2026-10-05T12:00:00.000Z';
const T0_MS = Date.parse(T0_ISO);

/**
 * Creates an in-memory stub quietHours provider recording all canSend calls.
 *
 * @param {object|Function} [behavior={ ok: true }]
 * @returns {object} Stub quietHours provider
 */
function createStubQuietHours(behavior = { ok: true }) {
  const calls = [];
  return {
    calls,
    async canSend(opts) {
      // Record only properties explicitly passed to opts
      calls.push({ ...opts });
      if (typeof behavior === 'function') {
        return behavior(opts);
      }
      return behavior;
    }
  };
}

describe('Consent: Quiet Hours Gate (OMNI-SMS-016)', () => {
  describe('Factory validation', () => {
    it('throws CONFIG_MISSING when quietHours is missing or lacks canSend', () => {
      assert.throws(
        () => createQuietHoursGate(),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONFIG_MISSING
      );
      assert.throws(
        () => createQuietHoursGate({ quietHours: {} }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONFIG_MISSING
      );
    });
  });

  describe('DoD Requirement 1: 14m vs 16m Transactional Reply Window', () => {
    it('allows a TRANSACTIONAL reply to an inbound message 14 minutes old without calling canSend', async () => {
      const stub = createStubQuietHours({
        ok: false,
        reason: 'QUIET_HOURS',
        nextOpenAt: '2026-10-05T14:00:00.000Z',
        deferSeconds: 3600
      });

      const gate = createQuietHoursGate({ quietHours: stub });

      const inboundAt = new Date(T0_MS);
      const now14m = new Date(T0_MS + 14 * 60 * 1000);

      const result = await gate({
        to: TO,
        purpose: 'TRANSACTIONAL',
        replyToInboundAt: inboundAt,
        now: now14m
      });

      assert.equal(result.decision, 'ALLOW');
      assert.equal(result.status, 'ALLOW');
      assert.equal(stub.calls.length, 0, 'canSend must NOT be called for a 14-minute-old transactional reply');
    });

    it('calls canSend for a TRANSACTIONAL reply to an inbound message 16 minutes old', async () => {
      const stub = createStubQuietHours({
        ok: false,
        reason: 'QUIET_HOURS (21:00-08:00)',
        nextOpenAt: '2026-10-05T14:00:00.000Z',
        deferSeconds: 3600
      });

      const gate = createQuietHoursGate({ quietHours: stub });

      const inboundAt = new Date(T0_MS);
      const now16m = new Date(T0_MS + 16 * 60 * 1000);

      const result = await gate({
        to: TO,
        purpose: 'TRANSACTIONAL',
        replyToInboundAt: inboundAt,
        now: now16m
      });

      assert.equal(result.decision, 'DEFER');
      assert.equal(result.status, 'DEFER');
      assert.equal(result.until, '2026-10-05T14:00:00.000Z');
      assert.equal(result.deferSeconds, 3600);
      assert.equal(stub.calls.length, 1, 'canSend MUST be called for a 16-minute-old transactional reply');
    });

    it('allows a TRANSACTIONAL reply at exactly 15 minutes boundary without calling canSend', async () => {
      const stub = createStubQuietHours({ ok: false });
      const gate = createQuietHoursGate({ quietHours: stub });

      const inboundAt = new Date(T0_MS);
      const now15m = new Date(T0_MS + FIFTEEN_MINUTES_MS);

      const result = await gate({
        to: TO,
        purpose: 'TRANSACTIONAL',
        replyToInboundAt: inboundAt,
        now: now15m
      });

      assert.equal(result.status, 'ALLOW');
      assert.equal(stub.calls.length, 0);
    });
  });

  describe('DoD Requirement 2: canSend payload shape verification', () => {
    it('records canSend call with kind: marketing, recipient in to, and NO tenant, tz, or window property', async () => {
      const stub = createStubQuietHours({ ok: true });
      const gate = createQuietHoursGate({ quietHours: stub });

      const now = new Date(T0_MS + 20 * 60 * 1000);

      await gate({
        tenantId: 'ten_quiet_01',
        to: TO,
        purpose: 'MARKETING',
        now
      });

      assert.equal(stub.calls.length, 1);
      const recorded = stub.calls[0];

      // Assert exact required properties
      assert.equal(recorded.kind, 'marketing');
      assert.equal(recorded.to, TO);

      // Assert forbidden properties are strictly absent
      assert.equal('tenant' in recorded, false, 'tenant property must NOT be present in canSend call');
      assert.equal('tz' in recorded, false, 'tz property must NOT be present in canSend call');
      assert.equal('window' in recorded, false, 'window property must NOT be present in canSend call');
      assert.equal(recorded.tenant, undefined);
      assert.equal(recorded.tz, undefined);
      assert.equal(recorded.window, undefined);
    });

    it('converts non-exempt TRANSACTIONAL send without replyToInboundAt into a marketing-window check', async () => {
      const stub = createStubQuietHours({ ok: true });
      const gate = createQuietHoursGate({ quietHours: stub });

      await gate({
        to: TO,
        purpose: 'TRANSACTIONAL',
        now: new Date(T0_MS)
      });

      assert.equal(stub.calls.length, 1);
      assert.equal(stub.calls[0].kind, 'marketing');
      assert.equal(stub.calls[0].to, TO);
    });
  });

  describe('DoD Requirement 3: Zero require of a path outside the package', () => {
    it('quiet_hours_gate.js contains no reference to _Shared or paths outside package', () => {
      const gatePath = path.resolve(__dirname, '../../src/consent/quiet_hours_gate.js');
      const fileContent = fs.readFileSync(gatePath, 'utf8');

      const sharedMatch = fileContent.match(/_Shared/g);
      assert.equal(sharedMatch, null, 'quiet_hours_gate.js must not contain "_Shared"');

      // Check for any outside relative requires like require('../../..')
      const outsideRequires = fileContent.match(/require\s*\(\s*['"]\.\.\/\.\.\/\.\./g);
      assert.equal(outsideRequires, null, 'quiet_hours_gate.js must not require outside the package');
    });
  });

  describe('Decision formatting & SmsSender interoperability', () => {
    it('returns { decision: "ALLOW", status: "ALLOW" } when canSend is ok', async () => {
      const stub = createStubQuietHours({ ok: true });
      const gate = createQuietHoursGate({ quietHours: stub });

      const result = await gate({
        to: TO,
        purpose: 'MARKETING',
        now: new Date(T0_MS)
      });

      assert.deepEqual(result, {
        decision: 'ALLOW',
        status: 'ALLOW'
      });
    });

    it('returns { decision: "DEFER", status: "DEFER", until, deferSeconds, reason } when canSend is not ok', async () => {
      const stub = createStubQuietHours({
        ok: false,
        reason: 'QUIET_HOURS (21:00-08:00 America/Chicago)',
        nextOpenAt: '2026-10-05T13:00:00.000Z',
        deferSeconds: 3600
      });

      const gate = createQuietHoursGate({ quietHours: stub });

      const result = await gate({
        to: TO,
        purpose: 'MARKETING',
        now: new Date(T0_MS)
      });

      assert.equal(result.decision, 'DEFER');
      assert.equal(result.status, 'DEFER');
      assert.equal(result.until, '2026-10-05T13:00:00.000Z');
      assert.equal(result.deferSeconds, 3600);
      assert.equal(result.reason, 'QUIET_HOURS (21:00-08:00 America/Chicago)');
    });

    it('supports two-argument gate(tenantId, params) signature from SmsSender', async () => {
      const stub = createStubQuietHours({ ok: true });
      const gate = createQuietHoursGate({ quietHours: stub });

      const result = await gate('ten_custom_1', {
        to: TO,
        purpose: 'MARKETING',
        now: new Date(T0_MS)
      });

      assert.equal(result.status, 'ALLOW');
      assert.equal(stub.calls.length, 1);
    });

    it('supports gate.check and gate.gate aliases', async () => {
      const stub = createStubQuietHours({ ok: true });
      const gate = createQuietHoursGate({ quietHours: stub });

      assert.equal(typeof gate.check, 'function');
      assert.equal(typeof gate.gate, 'function');

      const checkRes = await gate.check({ to: TO, purpose: 'MARKETING', now: new Date(T0_MS) });
      assert.equal(checkRes.status, 'ALLOW');
    });

    it('handles recipient passed as object with value/phone property', async () => {
      const stub = createStubQuietHours({ ok: true });
      const gate = createQuietHoursGate({ quietHours: stub });

      await gate({
        to: { value: '+15555550188' },
        purpose: 'MARKETING',
        now: new Date(T0_MS)
      });

      assert.equal(stub.calls[0].to, '+15555550188');
    });
  });

  describe('Integration with real shared quiet_hours module', () => {
    it('executes end-to-end when passed the real SHARED quiet_hours module', async () => {
      // In the test, we may require the shared module to verify real compatibility
      const sharedQuietHours = require('../../../../../_Shared/quiet_hours');
      const gate = createQuietHoursGate({ quietHours: sharedQuietHours });

      // Chicago 12:00 PM UTC = 7:00 AM Central (which is inside quiet hours 21:00-08:00)
      const morningChicagoUtc = new Date('2026-10-05T12:00:00.000Z'); // 7:00 AM CDT -> quiet hours
      const midDayChicagoUtc = new Date('2026-10-05T18:00:00.000Z'); // 1:00 PM CDT -> open

      // A 214 area code is Dallas (Central Time)
      const dallasPhone = '+12145550123';

      // 1. Transactional reply inside 15m is allowed even during Chicago morning quiet hours
      const allowedReply = await gate({
        to: dallasPhone,
        purpose: 'TRANSACTIONAL',
        replyToInboundAt: new Date(morningChicagoUtc.getTime() - 5 * 60 * 1000),
        now: morningChicagoUtc
      });
      assert.equal(allowedReply.status, 'ALLOW');

      // 2. Marketing send during Chicago 7 AM CDT is deferred
      const deferredMarketing = await gate({
        to: dallasPhone,
        purpose: 'MARKETING',
        now: morningChicagoUtc
      });
      assert.equal(deferredMarketing.status, 'DEFER');
      assert.ok(deferredMarketing.until !== null);
      assert.ok(deferredMarketing.deferSeconds > 0);

      // 3. Marketing send during Chicago 1 PM CDT is allowed
      const openMarketing = await gate({
        to: dallasPhone,
        purpose: 'MARKETING',
        now: midDayChicagoUtc
      });
      assert.equal(openMarketing.status, 'ALLOW');
    });
  });
});
