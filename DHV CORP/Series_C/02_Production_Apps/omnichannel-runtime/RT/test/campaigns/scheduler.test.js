'use strict';

/**
 * Unit Test Suite for Campaign Scheduler (OMNI-CMP-003)
 * ======================================================
 * Authority: Law T3.1 / Law T0.1 / DoD OMNI-CMP-003
 *
 * Requirements & DoD:
 * 1. With a fake placeCall and a fixedClock inside the window, tick dispatches exactly
 *    concurrency_cap recipients and leaves the rest PENDING.
 * 2. Calling tick twice at the same instant produces one provider call per dispatched recipient.
 * 3. A sender throwing OmniError CONSENT_REQUIRED leaves the recipient SKIPPED with zero later attempts.
 * 4. After pause(), tick makes zero provider calls; after resume() it continues.
 * 5. A recipient reaches FAILED after exactly retry.max_attempts counted attempts spaced by spacing_minutes.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

let CampaignScheduler;
let createCampaignScheduler;
let CAMPAIGN_STATES;
let RECIPIENT_STATES;
let isInsideCallingWindow;
let fixedClock;
let OmniError;
let ERROR_CODES;

try {
  ({
    CampaignScheduler,
    createCampaignScheduler,
    CAMPAIGN_STATES,
    RECIPIENT_STATES,
    isInsideCallingWindow
  } = require('../../src/campaigns/scheduler'));
} catch (_) {
  try {
    ({
      CampaignScheduler,
      createCampaignScheduler,
      CAMPAIGN_STATES,
      RECIPIENT_STATES,
      isInsideCallingWindow
    } = require('../../../DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/src/campaigns/scheduler'));
  } catch (err) {
    throw new Error('Failed to load scheduler module: ' + err.message);
  }
}

try {
  ({ fixedClock } = require('../../src/contracts/clock'));
  ({ OmniError, ERROR_CODES } = require('../../src/contracts/errors'));
} catch (_) {
  try {
    ({ fixedClock } = require('../../../DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/src/contracts/clock'));
    ({ OmniError, ERROR_CODES } = require('../../../DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/src/contracts/errors'));
  } catch (err) {
    throw new Error('Failed to load contract modules: ' + err.message);
  }
}

test('Campaign Scheduler with Retry, Pause and Concurrency Capping (OMNI-CMP-003)', async (suite) => {
  // 1. DoD: Concurrency Cap and PENDING retention inside window
  await suite.test('DoD: tick dispatches exactly concurrency_cap recipients and leaves the rest PENDING', async () => {
    // Calling window 08:00 to 20:00 UTC. Fixed clock at 10:00 UTC (inside window)
    const clock = fixedClock('2026-10-06T10:00:00.000Z');
    const calledRecipients = [];

    const fakePlaceCall = async (payload) => {
      calledRecipients.push(payload);
      return { call_id: `call_${payload.recipient_id}`, status: 'initiated' };
    };

    const recipients = [
      { id: 'rec_1', phone: '+15550100001', name: 'Alice' },
      { id: 'rec_2', phone: '+15550100002', name: 'Bob' },
      { id: 'rec_3', phone: '+15550100003', name: 'Charlie' },
      { id: 'rec_4', phone: '+15550100004', name: 'Diana' },
      { id: 'rec_5', phone: '+15550100005', name: 'Evan' }
    ];

    const scheduler = createCampaignScheduler({
      campaign: {
        id: 'cmp_concurrency_test',
        tenant_id: 'ten_test_01',
        channel: 'VOICE',
        concurrency_cap: 2,
        calling_window: { start_hour: 8, end_hour: 20 }
      },
      recipients,
      placeCall: fakePlaceCall,
      clock
    });

    const result = await scheduler.tick(clock.now());

    // Dispatches exactly concurrency_cap (2)
    assert.equal(result.dispatched, 2);
    assert.equal(calledRecipients.length, 2);
    assert.equal(calledRecipients[0].recipient_id, 'rec_1');
    assert.equal(calledRecipients[1].recipient_id, 'rec_2');

    // The remaining 3 recipients must be left PENDING
    const recs = scheduler.getRecipients();
    assert.equal(recs[0].status, RECIPIENT_STATES.COMPLETED);
    assert.equal(recs[1].status, RECIPIENT_STATES.COMPLETED);
    assert.equal(recs[2].status, RECIPIENT_STATES.PENDING);
    assert.equal(recs[3].status, RECIPIENT_STATES.PENDING);
    assert.equal(recs[4].status, RECIPIENT_STATES.PENDING);
  });

  // 2. DoD: Calling tick twice at the same instant produces one provider call per dispatched recipient
  await suite.test('DoD: Calling tick twice at the same instant produces one provider call per dispatched recipient', async () => {
    const clock = fixedClock('2026-10-06T10:00:00.000Z');
    let providerCallCount = 0;
    const providerCalledRecipients = [];

    const fakePlaceCall = async (payload) => {
      providerCallCount++;
      providerCalledRecipients.push(payload.recipient_id);
      // Small delay simulating network
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { call_id: `call_${payload.recipient_id}` };
    };

    const recipients = [
      { id: 'rec_double_1', phone: '+15550100011' },
      { id: 'rec_double_2', phone: '+15550100012' }
    ];

    const scheduler = createCampaignScheduler({
      campaign: {
        id: 'cmp_idempotent_test',
        tenant_id: 'ten_test_01',
        channel: 'VOICE',
        concurrency_cap: 5,
        calling_window: { start_hour: 8, end_hour: 20 }
      },
      recipients,
      placeCall: fakePlaceCall,
      clock
    });

    // Call tick twice concurrently at the exact same instant
    const [tickResult1, tickResult2] = await Promise.all([
      scheduler.tick(clock.now()),
      scheduler.tick(clock.now())
    ]);

    // Provider call was made exactly once per recipient (total 2 calls, not 4)
    assert.equal(providerCallCount, 2);
    assert.equal(providerCalledRecipients.length, 2);
    assert.equal(providerCalledRecipients.filter((id) => id === 'rec_double_1').length, 1);
    assert.equal(providerCalledRecipients.filter((id) => id === 'rec_double_2').length, 1);

    // Sum of dispatched from both ticks equals the recipient count
    assert.equal(tickResult1.dispatched + tickResult2.dispatched, 2);
  });

  // 3. DoD: A sender throwing OmniError CONSENT_REQUIRED leaves the recipient SKIPPED with zero later attempts
  await suite.test('DoD: A sender throwing OmniError CONSENT_REQUIRED leaves recipient SKIPPED with zero later attempts', async () => {
    const clock = fixedClock('2026-10-06T10:00:00.000Z');
    let callAttempts = 0;

    const fakePlaceCall = async (payload) => {
      callAttempts++;
      if (payload.recipient_id === 'rec_no_consent') {
        throw new OmniError(ERROR_CODES.CONSENT_REQUIRED, 'Customer has not granted consent for outbound call');
      }
      return { call_id: 'ok' };
    };

    const scheduler = createCampaignScheduler({
      campaign: {
        id: 'cmp_consent_test',
        tenant_id: 'ten_test_01',
        channel: 'VOICE',
        concurrency_cap: 5
      },
      recipients: [{ id: 'rec_no_consent', phone: '+15550100020' }],
      placeCall: fakePlaceCall,
      clock
    });

    await scheduler.tick(clock.now());

    const rec = scheduler.getRecipients()[0];
    assert.equal(rec.status, RECIPIENT_STATES.SKIPPED);
    assert.equal(rec.skip_reason, 'CONSENT_REQUIRED');
    assert.equal(rec.next_attempt_at, null);
    assert.equal(callAttempts, 1);

    // Advance clock by 2 hours and tick again
    clock.advance(2 * 60 * 60 * 1000);
    const tickAgain = await scheduler.tick(clock.now());

    assert.equal(tickAgain.dispatched, 0);
    assert.equal(callAttempts, 1, 'Must have zero later attempts after being marked SKIPPED');
  });

  // 4. DoD: After pause(), tick makes zero provider calls; after resume() it continues
  await suite.test('DoD: After pause(), tick makes zero provider calls; after resume() it continues', async () => {
    const clock = fixedClock('2026-10-06T10:00:00.000Z');
    let providerCalls = 0;

    const fakePlaceCall = async () => {
      providerCalls++;
      return { call_id: 'ok' };
    };

    const scheduler = createCampaignScheduler({
      campaign: {
        id: 'cmp_pause_test',
        tenant_id: 'ten_test_01',
        concurrency_cap: 1
      },
      recipients: [
        { id: 'rec_pause_1', phone: '+15550100031' },
        { id: 'rec_pause_2', phone: '+15550100032' }
      ],
      placeCall: fakePlaceCall,
      clock
    });

    // 1st tick dispatches rec_pause_1
    await scheduler.tick(clock.now());
    assert.equal(providerCalls, 1);

    // Pause the campaign scheduler
    scheduler.pause();
    assert.equal(scheduler.status, CAMPAIGN_STATES.PAUSED);

    // Tick while paused must make ZERO provider calls
    const pausedResult = await scheduler.tick(clock.now());
    assert.equal(pausedResult.dispatched, 0);
    assert.equal(providerCalls, 1);

    // Resume the campaign scheduler
    scheduler.resume();
    assert.equal(scheduler.status, CAMPAIGN_STATES.RUNNING);

    // Tick after resume dispatches next recipient
    const resumeResult = await scheduler.tick(clock.now());
    assert.equal(resumeResult.dispatched, 1);
    assert.equal(providerCalls, 2);
  });

  // 5. DoD: A recipient reaches FAILED after exactly retry.max_attempts counted attempts spaced by spacing_minutes
  await suite.test('DoD: Recipient reaches FAILED after exactly retry.max_attempts counted attempts spaced by spacing_minutes', async () => {
    const clock = fixedClock('2026-10-06T10:00:00.000Z');
    let callAttempts = 0;
    const attemptTimestamps = [];

    const fakePlaceCall = async (payload) => {
      callAttempts++;
      attemptTimestamps.push(payload.timestamp);
      throw new Error('Call failed: subscriber busy');
    };

    const maxAttempts = 3;
    const spacingMinutes = 30;

    const scheduler = createCampaignScheduler({
      campaign: {
        id: 'cmp_retry_test',
        tenant_id: 'ten_test_01',
        retry: {
          max_attempts: maxAttempts,
          spacing_minutes: spacingMinutes
        }
      },
      recipients: [{ id: 'rec_fail_1', phone: '+15550100041' }],
      placeCall: fakePlaceCall,
      clock
    });

    const rec = scheduler.getRecipients()[0];

    // Attempt 1: at t = 0
    await scheduler.tick(clock.now());
    assert.equal(callAttempts, 1);
    assert.equal(rec.attempts_count, 1);
    assert.equal(rec.status, RECIPIENT_STATES.PENDING);
    assert.ok(rec.next_attempt_at);

    // Tick at t = 10 min (before 30 min spacing) -> must NOT dispatch
    clock.advance(10 * 60 * 1000);
    const prematureTick = await scheduler.tick(clock.now());
    assert.equal(prematureTick.dispatched, 0);
    assert.equal(callAttempts, 1);

    // Attempt 2: at t = 30 min (reaches spacing_minutes)
    clock.advance(20 * 60 * 1000); // now at +30m
    await scheduler.tick(clock.now());
    assert.equal(callAttempts, 2);
    assert.equal(rec.attempts_count, 2);
    assert.equal(rec.status, RECIPIENT_STATES.PENDING);

    // Attempt 3: at t = 60 min
    clock.advance(30 * 60 * 1000); // now at +60m
    await scheduler.tick(clock.now());
    assert.equal(callAttempts, 3);
    assert.equal(rec.attempts_count, 3);

    // Reached max_attempts (3 counted attempts) -> status must be FAILED
    assert.equal(rec.status, RECIPIENT_STATES.FAILED);
    assert.equal(rec.next_attempt_at, null);

    // Further ticks must make zero calls
    clock.advance(60 * 60 * 1000);
    const finalTick = await scheduler.tick(clock.now());
    assert.equal(finalTick.dispatched, 0);
    assert.equal(callAttempts, 3);

    // Campaign itself completes when all recipients are terminal
    assert.equal(scheduler.status, CAMPAIGN_STATES.COMPLETED);
  });

  // 6. Calling window gating
  await suite.test('Calling window gating prevents dispatching outside window', async () => {
    // Window is 09:00 to 17:00
    // Clock starts at 07:00 (outside window)
    const clock = fixedClock('2026-10-06T07:00:00.000Z');
    let callCount = 0;

    const scheduler = createCampaignScheduler({
      campaign: {
        id: 'cmp_window_test',
        calling_window: { start_hour: 9, end_hour: 17 }
      },
      recipients: [{ id: 'rec_win_1', phone: '+15550100051' }],
      placeCall: async () => { callCount++; return {}; },
      clock
    });

    // Tick at 07:00 -> outside window -> 0 dispatched
    const earlyResult = await scheduler.tick(clock.now());
    assert.equal(earlyResult.dispatched, 0);
    assert.equal(earlyResult.reason, 'outside_window');
    assert.equal(callCount, 0);

    // Advance to 09:15 -> inside window -> dispatches
    clock.advance(2 * 60 * 60 * 1000 + 15 * 60 * 1000);
    const inWindowResult = await scheduler.tick(clock.now());
    assert.equal(inWindowResult.dispatched, 1);
    assert.equal(callCount, 1);
  });

  // 7. SMS channel support
  await suite.test('SMS channel dispatches via SmsSender', async () => {
    const clock = fixedClock('2026-10-06T12:00:00.000Z');
    let smsSent = null;

    const fakeSmsSender = {
      send: async (payload) => {
        smsSent = payload;
        return { message_id: 'msg_123', status: 'sent' };
      }
    };

    const scheduler = createCampaignScheduler({
      campaign: {
        id: 'cmp_sms_test',
        channel: 'SMS'
      },
      recipients: [{ id: 'rec_sms_1', phone: '+15550100061' }],
      smsSender: fakeSmsSender,
      clock
    });

    const res = await scheduler.tick(clock.now());
    assert.equal(res.dispatched, 1);
    assert.ok(smsSent);
    assert.equal(smsSent.phone, '+15550100061');
    assert.equal(smsSent.channel, 'SMS');
  });
});
