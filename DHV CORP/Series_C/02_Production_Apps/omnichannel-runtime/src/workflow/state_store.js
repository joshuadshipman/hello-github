'use strict';

const { randomUUID } = require('crypto');

const WORKFLOW_STATE_SCHEMA = {
  type: 'object',
  required: ['tenantId', 'conversationId', 'workflowId', 'version', 'step', 'fields', 'status', 'createdAt', 'updatedAt'],
  properties: {
    tenantId: { type: 'string', minLength: 1 },
    conversationId: { type: 'string', minLength: 1 },
    workflowId: { type: 'string', minLength: 1 },
    version: { type: 'string', minLength: 1 },
    step: { type: 'string', minLength: 1 },
    status: { type: 'string', enum: ['active', 'completed', 'abandoned', 'escalated'] },
    fields: {
      type: 'object',
      additionalProperties: {
        type: 'object',
        required: ['name', 'value', 'confirmed', 'sourceEventId', 'updatedAt'],
        properties: {
          name: { type: 'string', minLength: 1 },
          value: {},
          confirmed: { type: 'boolean' },
          sourceEventId: { type: ['string', 'null'] },
          updatedAt: { type: 'string', minLength: 1 }
        }
      }
    },
    createdAt: { type: 'string', minLength: 1 },
    updatedAt: { type: 'string', minLength: 1 }
  }
};

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateAgainstSchema(doc, schema, path) {
  const errors = [];
  const base = path || 'workflow_state';

  if (!isPlainObject(doc)) {
    errors.push(`${base} must be an object`);
    return errors;
  }

  if (Array.isArray(schema.required)) {
    for (const key of schema.required) {
      if (!Object.prototype.hasOwnProperty.call(doc, key)) {
        errors.push(`${base}.${key} is required`);
      }
    }
  }

  if (isPlainObject(schema.properties)) {
    for (const [key, propSchema] of Object.entries(schema.properties)) {
      if (!Object.prototype.hasOwnProperty.call(doc, key)) {
        continue;
      }
      const value = doc[key];
      const propPath = `${base}.${key}`;

      if (Array.isArray(propSchema.type)) {
        const actual = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
        if (!propSchema.type.includes(actual)) {
          errors.push(`${propPath} must be one of [${propSchema.type.join(', ')}]`);
          continue;
        }
      } else if (propSchema.type) {
        const actual = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
        if (actual !== propSchema.type) {
          errors.push(`${propPath} must be of type ${propSchema.type}`);
          continue;
        }
      }

      if (propSchema.type === 'string' && typeof value === 'string') {
        if (typeof propSchema.minLength === 'number' && value.length < propSchema.minLength) {
          errors.push(`${propPath} must have length >= ${propSchema.minLength}`);
        }
        if (Array.isArray(propSchema.enum) && !propSchema.enum.includes(value)) {
          errors.push(`${propPath} must be one of [${propSchema.enum.join(', ')}]`);
        }
      }

      if (propSchema.type === 'object' && isPlainObject(value)) {
        if (isPlainObject(propSchema.additionalProperties)) {
          for (const [childKey, childValue] of Object.entries(value)) {
            errors.push(...validateAgainstSchema(childValue, propSchema.additionalProperties, `${propPath}.${childKey}`));
          }
        }
      }
    }
  }

  return errors;
}

function assertValidState(doc) {
  const errors = validateAgainstSchema(doc, WORKFLOW_STATE_SCHEMA, 'workflow_state');
  if (errors.length > 0) {
    const err = new Error(`Invalid workflow state: ${errors.join('; ')}`);
    err.code = 'INVALID_STATE';
    err.details = errors;
    throw err;
  }
}

function notFoundError(tenantId, id) {
  const err = new Error(`Workflow state not found for tenant ${tenantId} and id ${id}`);
  err.code = 'NOT_FOUND';
  return err;
}

function createWorkflowStateStore(options) {
  const opts = options || {};
  const repos = opts.repos || {};
  const clock = opts.clock || { now: () => new Date().toISOString() };
  const ids = opts.ids || { next: () => randomUUID() };

  const store = repos.workflowState || repos.workflowStates || repos.state || null;

  const memory = new Map();

  function now() {
    const value = clock.now();
    return value instanceof Date ? value.toISOString() : String(value);
  }

  function nextId() {
    return ids.next();
  }

  function keyFor(tenantId, id) {
    return `${tenantId}::${id}`;
  }

  function clone(doc) {
    return JSON.parse(JSON.stringify(doc));
  }

  function persist(doc) {
    assertValidState(doc);
    if (store && typeof store.save === 'function') {
      store.save(doc);
    } else if (store && typeof store.put === 'function') {
      store.put(doc);
    } else {
      memory.set(keyFor(doc.tenantId, doc.conversationId), clone(doc));
    }
    return clone(doc);
  }

  function load(tenantId, id) {
    if (store && typeof store.get === 'function') {
      const found = store.get(tenantId, id);
      return found ? clone(found) : null;
    }
    if (store && typeof store.find === 'function') {
      const found = store.find(tenantId, id);
      return found ? clone(found) : null;
    }
    const found = memory.get(keyFor(tenantId, id));
    return found ? clone(found) : null;
  }

  function requireOwned(tenantId, id) {
    const doc = load(tenantId, id);
    if (!doc) {
      throw notFoundError(tenantId, id);
    }
    if (doc.tenantId !== tenantId) {
      throw notFoundError(tenantId, id);
    }
    return doc;
  }

  function start(tenantId, conversationId, workflowId, version, firstStep) {
    if (!tenantId || typeof tenantId !== 'string') {
      throw new Error('tenantId is required');
    }
    if (!conversationId || typeof conversationId !== 'string') {
      throw new Error('conversationId is required');
    }
    if (!workflowId || typeof workflowId !== 'string') {
      throw new Error('workflowId is required');
    }
    if (!version || typeof version !== 'string') {
      throw new Error('version is required');
    }
    if (!firstStep || typeof firstStep !== 'string') {
      throw new Error('firstStep is required');
    }

    const existing = load(tenantId, conversationId);
    if (existing) {
      return existing;
    }

    const timestamp = now();
    const doc = {
      id: nextId(),
      tenantId,
      conversationId,
      workflowId,
      version,
      step: firstStep,
      status: 'active',
      fields: {},
      createdAt: timestamp,
      updatedAt: timestamp
    };

    return persist(doc);
  }

  function setField(tenantId, id, name, value, sourceEventId) {
    if (!name || typeof name !== 'string') {
      throw new Error('field name is required');
    }

    const doc = requireOwned(tenantId, id);
    const timestamp = now();
    const existing = doc.fields[name];

    let confirmed = false;
    if (existing && existing.confirmed === true) {
      const sameValue = JSON.stringify(existing.value) === JSON.stringify(value);
      confirmed = sameValue;
    }

    doc.fields[name] = {
      name,
      value,
      confirmed,
      sourceEventId: sourceEventId === undefined ? null : sourceEventId,
      updatedAt: timestamp
    };
    doc.updatedAt = timestamp;

    return persist(doc);
  }

  function confirmField(tenantId, id, name) {
    if (!name || typeof name !== 'string') {
      throw new Error('field name is required');
    }

    const doc = requireOwned(tenantId, id);
    const existing = doc.fields[name];
    if (!existing) {
      const err = new Error(`Field ${name} not found`);
      err.code = 'NOT_FOUND';
      throw err;
    }

    const timestamp = now();
    existing.confirmed = true;
    existing.updatedAt = timestamp;
    doc.updatedAt = timestamp;

    return persist(doc);
  }

  function moveTo(tenantId, id, step) {
    if (!step || typeof step !== 'string') {
      throw new Error('step is required');
    }

    const doc = requireOwned(tenantId, id);
    const timestamp = now();
    doc.step = step;
    doc.updatedAt = timestamp;

    return persist(doc);
  }

  function setStatus(tenantId, id, status) {
    const doc = requireOwned(tenantId, id);
    const timestamp = now();
    doc.status = status;
    doc.updatedAt = timestamp;
    return persist(doc);
  }

  function complete(tenantId, id) {
    return setStatus(tenantId, id, 'completed');
  }

  function abandon(tenantId, id) {
    return setStatus(tenantId, id, 'abandoned');
  }

  function escalate(tenantId, id) {
    return setStatus(tenantId, id, 'escalated');
  }

  function get(tenantId, id) {
    if (!tenantId || !id) {
      return null;
    }
    const doc = load(tenantId, id);
    if (!doc) {
      return null;
    }
    if (doc.tenantId !== tenantId) {
      return null;
    }
    return doc;
  }

  return {
    start,
    setField,
    confirmField,
    moveTo,
    complete,
    abandon,
    escalate,
    get
  };
}

module.exports = {
  createWorkflowStateStore,
  WORKFLOW_STATE_SCHEMA,
  validateAgainstSchema
};