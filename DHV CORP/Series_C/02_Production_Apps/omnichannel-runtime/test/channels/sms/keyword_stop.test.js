'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { handleStop, DEFAULT_OPT_OUT_CONFIRMATION_TEXT } = require('../../../src/channels/sms/keyword_handler');

test('Process STOP-equivalent keywords (OMNI-SMS-006)', async (suite) => {
  const TENANT_ID = 'ten_acme_corp';
  const FROM_NUMBER = '+15551234567';
  const MESSAGE_SID = 'SM9876543210abcdef';

  /**
   * Helper to build mock collaborators.
   */
  function createMocks() {
    const revokeCalls = [];
    const consent = {
      async revoke(tenantId, args) {
        revokeCalls.push({ tenantId, args });
        return { revoked: true };
      }
    };

    const senderCalls = {
      send: [],
      sendOptOutConfirmation: []
    };
    const sender = {
      async send(tenantId, params) {
        senderCalls.send.push({ tenantId, params });
        return { sent: true };
      },
      async sendOptOutConfirmation(tenantId, params) {
        senderCalls.sendOptOutConfirmation.push({ tenantId, params });
        return { provider_message_ref: 'SM_CONFIRM_123', status: 'queued' };
      }
    };

    const revokedHookCalls = [];
    const onRevoked = async (payload) => {
      revokedHookCalls.push(payload);
    };

    return {
      consent,
      revokeCalls,
      sender,
      senderCalls,
      onRevoked,
      revokedHookCalls
    };
  }

  await suite.test('Clean-room invariants: zero references to orchestrator, llm, or twilio', () => {
    const handlerPath = path.resolve(__dirname, '../../../src/channels/sms/keyword_handler.js');
    const content = fs.readFileSync(handlerPath, 'utf8');

    const orchestratorMatches = (content.match(/orchestrator/gi) || []).length;
    assert.equal(orchestratorMatches, 0, 'keyword_handler.js must not reference orchestrator');

    const llmMatches = (content.match(/llm/gi) || []).length;
    assert.equal(llmMatches, 0, 'keyword_handler.js must not reference llm');

    const twilioMatches = (content.match(/twilio/gi) || []).length;
    assert.equal(twilioMatches, 0, 'keyword_handler.js must not reference twilio');

    const envMatches = (content.match(/process\.env/g) || []).length;
    assert.equal(envMatches, 0, 'keyword_handler.js must not reference process.env');

    const consoleMatches = (content.match(/console\./g) || []).length;
    assert.equal(consoleMatches, 0, 'keyword_handler.js must not reference console.*');
  });

  await suite.test('DoD: In PROVIDER mode a STOP causes one consent.revoke call and zero sender calls of any kind', async () => {
    const { consent, revokeCalls, sender, senderCalls, onRevoked, revokedHookCalls } = createMocks();

    const tenant = {
      id: TENANT_ID,
      settings: {
        opt_out_confirmation: 'PROVIDER'
      }
    };

    const result = await handleStop({
      messageSid: MESSAGE_SID,
      from: FROM_NUMBER,
      tenant,
      consent,
      onRevoked,
      sender
    });

    assert.equal(result.revoked, true);
    assert.equal(result.mode, 'PROVIDER');
    assert.equal(result.confirmation_sent, false);

    // Assert exactly one consent.revoke call with correct arguments
    assert.equal(revokeCalls.length, 1, 'Exactly one consent.revoke call must occur');
    assert.equal(revokeCalls[0].tenantId, TENANT_ID);
    assert.equal(revokeCalls[0].args.identifier, FROM_NUMBER);
    assert.equal(revokeCalls[0].args.channel, 'SMS');
    assert.equal(revokeCalls[0].args.evidence.type, 'INBOUND_KEYWORD');
    assert.equal(revokeCalls[0].args.evidence.message_sid, MESSAGE_SID);

    // Assert zero sender calls of any kind
    assert.equal(senderCalls.send.length, 0, 'sender.send must not be called');
    assert.equal(senderCalls.sendOptOutConfirmation.length, 0, 'sender.sendOptOutConfirmation must not be called in PROVIDER mode');

    // Assert onRevoked hook was invoked
    assert.equal(revokedHookCalls.length, 1);
    assert.deepEqual(revokedHookCalls[0], { from: FROM_NUMBER, tenantId: TENANT_ID });
  });

  await suite.test('DoD: In RUNTIME mode a STOP causes exactly one sendOptOutConfirmation call and zero send calls', async () => {
    const { consent, revokeCalls, sender, senderCalls, onRevoked, revokedHookCalls } = createMocks();

    const tenant = {
      id: TENANT_ID,
      smsNumber: '+15559998888',
      settings: {
        opt_out_confirmation: 'RUNTIME',
        opt_out_text: 'Custom opt-out: You are unsubscribed. Reply START to re-join.'
      }
    };

    const result = await handleStop({
      messageSid: MESSAGE_SID,
      from: FROM_NUMBER,
      tenant,
      consent,
      onRevoked,
      sender
    });

    assert.equal(result.revoked, true);
    assert.equal(result.mode, 'RUNTIME');
    assert.equal(result.confirmation_sent, true);
    assert.ok(result.confirmation);

    // Assert exactly one consent.revoke call
    assert.equal(revokeCalls.length, 1);

    // Assert exactly one sendOptOutConfirmation call and zero regular send calls
    assert.equal(senderCalls.send.length, 0, 'Regular sender.send must NEVER be called');
    assert.equal(senderCalls.sendOptOutConfirmation.length, 1, 'Exactly one sendOptOutConfirmation must be called');

    const confirmCall = senderCalls.sendOptOutConfirmation[0];
    assert.equal(confirmCall.tenantId, TENANT_ID);
    assert.equal(confirmCall.params.to, FROM_NUMBER);
    assert.equal(confirmCall.params.from, '+15559998888');
    assert.equal(confirmCall.params.body, 'Custom opt-out: You are unsubscribed. Reply START to re-join.');

    // Assert onRevoked hook was invoked
    assert.equal(revokedHookCalls.length, 1);
  });

  await suite.test('Default mode falls back to PROVIDER when not specified', async () => {
    const { consent, revokeCalls, sender, senderCalls } = createMocks();

    const tenant = {
      id: TENANT_ID
      // settings not provided
    };

    const result = await handleStop({
      messageSid: MESSAGE_SID,
      from: FROM_NUMBER,
      tenant,
      consent,
      sender
    });

    assert.equal(result.revoked, true);
    assert.equal(result.mode, 'PROVIDER');
    assert.equal(result.confirmation_sent, false);
    assert.equal(revokeCalls.length, 1);
    assert.equal(senderCalls.send.length, 0);
    assert.equal(senderCalls.sendOptOutConfirmation.length, 0);
  });

  await suite.test('Input validation errors', async () => {
    const { consent } = createMocks();

    // Missing tenant
    await assert.rejects(
      async () => handleStop({ from: FROM_NUMBER, consent }),
      /tenant\.id/
    );

    // Missing from
    await assert.rejects(
      async () => handleStop({ tenant: { id: TENANT_ID }, consent }),
      /from/
    );

    // Missing consent service
    await assert.rejects(
      async () => handleStop({ tenant: { id: TENANT_ID }, from: FROM_NUMBER }),
      /consent/
    );
  });
});
