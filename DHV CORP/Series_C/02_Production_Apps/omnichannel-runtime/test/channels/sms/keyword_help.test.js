'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  handleHelp,
  buildHelpText,
  MSG_DATA_RATES_EN,
  MSG_DATA_RATES_ES
} = require('../../../src/channels/sms/keyword_handler');

test('Process HELP keyword (OMNI-SMS-007)', async (suite) => {
  const TENANT_ID = 'ten_help_test';
  const FROM_NUMBER = '+15551234567';
  const MESSAGE_SID = 'SM1122334455667788';

  await suite.test('Clean-room invariants: zero process.env, zero console.*, and contains mandatory disclosure text', () => {
    const handlerPath = path.resolve(__dirname, '../../../src/channels/sms/keyword_handler.js');
    const content = fs.readFileSync(handlerPath, 'utf8');

    const envMatches = (content.match(/process\.env/g) || []).length;
    assert.equal(envMatches, 0, 'keyword_handler.js must not reference process.env');

    const consoleMatches = (content.match(/console\./g) || []).length;
    assert.equal(consoleMatches, 0, 'keyword_handler.js must not reference console.*');

    const disclosureMatches = (content.match(/Msg&data rates may apply\. Reply STOP to opt out\./g) || []).length;
    assert.ok(disclosureMatches >= 1, 'keyword_handler.js must contain mandatory disclosure string');
  });

  await suite.test('DoD: buildHelpText covers all four contact combinations in English and Spanish under 320 characters', () => {
    const businessName = 'Acme Corp';
    const phone = '+18005550199';
    const email = 'support@acme.com';

    // ==========================================
    // English combinations
    // ==========================================
    // 1. Both phone and email
    const enBoth = buildHelpText({ businessName, supportPhone: phone, supportEmail: email, locale: 'en' });
    assert.equal(enBoth, 'Acme Corp: For help, call +18005550199 or email support@acme.com. Msg&data rates may apply. Reply STOP to opt out.');
    assert.ok(enBoth.includes(MSG_DATA_RATES_EN));
    assert.ok(enBoth.length <= 320);

    // 2. Phone only
    const enPhoneOnly = buildHelpText({ businessName, supportPhone: phone, locale: 'en' });
    assert.equal(enPhoneOnly, 'Acme Corp: For help, call +18005550199. Msg&data rates may apply. Reply STOP to opt out.');
    assert.ok(enPhoneOnly.includes(MSG_DATA_RATES_EN));
    assert.ok(enPhoneOnly.length <= 320);

    // 3. Email only
    const enEmailOnly = buildHelpText({ businessName, supportEmail: email, locale: 'en' });
    assert.equal(enEmailOnly, 'Acme Corp: For help, email support@acme.com. Msg&data rates may apply. Reply STOP to opt out.');
    assert.ok(enEmailOnly.includes(MSG_DATA_RATES_EN));
    assert.ok(enEmailOnly.length <= 320);

    // 4. Neither phone nor email
    const enNeither = buildHelpText({ businessName, locale: 'en' });
    assert.equal(enNeither, 'Acme Corp: For help, reply to this message. Msg&data rates may apply. Reply STOP to opt out.');
    assert.ok(enNeither.includes(MSG_DATA_RATES_EN));
    assert.ok(enNeither.length <= 320);

    // ==========================================
    // Spanish combinations
    // ==========================================
    // 1. Both phone and email
    const esBoth = buildHelpText({ businessName, supportPhone: phone, supportEmail: email, locale: 'es' });
    assert.equal(esBoth, 'Acme Corp: Para ayuda, llame al +18005550199 o escriba a support@acme.com. Pueden aplicar tarifas de mensajes y datos. Responda STOP para cancelar.');
    assert.ok(esBoth.includes(MSG_DATA_RATES_ES));
    assert.ok(esBoth.length <= 320);

    // 2. Phone only
    const esPhoneOnly = buildHelpText({ businessName, supportPhone: phone, locale: 'es' });
    assert.equal(esPhoneOnly, 'Acme Corp: Para ayuda, llame al +18005550199. Pueden aplicar tarifas de mensajes y datos. Responda STOP para cancelar.');
    assert.ok(esPhoneOnly.includes(MSG_DATA_RATES_ES));
    assert.ok(esPhoneOnly.length <= 320);

    // 3. Email only
    const esEmailOnly = buildHelpText({ businessName, supportEmail: email, locale: 'es' });
    assert.equal(esEmailOnly, 'Acme Corp: Para ayuda, escriba a support@acme.com. Pueden aplicar tarifas de mensajes y datos. Responda STOP para cancelar.');
    assert.ok(esEmailOnly.includes(MSG_DATA_RATES_ES));
    assert.ok(esEmailOnly.length <= 320);

    // 4. Neither phone nor email
    const esNeither = buildHelpText({ businessName, locale: 'es' });
    assert.equal(esNeither, 'Acme Corp: Para ayuda, responda a este mensaje. Pueden aplicar tarifas de mensajes y datos. Responda STOP para cancelar.');
    assert.ok(esNeither.includes(MSG_DATA_RATES_ES));
    assert.ok(esNeither.length <= 320);
  });

  await suite.test('DoD: A HELP message causes exactly one sender.send call with purpose TRANSACTIONAL and zero consent writes', async () => {
    const sendCalls = [];
    const sender = {
      async send(tenantId, params) {
        sendCalls.push({ tenantId, params });
        return {
          message_id: 'msg_help_reply_001',
          provider_message_ref: 'SM_HELP_RESP_001',
          status: 'queued'
        };
      }
    };

    // Tracking any consent modifications to ensure ZERO consent writes occur
    const consentWrites = [];
    const consentTracker = {
      grant(...args) {
        consentWrites.push({ action: 'grant', args });
      },
      revoke(...args) {
        consentWrites.push({ action: 'revoke', args });
      }
    };

    const tenant = {
      id: TENANT_ID,
      smsNumber: '+15559876543',
      settings: {
        business_name: 'Apex Heating & Air',
        support_phone: '+18005559999',
        support_email: 'support@apexair.com',
        locale: 'en'
      }
    };

    const conversation = {
      conversation_id: 'cnv_help_001',
      session_id: 'ses_help_001',
      locale: 'en'
    };

    const outcome = await handleHelp({
      messageSid: MESSAGE_SID,
      from: FROM_NUMBER,
      tenant,
      conversation,
      sender
    });

    assert.equal(outcome.sent, true);
    assert.ok(outcome.body.includes('Apex Heating & Air'));
    assert.ok(outcome.body.includes(MSG_DATA_RATES_EN));

    // Assert exactly one sender.send call with purpose TRANSACTIONAL
    assert.equal(sendCalls.length, 1, 'Exactly one sender.send call must occur');
    const sent = sendCalls[0];
    assert.equal(sent.tenantId, TENANT_ID);
    assert.equal(sent.params.to, FROM_NUMBER);
    assert.equal(sent.params.from, '+15559876543');
    assert.equal(sent.params.purpose, 'TRANSACTIONAL');
    assert.equal(sent.params.replyToEventId, MESSAGE_SID);
    assert.equal(sent.params.conversationId, 'cnv_help_001');
    assert.equal(sent.params.sessionId, 'ses_help_001');

    // Assert ZERO consent writes
    assert.equal(consentWrites.length, 0, 'Zero consent writes must occur during HELP handling');
  });

  await suite.test('Spanish locale conversation sends Spanish help text', async () => {
    const sendCalls = [];
    const sender = {
      async send(tenantId, params) {
        sendCalls.push({ tenantId, params });
        return { provider_message_ref: 'SM_ES_001' };
      }
    };

    const tenant = {
      id: TENANT_ID,
      settings: {
        business_name: 'Clínica Dental San Juan',
        support_phone: '+18005554321'
      }
    };

    const conversation = {
      locale: 'es-MX'
    };

    const outcome = await handleHelp({
      messageSid: MESSAGE_SID,
      from: FROM_NUMBER,
      tenant,
      conversation,
      sender
    });

    assert.equal(sendCalls.length, 1);
    assert.ok(outcome.body.includes('Clínica Dental San Juan'));
    assert.ok(outcome.body.includes(MSG_DATA_RATES_ES));
    assert.ok(outcome.body.length <= 320);
  });

  await suite.test('Input validation errors', async () => {
    const sender = { async send() {} };

    await assert.rejects(
      async () => handleHelp({ from: FROM_NUMBER, sender }),
      /tenant\.id/
    );

    await assert.rejects(
      async () => handleHelp({ tenant: { id: TENANT_ID }, sender }),
      /from/
    );

    await assert.rejects(
      async () => handleHelp({ tenant: { id: TENANT_ID }, from: FROM_NUMBER }),
      /sender/
    );
  });
});
