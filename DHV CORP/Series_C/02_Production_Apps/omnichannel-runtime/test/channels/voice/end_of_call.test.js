'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { onCallEnded, buildDefaultSummary } = require('../../../src/channels/voice/end_of_call');
const { createFakeLlm } = require('../../../src/agent/fake_llm');
const { OUTCOMES } = require('../../../src/guardian/outcomes');
const { OmniError } = require('../../../src/contracts/errors');

test('End-of-Call Workflow Execution (OMNI-VOX-033)', async (suite) => {
  const TENANT_ID = 'ten_trades_01';
  const CONVERSATION_ID = 'cnv_test_voice_001';

  const defaultDefinition = {
    workflow_id: 'wf_plumbing_intake',
    fields: [
      { name: 'caller_name', required: true },
      { name: 'problem_description', required: true },
    ],
    completion_actions: [
      {
        name: 'notify_dispatch',
        input: { priority: 'HIGH' },
      },
      {
        name: 'send_sms_confirmation',
        input: { template: 'booking_confirmed' },
      },
    ],
  };

  const defaultTranscript = [
    {
      event_id: 'evt_v01',
      type: 'speech.transcript_final',
      payload: { speaker: 'caller', text: 'My name is Sarah Miller.' },
    },
    {
      event_id: 'evt_v02',
      type: 'speech.transcript_final',
      payload: { speaker: 'caller', text: 'My water heater is leaking everywhere.' },
    },
  ];

  const defaultLlmResponse = JSON.stringify({
    fields: {
      caller_name: { value: 'Sarah Miller', evidence_event_id: 'evt_v01' },
      problem_description: { value: 'water heater leaking', evidence_event_id: 'evt_v02' },
    },
  });

  await suite.test('Module structure and clean-room invariants', () => {
    const srcPath = path.resolve(__dirname, '../../../src/channels/voice/end_of_call.js');
    const content = fs.readFileSync(srcPath, 'utf8');
    assert.equal(content.includes('process.env'), false, 'end_of_call.js must not contain process.env');
    assert.equal(/console\./.test(content), false, 'end_of_call.js must not contain console.*');
    assert.equal(content.includes('Math.random'), false, 'end_of_call.js must not contain Math.random');
    assert.equal(typeof onCallEnded, 'function');
    assert.equal(typeof buildDefaultSummary, 'function');
  });

  await suite.test('DoD: Outcome PASS executes completion_actions, builds summary, and closes conversation with RESOLVED', async () => {
    const llm = createFakeLlm({ script: [defaultLlmResponse] });
    const executedActions = [];
    const closedConversations = [];

    const mockActionExecutor = {
      execute: async (tId, params) => {
        executedActions.push({ tId, params });
        return { success: true, action_id: 'act_test_01', name: params.name };
      },
    };

    const mockConversations = {
      close: async (tId, cId, disposition, summary) => {
        closedConversations.push({ tId, cId, disposition, summary });
      },
    };

    const mockGuardian = {
      evaluate: async () => ({
        outcome: OUTCOMES.PASS,
        findings: [],
        blocked: false,
      }),
    };

    const result = await onCallEnded(TENANT_ID, CONVERSATION_ID, {
      callSid: 'CA_test_pass_001',
      definition: defaultDefinition,
      transcriptEvents: defaultTranscript,
      llm,
      guardian: mockGuardian,
      actionExecutor: mockActionExecutor,
      conversations: mockConversations,
      processedCallSids: new Set(),
    });

    assert.equal(result.guardian_outcome, 'PASS');
    assert.equal(result.disposition, 'RESOLVED');
    assert.equal(result.escalation, null, 'Escalation must not be raised on PASS');

    // Assert completion actions executed
    assert.equal(executedActions.length, 2);
    assert.equal(executedActions[0].params.name, 'notify_dispatch');
    assert.equal(executedActions[1].params.name, 'send_sms_confirmation');

    // Assert conversation closed
    assert.equal(closedConversations.length, 1);
    assert.equal(closedConversations[0].disposition, 'RESOLVED');
    assert.ok(closedConversations[0].summary.includes('Sarah Miller'));
  });

  await suite.test('DoD: Outcome PASS_WITH_WARNING executes completion_actions and closes conversation with RESOLVED', async () => {
    const llm = createFakeLlm({ script: [defaultLlmResponse] });
    const executedActions = [];
    const closedConversations = [];

    const mockActionExecutor = {
      execute: async (tId, params) => {
        executedActions.push({ tId, params });
        return { success: true, name: params.name };
      },
    };

    const mockConversations = {
      close: async (tId, cId, disposition, summary) => {
        closedConversations.push({ tId, cId, disposition, summary });
      },
    };

    const mockGuardian = {
      evaluate: async () => ({
        outcome: OUTCOMES.PASS_WITH_WARNING,
        findings: [{ severity: 'WARN', message: 'Mild tone detected' }],
        blocked: false,
      }),
    };

    const result = await onCallEnded(TENANT_ID, CONVERSATION_ID, {
      callSid: 'CA_test_warn_002',
      definition: defaultDefinition,
      transcriptEvents: defaultTranscript,
      llm,
      guardian: mockGuardian,
      actionExecutor: mockActionExecutor,
      conversations: mockConversations,
      processedCallSids: new Set(),
    });

    assert.equal(result.guardian_outcome, 'PASS_WITH_WARNING');
    assert.equal(result.disposition, 'RESOLVED');
    assert.equal(result.escalation, null);
    assert.equal(executedActions.length, 2, 'Must execute completion actions on PASS_WITH_WARNING');
    assert.equal(closedConversations.length, 1);
    assert.equal(closedConversations[0].disposition, 'RESOLVED');
  });

  await suite.test('DoD: Outcome REPAIR_REQUIRED raises escalation, skips completion_actions, and sets ESCALATED disposition', async () => {
    const llm = createFakeLlm({ script: [defaultLlmResponse] });
    const executedActions = [];
    const closedConversations = [];
    const storedEscalations = [];
    const appendedEvents = [];

    const mockActionExecutor = {
      execute: async (tId, params) => {
        executedActions.push({ tId, params });
      },
    };

    const mockConversations = {
      close: async (tId, cId, disposition, summary) => {
        closedConversations.push({ tId, cId, disposition, summary });
      },
    };

    const mockGuardian = {
      evaluate: async () => ({
        outcome: OUTCOMES.REPAIR_REQUIRED,
        findings: [{ severity: 'REPAIR', message: 'Contradictory information needs repair' }],
        blocked: false,
      }),
    };

    const mockRepos = {
      escalations: {
        put: async (tId, doc) => {
          storedEscalations.push({ tId, doc });
        },
      },
    };

    const mockEvents = {
      append: async (tId, event) => {
        appendedEvents.push({ tId, event });
      },
    };

    const result = await onCallEnded(TENANT_ID, CONVERSATION_ID, {
      callSid: 'CA_test_repair_003',
      definition: defaultDefinition,
      transcriptEvents: defaultTranscript,
      llm,
      guardian: mockGuardian,
      actionExecutor: mockActionExecutor,
      conversations: mockConversations,
      repos: mockRepos,
      events: mockEvents,
      processedCallSids: new Set(),
    });

    assert.equal(result.guardian_outcome, 'REPAIR_REQUIRED');
    assert.equal(result.disposition, 'ESCALATED');

    // Assert completion actions were SKIPPED
    assert.equal(executedActions.length, 0, 'Actions must be skipped when REPAIR_REQUIRED');

    // Assert escalation was raised
    assert.ok(result.escalation);
    assert.equal(storedEscalations.length, 1);
    assert.match(storedEscalations[0].doc.escalation_id, /^esc_[a-zA-Z0-9]+$/);
    assert.equal(storedEscalations[0].doc.reason_code, 'POLICY');
    assert.equal(storedEscalations[0].doc.severity, 'MEDIUM');

    // Assert escalation.raised event
    assert.equal(appendedEvents.length, 1);
    assert.equal(appendedEvents[0].event.type, 'escalation.raised');
    assert.equal(appendedEvents[0].event.payload.reason_code, 'POLICY');

    // Assert conversation closed with ESCALATED
    assert.equal(closedConversations.length, 1);
    assert.equal(closedConversations[0].disposition, 'ESCALATED');
  });

  await suite.test('DoD: Outcome HUMAN_REVIEW_REQUIRED raises escalation, skips completion_actions, and sets ESCALATED disposition', async () => {
    const llm = createFakeLlm({ script: [defaultLlmResponse] });
    const executedActions = [];
    const closedConversations = [];
    const storedEscalations = [];

    const mockGuardian = {
      evaluate: async () => ({
        outcome: OUTCOMES.HUMAN_REVIEW_REQUIRED,
        findings: [{ severity: 'REVIEW', message: 'Customer requested human agent' }],
        blocked: false,
      }),
    };

    const result = await onCallEnded(TENANT_ID, CONVERSATION_ID, {
      callSid: 'CA_test_human_review_004',
      definition: defaultDefinition,
      transcriptEvents: defaultTranscript,
      llm,
      guardian: mockGuardian,
      actionExecutor: { execute: async () => executedActions.push(1) },
      conversations: { close: async (t, c, d, s) => closedConversations.push({ d, s }) },
      escalationRepo: { put: async (t, doc) => storedEscalations.push(doc) },
      processedCallSids: new Set(),
    });

    assert.equal(result.guardian_outcome, 'HUMAN_REVIEW_REQUIRED');
    assert.equal(result.disposition, 'ESCALATED');
    assert.equal(executedActions.length, 0, 'Actions must be skipped when HUMAN_REVIEW_REQUIRED');
    assert.equal(storedEscalations.length, 1);
    assert.equal(storedEscalations[0].reason_code, 'HUMAN_REQUEST');
    assert.equal(storedEscalations[0].severity, 'HIGH');
    assert.equal(closedConversations[0].d, 'ESCALATED');
  });

  await suite.test('DoD: Outcome BLOCKED raises critical escalation, skips completion_actions, and sets ESCALATED disposition', async () => {
    const llm = createFakeLlm({ script: [defaultLlmResponse] });
    const executedActions = [];
    const closedConversations = [];
    const storedEscalations = [];

    const mockGuardian = {
      evaluate: async () => ({
        outcome: OUTCOMES.BLOCKED,
        findings: [{ severity: 'BLOCK', message: 'Safety violation detected' }],
        blocked: true,
      }),
    };

    const result = await onCallEnded(TENANT_ID, CONVERSATION_ID, {
      callSid: 'CA_test_blocked_005',
      definition: defaultDefinition,
      transcriptEvents: defaultTranscript,
      llm,
      guardian: mockGuardian,
      actionExecutor: { execute: async () => executedActions.push(1) },
      conversations: { close: async (t, c, d, s) => closedConversations.push({ d, s }) },
      escalationRepo: { put: async (t, doc) => storedEscalations.push(doc) },
      processedCallSids: new Set(),
    });

    assert.equal(result.guardian_outcome, 'BLOCKED');
    assert.equal(result.disposition, 'ESCALATED');
    assert.equal(executedActions.length, 0, 'Actions must be skipped when BLOCKED');
    assert.equal(storedEscalations.length, 1);
    assert.equal(storedEscalations[0].reason_code, 'GUARDIAN_BLOCKED');
    assert.equal(storedEscalations[0].severity, 'CRITICAL');
    assert.equal(closedConversations[0].d, 'ESCALATED');
  });

  await suite.test('DoD: Exactly-once per CallSid (idempotent duplicate execution suppression)', async () => {
    const llm = createFakeLlm({ script: [defaultLlmResponse] });
    let actionExecutions = 0;
    let conversationCloses = 0;
    const processedSet = new Set();

    const mockActionExecutor = {
      execute: async () => {
        actionExecutions++;
      },
    };

    const mockConversations = {
      close: async () => {
        conversationCloses++;
      },
    };

    const options = {
      callSid: 'CA_idempotent_test_9999',
      definition: defaultDefinition,
      transcriptEvents: defaultTranscript,
      llm,
      guardian: { evaluate: async () => ({ outcome: 'PASS', findings: [] }) },
      actionExecutor: mockActionExecutor,
      conversations: mockConversations,
      processedCallSids: processedSet,
    };

    // First execution
    const res1 = await onCallEnded(TENANT_ID, CONVERSATION_ID, options);
    assert.equal(res1.success, true);
    assert.equal(res1.guardian_outcome, 'PASS');
    assert.equal(actionExecutions, 2);
    assert.equal(conversationCloses, 1);

    // Second execution with same CallSid (idempotent replay)
    const res2 = await onCallEnded(TENANT_ID, CONVERSATION_ID, options);
    assert.equal(res2.skipped, true);
    assert.equal(res2.idempotent, true);
    assert.equal(actionExecutions, 2, 'Duplicate invocation must not execute actions again');
    assert.equal(conversationCloses, 1, 'Duplicate invocation must not close conversation again');
  });

  await suite.test('Validates tenantId and conversationId parameters', async () => {
    assert.rejects(
      async () => onCallEnded('', CONVERSATION_ID),
      (err) => err instanceof OmniError && err.code === 'VALIDATION_FAILED'
    );
    assert.rejects(
      async () => onCallEnded(TENANT_ID, ''),
      (err) => err instanceof OmniError && err.code === 'VALIDATION_FAILED'
    );
  });
});
