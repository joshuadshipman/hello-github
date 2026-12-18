'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');
const { newId } = require('../../contracts/ids');
const { systemClock } = require('../../contracts/clock');

const SUPPORTED_CHANNELS = Object.freeze(['SMS', 'VOICE', 'CHAT', 'EMAIL', 'WEB']);
const TYPING_SAFETY_TIMEOUT_MS = 30000;

/**
 * Validates that an adapter satisfies the ChannelAdapter contract.
 *
 * @param {object} adapter
 * @returns {object} The validated adapter
 * @throws {OmniError} code VALIDATION_FAILED if invalid
 */
function assertChannelAdapter(adapter) {
  const problems = [];
  if (!adapter || typeof adapter !== 'object') {
    problems.push('adapter must be an object');
  } else {
    if (!SUPPORTED_CHANNELS.includes(adapter.channel)) {
      problems.push(`channel must be one of ${SUPPORTED_CHANNELS.join(', ')}, got ${adapter.channel}`);
    }
    if (typeof adapter.toInboundEvent !== 'function') {
      problems.push('toInboundEvent must be a function');
    }
    if (typeof adapter.deliver !== 'function') {
      problems.push('deliver must be a function');
    }
  }

  if (problems.length > 0) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `invalid channel adapter: ${problems.join('; ')}`,
      { problems }
    );
  }
  return adapter;
}

/**
 * Generates an event ID using injected ids port or fallback.
 *
 * @param {string} prefix
 * @param {object} [idsPort]
 * @returns {string}
 */
function generateId(prefix, idsPort) {
  if (idsPort && typeof idsPort.newId === 'function') {
    return idsPort.newId(prefix);
  }
  if (idsPort && typeof idsPort.mint === 'function') {
    return idsPort.mint(prefix);
  }
  return newId(prefix);
}

/**
 * Factory for creating a Chat Channel Adapter.
 *
 * @param {object} [deps={}]
 * @param {object} [deps.orchestrator] - Turn orchestrator instance with handleInbound() or function
 * @param {object} [deps.events] - Events repository port with append()
 * @param {object} [deps.sender] - Outbound delivery port with send()
 * @param {object} [deps.ids] - ID generator port
 * @param {object} [deps.clock] - Clock instance
 * @param {object} [deps.handoffQueue] - Handoff queue port with isPaused(), enqueue(), release()
 * @param {object} [deps.eventBus] - Event bus port with publish() / emit()
 * @param {object} [deps.bus] - Alias for eventBus
 * @param {Function} [deps.setTimeoutFn] - Injected setTimeout for testing
 * @param {Function} [deps.clearTimeoutFn] - Injected clearTimeout for testing
 * @returns {object} Chat ChannelAdapter
 */
function createChatAdapter(deps = {}) {
  const clock = deps.clock || systemClock;
  const idsPort = deps.ids || null;
  const eventsRepo = deps.events || null;
  const orchestrator = deps.orchestrator || null;
  const sender = deps.sender || null;
  const handoffQueue = deps.handoffQueue || null;
  const bus = deps.eventBus || deps.bus || null;
  const setTimeoutFn = deps.setTimeoutFn || setTimeout;
  const clearTimeoutFn = deps.clearTimeoutFn || clearTimeout;

  const deliveredMap = new Map();
  const receivedMap = new Map();

  /**
   * Normalizes a raw inbound chat payload into a canonical message.received event.
   *
   * @param {object} rawPayload - Inbound payload { text, client_message_id }
   * @param {object} [ctx={}] - Context containing tenantId, conversationId, sessionId, anonId, customerId
   * @returns {object} Canonical message.received event
   */
  function toInboundEvent(rawPayload = {}, ctx = {}) {
    if (!rawPayload || typeof rawPayload !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'rawPayload must be an object');
    }

    if (Object.prototype.hasOwnProperty.call(rawPayload, 'history')) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'history is not accepted; history is always server-side',
        { field: 'history' }
      );
    }

    const textRaw = rawPayload.text !== undefined
      ? rawPayload.text
      : (rawPayload.body !== undefined ? rawPayload.body : '');
    const text = typeof textRaw === 'string' ? textRaw.trim() : '';
    if (text.length === 0 || text.length > 2000) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Chat message text must be between 1 and 2000 characters',
        { text_length: text.length }
      );
    }

    const tenantId = ctx.tenantId || rawPayload.tenant_id || rawPayload.tenantId || 'ten_default';
    const conversationId = ctx.conversationId || rawPayload.conversation_id || rawPayload.conversationId || '';
    const sessionId = ctx.sessionId || rawPayload.session_id || rawPayload.sessionId || null;
    const actorId = ctx.customerId || ctx.anonId || rawPayload.customer_id || rawPayload.anon_id || 'anonymous';
    const clientMessageId = rawPayload.client_message_id || rawPayload.clientMessageId || null;

    const eventId = generateId('evt', idsPort);
    const timestamp = typeof clock.now === 'function' ? clock.now().toISOString() : new Date().toISOString();

    return Object.freeze({
      event_id: eventId,
      type: 'message.received',
      tenant_id: tenantId,
      conversation_id: conversationId,
      session_id: sessionId,
      channel: 'CHAT',
      timestamp,
      actor: Object.freeze({
        type: 'customer',
        id: actorId
      }),
      body: text,
      payload: Object.freeze({
        text,
        body: text,
        client_message_id: clientMessageId,
        ...(rawPayload.quick_reply_id ? { quick_reply_id: rawPayload.quick_reply_id } : {})
      })
    });
  }

  /**
   * Delivers an outbound event or message to the chat channel.
   *
   * @param {object} event - Outbound event to deliver
   * @param {object} [ctx={}] - Delivery context
   * @returns {Promise<object>} Delivery confirmation
   */
  async function deliver(event, ctx = {}) {
    if (!event || typeof event !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'Outbound event must be an object');
    }

    if (sender && typeof sender.send === 'function') {
      await sender.send(event, ctx);
    }

    return Object.freeze({
      ok: true,
      delivered_at: typeof clock.now === 'function' ? clock.now().toISOString() : new Date().toISOString()
    });
  }

  /**
   * Checks takeover state strictly from the handoff queue.
   *
   * @param {string} tenantId
   * @param {string} conversationId
   * @returns {Promise<boolean>}
   */
  async function isPaused(tenantId, conversationId) {
    if (!handoffQueue || typeof handoffQueue.isPaused !== 'function') {
      return false;
    }
    return Boolean(await handoffQueue.isPaused(tenantId, conversationId));
  }

  /**
   * Formats a system event.
   */
  function buildSystemEvent(type, ctx) {
    const eventId = generateId('evt', idsPort);
    const timestamp = typeof clock.now === 'function' ? clock.now().toISOString() : new Date().toISOString();
    return Object.freeze({
      event_id: eventId,
      type,
      tenant_id: ctx.tenantId || 'ten_default',
      conversation_id: ctx.conversationId || '',
      session_id: ctx.sessionId || null,
      channel: 'CHAT',
      timestamp,
      actor: Object.freeze({
        type: 'system',
        id: 'system'
      }),
      payload: Object.freeze({})
    });
  }

  /**
   * Streams an operator message (actor AGENT_HUMAN) to the visitor with an "agent joined" notice.
   */
  async function handleOperatorMessage(rawMessage = {}, ctx = {}) {
    if (!rawMessage || typeof rawMessage !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'rawMessage must be an object');
    }

    const tenantId = ctx.tenantId || rawMessage.tenant_id || rawMessage.tenantId || 'ten_default';
    const conversationId = ctx.conversationId || rawMessage.conversation_id || rawMessage.conversationId || '';
    const sessionId = ctx.sessionId || rawMessage.session_id || rawMessage.sessionId || null;
    const operatorId = rawMessage.operator_id || ctx.operatorId || 'operator_default';

    const eventsToDeliver = [];

    if (!rawMessage.skip_joined_event) {
      const joinedEvent = buildSystemEvent('system.agent_joined', {
        tenantId,
        conversationId,
        sessionId
      });
      eventsToDeliver.push(joinedEvent);
    }

    const eventId = generateId('evt', idsPort);
    const timestamp = typeof clock.now === 'function' ? clock.now().toISOString() : new Date().toISOString();
    const text = typeof rawMessage.text === 'string' ? rawMessage.text : '';

    const operatorEvent = Object.freeze({
      event_id: eventId,
      type: 'message.sent',
      tenant_id: tenantId,
      conversation_id: conversationId,
      session_id: sessionId,
      channel: 'CHAT',
      timestamp,
      actor: Object.freeze({
        type: 'agent_human',
        id: operatorId
      }),
      body: text,
      payload: Object.freeze({
        text,
        body: text,
        actor_type: 'AGENT_HUMAN',
        operator_id: operatorId
      })
    });

    eventsToDeliver.push(operatorEvent);

    if (eventsRepo && typeof eventsRepo.append === 'function') {
      for (const evt of eventsToDeliver) {
        await eventsRepo.append(evt);
      }
    }

    for (const evt of eventsToDeliver) {
      await deliver(evt, ctx);
    }

    return Object.freeze({
      ok: true,
      delivered: true,
      events: eventsToDeliver
    });
  }

  /**
   * Releases takeover and emits "assistant resumed" system event.
   */
  async function releaseTakeover(ctx = {}) {
    const tenantId = ctx.tenantId || 'ten_default';
    const conversationId = ctx.conversationId || '';
    const sessionId = ctx.sessionId || null;

    if (handoffQueue && typeof handoffQueue.release === 'function') {
      await handoffQueue.release(tenantId, conversationId);
    }

    const resumedEvent = buildSystemEvent('system.assistant_resumed', {
      tenantId,
      conversationId,
      sessionId
    });

    if (eventsRepo && typeof eventsRepo.append === 'function') {
      await eventsRepo.append(resumedEvent);
    }

    await deliver(resumedEvent, ctx);

    return Object.freeze({
      ok: true,
      released: true,
      event: resumedEvent
    });
  }

  /**
   * Runs an orchestrator turn with typing lifecycle events and safety timeout.
   *
   * @param {object} options
   * @param {string} options.conversationId
   * @param {string} [options.eventId]
   * @param {string} [options.tenantId]
   * @param {string} [options.message]
   * @returns {Promise<any>}
   */
  async function runTurn(options = {}) {
    const conversationId = options.conversationId || (options.context && options.context.conversationId) || '';
    const eventId = options.eventId || options.event_id || (options.context && options.context.eventId) || '';
    const tenantId = options.tenantId || (options.context && options.context.tenantId) || 'ten_default';

    let stoppedEmitted = false;

    function emitTypingStarted() {
      const payload = { conversationId, eventId, tenantId, status: 'started' };
      if (bus) {
        if (typeof bus.publish === 'function') {
          bus.publish('typing.started', payload);
        } else if (typeof bus.emit === 'function') {
          bus.emit('typing.started', payload);
        }
      }
    }

    function emitTypingStopped() {
      if (stoppedEmitted) {
        return;
      }
      stoppedEmitted = true;
      const payload = { conversationId, eventId, tenantId, status: 'stopped' };
      if (bus) {
        if (typeof bus.publish === 'function') {
          bus.publish('typing.stopped', payload);
        } else if (typeof bus.emit === 'function') {
          bus.emit('typing.stopped', payload);
        }
      }
    }

    // 1. Publish typing.started before turn begins
    emitTypingStarted();

    // 2. Safety timeout: if the turn never settles, publish typing stopped at 30,000 ms
    let timer = setTimeoutFn(() => {
      emitTypingStopped();
    }, TYPING_SAFETY_TIMEOUT_MS);

    try {
      let turnResult = null;
      if (typeof orchestrator === 'function') {
        turnResult = await orchestrator(options);
      } else if (orchestrator && typeof orchestrator.handleInbound === 'function') {
        const targetEvent = options.inboundEvent || options;
        turnResult = await orchestrator.handleInbound(tenantId, targetEvent);
      }

      if (timer !== null) {
        clearTimeoutFn(timer);
        timer = null;
      }

      // Publish typing.stopped after turn settles
      emitTypingStopped();
      return turnResult;
    } catch (err) {
      if (timer !== null) {
        clearTimeoutFn(timer);
        timer = null;
      }
      emitTypingStopped();
      throw err;
    }
  }

  /**
   * Records delivery state DELIVERED for an assistant message event.
   *
   * @param {object} options
   * @param {string} options.eventId
   * @param {string} options.conversationId
   * @param {string} [options.tenantId]
   * @returns {object}
   */
  function recordDelivered(options = {}) {
    const eventId = options.eventId || options.event_id;
    const conversationId = options.conversationId || options.conversation_id;
    const tenantId = options.tenantId || options.tenant_id || 'ten_default';

    if (!eventId) {
      return { ok: false };
    }

    if (deliveredMap.has(eventId)) {
      return { ok: true, duplicate: true };
    }

    const delId = generateId('evt', idsPort);
    const record = Object.freeze({
      id: delId,
      event_id: delId,
      eventId,
      conversationId,
      tenantId,
      status: 'DELIVERED',
      timestamp: Date.now()
    });
    deliveredMap.set(eventId, record);

    if (bus) {
      if (typeof bus.publish === 'function') {
        bus.publish('delivery', record);
      } else if (typeof bus.emit === 'function') {
        bus.emit('delivery', record);
      }
    }

    return { ok: true, status: 200, record };
  }

  /**
   * Records delivery state RECEIVED for an assistant message event upon visitor ack.
   *
   * @param {object} options
   * @param {string} options.eventId
   * @param {string} options.conversationId
   * @param {string} [options.tenantId]
   * @returns {object}
   */
  function recordReceived(options = {}) {
    const eventId = options.eventId || options.event_id;
    const conversationId = options.conversationId || options.conversation_id;
    const tenantId = options.tenantId || options.tenant_id;

    if (!eventId) {
      return { ok: false, status: 400 };
    }

    const delivered = deliveredMap.get(eventId);
    if (!delivered || delivered.conversationId !== conversationId) {
      return { ok: false, status: 404, error: 'Event not found in conversation' };
    }
    if (tenantId && delivered.tenantId && delivered.tenantId !== tenantId) {
      return { ok: false, status: 404, error: 'Event not found in tenant' };
    }

    const recId = generateId('evt', idsPort);
    const record = Object.freeze({
      id: recId,
      event_id: recId,
      eventId,
      conversationId,
      tenantId: tenantId || delivered.tenantId,
      status: 'RECEIVED',
      timestamp: Date.now()
    });
    receivedMap.set(eventId, record);

    if (bus) {
      if (typeof bus.publish === 'function') {
        bus.publish('delivery', record);
      } else if (typeof bus.emit === 'function') {
        bus.emit('delivery', record);
      }
    }

    return { ok: true, status: 200, record };
  }

  /**
   * Orchestrates the complete inbound chat turn:
   * 1. Constructs canonical message.received event.
   * 2. Appends event to server-side event log.
   * 3. If ai_paused (from handoff queue), enqueues inbound and does not run AI.
   * 4. Otherwise executes orchestrator turn over server-side history with typing lifecycle.
   * 5. Delivers outbound replies.
   */
  async function handleInbound(rawPayload, ctx = {}) {
    const inboundEvent = toInboundEvent(rawPayload, ctx);

    // 1. Append to server-side event log
    if (eventsRepo && typeof eventsRepo.append === 'function') {
      await eventsRepo.append(inboundEvent);
    }

    // 2. Check takeover state from handoff queue only
    const paused = await isPaused(inboundEvent.tenant_id, inboundEvent.conversation_id);

    if (paused) {
      if (handoffQueue && typeof handoffQueue.enqueue === 'function') {
        await handoffQueue.enqueue(inboundEvent.tenant_id, inboundEvent.conversation_id, inboundEvent);
      }
      return Object.freeze({
        inboundEvent,
        outbound: [],
        messages: [],
        queued: true,
        ai_paused: true
      });
    }

    // 3. Dispatch turn to orchestrator through runTurn lifecycle
    let outbound = [];
    if (orchestrator) {
      const turnResult = await runTurn({
        conversationId: inboundEvent.conversation_id,
        tenantId: inboundEvent.tenant_id,
        eventId: inboundEvent.event_id,
        inboundEvent,
        rawPayload,
        context: ctx
      });

      if (turnResult && Array.isArray(turnResult.outbound)) {
        outbound = turnResult.outbound;
      } else if (Array.isArray(turnResult)) {
        outbound = turnResult;
      }
    }

    // 4. Deliver outbound responses
    for (const msg of outbound) {
      await deliver(msg, ctx);
    }

    return Object.freeze({
      inboundEvent,
      outbound,
      messages: outbound,
      queued: false,
      ai_paused: false
    });
  }

  const adapter = {
    channel: 'CHAT',
    toInboundEvent,
    deliver,
    handleInbound,
    onInbound: handleInbound,
    handleOperatorMessage,
    releaseTakeover,
    isPaused,
    runTurn,
    recordDelivered,
    recordReceived
  };

  assertChannelAdapter(adapter);
  return Object.freeze(adapter);
}

/**
 * Class wrapper for ChatAdapter satisfying both new ChatAdapter() and createChatAdapter().
 */
class ChatAdapter {
  constructor(deps = {}) {
    const instance = createChatAdapter(deps);
    Object.assign(this, instance);
  }
}

module.exports = Object.freeze({
  ChatAdapter,
  createChatAdapter,
  assertChannelAdapter,
  SUPPORTED_CHANNELS,
  TYPING_SAFETY_TIMEOUT_MS
});