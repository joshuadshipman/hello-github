'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  SmsSequenceEngine,
  createSequenceEngine,
  CANCEL_REASONS,
  STATUS,
  SEND_RESULT,
  buildIdempotencyKey,
  validateSequenceDefinition,
} = require('../../../src/channels/sms/sequences');
const { fixedClock } = require('../../../src/contracts/clock');
const { createMemoryRepos } = require('../../../src/persistence/memory');

const TENANT = 'ten_seq_test';
const CONV_ID = 'cnv_seq_001';
const BASE_TIME = '2026-10-05T12:00:00.000Z';

function createRecordingSender(behavior) {
  const sent = [];
  const sender = {
    sent,
    send(params) {
      sent.push(params);
      if (typeof behavior === 'function') {
        return behavior(params, sent.length - 1);
      }
      return {
        status: SEND_RESULT.SENT,
        provider_message_ref: `SM_TEST_${sent.length}`,
      };
    },
  };
  return sender;
}

describe('SMS Reminder & Follow-Up Sequence Engine (OMNI-SMS-023)', () => {
  describe('Definition validation', () => {
    it('validates a correct sequence definition', () => {
      const def = validateSequenceDefinition({
        sequence_id: 'seq_appointment_reminder',
        steps: [
          { delay_minutes: 0, template_id: 'tmpl_reminder_immediate' },
          { delay_minutes: 60, template_id: 'tmpl_reminder_1hr' },
        ],
        cancel_on: ['REPLY', 'STOP', 'CONVERSATION_CLOSED'],
      });

      assert.equal(def.sequence_id, 'seq_appointment_reminder');
      assert.equal(def.steps.length, 2);
      assert.deepEqual(def.cancel_on, ['REPLY', 'STOP', 'CONVERSATION_CLOSED']);
    });

    it('throws TypeError on invalid sequence definition', () => {
      assert.throws(() => validateSequenceDefinition(null), /must be an object/);
      assert.throws(() => validateSequenceDefinition({}), /requires sequence_id/);
      assert.throws(
        () => validateSequenceDefinition({ sequence_id: 's1', steps: [] }),
        /non-empty steps array/
      );
      assert.throws(
        () =>
          validateSequenceDefinition({
            sequence_id: 's1',
            steps: [{ delay_minutes: -5, template_id: 't1' }],
          }),
        /non-negative delay_minutes/
      );
    });
  });

  describe('DoD Requirement 1: Two-step sequence execution with fixedClock', () => {
    it('sends step 0 at first tick, nothing 59m later, step 1 at 60m, then COMPLETED', async () => {
      const clock = fixedClock(BASE_TIME);
      const sender = createRecordingSender();
      const engine = createSequenceEngine({ sender, clock });

      const definition = {
        sequence_id: 'seq_two_step',
        steps: [
          { delay_minutes: 0, template_id: 'tmpl_step_0' },
          { delay_minutes: 60, template_id: 'tmpl_step_1' },
        ],
        cancel_on: ['REPLY', 'STOP', 'CONVERSATION_CLOSED'],
      };

      // Start sequence at T=0
      const state = engine.start(TENANT, CONV_ID, 'seq_two_step', definition);
      assert.equal(state.status, STATUS.ACTIVE);
      assert.equal(state.steps_sent.length, 0);

      // Tick 1 at T = 0 (12:00): step 0 is due
      await engine.tick(clock.now());
      assert.equal(sender.sent.length, 1);
      assert.equal(sender.sent[0].templateId, 'tmpl_step_0');
      assert.equal(state.steps_sent.length, 1);
      assert.equal(state.steps_sent[0].provider_message_ref, 'SM_TEST_1');
      assert.equal(state.status, STATUS.ACTIVE);

      // Advance clock by 59 minutes (12:59)
      clock.advance(59 * 60 * 1000);
      await engine.tick(clock.now());

      // Assert nothing sent at 59 minutes later
      assert.equal(sender.sent.length, 1);
      assert.equal(state.steps_sent.length, 1);
      assert.equal(state.status, STATUS.ACTIVE);

      // Advance clock by 1 additional minute to exactly 60 minutes (13:00)
      clock.advance(1 * 60 * 1000);
      await engine.tick(clock.now());

      // Assert step 1 was sent at 60 minutes
      assert.equal(sender.sent.length, 2);
      assert.equal(sender.sent[1].templateId, 'tmpl_step_1');
      assert.equal(state.steps_sent.length, 2);
      assert.equal(state.steps_sent[1].provider_message_ref, 'SM_TEST_2');

      // Sequence status is now COMPLETED
      assert.equal(state.status, STATUS.COMPLETED);

      // Further ticks at T=90m send nothing
      clock.advance(30 * 60 * 1000);
      await engine.tick(clock.now());
      assert.equal(sender.sent.length, 2);
    });
  });

  describe('DoD Requirement 2: DEFERRED (quiet hours) handling', () => {
    it('leaves steps_sent empty and retries with same idempotencyKey', async () => {
      const clock = fixedClock(BASE_TIME);
      let attempt = 0;
      const sender = createRecordingSender((params) => {
        attempt++;
        if (attempt === 1) {
          return { status: SEND_RESULT.DEFERRED, reason: 'QUIET_HOURS' };
        }
        return {
          status: SEND_RESULT.SENT,
          provider_message_ref: 'SM_AFTER_DEFER',
        };
      });

      const engine = createSequenceEngine({ sender, clock });
      const definition = {
        sequence_id: 'seq_defer_test',
        steps: [{ delay_minutes: 0, template_id: 'tmpl_defer_step' }],
      };

      const state = engine.start(TENANT, CONV_ID, 'seq_defer_test', definition);

      // First tick at T=0 returns DEFERRED
      const firstResults = await engine.tick(clock.now());
      assert.equal(firstResults.length, 1);
      assert.equal(firstResults[0].status, SEND_RESULT.DEFERRED);
      assert.equal(sender.sent.length, 1);

      // Assert steps_sent remains empty
      assert.equal(state.steps_sent.length, 0);
      assert.equal(state.status, STATUS.ACTIVE);
      const firstIdempotencyKey = sender.sent[0].idempotencyKey;
      assert.ok(firstIdempotencyKey);

      // Advance clock by 15 minutes (past quiet hours)
      clock.advance(15 * 60 * 1000);
      const secondResults = await engine.tick(clock.now());

      // Assert same step was re-attempted with identical idempotencyKey
      assert.equal(sender.sent.length, 2);
      assert.equal(sender.sent[1].idempotencyKey, firstIdempotencyKey);
      assert.equal(secondResults.length, 1);
      assert.equal(secondResults[0].status, SEND_RESULT.SENT);

      // Assert step is now recorded as sent and sequence completed
      assert.equal(state.steps_sent.length, 1);
      assert.equal(state.steps_sent[0].provider_message_ref, 'SM_AFTER_DEFER');
      assert.equal(state.status, STATUS.COMPLETED);
    });
  });

  describe('DoD Requirement 3: Cancel on reply', () => {
    it('cancels on message.received event and subsequent ticks send nothing', async () => {
      const clock = fixedClock(BASE_TIME);
      const sender = createRecordingSender();
      const engine = createSequenceEngine({ sender, clock });

      const definition = {
        sequence_id: 'seq_reply_test',
        steps: [
          { delay_minutes: 0, template_id: 'tmpl_1' },
          { delay_minutes: 30, template_id: 'tmpl_2' },
        ],
        cancel_on: ['REPLY', 'STOP', 'CONVERSATION_CLOSED'],
      };

      const state = engine.start(TENANT, CONV_ID, 'seq_reply_test', definition);

      // Tick 1 sends step 0
      await engine.tick(clock.now());
      assert.equal(sender.sent.length, 1);

      // Inbound reply arrives at T=10 minutes
      clock.advance(10 * 60 * 1000);
      engine.handleEvent(TENANT, CONV_ID, { type: 'message.received' });

      // State is now CANCELLED with reason REPLY
      assert.equal(state.status, STATUS.CANCELLED);
      assert.equal(state.cancelled_reason, CANCEL_REASONS.REPLY);

      // Advance clock past step 1 due time (T=35 minutes)
      clock.advance(25 * 60 * 1000);
      await engine.tick(clock.now());

      // Zero further sends
      assert.equal(sender.sent.length, 1);
    });
  });

  describe('DoD Requirement 4: Cancel on CONSENT_REQUIRED / STOP', () => {
    it('cancels immediately on CONSENT_REQUIRED and subsequent ticks send nothing', async () => {
      const clock = fixedClock(BASE_TIME);
      const sender = createRecordingSender(() => {
        return { status: SEND_RESULT.CONSENT_REQUIRED, reason: 'OPTED_OUT' };
      });

      const engine = createSequenceEngine({ sender, clock });
      const definition = {
        sequence_id: 'seq_consent_test',
        steps: [
          { delay_minutes: 0, template_id: 'tmpl_consent_1' },
          { delay_minutes: 30, template_id: 'tmpl_consent_2' },
        ],
      };

      const state = engine.start(TENANT, CONV_ID, 'seq_consent_test', definition);

      // Tick at T=0 hits CONSENT_REQUIRED
      await engine.tick(clock.now());

      // Assert status is CANCELLED
      assert.equal(state.status, STATUS.CANCELLED);
      assert.equal(state.cancelled_reason, CANCEL_REASONS.STOP);
      assert.equal(state.steps_sent.length, 0);

      // Advance clock and tick again
      clock.advance(60 * 60 * 1000);
      await engine.tick(clock.now());

      // Sender not called again
      assert.equal(sender.sent.length, 1);
    });

    it('cancels on STOP keyword event', async () => {
      const clock = fixedClock(BASE_TIME);
      const sender = createRecordingSender();
      const engine = createSequenceEngine({ sender, clock });

      const definition = {
        sequence_id: 'seq_stop_event',
        steps: [{ delay_minutes: 10, template_id: 'tmpl_stop_1' }],
      };

      const state = engine.start(TENANT, CONV_ID, 'seq_stop_event', definition);
      engine.handleEvent(TENANT, CONV_ID, { type: 'STOP' });

      assert.equal(state.status, STATUS.CANCELLED);
      assert.equal(state.cancelled_reason, CANCEL_REASONS.STOP);

      clock.advance(15 * 60 * 1000);
      await engine.tick(clock.now());
      assert.equal(sender.sent.length, 0);
    });

    it('cancels on CONVERSATION_CLOSED event', async () => {
      const clock = fixedClock(BASE_TIME);
      const sender = createRecordingSender();
      const engine = createSequenceEngine({ sender, clock });

      const definition = {
        sequence_id: 'seq_close_event',
        steps: [{ delay_minutes: 10, template_id: 'tmpl_close_1' }],
      };

      const state = engine.start(TENANT, CONV_ID, 'seq_close_event', definition);
      engine.handleEvent(TENANT, CONV_ID, { type: 'conversation.closed' });

      assert.equal(state.status, STATUS.CANCELLED);
      assert.equal(state.cancelled_reason, CANCEL_REASONS.CONVERSATION_CLOSED);

      clock.advance(15 * 60 * 1000);
      await engine.tick(clock.now());
      assert.equal(sender.sent.length, 0);
    });
  });

  describe('Provider reference requirement', () => {
    it('does not record step as sent if provider message ref is missing', async () => {
      const clock = fixedClock(BASE_TIME);
      const sender = createRecordingSender(() => {
        return { status: SEND_RESULT.SENT, provider_message_ref: null };
      });

      const engine = createSequenceEngine({ sender, clock });
      const definition = {
        sequence_id: 'seq_missing_ref',
        steps: [{ delay_minutes: 0, template_id: 'tmpl_noref' }],
      };

      const state = engine.start(TENANT, CONV_ID, 'seq_missing_ref', definition);
      await engine.tick(clock.now());

      assert.equal(sender.sent.length, 1);
      assert.equal(state.steps_sent.length, 0);
      assert.notEqual(state.status, STATUS.COMPLETED);
    });
  });

  describe('Persistence in sms_sequences collection', () => {
    it('persists and updates sequence state in memory repos', async () => {
      const clock = fixedClock(BASE_TIME);
      const repos = createMemoryRepos();
      const sender = createRecordingSender();

      const engine = createSequenceEngine({ repos, sender, clock });
      const definition = {
        sequence_id: 'seq_repo_persisted',
        steps: [{ delay_minutes: 0, template_id: 'tmpl_persisted' }],
      };

      const state = engine.start(TENANT, CONV_ID, 'seq_repo_persisted', definition);
      assert.equal(state.sequence_id, 'seq_repo_persisted');

      await engine.tick(clock.now());
      assert.equal(state.status, STATUS.COMPLETED);

      // Verify state was saved to repos.sms_sequences
      const persisted = await repos.sms_sequences.get(TENANT, CONV_ID);
      assert.ok(persisted);
      assert.equal(persisted.status, STATUS.COMPLETED);
      assert.equal(persisted.steps_sent.length, 1);
    });
  });

  describe('Static code invariants (DoD)', () => {
    it('contains no createMessage, no setTimeout, no setInterval in sequences.js', () => {
      const filePath = path.resolve(__dirname, '../../../src/channels/sms/sequences.js');
      const content = fs.readFileSync(filePath, 'utf8');

      const matches = content.match(/createMessage|setTimeout|setInterval/g) || [];
      assert.equal(
        matches.length,
        0,
        `sequences.js must contain zero createMessage, setTimeout, setInterval (found ${matches.length})`
      );
    });

    it('contains zero process.env references', () => {
      const filePath = path.resolve(__dirname, '../../../src/channels/sms/sequences.js');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.equal(content.includes('process.env'), false);
    });

    it('contains zero console.* statements', () => {
      const filePath = path.resolve(__dirname, '../../../src/channels/sms/sequences.js');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.equal(/console\s*\.\s*(log|error|warn|info|debug)/.test(content), false);
    });
  });
});
