'use strict';

const crypto = require('crypto');

const OPEN = 'OPEN';
const ACKNOWLEDGED = 'ACKNOWLEDGED';
const RESOLVED = 'RESOLVED';

const CRITICAL = 'CRITICAL';
const PENDING_HUMAN = 'PENDING_HUMAN';
const CONVERSATION_OPEN = 'OPEN';

function nowIso() {
  return new Date().toISOString();
}

function makeId(prefix) {
  return `${prefix}_${crypto.randomBytes(12).toString('hex')}`;
}

function normalizeReasonCode(reasonCode) {
  if (reasonCode === undefined || reasonCode === null) {
    throw new Error('reason_code is required');
  }
  const value = String(reasonCode).trim();
  if (!value) {
    throw new Error('reason_code is required');
  }
  return value;
}

function normalizeSeverity(severity) {
  if (severity === undefined || severity === null) {
    return 'MEDIUM';
  }
  const value = String(severity).trim().toUpperCase();
  if (!value) {
    return 'MEDIUM';
  }
  return value;
}

function normalizeTenantId(tenantCtx) {
  if (!tenantCtx || typeof tenantCtx !== 'object') {
    throw new Error('tenantCtx is required');
  }
  const tenantId = tenantCtx.tenantId || tenantCtx.tenant_id;
  if (!tenantId) {
    throw new Error('tenantCtx.tenantId is required');
  }
  return String(tenantId);
}

class EscalationService {
  constructor({ repos, events } = {}) {
    if (!repos || typeof repos !== 'object') {
      throw new Error('repos is required');
    }
    if (!repos.escalations || typeof repos.escalations !== 'object') {
      throw new Error('repos.escalations is required');
    }
    if (!repos.conversations || typeof repos.conversations !== 'object') {
      throw new Error('repos.conversations is required');
    }
    this.repos = repos;
    this.events = events || null;
  }

  async _listOpenEscalations(tenantId, conversationId, reasonCode) {
    const repo = this.repos.escalations;
    if (typeof repo.list === 'function') {
      const all = await repo.list({ tenantId, conversationId, reasonCode, status: OPEN });
      if (Array.isArray(all)) {
        return all.filter(
          (doc) =>
            doc &&
            doc.tenantId === tenantId &&
            doc.conversationId === conversationId &&
            doc.reason_code === reasonCode &&
            doc.status === OPEN
        );
      }
    }
    if (typeof repo.find === 'function') {
      const found = await repo.find({ tenantId, conversationId, reason_code: reasonCode, status: OPEN });
      if (Array.isArray(found)) {
        return found.filter(
          (doc) =>
            doc &&
            doc.tenantId === tenantId &&
            doc.conversationId === conversationId &&
            doc.reason_code === reasonCode &&
            doc.status === OPEN
        );
      }
      if (found) {
        return [found];
      }
    }
    if (typeof repo.get === 'function') {
      const key = `${tenantId}:${conversationId}:${reasonCode}`;
      const found = await repo.get(key);
      if (found && found.status === OPEN) {
        return [found];
      }
    }
    return [];
  }

  async _emit(event) {
    if (!this.events) {
      return;
    }
    if (typeof this.events.emit === 'function') {
      await this.events.emit(event);
      return;
    }
    if (typeof this.events.publish === 'function') {
      await this.events.publish(event);
      return;
    }
    if (typeof this.events.append === 'function') {
      await this.events.append(event);
      return;
    }
    if (typeof this.events.push === 'function') {
      await this.events.push(event);
    }
  }

  async raise(tenantCtx, { conversationId, reason_code, severity, details } = {}) {
    const tenantId = normalizeTenantId(tenantCtx);
    if (!conversationId) {
      throw new Error('conversationId is required');
    }
    const reasonCode = normalizeReasonCode(reason_code);
    const normalizedSeverity = normalizeSeverity(severity);

    const existing = await this._listOpenEscalations(tenantId, conversationId, reasonCode);
    if (existing.length > 0) {
      const doc = existing[0];
      if (normalizedSeverity === CRITICAL) {
        await this._moveConversationToPendingHuman(tenantId, conversationId);
      }
      return doc;
    }

    const timestamp = nowIso();
    const escalation = {
      escalation_id: makeId('esc'),
      tenantId,
      conversationId,
      reason_code: reasonCode,
      severity: normalizedSeverity,
      details: details === undefined ? null : details,
      status: OPEN,
      created_at: timestamp,
      updated_at: timestamp,
      acknowledged_at: null,
      resolved_at: null,
    };

    const repo = this.repos.escalations;
    if (typeof repo.create === 'function') {
      await repo.create(escalation);
    } else if (typeof repo.insert === 'function') {
      await repo.insert(escalation);
    } else if (typeof repo.save === 'function') {
      await repo.save(escalation);
    } else if (typeof repo.put === 'function') {
      await repo.put(escalation.escalation_id, escalation);
    } else if (typeof repo.set === 'function') {
      await repo.set(escalation.escalation_id, escalation);
    } else {
      throw new Error('repos.escalations does not support create/insert/save/put/set');
    }

    await this._emit({
      type: 'escalation.raised',
      tenantId,
      conversationId,
      escalation_id: escalation.escalation_id,
      reason_code: reasonCode,
      severity: normalizedSeverity,
      details: escalation.details,
      occurred_at: timestamp,
    });

    if (normalizedSeverity === CRITICAL) {
      await this._moveConversationToPendingHuman(tenantId, conversationId);
    }

    return escalation;
  }

  async _moveConversationToPendingHuman(tenantId, conversationId) {
    const repo = this.repos.conversations;
    let conversation = null;
    if (typeof repo.get === 'function') {
      conversation = await repo.get(conversationId);
    }
    if (!conversation) {
      return null;
    }
    if (conversation.status === PENDING_HUMAN) {
      return conversation;
    }
    const updated = Object.assign({}, conversation, {
      status: PENDING_HUMAN,
      updated_at: nowIso(),
    });
    if (typeof repo.update === 'function') {
      await repo.update(conversationId, updated);
    } else if (typeof repo.save === 'function') {
      await repo.save(updated);
    } else if (typeof repo.put === 'function') {
      await repo.put(conversationId, updated);
    } else if (typeof repo.set === 'function') {
      await repo.set(conversationId, updated);
    }
    return updated;
  }

  async _getEscalation(tenantId, escalationId) {
    const repo = this.repos.escalations;
    let doc = null;
    if (typeof repo.get === 'function') {
      doc = await repo.get(escalationId);
    }
    if (!doc && typeof repo.findById === 'function') {
      doc = await repo.findById(escalationId);
    }
    if (!doc) {
      return null;
    }
    if (doc.tenantId !== tenantId) {
      return null;
    }
    return doc;
  }

  async _persistEscalation(doc) {
    const repo = this.repos.escalations;
    if (typeof repo.update === 'function') {
      await repo.update(doc.escalation_id, doc);
    } else if (typeof repo.save === 'function') {
      await repo.save(doc);
    } else if (typeof repo.put === 'function') {
      await repo.put(doc.escalation_id, doc);
    } else if (typeof repo.set === 'function') {
      await repo.set(doc.escalation_id, doc);
    }
  }

  async acknowledge(tenantCtx, { escalationId, escalation_id } = {}) {
    const tenantId = normalizeTenantId(tenantCtx);
    const id = escalationId || escalation_id;
    if (!id) {
      throw new Error('escalationId is required');
    }
    const doc = await this._getEscalation(tenantId, id);
    if (!doc) {
      const err = new Error('NOT_FOUND');
      err.code = 'NOT_FOUND';
      throw err;
    }
    if (doc.status === RESOLVED) {
      return doc;
    }
    const timestamp = nowIso();
    const updated = Object.assign({}, doc, {
      status: ACKNOWLEDGED,
      acknowledged_at: doc.acknowledged_at || timestamp,
      updated_at: timestamp,
    });
    await this._persistEscalation(updated);
    await this._emit({
      type: 'escalation.acknowledged',
      tenantId,
      conversationId: updated.conversationId,
      escalation_id: updated.escalation_id,
      reason_code: updated.reason_code,
      severity: updated.severity,
      occurred_at: timestamp,
    });
    return updated;
  }

  async resolve(tenantCtx, { escalationId, escalation_id } = {}) {
    const tenantId = normalizeTenantId(tenantCtx);
    const id = escalationId || escalation_id;
    if (!id) {
      throw new Error('escalationId is required');
    }
    const doc = await this._getEscalation(tenantId, id);
    if (!doc) {
      const err = new Error('NOT_FOUND');
      err.code = 'NOT_FOUND';
      throw err;
    }
    if (doc.status === RESOLVED) {
      return doc;
    }
    const timestamp = nowIso();
    const updated = Object.assign({}, doc, {
      status: RESOLVED,
      resolved_at: timestamp,
      updated_at: timestamp,
    });
    await this._persistEscalation(updated);
    await this._emit({
      type: 'escalation.resolved',
      tenantId,
      conversationId: updated.conversationId,
      escalation_id: updated.escalation_id,
      reason_code: updated.reason_code,
      severity: updated.severity,
      occurred_at: timestamp,
    });
    return updated;
  }
}

module.exports = {
  EscalationService,
  OPEN,
  ACKNOWLEDGED,
  RESOLVED,
  CRITICAL,
  PENDING_HUMAN,
  CONVERSATION_OPEN,
};