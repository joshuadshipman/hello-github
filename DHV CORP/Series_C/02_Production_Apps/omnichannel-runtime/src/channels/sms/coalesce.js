'use strict';

/**
 * Rapid Multi-Message SMS Burst Coalescer (OMNI-SMS-018)
 *
 * Merges inbound SMS messages that arrive in rapid succession on a single conversation
 * into a single orchestrator turn using an injected-timer debounce:
 * 1. Per-conversation debounce: Default 4000ms debounce with 12000ms max wait ceiling.
 * 2. Rapid bursts coalesce into exactly ONE orchestrator turn with newline-joined bodies ('a\nb\nc').
 * 3. Every individual inbound message is still appended to the events repository as 'message.received'.
 * 4. Timer injection: Uses timers.setTimeout and timers.clearTimeout exclusively; zero bare setTimeout.
 *
 * Clean-Room Invariants:
 * - Zero ambient environment access.
 * - Zero terminal logging.
 */

const { OmniError, ERROR_CODES } = require('../../contracts/errors');

const DEFAULT_DEBOUNCE_MS = 4000;
const DEFAULT_MAX_WAIT_MS = 12000;

/**
 * Creates an SMS burst message coalescer.
 *
 * @param {object} deps
 * @param {Function} [deps.runTurn] - Orchestrator turn runner callback
 * @param {Function} [deps.run] - Alternate turn runner callback
 * @param {object} [deps.orchestrator] - Turn orchestrator with handleInbound or run
 * @param {object} [deps.events] - Events repository port with append(tenantId, event)
 * @param {object} [deps.timers] - Injected timers implementation with setTimeout/clearTimeout
 * @param {number} [deps.debounceMs=4000] - Debounce delay in milliseconds
 * @param {number} [deps.maxWaitMs=12000] - Maximum wait before mandatory flush in milliseconds
 * @returns {Function} Callable coalescer function with helper methods
 */
function createMessageCoalescer(deps = {}) {
  const runFn = deps.runTurn || deps.run || deps.orchestrator?.handleInbound || deps.orchestrator?.run;
  if (!runFn || typeof runFn !== 'function') {
    throw new OmniError(
      ERROR_CODES.CONFIG_MISSING,
      'createMessageCoalescer requires a valid runTurn callback'
    );
  }

  const events = deps.events;
  const timers = deps.timers || {
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id) => globalThis.clearTimeout(id)
  };

  const debounceMs = Number.isFinite(deps.debounceMs) && deps.debounceMs > 0
    ? deps.debounceMs
    : DEFAULT_DEBOUNCE_MS;

  const maxWaitMs = Number.isFinite(deps.maxWaitMs) && deps.maxWaitMs > 0
    ? deps.maxWaitMs
    : DEFAULT_MAX_WAIT_MS;

  // Map of active conversation buffers keyed by `${tenantId}:${convId}`
  const buffers = new Map();

  /**
   * Flushes the pending message buffer for a specific conversation key.
   *
   * @param {string} bufferKey
   * @returns {Promise<any>}
   */
  async function flushBuffer(bufferKey) {
    const state = buffers.get(bufferKey);
    if (!state || state.items.length === 0) {
      buffers.delete(bufferKey);
      return;
    }

    // Clear any active timers for this buffer
    if (state.debounceTimer !== null) {
      timers.clearTimeout(state.debounceTimer);
      state.debounceTimer = null;
    }
    if (state.maxWaitTimer !== null) {
      timers.clearTimeout(state.maxWaitTimer);
      state.maxWaitTimer = null;
    }

    // Remove from active buffers before execution to prevent race conditions
    buffers.delete(bufferKey);

    const items = state.items;
    const firstMsg = items[0].message;
    const joinedBody = items.map((item) => String(item.body ?? '')).join('\n');

    const coalescedPayload = {
      ...firstMsg,
      body: joinedBody,
      text: joinedBody,
      messages: items.map((item) => item.message),
      message_count: items.length,
      coalesced: true,
      tenantId: state.tenantId,
      tenant_id: state.tenantId,
      conversationId: state.convId,
      conversation_id: state.convId,
      from: firstMsg.from,
      to: firstMsg.to
    };

    if (runFn.length >= 2) {
      return runFn(state.tenantId, coalescedPayload);
    }
    return runFn(coalescedPayload);
  }

  /**
   * Appends an inbound message to the events store as a 'message.received' event.
   *
   * @param {string} tenantId
   * @param {string} convId
   * @param {object} message
   * @returns {Promise<void>}
   */
  async function recordInboundEvent(tenantId, convId, message) {
    if (!events || typeof events.append !== 'function') {
      return;
    }

    const eventPayload = {
      type: 'message.received',
      event_type: 'message.received',
      tenant_id: tenantId,
      conversation_id: convId,
      channel: 'SMS',
      payload: {
        body: message.body ?? '',
        from: message.from,
        to: message.to,
        message_id: message.message_id || message.messageId || null
      },
      ...message
    };

    try {
      const res = events.append(tenantId, eventPayload);
      if (res && typeof res.then === 'function') await res;
    } catch (_) {
      try {
        const res = events.append(eventPayload);
        if (res && typeof res.then === 'function') await res;
      } catch (_) {}
    }
  }

  /**
   * Handles an incoming message and places it into the debounce buffer.
   *
   * @param {string|object} arg1 - Tenant ID or message object
   * @param {object} [arg2] - Message object when tenant ID is first arg
   * @returns {Promise<{ coalescing: boolean, conversationId: string }>}
   */
  async function handleInbound(arg1, arg2) {
    let tenantId;
    let message;

    if (typeof arg1 === 'string' && arg2 && typeof arg2 === 'object') {
      tenantId = arg1;
      message = arg2;
    } else if (arg1 && typeof arg1 === 'object') {
      message = arg1;
      tenantId = message.tenantId || message.tenant_id || 'default';
    } else {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'Invalid message payload');
    }

    const convId = message.conversation_id ||
      message.conversationId ||
      message.conversation?.conversation_id ||
      message.conversation?.id ||
      (message.to && message.from ? `${message.to}|${message.from}` : 'default');

    const bufferKey = `${tenantId}:${convId}`;
    const body = message.body !== undefined && message.body !== null ? String(message.body) : '';

    // Step 1: Record individual message.received event
    await recordInboundEvent(tenantId, convId, message);

    // Step 2: Buffer and manage timers
    let state = buffers.get(bufferKey);
    if (!state) {
      state = {
        tenantId,
        convId,
        items: [],
        debounceTimer: null,
        maxWaitTimer: null
      };
      buffers.set(bufferKey, state);

      // Start the max-wait timer for the first message of the burst
      state.maxWaitTimer = timers.setTimeout(() => {
        flushBuffer(bufferKey);
      }, maxWaitMs);
    }

    state.items.push({
      body,
      message,
      arrivedAt: Date.now()
    });

    // Reset debounce timer on every new arrival
    if (state.debounceTimer !== null) {
      timers.clearTimeout(state.debounceTimer);
    }

    state.debounceTimer = timers.setTimeout(() => {
      flushBuffer(bufferKey);
    }, debounceMs);

    return {
      coalescing: true,
      conversationId: convId,
      pendingCount: state.items.length
    };
  }

  // Bind callable function and convenient aliases
  handleInbound.onInbound = handleInbound;
  handleInbound.handleInbound = handleInbound;
  handleInbound.handleMessage = handleInbound;
  handleInbound.enqueue = handleInbound;
  handleInbound.push = handleInbound;

  handleInbound.flush = (convKey) => {
    for (const [key, state] of buffers.entries()) {
      if (key === convKey || state.convId === convKey) {
        return flushBuffer(key);
      }
    }
  };

  handleInbound.flushAll = async () => {
    const keys = Array.from(buffers.keys());
    for (const key of keys) {
      await flushBuffer(key);
    }
  };

  handleInbound.getPendingCount = (convId) => {
    for (const [key, state] of buffers.entries()) {
      if (key === convId || state.convId === convId) {
        return state.items.length;
      }
    }
    return 0;
  };

  return handleInbound;
}

module.exports = {
  createMessageCoalescer,
  DEFAULT_DEBOUNCE_MS,
  DEFAULT_MAX_WAIT_MS
};
