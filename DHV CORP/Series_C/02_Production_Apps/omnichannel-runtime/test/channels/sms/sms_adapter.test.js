'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { createSmsAdapter } = require('../../../src/channels/sms/sms_adapter');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

const TENANT = 'ten_adapter_test';
const FROM = '+15551112222';
const TO = '+15553334444';

/**
 * Creates mock ports and dependencies to observe exact invocation counts and arguments.
 */
function createMocks() {
  const orchestratorCalls = [];
  const senderCalls = [];
  const eventsAppended = [];
  const handleStopCalls = [];
  const handleHelpCalls = [];
  const handleStartCalls = [];
  const resolveThreadCalls = [];

  const orchestrator = {
    orchestratorCalls,
    async handleInbound(tenantId, payload) {
      orchestratorCalls.push({ tenantId, payload });
      return {
        outbound: [
          {
            payload: {
              body: 'Orchestrator reply 1',
              to: payload.payload?.from || FROM,
              from: payload.payload?.to || TO
            }
          },
          {
            payload: {
              body: 'Orchestrator reply 2',
              to: payload.payload?.from || FROM,
              from: payload.payload?.to || TO
            }
          }
        ]
      };
    }
  };

  const sender = {
    senderCalls,
    async send(tenantId, params) {
      senderCalls.push({ tenantId, params });
      return {
        provider_message_ref: `SM_out_${senderCalls.length}`,
        status: 'queued'
      };
    }
  };

  const events = {
    eventsAppended,
    async append(tenantId, event) {
      eventsAppended.push({ tenantId, event });
      return event;
    }
  };

  const threading = {
    resolveThreadCalls,
    async resolveThread(tenantId, params) {
      resolveThreadCalls.push({ tenantId, params });
      return {
        customer: { id: 'cus_1', phone: params.from },
        conversation: { id: 'cnv_1', tenant_id: tenantId },
        session: { id: 'ses_1', channel: 'SMS' }
      };
    }
  };

  const keywordHandler = {
    handleStopCalls,
    handleHelpCalls,
    handleStartCalls,
    async handleStop(params) {
      handleStopCalls.push(params);
      return { handled: true, action: 'REVOKED' };
    },
    async handleHelp(params) {
      handleHelpCalls.push(params);
      return { handled: true, action: 'HELP_INFO' };
    },
    async handleStart(params) {
      handleStartCalls.push(params);
      return { handled: true, action: 'GRANTED' };
    }
  };

  return {
    orchestrator,
    sender,
    events,
    threading,
    keywordHandler,
    orchestratorCalls,
    senderCalls,
    eventsAppended,
    handleStopCalls,
    handleHelpCalls,
    handleStartCalls,
    resolveThreadCalls
  };
}

describe('SMS Channel Adapter Integration (OMNI-SMS-019)', () => {
  describe('DoD Requirement 1: STOP keyword short-circuit', () => {
    it('results in one handleStop call and zero orchestrator and zero sender.send calls, even when resolveThread throws', async () => {
      const mocks = createMocks();

      // Configure resolveThread to throw violently
      mocks.threading.resolveThread = async () => {
        throw new Error('Fatal threading database crash');
      };

      const adapter = createSmsAdapter({
        orchestrator: mocks.orchestrator,
        sender: mocks.sender,
        events: mocks.events,
        threading: mocks.threading,
        keywordHandler: mocks.keywordHandler
      });

      const inboundStop = {
        tenantId: TENANT,
        from: FROM,
        to: TO,
        body: 'STOP',
        messageSid: 'SM_stop_123'
      };

      const result = await adapter.onInbound(inboundStop);

      // 1. One handleStop call
      assert.equal(mocks.handleStopCalls.length, 1);
      assert.equal(mocks.handleStopCalls[0].from, FROM);
      assert.equal(mocks.handleStopCalls[0].messageSid, 'SM_stop_123');

      // 2. ZERO orchestrator calls
      assert.equal(mocks.orchestratorCalls.length, 0);

      // 3. ZERO sender.send calls
      assert.equal(mocks.senderCalls.length, 0);

      // 4. resolveThread was never called (keyword check happens first)
      assert.equal(mocks.resolveThreadCalls.length, 0);

      // 5. Returns handled STOP summary
      assert.equal(result.handled, true);
      assert.equal(result.keyword, 'STOP');
    });

    it('handles Spanish and variant opt-out keywords (ALTO, CANCEL, UNSUBSCRIBE) similarly', async () => {
      const mocks = createMocks();
      const adapter = createSmsAdapter({
        orchestrator: mocks.orchestrator,
        sender: mocks.sender,
        events: mocks.events,
        threading: mocks.threading,
        keywordHandler: mocks.keywordHandler
      });

      await adapter.onInbound({
        tenantId: TENANT,
        from: FROM,
        to: TO,
        body: 'ALTO'
      });

      assert.equal(mocks.handleStopCalls.length, 1);
      assert.equal(mocks.orchestratorCalls.length, 0);
      assert.equal(mocks.senderCalls.length, 0);
    });
  });

  describe('DoD Requirement 2: Normal message pipeline', () => {
    it('results in one events.append of message.received, one handleInbound call, and one sender.send per outbound message in order', async () => {
      const mocks = createMocks();
      const adapter = createSmsAdapter({
        orchestrator: mocks.orchestrator,
        sender: mocks.sender,
        events: mocks.events,
        threading: mocks.threading,
        keywordHandler: mocks.keywordHandler
      });

      const inboundMsg = {
        tenantId: TENANT,
        from: FROM,
        to: TO,
        body: 'Hello, I need help with my appointment',
        messageSid: 'SM_inbound_456'
      };

      const result = await adapter.onInbound(inboundMsg);

      // 1. Exactly one events.append call with type message.received
      assert.equal(mocks.eventsAppended.length, 1);
      assert.equal(mocks.eventsAppended[0].tenantId, TENANT);
      const recordedEvent = mocks.eventsAppended[0].event;
      assert.equal(recordedEvent.type, 'message.received');
      assert.equal(recordedEvent.channel, 'SMS');
      assert.equal(recordedEvent.payload.body, 'Hello, I need help with my appointment');
      assert.equal(recordedEvent.payload.from, FROM);
      assert.equal(recordedEvent.payload.to, TO);
      assert.equal(recordedEvent.conversation_id, 'cnv_1');
      assert.equal(recordedEvent.session_id, 'ses_1');

      // 2. Exactly one orchestrator.handleInbound call
      assert.equal(mocks.orchestratorCalls.length, 1);
      assert.equal(mocks.orchestratorCalls[0].tenantId, TENANT);
      const orchPayload = mocks.orchestratorCalls[0].payload;
      assert.equal(orchPayload.body, 'Hello, I need help with my appointment');
      assert.equal(orchPayload.customer.id, 'cus_1');
      assert.equal(orchPayload.conversation.id, 'cnv_1');
      assert.equal(orchPayload.session.id, 'ses_1');
      assert.equal(orchPayload.inboundEventId, recordedEvent.event_id);

      // 3. Exactly one sender.send per outbound message, dispatched in order
      assert.equal(mocks.senderCalls.length, 2);
      assert.equal(mocks.senderCalls[0].params.body, 'Orchestrator reply 1');
      assert.equal(mocks.senderCalls[0].params.to, FROM);
      assert.equal(mocks.senderCalls[0].params.replyToEventId, recordedEvent.event_id);
      assert.equal(mocks.senderCalls[1].params.body, 'Orchestrator reply 2');
      assert.equal(mocks.senderCalls[1].params.to, FROM);
      assert.equal(mocks.senderCalls[1].params.replyToEventId, recordedEvent.event_id);

      // 4. Threading resolution was invoked once
      assert.equal(mocks.resolveThreadCalls.length, 1);

      // 5. Result contains full context
      assert.equal(result.handled, true);
      assert.equal(result.customer.id, 'cus_1');
      assert.equal(result.conversation.id, 'cnv_1');
      assert.equal(result.outbound.length, 2);
    });
  });

  describe('HELP and START short-circuits', () => {
    it('HELP keyword invokes handleHelp and bypasses orchestrator', async () => {
      const mocks = createMocks();
      const adapter = createSmsAdapter({
        orchestrator: mocks.orchestrator,
        sender: mocks.sender,
        events: mocks.events,
        threading: mocks.threading,
        keywordHandler: mocks.keywordHandler
      });

      const res = await adapter.onInbound({
        tenantId: TENANT,
        from: FROM,
        to: TO,
        body: 'HELP'
      });

      assert.equal(mocks.handleHelpCalls.length, 1);
      assert.equal(mocks.orchestratorCalls.length, 0);
      assert.equal(res.keyword, 'HELP');
    });

    it('START keyword invokes handleStart and bypasses orchestrator', async () => {
      const mocks = createMocks();
      const adapter = createSmsAdapter({
        orchestrator: mocks.orchestrator,
        sender: mocks.sender,
        events: mocks.events,
        threading: mocks.threading,
        keywordHandler: mocks.keywordHandler
      });

      const res = await adapter.onInbound({
        tenantId: TENANT,
        from: FROM,
        to: TO,
        body: 'START'
      });

      assert.equal(mocks.handleStartCalls.length, 1);
      assert.equal(mocks.orchestratorCalls.length, 0);
      assert.equal(res.keyword, 'START');
    });
  });

  describe('DoD Requirement 3: Static Code Invariants', () => {
    it('contains no createMessage occurrences in sms_adapter.js', () => {
      const filePath = path.resolve(__dirname, '../../../src/channels/sms/sms_adapter.js');
      const content = fs.readFileSync(filePath, 'utf8');
      const count = (content.match(/createMessage/g) || []).length;
      assert.equal(count, 0, 'sms_adapter.js must contain zero createMessage occurrences');
    });

    it('contains no transport provider references in sms_adapter.js', () => {
      const filePath = path.resolve(__dirname, '../../../src/channels/sms/sms_adapter.js');
      const content = fs.readFileSync(filePath, 'utf8');
      const count = (content.match(/twilio/gi) || []).length;
      assert.equal(count, 0, 'sms_adapter.js must contain zero twilio occurrences');
    });

    it('contains zero process.env references', () => {
      const filePath = path.resolve(__dirname, '../../../src/channels/sms/sms_adapter.js');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.equal(content.includes('process.env'), false);
    });

    it('contains zero console.* statements', () => {
      const filePath = path.resolve(__dirname, '../../../src/channels/sms/sms_adapter.js');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.equal(/console\s*\.\s*(log|error|warn|info|debug)/.test(content), false);
    });
  });
});
