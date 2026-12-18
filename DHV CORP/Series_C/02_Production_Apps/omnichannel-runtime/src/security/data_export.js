'use strict';

const crypto = require('crypto');

const REQUIRED_PERMISSION = 'data.export';

const BUNDLE_KEYS = [
  'customer',
  'identifiers',
  'conversations',
  'events',
  'messages',
  'actionRecords',
  'receipts',
  'consentHistory',
  'counts',
  'tenantId',
  'generatedAt',
];

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(stableStringify).join(',') + ']';
  }
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

function assertTenantContext(tenantCtx) {
  if (!tenantCtx || typeof tenantCtx !== 'object') {
    throw new Error('tenantCtx is required');
  }
  if (typeof tenantCtx.tenantId !== 'string' || tenantCtx.tenantId.length === 0) {
    throw new Error('tenantCtx.tenantId is required');
  }
}

function assertPermission(tenantCtx) {
  const perms = tenantCtx.permissions;
  if (!Array.isArray(perms) || !perms.includes(REQUIRED_PERMISSION)) {
    const err = new Error('missing required permission: ' + REQUIRED_PERMISSION);
    err.code = 'FORBIDDEN';
    throw err;
  }
}

function assertSink(sink) {
  if (!sink || typeof sink.write !== 'function') {
    throw new Error('sink with write() is required');
  }
}

function assertCustomerId(customerId) {
  if (typeof customerId !== 'string' || customerId.length === 0) {
    throw new Error('customerId is required');
  }
}

function belongsToTenant(record, tenantId) {
  if (!record || typeof record !== 'object') {
    return false;
  }
  return record.tenantId === tenantId;
}

function filterTenantScoped(records, tenantId) {
  if (!Array.isArray(records)) {
    return [];
  }
  return records.filter((record) => belongsToTenant(record, tenantId));
}

function filterCustomerScoped(records, tenantId, customerId) {
  if (!Array.isArray(records)) {
    return [];
  }
  return records.filter(
    (record) =>
      belongsToTenant(record, tenantId) &&
      (record.customerId === customerId || record.customer_id === customerId)
  );
}

function loadCollection(store, name) {
  if (!store || typeof store !== 'object') {
    return [];
  }
  const value = store[name];
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value === 'function') {
    const result = value();
    return Array.isArray(result) ? result : [];
  }
  return [];
}

function buildBundle(tenantCtx, customerId, store) {
  const tenantId = tenantCtx.tenantId;

  const customers = filterTenantScoped(loadCollection(store, 'customers'), tenantId);
  const customer = customers.find((c) => c.id === customerId || c.customerId === customerId) || null;

  const identifiers = filterCustomerScoped(loadCollection(store, 'identifiers'), tenantId, customerId);
  const conversations = filterCustomerScoped(loadCollection(store, 'conversations'), tenantId, customerId);
  const events = filterCustomerScoped(loadCollection(store, 'events'), tenantId, customerId);
  const messages = filterCustomerScoped(loadCollection(store, 'messages'), tenantId, customerId);
  const actionRecords = filterCustomerScoped(loadCollection(store, 'actionRecords'), tenantId, customerId);
  const receipts = filterCustomerScoped(loadCollection(store, 'receipts'), tenantId, customerId);
  const consentHistory = filterCustomerScoped(loadCollection(store, 'consentHistory'), tenantId, customerId);

  const counts = {
    customer: customer ? 1 : 0,
    identifiers: identifiers.length,
    conversations: conversations.length,
    events: events.length,
    messages: messages.length,
    actionRecords: actionRecords.length,
    receipts: receipts.length,
    consentHistory: consentHistory.length,
  };

  return {
    customer,
    identifiers,
    conversations,
    events,
    messages,
    actionRecords,
    receipts,
    consentHistory,
    counts,
    tenantId,
    generatedAt: new Date().toISOString(),
  };
}

const EXPORT_AUDIT_STATUS = {
  RECORDED: 'recorded',
  SKIPPED: 'skipped_no_audit_sink',
  FAILED: 'failed',
};

function recordAudit(audit, entry) {
  if (!audit) {
    return EXPORT_AUDIT_STATUS.SKIPPED;
  }
  try {
    if (typeof audit.record === 'function') {
      audit.record(entry);
      return EXPORT_AUDIT_STATUS.RECORDED;
    }
    if (typeof audit.append === 'function') {
      audit.append(entry);
      return EXPORT_AUDIT_STATUS.RECORDED;
    }
    if (typeof audit.write === 'function') {
      audit.write(entry);
      return EXPORT_AUDIT_STATUS.RECORDED;
    }
    if (Array.isArray(audit.entries)) {
      audit.entries.push(entry);
      return EXPORT_AUDIT_STATUS.RECORDED;
    }
  } catch (e) {
    return EXPORT_AUDIT_STATUS.FAILED;
  }
  return EXPORT_AUDIT_STATUS.SKIPPED;
}

function isExportAuditPersisted(result) {
  return !!(
    result &&
    result.audit &&
    result.audit.status === EXPORT_AUDIT_STATUS.RECORDED
  );
}

function toWebhookPayload(result) {
  if (!result || typeof result !== 'object' || !result.bundle) {
    return null;
  }
  return {
    tenantId: result.bundle.tenantId,
    counts: result.bundle.counts,
    sha256: result.sha256,
    auditStatus: result.audit ? result.audit.status : EXPORT_AUDIT_STATUS.SKIPPED,
    generatedAt: result.bundle.generatedAt,
  };
}

function exportCustomer(tenantCtx, customerId, sink) {
  assertTenantContext(tenantCtx);
  assertPermission(tenantCtx);
  assertCustomerId(customerId);
  assertSink(sink);

  const store = tenantCtx.store || tenantCtx.data || {};
  const audit = tenantCtx.audit || null;

  const bundle = buildBundle(tenantCtx, customerId, store);
  const serialized = stableStringify(bundle);
  const hash = sha256Hex(serialized);

  sink.write(serialized);

  const auditEntry = {
    action: 'data.export',
    tenantId: tenantCtx.tenantId,
    customerId,
    actorId: tenantCtx.actorId || null,
    timestamp: new Date().toISOString(),
    details: {
      counts: bundle.counts,
      sha256: hash,
    },
  };

  auditEntry.status = recordAudit(audit, auditEntry);

  return { bundle, sha256: hash, audit: auditEntry };
}

module.exports = {
  exportCustomer,
  BUNDLE_KEYS,
  REQUIRED_PERMISSION,
  sha256Hex,
  stableStringify,
  EXPORT_AUDIT_STATUS,
  isExportAuditPersisted,
  toWebhookPayload,
};