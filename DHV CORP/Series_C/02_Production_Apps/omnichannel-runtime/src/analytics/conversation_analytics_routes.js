'use strict';

/**
 * Conversation Analytics Query API (OMNI-ANL-001)
 * =================================================
 * Authority: Law T0.1 / T3.1 / T4.2 / DoD OMNI-ANL-001
 *
 * Implements:
 * GET /analytics/conversations?from&to&channel&disposition (permission: analytics.read)
 * - Counts, containment, transfer, completion, average turns from persistence repos (tenant-scoped)
 * - Maximum query range: 92 days
 * - Pagination support (limit, offset/cursor)
 * - Strict tenant isolation & RBAC authorization
 */

const express = require('express');

let csvExportModule;
try {
  csvExportModule = require('./csv_export');
} catch (e) {
  try {
    csvExportModule = require('../../src/analytics/csv_export');
  } catch (err) {
    csvExportModule = require('../../../src/analytics/csv_export');
  }
}
const {
  streamConversationsCsv,
  formatConversationsCsv,
  sanitizeCsvCell,
  maskPhone,
  maskEmail,
  maskName,
  hasDataExportPermission
} = csvExportModule;

const MAX_RANGE_DAYS = 92;
const MAX_RANGE_MS = MAX_RANGE_DAYS * 24 * 60 * 60 * 1000;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const KNOWN_DISPOSITIONS = Object.freeze([
  'RESOLVED',
  'TRANSFERRED',
  'ESCALATED',
  'ABANDONED',
  'TIMEOUT',
  'OTHER',
]);

/**
 * Extract tenant ID strictly from authenticated principal.
 */
function principalTenantId(req) {
  const p = req.principal || req.user || req.operator;
  if (!p || typeof p !== 'object') return null;
  return p.tenant_id || p.tenantId || null;
}

/**
 * Check if principal holds analytics.read permission.
 */
function hasAnalyticsReadPermission(principal, tenantId) {
  if (!principal || typeof principal !== 'object') return false;

  // Direct permissions array
  if (Array.isArray(principal.permissions) && principal.permissions.includes('analytics.read')) {
    return true;
  }

  // RBAC helper check if available
  try {
    const { can } = require('../security/rbac');
    if (typeof can === 'function') {
      return can(principal, 'analytics.read', { tenantId });
    }
  } catch (err) {
    try {
      const { can } = require('../../src/security/rbac');
      if (typeof can === 'function') {
        return can(principal, 'analytics.read', { tenantId });
      }
    } catch (err2) {
      // fallback to role inspection
    }
  }

  const roles = Array.isArray(principal.roles)
    ? principal.roles
    : (typeof principal.role === 'string' ? [principal.role] : []);

  const allowedRoles = ['OWNER', 'ADMIN', 'ANALYST', 'SUPERVISOR', 'VIEWER', 'DEVELOPER'];
  return roles.some((r) => typeof r === 'string' && allowedRoles.includes(r.toUpperCase()));
}

/**
 * Validates date range parameters against the 92-day ceiling.
 */
function validateAnalyticsRange(fromParam, toParam, now = new Date()) {
  let toDate;
  if (!toParam) {
    toDate = now instanceof Date ? now : new Date(now);
  } else {
    toDate = new Date(toParam);
  }

  if (Number.isNaN(toDate.getTime())) {
    return { error: 'invalid_parameter', message: 'Invalid "to" date format.' };
  }

  let fromDate;
  if (!fromParam) {
    // Default to 30 days prior to toDate
    fromDate = new Date(toDate.getTime() - 30 * 24 * 60 * 60 * 1000);
  } else {
    fromDate = new Date(fromParam);
  }

  if (Number.isNaN(fromDate.getTime())) {
    return { error: 'invalid_parameter', message: 'Invalid "from" date format.' };
  }

  if (fromDate > toDate) {
    return { error: 'invalid_parameter', message: '"from" date must be earlier than or equal to "to" date.' };
  }

  const diffMs = toDate.getTime() - fromDate.getTime();
  if (diffMs > MAX_RANGE_MS) {
    return {
      error: 'invalid_parameter',
      message: `Query range exceeds maximum of ${MAX_RANGE_DAYS} days.`,
      max_days: MAX_RANGE_DAYS,
    };
  }

  return {
    valid: true,
    fromDate,
    toDate,
    fromIso: fromDate.toISOString(),
    toIso: toDate.toISOString(),
    rangeDays: Math.ceil(diffMs / (24 * 60 * 60 * 1000)),
  };
}

/**
 * Determine conversation channel, disposition, and status normalized.
 */
function normalizeConversationRecord(conv) {
  const channel = (conv.channel || (conv.metadata && conv.metadata.channel) || 'chat').toLowerCase();
  const disposition = typeof conv.disposition === 'string' ? conv.disposition.trim().toUpperCase() : 'RESOLVED';
  const status = typeof conv.status === 'string' ? conv.status.trim().toUpperCase() : 'CLOSED';
  const openedAt = conv.opened_at || conv.created_at || conv.createdAt || new Date().toISOString();
  const closedAt = conv.closed_at || conv.ended_at || null;

  return {
    ...conv,
    normalized_channel: channel,
    normalized_disposition: disposition,
    normalized_status: status,
    normalized_opened_at: openedAt,
    normalized_closed_at: closedAt,
  };
}

/**
 * Filter conversations by time window, channel, and disposition.
 */
function filterConversations(conversations, filters) {
  const { fromDate, toDate, channel, disposition } = filters;
  const fromTime = fromDate.getTime();
  const toTime = toDate.getTime();
  const filterChannel = channel ? channel.trim().toLowerCase() : null;
  const filterDisp = disposition ? disposition.trim().toUpperCase() : null;

  return conversations.filter((c) => {
    const openedTime = Date.parse(c.opened_at || c.created_at || c.createdAt || 0);
    if (!Number.isFinite(openedTime)) return false;
    if (openedTime < fromTime || openedTime > toTime) return false;

    if (filterChannel) {
      const ch = (c.channel || (c.metadata && c.metadata.channel) || 'chat').toLowerCase();
      if (ch !== filterChannel) return false;
    }

    if (filterDisp) {
      const disp = typeof c.disposition === 'string' ? c.disposition.trim().toUpperCase() : 'RESOLVED';
      if (disp !== filterDisp) return false;
    }

    return true;
  });
}

/**
 * Calculate conversation analytics metrics over a collection of conversations.
 */
function calculateConversationMetrics(conversations, messageCounts = {}) {
  const total = conversations.length;
  const byChannel = {};
  const byDisposition = {};
  const byStatus = {};

  let containedCount = 0;
  let transferCount = 0;
  let completedCount = 0;
  let totalTurns = 0;

  for (const raw of conversations) {
    const c = normalizeConversationRecord(raw);

    // Channel breakdown
    byChannel[c.normalized_channel] = (byChannel[c.normalized_channel] || 0) + 1;

    // Disposition breakdown
    byDisposition[c.normalized_disposition] = (byDisposition[c.normalized_disposition] || 0) + 1;

    // Status breakdown
    byStatus[c.normalized_status] = (byStatus[c.normalized_status] || 0) + 1;

    // Transfer check: transferred/escalated to human operator
    const isTransferred = c.normalized_disposition === 'TRANSFERRED' ||
      c.normalized_disposition === 'ESCALATED' ||
      c.transferred === true ||
      c.escalated === true ||
      Boolean(c.handoff_id);

    if (isTransferred) {
      transferCount++;
    }

    // Containment check: resolved without human transfer/escalation
    const isContained = c.normalized_disposition === 'RESOLVED' && !isTransferred;
    if (isContained) {
      containedCount++;
    }

    // Completion check: closed without abandonment or timeout
    const isCompleted = c.normalized_status === 'CLOSED' &&
      c.normalized_disposition !== 'ABANDONED' &&
      c.normalized_disposition !== 'TIMEOUT';
    if (isCompleted) {
      completedCount++;
    }

    // Turn count calculation
    const cid = c.conversation_id || c.id;
    let turns = 0;
    if (typeof c.turn_count === 'number') {
      turns = c.turn_count;
    } else if (typeof c.message_count === 'number') {
      turns = c.message_count;
    } else if (messageCounts && typeof messageCounts[cid] === 'number') {
      turns = messageCounts[cid];
    } else if (Array.isArray(c.messages)) {
      turns = c.messages.length;
    } else if (Array.isArray(c.transcript)) {
      turns = c.transcript.length;
    }
    totalTurns += turns;
  }

  const containmentRate = total > 0 ? Number((containedCount / total).toFixed(4)) : 0.0;
  const transferRate = total > 0 ? Number((transferCount / total).toFixed(4)) : 0.0;
  const completionRate = total > 0 ? Number((completedCount / total).toFixed(4)) : 0.0;
  const averageTurns = total > 0 ? Number((totalTurns / total).toFixed(2)) : 0.0;

  return {
    counts: {
      total,
      by_channel: byChannel,
      by_disposition: byDisposition,
      by_status: byStatus,
    },
    metrics: {
      containment: {
        count: containedCount,
        rate: containmentRate,
      },
      transfer: {
        count: transferCount,
        rate: transferRate,
      },
      completion: {
        count: completedCount,
        rate: completionRate,
      },
      average_turns: averageTurns,
    },
  };
}

/**
 * Creates the conversation analytics Express router.
 * @param {Object} deps
 * @param {Object} deps.repos Persistence repositories containing conversations and messages
 */
function createConversationAnalyticsRouter(deps = {}) {
  const router = express.Router();
  const repos = deps.repos || deps;
  const convRepo = repos.conversations || deps.conversationRepo;
  const messageRepo = repos.messages || deps.messageRepo;

  if (!convRepo) {
    throw new Error('createConversationAnalyticsRouter requires repos.conversations');
  }

  router.get('/analytics/conversations', async (req, res, next) => {
    try {
      // 1. Tenant Authentication Check
      const tenantId = principalTenantId(req);
      if (!tenantId) {
        return res.status(401).json({
          error: 'unauthenticated',
          message: 'Authenticated principal is missing a tenant.',
        });
      }

      // 2. Permission Check
      const principal = req.principal || req.user || req.operator;
      if (!hasAnalyticsReadPermission(principal, tenantId)) {
        return res.status(403).json({
          error: 'forbidden',
          message: 'Missing permission: analytics.read',
        });
      }

      // 3. Date Range Validation (Max 92 days)
      const rangeCheck = validateAnalyticsRange(req.query.from, req.query.to);
      if (rangeCheck.error) {
        return res.status(400).json(rangeCheck);
      }

      // 4. Pagination Parameters
      const limit = Math.max(1, Math.min(MAX_LIMIT, parseInt(req.query.limit, 10) || DEFAULT_LIMIT));
      const offset = Math.max(0, parseInt(req.query.cursor || req.query.offset, 10) || 0);

      // 5. Query Persistence Repository (Tenant-Scoped)
      let allTenantConversations = [];
      if (typeof convRepo.query === 'function') {
        allTenantConversations = await convRepo.query(tenantId);
      } else if (typeof convRepo.listByTenant === 'function') {
        allTenantConversations = await convRepo.listByTenant(tenantId);
      } else if (typeof convRepo.list === 'function') {
        allTenantConversations = await convRepo.list(tenantId);
      }

      // 6. Filter by Window, Channel, and Disposition
      const filtered = filterConversations(allTenantConversations, {
        fromDate: rangeCheck.fromDate,
        toDate: rangeCheck.toDate,
        channel: req.query.channel,
        disposition: req.query.disposition,
      });

      // 7. Extract message counts for average turns if messageRepo is available
      const messageCounts = {};
      if (messageRepo && typeof messageRepo.query === 'function') {
        try {
          const tenantMessages = await messageRepo.query(tenantId);
          for (const m of tenantMessages) {
            const cid = m.conversation_id || m.conversationId;
            if (cid) {
              messageCounts[cid] = (messageCounts[cid] || 0) + 1;
            }
          }
        } catch (e) {
          // ignore message count lookup errors, fall back to record fields
        }
      }

      // 8. Calculate Aggregated Metrics (Across all matching conversations)
      const metricsData = calculateConversationMetrics(filtered, messageCounts);

      // 9. Paginate Items
      // Sort newest first
      filtered.sort((a, b) => {
        const ta = Date.parse(a.opened_at || a.created_at || a.createdAt || 0);
        const tb = Date.parse(b.opened_at || b.created_at || b.createdAt || 0);
        return tb - ta;
      });

      const paginatedItems = filtered.slice(offset, offset + limit).map((c) => {
        const cid = c.conversation_id || c.id;
        const channel = (c.channel || (c.metadata && c.metadata.channel) || 'chat').toLowerCase();
        const disposition = typeof c.disposition === 'string' ? c.disposition.trim().toUpperCase() : 'RESOLVED';
        const status = typeof c.status === 'string' ? c.status.trim().toUpperCase() : 'CLOSED';
        const turns = typeof c.turn_count === 'number'
          ? c.turn_count
          : (typeof messageCounts[cid] === 'number' ? messageCounts[cid] : (Array.isArray(c.messages) ? c.messages.length : 0));

        return {
          conversation_id: cid,
          customer_id: c.customer_id || null,
          channel,
          status,
          disposition,
          opened_at: c.opened_at || c.created_at || null,
          closed_at: c.closed_at || c.ended_at || null,
          turn_count: turns,
        };
      });

      const hasMore = offset + limit < filtered.length;
      const nextCursor = hasMore ? String(offset + limit) : null;

      res.status(200).json({
        analytics: {
          time_range: {
            from: rangeCheck.fromIso,
            to: rangeCheck.toIso,
            range_days: rangeCheck.rangeDays,
          },
          ...metricsData,
        },
        items: paginatedItems,
        pagination: {
          total: filtered.length,
          limit,
          offset,
          has_more: hasMore,
          next_cursor: nextCursor,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  const customerRepo = repos.customers || deps.customerRepo;

  async function handleCsvExport(req, res, next) {
    try {
      // 1. Tenant Authentication Check
      const tenantId = principalTenantId(req);
      if (!tenantId) {
        return res.status(401).json({
          error: 'unauthenticated',
          message: 'Authenticated principal is missing a tenant.',
        });
      }

      // Check path/query/body tenant spoofing
      const spoofCandidate = req.query && (req.query.tenant_id || req.query.tenantId);
      if (spoofCandidate && spoofCandidate !== tenantId) {
        return res.status(403).json({
          error: 'forbidden',
          message: 'Tenant spoofing rejected',
        });
      }

      // 2. Permission Check (analytics.read)
      const principal = req.principal || req.user || req.operator;
      if (!hasAnalyticsReadPermission(principal, tenantId)) {
        return res.status(403).json({
          error: 'forbidden',
          message: 'Missing permission: analytics.read',
        });
      }

      // 3. Date Range Validation (Max 92 days)
      const rangeCheck = validateAnalyticsRange(req.query.from, req.query.to);
      if (rangeCheck.error) {
        return res.status(400).json(rangeCheck);
      }

      // 4. Query Persistence Repository (Tenant-Scoped)
      let allTenantConversations = [];
      if (typeof convRepo.query === 'function') {
        allTenantConversations = await convRepo.query(tenantId);
      } else if (typeof convRepo.listByTenant === 'function') {
        allTenantConversations = await convRepo.listByTenant(tenantId);
      } else if (typeof convRepo.list === 'function') {
        allTenantConversations = await convRepo.list(tenantId);
      }

      // 5. Filter by Window, Channel, and Disposition
      const filtered = filterConversations(allTenantConversations, {
        fromDate: rangeCheck.fromDate,
        toDate: rangeCheck.toDate,
        channel: req.query.channel,
        disposition: req.query.disposition,
      });

      // Sort newest first
      filtered.sort((a, b) => {
        const ta = Date.parse(a.opened_at || a.created_at || a.createdAt || 0);
        const tb = Date.parse(b.opened_at || b.created_at || b.createdAt || 0);
        return tb - ta;
      });

      // 6. Enrich with customer records if customerRepo is available
      const customersMap = {};
      if (customerRepo && typeof customerRepo.get === 'function') {
        for (const c of filtered) {
          const custId = c.customer_id || (c.customer && c.customer.id);
          if (custId && !customersMap[custId]) {
            try {
              const custDoc = await customerRepo.get(tenantId, custId);
              if (custDoc) {
                customersMap[custId] = custDoc;
              }
            } catch (_) {}
          }
        }
      }

      // 7. Check if caller has data.export permission for PII unmasking
      const canExportPii = hasDataExportPermission(principal, tenantId);

      // 8. Stream CSV response
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `conversations-${tenantId}-${timestamp}.csv`;

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

      streamConversationsCsv({
        conversations: filtered,
        customers: customersMap,
        hasExportPermission: canExportPii,
        outputStream: res,
      });
    } catch (err) {
      next(err);
    }
  }

  router.get('/analytics/conversations.csv', handleCsvExport);
  router.get('/conversations.csv', handleCsvExport);

  return router;
}

module.exports = {
  createConversationAnalyticsRouter,
  validateAnalyticsRange,
  filterConversations,
  calculateConversationMetrics,
  MAX_RANGE_DAYS,
  MAX_RANGE_MS,
  KNOWN_DISPOSITIONS,
  streamConversationsCsv,
  formatConversationsCsv,
  sanitizeCsvCell,
  maskPhone,
  maskEmail,
  maskName,
  hasDataExportPermission,
};
