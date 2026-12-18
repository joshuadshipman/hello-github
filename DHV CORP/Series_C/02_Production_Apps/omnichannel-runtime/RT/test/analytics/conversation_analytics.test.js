'use strict';

/**
 * Test Suite for Conversation Analytics Query API (OMNI-ANL-001)
 * ==============================================================
 * Authority: Law T0.1 / T3.1 / T4.2 / DoD OMNI-ANL-001
 *
 * Verifies:
 * 1. Date range validation and 92-day hard ceiling enforcement.
 * 2. Pure metrics calculations: counts, containment, transfer, completion, average turns.
 * 3. Route integration tests with Express:
 *    - Tenant authentication & RBAC authorization (analytics.read).
 *    - Strict cross-tenant data isolation.
 *    - Filtering by channel and disposition.
 *    - Pagination (limit, offset, has_more, next_cursor).
 *    - 92-day max range rejection over HTTP.
 */

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('http');

let conversationAnalyticsModule;
try {
  conversationAnalyticsModule = require('../../src/analytics/conversation_analytics_routes');
} catch (e) {
  conversationAnalyticsModule = require('../../../src/analytics/conversation_analytics_routes');
}

const {
  createConversationAnalyticsRouter,
  validateAnalyticsRange,
  filterConversations,
  calculateConversationMetrics,
  MAX_RANGE_DAYS,
} = conversationAnalyticsModule;

let createMemoryRepos;
try {
  ({ createMemoryRepos } = require('../../src/persistence/memory/index'));
} catch (e) {
  ({ createMemoryRepos } = require('../../../src/persistence/memory/index'));
}

/**
 * Helper to make local HTTP requests against an Express app.
 */
function makeRequest(app, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      const opts = {
        hostname: '127.0.0.1',
        port,
        path,
        method: 'GET',
        headers,
      };

      const req = http.request(opts, (res) => {
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => {
          server.close(() => {
            let data = null;
            try {
              data = JSON.parse(body);
            } catch (e) {
              data = body;
            }
            resolve({ status: res.statusCode, headers: res.headers, data });
          });
        });
      });

      req.on('error', (err) => {
        server.close(() => reject(err));
      });
      req.end();
    });
  });
}

describe('Conversation Analytics Query API (OMNI-ANL-001)', () => {
  describe('validateAnalyticsRange Unit Tests', () => {
    it('allows valid date ranges within 92 days', () => {
      const from = '2026-06-01T00:00:00.000Z';
      const to = '2026-08-30T00:00:00.000Z'; // 90 days
      const result = validateAnalyticsRange(from, to);

      assert.equal(result.valid, true);
      assert.equal(result.fromIso, from);
      assert.equal(result.toIso, to);
      assert.ok(result.rangeDays <= 92);
    });

    it('allows exactly 92 days range', () => {
      const from = new Date('2026-01-01T00:00:00.000Z');
      const to = new Date(from.getTime() + 92 * 24 * 60 * 60 * 1000);
      const result = validateAnalyticsRange(from.toISOString(), to.toISOString());

      assert.equal(result.valid, true);
      assert.equal(result.rangeDays, 92);
    });

    it('rejects query ranges exceeding 92 days with 400 error', () => {
      const from = new Date('2026-01-01T00:00:00.000Z');
      const to = new Date(from.getTime() + 93 * 24 * 60 * 60 * 1000); // 93 days
      const result = validateAnalyticsRange(from.toISOString(), to.toISOString());

      assert.equal(result.error, 'invalid_parameter');
      assert.ok(result.message.includes('Query range exceeds maximum of 92 days.'));
      assert.equal(result.max_days, 92);
    });

    it('rejects invalid date formats', () => {
      const badFrom = validateAnalyticsRange('not-a-date', '2026-08-01');
      assert.equal(badFrom.error, 'invalid_parameter');
      assert.ok(badFrom.message.includes('Invalid "from" date format.'));

      const badTo = validateAnalyticsRange('2026-08-01', 'not-a-date');
      assert.equal(badTo.error, 'invalid_parameter');
      assert.ok(badTo.message.includes('Invalid "to" date format.'));
    });

    it('rejects when "from" is after "to"', () => {
      const result = validateAnalyticsRange('2026-09-01', '2026-08-01');
      assert.equal(result.error, 'invalid_parameter');
      assert.ok(result.message.includes('"from" date must be earlier than or equal to "to" date.'));
    });

    it('defaults to valid 30-day window when "from" is omitted', () => {
      const to = '2026-09-15T00:00:00.000Z';
      const result = validateAnalyticsRange(undefined, to);
      assert.equal(result.valid, true);
      assert.equal(result.rangeDays, 30);
    });
  });

  describe('calculateConversationMetrics Unit Tests', () => {
    it('computes accurate counts, containment, transfer, completion, and average turns', () => {
      const conversations = [
        {
          conversation_id: 'conv_1',
          channel: 'chat',
          status: 'CLOSED',
          disposition: 'RESOLVED',
          turn_count: 4,
        },
        {
          conversation_id: 'conv_2',
          channel: 'chat',
          status: 'CLOSED',
          disposition: 'RESOLVED',
          turn_count: 6,
        },
        {
          conversation_id: 'conv_3',
          channel: 'voice',
          status: 'CLOSED',
          disposition: 'TRANSFERRED',
          turn_count: 8,
          transferred: true,
        },
        {
          conversation_id: 'conv_4',
          channel: 'sms',
          status: 'CLOSED',
          disposition: 'ABANDONED',
          turn_count: 2,
        },
      ];

      const metrics = calculateConversationMetrics(conversations);

      // Counts
      assert.equal(metrics.counts.total, 4);
      assert.equal(metrics.counts.by_channel.chat, 2);
      assert.equal(metrics.counts.by_channel.voice, 1);
      assert.equal(metrics.counts.by_channel.sms, 1);
      assert.equal(metrics.counts.by_disposition.RESOLVED, 2);
      assert.equal(metrics.counts.by_disposition.TRANSFERRED, 1);
      assert.equal(metrics.counts.by_disposition.ABANDONED, 1);

      // Containment: conv_1 and conv_2 resolved without transfer -> 2/4 = 0.5 (50%)
      assert.equal(metrics.metrics.containment.count, 2);
      assert.equal(metrics.metrics.containment.rate, 0.5);

      // Transfer: conv_3 transferred -> 1/4 = 0.25 (25%)
      assert.equal(metrics.metrics.transfer.count, 1);
      assert.equal(metrics.metrics.transfer.rate, 0.25);

      // Completion: conv_1, conv_2, conv_3 closed and not abandoned/timeout -> 3/4 = 0.75 (75%)
      assert.equal(metrics.metrics.completion.count, 3);
      assert.equal(metrics.metrics.completion.rate, 0.75);

      // Average turns: (4 + 6 + 8 + 2) / 4 = 20 / 4 = 5.0
      assert.equal(metrics.metrics.average_turns, 5.0);
    });

    it('handles empty conversation set gracefully without division by zero', () => {
      const metrics = calculateConversationMetrics([]);

      assert.equal(metrics.counts.total, 0);
      assert.deepEqual(metrics.counts.by_channel, {});
      assert.equal(metrics.metrics.containment.rate, 0.0);
      assert.equal(metrics.metrics.transfer.rate, 0.0);
      assert.equal(metrics.metrics.completion.rate, 0.0);
      assert.equal(metrics.metrics.average_turns, 0.0);
    });
  });

  describe('Route Integration & Cross-Tenant Security', () => {
    let repos;
    let app;
    const TENANT_A = 'tenant_alpha';
    const TENANT_B = 'tenant_beta';

    beforeEach(async () => {
      repos = createMemoryRepos();

      // Seed Tenant A conversations
      await repos.conversations.put(TENANT_A, {
        conversation_id: 'conv_a1',
        tenant_id: TENANT_A,
        channel: 'chat',
        status: 'CLOSED',
        disposition: 'RESOLVED',
        opened_at: '2026-08-01T10:00:00.000Z',
        closed_at: '2026-08-01T10:05:00.000Z',
        turn_count: 5,
      });

      await repos.conversations.put(TENANT_A, {
        conversation_id: 'conv_a2',
        tenant_id: TENANT_A,
        channel: 'voice',
        status: 'CLOSED',
        disposition: 'TRANSFERRED',
        opened_at: '2026-08-05T14:00:00.000Z',
        closed_at: '2026-08-05T14:10:00.000Z',
        turn_count: 9,
      });

      // Seed Tenant B conversation
      await repos.conversations.put(TENANT_B, {
        conversation_id: 'conv_b1',
        tenant_id: TENANT_B,
        channel: 'sms',
        status: 'CLOSED',
        disposition: 'RESOLVED',
        opened_at: '2026-08-02T12:00:00.000Z',
        closed_at: '2026-08-02T12:02:00.000Z',
        turn_count: 2,
      });

      app = express();
      app.use(express.json());

      // Mock auth middleware for testing
      app.use((req, res, next) => {
        const authHeader = req.headers['authorization'];
        if (authHeader === 'Bearer token_tenant_a') {
          req.principal = { tenant_id: TENANT_A, roles: ['ANALYST'], permissions: ['analytics.read'] };
        } else if (authHeader === 'Bearer token_tenant_b') {
          req.principal = { tenant_id: TENANT_B, roles: ['ADMIN'], permissions: ['analytics.read'] };
        } else if (authHeader === 'Bearer token_no_permission') {
          req.principal = { tenant_id: TENANT_A, roles: ['OPERATOR'], permissions: [] };
        } else if (authHeader === 'Bearer token_no_tenant') {
          req.principal = { roles: ['ADMIN'], permissions: ['analytics.read'] };
        }
        next();
      });

      const analyticsRouter = createConversationAnalyticsRouter({ repos });
      app.use(analyticsRouter);
    });

    it('returns 401 when principal is missing a tenant', async () => {
      const res = await makeRequest(app, '/analytics/conversations', {
        authorization: 'Bearer token_no_tenant',
      });
      assert.equal(res.status, 401);
      assert.equal(res.data.error, 'unauthenticated');
    });

    it('returns 403 when principal lacks analytics.read permission', async () => {
      const res = await makeRequest(app, '/analytics/conversations', {
        authorization: 'Bearer token_no_permission',
      });
      assert.equal(res.status, 403);
      assert.equal(res.data.error, 'forbidden');
    });

    it('returns 200 with tenant-scoped analytics for authorized principal', async () => {
      const res = await makeRequest(app, '/analytics/conversations?from=2026-08-01T00:00:00Z&to=2026-08-31T23:59:59Z', {
        authorization: 'Bearer token_tenant_a',
      });

      assert.equal(res.status, 200);
      assert.ok(res.data.analytics);
      assert.equal(res.data.analytics.counts.total, 2);
      assert.equal(res.data.analytics.counts.by_channel.chat, 1);
      assert.equal(res.data.analytics.counts.by_channel.voice, 1);
      assert.equal(res.data.analytics.metrics.containment.count, 1);
      assert.equal(res.data.analytics.metrics.containment.rate, 0.5);
      assert.equal(res.data.analytics.metrics.transfer.count, 1);
      assert.equal(res.data.analytics.metrics.transfer.rate, 0.5);
      assert.equal(res.data.analytics.metrics.completion.count, 2);
      assert.equal(res.data.analytics.metrics.completion.rate, 1.0);
      assert.equal(res.data.analytics.metrics.average_turns, 7.0); // (5 + 9) / 2 = 7.0

      // Items list only contains Tenant A items
      assert.equal(res.data.items.length, 2);
      assert.equal(res.data.items[0].conversation_id, 'conv_a2'); // sorted newest first
      assert.equal(res.data.items[1].conversation_id, 'conv_a1');
    });

    it('enforces strict cross-tenant data isolation (Tenant B sees only Tenant B)', async () => {
      const res = await makeRequest(app, '/analytics/conversations?from=2026-08-01T00:00:00Z&to=2026-08-31T23:59:59Z', {
        authorization: 'Bearer token_tenant_b',
      });

      assert.equal(res.status, 200);
      assert.equal(res.data.analytics.counts.total, 1);
      assert.equal(res.data.analytics.counts.by_channel.sms, 1);
      assert.equal(res.data.items.length, 1);
      assert.equal(res.data.items[0].conversation_id, 'conv_b1');
    });

    it('filters by channel correctly', async () => {
      const res = await makeRequest(app, '/analytics/conversations?from=2026-08-01T00:00:00Z&to=2026-08-31T23:59:59Z&channel=chat', {
        authorization: 'Bearer token_tenant_a',
      });

      assert.equal(res.status, 200);
      assert.equal(res.data.analytics.counts.total, 1);
      assert.equal(res.data.items.length, 1);
      assert.equal(res.data.items[0].channel, 'chat');
      assert.equal(res.data.items[0].conversation_id, 'conv_a1');
    });

    it('filters by disposition correctly', async () => {
      const res = await makeRequest(app, '/analytics/conversations?from=2026-08-01T00:00:00Z&to=2026-08-31T23:59:59Z&disposition=TRANSFERRED', {
        authorization: 'Bearer token_tenant_a',
      });

      assert.equal(res.status, 200);
      assert.equal(res.data.analytics.counts.total, 1);
      assert.equal(res.data.items.length, 1);
      assert.equal(res.data.items[0].disposition, 'TRANSFERRED');
      assert.equal(res.data.items[0].conversation_id, 'conv_a2');
    });

    it('enforces 92-day max query range over HTTP with 400 status', async () => {
      const res = await makeRequest(app, '/analytics/conversations?from=2026-01-01T00:00:00Z&to=2026-06-01T00:00:00Z', {
        authorization: 'Bearer token_tenant_a',
      });

      assert.equal(res.status, 400);
      assert.equal(res.data.error, 'invalid_parameter');
      assert.ok(res.data.message.includes('Query range exceeds maximum of 92 days.'));
    });

    it('supports pagination parameters (limit and offset)', async () => {
      const res = await makeRequest(app, '/analytics/conversations?from=2026-08-01T00:00:00Z&to=2026-08-31T23:59:59Z&limit=1&offset=0', {
        authorization: 'Bearer token_tenant_a',
      });

      assert.equal(res.status, 200);
      assert.equal(res.data.items.length, 1);
      assert.equal(res.data.pagination.total, 2);
      assert.equal(res.data.pagination.limit, 1);
      assert.equal(res.data.pagination.offset, 0);
      assert.equal(res.data.pagination.has_more, true);
      assert.equal(res.data.pagination.next_cursor, '1');

      // Next page
      const nextRes = await makeRequest(app, '/analytics/conversations?from=2026-08-01T00:00:00Z&to=2026-08-31T23:59:59Z&limit=1&offset=1', {
        authorization: 'Bearer token_tenant_a',
      });

      assert.equal(nextRes.status, 200);
      assert.equal(nextRes.data.items.length, 1);
      assert.equal(nextRes.data.pagination.offset, 1);
      assert.equal(nextRes.data.pagination.has_more, false);
      assert.equal(nextRes.data.pagination.next_cursor, null);
    });
  });
});
