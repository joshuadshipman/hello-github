'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { coldTransfer, isE164 } = require('../../../src/channels/voice/transfer');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

test('isE164 validates phone numbers correctly', () => {
  assert.equal(isE164('+15551234567'), true);
  assert.equal(isE164('+442071838750'), true);
  assert.equal(isE164('+525512345678'), true);

  assert.equal(isE164('5551234567'), false);
  assert.equal(isE164('+0123456789'), false); // Leading zero after plus is invalid in E.164
  assert.equal(isE164(''), false);
  assert.equal(isE164(null), false);
  assert.equal(isE164(undefined), false);
  assert.equal(isE164('+1-555-123-4567'), false); // Formatted with hyphens is not raw E.164
});

test('coldTransfer: DoD assertion - records exactly one updateCall with Dial timeout="20", action URL, and allowlisted number', async () => {
  const updateCalls = [];
  const fakeTwilio = {
    updateCall: async (callSid, params) => {
      updateCalls.push({ callSid, params });
      return { sid: 'CA_provider_ack_123' };
    }
  };

  const tenant = {
    settings: {
      handoff: {
        transfer_numbers: ['+15551234567', '+15559876543']
      }
    }
  };

  const actionUrl = 'https://runtime.example.com/twilio/voice/dial-result';
  const result = await coldTransfer({
    twilio: fakeTwilio,
    tenant,
    callSid: 'CA_active_live_call_001',
    toNumber: '+15551234567',
    callerId: '+15550001111',
    actionUrl
  });

  // Verify result format: reports requested (never transferred)
  assert.equal(result.requested, true);
  assert.equal(result.provider_ref, 'CA_provider_ack_123');

  // Verify recorded provider calls: exactly 1 updateCall
  assert.equal(updateCalls.length, 1);
  const recorded = updateCalls[0];
  assert.equal(recorded.callSid, 'CA_active_live_call_001');

  // TwiML verification
  const twiml = recorded.params.twiml;
  assert.ok(twiml.includes('<Dial timeout="20"'));
  assert.ok(twiml.includes(`action="${actionUrl}"`));
  assert.ok(twiml.includes('callerId="+15550001111"'));
  assert.ok(twiml.includes('+15551234567'));
});

test('coldTransfer: DoD assertion - number not in transfer_numbers produces PERMISSION_DENIED and zero recorded provider calls', async () => {
  const updateCalls = [];
  const fakeTwilio = {
    updateCall: async (callSid, params) => {
      updateCalls.push({ callSid, params });
      return { sid: 'CA_should_not_happen' };
    }
  };

  const tenant = {
    settings: {
      handoff: {
        transfer_numbers: ['+15551234567']
      }
    }
  };

  await assert.rejects(
    async () => {
      await coldTransfer({
        twilio: fakeTwilio,
        tenant,
        callSid: 'CA_call_456',
        toNumber: '+15559999999' // Not in allowlist!
      });
    },
    (err) => {
      assert.ok(err instanceof OmniError || err.code === 'PERMISSION_DENIED');
      assert.equal(err.code, ERROR_CODES.PERMISSION_DENIED);
      return true;
    }
  );

  // Exactly zero provider calls recorded
  assert.equal(updateCalls.length, 0);
});

test('coldTransfer: validates required arguments and E.164 formatting', async () => {
  const fakeTwilio = {
    updateCall: async () => ({ sid: 'CA_test' })
  };

  const tenant = {
    settings: {
      handoff: {
        transfer_numbers: ['+15551234567']
      }
    }
  };

  // Missing twilio
  await assert.rejects(
    () => coldTransfer({ tenant, callSid: 'CA_1', toNumber: '+15551234567' }),
    { code: ERROR_CODES.VALIDATION_FAILED }
  );

  // Missing callSid
  await assert.rejects(
    () => coldTransfer({ twilio: fakeTwilio, tenant, toNumber: '+15551234567' }),
    { code: ERROR_CODES.VALIDATION_FAILED }
  );

  // Invalid non-E.164 toNumber
  await assert.rejects(
    () => coldTransfer({ twilio: fakeTwilio, tenant, callSid: 'CA_1', toNumber: '5551234567' }),
    { code: ERROR_CODES.VALIDATION_FAILED }
  );
});

test('coldTransfer: DoD constraint - grep -ci "transferred" on transfer.js returns 0', () => {
  const srcPath = path.resolve(__dirname, '../../../src/channels/voice/transfer.js');
  const code = fs.readFileSync(srcPath, 'utf8');

  const matches = (code.match(/transferred/gi) || []).length;
  assert.equal(matches, 0, 'transfer.js must contain 0 occurrences of "transferred"');
});

test('coldTransfer: clean room invariants - zero process.env and zero console.* in transfer.js', () => {
  const srcPath = path.resolve(__dirname, '../../../src/channels/voice/transfer.js');
  const code = fs.readFileSync(srcPath, 'utf8');

  assert.equal((code.match(/\bprocess\.env\b/g) || []).length, 0);
  assert.equal((code.match(/\bconsole\.(log|warn|error|info|debug)\b/g) || []).length, 0);
});
