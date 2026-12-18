'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const {
  warmTransfer,
  createConferenceCallbackHandler,
  handleConferenceEvent,
  clearActiveTransfers
} = require('../../../src/channels/voice/transfer');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');
const { createFakeTwilio } = require('../../../src/channels/twilio/fake_twilio');
const { createMemoryRepos } = require('../../../src/persistence/memory');
const { computeSignature } = require('../../../src/security/twilio_signature');

/**
 * Deterministic mock timer harness for simulating clock advancement.
 */
function makeMockTimers() {
  let currentTime = 0;
  let nextId = 1;
  const timers = new Map();

  return {
    setTimeout: (fn, delay) => {
      const id = nextId++;
      timers.set(id, { fn, at: currentTime + delay });
      return id;
    },
    clearTimeout: (id) => {
      timers.delete(id);
    },
    tick: async (ms) => {
      currentTime += ms;
      for (const [id, timer] of Array.from(timers.entries())) {
        if (currentTime >= timer.at) {
          timers.delete(id);
          await timer.fn();
        }
      }
    },
    pendingCount: () => timers.size,
    getTime: () => currentTime
  };
}

test.beforeEach(() => {
  clearActiveTransfers();
});

test('warmTransfer: Happy path - createCall (human) -> updateCall (caller) only after human join; onBridged fires after caller join', async () => {
  const fakeTwilio = createFakeTwilio();
  const repos = createMemoryRepos();
  const tenantId = 'tenant_warm_test';
  const callSid = 'CA_caller_live_001';
  const humanNumber = '+15551234567';
  const conferenceName = 'conf_warm_suite_01';
  const whisperText = 'Customer John Doe requesting transfer to tier 2 support.';

  let bridgedEvent = null;
  let failedEvent = null;

  const controller = await warmTransfer({
    twilio: fakeTwilio,
    callSid,
    conferenceName,
    humanNumber,
    whisperText,
    onBridged: (evt) => {
      bridgedEvent = evt;
    },
    onFailed: (evt) => {
      failedEvent = evt;
    },
    repos,
    tenantId
  });

  // Verify controller initialized
  assert.equal(controller.callSid, callSid);
  assert.equal(controller.conferenceName, conferenceName);
  assert.equal(controller.state, 'INITIATED');
  assert.ok(controller.humanCallSid);

  // Assertion 1: Recorded provider calls in order - createCall (human) is first
  assert.equal(fakeTwilio.calls.length, 1);
  assert.equal(fakeTwilio.calls[0].method, 'createCall');
  const humanCallArgs = fakeTwilio.calls[0].args[0];
  assert.equal(humanCallArgs.to, humanNumber);
  assert.ok(humanCallArgs.twiml.includes(`<Say>${whisperText}</Say>`));
  assert.ok(humanCallArgs.twiml.includes(`<Conference beep="false">${conferenceName}</Conference>`));

  // Assertion 2: Caller call is NOT updated before human participant joins
  assert.equal(fakeTwilio.calls.filter((c) => c.method === 'updateCall').length, 0);

  // Assertion 3: Session metadata contains whisper_text initially
  const initialSession = await repos.channel_sessions.get(tenantId, `ses_${callSid}`);
  assert.ok(initialSession, 'Session must exist in repository');
  assert.equal(initialSession.metadata.whisper_text, whisperText);
  assert.equal(initialSession.metadata.warm_transfer.status, 'INITIATED');

  // Human participant enters conference
  await controller.handleEvent({
    StatusCallbackEvent: 'participant-join',
    CallSid: controller.humanCallSid,
    FriendlyName: conferenceName
  });

  // Assertion 4: updateCall (caller) called ONLY after human participant-join
  assert.equal(controller.state, 'HUMAN_JOINED');
  assert.equal(fakeTwilio.calls.length, 2);
  assert.equal(fakeTwilio.calls[1].method, 'updateCall');
  assert.equal(fakeTwilio.calls[1].args[0], callSid);
  const callerUpdateTwiml = fakeTwilio.calls[1].args[1].twiml;
  assert.ok(callerUpdateTwiml.includes(`beep="false"`));
  assert.ok(callerUpdateTwiml.includes(conferenceName));

  // Provider calls in exact recorded order: createCall -> updateCall
  assert.deepEqual(
    fakeTwilio.calls.map((c) => c.method),
    ['createCall', 'updateCall']
  );

  // Assertion 5: onBridged has NOT fired yet
  assert.equal(bridgedEvent, null);
  assert.equal(failedEvent, null);

  // Caller participant enters conference
  await controller.handleEvent({
    StatusCallbackEvent: 'participant-join',
    CallSid: callSid,
    FriendlyName: conferenceName
  });

  // Assertion 6: onBridged fires once and only after caller's participant-join
  assert.equal(controller.state, 'BRIDGED');
  assert.ok(bridgedEvent, 'onBridged must have fired');
  assert.equal(bridgedEvent.callSid, callSid);
  assert.equal(bridgedEvent.conferenceName, conferenceName);
  assert.equal(bridgedEvent.humanCallSid, controller.humanCallSid);
  assert.equal(bridgedEvent.humanNumber, humanNumber);

  // Assertion 7: Cleans up whisper_text - session metadata no longer contains whisper_text
  const postBridgeSession = await repos.channel_sessions.get(tenantId, `ses_${callSid}`);
  assert.equal(postBridgeSession.metadata.whisper_text, undefined);
  assert.equal('whisper_text' in postBridgeSession.metadata, false);
  assert.equal(postBridgeSession.metadata.warm_transfer.whisper_text, undefined);
  assert.equal(postBridgeSession.metadata.warm_transfer.status, 'BRIDGED');
});

test('warmTransfer: 30-second timeout - advancing clock by 30,000ms with no human join sets state "FAILED", calls onFailed({ reason: "TIMEOUT" }) once, and caller call is never updated', async () => {
  const fakeTwilio = createFakeTwilio();
  const mockTimers = makeMockTimers();
  const repos = createMemoryRepos();
  const tenantId = 'tenant_timeout_test';
  const callSid = 'CA_timeout_call_002';
  const humanNumber = '+15559876543';
  const whisperText = 'Whisper text that must be purged on timeout';

  const failedEvents = [];
  const bridgedEvents = [];

  const controller = await warmTransfer({
    twilio: fakeTwilio,
    callSid,
    humanNumber,
    whisperText,
    timers: mockTimers,
    timeoutMs: 30000,
    repos,
    tenantId,
    onFailed: (evt) => {
      failedEvents.push(evt);
    },
    onBridged: (evt) => {
      bridgedEvents.push(evt);
    }
  });

  // Timer is armed
  assert.equal(mockTimers.pendingCount(), 1);
  assert.equal(fakeTwilio.calls.length, 1);
  assert.equal(fakeTwilio.calls[0].method, 'createCall');

  // Verify session metadata has whisper_text before timeout
  const sessionBefore = await repos.channel_sessions.get(tenantId, `ses_${callSid}`);
  assert.equal(sessionBefore.metadata.whisper_text, whisperText);

  // Advance clock by 29,999 ms - timeout has NOT fired yet
  await mockTimers.tick(29999);
  assert.equal(controller.state, 'INITIATED');
  assert.equal(failedEvents.length, 0);

  // Advance clock the final 1 ms to reach 30,000 ms
  await mockTimers.tick(1);

  // State is set to FAILED
  assert.equal(controller.state, 'FAILED');
  assert.equal(failedEvents.length, 1);
  assert.equal(failedEvents[0].reason, 'TIMEOUT');
  assert.equal(bridgedEvents.length, 0);

  // Caller call was NEVER updated
  const callerUpdates = fakeTwilio.calls.filter((c) => c.method === 'updateCall');
  assert.equal(callerUpdates.length, 0);

  // Session metadata no longer contains whisper_text
  const sessionAfter = await repos.channel_sessions.get(tenantId, `ses_${callSid}`);
  assert.equal(sessionAfter.metadata.whisper_text, undefined);
  assert.equal('whisper_text' in sessionAfter.metadata, false);
  assert.equal(sessionAfter.metadata.warm_transfer.status, 'FAILED');

  // Subsequent events are ignored in FAILED state
  await controller.handleEvent({
    StatusCallbackEvent: 'participant-join',
    CallSid: controller.humanCallSid
  });
  assert.equal(fakeTwilio.calls.filter((c) => c.method === 'updateCall').length, 0);
  assert.equal(failedEvents.length, 1, 'onFailed must fire exactly once');
});

test('createConferenceCallbackHandler: Signature-checked conference event handling', async () => {
  const authToken = 'tw_auth_secret_99887766';
  const publicUrl = 'https://runtime.example.com/twilio/voice/conference';
  const fakeTwilio = createFakeTwilio();
  const repos = createMemoryRepos();
  const callSid = 'CA_sig_call_003';
  const conferenceName = 'conf_sig_003';

  let bridgedCount = 0;
  const controller = await warmTransfer({
    twilio: fakeTwilio,
    callSid,
    conferenceName,
    humanNumber: '+15554443322',
    whisperText: 'Verification whisper',
    repos,
    onBridged: () => {
      bridgedCount += 1;
    }
  });

  const handler = createConferenceCallbackHandler({
    authToken,
    publicUrl,
    getTransfer: () => controller
  });

  // Test 1: Reject request with missing signature
  let forbiddenStatusCode = null;
  let forbiddenBody = '';
  await handler(
    {
      headers: {},
      body: { StatusCallbackEvent: 'participant-join', CallSid: controller.humanCallSid }
    },
    {
      status: (code) => {
        forbiddenStatusCode = code;
        return {
          send: (msg) => {
            forbiddenBody = msg;
          }
        };
      },
      statusCode: 200,
      end: (msg) => {
        forbiddenBody = msg;
      }
    }
  );
  assert.equal(forbiddenStatusCode, 403);
  assert.ok(forbiddenBody.includes('Forbidden'));

  // Test 2: Reject request with invalid signature
  forbiddenStatusCode = null;
  await handler(
    {
      headers: { 'x-twilio-signature': 'invalid_signature_xyz' },
      body: { StatusCallbackEvent: 'participant-join', CallSid: controller.humanCallSid }
    },
    {
      status: (code) => {
        forbiddenStatusCode = code;
        return { send: () => {} };
      }
    }
  );
  assert.equal(forbiddenStatusCode, 403);

  // Test 3: Accept valid signature for human join
  const humanJoinBody = {
    StatusCallbackEvent: 'participant-join',
    FriendlyName: conferenceName,
    CallSid: controller.humanCallSid
  };
  const validHumanSig = computeSignature(authToken, publicUrl, humanJoinBody);

  let successStatusCode = null;
  let successBody = '';
  await handler(
    {
      headers: { 'x-twilio-signature': validHumanSig },
      body: humanJoinBody
    },
    {
      status: (code) => {
        successStatusCode = code;
        return {
          send: (msg) => {
            successBody = msg;
          }
        };
      },
      set: () => {},
      setHeader: () => {}
    }
  );

  assert.equal(successStatusCode, 200);
  assert.ok(successBody.includes('<Response>'));
  assert.equal(controller.state, 'HUMAN_JOINED');

  // Test 4: Accept valid signature for caller join -> triggers onBridged
  const callerJoinBody = {
    StatusCallbackEvent: 'participant-join',
    FriendlyName: conferenceName,
    CallSid: callSid
  };
  const validCallerSig = computeSignature(authToken, publicUrl, callerJoinBody);

  await handler(
    {
      headers: { 'x-twilio-signature': validCallerSig },
      body: callerJoinBody
    },
    {
      status: () => ({ send: () => {} }),
      set: () => {},
      setHeader: () => {}
    }
  );

  assert.equal(controller.state, 'BRIDGED');
  assert.equal(bridgedCount, 1);
});

test('handleConferenceEvent: direct helper with signature check and conference-end handling', async () => {
  const authToken = 'auth_direct_token_1122';
  const publicUrl = 'https://runtime.example.com/twilio/voice/direct';
  const payload = {
    StatusCallbackEvent: 'conference-end',
    FriendlyName: 'conf_direct_01',
    CallSid: 'CA_direct_999'
  };

  // Valid signature
  const signature = computeSignature(authToken, publicUrl, payload);
  const result = await handleConferenceEvent(payload, {
    authToken,
    publicUrl,
    signature
  });

  assert.equal(result.handled, true);
  assert.equal(result.event, 'conference-end');
  assert.equal(result.conferenceName, 'conf_direct_01');

  // Invalid signature throws PERMISSION_DENIED
  await assert.rejects(
    async () => {
      await handleConferenceEvent(payload, {
        authToken,
        publicUrl,
        signature: 'tampered_signature'
      });
    },
    (err) => {
      assert.ok(err instanceof OmniError);
      assert.equal(err.code, ERROR_CODES.PERMISSION_DENIED);
      return true;
    }
  );
});

test('warmTransfer: input validation and tenant transfer_numbers allowlist', async () => {
  const fakeTwilio = createFakeTwilio();

  // Missing twilio client
  await assert.rejects(
    () => warmTransfer({ callSid: 'CA_1', humanNumber: '+15551234567' }),
    { code: ERROR_CODES.VALIDATION_FAILED }
  );

  // Missing callSid
  await assert.rejects(
    () => warmTransfer({ twilio: fakeTwilio, humanNumber: '+15551234567' }),
    { code: ERROR_CODES.VALIDATION_FAILED }
  );

  // Invalid E.164 phone number
  await assert.rejects(
    () => warmTransfer({ twilio: fakeTwilio, callSid: 'CA_1', humanNumber: '5551234567' }),
    { code: ERROR_CODES.VALIDATION_FAILED }
  );

  // Number not in tenant allowlist throws PERMISSION_DENIED and performs zero provider calls
  const tenant = {
    settings: {
      handoff: {
        transfer_numbers: ['+15551112233']
      }
    }
  };

  await assert.rejects(
    () =>
      warmTransfer({
        twilio: fakeTwilio,
        callSid: 'CA_1',
        humanNumber: '+15559999999',
        tenant
      }),
    { code: ERROR_CODES.PERMISSION_DENIED }
  );

  assert.equal(fakeTwilio.calls.length, 0);
});

test('warmTransfer: DoD constraint - grep -ci "transferred" on transfer.js returns 0', () => {
  const srcPath = path.resolve(__dirname, '../../../src/channels/voice/transfer.js');
  const code = fs.readFileSync(srcPath, 'utf8');

  const matches = (code.match(/transferred/gi) || []).length;
  assert.equal(matches, 0, 'transfer.js must contain 0 occurrences of "transferred"');
});

test('warmTransfer: clean room invariants - zero process.env and zero console.* in transfer.js', () => {
  const srcPath = path.resolve(__dirname, '../../../src/channels/voice/transfer.js');
  const code = fs.readFileSync(srcPath, 'utf8');

  assert.equal((code.match(/\bprocess\.env\b/g) || []).length, 0);
  assert.equal((code.match(/\bconsole\.(log|warn|error|info|debug)\b/g) || []).length, 0);
});
