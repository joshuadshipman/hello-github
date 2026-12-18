'use strict';

/**
 * Unit and Integration Test Suite for Conversation Analytics CSV Export (OMNI-ANL-002)
 * ======================================================================================
 * Authority: Law T0.1 / T3.1 / T3.2 / OWASP CWE-1236 / DoD OMNI-ANL-002
 *
 * Verifies:
 * 1. Formula-injection safety (OWASP):
 *    Any cell starting with '=', '+', '-', '@' MUST be prefixed with an apostrophe (').
 * 2. PII masking:
 *    Caller must hold 'data.export' permission to receive unmasked PII;
 *    otherwise customer phone, email, name are masked (e.g. +1555****1234).
 * 3. Pure helpers:
 *    sanitizeCsvCell, maskPhone, maskEmail, maskName, hasDataExportPermission.
 * 4. HTTP Route Integration (GET /analytics/conversations.csv):
 *    - Streaming CSV response with Content-Type: text/csv and Content-Disposition header.
 *    - Tenant authentication and analytics.read permission enforcement.
 *    - Tenant isolation and spoofing rejection (403).
 *    - 92-day max date range enforcement (400).
 *    - Masked vs unmasked PII output based on caller's data.export permission.
 *    - Formula injection neutralization in HTTP response stream.
 */

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('http');

let csvExportModule;
try {
  csvExportModule = require('../../src/analytics/csv_export');
} catch (e) {
  csvExportModule = require('../../../src/analytics/csv_export');
}

const {
  CSV_HEADER_COLUMNS,
  FORMULA_TRIGGERS,
  sanitizeCsvCell,
  maskPhone,
  maskEmail,
  maskName,
  hasDataExportPermission,
  buildCsvRowData,
  streamConversationsCsv,
  formatConversationsCsv
} = csvExportModule;

let routesModule;
try {
  routesModule = require('../../src/analytics/conversation_analytics_routes');
} catch (e) {
  routesModule = require('../../../src/analytics/conversation_analytics_routes');
}

const { createConversationAnalyticsRouter } = routesModule;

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

describe('Conversation Analytics CSV Export (OMNI-ANL-002)', () => {
  describe('Formula Injection Safety & CSV Sanitization', () => {
    it('defines the standard formula triggers: =, +, -, @', () => {
      assert.deepEqual(FORMULA_TRIGGERS, ['=', '+', '-', '@']);
    });

    it('prefixes formula triggers with an apostrophe and properly quotes them', () => {
      // Cell starting with '='
      const resEq = sanitizeCsvCell('=cmd|"/C calc"!A0');
      assert.ok(resEq.startsWith('"\'='), 'Must be prefixed with apostrophe inside quotes');
      assert.equal(resEq, '"\'=cmd|""/C calc""!A0"');

      // Cell starting with '+'
      const resPlus = sanitizeCsvCell('+15551234567');
      assert.equal(resPlus, '"\'+15551234567"');

      // Cell starting with '-'
      const resMinus = sanitizeCsvCell('-50.00');
      assert.equal(resMinus, '"\'-50.00"');

      // Cell starting with '@'
      const resAt = sanitizeCsvCell('@SUM(A1:B10)');
      assert.equal(resAt, '"\'@SUM(A1:B10)"');
    });

    it('prefixes formula triggers preceded by leading whitespace', () => {
      const resLeadingSpace = sanitizeCsvCell('   =1+1');
      assert.ok(resLeadingSpace.startsWith('"\'   =1+1"'));
    });

    it('does not prefix benign text or numbers without formula triggers', () => {
      assert.equal(sanitizeCsvCell('normal text'), 'normal text');
      assert.equal(sanitizeCsvCell(12345), '12345');
      assert.equal(sanitizeCsvCell('RESOLVED'), 'RESOLVED');
    });

    it('handles commas, quotes, and newlines in text with proper RFC 4180 escaping', () => {
      assert.equal(sanitizeCsvCell('Smith, John'), '"Smith, John"');
      assert.equal(sanitizeCsvCell('Say "Hello"'), '"Say ""Hello"""');
      assert.equal(sanitizeCsvCell("Line1\nLine2"), '"Line1\nLine2"');
    });

    it('handles null, undefined, and empty string gracefully', () => {
      assert.equal(sanitizeCsvCell(null), '');
      assert.equal(sanitizeCsvCell(undefined), '');
      assert.equal(sanitizeCsvCell(''), '');
    });
  });

  describe('PII Masking Pure Helpers', () => {
    it('masks phone numbers preserving country/area code and last 4 digits', () => {
      assert.equal(maskPhone('+15550101234'), '+1555****1234');
      assert.equal(maskPhone('+15551234567'), '+1555****4567');
      assert.equal(maskPhone('+442071234567'), '+4420****4567');
      assert.equal(maskPhone(''), '');
      assert.equal(maskPhone(null), '');
    });

    it('masks email addresses preserving first and last char of username and domain', () => {
      assert.equal(maskEmail('john.doe@example.com'), 'j****e@example.com');
      assert.equal(maskEmail('alice@domain.org'), 'a****e@domain.org');
      assert.equal(maskEmail('me@test.com'), 'm****@test.com');
      assert.equal(maskEmail(''), '');
      assert.equal(maskEmail(null), '');
    });

    it('masks names preserving first initial of each name component', () => {
      assert.equal(maskName('John Doe'), 'J*** D***');
      assert.equal(maskName('Alice Marie Smith'), 'A*** M*** S***');
      assert.equal(maskName('Madonna'), 'M***');
      assert.equal(maskName(''), '');
      assert.equal(maskName(null), '');
    });

    it('checks data.export permission accurately', () => {
      assert.equal(hasDataExportPermission({ permissions: ['data.export'] }, 't1'), true);
      assert.equal(hasDataExportPermission({ role: 'OWNER' }, 't1'), true);
      assert.equal(hasDataExportPermission({ role: 'ADMIN' }, 't1'), true);
      assert.equal(hasDataExportPermission({ role: 'VIEWER' }, 't1'), false);
      assert.equal(hasDataExportPermission({ role: 'OPERATOR' }, 't1'), false);
      assert.equal(hasDataExportPermission({ role: 'ANALYST', permissions: ['analytics.read'] }, 't1'), false);
    });
  });

  describe('CSV Formatting & Row Generation', () => {
    it('includes all required standard header columns', () => {
      assert.deepEqual(CSV_HEADER_COLUMNS, [
        'conversation_id',
        'opened_at',
        'closed_at',
        'channel',
        'status',
        'disposition',
        'turn_count',
        'customer_id',
        'customer_name',
        'customer_phone',
        'customer_email'
      ]);
    });

    it('formats conversations with unmasked PII when caller has data.export', () => {
      const convs = [
        {
          conversation_id: 'conv_1',
          opened_at: '2026-08-01T10:00:00.000Z',
          closed_at: '2026-08-01T10:05:00.000Z',
          channel: 'chat',
          status: 'CLOSED',
          disposition: 'RESOLVED',
          turn_count: 6,
          customer_id: 'cust_101',
          customer_name: 'Jane Doe',
          customer_phone: '+15550109999',
          customer_email: 'jane@example.com'
        }
      ];

      const csv = formatConversationsCsv({
        conversations: convs,
        hasExportPermission: true
      });

      assert.ok(csv.includes('conversation_id,opened_at,closed_at'));
      assert.ok(csv.includes('Jane Doe'), 'Unmasked name must appear');
      assert.ok(csv.includes('jane@example.com'), 'Unmasked email must appear');
      // Phone starts with '+', so formula injection safety prefixes with apostrophe
      assert.ok(csv.includes("'+15550109999"), 'Phone with + must be formula-safe');
    });

    it('formats conversations with masked PII when caller lacks data.export', () => {
      const convs = [
        {
          conversation_id: 'conv_2',
          opened_at: '2026-08-01T11:00:00.000Z',
          closed_at: '2026-08-01T11:15:00.000Z',
          channel: 'voice',
          status: 'CLOSED',
          disposition: 'TRANSFERRED',
          turn_count: 8,
          customer_id: 'cust_102',
          customer_name: 'Robert Davis',
          customer_phone: '+15550105678',
          customer_email: 'robert@company.com'
        }
      ];

      const csv = formatConversationsCsv({
        conversations: convs,
        hasExportPermission: false
      });

      assert.ok(!csv.includes('Robert Davis'), 'Raw name must NOT appear');
      assert.ok(csv.includes('R*** D***'), 'Masked name must appear');
      assert.ok(!csv.includes('robert@company.com'), 'Raw email must NOT appear');
      assert.ok(csv.includes('r****t@company.com'), 'Masked email must appear');
      assert.ok(!csv.includes('+15550105678'), 'Raw phone must NOT appear unmasked');
      assert.ok(csv.includes('+1555****5678'), 'Masked phone must appear');
    });
  });

  describe('Route Integration (GET /analytics/conversations.csv)', () => {
    let repos;
    let app;
    const TENANT_A = 'tenant_export_a';
    const TENANT_B = 'tenant_export_b';

    beforeEach(async () => {
      repos = createMemoryRepos();

      // Seed Customer A
      await repos.customers.put(TENANT_A, {
        customer_id: 'cust_a1',
        tenant_id: TENANT_A,
        name: 'Sarah Connor',
        phone: '+15550107777',
        email: 'sarah@skynet.resistance'
      });

      // Seed Customer with potential formula injection in name
      await repos.customers.put(TENANT_A, {
        customer_id: 'cust_a2',
        tenant_id: TENANT_A,
        name: '=cmd|"/C calc"!A0',
        phone: '+15550108888',
        email: 'attacker@evil.com'
      });

      // Seed Conversations for Tenant A
      await repos.conversations.put(TENANT_A, {
        conversation_id: 'conv_a1',
        tenant_id: TENANT_A,
        customer_id: 'cust_a1',
        channel: 'chat',
        status: 'CLOSED',
        disposition: 'RESOLVED',
        opened_at: '2026-08-10T10:00:00.000Z',
        closed_at: '2026-08-10T10:05:00.000Z',
        turn_count: 4,
      });

      await repos.conversations.put(TENANT_A, {
        conversation_id: 'conv_a2',
        tenant_id: TENANT_A,
        customer_id: 'cust_a2',
        channel: 'voice',
        status: 'CLOSED',
        disposition: 'TRANSFERRED',
        opened_at: '2026-08-11T12:00:00.000Z',
        closed_at: '2026-08-11T12:10:00.000Z',
        turn_count: 10,
      });

      // Seed Conversation for Tenant B (Cross-tenant isolation test)
      await repos.conversations.put(TENANT_B, {
        conversation_id: 'conv_b1',
        tenant_id: TENANT_B,
        channel: 'sms',
        status: 'CLOSED',
        disposition: 'RESOLVED',
        opened_at: '2026-08-10T11:00:00.000Z',
        closed_at: '2026-08-10T11:02:00.000Z',
        turn_count: 2,
      });

      app = express();
      app.use(express.json());

      // Mock auth middleware for testing
      app.use((req, res, next) => {
        const auth = req.headers['authorization'];
        if (auth === 'Bearer token_admin_export') {
          // Has both analytics.read and data.export
          req.principal = {
            id: 'admin_1',
            tenant_id: TENANT_A,
            roles: ['ADMIN'],
            permissions: ['analytics.read', 'data.export']
          };
        } else if (auth === 'Bearer token_analyst_no_export') {
          // Has analytics.read but NO data.export
          req.principal = {
            id: 'analyst_1',
            tenant_id: TENANT_A,
            roles: ['ANALYST'],
            permissions: ['analytics.read']
          };
        } else if (auth === 'Bearer token_operator_no_permission') {
          // Lacks analytics.read
          req.principal = {
            id: 'operator_1',
            tenant_id: TENANT_A,
            roles: ['OPERATOR'],
            permissions: []
          };
        } else if (auth === 'Bearer token_tenant_b') {
          req.principal = {
            id: 'admin_b',
            tenant_id: TENANT_B,
            roles: ['ADMIN'],
            permissions: ['analytics.read', 'data.export']
          };
        }
        next();
      });

      const router = createConversationAnalyticsRouter({ repos });
      app.use(router);
    });

    it('returns 401 unauthenticated when no authorization credentials provided', async () => {
      const res = await makeRequest(app, '/analytics/conversations.csv');
      assert.equal(res.status, 401);
      assert.equal(res.data.error, 'unauthenticated');
    });

    it('returns 403 forbidden when caller lacks analytics.read permission', async () => {
      const res = await makeRequest(app, '/analytics/conversations.csv', {
        authorization: 'Bearer token_operator_no_permission'
      });
      assert.equal(res.status, 403);
      assert.equal(res.data.error, 'forbidden');
    });

    it('returns 403 forbidden when query parameter attempts tenant spoofing', async () => {
      const res = await makeRequest(
        app,
        `/analytics/conversations.csv?tenant_id=${TENANT_B}`,
        { authorization: 'Bearer token_admin_export' }
      );
      assert.equal(res.status, 403);
      assert.equal(res.data.error, 'forbidden');
      assert.match(res.data.message, /tenant spoofing rejected/i);
    });

    it('returns 400 bad request when query range exceeds 92 days', async () => {
      const res = await makeRequest(
        app,
        '/analytics/conversations.csv?from=2026-01-01&to=2026-05-01', // 120 days
        { authorization: 'Bearer token_admin_export' }
      );
      assert.equal(res.status, 400);
      assert.equal(res.data.error, 'invalid_parameter');
      assert.match(res.data.message, /exceeds maximum of 92 days/i);
    });

    it('streams CSV with unmasked PII when caller has data.export permission', async () => {
      const res = await makeRequest(app, '/analytics/conversations.csv?from=2026-08-01T00:00:00Z&to=2026-08-31T23:59:59Z', {
        authorization: 'Bearer token_admin_export'
      });

      assert.equal(res.status, 200);
      assert.match(res.headers['content-type'], /text\/csv/);
      assert.match(res.headers['content-disposition'], /attachment; filename="conversations-tenant_export_a-/);

      const csv = res.data;
      assert.ok(csv.startsWith('conversation_id,opened_at,closed_at'));

      // Contains Tenant A conversations
      assert.ok(csv.includes('conv_a1'));
      assert.ok(csv.includes('conv_a2'));

      // Does NOT contain Tenant B conversations (tenant isolation)
      assert.ok(!csv.includes('conv_b1'), 'Must not leak tenant B conversations');

      // Caller holds data.export: Sarah Connor appears unmasked
      assert.ok(csv.includes('Sarah Connor'), 'Name must appear unmasked');
      assert.ok(csv.includes('sarah@skynet.resistance'), 'Email must appear unmasked');

      // Formula injection safety: cust_a2 name begins with '=' and MUST be prefixed with "'"
      assert.ok(csv.includes('"\'=cmd|""/C calc""!A0"'), 'Formula injection in customer name must be neutralized');
    });

    it('streams CSV with masked PII when caller lacks data.export permission', async () => {
      const res = await makeRequest(app, '/analytics/conversations.csv?from=2026-08-01T00:00:00Z&to=2026-08-31T23:59:59Z', {
        authorization: 'Bearer token_analyst_no_export'
      });

      assert.equal(res.status, 200);
      assert.match(res.headers['content-type'], /text\/csv/);

      const csv = res.data;
      assert.ok(csv.startsWith('conversation_id,opened_at,closed_at'));

      // Raw PII must NOT be present
      assert.ok(!csv.includes('Sarah Connor'), 'Raw customer name must NOT be exported without data.export');
      assert.ok(!csv.includes('sarah@skynet.resistance'), 'Raw email must NOT be exported without data.export');

      // Masked PII must be present
      assert.ok(csv.includes('S*** C***'), 'Masked name must be present');
      assert.ok(csv.includes('s****h@skynet.resistance'), 'Masked email must be present');
      assert.ok(csv.includes('+1555****7777'), 'Masked phone must be present');
    });

    it('respects channel filter on CSV export', async () => {
      const res = await makeRequest(
        app,
        '/analytics/conversations.csv?from=2026-08-01T00:00:00Z&to=2026-08-31T23:59:59Z&channel=voice',
        { authorization: 'Bearer token_admin_export' }
      );

      assert.equal(res.status, 200);
      const csv = res.data;
      assert.ok(csv.includes('conv_a2'), 'Must include voice conversation');
      assert.ok(!csv.includes('conv_a1'), 'Must exclude chat conversation');
    });
  });
});
