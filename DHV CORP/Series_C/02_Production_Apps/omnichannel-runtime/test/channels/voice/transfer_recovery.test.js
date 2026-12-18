'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  handleDialResult,
  createDialResultRoute,
  DEFAULT_APOLOGY,
  DEFAULT_STREAM_URL
} = require('../../../src/channels/voice/transfer_recovery');
const { createMemoryRepos } = require('../../../src/persistence/memory');

test('transfer_recovery: For "completed", exactly 1 handoff.completed event exists and no escalation', async () => {
  const events = [];
  const escalations = [];

  const body = {
    DialCallStatus: 'completed',
    CallSid: 'CA_completed_call_001',
    DialCallSid: 'CA_dialed_leg_001',
    DialCallDuration: '45'
  };

  const result = await handleDialResult({
    events,
    escalations,
    body,
    tenantId: 'tenant_recovery_01'
  });

  // TwiML verification
  assert.equal(result.status, 'completed');
  assert.ok(result.twiml.includes('<Hangup/>'));

  // DoD: exactly 1 handoff.completed event exists
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'handoff.completed');
  assert.equal(events[0].payload.call_sid, 'CA_completed_call_001');
  assert.equal(events[0].payload.dial_call_sid, 'CA_dialed_leg_001');
  assert.equal(events[0].payload.status, 'completed');
  assert.equal(events[0].payload.disposition, 'RESOLVED');

  // DoD: no escalation raised
  assert.equal(escalations.length, 0);
  assert.equal(result.escalationRaised, false);
});

test('transfer_recovery: For "busy", "no-answer", "failed", "canceled", no handoff.completed, exactly 1 ACTION_FAILURE escalation, and TwiML has Say followed by Connect/Stream', async () => {
  const failureStatuses = ['busy', 'no-answer', 'failed', 'canceled'];

  for (const failureStatus of failureStatuses) {
    const events = [];
    const escalations = [];

    const callSid = `CA_fail_${failureStatus.replace('-', '_')}_001`;
    const body = {
      DialCallStatus: failureStatus,
      CallSid: callSid,
      DialCallSid: `CA_dest_${failureStatus}`
    };

    const streamUrl = 'wss://runtime.example.com/twilio/voice/stream';
    const apologyText = 'Specialist unavailable. Reconnecting you to our assistant.';

    const result = await handleDialResult({
      events,
      escalations,
      body,
      config: {
        streamUrl,
        apologyText
      },
      tenantId: 'tenant_recovery_02'
    });

    // DoD: no handoff.completed event
    assert.equal(events.length, 0, `No handoff event for ${failureStatus}`);

    // DoD: exactly 1 ACTION_FAILURE escalation
    assert.equal(escalations.length, 1, `Exactly 1 escalation for ${failureStatus}`);
    assert.equal(escalations[0].reason, 'ACTION_FAILURE');
    assert.equal(escalations[0].reason_code, 'ACTION_FAILURE');
    assert.equal(escalations[0].call_sid, callSid);
    assert.equal(escalations[0].dial_call_status, failureStatus);
    assert.equal(result.escalationRaised, true);

    // DoD: TwiML containing a Say followed by Connect/Stream
    assert.ok(result.twiml.includes('<Say>'));
    assert.ok(result.twiml.includes(apologyText));
    assert.ok(result.twiml.includes('<Connect><Stream'));
    assert.ok(result.twiml.includes(`url="${streamUrl}"`));

    const sayIndex = result.twiml.indexOf('<Say>');
    const connectIndex = result.twiml.indexOf('<Connect>');
    const streamIndex = result.twiml.indexOf('<Stream');
    assert.ok(sayIndex !== -1, 'TwiML must include <Say>');
    assert.ok(connectIndex !== -1, 'TwiML must include <Connect>');
    assert.ok(streamIndex !== -1, 'TwiML must include <Stream>');
    assert.ok(sayIndex < connectIndex, '<Say> must precede <Connect>');
    assert.ok(connectIndex < streamIndex, '<Connect> must contain <Stream>');
  }
});

test('transfer_recovery: Posting duplicate failed callback leaves 1 escalation', async () => {
  const events = [];
  const escalations = [];

  const body = {
    DialCallStatus: 'no-answer',
    CallSid: 'CA_dup_test_001',
    DialCallSid: 'CA_dest_dup_001'
  };

  // First callback invocation
  const result1 = await handleDialResult({
    events,
    escalations,
    body,
    tenantId: 'tenant_recovery_03'
  });
  assert.equal(result1.escalationRaised, true);
  assert.equal(escalations.length, 1);

  // Duplicate callback invocation with same CallSid and DialCallStatus
  const result2 = await handleDialResult({
    events,
    escalations,
    body,
    tenantId: 'tenant_recovery_03'
  });
  assert.equal(result2.escalationRaised, false);

  // DoD: Posting the same failed callback twice leaves 1 escalation
  assert.equal(escalations.length, 1, 'Duplicate callback must not create additional escalation');
  assert.equal(events.length, 0);
});

test('transfer_recovery: Integration with memory repositories (repos.escalations and repos.events)', async () => {
  const repos = createMemoryRepos();
  const tenantId = 'tenant_repo_test';

  // 1. Failure status with repository backing
  const failBody = {
    DialCallStatus: 'busy',
    CallSid: 'CA_repo_busy_001'
  };

  const failResult = await handleDialResult({
    repos,
    body: failBody,
    tenantId
  });

  assert.equal(failResult.escalationRaised, true);
  const storedEscalations = await repos.escalations.query(tenantId, {});
  assert.equal(storedEscalations.length, 1);
  assert.equal(storedEscalations[0].reason, 'ACTION_FAILURE');

  // Idempotent duplicate check via repository query
  const dupResult = await handleDialResult({
    repos,
    body: failBody,
    tenantId
  });
  assert.equal(dupResult.escalationRaised, false);
  const recheckedEscalations = await repos.escalations.query(tenantId, {});
  assert.equal(recheckedEscalations.length, 1);

  // 2. Completed status with repository backing
  const compBody = {
    DialCallStatus: 'completed',
    CallSid: 'CA_repo_comp_001'
  };

  await handleDialResult({
    repos,
    body: compBody,
    tenantId
  });

  // Verify handoff.completed event in repos.events
  const storedEvents = await repos.events.listByConversation(tenantId, 'cnv_CA_repo_comp_001');
  assert.equal(storedEvents.length, 1);
  assert.equal(storedEvents[0].type, 'handoff.completed');
});

test('createDialResultRoute: Express middleware helper responds with text/xml and 200', async () => {
  const events = [];
  const escalations = [];

  const routeHandler = createDialResultRoute({
    events,
    escalations,
    tenantId: 'tenant_route_test'
  });

  let responseStatus = null;
  let responseContentType = null;
  let responseBody = '';

  const req = {
    body: {
      DialCallStatus: 'failed',
      CallSid: 'CA_route_test_001'
    },
    headers: {}
  };

  const res = {
    set: (name, val) => {
      if (name.toLowerCase() === 'content-type') responseContentType = val;
    },
    setHeader: (name, val) => {
      if (name.toLowerCase() === 'content-type') responseContentType = val;
    },
    status: (code) => {
      responseStatus = code;
      return {
        send: (body) => {
          responseBody = body;
        }
      };
    },
    send: (body) => {
      responseBody = body;
    }
  };

  await routeHandler(req, res);

  assert.equal(responseStatus, 200);
  assert.equal(responseContentType, 'text/xml');
  assert.ok(responseBody.includes('<Say>'));
  assert.ok(responseBody.includes('<Connect><Stream'));
});

test('transfer_recovery.js: DoD constraint - grep -ci "transferred" returns 0', () => {
  const srcPath = path.resolve(__dirname, '../../../src/channels/voice/transfer_recovery.js');
  const code = fs.readFileSync(srcPath, 'utf8');

  const matches = (code.match(/transferred/gi) || []).length;
  assert.equal(matches, 0, 'transfer_recovery.js must contain 0 occurrences of "transferred"');
});

test('transfer_recovery.js: clean room invariants - zero process.env and zero console.*', () => {
  const srcPath = path.resolve(__dirname, '../../../src/channels/voice/transfer_recovery.js');
  const code = fs.readFileSync(srcPath, 'utf8');

  assert.equal((code.match(/\bprocess\.env\b/g) || []).length, 0);
  assert.equal((code.match(/\bconsole\.(log|warn|error|info|debug)\b/g) || []).length, 0);
});
