'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  ReminderCadenceEngine,
  createReminderCadenceEngine,
  STATUS,
} = require('../../../src/channels/sms/reminder_cadence');
const { fixedClock } = require('../../../src/contracts/clock');

const TENANT = 'ten_cadence_test';
const CONV_ID = 'cnv_cadence_001';
const BASE_TIME = '2026-10-05T14:00:00.000Z';

describe('SMS Reminder Cadence Engine (OMNI-SMS-023 Adapter)', () => {
  it('instantiates and executes cadence sequence via createReminderCadenceEngine', async () => {
    const clock = fixedClock(BASE_TIME);
    const sent = [];
    const sender = {
      send(p) {
        sent.push(p);
        return { status: 'SENT', provider_message_ref: 'SM_CAD_1' };
      },
    };

    const engine = createReminderCadenceEngine({ sender, clock });
    const def = {
      sequence_id: 'seq_cadence_1',
      steps: [{ delay_minutes: 0, template_id: 'tmpl_cadence_0' }],
    };

    const state = engine.start(TENANT, CONV_ID, 'seq_cadence_1', def);
    assert.equal(state.status, STATUS.ACTIVE);

    await engine.tick(clock.now());
    assert.equal(sent.length, 1);
    assert.equal(state.status, STATUS.COMPLETED);
    assert.equal(state.steps_sent.length, 1);
  });

  it('cancels reminder cadence on inbound customer reply', async () => {
    const clock = fixedClock(BASE_TIME);
    const sent = [];
    const sender = {
      send(p) {
        sent.push(p);
        return { status: 'SENT', provider_message_ref: 'SM_CAD_2' };
      },
    };

    const engine = new ReminderCadenceEngine({ sender, clock });
    const def = {
      sequence_id: 'seq_cadence_cancel',
      steps: [
        { delay_minutes: 0, template_id: 'tmpl_0' },
        { delay_minutes: 30, template_id: 'tmpl_30' },
      ],
    };

    const state = engine.start(TENANT, CONV_ID, 'seq_cadence_cancel', def);
    await engine.tick(clock.now());
    assert.equal(sent.length, 1);

    // Inbound response cancels
    engine.handleEvent(TENANT, CONV_ID, { type: 'message.received' });
    assert.equal(state.status, STATUS.CANCELLED);

    clock.advance(45 * 60 * 1000);
    await engine.tick(clock.now());
    assert.equal(sent.length, 1);
  });

  it('verifies static code invariants for reminder_cadence.js', () => {
    const filePath = path.resolve(__dirname, '../../../src/channels/sms/reminder_cadence.js');
    const content = fs.readFileSync(filePath, 'utf8');

    const matches = content.match(/createMessage|setTimeout|setInterval/g) || [];
    assert.equal(matches.length, 0);
    assert.equal(content.includes('process.env'), false);
    assert.equal(/console\s*\.\s*(log|error|warn|info|debug)/.test(content), false);
  });
});
