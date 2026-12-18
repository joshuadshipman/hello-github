'use strict';

const { OmniError } = require('../errors');

const DATA_CLASSES = Object.freeze([
  'TRANSCRIPT',
  'RECORDING_REF',
  'ATTACHMENT',
  'MODEL_INVOCATION',
]);

const NEVER_AUTO_PURGED = Object.freeze(['AUDIT']);

const DEFAULT_POLICY = Object.freeze({
  TRANSCRIPT: 365,
  RECORDING_REF: 365,
  ATTACHMENT: 180,
  MODEL_INVOCATION: 90,
});

const PENDING_DECISION = 'PENDING DEC-004';

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function resolvePolicy(overrides) {
  const policy = Object.assign({}, DEFAULT_POLICY);

  if (overrides === undefined || overrides === null) {
    return policy;
  }

  if (!isPlainObject(overrides)) {
    throw new OmniError('VALIDATION_FAILED', 'retention policy must be an object');
  }

  for (const key of Object.keys(overrides)) {
    if (NEVER_AUTO_PURGED.includes(key)) {
      throw new OmniError(
        'VALIDATION_FAILED',
        `data class ${key} is never auto-purged`
      );
    }

    if (!DATA_CLASSES.includes(key)) {
      throw new OmniError('VALIDATION_FAILED', `unknown data class ${key}`);
    }

    const days = overrides[key];

    if (typeof days !== 'number' || !Number.isFinite(days) || days < 0) {
      throw new OmniError(
        'VALIDATION_FAILED',
        `retention days for ${key} must be a non-negative finite number`
      );
    }

    policy[key] = days;
  }

  return policy;
}

function toMillis(value) {
  if (value instanceof Date) {
    return value.getTime();
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }

  throw new OmniError('VALIDATION_FAILED', 'invalid timestamp');
}

function isUnderLegalHold(tenantCtx) {
  if (!tenantCtx || typeof tenantCtx !== 'object') {
    return false;
  }

  if (tenantCtx.legal_hold === true) {
    return true;
  }

  if (tenantCtx.legalHold === true) {
    return true;
  }

  if (tenantCtx.customer && typeof tenantCtx.customer === 'object') {
    if (tenantCtx.customer.legal_hold === true) {
      return true;
    }
    if (tenantCtx.customer.legalHold === true) {
      return true;
    }
  }

  return false;
}

function getTenantId(tenantCtx) {
  if (!tenantCtx || typeof tenantCtx !== 'object') {
    return undefined;
  }

  return tenantCtx.tenantId !== undefined ? tenantCtx.tenantId : tenantCtx.tenant_id;
}

function getCustomerId(tenantCtx) {
  if (!tenantCtx || typeof tenantCtx !== 'object') {
    return undefined;
  }

  if (tenantCtx.customerId !== undefined) {
    return tenantCtx.customerId;
  }

  if (tenantCtx.customer_id !== undefined) {
    return tenantCtx.customer_id;
  }

  if (tenantCtx.customer && typeof tenantCtx.customer === 'object') {
    if (tenantCtx.customer.id !== undefined) {
      return tenantCtx.customer.id;
    }
    if (tenantCtx.customer.customerId !== undefined) {
      return tenantCtx.customer.customerId;
    }
  }

  return undefined;
}

function getDocuments(repository) {
  if (!repository) {
    return [];
  }

  if (Array.isArray(repository)) {
    return repository;
  }

  if (typeof repository.list === 'function') {
    return repository.list();
  }

  if (typeof repository.all === 'function') {
    return repository.all();
  }

  if (typeof repository.find === 'function') {
    return repository.find({});
  }

  if (Array.isArray(repository.documents)) {
    return repository.documents;
  }

  if (Array.isArray(repository.items)) {
    return repository.items;
  }

  return [];
}

function getDocumentDataClass(doc) {
  if (!doc || typeof doc !== 'object') {
    return undefined;
  }

  return doc.data_class !== undefined ? doc.data_class : doc.dataClass;
}

function getDocumentTimestamp(doc) {
  if (!doc || typeof doc !== 'object') {
    return undefined;
  }

  if (doc.created_at !== undefined) {
    return doc.created_at;
  }

  if (doc.createdAt !== undefined) {
    return doc.createdAt;
  }

  if (doc.timestamp !== undefined) {
    return doc.timestamp;
  }

  if (doc.created !== undefined) {
    return doc.created;
  }

  return undefined;
}

function getDocumentId(doc) {
  if (!doc || typeof doc !== 'object') {
    return undefined;
  }

  if (doc.id !== undefined) {
    return doc.id;
  }

  if (doc._id !== undefined) {
    return doc._id;
  }

  if (doc.documentId !== undefined) {
    return doc.documentId;
  }

  return undefined;
}

function plan(tenantCtx, now, options) {
  const opts = options && typeof options === 'object' ? options : {};
  const repository = opts.repository || (tenantCtx && tenantCtx.repository);
  const policy = resolvePolicy(
    opts.policy !== undefined
      ? opts.policy
      : tenantCtx && tenantCtx.retentionPolicy !== undefined
        ? tenantCtx.retentionPolicy
        : tenantCtx && tenantCtx.retention_policy
  );

  const nowMs = toMillis(now === undefined ? Date.now() : now);

  if (isUnderLegalHold(tenantCtx)) {
    return {
      tenantId: getTenantId(tenantCtx),
      customerId: getCustomerId(tenantCtx),
      dryRun: true,
      skipped: true,
      reason: 'LEGAL_HOLD',
      policy,
      pendingDecision: PENDING_DECISION,
      items: [],
    };
  }

  const documents = getDocuments(repository);
  const items = [];

  for (const doc of documents) {
    const dataClass = getDocumentDataClass(doc);

    if (dataClass === undefined || dataClass === null) {
      continue;
    }

    if (NEVER_AUTO_PURGED.includes(dataClass)) {
      continue;
    }

    if (!DATA_CLASSES.includes(dataClass)) {
      continue;
    }

    const retentionDays = policy[dataClass];

    if (typeof retentionDays !== 'number') {
      continue;
    }

    const createdAt = getDocumentTimestamp(doc);

    if (createdAt === undefined || createdAt === null) {
      continue;
    }

    let createdMs;
    try {
      createdMs = toMillis(createdAt);
    } catch (err) {
      continue;
    }

    const ageMs = nowMs - createdMs;
    const retentionMs = retentionDays * 24 * 60 * 60 * 1000;

    if (ageMs >= retentionMs) {
      items.push({
        id: getDocumentId(doc),
        dataClass,
        createdAt,
        ageDays: Math.floor(ageMs / (24 * 60 * 60 * 1000)),
        retentionDays,
      });
    }
  }

  return {
    tenantId: getTenantId(tenantCtx),
    customerId: getCustomerId(tenantCtx),
    dryRun: true,
    skipped: false,
    policy,
    pendingDecision: PENDING_DECISION,
    items,
  };
}

function apply(tenantCtx, now, options) {
  const opts = options && typeof options === 'object' ? options : {};
  const repository = opts.repository || (tenantCtx && tenantCtx.repository);
  const auditWriter = opts.auditWriter || opts.audit || (tenantCtx && tenantCtx.auditWriter);
  const mode = opts.mode === 'tombstone' ? 'tombstone' : 'delete';

  const planResult = plan(tenantCtx, now, opts);

  if (planResult.skipped) {
    return {
      tenantId: planResult.tenantId,
      customerId: planResult.customerId,
      skipped: true,
      reason: planResult.reason,
      purged: [],
      auditRecords: [],
    };
  }

  const purged = [];
  const auditRecords = [];

  for (const item of planResult.items) {
    if (mode === 'tombstone') {
      if (repository && typeof repository.tombstone === 'function') {
        repository.tombstone(item.id);
      } else if (repository && typeof repository.update === 'function') {
        repository.update(item.id, { tombstoned: true, tombstoned_at: new Date().toISOString() });
      }
    } else if (repository && typeof repository.delete === 'function') {
      repository.delete(item.id);
    } else if (repository && typeof repository.remove === 'function') {
      repository.remove(item.id);
    }

    purged.push(item);

    const auditRecord = {
      action: 'RETENTION_PURGE',
      tenantId: planResult.tenantId,
      customerId: planResult.customerId,
      documentId: item.id,
      dataClass: item.dataClass,
      retentionDays: item.retentionDays,
      mode,
      timestamp: new Date(toMillis(now === undefined ? Date.now() : now)).toISOString(),
    };

    auditRecords.push(auditRecord);

    if (typeof auditWriter === 'function') {
      auditWriter(auditRecord);
    } else if (auditWriter && typeof auditWriter.write === 'function') {
      auditWriter.write(auditRecord);
    } else if (auditWriter && typeof auditWriter.record === 'function') {
      auditWriter.record(auditRecord);
    }
  }

  return {
    tenantId: planResult.tenantId,
    customerId: planResult.customerId,
    skipped: false,
    mode,
    purged,
    auditRecords,
  };
}

module.exports = {
  DATA_CLASSES,
  NEVER_AUTO_PURGED,
  DEFAULT_POLICY,
  PENDING_DECISION,
  resolvePolicy,
  plan,
  apply,
};