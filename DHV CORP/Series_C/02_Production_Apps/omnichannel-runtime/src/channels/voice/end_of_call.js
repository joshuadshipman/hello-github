'use strict';

/**
 * End-of-Call Workflow Execution (OMNI-VOX-033)
 *
 * Implements end-of-call processing for voice channels:
 * 1. Exactly-once execution per CallSid (idempotent).
 * 2. Runs post-call structured extraction from workflow definition and transcript events.
 * 3. Runs Guardian POST_CONVERSATION safety evaluation.
 * 4. Branching on Guardian outcome:
 *    - PASS or PASS_WITH_WARNING:
 *      * Executes workflow completion_actions through action executor.
 *      * Builds conversation summary.
 *      * Closes conversation with disposition (RESOLVED).
 *    - REPAIR_REQUIRED, HUMAN_REVIEW_REQUIRED, or BLOCKED:
 *      * Skips all completion actions.
 *      * Raises an escalation record and emits escalation.raised event.
 *      * Closes or escalates conversation with disposition (ESCALATED).
 * 5. Clean-room invariants: zero ambient environment access, zero terminal logging, deterministic randomness.
 */

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');
const { extractFinal } = require('../../agent/post_call_extraction');
const { OUTCOMES } = require('../../guardian/outcomes');

/**
 * Global or module-level idempotency cache for CallSids.
 */
const defaultProcessedCallSids = new Set();

/**
 * Generates an alphanumeric escalation identifier conforming to ^esc_[a-zA-Z0-9]+$.
 *
 * @param {object} [ids]
 * @returns {string}
 */
function mintEscalationId(ids) {
  if (ids && typeof ids.newId === 'function') {
    const raw = ids.newId('esc');
    return raw.replace(/-/g, '');
  }
  return `esc_${crypto.randomUUID().replace(/-/g, '')}`;
}

/**
 * Generates an event identifier conforming to ^evt_[a-zA-Z0-9_.-]+$.
 *
 * @param {object} [ids]
 * @returns {string}
 */
function mintEventId(ids) {
  if (ids && typeof ids.newId === 'function') {
    return ids.newId('evt');
  }
  return `evt_${crypto.randomUUID().replace(/-/g, '')}`;
}

/**
 * Constructs a readable conversation summary from extracted fields.
 *
 * @param {object} params
 * @param {string} params.conversationId
 * @param {string} params.disposition
 * @param {Record<string, any>} params.fields
 * @returns {string}
 */
function buildDefaultSummary({ conversationId, disposition, fields = {} }) {
  const parts = Object.entries(fields)
    .filter(([_, v]) => v && (v.value !== null && v.value !== undefined))
    .map(([k, v]) => `${k}: ${v.value}`);

  const details = parts.length > 0 ? parts.join(', ') : 'No structured fields extracted';
  return `Voice call ended for conversation ${conversationId}. Disposition: ${disposition}. Extracted details: [${details}].`;
}

/**
 * Maps Guardian outcome to standard escalation reason code and severity.
 *
 * @param {string} outcome
 * @returns {{ reasonCode: string, severity: string }}
 */
function mapGuardianOutcomeToEscalation(outcome) {
  switch (outcome) {
    case OUTCOMES.BLOCKED:
      return { reasonCode: 'GUARDIAN_BLOCKED', severity: 'CRITICAL' };
    case OUTCOMES.HUMAN_REVIEW_REQUIRED:
      return { reasonCode: 'HUMAN_REQUEST', severity: 'HIGH' };
    case OUTCOMES.REPAIR_REQUIRED:
      return { reasonCode: 'POLICY', severity: 'MEDIUM' };
    default:
      return { reasonCode: 'GUARDIAN_BLOCKED', severity: 'HIGH' };
  }
}

/**
 * Orchestrates end-of-call workflow execution for a given voice conversation.
 *
 * @param {string} tenantId - Tenant identifier
 * @param {string} conversationId - Conversation identifier
 * @param {object} [options={}] - Dependencies and execution parameters
 * @param {string} [options.callSid] - Unique Twilio CallSid for exactly-once idempotency
 * @param {object} [options.definition={}] - Workflow definition containing completion_actions
 * @param {Array<object>} [options.transcriptEvents=[]] - Ordered transcript events
 * @param {object} [options.state={}] - Workflow state
 * @param {object} [options.llm] - LlmPort instance for extraction
 * @param {object} [options.guardian] - Guardian engine instance with evaluate()
 * @param {object} [options.actionExecutor] - Action executor with execute()
 * @param {object} [options.conversations] - Conversation service with close()
 * @param {object} [options.repos] - Consolidated repositories map
 * @param {object} [options.events] - EventLog port
 * @param {Set<string>} [options.processedCallSids] - Custom idempotency cache
 * @param {object} [options.ids] - ID generator
 * @param {object} [options.clock] - Clock instance
 * @returns {Promise<object>} Execution result
 */
async function onCallEnded(tenantId, conversationId, options = {}) {
  if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'tenantId must be a non-empty string');
  }
  if (!conversationId || typeof conversationId !== 'string' || !conversationId.trim()) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'conversationId must be a non-empty string');
  }

  const callSid = options.callSid || options.providerSessionRef || options.CallSid;
  const processedSet = options.processedCallSids || defaultProcessedCallSids;

  // 1. Exactly-once per CallSid (idempotency)
  if (callSid) {
    if (processedSet.has(callSid)) {
      return {
        skipped: true,
        idempotent: true,
        callSid,
        tenantId,
        conversationId,
      };
    }
  }

  const definition = options.definition || options.workflow || {};
  const transcriptEvents = options.transcriptEvents || options.eventsList || [];
  const state = options.state || options.workflowState || {};
  const llm = options.llm;
  const guardian = options.guardian;
  const actionExecutor = options.actionExecutor || options.actions;
  const conversations = options.conversations || options.conversationService;
  const repos = options.repos || {};
  const events = options.events || options.eventLog || repos.events;
  const ids = options.ids;
  const clock = options.clock;

  const nowIso = clock && typeof clock.now === 'function'
    ? (clock.now() instanceof Date ? clock.now().toISOString() : new Date(clock.now()).toISOString())
    : new Date().toISOString();

  // 2. Run post-call structured extraction
  let extractionResult = { fields: {}, missing_required: [] };
  if (llm) {
    extractionResult = await extractFinal({
      llm,
      definition,
      transcriptEvents,
      state,
    });
  } else if (state.fields) {
    // If no LLM passed, use existing state fields
    extractionResult = {
      fields: { ...state.fields },
      missing_required: [],
    };
  }

  // 3. Run Guardian POST_CONVERSATION safety evaluation
  let guardianResult = { outcome: OUTCOMES.PASS, findings: [], blocked: false };
  if (guardian && typeof guardian.evaluate === 'function') {
    const guardianCtx = {
      tenantId,
      conversationId,
      callSid,
      fields: extractionResult.fields,
      missing_required: extractionResult.missing_required,
      state,
    };
    const guardianPayload = {
      fields: extractionResult.fields,
      missing_required: extractionResult.missing_required,
      transcriptEvents,
    };

    guardianResult = await guardian.evaluate('POST_CONVERSATION', guardianCtx, guardianPayload);
  }

  const outcome = guardianResult.outcome || OUTCOMES.PASS;
  const isPassing = outcome === OUTCOMES.PASS || outcome === OUTCOMES.PASS_WITH_WARNING;

  const executedActions = [];
  let escalationRecord = null;
  let disposition = 'RESOLVED';
  let summary = '';

  if (isPassing) {
    // 4A. PASS / PASS_WITH_WARNING branch:
    // Execute completion_actions through action executor
    const completionActions =
      definition.completion_actions ||
      definition.completionActions ||
      [];

    if (actionExecutor && typeof actionExecutor.execute === 'function') {
      for (const action of completionActions) {
        const actionParams = {
          conversationId,
          ...(typeof action === 'string' ? { name: action } : action),
        };
        const actionRes = await actionExecutor.execute(tenantId, actionParams);
        executedActions.push(actionRes);
      }
    }

    disposition = options.disposition || 'RESOLVED';
    summary = typeof options.summaryBuilder === 'function'
      ? options.summaryBuilder({ conversationId, disposition, fields: extractionResult.fields })
      : buildDefaultSummary({ conversationId, disposition, fields: extractionResult.fields });

    // Close conversation with disposition
    if (conversations && typeof conversations.close === 'function') {
      await conversations.close(tenantId, conversationId, disposition, summary);
    } else if (repos.conversations && typeof repos.conversations.put === 'function') {
      const existingConv = await repos.conversations.get(tenantId, conversationId);
      if (existingConv) {
        await repos.conversations.put(tenantId, {
          ...existingConv,
          status: 'CLOSED',
          disposition,
          summary,
          closed_at: nowIso,
        });
      }
    }
  } else {
    // 4B. REPAIR_REQUIRED / HUMAN_REVIEW_REQUIRED / BLOCKED branch:
    // Skip completion actions, raise an escalation
    const { reasonCode, severity } = mapGuardianOutcomeToEscalation(outcome);
    const escalationId = mintEscalationId(ids);

    escalationRecord = {
      escalation_id: escalationId,
      tenant_id: tenantId,
      conversation_id: conversationId,
      reason_code: reasonCode,
      severity,
      raised_at: nowIso,
      raised_by: {
        kind: 'SYSTEM',
        id: 'guardian_post_conversation',
      },
      metadata: {
        guardian_outcome: outcome,
        findings_count: guardianResult.findings?.length || 0,
        call_sid: callSid || null,
      },
    };

    // Store escalation document in repository
    const escalationsRepo = options.escalationRepo || repos.escalations;
    if (escalationsRepo && typeof escalationsRepo.put === 'function') {
      await escalationsRepo.put(tenantId, escalationRecord);
    }

    if (typeof options.onEscalation === 'function') {
      await options.onEscalation(tenantId, escalationRecord);
    }

    // Emit escalation.raised event
    if (events && typeof events.append === 'function') {
      const eventId = mintEventId(ids);
      const escalationEvent = {
        event_id: eventId,
        schema_version: 1,
        tenant_id: tenantId,
        conversation_id: conversationId,
        type: 'escalation.raised',
        recorded_at: nowIso,
        idempotency_key: `escalation:raised:${escalationId}`,
        payload: {
          escalation_id: escalationId,
          reason_code: reasonCode,
          severity,
        },
      };

      if (events.append.length >= 2) {
        await events.append(tenantId, escalationEvent);
      } else {
        await events.append(escalationEvent);
      }
    }

    disposition = 'ESCALATED';
    summary = `Conversation escalated due to Guardian outcome: ${outcome}.`;

    if (conversations && typeof conversations.close === 'function') {
      await conversations.close(tenantId, conversationId, disposition, summary);
    }
  }

  // Mark CallSid as processed for exactly-once idempotency
  if (callSid) {
    processedSet.add(callSid);
  }

  return {
    success: true,
    call_sid: callSid || null,
    guardian_outcome: outcome,
    disposition,
    summary,
    extracted_fields: extractionResult.fields,
    missing_required: extractionResult.missing_required,
    actions_executed: executedActions,
    escalation: escalationRecord,
  };
}

module.exports = {
  onCallEnded,
  buildDefaultSummary,
  mapGuardianOutcomeToEscalation,
  defaultProcessedCallSids,
};
