'use strict';

const express = require('express');
const { mintChatToken, verifyChatToken } = require('./session_token');
const createDefaultOriginGuard = require('./origin_guard');
const { createChatAdapter } = require('./chat_adapter');
const { createChatStreamHandler } = require('./stream');
const {
  resolveTenantWidgetSecret,
  verifyIdentityAssertion,
  processIdentityAssertion
} = require('./identity_assertion');
const { deriveQuickReplies, createQuickReplyRegistry } = require('./quick_replies');
const { createChatTransferQueue, evaluateChatHandoff } = require('./transfer_queue');

const GREETING_NEW =
  'You are now talking to an AI assistant. You are not talking to a person.';
const GREETING_RESUMED =
  'You are still talking to an AI assistant. You are not talking to a person.';

function buildGreeting(resumed) {
  return resumed ? GREETING_RESUMED : GREETING_NEW;
}

/**
 * Creates the Express router for chat channel endpoints:
 * - POST /chat/sessions: session creation, identity resolution, initial greeting, and signed chat token
 * - POST /chat/messages: authenticated free-text message submission running an orchestrator turn
 * - Optional callback sub-router if callbackService is injected
 *
 * @param {object} [deps={}] - Injected dependencies
 * @param {Function} [deps.resolveOrCreate] - Identity resolution service
 * @param {Function} [deps.continueOrOpen] - Conversation continuation service
 * @param {Function} [deps.signChatToken] - Token minting function
 * @param {Function} [deps.verifyChatToken] - Token verification function
 * @param {string} [deps.tokenSecret] - Secret for token signing and verification
 * @param {object} [deps.originGuard] - Origin guard middleware
 * @param {object} [deps.chatAdapter] - Chat channel adapter
 * @param {object} [deps.orchestrator] - Turn orchestrator instance
 * @param {object} [deps.events] - Server-side events repository
 * @param {Map|object} [deps.idempotencyStore] - Cache for client_message_id deduplication
 * @returns {express.Router}
 */
function createChatRoutes(deps = {}) {
  const originGuard = deps.originGuard || createDefaultOriginGuard();
  const tokenSecret = deps.tokenSecret || deps.signingSecret || 'aa_chat_token_secret_v1';
  const signChatTokenFn = deps.signChatToken || ((ids) => mintChatToken(ids, tokenSecret));
  const verifyChatTokenFn = deps.verifyChatToken || ((token) => verifyChatToken(token, tokenSecret));
  const chatAdapter = deps.chatAdapter || createChatAdapter(deps);
  const idempotencyStore = deps.idempotencyStore || new Map();
  const quickReplyRegistry = deps.quickReplyRegistry || createQuickReplyRegistry();
  const streamEventLog = deps.eventLog || deps.events || {
    subscribe: () => () => {}
  };
  const streamBus = deps.bus || {
    subscribe: () => () => {},
    publish: () => {}
  };
  const deliveryTracker = deps.deliveryTracker || new Set();
  const streamHandler = createChatStreamHandler({
    eventLog: typeof streamEventLog.subscribe === 'function' ? streamEventLog : { subscribe: () => () => {} },
    bus: typeof streamBus.subscribe === 'function' ? streamBus : { subscribe: () => () => {} },
    heartbeatIntervalMs: deps.heartbeatIntervalMs,
    verifyChatToken: verifyChatTokenFn,
    chatAdapter,
    deliveryTracker
  });
  const transferQueue = deps.transferQueue || (deps.handoffQueue ? createChatTransferQueue(deps) : null);

  const router = express.Router();

  // ----------------------------------------------------
  // OPTIONS and POST /chat/sessions
  // ----------------------------------------------------
  router.options('/chat/sessions', originGuard, (req, res) => {
    res.set('Allow', 'POST, OPTIONS');
    res.status(204).end();
  });

  router.post('/chat/sessions', originGuard, async (req, res, next) => {
    try {
      const body = req.body || {};
      const tenantId = body.tenant_id;
      const anonId = body.anon_id;

      if (!tenantId) {
        res.status(400).json({ error: 'tenant_id_required' });
        return;
      }

      if (body.identity_assertion !== undefined) {
        const widgetSecret = resolveTenantWidgetSecret(req, tenantId, deps);
        if (!widgetSecret) {
          res.status(401).json({
            error: 'unauthorized',
            message: 'Tenant widget secret not configured'
          });
          return;
        }

        const verifyResult = verifyIdentityAssertion(
          body.identity_assertion,
          widgetSecret,
          tenantId,
          { clock: deps.clock }
        );

        if (!verifyResult.valid) {
          res.status(401).json({
            error: verifyResult.error || 'unauthorized',
            message: verifyResult.message || 'Invalid or expired identity assertion'
          });
          return;
        }

        const assertionResult = await processIdentityAssertion({
          tenantId,
          payload: verifyResult.payload,
          anonId,
          repos: deps.repos,
          resolver: deps.identityResolver,
          clock: deps.clock
        });

        const customerId = assertionResult.customerId;
        const effectiveAnonId = anonId || verifyResult.payload.sub;

        const continueOrOpenFn = deps.continueOrOpen || (async ({ tenantId, anonId, customerId }) => ({
          tenantId,
          conversationId: `cnv_${Date.now()}`,
          sessionId: `ses_${Date.now()}`,
          anonId,
          customerId,
          resumed: false,
          appendEvent: async () => {}
        }));

        const conversation = await continueOrOpenFn({
          tenantId,
          channel: 'CHAT',
          anonId: effectiveAnonId,
          customerId
        });

        if (assertionResult.hasConflict) {
          if (!Array.isArray(conversation.tags)) {
            conversation.tags = [];
          }
          if (!conversation.tags.includes('IDENTITY_CONFLICT')) {
            conversation.tags.push('IDENTITY_CONFLICT');
          }
          conversation.identity_conflict = true;

          if (deps.conversationService && typeof deps.conversationService.addTag === 'function') {
            await deps.conversationService.addTag(tenantId, conversation.conversationId, 'IDENTITY_CONFLICT');
          }
          if (deps.repos && deps.repos.conversations && typeof deps.repos.conversations.get === 'function') {
            const convDoc = await deps.repos.conversations.get(tenantId, conversation.conversationId);
            if (convDoc) {
              const convTags = Array.isArray(convDoc.tags) ? [...convDoc.tags] : [];
              if (!convTags.includes('IDENTITY_CONFLICT')) {
                convTags.push('IDENTITY_CONFLICT');
              }
              await deps.repos.conversations.put(tenantId, {
                ...convDoc,
                tags: convTags,
                identity_conflict: true
              });
            }
          }
          if (typeof conversation.appendEvent === 'function') {
            await conversation.appendEvent({
              type: 'conversation.tagged',
              tag: 'IDENTITY_CONFLICT'
            });
          }
        }

        const token = await signChatTokenFn({
          tenantId,
          conversationId: conversation.conversationId,
          sessionId: conversation.sessionId,
          anonId: effectiveAnonId
        });

        const resumed = Boolean(conversation.resumed);
        const greeting = buildGreeting(resumed);

        if (!resumed && typeof conversation.appendEvent === 'function') {
          await conversation.appendEvent({
            type: 'greeting',
            text: greeting
          });
        }

        res.status(201).json({
          token,
          conversation_id: conversation.conversationId,
          session_id: conversation.sessionId,
          anon_id: effectiveAnonId,
          customer_id: customerId,
          customer: assertionResult.customer,
          verification_state: 'PARTIAL',
          tags: conversation.tags || (assertionResult.hasConflict ? ['IDENTITY_CONFLICT'] : []),
          greeting
        });
        return;
      }

      const resolveOrCreateFn = deps.resolveOrCreate || (async ({ tenantId, anonId }) => ({
        tenantId,
        anonId: anonId || `anon_${Date.now()}`,
        customerId: `cus_${Date.now()}`
      }));

      const continueOrOpenFn = deps.continueOrOpen || (async ({ tenantId, anonId, customerId }) => ({
        tenantId,
        conversationId: `cnv_${Date.now()}`,
        sessionId: `ses_${Date.now()}`,
        anonId,
        customerId,
        resumed: false,
        appendEvent: async () => {}
      }));

      const identity = await resolveOrCreateFn({
        tenantId,
        channel: 'CHAT',
        anonId,
      });

      const conversation = await continueOrOpenFn({
        tenantId,
        channel: 'CHAT',
        anonId: identity.anonId,
        customerId: identity.customerId,
      });

      const token = await signChatTokenFn({
        tenantId,
        conversationId: conversation.conversationId,
        sessionId: conversation.sessionId,
        anonId: identity.anonId,
      });

      const resumed = Boolean(conversation.resumed);
      const greeting = buildGreeting(resumed);

      if (!resumed && typeof conversation.appendEvent === 'function') {
        await conversation.appendEvent({
          type: 'greeting',
          text: greeting,
        });
      }

      res.status(201).json({
        token,
        conversation_id: conversation.conversationId,
        session_id: conversation.sessionId,
        anon_id: identity.anonId,
        customer_id: identity.customerId,
        greeting,
      });
    } catch (err) {
      next(err);
    }
  });

  // ----------------------------------------------------
  // OPTIONS and POST /chat/messages
  // ----------------------------------------------------
  router.options('/chat/messages', originGuard, (req, res) => {
    res.set('Allow', 'POST, OPTIONS');
    res.status(204).end();
  });

  router.post('/chat/messages', originGuard, async (req, res, next) => {
    try {
      // 1. Authenticate Bearer chat token
      const authHeader = req.headers && (req.headers.authorization || req.headers.Authorization);
      if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          error: 'unauthorized',
          message: 'Missing or malformed Bearer authorization token'
        });
        return;
      }

      const rawToken = authHeader.slice(7).trim();
      let sessionContext;
      try {
        sessionContext = await verifyChatTokenFn(rawToken);
      } catch (err) {
        res.status(401).json({
          error: 'unauthorized',
          message: 'Invalid or expired chat session token'
        });
        return;
      }

      const body = req.body || {};

      // 2. Reject client-supplied history (History is strictly server-side)
      if (Object.prototype.hasOwnProperty.call(body, 'history')) {
        res.status(400).json({
          error: 'history_not_allowed',
          message: 'Client-supplied history is strictly forbidden; conversation history is server-side only'
        });
        return;
      }

      // 2b. Handle direct handoff request via message turn
      if (body.handoff === true || body.transfer === true) {
        const tenant = deps.tenant || (req.widget_config && req.widget_config.tenant) || { tenant_id: sessionContext.tenantId };
        const handoffOptions = {
          tenant,
          tenantId: sessionContext.tenantId,
          conversationId: sessionContext.conversationId,
          reasonCode: body.reason_code || body.reasonCode || 'HUMAN_REQUEST',
          priority: body.priority,
          packageId: body.package_id || body.handoff_id,
          callback: body.callback,
          locale: body.locale || sessionContext.locale || 'en'
        };

        const handoffResult = transferQueue
          ? await transferQueue.evaluateHandoff(handoffOptions)
          : await evaluateChatHandoff(handoffOptions, deps);

        if (deps.events && typeof deps.events.append === 'function') {
          await deps.events.append({
            type: 'handoff.requested',
            tenant_id: sessionContext.tenantId,
            conversation_id: sessionContext.conversationId,
            status: handoffResult.status,
            open: handoffResult.open,
            queue_position: handoffResult.queue_position,
            next_open_at: handoffResult.next_open_at,
            timestamp: Date.now()
          });
        }

        const handoffMsg = {
          type: 'message.sent',
          body: handoffResult.message,
          text: handoffResult.message,
          role: 'assistant',
          handoff: handoffResult
        };

        res.status(200).json({
          messages: [handoffMsg],
          handoff: handoffResult
        });
        return;
      }

      // 3. Resolve quick_reply_id or validate free-text input
      let effectiveText = '';
      if (body.quick_reply_id !== undefined) {
        if (typeof body.quick_reply_id !== 'string' || body.quick_reply_id.trim().length === 0) {
          res.status(400).json({
            error: 'unknown_quick_reply',
            message: 'Unknown quick reply id'
          });
          return;
        }

        const fallbackStep = typeof deps.currentStep === 'object'
          ? deps.currentStep
          : (typeof deps.getStep === 'function' ? await deps.getStep(sessionContext) : null);

        const resolvedLabel = quickReplyRegistry.resolve(
          sessionContext.conversationId,
          body.quick_reply_id,
          fallbackStep
        );

        if (!resolvedLabel) {
          res.status(400).json({
            error: 'unknown_quick_reply',
            message: 'Unknown quick reply id'
          });
          return;
        }

        effectiveText = resolvedLabel;
      } else {
        const text = body.text;
        if (typeof text !== 'string' || text.trim().length === 0 || text.length > 2000) {
          res.status(400).json({
            error: 'invalid_text',
            message: 'Message text must be a string between 1 and 2000 characters'
          });
          return;
        }
        effectiveText = text.trim();
      }

      const clientMessageId = body.client_message_id || body.clientMessageId;

      // 4. Enforce idempotency on client_message_id
      if (clientMessageId && typeof clientMessageId === 'string') {
        const idempotencyKey = `${sessionContext.conversationId}:${clientMessageId}`;
        if (idempotencyStore.has(idempotencyKey)) {
          const cachedResponse = idempotencyStore.get(idempotencyKey);
          res.status(200).json(cachedResponse);
          return;
        }
      }

      // 5. Construct canonical inbound event via chat adapter
      const inboundPayload = {
        text: effectiveText,
        body: effectiveText,
        client_message_id: clientMessageId || null,
        ...(body.quick_reply_id ? { quick_reply_id: body.quick_reply_id } : {})
      };

      const inboundEvent = chatAdapter.toInboundEvent(inboundPayload, {
        tenantId: sessionContext.tenantId,
        conversationId: sessionContext.conversationId,
        sessionId: sessionContext.sessionId,
        anonId: sessionContext.anonId
      });

      // 6. Append message.received to server-side event log
      if (deps.events && typeof deps.events.append === 'function') {
        await deps.events.append(inboundEvent);
      }

      // 7. Execute orchestrator turn over server-side history
      let outboundMessages = [];
      let turnResult = null;
      if (deps.orchestrator && typeof deps.orchestrator.handleInbound === 'function') {
        turnResult = await deps.orchestrator.handleInbound(
          sessionContext.tenantId,
          inboundEvent
        );
        if (turnResult && Array.isArray(turnResult.outbound)) {
          outboundMessages = turnResult.outbound;
        } else if (Array.isArray(turnResult)) {
          outboundMessages = turnResult;
        }
      }

      // 8. Resolve current workflow step and attach quick replies to the last response message
      let stepForQuickReplies = null;
      if (turnResult && turnResult.currentStep && typeof turnResult.currentStep === 'object') {
        stepForQuickReplies = turnResult.currentStep;
      } else if (turnResult && turnResult.step && typeof turnResult.step === 'object') {
        stepForQuickReplies = turnResult.step;
      } else if (typeof deps.getStep === 'function') {
        stepForQuickReplies = await deps.getStep(sessionContext, turnResult);
      } else if (typeof deps.currentStep === 'function') {
        stepForQuickReplies = await deps.currentStep(sessionContext, turnResult);
      } else if (deps.currentStep && typeof deps.currentStep === 'object') {
        stepForQuickReplies = deps.currentStep;
      } else if (deps.workflowDefinition && turnResult?.state?.current_step) {
        const stepName = turnResult.state.current_step;
        const def = deps.workflowDefinition;
        if (Array.isArray(def.steps)) {
          stepForQuickReplies = def.steps.find((st) => st && (st.name === stepName || st.id === stepName));
        } else if (def.steps && typeof def.steps === 'object') {
          stepForQuickReplies = def.steps[stepName];
        }
      }

      if (stepForQuickReplies && outboundMessages.length > 0) {
        const quickReplies = deriveQuickReplies(stepForQuickReplies);
        if (Array.isArray(quickReplies) && quickReplies.length > 0) {
          quickReplyRegistry.register(sessionContext.conversationId, quickReplies);
          const lastIdx = outboundMessages.length - 1;
          const lastMsg = outboundMessages[lastIdx];
          const updatedLastMsg = {
            ...lastMsg,
            quick_replies: quickReplies,
            payload: lastMsg.payload ? {
              ...lastMsg.payload,
              quick_replies: quickReplies
            } : {
              quick_replies: quickReplies
            }
          };
          outboundMessages = [
            ...outboundMessages.slice(0, lastIdx),
            updatedLastMsg
          ];
        }
      }

      const responsePayload = {
        messages: outboundMessages
      };

      // 9. Cache response for idempotency
      if (clientMessageId && typeof clientMessageId === 'string') {
        const idempotencyKey = `${sessionContext.conversationId}:${clientMessageId}`;
        idempotencyStore.set(idempotencyKey, responsePayload);
      }

      res.status(200).json(responsePayload);
    } catch (err) {
      next(err);
    }
  });

  // ----------------------------------------------------
  // OPTIONS and GET /chat/stream
  // ----------------------------------------------------
  router.options('/chat/stream', originGuard, (req, res) => {
    res.set('Allow', 'GET, OPTIONS');
    res.status(204).end();
  });

  router.get('/chat/stream', originGuard, async (req, res, next) => {
    try {
      const authHeader = req.headers && (req.headers.authorization || req.headers.Authorization);
      if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          error: 'unauthorized',
          message: 'Missing or malformed Bearer authorization token'
        });
        return;
      }

      const rawToken = authHeader.slice(7).trim();
      let sessionContext;
      try {
        sessionContext = await verifyChatTokenFn(rawToken);
      } catch (err) {
        res.status(401).json({
          error: 'unauthorized',
          message: 'Invalid or expired chat session token'
        });
        return;
      }

      req.chatSession = sessionContext;
      return streamHandler(req, res);
    } catch (err) {
      next(err);
    }
  });

  // ----------------------------------------------------
  // OPTIONS and GET /chat/transcript
  // ----------------------------------------------------
  router.options('/chat/transcript', originGuard, (req, res) => {
    res.set('Allow', 'GET, OPTIONS');
    res.status(204).end();
  });

  router.get('/chat/transcript', originGuard, async (req, res, next) => {
    try {
      const authHeader = req.headers && (req.headers.authorization || req.headers.Authorization);
      if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          error: 'unauthorized',
          message: 'Missing or malformed Bearer authorization token'
        });
        return;
      }

      const rawToken = authHeader.slice(7).trim();
      let sessionContext;
      try {
        sessionContext = await verifyChatTokenFn(rawToken);
      } catch (err) {
        const isExpired =
          (err && err.reason === 'CHAT_TOKEN_EXPIRED') ||
          (err && err.message === 'CHAT_TOKEN_EXPIRED') ||
          (err && err.code === 'CHAT_TOKEN_EXPIRED');

        if (isExpired) {
          res.status(401).json({
            error: 'CHAT_TOKEN_EXPIRED',
            message: 'Chat session token has expired'
          });
          return;
        }

        res.status(401).json({
          error: 'unauthorized',
          message: 'Invalid chat session token'
        });
        return;
      }

      const eventLog = deps.eventLog || deps.events;
      let allEvents = [];
      if (eventLog && typeof eventLog.listByConversation === 'function') {
        if (eventLog.listByConversation.length === 2) {
          allEvents = await eventLog.listByConversation(sessionContext.conversationId, {});
        } else {
          allEvents = await eventLog.listByConversation(
            sessionContext.tenantId,
            sessionContext.conversationId,
            {}
          );
        }
      }

      const messages = [];
      let lastEventId = null;

      for (const event of allEvents) {
        const eventId = event.event_id || event.id || event.eventId;
        if (eventId) {
          lastEventId = eventId;
        }

        const type = event.type || event.event_type || event.eventType;
        const isCustomer =
          type === 'message.received' ||
          (event.actor && event.actor.type === 'customer') ||
          event.role === 'customer' ||
          event.role === 'user';
        const isAssistant =
          type === 'message.sent' ||
          type === 'greeting' ||
          (event.actor && event.actor.type === 'assistant') ||
          event.role === 'assistant';

        if (isCustomer || isAssistant) {
          const role = isCustomer ? 'customer' : 'assistant';
          const text =
            event.body ||
            (event.payload && (event.payload.text || event.payload.body)) ||
            event.text ||
            '';

          messages.push({
            ...event,
            role: event.role || role,
            text: event.text || text,
            body: event.body || text,
            event_id: eventId,
            id: event.id || eventId
          });
        }
      }

      res.status(200).json({
        messages,
        last_event_id: lastEventId
      });
    } catch (err) {
      next(err);
    }
  });

  // ----------------------------------------------------
  // OPTIONS and POST /chat/ack
  // ----------------------------------------------------
  router.options('/chat/ack', originGuard, (req, res) => {
    res.set('Allow', 'POST, OPTIONS');
    res.status(204).end();
  });

  router.post('/chat/ack', originGuard, async (req, res, next) => {
    try {
      const authHeader = req.headers && (req.headers.authorization || req.headers.Authorization);
      if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          error: 'unauthorized',
          message: 'Missing or malformed Bearer authorization token'
        });
        return;
      }

      const rawToken = authHeader.slice(7).trim();
      let sessionContext;
      try {
        sessionContext = await verifyChatTokenFn(rawToken);
      } catch (err) {
        res.status(401).json({
          error: 'unauthorized',
          message: 'Invalid or expired chat session token'
        });
        return;
      }

      const body = req.body || {};
      const eventId = body.event_id || body.eventId;
      if (!eventId || typeof eventId !== 'string') {
        res.status(400).json({
          error: 'invalid_event_id',
          message: 'event_id is required'
        });
        return;
      }

      let ackResult = null;
      if (chatAdapter && typeof chatAdapter.recordReceived === 'function') {
        ackResult = chatAdapter.recordReceived({
          conversationId: sessionContext.conversationId,
          tenantId: sessionContext.tenantId,
          eventId
        });
      }

      if (ackResult && ackResult.status === 404) {
        res.status(404).json({
          error: 'not_found',
          message: 'Event not found in this conversation'
        });
        return;
      }

      if (deps.events && typeof deps.events.append === 'function') {
        await deps.events.append({
          type: 'delivery',
          status: 'RECEIVED',
          event_id: eventId,
          conversation_id: sessionContext.conversationId,
          tenant_id: sessionContext.tenantId,
          timestamp: Date.now()
        });
      }

      res.status(200).json({
        ok: true,
        status: 'RECEIVED',
        event_id: eventId
      });
    } catch (err) {
      next(err);
    }
  });

  // ----------------------------------------------------
  // OPTIONS, POST, and GET /chat/transfer
  // ----------------------------------------------------
  router.options('/chat/transfer', originGuard, (req, res) => {
    res.set('Allow', 'GET, POST, OPTIONS');
    res.status(204).end();
  });

  router.post('/chat/transfer', originGuard, async (req, res, next) => {
    try {
      const authHeader = req.headers && (req.headers.authorization || req.headers.Authorization);
      if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          error: 'unauthorized',
          message: 'Missing or malformed Bearer authorization token'
        });
        return;
      }

      const rawToken = authHeader.slice(7).trim();
      let sessionContext;
      try {
        sessionContext = await verifyChatTokenFn(rawToken);
      } catch (err) {
        res.status(401).json({
          error: 'unauthorized',
          message: 'Invalid or expired chat session token'
        });
        return;
      }

      const tenant = deps.tenant || (req.widget_config && req.widget_config.tenant) || { tenant_id: sessionContext.tenantId };
      const body = req.body || {};

      const handoffOptions = {
        tenant,
        tenantId: sessionContext.tenantId,
        conversationId: sessionContext.conversationId,
        reasonCode: body.reason_code || body.reasonCode || 'HUMAN_REQUEST',
        priority: body.priority,
        packageId: body.package_id || body.handoff_id,
        callback: body.callback,
        channel: body.channel || 'CHAT',
        locale: body.locale || sessionContext.locale || 'en'
      };

      const result = transferQueue
        ? await transferQueue.evaluateHandoff(handoffOptions)
        : await evaluateChatHandoff(handoffOptions, deps);

      if (deps.events && typeof deps.events.append === 'function') {
        await deps.events.append({
          type: 'handoff.requested',
          tenant_id: sessionContext.tenantId,
          conversation_id: sessionContext.conversationId,
          status: result.status,
          open: result.open,
          queue_position: result.queue_position,
          next_open_at: result.next_open_at,
          timestamp: Date.now()
        });
      }

      res.status(200).json({
        ok: true,
        ...result
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/chat/transfer', originGuard, async (req, res, next) => {
    try {
      const authHeader = req.headers && (req.headers.authorization || req.headers.Authorization);
      if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          error: 'unauthorized',
          message: 'Missing or malformed Bearer authorization token'
        });
        return;
      }

      const rawToken = authHeader.slice(7).trim();
      let sessionContext;
      try {
        sessionContext = await verifyChatTokenFn(rawToken);
      } catch (err) {
        res.status(401).json({
          error: 'unauthorized',
          message: 'Invalid or expired chat session token'
        });
        return;
      }

      let position = -1;
      let paused = false;

      if (transferQueue) {
        position = transferQueue.getQueuePosition(sessionContext.tenantId, sessionContext.conversationId);
        paused = transferQueue.isPaused(sessionContext.tenantId, sessionContext.conversationId);
      } else if (deps.handoffQueue) {
        position = deps.handoffQueue.position({ tenantId: sessionContext.tenantId }, sessionContext.conversationId);
      }

      res.status(200).json({
        ok: true,
        queue_position: position,
        paused,
        in_queue: position > 0
      });
    } catch (err) {
      next(err);
    }
  });

  router.options('/chat/transfer/callback', originGuard, (req, res) => {
    res.set('Allow', 'POST, OPTIONS');
    res.status(204).end();
  });

  router.post('/chat/transfer/callback', originGuard, async (req, res, next) => {
    try {
      const authHeader = req.headers && (req.headers.authorization || req.headers.Authorization);
      if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          error: 'unauthorized',
          message: 'Missing or malformed Bearer authorization token'
        });
        return;
      }

      const rawToken = authHeader.slice(7).trim();
      let sessionContext;
      try {
        sessionContext = await verifyChatTokenFn(rawToken);
      } catch (err) {
        res.status(401).json({
          error: 'unauthorized',
          message: 'Invalid or expired chat session token'
        });
        return;
      }

      const body = req.body || {};
      const tenant = deps.tenant || (req.widget_config && req.widget_config.tenant) || { tenant_id: sessionContext.tenantId };

      const handoffOptions = {
        tenant,
        tenantId: sessionContext.tenantId,
        conversationId: sessionContext.conversationId,
        reasonCode: body.reason_code || 'HUMAN_REQUEST',
        callback: {
          number: body.number || body.phone,
          preferred_time: body.preferred_time || body.preferredTime,
          channel: body.channel || 'VOICE'
        },
        channel: 'CHAT',
        locale: body.locale || sessionContext.locale || 'en'
      };

      const result = transferQueue
        ? await transferQueue.evaluateHandoff(handoffOptions)
        : await evaluateChatHandoff(handoffOptions, deps);

      res.status(200).json({
        ok: true,
        ...result
      });
    } catch (err) {
      next(err);
    }
  });

  // Mount optional callback sub-router
  if (deps.callbackService) {
    const { createChatCallbackRouter } = require('./callback');
    router.use(createChatCallbackRouter(deps.callbackService, { originGuard }));
  }

  return router;
}

module.exports = {
  createChatRoutes,
  GREETING_NEW,
  GREETING_RESUMED,
  deriveQuickReplies,
  createQuickReplyRegistry,
  createChatTransferQueue,
  evaluateChatHandoff
};