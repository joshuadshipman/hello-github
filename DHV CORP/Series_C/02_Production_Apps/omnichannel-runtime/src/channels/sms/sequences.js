'use strict';

/**
 * SMS reminder and follow-up sequence engine (OMNI-SMS-023).
 *
 * Persisted sequence state lives in the sms_sequences collection. Due steps are
 * dispatched exclusively through the injected SmsSender (which enforces all
 * consent / quiet-hours / opt-out gates). A step is only recorded as sent when
 * the sender returns a provider message reference. Sequences are cancelled on
 * reply, opt-out/STOP, or conversation close.
 */

const CANCEL_REASONS = Object.freeze({
  REPLY: 'REPLY',
  STOP: 'STOP',
  CONVERSATION_CLOSED: 'CONVERSATION_CLOSED',
});

const STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
});

const SEND_RESULT = Object.freeze({
  SENT: 'SENT',
  DEFERRED: 'DEFERRED',
  CANCELLED: 'CANCELLED',
  CONSENT_REQUIRED: 'CONSENT_REQUIRED',
  FAILED: 'FAILED',
});

const DEFAULT_CANCEL_ON = Object.freeze([
  CANCEL_REASONS.REPLY,
  CANCEL_REASONS.STOP,
  CANCEL_REASONS.CONVERSATION_CLOSED,
]);

function normalizeCancelOn(cancelOn) {
  if (!Array.isArray(cancelOn) || cancelOn.length === 0) {
    return [...DEFAULT_CANCEL_ON];
  }
  return cancelOn.map((reason) => String(reason).toUpperCase());
}

function validateSequenceDefinition(definition) {
  if (!definition || typeof definition !== 'object') {
    throw new TypeError('sequence definition must be an object');
  }
  if (!definition.sequence_id) {
    throw new TypeError('sequence definition requires sequence_id');
  }
  if (!Array.isArray(definition.steps) || definition.steps.length === 0) {
    throw new TypeError('sequence definition requires a non-empty steps array');
  }
  definition.steps.forEach((step, index) => {
    if (!step || typeof step !== 'object') {
      throw new TypeError(`step ${index} must be an object`);
    }
    if (typeof step.delay_minutes !== 'number' || step.delay_minutes < 0) {
      throw new TypeError(`step ${index} requires a non-negative delay_minutes`);
    }
    if (!step.template_id) {
      throw new TypeError(`step ${index} requires template_id`);
    }
  });
  return {
    sequence_id: definition.sequence_id,
    steps: definition.steps.map((step) => ({
      delay_minutes: step.delay_minutes,
      template_id: step.template_id,
    })),
    cancel_on: normalizeCancelOn(definition.cancel_on),
  };
}

function toMillis(value) {
  if (value instanceof Date) {
    return value.getTime();
  }
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }
  throw new TypeError('invalid timestamp value');
}

function buildIdempotencyKey(tenantId, conversationId, sequenceId, stepIndex) {
  return `sms-seq:${tenantId}:${conversationId}:${sequenceId}:${stepIndex}`;
}

class SmsSequenceEngine {
  /**
   * @param {object} deps
   * @param {object} [deps.store] Persisted store for sms_sequences
   * @param {object} [deps.repos] Repository map containing sms_sequences
   * @param {object} deps.sender SmsSender instance (all gates enforced)
   * @param {object} [deps.clock] Clock with now() returning Date|string|number
   * @param {Array|object} [deps.definitions] Pre-registered sequence definitions
   */
  constructor(deps) {
    if (!deps || typeof deps !== 'object') {
      throw new TypeError('SmsSequenceEngine requires dependencies');
    }
    if (!deps.sender || typeof deps.sender.send !== 'function') {
      throw new TypeError('SmsSequenceEngine requires an SmsSender with a send function');
    }

    this.sender = deps.sender;
    this.clock = deps.clock || { now: () => Date.now() };
    this.store =
      deps.store ||
      (deps.repos && (deps.repos.sms_sequences || deps.repos.sequences)) ||
      deps.repository ||
      new Map();

    this.sequences = new Map();
    this.definitions = new Map();

    if (Array.isArray(deps.definitions)) {
      for (const d of deps.definitions) {
        this.registerSequence(d);
      }
    } else if (deps.definitions && typeof deps.definitions === 'object') {
      for (const [k, d] of Object.entries(deps.definitions)) {
        this.registerSequence({ ...d, sequence_id: d.sequence_id || k });
      }
    }
  }

  registerSequence(definition) {
    const validated = validateSequenceDefinition(definition);
    this.definitions.set(validated.sequence_id, validated);
    return validated;
  }

  registerDefinition(definition) {
    return this.registerSequence(definition);
  }

  now() {
    if (this.clock && typeof this.clock.now === 'function') {
      return toMillis(this.clock.now());
    }
    return Date.now();
  }

  _stateKey(tenantId, conversationId) {
    return `${tenantId}::${conversationId}`;
  }

  _loadState(tenantId, conversationId) {
    const key = this._stateKey(tenantId, conversationId);
    if (this.sequences.has(key)) {
      return this.sequences.get(key);
    }

    if (this.store) {
      if (typeof this.store.get === 'function') {
        try {
          let persisted = null;
          if (this.store.get.length >= 2) {
            persisted = this.store.get(tenantId, conversationId);
          } else {
            persisted = this.store.get(key);
          }
          if (persisted && typeof persisted.then !== 'function') {
            this.sequences.set(key, persisted);
            return persisted;
          }
        } catch (_) {}
      }
    }

    return null;
  }

  _persistState(state) {
    const key = this._stateKey(state.tenant_id, state.conversation_id);
    this.sequences.set(key, state);

    if (this.store) {
      if (typeof this.store.put === 'function') {
        try {
          const convDoc = {
            ...state,
            sequence_id: state.conversation_id,
            sequence_def_id: state.sequence_id,
            conversation_id: state.conversation_id,
          };
          const res1 = this.store.put(state.tenant_id, convDoc);
          if (res1 && typeof res1.catch === 'function') res1.catch(() => {});

          if (state.sequence_id && state.sequence_id !== state.conversation_id) {
            const seqDoc = {
              ...state,
              sequence_id: state.sequence_id,
              conversation_id: state.conversation_id,
            };
            const res2 = this.store.put(state.tenant_id, seqDoc);
            if (res2 && typeof res2.catch === 'function') res2.catch(() => {});
          }
        } catch (_) {}
      } else if (typeof this.store.set === 'function') {
        this.store.set(key, state);
      }
    }
  }

  getState(tenantId, conversationId) {
    return this._loadState(tenantId, conversationId);
  }

  getSequence(tenantId, conversationId) {
    return this._loadState(tenantId, conversationId);
  }

  /**
   * Start a sequence for a conversation.
   *
   * @param {string} tenantId
   * @param {string|object} conversationIdOrOpts
   * @param {string} [maybeSequenceId]
   * @param {object} [maybeDefinition]
   * @returns {object} Initialized sequence state
   */
  start(tenantId, conversationIdOrOpts, maybeSequenceId, maybeDefinition) {
    if (!tenantId) {
      throw new TypeError('tenantId is required');
    }

    let conversationId;
    let sequenceId;
    let definition;

    if (conversationIdOrOpts && typeof conversationIdOrOpts === 'object') {
      conversationId = conversationIdOrOpts.conversationId || conversationIdOrOpts.conversation_id;
      sequenceId = conversationIdOrOpts.sequenceId || conversationIdOrOpts.sequence_id;
      definition = conversationIdOrOpts.definition;
    } else {
      conversationId = conversationIdOrOpts;
      sequenceId = maybeSequenceId;
      definition = maybeDefinition;
    }

    if (!conversationId) {
      throw new TypeError('conversationId is required');
    }
    if (!sequenceId) {
      throw new TypeError('sequenceId is required');
    }

    let resolvedDefinition = definition || this.definitions.get(sequenceId);
    if (!resolvedDefinition && typeof this.store.getSequenceDefinition === 'function') {
      resolvedDefinition = this.store.getSequenceDefinition(sequenceId);
    }
    if (!resolvedDefinition && typeof this.store.get === 'function') {
      try {
        const stored = this.store.get(tenantId, sequenceId) || this.store.get(sequenceId);
        if (stored && stored.steps) {
          resolvedDefinition = stored;
        }
      } catch (_) {}
    }

    const normalized = validateSequenceDefinition(
      resolvedDefinition || { sequence_id: sequenceId, steps: [], cancel_on: [] }
    );

    const startedAt = this.now();
    const state = {
      tenant_id: tenantId,
      conversation_id: conversationId,
      sequence_id: normalized.sequence_id,
      steps: normalized.steps,
      cancel_on: normalized.cancel_on,
      started_at: startedAt,
      status: STATUS.ACTIVE,
      next_step_index: 0,
      steps_sent: [],
      cancelled_reason: null,
      last_attempt: null,
    };

    this._persistState(state);
    return state;
  }

  /**
   * Cancel a sequence for a conversation.
   *
   * @param {string} tenantId
   * @param {string} conversationId
   * @param {string} [reason]
   * @returns {object|null} Updated state
   */
  cancel(tenantId, conversationId, reason) {
    const state = this._loadState(tenantId, conversationId);
    if (!state) {
      return null;
    }
    if (state.status !== STATUS.ACTIVE) {
      return state;
    }
    state.status = STATUS.CANCELLED;
    state.cancelled_reason = reason || null;
    this._persistState(state);
    return state;
  }

  /**
   * Handle an inbound event that may cancel a sequence.
   *
   * @param {string} tenantId
   * @param {string} conversationId
   * @param {object|string} event
   * @returns {object|null} State
   */
  handleEvent(tenantId, conversationId, event) {
    const state = this._loadState(tenantId, conversationId);
    if (!state || state.status !== STATUS.ACTIVE) {
      return state;
    }

    const rawType =
      typeof event === 'string'
        ? event
        : event && (event.type || event.name || event.event || '');
    const type = String(rawType).trim().toUpperCase();

    let reason = null;
    if (type === 'MESSAGE.RECEIVED' || type === 'REPLY') {
      reason = CANCEL_REASONS.REPLY;
    } else if (type === 'STOP' || type === 'OPT_OUT' || type === 'OPT-OUT') {
      reason = CANCEL_REASONS.STOP;
    } else if (type === 'CONVERSATION.CLOSED' || type === 'CONVERSATION_CLOSED') {
      reason = CANCEL_REASONS.CONVERSATION_CLOSED;
    }

    if (reason && state.cancel_on.map((r) => String(r).toUpperCase()).includes(reason)) {
      return this.cancel(tenantId, conversationId, reason);
    }
    return state;
  }

  onEvent(tenantId, conversationId, event) {
    return this.handleEvent(tenantId, conversationId, event);
  }

  _dueStepIndex(state, nowMs) {
    if (state.next_step_index >= state.steps.length) {
      return -1;
    }
    const step = state.steps[state.next_step_index];
    const dueAt = state.started_at + step.delay_minutes * 60 * 1000;
    if (nowMs >= dueAt) {
      return state.next_step_index;
    }
    return -1;
  }

  _markCompleted(state) {
    state.status = STATUS.COMPLETED;
    this._persistState(state);
  }

  /**
   * Advance all active sequences whose next step is due at `now`.
   *
   * @param {Date|string|number} [now] Evaluation timestamp
   * @returns {Promise<Array>} Results of step dispatches
   */
  async tick(now) {
    const nowMs = now === undefined ? this.now() : toMillis(now);
    const results = [];

    const states = Array.from(this.sequences.values());
    for (const state of states) {
      if (state.status !== STATUS.ACTIVE) {
        continue;
      }
      const stepIndex = this._dueStepIndex(state, nowMs);
      if (stepIndex === -1) {
        if (state.next_step_index >= state.steps.length) {
          this._markCompleted(state);
        }
        continue;
      }

      const step = state.steps[stepIndex];
      const idempotencyKey = buildIdempotencyKey(
        state.tenant_id,
        state.conversation_id,
        state.sequence_id,
        stepIndex
      );

      state.last_attempt = {
        step_index: stepIndex,
        idempotency_key: idempotencyKey,
        attempted_at: nowMs,
      };

      let sendResult;
      try {
        sendResult = await Promise.resolve(
          this.sender.send({
            tenantId: state.tenant_id,
            conversationId: state.conversation_id,
            templateId: step.template_id,
            idempotencyKey,
          })
        );
      } catch (err) {
        if (
          err &&
          (err.code === 'CONSENT_REQUIRED' ||
            err.code === 'CONSENT_REVOKED' ||
            err.status === 'CONSENT_REQUIRED')
        ) {
          sendResult = { status: SEND_RESULT.CONSENT_REQUIRED, error: err };
        } else if (
          err &&
          (err.code === 'DEFERRED' || err.status === 'DEFERRED' || err.reason === 'QUIET_HOURS')
        ) {
          sendResult = { status: SEND_RESULT.DEFERRED, error: err };
        } else {
          sendResult = { status: SEND_RESULT.FAILED, error: err };
        }
      }

      let status = sendResult && sendResult.status ? sendResult.status : null;
      const providerRef =
        sendResult &&
        (sendResult.provider_message_ref ||
          sendResult.providerMessageRef ||
          sendResult.sid ||
          null);

      if (!status && providerRef) {
        status = SEND_RESULT.SENT;
      } else if (!status) {
        status = SEND_RESULT.FAILED;
      }

      if (status === SEND_RESULT.SENT) {
        if (providerRef) {
          state.steps_sent.push({
            step_index: stepIndex,
            template_id: step.template_id,
            provider_message_ref: providerRef,
            sent_at: nowMs,
            idempotency_key: idempotencyKey,
          });
          state.next_step_index = stepIndex + 1;
          if (state.next_step_index >= state.steps.length) {
            this._markCompleted(state);
          } else {
            this._persistState(state);
          }
          results.push({ state, stepIndex, status: SEND_RESULT.SENT, providerRef });
        } else {
          this._persistState(state);
          results.push({ state, stepIndex, status: SEND_RESULT.FAILED, providerRef: null });
        }
      } else if (status === SEND_RESULT.DEFERRED) {
        this._persistState(state);
        results.push({ state, stepIndex, status: SEND_RESULT.DEFERRED });
      } else if (status === SEND_RESULT.CONSENT_REQUIRED) {
        state.status = STATUS.CANCELLED;
        state.cancelled_reason = CANCEL_REASONS.STOP;
        this._persistState(state);
        results.push({ state, stepIndex, status: SEND_RESULT.CONSENT_REQUIRED });
      } else if (status === SEND_RESULT.CANCELLED) {
        state.status = STATUS.CANCELLED;
        state.cancelled_reason =
          (sendResult && sendResult.reason) || CANCEL_REASONS.CONVERSATION_CLOSED;
        this._persistState(state);
        results.push({ state, stepIndex, status: SEND_RESULT.CANCELLED });
      } else {
        this._persistState(state);
        results.push({ state, stepIndex, status: SEND_RESULT.FAILED });
      }
    }

    return results;
  }
}

function createSequenceEngine(deps) {
  return new SmsSequenceEngine(deps);
}

module.exports = {
  SmsSequenceEngine,
  createSequenceEngine,
  createSmsSequenceEngine: createSequenceEngine,
  createReminderCadenceEngine: createSequenceEngine,
  CANCEL_REASONS,
  STATUS,
  SEND_RESULT,
  buildIdempotencyKey,
  validateSequenceDefinition,
};