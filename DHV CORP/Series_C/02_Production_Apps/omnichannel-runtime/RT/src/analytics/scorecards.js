'use strict';

/**
 * QA Scorecard Rollups Engine (OMNI-ANL-003)
 * ===========================================
 * Authority: Law T0.1 / T3.1 / T4.2 / DoD OMNI-ANL-003
 * Reference: AXI/team_rollup.mjs (read-only architectural model)
 *
 * Implements:
 * - Per agent version / operator / tenant client-group rollups
 * - Aggregation of Guardian findings by check with evidence links (event IDs)
 * - Granular rule pass rates per check and overall
 * - Chronological weekly trend analysis
 * - Quality band classifications: STRONG (>=90%), FAIR (>=75%), WEAK (<75%)
 * - Deterministic, $0 local computation
 */

const ENGINE_VERSION = 'omnichannel-scorecards/1.0.0';

const QUALITY_BANDS = Object.freeze({
  STRONG: 'STRONG',
  FAIR: 'FAIR',
  WEAK: 'WEAK',
});

/**
 * Calculates ISO 8601 week string (e.g. "2026-W35") for chronological trending.
 * @param {string|number|Date} dateInput
 * @returns {string}
 */
function getIsoWeek(dateInput) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return 'UNKNOWN_WEEK';
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNr = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNr + 3);
  const firstThursday = target.getTime();
  target.setUTCMonth(0, 1);
  if (target.getUTCDay() !== 4) {
    target.setUTCMonth(0, 1 + ((4 - target.getUTCDay()) + 7) % 7);
  }
  const weekNum = 1 + Math.ceil((firstThursday - target.getTime()) / (7 * 24 * 3600 * 1000));
  const year = new Date(firstThursday).getUTCFullYear();
  return `${year}-W${String(weekNum).padStart(2, '0')}`;
}

/**
 * Determines quality band from numerical pass rate.
 * @param {number} rate
 * @returns {string}
 */
function determineQualityBand(rate) {
  if (rate >= 0.90) return QUALITY_BANDS.STRONG;
  if (rate >= 0.75) return QUALITY_BANDS.FAIR;
  return QUALITY_BANDS.WEAK;
}

/**
 * Normalizes an event or finding record into standard scorecard entry shape.
 */
function normalizeScorecardRecord(record) {
  if (!record || typeof record !== 'object') return null;

  const payload = record.payload || {};

  const tenantId = record.tenant_id ||
    record.client_group ||
    payload.tenant_id ||
    payload.client_group ||
    'DEFAULT_TENANT';

  const agentVersion = record.agent_version ||
    record.agent_id ||
    payload.agent_version ||
    payload.agent_id ||
    'UNKNOWN_AGENT';

  const operatorId = record.operator_id ||
    record.operator ||
    payload.operator_id ||
    payload.operator ||
    'AUTOMATED_SYSTEM';

  const conversationId = record.conversation_id ||
    payload.conversation_id ||
    'conv_unspecified';

  const check = record.check_name ||
    record.check ||
    payload.check_name ||
    payload.check ||
    'general_compliance';

  // Determine passed status: boolean passed or outcome === PASS or severity === INFO
  let passed = true;
  if (typeof record.passed === 'boolean') {
    passed = record.passed;
  } else if (typeof payload.passed === 'boolean') {
    passed = payload.passed;
  } else if (record.status === 'FAIL' || payload.status === 'FAIL' || record.outcome === 'BLOCKED' || payload.outcome === 'BLOCKED') {
    passed = false;
  } else if (record.severity || payload.severity) {
    const sev = String(record.severity || payload.severity).toUpperCase();
    if (sev === 'BLOCK' || sev === 'REVIEW' || sev === 'REPAIR' || sev === 'WARN') {
      passed = false;
    }
  }

  const severity = String(
    record.severity ||
    payload.severity ||
    (passed ? 'INFO' : 'WARN')
  ).toUpperCase();

  const timestamp = record.occurred_at ||
    record.timestamp ||
    payload.occurred_at ||
    payload.timestamp ||
    new Date().toISOString();

  // Evidence links (event IDs)
  let evidenceEventIds = [];
  if (record.event_id) evidenceEventIds.push(record.event_id);
  if (payload.event_id && !evidenceEventIds.includes(payload.event_id)) evidenceEventIds.push(payload.event_id);
  if (Array.isArray(record.evidence_event_ids)) {
    for (const eid of record.evidence_event_ids) {
      if (eid && !evidenceEventIds.includes(eid)) evidenceEventIds.push(eid);
    }
  }
  if (Array.isArray(payload.evidence_event_ids)) {
    for (const eid of payload.evidence_event_ids) {
      if (eid && !evidenceEventIds.includes(eid)) evidenceEventIds.push(eid);
    }
  }
  if (evidenceEventIds.length === 0) {
    evidenceEventIds.push(conversationId);
  }

  return {
    tenant_id: tenantId,
    client_group: tenantId,
    agent_version: agentVersion,
    operator_id: operatorId,
    conversation_id: conversationId,
    check_name: check,
    passed,
    severity,
    evidence_event_ids: evidenceEventIds,
    timestamp,
    week: getIsoWeek(timestamp),
  };
}

/**
 * Initialize aggregator bucket for an entity.
 */
function createEntityBucket(entityKey, entityType) {
  return {
    [entityType]: entityKey,
    total_evaluations: 0,
    total_findings: 0,
    total_checks: 0,
    passed_checks: 0,
    pass_rate: 1.0,
    quality_band: QUALITY_BANDS.STRONG,
    conversations_seen: new Set(),
    findings_by_check: {},
    rule_pass_rates: {},
    weekly_trend: {},
  };
}

/**
 * Accumulates a normalized entry into an entity bucket.
 */
function accumulateEntry(bucket, entry) {
  bucket.conversations_seen.add(entry.conversation_id);
  bucket.total_checks++;

  if (entry.passed) {
    bucket.passed_checks++;
  } else {
    bucket.total_findings++;
  }

  // Findings by check accumulation
  const checkName = entry.check_name;
  if (!bucket.findings_by_check[checkName]) {
    bucket.findings_by_check[checkName] = {
      check: checkName,
      evaluated: 0,
      passed: 0,
      failed: 0,
      pass_rate: 1.0,
      severities: {},
      evidence_links: [],
    };
  }

  const checkBucket = bucket.findings_by_check[checkName];
  checkBucket.evaluated++;
  if (entry.passed) {
    checkBucket.passed++;
  } else {
    checkBucket.failed++;
    checkBucket.severities[entry.severity] = (checkBucket.severities[entry.severity] || 0) + 1;
    for (const eid of entry.evidence_event_ids) {
      if (!checkBucket.evidence_links.includes(eid)) {
        checkBucket.evidence_links.push(eid);
      }
    }
  }

  // Weekly trend accumulation
  const week = entry.week;
  if (!bucket.weekly_trend[week]) {
    bucket.weekly_trend[week] = {
      week,
      evaluations: new Set(),
      total_checks: 0,
      passed_checks: 0,
      findings_count: 0,
      pass_rate: 1.0,
    };
  }

  const weekBucket = bucket.weekly_trend[week];
  weekBucket.evaluations.add(entry.conversation_id);
  weekBucket.total_checks++;
  if (entry.passed) {
    weekBucket.passed_checks++;
  } else {
    weekBucket.findings_count++;
  }
}

/**
 * Finalizes metric calculations and rates for an entity bucket.
 */
function finalizeEntityBucket(bucket) {
  bucket.total_evaluations = bucket.conversations_seen.size;
  delete bucket.conversations_seen;

  bucket.pass_rate = bucket.total_checks > 0
    ? Number((bucket.passed_checks / bucket.total_checks).toFixed(4))
    : 1.0;

  bucket.quality_band = determineQualityBand(bucket.pass_rate);

  // Finalize per-check pass rates
  bucket.rule_pass_rates = {};
  for (const [checkName, cb] of Object.entries(bucket.findings_by_check)) {
    cb.pass_rate = cb.evaluated > 0 ? Number((cb.passed / cb.evaluated).toFixed(4)) : 1.0;
    bucket.rule_pass_rates[checkName] = {
      evaluated: cb.evaluated,
      passed: cb.passed,
      failed: cb.failed,
      pass_rate: cb.pass_rate,
    };
  }

  // Finalize weekly trend array (sorted chronologically)
  const sortedWeeks = Object.keys(bucket.weekly_trend).sort();
  bucket.weekly_trend = sortedWeeks.map((w) => {
    const wb = bucket.weekly_trend[w];
    const passRate = wb.total_checks > 0
      ? Number((wb.passed_checks / wb.total_checks).toFixed(4))
      : 1.0;
    return {
      week: w,
      evaluations: wb.evaluations.size,
      total_checks: wb.total_checks,
      findings_count: wb.findings_count,
      pass_rate: passRate,
    };
  });

  return bucket;
}

/**
 * Computes QA scorecard rollups across agent versions, operators, and tenant client-groups.
 *
 * @param {Array<Object>} records EventLog records or Guardian finding objects
 * @param {Object} [options={}] Optional filters (e.g. tenantId, from, to)
 * @returns {Object} Complete scorecard rollup report conforming to AXI team_rollup model
 */
function computeScorecardRollups(records = [], options = {}) {
  const agentBuckets = {};
  const operatorBuckets = {};
  const clientGroupBuckets = {};

  let totalProcessed = 0;
  let overallChecks = 0;
  let overallPassed = 0;
  let overallFindings = 0;
  const uniqueConversations = new Set();

  const filterTenantId = options.tenantId || options.tenant_id;
  const fromTime = options.from ? Date.parse(options.from) : null;
  const toTime = options.to ? Date.parse(options.to) : null;

  for (const raw of records) {
    const entry = normalizeScorecardRecord(raw);
    if (!entry) continue;

    // Optional tenant filtering
    if (filterTenantId && entry.tenant_id !== filterTenantId) {
      continue;
    }

    // Optional time filtering
    if (fromTime !== null || toTime !== null) {
      const t = Date.parse(entry.timestamp);
      if (Number.isFinite(t)) {
        if (fromTime !== null && t < fromTime) continue;
        if (toTime !== null && t > toTime) continue;
      }
    }

    totalProcessed++;
    overallChecks++;
    uniqueConversations.add(entry.conversation_id);

    if (entry.passed) {
      overallPassed++;
    } else {
      overallFindings++;
    }

    // 1. Rollup per Agent Version
    const agentKey = entry.agent_version;
    if (!agentBuckets[agentKey]) {
      agentBuckets[agentKey] = createEntityBucket(agentKey, 'agent_version');
    }
    accumulateEntry(agentBuckets[agentKey], entry);

    // 2. Rollup per Operator
    const opKey = entry.operator_id;
    if (!operatorBuckets[opKey]) {
      operatorBuckets[opKey] = createEntityBucket(opKey, 'operator_id');
    }
    accumulateEntry(operatorBuckets[opKey], entry);

    // 3. Rollup per Tenant Client-Group
    const groupKey = entry.client_group;
    if (!clientGroupBuckets[groupKey]) {
      clientGroupBuckets[groupKey] = createEntityBucket(groupKey, 'client_group');
    }
    accumulateEntry(clientGroupBuckets[groupKey], entry);
  }

  const overallPassRate = overallChecks > 0
    ? Number((overallPassed / overallChecks).toFixed(4))
    : 1.0;

  return {
    engine: ENGINE_VERSION,
    generated_at: new Date().toISOString(),
    total_events_processed: totalProcessed,
    summary: {
      total_evaluations: uniqueConversations.size,
      total_checks: overallChecks,
      total_findings: overallFindings,
      overall_pass_rate: overallPassRate,
      quality_band: determineQualityBand(overallPassRate),
    },
    by_agent_version: Object.values(agentBuckets).map(finalizeEntityBucket),
    by_operator: Object.values(operatorBuckets).map(finalizeEntityBucket),
    by_client_group: Object.values(clientGroupBuckets).map(finalizeEntityBucket),
  };
}

module.exports = {
  computeScorecardRollups,
  getIsoWeek,
  determineQualityBand,
  normalizeScorecardRecord,
  QUALITY_BANDS,
  ENGINE_VERSION,
};
