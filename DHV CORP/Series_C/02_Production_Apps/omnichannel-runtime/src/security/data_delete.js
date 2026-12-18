'use strict';

const crypto = require('crypto');

const DELETION_STATUS = Object.freeze({
  PENDING: 'PENDING',
  EXECUTED: 'EXECUTED',
  REFUSED: 'REFUSED',
});

const LEGAL_HOLD_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  RELEASED: 'RELEASED',
});

class OmniError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'OmniError';
    this.code = code;
    this.details = details || {};
  }
}

function nowIso() {
  return new Date().toISOString();
}

function newId(prefix) {
  return `${prefix}_${crypto.randomBytes(12).toString('hex')}`;
}

function assertTenantCtx(tenantCtx) {
  if (!tenantCtx || typeof tenantCtx !== 'object') {
    throw new OmniError('INVALID_ARGUMENT', 'tenantCtx is required');
  }
  if (!tenantCtx.tenantId) {
    throw new OmniError('INVALID_ARGUMENT', 'tenantCtx.tenantId is required');
  }
  if (!tenantCtx.actorId) {
    throw new OmniError('INVALID_ARGUMENT', 'tenantCtx.actorId is required');
  }
}

function hasPermission(tenantCtx, permission) {
  if (!tenantCtx || !Array.isArray(tenantCtx.permissions)) {
    return false;
  }
  return tenantCtx.permissions.includes(permission);
}

function requirePermission(tenantCtx, permission) {
  if (!hasPermission(tenantCtx, permission)) {
    throw new OmniError('PERMISSION_DENIED', `Missing required permission: ${permission}`, {
      permission,
      actorId: tenantCtx && tenantCtx.actorId,
    });
  }
}

function createDataDeletionWorkflow(deps) {
  if (!deps || typeof deps !== 'object') {
    throw new OmniError('INVALID_ARGUMENT', 'dependencies are required');
  }

  const {
    repos,
    audit,
    clock,
    runbookNote,
  } = deps;

  if (!repos || typeof repos !== 'object') {
    throw new OmniError('INVALID_ARGUMENT', 'repos are required');
  }
  if (!repos.deletionRequests || typeof repos.deletionRequests.create !== 'function') {
    throw new OmniError('INVALID_ARGUMENT', 'repos.deletionRequests is required');
  }
  if (!repos.customers || typeof repos.customers.get !== 'function') {
    throw new OmniError('INVALID_ARGUMENT', 'repos.customers is required');
  }
  if (!repos.consent || typeof repos.consent.listByCustomer !== 'function') {
    throw new OmniError('INVALID_ARGUMENT', 'repos.consent is required');
  }
  if (!repos.legalHold || typeof repos.legalHold.getByCustomer !== 'function') {
    throw new OmniError('INVALID_ARGUMENT', 'repos.legalHold is required');
  }
  if (!audit || typeof audit.record !== 'function') {
    throw new OmniError('INVALID_ARGUMENT', 'audit.record is required');
  }

  const getNow = typeof clock === 'function' ? clock : nowIso;

  function recordAudit(event) {
    return audit.record({
      tenantId: event.tenantId,
      actorId: event.actorId,
      action: event.action,
      subjectType: event.subjectType,
      subjectId: event.subjectId,
      outcome: event.outcome,
      metadata: event.metadata || {},
      at: getNow(),
    });
  }

  async function requestDeletion(tenantCtx, customerId) {
    assertTenantCtx(tenantCtx);
    if (!customerId) {
      throw new OmniError('INVALID_ARGUMENT', 'customerId is required');
    }
    requirePermission(tenantCtx, 'data.delete');

    const customer = await repos.customers.get(tenantCtx.tenantId, customerId);
    if (!customer) {
      throw new OmniError('NOT_FOUND', 'customer not found', { customerId });
    }

    const legalHold = await repos.legalHold.getByCustomer(tenantCtx.tenantId, customerId);
    if (legalHold && legalHold.status === LEGAL_HOLD_STATUS.ACTIVE) {
      await recordAudit({
        tenantId: tenantCtx.tenantId,
        actorId: tenantCtx.actorId,
        action: 'data.delete.request',
        subjectType: 'customer',
        subjectId: customerId,
        outcome: 'REFUSED',
        metadata: { reason: 'LEGAL_HOLD', legalHoldId: legalHold.id },
      });
      throw new OmniError('LEGAL_HOLD', 'customer is under legal hold', {
        customerId,
        legalHoldId: legalHold.id,
      });
    }

    const request = {
      id: newId('delreq'),
      tenantId: tenantCtx.tenantId,
      customerId,
      status: DELETION_STATUS.PENDING,
      requestedBy: tenantCtx.actorId,
      requestedAt: getNow(),
      approvedBy: null,
      approvedAt: null,
      executedBy: null,
      executedAt: null,
      refusedBy: null,
      refusedAt: null,
      refusalReason: null,
      runbookNote: runbookNote || 'Customer data deletion is irreversible.',
    };

    await repos.deletionRequests.create(request);

    await recordAudit({
      tenantId: tenantCtx.tenantId,
      actorId: tenantCtx.actorId,
      action: 'data.delete.request',
      subjectType: 'customer',
      subjectId: customerId,
      outcome: 'PENDING',
      metadata: { requestId: request.id },
    });

    return request;
  }

  async function executeDeletion(tenantCtx, requestId) {
    assertTenantCtx(tenantCtx);
    if (!requestId) {
      throw new OmniError('INVALID_ARGUMENT', 'requestId is required');
    }
    requirePermission(tenantCtx, 'data.delete');

    const request = await repos.deletionRequests.get(tenantCtx.tenantId, requestId);
    if (!request) {
      throw new OmniError('NOT_FOUND', 'deletion request not found', { requestId });
    }
    if (request.status !== DELETION_STATUS.PENDING) {
      throw new OmniError('INVALID_STATE', 'deletion request is not pending', {
        requestId,
        status: request.status,
      });
    }

    if (request.requestedBy === tenantCtx.actorId) {
      await recordAudit({
        tenantId: tenantCtx.tenantId,
        actorId: tenantCtx.actorId,
        action: 'data.delete.execute',
        subjectType: 'customer',
        subjectId: request.customerId,
        outcome: 'DENIED',
        metadata: { requestId: request.id, reason: 'TWO_PERSON_RULE' },
      });
      throw new OmniError('PERMISSION_DENIED', 'requester cannot approve their own deletion request', {
        requestId,
        requestedBy: request.requestedBy,
        actorId: tenantCtx.actorId,
      });
    }

    const legalHold = await repos.legalHold.getByCustomer(tenantCtx.tenantId, request.customerId);
    if (legalHold && legalHold.status === LEGAL_HOLD_STATUS.ACTIVE) {
      await recordAudit({
        tenantId: tenantCtx.tenantId,
        actorId: tenantCtx.actorId,
        action: 'data.delete.execute',
        subjectType: 'customer',
        subjectId: request.customerId,
        outcome: 'REFUSED',
        metadata: { requestId: request.id, reason: 'LEGAL_HOLD', legalHoldId: legalHold.id },
      });
      throw new OmniError('LEGAL_HOLD', 'customer is under legal hold', {
        customerId: request.customerId,
        legalHoldId: legalHold.id,
      });
    }

    const consentRecords = await repos.consent.listByCustomer(tenantCtx.tenantId, request.customerId);
    const revokedEvidence = (consentRecords || []).filter(
      (record) => record && record.status === 'REVOKED'
    );

    await repos.customers.delete(tenantCtx.tenantId, request.customerId);

    const executed = {
      ...request,
      status: DELETION_STATUS.EXECUTED,
      approvedBy: tenantCtx.actorId,
      approvedAt: getNow(),
      executedBy: tenantCtx.actorId,
      executedAt: getNow(),
      retainedConsentEvidence: revokedEvidence.map((record) => ({
        id: record.id,
        status: record.status,
        revokedAt: record.revokedAt || null,
      })),
    };

    await repos.deletionRequests.update(tenantCtx.tenantId, requestId, executed);

    await recordAudit({
      tenantId: tenantCtx.tenantId,
      actorId: tenantCtx.actorId,
      action: 'data.delete.execute',
      subjectType: 'customer',
      subjectId: request.customerId,
      outcome: 'EXECUTED',
      metadata: {
        requestId: request.id,
        requestedBy: request.requestedBy,
        approvedBy: tenantCtx.actorId,
        retainedConsentEvidenceCount: revokedEvidence.length,
        irreversible: true,
      },
    });

    return executed;
  }

  async function refuseDeletion(tenantCtx, requestId, reason) {
    assertTenantCtx(tenantCtx);
    if (!requestId) {
      throw new OmniError('INVALID_ARGUMENT', 'requestId is required');
    }
    requirePermission(tenantCtx, 'data.delete');

    const request = await repos.deletionRequests.get(tenantCtx.tenantId, requestId);
    if (!request) {
      throw new OmniError('NOT_FOUND', 'deletion request not found', { requestId });
    }
    if (request.status !== DELETION_STATUS.PENDING) {
      throw new OmniError('INVALID_STATE', 'deletion request is not pending', {
        requestId,
        status: request.status,
      });
    }

    const refused = {
      ...request,
      status: DELETION_STATUS.REFUSED,
      refusedBy: tenantCtx.actorId,
      refusedAt: getNow(),
      refusalReason: reason || 'REFUSED',
    };

    await repos.deletionRequests.update(tenantCtx.tenantId, requestId, refused);

    await recordAudit({
      tenantId: tenantCtx.tenantId,
      actorId: tenantCtx.actorId,
      action: 'data.delete.refuse',
      subjectType: 'customer',
      subjectId: request.customerId,
      outcome: 'REFUSED',
      metadata: { requestId: request.id, reason: refused.refusalReason },
    });

    return refused;
  }

  return {
    requestDeletion,
    executeDeletion,
    refuseDeletion,
    DELETION_STATUS,
    LEGAL_HOLD_STATUS,
  };
}

module.exports = {
  createDataDeletionWorkflow,
  OmniError,
  DELETION_STATUS,
  LEGAL_HOLD_STATUS,
};