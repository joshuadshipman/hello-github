'use strict';
/**
 * claim_lifecycle_sms_and_rbac.js — GL-UAT-05, GL-UAT-06, GL-UAT-07
 * =============================================================================
 * 1. GL-UAT-05: Multi-year SMS Lifecycle & Reassigned-Adjuster Routing Engine.
 *    Tracks FNOL completion SMS -> adjuster reassignment -> 1-year-later claimant
 *    status request routed strictly to the CURRENT assigned adjuster with full
 *    chronological history intact (never misrouted to former adjuster).
 * 2. GL-UAT-06: Leader / Manager Visibility Engine (default: automated push digest
 *    + live unit dashboard pull) surfacing unit reassignments and stale claims.
 * 3. GL-UAT-07: Canonical Role-by-Screen Field-Leak Matrix & Projection Enforcer
 *    across 4 employee/user levels (customer, adjuster, leader, admin) x 4 screens
 *    with zero unauthorized field leaks.
 */
const path = require('path');
const { createClaimStore } = require(path.resolve(__dirname, 'claim_concurrency_and_audit_store.js'));
const smsInbound = require(path.resolve(__dirname, '..', 'sms_inbound_engine.js'));

const MS_PER_HOUR = 60 * 60 * 1000;

/**
 * Canonical Role x Screen x Allowed-Field Matrix (GL-UAT-07).
 * Every sensitive internal field not explicitly allow-listed for (role, screen) is stripped.
 */
const ROLE_SCREEN_FIELD_MATRIX = Object.freeze({
  customer: Object.freeze({
    claim_summary: Object.freeze([
      'claimId', 'status', 'lossDate', 'lossLocation', 'vehicleInfo', 'recordType',
      'assignedAdjusterName', 'assignedAdjusterPhone', 'smsHistoryPublic', 'updatedAt'
    ]),
    adjuster_workbench: Object.freeze([]),
    leader_rollup: Object.freeze([]),
    admin_audit_console: Object.freeze([])
  }),
  adjuster: Object.freeze({
    claim_summary: Object.freeze([
      'claimId', 'status', 'lossDate', 'lossLocation', 'vehicleInfo', 'recordType',
      'callerName', 'callerPhone', 'policyNumber', 'assignedAdjusterId', 'assignedAdjusterName',
      'unitId', 'smsHistory', 'reassignmentHistory', 'adjusterNotesInternal', 'updatedAt'
    ]),
    adjuster_workbench: Object.freeze([
      'claimId', 'status', 'lossDate', 'lossLocation', 'vehicleInfo', 'recordType',
      'callerName', 'callerPhone', 'policyNumber', 'assignedAdjusterId', 'assignedAdjusterName',
      'unitId', 'smsHistory', 'reassignmentHistory', 'adjusterNotesInternal', 'internalReserveUsd',
      'siuFraudScore', 'axiScore', 'updatedAt'
    ]),
    leader_rollup: Object.freeze([]),
    admin_audit_console: Object.freeze([])
  }),
  leader: Object.freeze({
    claim_summary: Object.freeze([
      'claimId', 'status', 'lossDate', 'lossLocation', 'vehicleInfo', 'recordType',
      'assignedAdjusterId', 'assignedAdjusterName', 'unitId', 'reassignmentHistory',
      'staleHours', 'isStale', 'axiScore', 'updatedAt'
    ]),
    adjuster_workbench: Object.freeze([
      'claimId', 'status', 'lossDate', 'lossLocation', 'vehicleInfo', 'recordType',
      'assignedAdjusterId', 'assignedAdjusterName', 'unitId', 'reassignmentHistory',
      'adjusterNotesInternal', 'internalReserveUsd', 'siuFraudScore', 'axiScore', 'updatedAt'
    ]),
    leader_rollup: Object.freeze([
      'claimId', 'status', 'unitId', 'assignedAdjusterId', 'assignedAdjusterName',
      'reassignmentHistory', 'reassignmentCount', 'staleHours', 'isStale', 'axiScore', 'updatedAt'
    ]),
    admin_audit_console: Object.freeze([])
  }),
  admin: Object.freeze({
    claim_summary: Object.freeze([
      'claimId', 'status', 'lossDate', 'lossLocation', 'vehicleInfo', 'recordType',
      'unitId', 'assignedAdjusterId', 'assignedAdjusterName', 'updatedAt', 'version'
    ]),
    adjuster_workbench: Object.freeze([
      'claimId', 'status', 'unitId', 'assignedAdjusterId', 'assignedAdjusterName',
      'reassignmentHistory', 'axiScore', 'updatedAt', 'version'
    ]),
    leader_rollup: Object.freeze([
      'claimId', 'status', 'unitId', 'assignedAdjusterId', 'assignedAdjusterName',
      'reassignmentHistory', 'reassignmentCount', 'staleHours', 'isStale', 'axiScore', 'updatedAt'
    ]),
    admin_audit_console: Object.freeze([
      'claimId', 'status', 'unitId', 'version', 'createdAt', 'updatedAt',
      'changeLogCount', 'integrityHash', 'tenantId'
    ])
  })
});

// Fields that must NEVER appear on a customer screen under any circumstances
const CUSTOMER_FORBIDDEN_FIELDS = Object.freeze([
  'siuFraudScore',
  'internalReserveUsd',
  'adjusterNotesInternal',
  'policyholderSsn',
  'integrityHash',
  'adminAuditSecret',
  'directDbHash',
  'crossTenantMetrics'
]);

function projectClaimForRoleScreen(claimRecord, role, screen) {
  const roleDef = ROLE_SCREEN_FIELD_MATRIX[role];
  if (!roleDef) throw new Error(`ERR_UNKNOWN_ROLE: ${role}`);
  const allowedFields = roleDef[screen];
  if (!Array.isArray(allowedFields)) throw new Error(`ERR_UNKNOWN_SCREEN: ${screen}`);
  if (allowedFields.length === 0) {
    return { allowed: false, status: 403, role, screen, error: 'ERR_SCREEN_FORBIDDEN_FOR_ROLE', data: null };
  }
  const out = {};
  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(claimRecord, field)) {
      out[field] = JSON.parse(JSON.stringify(claimRecord[field]));
    }
  }
  return { allowed: true, status: 200, role, screen, fieldsExposed: Object.keys(out), data: out };
}

function createClaimLifecycleEngine(opts = {}) {
  const nowFn = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const store = opts.store || createClaimStore({ now: nowFn, storageDir: opts.storageDir || null });
  const pushNotifications = []; // leader push alerts & adjuster notifications

  async function openNewLoss(claimSpec, actor) {
    const ts = new Date(nowFn()).toISOString();
    const smsText = smsInbound.SMS_STRINGS.en.textReceived(claimSpec.claimId, false);
    const initial = {
      status: 'OPEN',
      recordType: 'Preliminary',
      unitId: claimSpec.unitId || 'UNIT-TX-AUTO-01',
      tenantId: claimSpec.tenantId || 'TENANT-CARRIER-01',
      callerName: claimSpec.callerName,
      callerPhone: claimSpec.callerPhone,
      policyNumber: claimSpec.policyNumber,
      lossDate: claimSpec.lossDate || ts.slice(0, 10),
      lossLocation: claimSpec.lossLocation,
      vehicleInfo: claimSpec.vehicleInfo,
      assignedAdjusterId: claimSpec.assignedAdjusterId,
      assignedAdjusterName: claimSpec.assignedAdjusterName,
      assignedAdjusterPhone: claimSpec.assignedAdjusterPhone || '+14699166767',
      reassignmentHistory: [],
      smsHistory: [{ direction: 'outbound', kind: 'fnol_completion', ts, to: claimSpec.callerPhone, routedAdjusterId: claimSpec.assignedAdjusterId, body: smsText }],
      smsHistoryPublic: [{ direction: 'outbound', kind: 'fnol_completion', ts, body: smsText }],
      adjusterNotesInternal: claimSpec.adjusterNotesInternal || 'Initial FNOL intake complete.',
      internalReserveUsd: claimSpec.internalReserveUsd || 4500,
      siuFraudScore: claimSpec.siuFraudScore || 12,
      axiScore: claimSpec.axiScore || 96,
      lastTouchedAtMs: nowFn()
    };
    const rec = await store.createClaim(claimSpec.claimId, initial, actor);
    return rec;
  }

  async function reassignAdjuster(claimId, { newAdjusterId, newAdjusterName, newAdjusterPhone, reason }, actor) {
    const current = store.getClaim(claimId);
    if (!current) throw new Error(`ERR_CLAIM_NOT_FOUND: ${claimId}`);
    const ts = new Date(nowFn()).toISOString();
    const evt = {
      ts,
      fromAdjusterId: current.assignedAdjusterId,
      fromAdjusterName: current.assignedAdjusterName,
      toAdjusterId: newAdjusterId,
      toAdjusterName: newAdjusterName,
      reason: reason || 'workload_rebalance',
      byActorId: actor.id
    };
    const nextHistory = [...(current.reassignmentHistory || []), evt];
    const res = await store.updateClaim(claimId, {
      assignedAdjusterId: newAdjusterId,
      assignedAdjusterName: newAdjusterName,
      assignedAdjusterPhone: newAdjusterPhone || current.assignedAdjusterPhone,
      reassignmentHistory: nextHistory,
      lastTouchedAtMs: nowFn()
    }, actor);

    // GL-UAT-06 default policy: system pushes reassignment alert directly to unit leader
    pushNotifications.push({
      kind: 'LEADER_REASSIGNMENT_PUSH',
      ts,
      unitId: current.unitId,
      claimId,
      fromAdjusterId: evt.fromAdjusterId,
      toAdjusterId: evt.toAdjusterId,
      reason: evt.reason
    });

    return { ok: true, event: evt, record: res.record };
  }

  /**
   * GL-UAT-05: Handles an inbound SMS status request (even >1 year after initial FNOL
   * and after adjuster reassignment), routing strictly to the CURRENT adjuster with
   * complete chronological history intact.
   */
  async function handleClaimantSmsStatusRequest({ claimId, fromPhone, body }, actor = { id: 'sms_router', role: 'system' }) {
    const current = store.getClaim(claimId);
    if (!current) throw new Error(`ERR_CLAIM_NOT_FOUND: ${claimId}`);
    if (fromPhone && current.callerPhone && fromPhone !== current.callerPhone) {
      throw new Error('ERR_CALLER_PHONE_MISMATCH');
    }
    const ts = new Date(nowFn()).toISOString();
    const lang = smsInbound.detectSmsLanguage(body, 'en');
    const inboundEntry = {
      direction: 'inbound',
      kind: 'status_request',
      ts,
      from: fromPhone || current.callerPhone,
      routedAdjusterId: current.assignedAdjusterId,
      routedAdjusterName: current.assignedAdjusterName,
      body: String(body || '')
    };
    const replyText = lang === 'es'
      ? `Su reclamo ${claimId} esta asignado a ${current.assignedAdjusterName}. Hemos enviado su solicitud con el historial completo.`
      : `Your claim ${claimId} is currently assigned to ${current.assignedAdjusterName}. Your status request has been routed with your complete claim history.`;
    const outboundEntry = {
      direction: 'outbound',
      kind: 'status_ack',
      ts,
      to: fromPhone || current.callerPhone,
      routedAdjusterId: current.assignedAdjusterId,
      body: replyText
    };
    const nextSms = [...(current.smsHistory || []), inboundEntry, outboundEntry];
    const nextPublicSms = [...(current.smsHistoryPublic || []), { direction: 'inbound', ts, body: inboundEntry.body }, { direction: 'outbound', ts, body: replyText }];

    const updated = await store.updateClaim(claimId, {
      smsHistory: nextSms,
      smsHistoryPublic: nextPublicSms,
      lastTouchedAtMs: nowFn()
    }, actor);

    const adjusterNotification = {
      kind: 'ADJUSTER_STATUS_REQUEST_ROUTED',
      ts,
      claimId,
      targetAdjusterId: current.assignedAdjusterId,
      targetAdjusterName: current.assignedAdjusterName,
      formerAdjusterIds: (current.reassignmentHistory || []).map((r) => r.fromAdjusterId),
      fullHistoryIncluded: true,
      smsHistoryCount: nextSms.length,
      reassignmentHistoryCount: (current.reassignmentHistory || []).length
    };
    pushNotifications.push(adjusterNotification);

    return {
      ok: true,
      twiml: smsInbound.messageTwiml(replyText),
      routedToAdjusterId: current.assignedAdjusterId,
      routedToAdjusterName: current.assignedAdjusterName,
      fullHistoryCount: nextSms.length,
      reassignmentHistoryCount: (current.reassignmentHistory || []).length,
      notification: adjusterNotification,
      record: updated.record
    };
  }

  /**
   * GL-UAT-06: Unit/Team Leader Visibility — computes unit rollup of stale claims
   * and reassignments, and emits automated push digest notifications (system push default).
   */
  function buildLeaderVisibilityReport({ unitId, claimIds, staleHoursThreshold = 72, emitPushDigest = true }) {
    const now = nowFn();
    const unitClaims = [];
    for (const cid of claimIds || []) {
      const rec = store.getClaim(cid);
      if (!rec || rec.unitId !== unitId) continue;
      const lastMs = Number(rec.lastTouchedAtMs || Date.parse(rec.updatedAt) || now);
      const staleHours = Math.max(0, Math.round(((now - lastMs) / MS_PER_HOUR) * 10) / 10);
      const isStale = rec.status === 'OPEN' && staleHours >= staleHoursThreshold;
      const enriched = Object.assign({}, rec, {
        staleHours,
        isStale,
        reassignmentCount: (rec.reassignmentHistory || []).length
      });
      const projected = projectClaimForRoleScreen(enriched, 'leader', 'leader_rollup');
      unitClaims.push(projected.data);
    }
    const staleClaims = unitClaims.filter((c) => c.isStale).sort((a, b) => b.staleHours - a.staleHours);
    const reassignedClaims = unitClaims.filter((c) => c.reassignmentCount > 0);
    const digest = {
      kind: 'LEADER_STALE_AND_REASSIGNMENT_PUSH_DIGEST',
      deliveryMode: 'AUTOMATED_SYSTEM_PUSH_AND_LIVE_PULL',
      generatedAt: new Date(now).toISOString(),
      unitId,
      staleHoursThreshold,
      totalUnitClaims: unitClaims.length,
      staleCount: staleClaims.length,
      reassignedCount: reassignedClaims.length,
      staleClaims,
      reassignedClaims
    };
    if (emitPushDigest && (staleClaims.length > 0 || reassignedClaims.length > 0)) {
      pushNotifications.push(digest);
    }
    return digest;
  }

  return {
    store,
    openNewLoss,
    reassignAdjuster,
    handleClaimantSmsStatusRequest,
    buildLeaderVisibilityReport,
    getPushNotifications: () => pushNotifications.slice()
  };
}

module.exports = {
  ROLE_SCREEN_FIELD_MATRIX,
  CUSTOMER_FORBIDDEN_FIELDS,
  projectClaimForRoleScreen,
  createClaimLifecycleEngine
};
