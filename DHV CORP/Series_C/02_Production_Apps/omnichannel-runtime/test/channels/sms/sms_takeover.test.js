'use strict';

/**
 * SMS Thread Human Takeover Tests (OMNI-SMS-022)
 *
 * DoD Verification:
 * 1. The new test file and the existing adapter tests pass with node --test.
 * 2. With ai_paused true, an inbound message is appended, enqueued once and causes zero orchestrator
 *    and zero sender.send calls; a second inbound message does not enqueue a second item.
 * 3. operatorSend produces exactly one sender.send call with actor { kind: 'AGENT_HUMAN', id: operatorId }.
 * 4. After release, the next inbound message reaches the orchestrator.
 * 5. Invariants:
 *    - grep -c "AGENT_HUMAN" sms_adapter.js >= 1
 *    - 0 process.env
 *    - 0 console.*
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { createSmsAdapter, THREAD_STATUS } = require('../../../src/channels/sms/sms_adapter');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

const TENANT = 'ten_takeover_test';
const FROM = '+15551112222';
const TO = '+15553334444';
const CONV_ID = 'cnv_takeover_100';
const OP_ID = 'usr_operator_99';

/**
 * Creates mock ports and tracking spies for takeover tests.
 */
function createMocks(options = {}) {
  const orchestratorCalls = [];
  const senderCalls = [];
  const eventsAppended = [];
  const handoffQueueCalls = [];

  let conversationState = {
    id: options.conversationId || CONV_ID,
    tenant_id: TENANT,
    ai_paused: options.ai_paused !== undefined ? options.ai_paused : false,
    status: options.status || (options.ai_paused ? THREAD_STATUS.HUMAN_CONTROLLED : THREAD_STATUS.OPEN)
  };

  const orchestrator = {
    orchestratorCalls,
    async handleInbound(tenantId, payload) {
      orchestratorCalls.push({ tenantId, payload });
      return {
        outbound: [
          {
            payload: {
              body: 'Automated AI Response',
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
        provider_message_ref: `SM_takeover_${senderCalls.length}`,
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
    async resolveThread(tenantId, params) {
      return {
        customer: { id: 'cus_takeover_1', phone: params.from },
        conversation: conversationState,
        session: { id: 'ses_takeover_1', channel: 'SMS' }
      };
    }
  };

  const handoffQueue = {
    handoffQueueCalls,
    async enqueue(tenantCtx, item) {
      handoffQueueCalls.push({ tenantCtx, item });
      return { id: `hnd_${handoffQueueCalls.length}`, status: 'WAITING' };
    }
  };

  const conversations = {
    async get(tenantId, id) {
      if (id === conversationState.id) return conversationState;
      return null;
    },
    async put(tenantId, updated) {
      conversationState = { ...updated };
      return conversationState;
    },
    async setAiPaused(tenantId, id, paused) {
      conversationState.ai_paused = paused;
      conversationState.status = paused ? THREAD_STATUS.HUMAN_CONTROLLED : THREAD_STATUS.OPEN;
      return conversationState;
    }
  };

  return {
    orchestrator,
    sender,
    events,
    threading,
    handoffQueue,
    conversations,
    orchestratorCalls,
    senderCalls,
    eventsAppended,
    handoffQueueCalls,
    getConversationState: () => conversationState,
    setConversationState: (s) => { conversationState = { ...conversationState, ...s }; }
  };
}

describe('SMS Thread Human Takeover (OMNI-SMS-022)', () => {
  describe('DoD Requirement 1 & 2: ai_paused suppress and handoff queuing', () => {
    it('appends inbound event, enqueues to handoff queue ONCE, and produces zero orchestrator and zero sender calls when ai_paused is true', async () => {
      const mocks = createMocks({ ai_paused: true });
      const adapter = createSmsAdapter({
        orchestrator: mocks.orchestrator,
        sender: mocks.sender,
        events: mocks.events,
        threading: mocks.threading,
        handoffQueue: mocks.handoffQueue,
        conversations: mocks.conversations
      });

      const inbound1 = {
        tenantId: TENANT,
        from: FROM,
        to: TO,
        body: 'First message during human takeover',
        messageSid: 'SM_inbound_001'
      };

      const result1 = await adapter.onInbound(inbound1);

      // 1. Result indicates handled and paused
      assert.equal(result1.handled, true);
      assert.equal(result1.ai_paused, true);
      assert.deepEqual(result1.outbound, []);

      // 2. Event is appended to the event log
      assert.equal(mocks.eventsAppended.length, 1);
      assert.equal(mocks.eventsAppended[0].event.type, 'message.received');
      assert.equal(mocks.eventsAppended[0].event.payload.body, 'First message during human takeover');
      assert.equal(mocks.eventsAppended[0].event.conversation_id, CONV_ID);

      // 3. Enqueued once to the handoff queue
      assert.equal(mocks.handoffQueueCalls.length, 1);
      const enqueued = mocks.handoffQueueCalls[0].item || mocks.handoffQueueCalls[0].tenantCtx;
      assert.equal(enqueued.conversationId, CONV_ID);
      assert.equal(enqueued.type, 'HANDOFF');

      // 4. ZERO orchestrator calls
      assert.equal(mocks.orchestratorCalls.length, 0);

      // 5. ZERO sender.send calls
      assert.equal(mocks.senderCalls.length, 0);

      // -----------------------------------------------------------------------
      // Second message on same paused thread
      // -----------------------------------------------------------------------
      const inbound2 = {
        tenantId: TENANT,
        from: FROM,
        to: TO,
        body: 'Second message during human takeover',
        messageSid: 'SM_inbound_002'
      };

      const result2 = await adapter.onInbound(inbound2);

      // 6. Result indicates handled and paused
      assert.equal(result2.handled, true);
      assert.equal(result2.ai_paused, true);

      // 7. Event is appended (both inbound messages are recorded)
      assert.equal(mocks.eventsAppended.length, 2);
      assert.equal(mocks.eventsAppended[1].event.payload.body, 'Second message during human takeover');

      // 8. Handoff queue was NOT called a second time (queue count remains 1)
      assert.equal(mocks.handoffQueueCalls.length, 1);

      // 9. Still ZERO orchestrator calls and ZERO sender.send calls
      assert.equal(mocks.orchestratorCalls.length, 0);
      assert.equal(mocks.senderCalls.length, 0);
    });

    it('suppresses AI turn when thread status is HUMAN_CONTROLLED even if ai_paused boolean is omitted', async () => {
      const mocks = createMocks({ status: THREAD_STATUS.HUMAN_CONTROLLED });
      const adapter = createSmsAdapter({
        orchestrator: mocks.orchestrator,
        sender: mocks.sender,
        events: mocks.events,
        threading: mocks.threading,
        handoffQueue: mocks.handoffQueue,
        conversations: mocks.conversations
      });

      const result = await adapter.onInbound({
        tenantId: TENANT,
        from: FROM,
        to: TO,
        body: 'Supervisor attention needed'
      });

      assert.equal(result.handled, true);
      assert.equal(result.ai_paused, true);
      assert.equal(mocks.orchestratorCalls.length, 0);
      assert.equal(mocks.senderCalls.length, 0);
      assert.equal(mocks.handoffQueueCalls.length, 1);
    });

    it('supports takeover method invocation directly on adapter', async () => {
      const mocks = createMocks({ ai_paused: false });
      const adapter = createSmsAdapter({
        orchestrator: mocks.orchestrator,
        sender: mocks.sender,
        events: mocks.events,
        threading: mocks.threading,
        handoffQueue: mocks.handoffQueue,
        conversations: mocks.conversations
      });

      const takeoverRes = await adapter.takeover(TENANT, CONV_ID, OP_ID);
      assert.equal(takeoverRes.ok, true);
      assert.equal(takeoverRes.ai_paused, true);
      assert.equal(takeoverRes.status, THREAD_STATUS.HUMAN_CONTROLLED);

      // Inbound message now gets paused
      await adapter.onInbound({
        tenantId: TENANT,
        from: FROM,
        to: TO,
        body: 'Message after explicit takeover'
      });

      assert.equal(mocks.orchestratorCalls.length, 0);
      assert.equal(mocks.senderCalls.length, 0);
      assert.equal(mocks.handoffQueueCalls.length, 1);
    });
  });

  describe('DoD Requirement 3: operatorSend human dispatch', () => {
    it('produces exactly one sender.send call with actor { kind: "AGENT_HUMAN", id: operatorId }', async () => {
      const mocks = createMocks({ ai_paused: true });
      const adapter = createSmsAdapter({
        orchestrator: mocks.orchestrator,
        sender: mocks.sender,
        events: mocks.events,
        threading: mocks.threading,
        handoffQueue: mocks.handoffQueue,
        conversations: mocks.conversations
      });

      // Primer inbound to register conversation context
      await adapter.onInbound({
        tenantId: TENANT,
        from: FROM,
        to: TO,
        body: 'Customer question'
      });

      // Operator sends manual response
      const operatorMessage = 'Hello, this is supervisor John. I am reviewing your account.';
      const receipt = await adapter.operatorSend(TENANT, CONV_ID, operatorMessage, OP_ID);

      // 1. Exactly one sender.send call
      assert.equal(mocks.senderCalls.length, 1);
      const call = mocks.senderCalls[0];
      assert.equal(call.tenantId, TENANT);

      // 2. Actor strictly matches { kind: 'AGENT_HUMAN', id: operatorId }
      assert.deepEqual(call.params.actor, {
        kind: 'AGENT_HUMAN',
        id: OP_ID
      });

      // 3. Sent to the customer's phone number
      assert.equal(call.params.to, FROM);
      assert.equal(call.params.from, TO);
      assert.equal(call.params.body, operatorMessage);
      assert.equal(call.params.conversationId, CONV_ID);

      // 4. Outbound event is recorded in the event log with AGENT_HUMAN actor
      const sentEvents = mocks.eventsAppended.filter((e) => e.event.type === 'message.sent');
      assert.equal(sentEvents.length, 1);
      assert.deepEqual(sentEvents[0].event.actor, {
        kind: 'AGENT_HUMAN',
        id: OP_ID
      });
      assert.equal(sentEvents[0].event.payload.body, operatorMessage);

      // 5. Returns provider receipt
      assert.ok(receipt);
      assert.ok(receipt.provider_message_ref);
    });

    it('rejects operatorSend with invalid or missing arguments', async () => {
      const mocks = createMocks();
      const adapter = createSmsAdapter({
        sender: mocks.sender,
        events: mocks.events
      });

      await assert.rejects(
        () => adapter.operatorSend('', CONV_ID, 'msg', OP_ID),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );

      await assert.rejects(
        () => adapter.operatorSend(TENANT, '', 'msg', OP_ID),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );

      await assert.rejects(
        () => adapter.operatorSend(TENANT, CONV_ID, '   ', OP_ID),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );

      await assert.rejects(
        () => adapter.operatorSend(TENANT, CONV_ID, 'msg', ''),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });
  });

  describe('DoD Requirement 4: release resumes the AI turn orchestrator', () => {
    it('resumes AI processing so the next inbound message reaches the orchestrator', async () => {
      const mocks = createMocks({ ai_paused: true });
      const adapter = createSmsAdapter({
        orchestrator: mocks.orchestrator,
        sender: mocks.sender,
        events: mocks.events,
        threading: mocks.threading,
        handoffQueue: mocks.handoffQueue,
        conversations: mocks.conversations
      });

      // 1. While paused, message does not reach orchestrator
      await adapter.onInbound({
        tenantId: TENANT,
        from: FROM,
        to: TO,
        body: 'Message while paused'
      });
      assert.equal(mocks.orchestratorCalls.length, 0);
      assert.equal(mocks.senderCalls.length, 0);

      // 2. Operator releases conversation
      const releaseRes = await adapter.release(TENANT, CONV_ID);
      assert.equal(releaseRes.ok, true);
      assert.equal(releaseRes.ai_paused, false);
      assert.equal(releaseRes.status, THREAD_STATUS.OPEN);

      // Update mock conversation state to reflect release in persistence
      mocks.setConversationState({ ai_paused: false, status: THREAD_STATUS.OPEN });

      // 3. Next inbound message reaches orchestrator and triggers automated response
      const postReleaseResult = await adapter.onInbound({
        tenantId: TENANT,
        from: FROM,
        to: TO,
        body: 'Message after release'
      });

      assert.equal(postReleaseResult.handled, true);
      assert.equal(mocks.orchestratorCalls.length, 1);
      assert.equal(mocks.orchestratorCalls[0].payload.body, 'Message after release');
      assert.equal(mocks.senderCalls.length, 1);
      assert.equal(mocks.senderCalls[0].params.body, 'Automated AI Response');
    });
  });

  describe('DoD Requirement 5: Static Code & Clean-Room Invariants', () => {
    it('verifies grep -c "AGENT_HUMAN" sms_adapter.js is at least 1', () => {
      const filePath = path.resolve(__dirname, '../../../src/channels/sms/sms_adapter.js');
      const content = fs.readFileSync(filePath, 'utf8');
      const matches = content.match(/AGENT_HUMAN/g) || [];
      assert.ok(
        matches.length >= 1,
        `Expected AGENT_HUMAN occurrences >= 1, got ${matches.length}`
      );
    });

    it('verifies zero process.env references in sms_adapter.js', () => {
      const filePath = path.resolve(__dirname, '../../../src/channels/sms/sms_adapter.js');
      const content = fs.readFileSync(filePath, 'utf8');
      const matches = content.match(/process\.env/g) || [];
      assert.equal(
        matches.length,
        0,
        `Found ${matches.length} process.env references in sms_adapter.js`
      );
    });

    it('verifies zero console.* statements in sms_adapter.js', () => {
      const filePath = path.resolve(__dirname, '../../../src/channels/sms/sms_adapter.js');
      const content = fs.readFileSync(filePath, 'utf8');
      const matches = content.match(/console\.(log|warn|error|info|debug)/g) || [];
      assert.equal(
        matches.length,
        0,
        `Found ${matches.length} console.* references in sms_adapter.js`
      );
    });

    it('verifies zero createMessage occurrences in sms_adapter.js', () => {
      const filePath = path.resolve(__dirname, '../../../src/channels/sms/sms_adapter.js');
      const content = fs.readFileSync(filePath, 'utf8');
      const matches = content.match(/createMessage/g) || [];
      assert.equal(
        matches.length,
        0,
        `Found ${matches.length} createMessage references in sms_adapter.js`
      );
    });
  });
});
