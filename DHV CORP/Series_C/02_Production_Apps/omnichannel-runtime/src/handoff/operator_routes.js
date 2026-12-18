'use strict';

const express = require('express');
const crypto = require('crypto');

const OPERATOR_PERMISSIONS = Object.freeze({
  READ: 'handoff.read',
  ACCEPT: 'handoff.accept',
  REPLY: 'conversation.reply',
});

const HANDOFF_STATUS = Object.freeze({
  QUEUED: 'queued',
  ACCEPTED: 'accepted',
  RELEASED: 'released',
});

function createOperatorRouter(deps) {
  const {
    handoffStore,
    conversationStore,
    auditLogger,
    authenticateOperator,
    authorize,
    clock = () => new Date(),
    idGenerator = () => crypto.randomUUID(),
  } = deps || {};

  if (!handoffStore) throw new Error('operator_routes: handoffStore is required');
  if (!conversationStore) throw new Error('operator_routes: conversationStore is required');
  if (!auditLogger) throw new Error('operator_routes: auditLogger is required');
  if (typeof authenticateOperator !== 'function') {
    throw new Error('operator_routes: authenticateOperator is required');
  }
  if (typeof authorize !== 'function') {
    throw new Error('operator_routes: authorize is required');
  }

  const router = express.Router();

  router.use(authenticateOperator);

  function principalTenantId(req) {
    const principal = req.principal || req.operator || req.user;
    if (!principal || typeof principal !== 'object') {
      return null;
    }
    const tenantId = principal.tenantId || principal.tenant_id;
    if (typeof tenantId !== 'string' || tenantId.length === 0) {
      return null;
    }
    return tenantId;
  }

  function principalId(req) {
    const principal = req.principal || req.operator || req.user;
    if (!principal || typeof principal !== 'object') {
      return null;
    }
    const id = principal.id || principal.operatorId || principal.operator_id || principal.sub;
    return typeof id === 'string' && id.length > 0 ? id : null;
  }

  function requireTenant(req, res, next) {
    const tenantId = principalTenantId(req);
    if (!tenantId) {
      res.status(401).json({ error: 'unauthenticated', message: 'Authenticated principal is missing a tenant.' });
      return;
    }
    req.tenantId = tenantId;
    next();
  }

  function requirePermission(permission) {
    return function permissionMiddleware(req, res, next) {
      const tenantId = principalTenantId(req);
      if (!tenantId) {
        res.status(401).json({ error: 'unauthenticated', message: 'Authenticated principal is missing a tenant.' });
        return;
      }
      req.tenantId = tenantId;
      Promise.resolve(authorize(req, permission, { tenantId }))
        .then((allowed) => {
          if (!allowed) {
            res.status(403).json({ error: 'forbidden', message: `Missing permission: ${permission}` });
            return;
          }
          next();
        })
        .catch(next);
    };
  }

  function audit(req, action, outcome, details) {
    const entry = {
      action,
      outcome,
      tenantId: req.tenantId || principalTenantId(req),
      operatorId: principalId(req),
      method: req.method,
      path: req.originalUrl || req.path,
      requestId: req.id || req.requestId || null,
      timestamp: clock().toISOString(),
      details: details || {},
    };
    try {
      const result = auditLogger.record(entry);
      if (result && typeof result.catch === 'function') {
        result.catch(() => {});
      }
    } catch (err) {
      // Auditing must never break the request path; failures are swallowed here.
    }
  }

  function parseHandoffId(req) {
    const raw = req.params && req.params.id;
    if (typeof raw !== 'string' || raw.trim().length === 0) {
      return null;
    }
    return raw.trim();
  }

  function parseConversationId(req) {
    const raw = req.params && req.params.id;
    if (typeof raw !== 'string' || raw.trim().length === 0) {
      return null;
    }
    return raw.trim();
  }

  function normalizeMessageBody(body) {
    if (!body || typeof body !== 'object') {
      return null;
    }
    const text = body.text !== undefined ? body.text : body.message;
    if (typeof text !== 'string') {
      return null;
    }
    const trimmed = text.trim();
    if (trimmed.length === 0) {
      return null;
    }
    return { text: trimmed };
  }

  router.get(
    '/operator/queue',
    requirePermission(OPERATOR_PERMISSIONS.READ),
    async function listQueue(req, res, next) {
      try {
        const tenantId = req.tenantId;
        const status = typeof req.query.status === 'string' && req.query.status.length > 0
          ? req.query.status
          : HANDOFF_STATUS.QUEUED;
        const limit = Number.isFinite(Number(req.query.limit)) ? Math.max(1, Math.min(200, Number(req.query.limit))) : 50;
        const cursor = typeof req.query.cursor === 'string' && req.query.cursor.length > 0 ? req.query.cursor : null;

        const result = await handoffStore.listByTenant(tenantId, { status, limit, cursor });
        const items = Array.isArray(result) ? result : (result && Array.isArray(result.items) ? result.items : []);
        const nextCursor = Array.isArray(result) ? null : (result && result.nextCursor ? result.nextCursor : null);

        audit(req, 'handoff.queue.list', 'success', { status, limit, count: items.length });
        res.status(200).json({ items, nextCursor });
      } catch (err) {
        audit(req, 'handoff.queue.list', 'error', { message: err && err.message });
        next(err);
      }
    }
  );

  router.get(
    '/operator/handoffs/:id',
    requirePermission(OPERATOR_PERMISSIONS.READ),
    async function getHandoffPackage(req, res, next) {
      const handoffId = parseHandoffId(req);
      if (!handoffId) {
        audit(req, 'handoff.package.read', 'error', { reason: 'invalid_id' });
        res.status(400).json({ error: 'invalid_request', message: 'A valid handoff id is required.' });
        return;
      }
      try {
        const tenantId = req.tenantId;
        const handoff = await handoffStore.getById(tenantId, handoffId);
        if (!handoff) {
          audit(req, 'handoff.package.read', 'denied', { handoffId, reason: 'not_found_or_cross_tenant' });
          res.status(404).json({ error: 'not_found', message: 'Handoff not found.' });
          return;
        }
        const conversation = handoff.conversationId
          ? await conversationStore.getById(tenantId, handoff.conversationId)
          : null;
        const messages = handoff.conversationId
          ? await conversationStore.listMessages(tenantId, handoff.conversationId, { limit: 200 })
          : [];

        audit(req, 'handoff.package.read', 'success', { handoffId });
        res.status(200).json({
          handoff,
          conversation: conversation || null,
          messages: Array.isArray(messages) ? messages : [],
        });
      } catch (err) {
        audit(req, 'handoff.package.read', 'error', { handoffId, message: err && err.message });
        next(err);
      }
    }
  );

  router.post(
    '/operator/handoffs/:id/accept',
    requirePermission(OPERATOR_PERMISSIONS.ACCEPT),
    async function acceptHandoff(req, res, next) {
      const handoffId = parseHandoffId(req);
      if (!handoffId) {
        audit(req, 'handoff.accept', 'error', { reason: 'invalid_id' });
        res.status(400).json({ error: 'invalid_request', message: 'A valid handoff id is required.' });
        return;
      }
      try {
        const tenantId = req.tenantId;
        const operatorId = principalId(req);
        if (!operatorId) {
          audit(req, 'handoff.accept', 'error', { handoffId, reason: 'missing_operator_id' });
          res.status(401).json({ error: 'unauthenticated', message: 'Authenticated principal is missing an operator id.' });
          return;
        }

        const existing = await handoffStore.getById(tenantId, handoffId);
        if (!existing) {
          audit(req, 'handoff.accept', 'denied', { handoffId, reason: 'not_found_or_cross_tenant' });
          res.status(404).json({ error: 'not_found', message: 'Handoff not found.' });
          return;
        }

        if (existing.status === HANDOFF_STATUS.ACCEPTED) {
          if (existing.assignedOperatorId && existing.assignedOperatorId !== operatorId) {
            audit(req, 'handoff.accept', 'denied', { handoffId, reason: 'already_assigned' });
            res.status(409).json({ error: 'conflict', message: 'Handoff is already assigned to another operator.' });
            return;
          }
          audit(req, 'handoff.accept', 'success', { handoffId, idempotent: true });
          res.status(200).json({ handoff: existing });
          return;
        }

        if (existing.status !== HANDOFF_STATUS.QUEUED) {
          audit(req, 'handoff.accept', 'denied', { handoffId, reason: 'invalid_state', status: existing.status });
          res.status(409).json({ error: 'conflict', message: `Handoff cannot be accepted from status: ${existing.status}` });
          return;
        }

        const accepted = await handoffStore.accept(tenantId, handoffId, {
          operatorId,
          acceptedAt: clock().toISOString(),
        });

        if (!accepted) {
          audit(req, 'handoff.accept', 'denied', { handoffId, reason: 'race_lost' });
          res.status(409).json({ error: 'conflict', message: 'Handoff was accepted by another operator.' });
          return;
        }

        audit(req, 'handoff.accept', 'success', { handoffId });
        res.status(200).json({ handoff: accepted });
      } catch (err) {
        audit(req, 'handoff.accept', 'error', { handoffId, message: err && err.message });
        next(err);
      }
    }
  );

  router.post(
    '/operator/conversations/:id/messages',
    requirePermission(OPERATOR_PERMISSIONS.REPLY),
    async function postConversationMessage(req, res, next) {
      const conversationId = parseConversationId(req);
      if (!conversationId) {
        audit(req, 'conversation.message.create', 'error', { reason: 'invalid_id' });
        res.status(400).json({ error: 'invalid_request', message: 'A valid conversation id is required.' });
        return;
      }
      const normalized = normalizeMessageBody(req.body);
      if (!normalized) {
        audit(req, 'conversation.message.create', 'error', { conversationId, reason: 'invalid_body' });
        res.status(400).json({ error: 'invalid_request', message: 'A non-empty message text is required.' });
        return;
      }
      try {
        const tenantId = req.tenantId;
        const operatorId = principalId(req);
        if (!operatorId) {
          audit(req, 'conversation.message.create', 'error', { conversationId, reason: 'missing_operator_id' });
          res.status(401).json({ error: 'unauthenticated', message: 'Authenticated principal is missing an operator id.' });
          return;
        }

        const conversation = await conversationStore.getById(tenantId, conversationId);
        if (!conversation) {
          audit(req, 'conversation.message.create', 'denied', { conversationId, reason: 'not_found_or_cross_tenant' });
          res.status(404).json({ error: 'not_found', message: 'Conversation not found.' });
          return;
        }

        const message = await conversationStore.appendMessage(tenantId, conversationId, {
          id: idGenerator(),
          authorType: 'operator',
          authorId: operatorId,
          text: normalized.text,
          createdAt: clock().toISOString(),
        });

        audit(req, 'conversation.message.create', 'success', { conversationId, messageId: message && message.id });
        res.status(201).json({ message });
      } catch (err) {
        audit(req, 'conversation.message.create', 'error', { conversationId, message: err && err.message });
        next(err);
      }
    }
  );

  router.post(
    '/operator/conversations/:id/release',
    requirePermission(OPERATOR_PERMISSIONS.REPLY),
    async function releaseConversation(req, res, next) {
      const conversationId = parseConversationId(req);
      if (!conversationId) {
        audit(req, 'conversation.release', 'error', { reason: 'invalid_id' });
        res.status(400).json({ error: 'invalid_request', message: 'A valid conversation id is required.' });
        return;
      }
      try {
        const tenantId = req.tenantId;
        const operatorId = principalId(req);
        if (!operatorId) {
          audit(req, 'conversation.release', 'error', { conversationId, reason: 'missing_operator_id' });
          res.status(401).json({ error: 'unauthenticated', message: 'Authenticated principal is missing an operator id.' });
          return;
        }

        const conversation = await conversationStore.getById(tenantId, conversationId);
        if (!conversation) {
          audit(req, 'conversation.release', 'denied', { conversationId, reason: 'not_found_or_cross_tenant' });
          res.status(404).json({ error: 'not_found', message: 'Conversation not found.' });
          return;
        }

        if (conversation.assignedOperatorId && conversation.assignedOperatorId !== operatorId) {
          audit(req, 'conversation.release', 'denied', { conversationId, reason: 'not_assignee' });
          res.status(403).json({ error: 'forbidden', message: 'Conversation is assigned to another operator.' });
          return;
        }

        const released = await conversationStore.release(tenantId, conversationId, {
          operatorId,
          releasedAt: clock().toISOString(),
        });

        if (!released) {
          audit(req, 'conversation.release', 'denied', { conversationId, reason: 'release_failed' });
          res.status(409).json({ error: 'conflict', message: 'Conversation could not be released.' });
          return;
        }

        audit(req, 'conversation.release', 'success', { conversationId });
        res.status(200).json({ conversation: released });
      } catch (err) {
        audit(req, 'conversation.release', 'error', { conversationId, message: err && err.message });
        next(err);
      }
    }
  );

  return router;
}

module.exports = {
  createOperatorRouter,
  OPERATOR_PERMISSIONS,
  HANDOFF_STATUS,
};