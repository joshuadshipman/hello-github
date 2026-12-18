'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  createChatCallbackService,
  createChatCallbackRouter,
  mapProviderStatusToCallbackState,
  CONSENT_TEXT,
  CONSENT_VERSION,
  EVIDENCE_SOURCE,
  CALLBACK_STATES
} = require('../../../src/channels/chat/callback');
const { createConsentService } = require('../../../src/consent/consent_service');
const { createMemoryRepos } = require('../../../src/persistence/memory');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

function createFakeTwilio() {
  const calls = [];
  return {
    calls,
    async createCall(params) {
      calls.push(params);
      const callSid = `CA_sim_${calls.length}_${Date.now()}`;
      return {
        sid: callSid,
        callSid,
        status: 'queued',
        to: params.to,
        from: params.from
      };
    }
  };
}

test('Chat Voice Callback (OMNI-CHAT-027)', async (suite) => {
  const TENANT_ID = 'ten_chat_voice_01';
  const CONVERSATION_ID = 'conv_chat_web_987';
  const VALID_PHONE = '+15559876543';

  await suite.test('Module clean-room invariants: zero process.env and zero console.*', () => {
    const srcPath = path.resolve(__dirname, '../../../src/channels/chat/callback.js');
    const content = fs.readFileSync(srcPath, 'utf8');

    const envMatches = content.match(/process\.env/g) || [];
    assert.equal(envMatches.length, 0, 'callback.js must contain zero process.env');

    const consoleMatches = content.match(/console\./g) || [];
    assert.equal(consoleMatches.length, 0, 'callback.js must contain zero console.*');
  });

  await suite.test('Phone number validation rejects invalid numbers and non-E.164 strings', async () => {
    const repos = createMemoryRepos();
    const consentService = createConsentService({ repos });
    const twilio = createFakeTwilio();
    const service = createChatCallbackService({ repos, consentService, twilio });

    // Missing phone
    await assert.rejects(
      () => service.requestCallback({ tenantId: TENANT_ID, conversationId: CONVERSATION_ID, phone: '' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Non-string phone
    await assert.rejects(
      () => service.requestCallback({ tenantId: TENANT_ID, conversationId: CONVERSATION_ID, phone: null }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Malformed phone numbers
    await assert.rejects(
      () => service.requestCallback({ tenantId: TENANT_ID, conversationId: CONVERSATION_ID, phone: '555-1234' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    await assert.rejects(
      () => service.requestCallback({ tenantId: TENANT_ID, conversationId: CONVERSATION_ID, phone: 'invalid_alpha' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });

  await suite.test('Confirmation gate: prompts user for confirmation when confirmed is not true', async () => {
    const repos = createMemoryRepos();
    const consentService = createConsentService({ repos });
    const twilio = createFakeTwilio();
    const service = createChatCallbackService({ repos, consentService, twilio });

    const result = await service.requestCallback({
      tenantId: TENANT_ID,
      conversationId: CONVERSATION_ID,
      phone: VALID_PHONE,
      confirmed: false
    });

    assert.equal(result.status, 'CONFIRMATION_REQUIRED');
    assert.equal(result.phone, VALID_PHONE);
    assert.equal(result.conversationId, CONVERSATION_ID);
    assert.ok(result.message.includes(VALID_PHONE));

    // Zero provider calls must have occurred
    assert.equal(twilio.calls.length, 0, 'no outbound call placed before user confirmation');

    // Consent repository must remain empty
    const records = await repos.consent_records.query(TENANT_ID, {});
    assert.equal(records.length, 0, 'no consent recorded before confirmation');
  });

  await suite.test('End-to-End Callback Flow: records VOICE consent, calls placeCall with same conversationId', async () => {
    const repos = createMemoryRepos();
    const eventsAppended = [];
    const eventsPort = {
      append: async (tenantId, evt) => {
        eventsAppended.push({ tenantId, evt });
      }
    };
    const consentService = createConsentService({ repos, events: eventsPort });
    const twilio = createFakeTwilio();

    let placeCallArgs = null;
    const mockPlaceCall = async (args) => {
      placeCallArgs = args;
      const twilioRes = await twilio.createCall({
        to: args.toNumber,
        from: args.config?.from || '+15550001111',
        url: 'https://api.agentangel.io/twilio/voice/connect'
      });
      return {
        call_sid: twilioRes.sid,
        status: 'queued'
      };
    };

    const service = createChatCallbackService({
      repos,
      consentService,
      twilio,
      placeCallFn: mockPlaceCall,
      events: eventsPort
    });

    const callbackResponse = await service.requestCallback({
      tenantId: TENANT_ID,
      conversationId: CONVERSATION_ID,
      phone: VALID_PHONE,
      confirmed: true
    });

    // 1. Asserts initial state is requested
    assert.equal(callbackResponse.status, CALLBACK_STATES.REQUESTED);
    assert.equal(callbackResponse.conversationId, CONVERSATION_ID);
    assert.equal(callbackResponse.phone, VALID_PHONE);
    assert.ok(callbackResponse.callSid.startsWith('CA_sim_'));

    // 2. Asserts consent record creation with WEB_FORM evidence and version
    const consentQuery = await repos.consent_records.query(TENANT_ID, {
      where: {
        identifier_value: VALID_PHONE,
        channel: 'VOICE',
        purpose: 'TRANSACTIONAL'
      }
    });
    assert.equal(consentQuery.length, 1, 'exactly one consent record created');
    const consentRecord = consentQuery[0];
    assert.equal(consentRecord.state, 'GRANTED');
    assert.equal(consentRecord.channel, 'VOICE');
    assert.equal(consentRecord.purpose, 'TRANSACTIONAL');
    assert.equal(consentRecord.evidence.source, EVIDENCE_SOURCE);
    assert.equal(consentRecord.evidence.text, CONSENT_TEXT);
    assert.equal(consentRecord.evidence.text_version, CONSENT_VERSION);
    const consentGrantedEvt = eventsAppended.find((e) => e.evt.type === 'consent.granted');
    assert.ok(consentGrantedEvt !== undefined, 'consent.granted event must be emitted');
    assert.equal(consentGrantedEvt.evt.conversation_id, CONVERSATION_ID);

    // 3. Asserts placeCall invoked with identical conversationId
    assert.ok(placeCallArgs !== null, 'placeCall must have been invoked');
    assert.equal(placeCallArgs.tenantId, TENANT_ID);
    assert.equal(placeCallArgs.toNumber, VALID_PHONE);
    assert.equal(placeCallArgs.purpose, 'TRANSACTIONAL');
    assert.equal(placeCallArgs.conversationId, CONVERSATION_ID, 'voice session must attach to the SAME conversation');

    // 4. Asserts Twilio createCall was executed
    assert.equal(twilio.calls.length, 1);
    assert.equal(twilio.calls[0].to, VALID_PHONE);

    // 5. Asserts callback requested event was emitted
    const reqEvt = eventsAppended.find((e) => e.evt.type === 'chat.callback_requested');
    assert.ok(reqEvt !== undefined, 'chat.callback_requested event must be emitted');
    assert.equal(reqEvt.evt.conversation_id, CONVERSATION_ID);
    assert.equal(reqEvt.evt.payload.call_sid, callbackResponse.callSid);
    assert.equal(reqEvt.evt.payload.status, CALLBACK_STATES.REQUESTED);
  });

  await suite.test('Chat status tracking driven by provider callbacks only: requested -> connected -> failed', async () => {
    const repos = createMemoryRepos();
    const consentService = createConsentService({ repos });
    const twilio = createFakeTwilio();

    let simulatedCallSid = 'CA_provider_test_101';
    const mockPlaceCall = async () => ({
      call_sid: simulatedCallSid,
      status: 'queued'
    });

    const service = createChatCallbackService({
      repos,
      consentService,
      twilio,
      placeCallFn: mockPlaceCall
    });

    await service.requestCallback({
      tenantId: TENANT_ID,
      conversationId: CONVERSATION_ID,
      phone: VALID_PHONE,
      confirmed: true
    });

    // 1. Initial status before provider callback
    let status = await service.getCallbackStatus(TENANT_ID, { conversationId: CONVERSATION_ID });
    assert.equal(status.status, CALLBACK_STATES.REQUESTED);

    // 2. Provider callback: ringing -> remains requested
    await service.handleProviderCallback({
      tenantId: TENANT_ID,
      callSid: simulatedCallSid,
      CallStatus: 'ringing'
    });
    status = await service.getCallbackStatus(TENANT_ID, { callSid: simulatedCallSid });
    assert.equal(status.status, CALLBACK_STATES.REQUESTED);

    // 3. Provider callback: in-progress -> transitions to connected
    await service.handleProviderCallback({
      tenantId: TENANT_ID,
      callSid: simulatedCallSid,
      CallStatus: 'in-progress'
    });
    status = await service.getCallbackStatus(TENANT_ID, { callSid: simulatedCallSid });
    assert.equal(status.status, CALLBACK_STATES.CONNECTED);

    // 4. Provider callback for second call: busy -> transitions to failed
    simulatedCallSid = 'CA_provider_test_102';
    const secondConvId = 'conv_chat_web_988';
    await service.requestCallback({
      tenantId: TENANT_ID,
      conversationId: secondConvId,
      phone: VALID_PHONE,
      confirmed: true
    });

    await service.handleProviderCallback({
      tenantId: TENANT_ID,
      callSid: simulatedCallSid,
      CallStatus: 'busy'
    });
    const failedStatus = await service.getCallbackStatus(TENANT_ID, { conversationId: secondConvId });
    assert.equal(failedStatus.status, CALLBACK_STATES.FAILED);
  });

  await suite.test('Provider status mapping covers all standard telephony outcomes', () => {
    assert.equal(mapProviderStatusToCallbackState('queued'), 'requested');
    assert.equal(mapProviderStatusToCallbackState('initiated'), 'requested');
    assert.equal(mapProviderStatusToCallbackState('ringing'), 'requested');
    assert.equal(mapProviderStatusToCallbackState('in-progress'), 'connected');
    assert.equal(mapProviderStatusToCallbackState('answered'), 'connected');
    assert.equal(mapProviderStatusToCallbackState('completed'), 'connected');
    assert.equal(mapProviderStatusToCallbackState('busy'), 'failed');
    assert.equal(mapProviderStatusToCallbackState('no-answer'), 'failed');
    assert.equal(mapProviderStatusToCallbackState('failed'), 'failed');
    assert.equal(mapProviderStatusToCallbackState('canceled'), 'failed');
  });

  await suite.test('REST Router Integration: request, provider callback, and status inquiry', async () => {
    const repos = createMemoryRepos();
    const consentService = createConsentService({ repos });
    const twilio = createFakeTwilio();
    const service = createChatCallbackService({ repos, consentService, twilio });
    const router = createChatCallbackRouter(service);

    // Mock Express request/response harness
    async function invokeRoute(method, path, body = {}, query = {}) {
      return new Promise((resolve, reject) => {
        let statusCode = 200;
        const res = {
          status(code) {
            statusCode = code;
            return this;
          },
          json(payload) {
            resolve({ statusCode, payload });
          }
        };
        const req = { method, url: path, body, query };

        // Match routes
        const routes = router.stack.filter((layer) => layer.route && layer.route.path === path);
        if (routes.length === 0) {
          return reject(new Error(`Route not found: ${method} ${path}`));
        }
        const handler = routes[0].route.stack[routes[0].route.stack.length - 1].handle;
        handler(req, res, (err) => {
          if (err) reject(err);
          else resolve({ statusCode });
        });
      });
    }

    // 1. Test POST /chat/callback/request without confirmation
    const promptRes = await invokeRoute('POST', '/chat/callback/request', {
      tenant_id: TENANT_ID,
      conversation_id: 'conv_rest_01',
      phone: VALID_PHONE,
      confirmed: false
    });
    assert.equal(promptRes.statusCode, 200);
    assert.equal(promptRes.payload.status, 'CONFIRMATION_REQUIRED');

    // 2. Test POST /chat/callback/request with confirmation
    const reqRes = await invokeRoute('POST', '/chat/callback/request', {
      tenant_id: TENANT_ID,
      conversation_id: 'conv_rest_01',
      phone: VALID_PHONE,
      confirmed: true
    });
    assert.equal(reqRes.statusCode, 201);
    assert.equal(reqRes.payload.status, 'requested');
    const createdSid = reqRes.payload.callSid;

    // 3. Test POST /chat/callback/provider-status with answered
    const statusRes = await invokeRoute('POST', '/chat/callback/provider-status', {
      tenant_id: TENANT_ID,
      CallSid: createdSid,
      CallStatus: 'answered'
    });
    assert.equal(statusRes.statusCode, 200);
    assert.equal(statusRes.payload.status, 'connected');

    // 4. Test GET /chat/callback/status
    const queryRes = await invokeRoute('GET', '/chat/callback/status', {}, {
      tenant_id: TENANT_ID,
      conversation_id: 'conv_rest_01'
    });
    assert.equal(queryRes.statusCode, 200);
    assert.equal(queryRes.payload.status, 'connected');
  });
});
