'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { createOrchestrator } = require('../../src/agent/turn_orchestrator');
const { createMemoryRepos } = require('../../src/persistence/memory');
const { createConversationService } = require('../../src/conversation/conversation_service');
const { createWorkflowEngine } = require('../../src/workflow/engine');
const { fixedClock } = require('../../src/contracts/clock');

test('Channel-Agnostic Turn Orchestrator (OMNI-FND-041)', async (suite) => {
  await suite.test('Module structure and zero channel-specific code invariant', () => {
    const modPath = path.resolve(__dirname, '../../src/agent/turn_orchestrator.js');
    const content = fs.readFileSync(modPath, 'utf8');

    // Invariant 1: Zero process.env
    assert.equal(
      content.match(/process\.env/g),
      null,
      'turn_orchestrator.js must contain zero process.env occurrences'
    );

    // Invariant 2: Zero channel-specific strings (VOICE, SMS, CHAT, EMAIL, twilio)
    const channelMatches = content.match(/VOICE|SMS|CHAT|EMAIL|twilio/i);
    assert.equal(
      channelMatches,
      null,
      'turn_orchestrator.js must contain strictly zero channel-specific identifiers'
    );

    assert.equal(typeof createOrchestrator, 'function');
  });

  await suite.test(
    'DoD: Inbound turn sequence - extraction, step advance, and message.sent causation linking',
    async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-02T10:00:00.000Z');
      const convService = createConversationService({ repos, clock });
      const workflowEngine = createWorkflowEngine({ clock });

      const tenantId = 'ten_skyline';
      const conv = await convService.open(tenantId, {
        customerId: 'cus_client_1',
        locale: 'en'
      });

      const workflowDefinition = {
        workflow_id: 'wf_intake',
        initial_step: 'step_name',
        steps: {
          step_name: {
            name: 'step_name',
            prompt_key: 'prompt_ask_name',
            prompt: 'Please tell me your full name.',
            fields: [{ name: 'full_name', required: true }],
            default_next: 'step_issue'
          },
          step_issue: {
            name: 'step_issue',
            prompt_key: 'prompt_ask_issue',
            prompt: 'What issue are you experiencing today?',
            fields: [{ name: 'issue_desc', required: true }],
            default_next: 'step_done'
          },
          step_done: {
            name: 'step_done',
            prompt: 'Thank you, your issue is logged.',
            complete: true
          }
        }
      };

      const mockLlm = {
        async generate({ prompt, context, step }) {
          return `AI: ${prompt}`;
        }
      };

      const orchestrator = createOrchestrator({
        events: repos.events,
        conversations: convService,
        workflowEngine,
        workflowDefinition,
        llm: mockLlm,
        clock
      });

      // Inbound event carrying extracted field
      const inboundEvent = {
        event_id: 'evt_inbound_001',
        correlation_id: 'cor_req_999',
        conversation_id: conv.conversation_id,
        channel: 'GENERIC_INBOUND',
        payload: {
          body: 'My name is Morgan Reed.',
          extracted_fields: { full_name: 'Morgan Reed' }
        }
      };

      const result = await orchestrator.handleInbound(tenantId, inboundEvent);

      // Verify outbound messages
      assert.equal(result.outbound.length, 1);
      const sentEvent = result.outbound[0];

      assert.equal(sentEvent.type, 'message.sent');
      assert.equal(sentEvent.conversation_id, conv.conversation_id);
      assert.equal(sentEvent.causation_id, 'evt_inbound_001', 'causation_id must match inbound event_id');
      assert.equal(sentEvent.correlation_id, 'cor_req_999', 'correlation_id must match inbound correlation_id');
      assert.equal(sentEvent.channel, 'GENERIC_INBOUND');
      assert.ok(sentEvent.payload.message_id.startsWith('msg_'));
      assert.equal(sentEvent.payload.body, 'AI: What issue are you experiencing today?');

      // Verify workflow state progressed to step_issue
      assert.ok(result.state);
      assert.equal(result.state.current_step, 'step_issue');
      assert.equal(result.state.fields.full_name.value, 'Morgan Reed');
      assert.equal(result.state.fields.full_name.source_event_id, 'evt_inbound_001');

      // Verify event was appended to EventLog repository
      const logged = await repos.events.listByConversation(tenantId, conv.conversation_id);
      assert.ok(logged.some((e) => e.event_id === sentEvent.event_id));
    }
  );

  await suite.test(
    'DoD: ai_paused flag halts turn execution and returns empty outbound',
    async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-02T10:00:00.000Z');
      const convService = createConversationService({ repos, clock });

      const tenantId = 'ten_paused_test';
      const conv = await convService.open(tenantId, {
        customerId: 'cus_paused_user'
      });

      // Pause AI on conversation
      await convService.setAiPaused(tenantId, conv.conversation_id, true);

      let llmCalled = false;
      const mockLlm = {
        async generate() {
          llmCalled = true;
          return 'Should not be called';
        }
      };

      const orchestrator = createOrchestrator({
        events: repos.events,
        conversations: convService,
        workflowDefinition: { initial_step: 's1', steps: { s1: {} } },
        llm: mockLlm,
        clock
      });

      const result = await orchestrator.handleInbound(tenantId, {
        event_id: 'evt_paused_turn',
        conversation_id: conv.conversation_id,
        payload: { body: 'Hello?' }
      });

      assert.equal(result.outbound.length, 0);
      assert.equal(result.state, null);
      assert.equal(llmCalled, false, 'LLM must not be called when ai_paused is true');
    }
  );

  await suite.test(
    'DoD: Deterministic fallback on LLM failure utilizing locale from prompt registry',
    async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-02T10:00:00.000Z');
      const convService = createConversationService({ repos, clock });

      const tenantId = 'ten_fallback_test';

      // Conversation in Spanish
      const convEs = await convService.open(tenantId, {
        customerId: 'cus_es_01',
        locale: 'es'
      });

      const mockPromptRegistry = {
        latestPublished(promptKey, locale) {
          if (promptKey === 'step_address' && locale === 'es') {
            return {
              text: '¿Cuál es su dirección actual?',
              fallback_text: 'Por favor proporcione su dirección.'
            };
          }
          return null;
        }
      };

      // Faulty LLM that always throws
      const failingLlm = {
        async generate() {
          throw new Error('LLM connection timed out (503)');
        }
      };

      const workflowDefinition = {
        workflow_id: 'wf_address',
        initial_step: 'step_address',
        steps: {
          step_address: {
            name: 'step_address',
            prompt_key: 'step_address',
            fields: [{ name: 'address', required: true }]
          }
        }
      };

      const orchestrator = createOrchestrator({
        events: repos.events,
        conversations: convService,
        workflowDefinition,
        prompts: mockPromptRegistry,
        llm: failingLlm,
        clock
      });

      const result = await orchestrator.handleInbound(tenantId, {
        event_id: 'evt_spanish_inbound',
        conversation_id: convEs.conversation_id,
        payload: { body: 'Hola' }
      });

      assert.equal(result.outbound.length, 1);
      assert.equal(
        result.outbound[0].payload.body,
        'Por favor proporcione su dirección.',
        'Must use prompt registry deterministic fallback in matching locale'
      );
    }
  );

  await suite.test(
    'DoD: Per-conversation mutex lock guarantees strictly serialized FIFO turn order',
    async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-02T10:00:00.000Z');
      const convService = createConversationService({ repos, clock });

      const tenantId = 'ten_mutex_test';
      const conv = await convService.open(tenantId, {
        customerId: 'cus_concurrency_01'
      });

      const executionOrder = [];
      const mockLlm = {
        async generate({ step }) {
          // Add artificial delay to verify serialization
          await new Promise((resolve) => setTimeout(resolve, 30));
          return 'Response';
        }
      };

      const workflowDefinition = {
        workflow_id: 'wf_order',
        initial_step: 's1',
        steps: {
          s1: { name: 's1', fields: [] }
        }
      };

      const orchestrator = createOrchestrator({
        events: repos.events,
        conversations: convService,
        workflowDefinition,
        llm: mockLlm,
        clock,
        hooks: {
          async onTurnStart(tId, cId, evt) {
            executionOrder.push(`start:${evt.event_id}`);
          },
          async onTurnComplete(tId, cId, out, st) {
            executionOrder.push(`end:${out[0].causation_id}`);
          }
        }
      });

      // Dispatch 3 turns simultaneously
      const p1 = orchestrator.handleInbound(tenantId, {
        event_id: 'turn_1',
        conversation_id: conv.conversation_id,
        payload: { body: 'First' }
      });
      const p2 = orchestrator.handleInbound(tenantId, {
        event_id: 'turn_2',
        conversation_id: conv.conversation_id,
        payload: { body: 'Second' }
      });
      const p3 = orchestrator.handleInbound(tenantId, {
        event_id: 'turn_3',
        conversation_id: conv.conversation_id,
        payload: { body: 'Third' }
      });

      await Promise.all([p1, p2, p3]);

      // Serial order must guarantee each turn finishes before the next begins
      assert.deepEqual(executionOrder, [
        'start:turn_1',
        'end:turn_1',
        'start:turn_2',
        'end:turn_2',
        'start:turn_3',
        'end:turn_3'
      ]);
    }
  );
});
