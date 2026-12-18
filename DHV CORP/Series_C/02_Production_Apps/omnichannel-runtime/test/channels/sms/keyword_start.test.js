'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  handleStart,
  handleStop,
  buildStartConfirmationText,
  START_CONFIRMATION_EN,
  START_CONFIRMATION_ES,
  DEFAULT_START_CONFIRMATION_EN,
  DEFAULT_START_CONFIRMATION_ES
} = require('../../../src/channels/sms/keyword_handler');
const { createConsentService } = require('../../../src/consent/consent_service');
const { createMemoryRepos } = require('../../../src/persistence/memory');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

test('Process re-opt-in keyword (OMNI-SMS-008)', async (suite) => {
  const TENANT_ID = 'ten_trades_pro_01';
  const FROM_NUMBER = '+15551234567';
  const MESSAGE_SID = 'SM1234567890abcdef1234567890abcdef';

  /**
   * Helper to build recording mock collaborators.
   */
  function createMocks() {
    const grantCalls = [];
    const consent = {
      async grant(tenantId, args) {
        grantCalls.push({ tenantId, args });
        return {
          consent_id: 'con_mock_001',
          tenant_id: tenantId,
          identifier_value: args.identifier,
          channel: args.channel,
          purpose: args.purpose,
          state: 'GRANTED'
        };
      }
    };

    const senderCalls = [];
    const sender = {
      async send(tenantId, params) {
        senderCalls.push({ tenantId, params });
        return {
          message_id: 'msg_start_confirm_001',
          status: 'queued',
          provider_message_ref: 'SM_START_REPLY_123'
        };
      }
    };

    return {
      consent,
      grantCalls,
      sender,
      senderCalls
    };
  }

  await suite.test('Clean-room invariants: zero orchestrator, llm, twilio, process.env, console.*, delete(', () => {
    const handlerPath = path.resolve(__dirname, '../../../src/channels/sms/keyword_handler.js');
    const content = fs.readFileSync(handlerPath, 'utf8');

    assert.equal(
      (content.match(/orchestrator/gi) || []).length,
      0,
      'keyword_handler.js must not reference orchestrator'
    );

    assert.equal(
      (content.match(/llm/gi) || []).length,
      0,
      'keyword_handler.js must not reference llm'
    );

    assert.equal(
      (content.match(/twilio/gi) || []).length,
      0,
      'keyword_handler.js must not reference twilio'
    );

    assert.equal(
      (content.match(/process\.env/g) || []).length,
      0,
      'keyword_handler.js must not reference process.env'
    );

    assert.equal(
      (content.match(/console\./g) || []).length,
      0,
      'keyword_handler.js must not reference console.*'
    );

    assert.equal(
      (content.match(/delete\(/g) || []).length,
      0,
      'keyword_handler.js must not contain delete('
    );
  });

  await suite.test('Mandatory security check: grep -c "purpose: *\'MARKETING\'" returns 0 in keyword_handler.js', () => {
    const handlerPath = path.resolve(__dirname, '../../../src/channels/sms/keyword_handler.js');
    const content = fs.readFileSync(handlerPath, 'utf8');

    const marketingPurposeMatches = (content.match(/purpose:\s*'MARKETING'/g) || []).length;
    assert.equal(
      marketingPurposeMatches,
      0,
      'keyword_handler.js must NEVER grant or reference purpose: "MARKETING"'
    );
  });

  await suite.test('DoD: Both confirmation constants exist and each is at most 160 characters before business name is inserted', () => {
    assert.equal(typeof START_CONFIRMATION_EN, 'string');
    assert.equal(typeof START_CONFIRMATION_ES, 'string');
    assert.equal(typeof DEFAULT_START_CONFIRMATION_EN, 'string');
    assert.equal(typeof DEFAULT_START_CONFIRMATION_ES, 'string');

    assert.equal(START_CONFIRMATION_EN, DEFAULT_START_CONFIRMATION_EN);
    assert.equal(START_CONFIRMATION_ES, DEFAULT_START_CONFIRMATION_ES);

    assert.ok(
      START_CONFIRMATION_EN.length <= 160,
      `START_CONFIRMATION_EN length (${START_CONFIRMATION_EN.length}) must be <= 160`
    );
    assert.ok(
      START_CONFIRMATION_ES.length <= 160,
      `START_CONFIRMATION_ES length (${START_CONFIRMATION_ES.length}) must be <= 160`
    );

    // Verify presence of required compliance disclosures in the constants
    assert.ok(
      START_CONFIRMATION_EN.includes('Reply HELP for help, STOP to cancel'),
      'English confirmation must contain help/stop instructions'
    );
    assert.ok(
      START_CONFIRMATION_EN.includes('Msg&data rates may apply'),
      'English confirmation must contain rates disclosure'
    );
  });

  await suite.test('DoD: After STOP then START on one number: state(..., "TRANSACTIONAL") is "GRANTED" and state(..., "MARKETING") is "REVOKED"', async () => {
    const repos = createMemoryRepos();
    const consent = createConsentService({ repos });

    const tenant = {
      id: TENANT_ID,
      businessName: 'Apex Plumbing',
      settings: {
        opt_out_confirmation: 'PROVIDER'
      }
    };

    const senderCalls = [];
    const sender = {
      async send(tenantId, params) {
        senderCalls.push({ tenantId, params });
        return { message_id: 'msg_001' };
      }
    };

    // Step 1: Initial state before any interaction is UNKNOWN
    const initialTx = await consent.state(TENANT_ID, FROM_NUMBER, 'SMS', 'TRANSACTIONAL');
    const initialMkt = await consent.state(TENANT_ID, FROM_NUMBER, 'SMS', 'MARKETING');
    assert.equal(initialTx, 'UNKNOWN');
    assert.equal(initialMkt, 'UNKNOWN');

    // Step 2: Inbound STOP revokes all purposes on SMS
    const stopResult = await handleStop({
      messageSid: 'SM_STOP_001',
      from: FROM_NUMBER,
      tenant,
      consent,
      sender
    });
    assert.equal(stopResult.revoked, true);

    const postStopTx = await consent.state(TENANT_ID, FROM_NUMBER, 'SMS', 'TRANSACTIONAL');
    const postStopMkt = await consent.state(TENANT_ID, FROM_NUMBER, 'SMS', 'MARKETING');
    assert.equal(postStopTx, 'REVOKED');
    assert.equal(postStopMkt, 'REVOKED');

    // Step 3: Inbound START restores TRANSACTIONAL consent ONLY
    const startResult = await handleStart({
      messageSid: 'SM_START_001',
      from: FROM_NUMBER,
      tenant,
      consent,
      sender,
      locale: 'en'
    });
    assert.equal(startResult.granted, true);
    assert.equal(startResult.purpose, 'TRANSACTIONAL');
    assert.equal(startResult.confirmation_sent, true);

    // Assert: state(..., 'TRANSACTIONAL') is GRANTED and state(..., 'MARKETING') remains REVOKED
    const postStartTx = await consent.state(TENANT_ID, FROM_NUMBER, 'SMS', 'TRANSACTIONAL');
    const postStartMkt = await consent.state(TENANT_ID, FROM_NUMBER, 'SMS', 'MARKETING');
    assert.equal(postStartTx, 'GRANTED', 'TRANSACTIONAL consent must be restored to GRANTED');
    assert.equal(postStartMkt, 'REVOKED', 'MARKETING consent must remain REVOKED');
  });

  await suite.test('DoD: One START message causes exactly one consent.grant call and at most one sender.send call', async () => {
    const { consent, grantCalls, sender, senderCalls } = createMocks();

    const tenant = {
      id: TENANT_ID,
      businessName: 'Vanguard HVAC',
      settings: {}
    };

    const conversation = {
      conversation_id: 'conv_start_test_001',
      session_id: 'sess_start_001'
    };

    const result = await handleStart({
      messageSid: MESSAGE_SID,
      from: FROM_NUMBER,
      tenant,
      consent,
      sender,
      locale: 'en',
      conversation
    });

    // 1. Assert exactly one consent.grant call
    assert.equal(grantCalls.length, 1, 'Must call consent.grant exactly once');
    const grant = grantCalls[0];
    assert.equal(grant.tenantId, TENANT_ID);
    assert.equal(grant.args.identifier, FROM_NUMBER);
    assert.equal(grant.args.channel, 'SMS');
    assert.equal(grant.args.purpose, 'TRANSACTIONAL');
    assert.equal(grant.args.conversationId, 'conv_start_test_001');
    assert.deepEqual(grant.args.evidence, {
      type: 'INBOUND_KEYWORD',
      message_sid: MESSAGE_SID,
      text: 'START',
      text_version: '1.0'
    });

    // 2. Assert at most one sender.send call (here exactly 1)
    assert.equal(senderCalls.length, 1, 'Must call sender.send at most once (exactly 1 when sender provided)');
    const send = senderCalls[0];
    assert.equal(send.tenantId, TENANT_ID);
    assert.equal(send.params.to, FROM_NUMBER);
    assert.equal(send.params.purpose, 'TRANSACTIONAL');
    assert.equal(send.params.replyToEventId, MESSAGE_SID);
    assert.equal(send.params.conversationId, 'conv_start_test_001');
    assert.equal(send.params.sessionId, 'sess_start_001');
    assert.equal(send.params.idempotencyKey, `start_confirm_${MESSAGE_SID}`);
    assert.ok(send.params.body.includes('Vanguard HVAC'));

    // 3. Result assertion
    assert.equal(result.granted, true);
    assert.equal(result.confirmation_sent, true);
    assert.ok(result.body.includes('Vanguard HVAC'));
    assert.equal(result.receipt.provider_message_ref, 'SM_START_REPLY_123');
  });

  await suite.test('Idempotent grant: START without prior STOP succeeds cleanly', async () => {
    const repos = createMemoryRepos();
    const consent = createConsentService({ repos });

    const tenant = { id: TENANT_ID, businessName: 'Titan Roofing' };

    // Initial state UNKNOWN
    assert.equal(await consent.state(TENANT_ID, FROM_NUMBER, 'SMS', 'TRANSACTIONAL'), 'UNKNOWN');

    // First START
    await handleStart({
      messageSid: 'SM_START_FIRST',
      from: FROM_NUMBER,
      tenant,
      consent
    });
    assert.equal(await consent.state(TENANT_ID, FROM_NUMBER, 'SMS', 'TRANSACTIONAL'), 'GRANTED');
    assert.equal(await consent.state(TENANT_ID, FROM_NUMBER, 'SMS', 'MARKETING'), 'UNKNOWN');

    // Second START without STOP in between
    await handleStart({
      messageSid: 'SM_START_SECOND',
      from: FROM_NUMBER,
      tenant,
      consent
    });
    assert.equal(await consent.state(TENANT_ID, FROM_NUMBER, 'SMS', 'TRANSACTIONAL'), 'GRANTED');
    assert.equal(await consent.state(TENANT_ID, FROM_NUMBER, 'SMS', 'MARKETING'), 'UNKNOWN');
  });

  await suite.test('Spanish locale re-opt-in produces Spanish confirmation message', async () => {
    const { consent, sender, senderCalls } = createMocks();

    const tenant = {
      id: TENANT_ID,
      businessName: 'Servicios Rápidos'
    };

    const result = await handleStart({
      messageSid: MESSAGE_SID,
      from: FROM_NUMBER,
      tenant,
      consent,
      sender,
      locale: 'es'
    });

    assert.equal(result.confirmation_sent, true);
    assert.ok(result.body.includes('Se ha vuelto a suscribir a los mensajes de Servicios Rápidos'));
    assert.ok(result.body.includes('Responda HELP para ayuda o STOP para cancelar'));
    assert.equal(senderCalls[0].params.body, result.body);
  });

  await suite.test('Omitting sender causes zero sender.send calls while still granting consent', async () => {
    const { consent, grantCalls } = createMocks();

    const tenant = { id: TENANT_ID, businessName: 'Solo Consent Tenant' };

    const result = await handleStart({
      messageSid: MESSAGE_SID,
      from: FROM_NUMBER,
      tenant,
      consent
      // sender omitted
    });

    assert.equal(grantCalls.length, 1);
    assert.equal(result.granted, true);
    assert.equal(result.confirmation_sent, false);
    assert.equal(result.receipt, null);
  });

  await suite.test('Validation: Throws VALIDATION_FAILED when tenant.id, from, or consent is missing', async () => {
    const { consent, sender } = createMocks();

    // 1. Missing tenant
    await assert.rejects(
      () => handleStart({ from: FROM_NUMBER, consent, sender }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // 2. Missing from
    await assert.rejects(
      () => handleStart({ tenant: { id: TENANT_ID }, consent, sender }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // 3. Missing consent
    await assert.rejects(
      () => handleStart({ tenant: { id: TENANT_ID }, from: FROM_NUMBER, sender }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });
});
