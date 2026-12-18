'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { supervisorJoin, MODES } = require('../../../src/channels/voice/takeover');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');
const { createFakeTwilio } = require('../../../src/channels/twilio/fake_twilio');

test('supervisorJoin: TAKEOVER mode - recorded order is setAiPaused(true), pump.cancel, addConferenceParticipant', async () => {
  const recordedSequence = [];

  const conversations = {
    setAiPaused: async (convId, paused) => {
      recordedSequence.push({ action: 'setAiPaused', convId, paused });
      return { ai_paused: paused };
    }
  };

  const pump = {
    cancel: async () => {
      recordedSequence.push({ action: 'pump.cancel' });
    }
  };

  const twilio = {
    addConferenceParticipant: async (conferenceName, participant) => {
      recordedSequence.push({
        action: 'addConferenceParticipant',
        conferenceName,
        participant
      });
      return { callSid: 'CA_sup_001' };
    }
  };

  const conversation = {
    id: 'conv_takeover_001',
    metadata: { conference_name: 'conf_live_44' }
  };
  const supervisorNumber = '+15551234567';

  const result = await supervisorJoin({
    twilio,
    conversations,
    conversation,
    supervisorNumber,
    mode: 'TAKEOVER',
    pump
  });

  // Verify result object
  assert.equal(result.conferenceName, 'conf_live_44');
  assert.equal(result.supervisorNumber, supervisorNumber);
  assert.equal(result.mode, 'TAKEOVER');
  assert.equal(result.callSid, 'CA_sup_001');

  // DoD: In TAKEOVER test: recorded order is setAiPaused(true), pump.cancel, addConferenceParticipant
  assert.equal(recordedSequence.length, 3);
  assert.equal(recordedSequence[0].action, 'setAiPaused');
  assert.equal(recordedSequence[0].convId, 'conv_takeover_001');
  assert.equal(recordedSequence[0].paused, true);

  assert.equal(recordedSequence[1].action, 'pump.cancel');

  assert.equal(recordedSequence[2].action, 'addConferenceParticipant');
  assert.equal(recordedSequence[2].participant.to, supervisorNumber);
  assert.equal(recordedSequence[2].participant.muted, false);

  // Test release() method resumes AI
  await result.release();
  assert.equal(recordedSequence.length, 4);
  assert.equal(recordedSequence[3].action, 'setAiPaused');
  assert.equal(recordedSequence[3].convId, 'conv_takeover_001');
  assert.equal(recordedSequence[3].paused, false);
});

test('supervisorJoin: LISTEN mode - zero setAiPaused calls and provider call carries muted: true', async () => {
  const setAiPausedCalls = [];
  const pumpCalls = [];

  const conversations = {
    setAiPaused: async (convId, paused) => {
      setAiPausedCalls.push({ convId, paused });
    }
  };

  const pump = {
    cancel: async () => {
      pumpCalls.push('cancel');
    }
  };

  const fakeTwilio = createFakeTwilio();
  const conversation = { id: 'conv_listen_002' };
  const supervisorNumber = '+15559876543';

  const result = await supervisorJoin({
    twilio: fakeTwilio,
    conversations,
    conversation,
    supervisorNumber,
    mode: 'LISTEN',
    pump,
    conferenceName: 'conf_listen_room'
  });

  assert.equal(result.mode, 'LISTEN');

  // DoD: In LISTEN test: zero setAiPaused calls
  assert.equal(setAiPausedCalls.length, 0, 'Zero setAiPaused calls in LISTEN mode');
  assert.equal(pumpCalls.length, 0, 'Zero pump.cancel calls in LISTEN mode');

  // DoD: Provider call carries muted: true
  assert.equal(fakeTwilio.calls.length, 1);
  assert.equal(fakeTwilio.calls[0].method, 'addConferenceParticipant');
  const participantArg = fakeTwilio.calls[0].args[1];
  assert.equal(participantArg.to, supervisorNumber);
  assert.equal(participantArg.muted, true);
});

test('supervisorJoin: Provider failure in TAKEOVER leaves the last setAiPaused call with false', async () => {
  const setAiPausedHistory = [];

  const conversations = {
    setAiPaused: async (convId, paused) => {
      setAiPausedHistory.push({ convId, paused });
    }
  };

  const pump = {
    cancel: async () => {}
  };

  const fakeTwilio = createFakeTwilio();
  fakeTwilio.failNext('addConferenceParticipant', new Error('Twilio provider error: line busy'));

  const conversation = { id: 'conv_fail_003' };
  const supervisorNumber = '+15553334444';

  await assert.rejects(
    async () => {
      await supervisorJoin({
        twilio: fakeTwilio,
        conversations,
        conversation,
        supervisorNumber,
        mode: 'TAKEOVER',
        pump,
        conferenceName: 'conf_fail_room'
      });
    },
    (err) => {
      assert.ok(err.message.includes('Twilio provider error'));
      return true;
    }
  );

  // DoD: Provider failure in TAKEOVER leaves the last setAiPaused call with false
  assert.equal(setAiPausedHistory.length, 2);
  assert.equal(setAiPausedHistory[0].paused, true, 'Initial call paused AI');
  assert.equal(setAiPausedHistory[1].paused, false, 'Rollback call unpaused AI');
  assert.equal(
    setAiPausedHistory[setAiPausedHistory.length - 1].paused,
    false,
    'Last setAiPaused call must be false'
  );
});

test('supervisorJoin: input validation', async () => {
  const fakeTwilio = createFakeTwilio();

  // Missing twilio client
  await assert.rejects(
    () => supervisorJoin({ conversation: { id: 'c1' }, supervisorNumber: '+15551234567' }),
    { code: ERROR_CODES.VALIDATION_FAILED }
  );

  // Missing conversation
  await assert.rejects(
    () => supervisorJoin({ twilio: fakeTwilio, supervisorNumber: '+15551234567' }),
    { code: ERROR_CODES.VALIDATION_FAILED }
  );

  // Invalid supervisor phone number
  await assert.rejects(
    () =>
      supervisorJoin({
        twilio: fakeTwilio,
        conversation: { id: 'c1' },
        supervisorNumber: 'invalid_phone'
      }),
    { code: ERROR_CODES.VALIDATION_FAILED }
  );

  // Invalid mode
  await assert.rejects(
    () =>
      supervisorJoin({
        twilio: fakeTwilio,
        conversation: { id: 'c1' },
        supervisorNumber: '+15551234567',
        mode: 'INVALID_MODE'
      }),
    { code: ERROR_CODES.VALIDATION_FAILED }
  );
});

test('takeover.js: clean room invariants - zero process.env and zero console.*', () => {
  const srcPath = path.resolve(__dirname, '../../../src/channels/voice/takeover.js');
  const code = fs.readFileSync(srcPath, 'utf8');

  assert.equal((code.match(/\bprocess\.env\b/g) || []).length, 0);
  assert.equal((code.match(/\bconsole\.(log|warn|error|info|debug)\b/g) || []).length, 0);
});
