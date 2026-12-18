'use strict';

const { randomUUID } = require('crypto');

const STATES = Object.freeze({
  WAITING: 'WAITING',
  ASSIGNED: 'ASSIGNED',
  COMPLETED: 'COMPLETED',
  ABANDONED: 'ABANDONED',
});

const TYPES = Object.freeze({
  HANDOFF: 'HANDOFF',
  REVIEW: 'REVIEW',
});

const ERR = Object.freeze({
  NOT_FOUND: 'NOT_FOUND',
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  INVALID_STATE: 'INVALID_STATE',
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
});

class HandoffError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'HandoffError';
    this.code = code;
  }
}

function tenantIdOf(tenantCtx) {
  if (!tenantCtx || typeof tenantCtx !== 'object') {
    throw new HandoffError(ERR.INVALID_ARGUMENT, 'tenantCtx is required');
  }
  const id = tenantCtx.tenantId != null ? tenantCtx.tenantId : tenantCtx.tenant_id;
  if (id == null || id === '') {
    throw new HandoffError(ERR.INVALID_ARGUMENT, 'tenantCtx.tenantId is required');
  }
  return String(id);
}

function operatorIdOf(operatorId) {
  if (operatorId == null || operatorId === '') {
    throw new HandoffError(ERR.INVALID_ARGUMENT, 'operatorId is required');
  }
  return String(operatorId);
}

function normalizeType(type) {
  if (type == null || type === '') {
    throw new HandoffError(ERR.INVALID_ARGUMENT, 'type is required');
  }
  const t = String(type).toUpperCase();
  if (t !== TYPES.HANDOFF && t !== TYPES.REVIEW) {
    throw new HandoffError(ERR.INVALID_ARGUMENT, `invalid type: ${type}`);
  }
  return t;
}

function normalizePriority(priority) {
  if (priority == null || priority === '') return 0;
  const n = Number(priority);
  if (!Number.isFinite(n)) {
    throw new HandoffError(ERR.INVALID_ARGUMENT, `invalid priority: ${priority}`);
  }
  return n;
}

function normalizeState(state) {
  if (state == null || state === '') return null;
  const s = String(state).toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(STATES, s)) {
    throw new HandoffError(ERR.INVALID_ARGUMENT, `invalid state: ${state}`);
  }
  return s;
}

function cloneItem(item) {
  return {
    id: item.id,
    tenantId: item.tenantId,
    conversationId: item.conversationId,
    type: item.type,
    priority: item.priority,
    packageId: item.packageId,
    state: item.state,
    operatorId: item.operatorId,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    assignedAt: item.assignedAt,
    completedAt: item.completedAt,
    abandonedAt: item.abandonedAt,
    seq: item.seq,
  };
}

class HandoffQueue {
  constructor(options = {}) {
    this._items = new Map();
    this._byConversationType = new Map();
    this._events = [];
    this._seq = 0;
    this._clock = typeof options.clock === 'function' ? options.clock : () => new Date().toISOString();
    this._idFactory = typeof options.idFactory === 'function' ? options.idFactory : () => randomUUID();
  }

  _now() {
    return this._clock();
  }

  _emit(type, payload) {
    const event = {
      id: this._idFactory(),
      type,
      tenantId: payload.tenantId,
      itemId: payload.itemId,
      conversationId: payload.conversationId,
      operatorId: payload.operatorId != null ? payload.operatorId : null,
      state: payload.state,
      at: this._now(),
    };
    this._events.push(event);
    return event;
  }

  _dedupeKey(tenantId, conversationId, type) {
    return `${tenantId}\u0000${conversationId}\u0000${type}`;
  }

  _getTenantItem(tenantCtx, itemId) {
    const tenantId = tenantIdOf(tenantCtx);
    if (itemId == null || itemId === '') {
      throw new HandoffError(ERR.INVALID_ARGUMENT, 'itemId is required');
    }
    const item = this._items.get(String(itemId));
    if (!item || item.tenantId !== tenantId) {
      throw new HandoffError(ERR.NOT_FOUND, 'handoff item not found');
    }
    return item;
  }

  enqueue(tenantCtx, input = {}) {
    const tenantId = tenantIdOf(tenantCtx);
    const conversationId = input.conversationId;
    if (conversationId == null || conversationId === '') {
      throw new HandoffError(ERR.INVALID_ARGUMENT, 'conversationId is required');
    }
    const type = normalizeType(input.type);
    const priority = normalizePriority(input.priority);
    const packageId = input.packageId != null ? input.packageId : null;

    const key = this._dedupeKey(tenantId, String(conversationId), type);
    const existingId = this._byConversationType.get(key);
    if (existingId) {
      const existing = this._items.get(existingId);
      if (existing) {
        return cloneItem(existing);
      }
    }

    this._seq += 1;
    const now = this._now();
    const item = {
      id: this._idFactory(),
      tenantId,
      conversationId: String(conversationId),
      type,
      priority,
      packageId,
      state: STATES.WAITING,
      operatorId: null,
      createdAt: now,
      updatedAt: now,
      assignedAt: null,
      completedAt: null,
      abandonedAt: null,
      seq: this._seq,
    };

    this._items.set(item.id, item);
    this._byConversationType.set(key, item.id);
    this._emit('handoff.requested', {
      tenantId,
      itemId: item.id,
      conversationId: item.conversationId,
      state: item.state,
    });

    return cloneItem(item);
  }

  accept(tenantCtx, itemId, operatorId) {
    const item = this._getTenantItem(tenantCtx, itemId);
    const opId = operatorIdOf(operatorId);

    if (item.state === STATES.ASSIGNED) {
      if (item.operatorId === opId) {
        return cloneItem(item);
      }
      throw new HandoffError(ERR.IDEMPOTENCY_CONFLICT, 'handoff item already assigned');
    }

    if (item.state !== STATES.WAITING) {
      throw new HandoffError(ERR.INVALID_STATE, `cannot accept item in state ${item.state}`);
    }

    const now = this._now();
    item.state = STATES.ASSIGNED;
    item.operatorId = opId;
    item.assignedAt = now;
    item.updatedAt = now;

    this._emit('handoff.accepted', {
      tenantId: item.tenantId,
      itemId: item.id,
      conversationId: item.conversationId,
      operatorId: opId,
      state: item.state,
    });

    return cloneItem(item);
  }

  release(tenantCtx, itemId, operatorId) {
    const item = this._getTenantItem(tenantCtx, itemId);
    const opId = operatorId != null && operatorId !== '' ? String(operatorId) : null;

    if (item.state !== STATES.ASSIGNED) {
      throw new HandoffError(ERR.INVALID_STATE, `cannot release item in state ${item.state}`);
    }
    if (opId != null && item.operatorId !== opId) {
      throw new HandoffError(ERR.IDEMPOTENCY_CONFLICT, 'handoff item assigned to another operator');
    }

    const now = this._now();
    item.state = STATES.WAITING;
    item.operatorId = null;
    item.assignedAt = null;
    item.updatedAt = now;

    this._emit('handoff.released', {
      tenantId: item.tenantId,
      itemId: item.id,
      conversationId: item.conversationId,
      operatorId: opId,
      state: item.state,
    });

    return cloneItem(item);
  }

  complete(tenantCtx, itemId, operatorId) {
    const item = this._getTenantItem(tenantCtx, itemId);
    const opId = operatorId != null && operatorId !== '' ? String(operatorId) : null;

    if (item.state === STATES.COMPLETED) {
      return cloneItem(item);
    }
    if (item.state !== STATES.ASSIGNED) {
      throw new HandoffError(ERR.INVALID_STATE, `cannot complete item in state ${item.state}`);
    }
    if (opId != null && item.operatorId !== opId) {
      throw new HandoffError(ERR.IDEMPOTENCY_CONFLICT, 'handoff item assigned to another operator');
    }

    const now = this._now();
    item.state = STATES.COMPLETED;
    item.completedAt = now;
    item.updatedAt = now;

    this._emit('handoff.completed', {
      tenantId: item.tenantId,
      itemId: item.id,
      conversationId: item.conversationId,
      operatorId: item.operatorId,
      state: item.state,
    });

    return cloneItem(item);
  }

  abandon(tenantCtx, itemId, operatorId) {
    const item = this._getTenantItem(tenantCtx, itemId);
    const opId = operatorId != null && operatorId !== '' ? String(operatorId) : null;

    if (item.state === STATES.ABANDONED) {
      return cloneItem(item);
    }
    if (item.state === STATES.COMPLETED) {
      throw new HandoffError(ERR.INVALID_STATE, 'cannot abandon completed item');
    }
    if (item.state === STATES.ASSIGNED && opId != null && item.operatorId !== opId) {
      throw new HandoffError(ERR.IDEMPOTENCY_CONFLICT, 'handoff item assigned to another operator');
    }

    const now = this._now();
    item.state = STATES.ABANDONED;
    item.abandonedAt = now;
    item.updatedAt = now;

    this._emit('handoff.abandoned', {
      tenantId: item.tenantId,
      itemId: item.id,
      conversationId: item.conversationId,
      operatorId: opId,
      state: item.state,
    });

    return cloneItem(item);
  }

  list(tenantCtx, filter = {}) {
    const tenantId = tenantIdOf(tenantCtx);
    const state = normalizeState(filter.state);
    const out = [];
    for (const item of this._items.values()) {
      if (item.tenantId !== tenantId) continue;
      if (state && item.state !== state) continue;
      out.push(cloneItem(item));
    }
    out.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return a.seq - b.seq;
    });
    return out;
  }

  position(tenantCtx, conversationId) {
    const tenantId = tenantIdOf(tenantCtx);
    if (conversationId == null || conversationId === '') {
      throw new HandoffError(ERR.INVALID_ARGUMENT, 'conversationId is required');
    }
    const waiting = [];
    for (const item of this._items.values()) {
      if (item.tenantId !== tenantId) continue;
      if (item.state !== STATES.WAITING) continue;
      waiting.push(item);
    }
    waiting.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return a.seq - b.seq;
    });
    const idx = waiting.findIndex((i) => i.conversationId === String(conversationId));
    if (idx === -1) return -1;
    return idx + 1;
  }

  get(tenantCtx, itemId) {
    return cloneItem(this._getTenantItem(tenantCtx, itemId));
  }

  events(tenantCtx) {
    const tenantId = tenantIdOf(tenantCtx);
    return this._events
      .filter((e) => e.tenantId === tenantId)
      .map((e) => ({ ...e }));
  }
}

module.exports = {
  HandoffQueue,
  HandoffError,
  STATES,
  TYPES,
  ERR,
};