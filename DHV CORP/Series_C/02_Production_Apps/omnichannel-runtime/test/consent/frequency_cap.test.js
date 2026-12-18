'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { fixedClock } = require('../../src/contracts/clock');
const { createFrequencyCapGate } = require('../../src/consent/frequency_cap');

const TENANT = 'ten_cap_test';
const OTHER_TENANT = 'ten_cap_other';
const RECIPIENT = '+15555550100';
const T0 = '2026-10-04T12:00:00.000Z';
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** In-memory events port: a plain array of envelopes, scoped by tenant on read. */
function memoryEvents() {
  const log = [];
  let seq = 0;
  return {
    log,
    append(evt) {
      seq += 1;
      log.push({ event_id: `evt_${seq}`, ...evt });
    },
    listEvents(tenantId) {
      return log.filter((e) => e.tenant_id === tenantId);
    }
  };
}

function sentEvent(opts) {
  const { tenantId = TENANT, recipient = RECIPIENT, purpose, recordedAt, replyTo } = opts;
  const ref = 'ref' in opts ? opts.ref : 'SM_ref_1';
  const evt = {
    tenant_id: tenantId,
    type: 'message.sent',
    recipient,
    purpose,
    recorded_at: recordedAt,
    provider_message_ref: ref
  };
  if (replyTo !== undefined) evt.reply_to_event_id = replyTo;
  return evt;
}

function setup(startIso = T0) {
  const clock = fixedClock(startIso);
  const events = memoryEvents();
  const gate = createFrequencyCapGate({ events, clock });
  return { clock, events, gate };
}

describe('Consent: frequency cap gate', () => {
  it('denies the second MARKETING send inside 24h with RATE_LIMITED and allows it again 24h + 1ms later', async () => {
    const { clock, events, gate } = setup();

    assert.deepEqual(
      await gate.check({ tenantId: TENANT, recipient: RECIPIENT, purpose: 'MARKETING' }),
      { decision: 'ALLOW' }
    );
    events.append(sentEvent({ purpose: 'MARKETING', recordedAt: clock.iso() }));

    clock.advance(HOUR_MS);
    const denied = await gate.check({ tenantId: TENANT, recipient: RECIPIENT, purpose: 'MARKETING' });
    assert.equal(denied.decision, 'DENY');
    assert.equal(denied.code, 'RATE_LIMITED');

    clock.advance(DAY_MS - HOUR_MS + 1);
    assert.deepEqual(
      await gate.check({ tenantId: TENANT, recipient: RECIPIENT, purpose: 'MARKETING' }),
      { decision: 'ALLOW' }
    );
  });

  it('enforces the 4 per 30 days MARKETING cap across days', async () => {
    const { clock, events, gate } = setup();

    for (let day = 0; day < 4; day += 1) {
      const verdict = await gate.check({ tenantId: TENANT, recipient: RECIPIENT, purpose: 'MARKETING' });
      assert.equal(verdict.decision, 'ALLOW', `day ${day} should be allowed`);
      events.append(sentEvent({ purpose: 'MARKETING', recordedAt: clock.iso() }));
      clock.advance(DAY_MS + HOUR_MS);
    }

    const denied = await gate.check({ tenantId: TENANT, recipient: RECIPIENT, purpose: 'MARKETING' });
    assert.equal(denied.decision, 'DENY');
    assert.equal(denied.code, 'RATE_LIMITED');
  });

  it('denies the seventh TRANSACTIONAL non-reply send inside 24h and allows the sixth', async () => {
    const { clock, events, gate } = setup();

    for (let i = 0; i < 6; i += 1) {
      const verdict = await gate.check({ tenantId: TENANT, recipient: RECIPIENT, purpose: 'TRANSACTIONAL' });
      assert.equal(verdict.decision, 'ALLOW', `send ${i + 1} should be allowed`);
      events.append(sentEvent({ purpose: 'TRANSACTIONAL', recordedAt: clock.iso(), ref: `SM_${i}` }));
      clock.advance(HOUR_MS);
    }

    const denied = await gate.check({ tenantId: TENANT, recipient: RECIPIENT, purpose: 'TRANSACTIONAL' });
    assert.equal(denied.decision, 'DENY');
    assert.equal(denied.code, 'RATE_LIMITED');
  });

  it('allows a reply regardless of the counts', async () => {
    const { clock, events, gate } = setup();

    events.append(sentEvent({ purpose: 'MARKETING', recordedAt: clock.iso(), ref: 'SM_m' }));
    for (let i = 0; i < 6; i += 1) {
      events.append(sentEvent({ purpose: 'TRANSACTIONAL', recordedAt: clock.iso(), ref: `SM_t${i}` }));
    }

    assert.equal(
      (await gate.check({ tenantId: TENANT, recipient: RECIPIENT, purpose: 'TRANSACTIONAL' })).decision,
      'DENY'
    );
    assert.deepEqual(
      await gate.check({
        tenantId: TENANT,
        recipient: RECIPIENT,
        purpose: 'TRANSACTIONAL',
        replyToEventId: 'evt_inbound_1'
      }),
      { decision: 'ALLOW' }
    );
    assert.deepEqual(
      await gate.check({
        tenantId: TENANT,
        recipient: RECIPIENT,
        purpose: 'MARKETING',
        replyToEventId: 'evt_inbound_2'
      }),
      { decision: 'ALLOW' }
    );
  });

  it('does not count replies toward the caps', async () => {
    const { clock, events, gate } = setup();

    for (let i = 0; i < 10; i += 1) {
      events.append(sentEvent({ purpose: 'TRANSACTIONAL', recordedAt: clock.iso(), ref: `SM_r${i}`, replyTo: 'evt_in' }));
    }

    assert.deepEqual(
      await gate.check({ tenantId: TENANT, recipient: RECIPIENT, purpose: 'TRANSACTIONAL' }),
      { decision: 'ALLOW' }
    );
  });

  it('ignores message.sent events without a string provider_message_ref', async () => {
    const { clock, events, gate } = setup();

    events.append(sentEvent({ purpose: 'MARKETING', recordedAt: clock.iso(), ref: undefined }));
    events.append(sentEvent({ purpose: 'MARKETING', recordedAt: clock.iso(), ref: 42 }));
    events.append(sentEvent({ purpose: 'MARKETING', recordedAt: clock.iso(), ref: null }));

    assert.deepEqual(
      await gate.check({ tenantId: TENANT, recipient: RECIPIENT, purpose: 'MARKETING' }),
      { decision: 'ALLOW' }
    );
  });

  it('counts only events for the same tenant, recipient and purpose', async () => {
    const { clock, events, gate } = setup();

    events.append(sentEvent({ tenantId: OTHER_TENANT, purpose: 'MARKETING', recordedAt: clock.iso() }));
    events.append(sentEvent({ recipient: '+15555550199', purpose: 'MARKETING', recordedAt: clock.iso() }));
    events.append(sentEvent({ purpose: 'TRANSACTIONAL', recordedAt: clock.iso() }));
    events.append({ ...sentEvent({ purpose: 'MARKETING', recordedAt: clock.iso() }), type: 'message.received' });

    assert.deepEqual(
      await gate.check({ tenantId: TENANT, recipient: RECIPIENT, purpose: 'MARKETING' }),
      { decision: 'ALLOW' }
    );
  });

  it('throws VALIDATION_FAILED for an unknown purpose or missing tenant', async () => {
    const { gate } = setup();

    await assert.rejects(
      gate.check({ tenantId: TENANT, recipient: RECIPIENT, purpose: 'PROMO' }),
      (err) => err.code === 'VALIDATION_FAILED'
    );
    await assert.rejects(
      gate.check({ tenantId: '', recipient: RECIPIENT, purpose: 'MARKETING' }),
      (err) => err.code === 'VALIDATION_FAILED'
    );
  });

  it('refuses to construct without an events port or clock', () => {
    assert.throws(() => createFrequencyCapGate({ clock: fixedClock(T0) }), (err) => err.code === 'CONFIG_MISSING');
    assert.throws(() => createFrequencyCapGate({ events: memoryEvents() }), (err) => err.code === 'CONFIG_MISSING');
  });
});
