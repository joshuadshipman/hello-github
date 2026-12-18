'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { systemClock } = require('../contracts/clock');
const { createWorkflowEngine } = require('../workflow/engine');

/**
 * Deep-clones an object or value to prevent reference leakage.
 * @template T
 * @param {T} val
 * @returns {T}
 */
function clone(val) {
  if (val === undefined || val === null) return val;
  if (typeof structuredClone === 'function') {
    return structuredClone(val);
  }
  return JSON.parse(JSON.stringify(val));
}

/**
 * Recursively deep-freezes an object.
 * @template T
 * @param {T} obj
 * @returns {T}
 */
function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  Object.freeze(obj);
  for (const key of Object.getOwnPropertyNames(obj)) {
    const val = obj[key];
    if (val !== null && typeof val === 'object' && !Object.isFrozen(val)) {
      deepFreeze(val);
    }
  }
  return obj;
}

/**
 * Validates non-empty string.
 * @param {any} val
 * @param {string} fieldName
 */
function assertNonEmptyString(val, fieldName) {
  if (typeof val !== 'string' || val.trim() === '') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `${fieldName} must be a non-empty string, got: ${typeof val === 'string' ? 'empty string' : typeof val}`
    );
  }
}

/**
 * Generates an identifier with a prefix.
 * @param {string} prefix
 * @param {Object} [ids]
 * @returns {string}
 */
function generateId(prefix, ids) {
  if (ids && typeof ids.newId === 'function') {
    return ids.newId(prefix);
  }
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
}

/**
 * Builds sequential interaction history from server-side event logs.
 * @param {Array<Record<string, any>>} history
 * @returns {Array<{ role: string, text: string, occurred_at: string }>}
 */
function buildDialogueContext(history) {
  if (!Array.isArray(history)) return [];
  const entries = [];
  for (const evt of history) {
    if (evt.type === 'message.received') {
      entries.push({
        role: 'user',
        text: evt.payload?.body || '',
        occurred_at: evt.occurred_at
      });
    } else if (evt.type === 'message.sent') {
      entries.push({
        role: 'assistant',
        text: evt.payload?.body || '',
        occurred_at: evt.occurred_at
      });
    }
  }
  return entries;
}

/**
 * Deterministically resolves fallback text on generator failure using locale from prompt registry.
 * @param {Object} prompts
 * @param {string} promptKey
 * @param {string} locale
 * @param {Object} currentStep
 * @param {Object} state
 * @returns {string}
 */
function resolveDeterministicFallback(prompts, promptKey, locale, currentStep, state) {
  if (prompts) {
    if (typeof prompts.getFallback === 'function') {
      const fb = prompts.getFallback(promptKey, locale);
      if (fb) return fb;
    }
    if (typeof prompts.get === 'function') {
      try {
        const p = prompts.get(promptKey, 1, locale);
        if (p) {
          if (p.fallback_text) return p.fallback_text;
          if (p.text) return p.text;
        }
      } catch (_) {}
    }
    if (typeof prompts.latestPublished === 'function') {
      try {
        const p = prompts.latestPublished(promptKey, locale);
        if (p) {
          if (p.fallback_text) return p.fallback_text;
          if (p.text) return p.text;
        }
      } catch (_) {}
    }
  }

  if (currentStep) {
    if (currentStep.fallback_text) return currentStep.fallback_text;
    if (currentStep.fallback) return currentStep.fallback;
    if (currentStep.prompt) return currentStep.prompt;
    if (currentStep.message) return currentStep.message;
  }

  if (locale === 'es') {
    return 'Por favor, proporcione la información solicitada.';
  }
  return 'Please provide the requested information.';
}

/**
 * Channel-Agnostic Turn Orchestrator Factory (OMNI-FND-041).
 * Strictly zero transport-specific identifiers or branching.
 *
 * @param {Object} opts
 * @param {Object} opts.events - EventLog repository
 * @param {Object} opts.conversations - ConversationService instance
 * @param {Object} [opts.workflowEngine] - Workflow step engine
 * @param {Object} [opts.stateStore] - Workflow state persistence repository
 * @param {Function} [opts.loadWorkflow] - Loader returning workflow definition
 * @param {Object} [opts.workflowDefinition] - Static workflow definition fallback
 * @param {Object|Function} [opts.llm] - Language model generator
 * @param {Object} [opts.prompts] - Prompt registry
 * @param {Object} [opts.clock] - Clock instance
 * @param {Object} [opts.ids] - Id generator
 * @param {Object} [opts.hooks] - Turn lifecycle hooks
 */
function createOrchestrator(opts = {}) {
  const events = opts.events;
  const conversations = opts.conversations;
  const stateStore = opts.stateStore || null;
  const workflowEngine = opts.workflowEngine || createWorkflowEngine({ stateStore, clock: opts.clock });
  const loadWorkflow = opts.loadWorkflow || null;
  const fallbackDefinition = opts.workflowDefinition || null;
  const llm = opts.llm || null;
  const prompts = opts.prompts || null;
  const clock = opts.clock || systemClock;
  const ids = opts.ids || null;
  const hooks = opts.hooks || {};

  if (!conversations || typeof conversations.getConversation !== 'function') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'createOrchestrator requires conversations.getConversation');
  }

  // Mutex locks ensuring per-conversation FIFO turn execution
  const conversationLocks = new Map();

  function withConversationLock(conversationId, fn) {
    const prev = conversationLocks.get(conversationId) || Promise.resolve();
    let release;
    const current = new Promise((resolve) => {
      release = resolve;
    });
    conversationLocks.set(conversationId, prev.then(() => current));

    return prev.then(async () => {
      try {
        return await fn();
      } finally {
        release();
      }
    });
  }

  function getTimestamp() {
    if (clock && typeof clock.iso === 'function') {
      return clock.iso();
    }
    if (clock && typeof clock.now === 'function') {
      return clock.now().toISOString();
    }
    return new Date().toISOString();
  }

  /**
   * Processes an inbound communication turn sequentially.
   *
   * @param {string} tenantId
   * @param {Object} inboundEvent
   * @returns {Promise<{ outbound: Array<Record<string, any>>, state: Record<string, any>|null }>}
   */
  async function handleInbound(tenantId, inboundEvent) {
    assertNonEmptyString(tenantId, 'tenantId');
    if (!inboundEvent || typeof inboundEvent !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'inboundEvent must be an object');
    }

    const conversationId = inboundEvent.conversation_id;
    assertNonEmptyString(conversationId, 'conversation_id');

    const inboundEventId = inboundEvent.event_id || generateId('evt', ids);
    const correlationId = inboundEvent.correlation_id || inboundEventId;
    const sessionId = inboundEvent.session_id || null;
    const incomingChannel = inboundEvent.channel || 'DEFAULT';

    // 1. Serialize via per-conversation mutex lock
    return withConversationLock(conversationId, async () => {
      if (hooks.onTurnStart && typeof hooks.onTurnStart === 'function') {
        await hooks.onTurnStart(tenantId, conversationId, inboundEvent);
      }

      // 2. Load conversation record
      const conv = await conversations.getConversation(tenantId, conversationId);
      if (!conv || conv.tenant_id !== tenantId) {
        throw new OmniError(
          ERROR_CODES.NOT_FOUND,
          `Conversation "${conversationId}" not found for tenant "${tenantId}"`
        );
      }

      // Rule: if ai_paused is active, suppress automated response
      if (conv.ai_paused === true) {
        return deepFreeze({
          outbound: [],
          state: null
        });
      }

      const locale = conv.locale || 'en';
      const workflowId = conv.workflow_id || conv.metadata?.workflow_id || 'default_workflow';

      // 3. Load workflow definition
      let definition = fallbackDefinition;
      if (typeof loadWorkflow === 'function') {
        const loaded = await loadWorkflow(tenantId, workflowId);
        if (loaded) definition = loaded;
      }

      if (!definition || !definition.steps) {
        throw new OmniError(
          ERROR_CODES.CONFIG_MISSING,
          `Workflow definition missing or invalid for "${workflowId}"`
        );
      }

      // 4. Load or initialize workflow state
      const workflowStateId = conv.workflow_state_id || `wfs_${conversationId}`;
      let state = null;
      if (stateStore && typeof stateStore.get === 'function') {
        state = await stateStore.get(tenantId, workflowStateId);
      }

      if (!state) {
        state = {
          workflow_state_id: workflowStateId,
          workflow_id: workflowId,
          conversation_id: conversationId,
          tenant_id: tenantId,
          current_step: definition.initial_step,
          status: 'IN_PROGRESS',
          fields: {},
          created_at: getTimestamp(),
          updated_at: getTimestamp()
        };
      }

      // 5. Build context from server-side event history
      let eventHistory = [];
      if (events && typeof events.listByConversation === 'function') {
        const list = await events.listByConversation(tenantId, conversationId);
        if (Array.isArray(list)) {
          eventHistory = list;
        }
      }

      const dialogueContext = buildDialogueContext(eventHistory);
      // Append current incoming turn
      if (inboundEvent.payload?.body) {
        dialogueContext.push({
          role: 'user',
          text: inboundEvent.payload.body,
          occurred_at: inboundEvent.occurred_at || getTimestamp()
        });
      }

      // 6. Run extraction and advance workflow
      const extracted =
        inboundEvent.payload?.extracted_fields ||
        inboundEvent.payload?.fields ||
        inboundEvent.extractedFields ||
        null;

      if (extracted && Object.keys(extracted).length > 0) {
        state = await workflowEngine.applyExtraction(
          tenantId,
          definition,
          state,
          extracted,
          inboundEventId
        );
      }

      const decision = workflowEngine.next(definition, state);
      if (decision.step && decision.step.name) {
        state = {
          ...state,
          current_step: decision.step.name
        };
      }

      if (decision.complete) {
        state = {
          ...state,
          status: 'COMPLETED',
          completed_at: getTimestamp()
        };
      } else if (decision.escalation) {
        state = {
          ...state,
          status: 'ESCALATED',
          escalation: decision.escalation
        };
      }

      if (stateStore && typeof stateStore.put === 'function') {
        await stateStore.put(tenantId, state);
      }

      // 7. Resolve step prompt_key and generate response
      const currentStep = decision.step || {};
      const promptKey = currentStep.prompt_key || currentStep.name || 'default_step';

      let promptObj = null;
      if (prompts) {
        if (typeof prompts.get === 'function') {
          try {
            promptObj = prompts.get(promptKey, 1, locale);
          } catch (_) {}
        }
        if (!promptObj && typeof prompts.latestPublished === 'function') {
          try {
            promptObj = prompts.latestPublished(promptKey, locale);
          } catch (_) {}
        }
      }

      const promptTemplate = promptObj?.text || currentStep.prompt || currentStep.message || '';

      // 8. Generate response with deterministic fallback on failure
      let responseText = null;

      if (llm) {
        try {
          if (typeof llm.generate === 'function') {
            const llmRes = await llm.generate({
              prompt: promptTemplate,
              context: dialogueContext,
              step: currentStep,
              locale: locale,
              state: state,
              missing_required: decision.missing_required,
              unconfirmed: decision.unconfirmed
            });
            responseText =
              typeof llmRes === 'string'
                ? llmRes
                : llmRes?.text || llmRes?.body || llmRes?.content || null;
          } else if (typeof llm === 'function') {
            const llmRes = await llm({
              prompt: promptTemplate,
              context: dialogueContext,
              step: currentStep,
              locale: locale,
              state: state,
              missing_required: decision.missing_required,
              unconfirmed: decision.unconfirmed
            });
            responseText =
              typeof llmRes === 'string'
                ? llmRes
                : llmRes?.text || llmRes?.body || llmRes?.content || null;
          }
        } catch (_) {
          responseText = null;
        }
      }

      if (!responseText || typeof responseText !== 'string' || responseText.trim() === '') {
        responseText = resolveDeterministicFallback(
          prompts,
          promptKey,
          locale,
          currentStep,
          state
        );
      }

      // 9. Emit message.sent event with causation_id and correlation_id
      const messageId = generateId('msg', ids);
      const sentEventId = generateId('evt', ids);
      const nowIso = getTimestamp();

      const sentEvent = {
        event_id: sentEventId,
        schema_version: 1,
        tenant_id: tenantId,
        conversation_id: conversationId,
        session_id: sessionId,
        type: 'message.sent',
        channel: incomingChannel,
        actor: {
          kind: 'SYSTEM',
          id: null
        },
        occurred_at: nowIso,
        recorded_at: nowIso,
        correlation_id: correlationId,
        causation_id: inboundEventId,
        idempotency_key: `evt_sent_${messageId}`,
        payload: {
          message_id: messageId,
          body: responseText.trim(),
          evidence_refs: []
        }
      };

      if (events && typeof events.append === 'function') {
        await events.append(tenantId, sentEvent);
      }

      const outbound = [deepFreeze(clone(sentEvent))];

      if (hooks.onTurnComplete && typeof hooks.onTurnComplete === 'function') {
        await hooks.onTurnComplete(tenantId, conversationId, outbound, state);
      }

      return deepFreeze({
        outbound,
        state: deepFreeze(clone(state))
      });
    });
  }

  return deepFreeze({
    handleInbound
  });
}

module.exports = {
  createOrchestrator
};
