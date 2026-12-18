'use strict';

/**
 * Unit and Route Test Suite for Phone Number Assignment API (OMNI-ADM-006)
 * =========================================================================
 * Authority: Law T3.1 / Law T0.1 / DoD OMNI-ADM-006
 *
 * Scope: CRUD /admin/numbers (numbers.manage) for DID routing entries stored in did_routes:
 * 1. E.164 checked (+1XXXXXXXXXX format validation).
 * 2. One tenant per DID uniqueness constraint (across all tenants).
 * 3. Tenant-scoped and principal role checked (numbers.manage).
 * 4. Every mutation (create, update, delete) audited to audit_log.
 * 5. Does NOT make live calls to Twilio.
 * 6. Loads and provides DID routing from did_routes repository.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const path = require('path');
const fs = require('fs');
const express = require('express');

let createNumbersRouter;
let validateE164;
let hasNumbersManagePermission;
let createDidRouterFromStore;
let createMemoryRepos;

try {
  ({
    createNumbersRouter,
    validateE164,
    hasNumbersManagePermission,
    createDidRouterFromStore
  } = require('../../src/admin/numbers_routes'));
} catch (_) {
  try {
    ({
      createNumbersRouter,
      validateE164,
      hasNumbersManagePermission,
      createDidRouterFromStore
    } = require('../../../DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/src/admin/numbers_routes'));
  } catch (err) {
    throw new Error('Failed to load numbers_routes module: ' + err.message);
  }
}

try {
  ({ createMemoryRepos } = require('../../src/persistence/memory/index'));
} catch (_) {
  try {
    ({ createMemoryRepos } = require('../../../DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/src/persistence/memory/index'));
  } catch (_) {
    try {
      const fallbackPath = path.resolve(__dirname, '../../../DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/src/persistence/memory/index');
      ({ createMemoryRepos } = require(fallbackPath));
    } catch (err) {
      throw new Error('Failed to load memory persistence module: ' + err.message);
    }
  }
}

test('Phone Number to Agent Assignment API (OMNI-ADM-006)', async (suite) => {
  let server;
  let baseUrl;
  let repos;
  let auditEvents;
  let currentPrincipal;

  const TENANT_A = 'ten_alpha_11111111';
  const TENANT_B = 'ten_beta_22222222';

  const PRINCIPAL_ADMIN_A = {
    id: 'user_admin_a',
    tenant_id: TENANT_A,
    roles: ['ADMIN'],
    permissions: ['numbers.manage']
  };

  const PRINCIPAL_OWNER_A = {
    id: 'user_owner_a',
    tenant_id: TENANT_A,
    roles: ['OWNER']
  };

  const PRINCIPAL_VIEWER_A = {
    id: 'user_viewer_a',
    tenant_id: TENANT_A,
    roles: ['VIEWER'],
    permissions: []
  };

  const PRINCIPAL_ADMIN_B = {
    id: 'user_admin_b',
    tenant_id: TENANT_B,
    roles: ['ADMIN'],
    permissions: ['numbers.manage']
  };

  async function apiRequest(endpoint, options = {}) {
    const url = `${baseUrl}${endpoint}`;
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };

    const fetchOptions = {
      method: options.method || 'GET',
      headers
    };

    if (options.body) {
      fetchOptions.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
    }

    const res = await fetch(url, fetchOptions);
    let data = null;
    const text = await res.text();
    try {
      data = JSON.parse(text);
    } catch (_) {
      data = text;
    }
    return {
      status: res.status,
      headers: res.headers,
      data
    };
  }

  // 1. Setup test server
  await suite.test('Setup test server and dependencies', async () => {
    repos = createMemoryRepos();
    auditEvents = [];

    const app = express();
    app.use(express.json());

    // Inject principal dynamically
    app.use((req, res, next) => {
      if (currentPrincipal !== undefined) {
        req.principal = currentPrincipal;
      }
      next();
    });

    const router = createNumbersRouter({
      repos,
      didRoutesStore: repos.did_routes,
      auditLogger: {
        record: (entry) => auditEvents.push(entry)
      }
    });

    app.use('/admin/numbers', router);

    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}/admin/numbers`;
        resolve();
      });
    });

    assert.ok(baseUrl.startsWith('http://127.0.0.1:'));
  });

  // 2. Unit validation: E.164 helper
  await suite.test('E.164 format validation (+1XXXXXXXXXX format validation)', () => {
    // Valid inputs: strictly 10 digits after +1
    assert.equal(validateE164('+15550100101'), '+15550100101');
    assert.equal(validateE164('+1 (555) 010-0101'), '+15550100101');
    assert.equal(validateE164('+1-555-010-0101'), '+15550100101');
    assert.equal(validateE164('+15559876543'), '+15559876543');

    // Invalid inputs rejected (must return null)
    assert.equal(validateE164('5550100101'), null, 'missing +1 prefix rejected');
    assert.equal(validateE164('+447911123456'), null, 'non-US +1 country code rejected');
    assert.equal(validateE164('+1555'), null, 'incomplete phone number rejected');
    assert.equal(validateE164('+1555010010199'), null, 'extra digits rejected');
    assert.equal(validateE164('invalid'), null, 'non-numeric string rejected');
    assert.equal(validateE164(''), null, 'empty string rejected');
    assert.equal(validateE164(null), null, 'null rejected');
    assert.equal(validateE164(undefined), null, 'undefined rejected');
  });

  // 3. Permission helper
  await suite.test('hasNumbersManagePermission verifies principal roles and permissions', () => {
    assert.equal(hasNumbersManagePermission(PRINCIPAL_ADMIN_A, TENANT_A), true);
    assert.equal(hasNumbersManagePermission(PRINCIPAL_OWNER_A, TENANT_A), true);
    assert.equal(hasNumbersManagePermission(PRINCIPAL_VIEWER_A, TENANT_A), false);
    assert.equal(hasNumbersManagePermission(null, TENANT_A), false);
  });

  // 4. GET /admin/numbers Authentication & Permissions
  await suite.test('GET /admin/numbers enforces authentication and authorization', async () => {
    // Unauthenticated
    currentPrincipal = null;
    const resNoAuth = await apiRequest('');
    assert.equal(resNoAuth.status, 401);

    // Missing tenant_id on principal
    currentPrincipal = { id: 'anon', roles: ['ADMIN'] };
    const resNoTenant = await apiRequest('');
    assert.equal(resNoTenant.status, 401);

    // VIEWER lacks numbers.manage
    currentPrincipal = PRINCIPAL_VIEWER_A;
    const resViewer = await apiRequest('');
    assert.equal(resViewer.status, 403);
    assert.equal(resViewer.data.error, 'forbidden');

    // Tenant spoofing rejected
    currentPrincipal = PRINCIPAL_ADMIN_A;
    const resSpoof = await apiRequest(`?tenant_id=${TENANT_B}`);
    assert.equal(resSpoof.status, 403);
    assert.equal(resSpoof.data.message, 'Tenant spoofing rejected');

    // Authorized ADMIN A returns 200 with empty list
    const resAdmin = await apiRequest('');
    assert.equal(resAdmin.status, 200);
    assert.ok(Array.isArray(resAdmin.data.numbers));
    assert.equal(resAdmin.data.numbers.length, 0);
  });

  // 5. POST /admin/numbers Validation
  await suite.test('POST /admin/numbers validates body fields', async () => {
    currentPrincipal = PRINCIPAL_ADMIN_A;

    // Bad E.164
    const resBadPhone = await apiRequest('', {
      method: 'POST',
      body: { did_e164: '555-1234', agent_id: 'agt_claims' }
    });
    assert.equal(resBadPhone.status, 400);
    assert.equal(resBadPhone.data.error, 'invalid_e164');

    // Non-US E.164
    const resUkPhone = await apiRequest('', {
      method: 'POST',
      body: { did_e164: '+447911123456', agent_id: 'agt_claims' }
    });
    assert.equal(resUkPhone.status, 400);
    assert.equal(resUkPhone.data.error, 'invalid_e164');

    // Missing agent_id
    const resNoAgent = await apiRequest('', {
      method: 'POST',
      body: { did_e164: '+15550100101' }
    });
    assert.equal(resNoAgent.status, 400);
    assert.equal(resNoAgent.data.error, 'validation_error');

    // Tenant spoofing in POST body
    const resSpoofPost = await apiRequest('', {
      method: 'POST',
      body: { did_e164: '+15550100101', agent_id: 'agt_claims', tenant_id: TENANT_B }
    });
    assert.equal(resSpoofPost.status, 403);
  });

  // 6. POST /admin/numbers Successful Assignment
  let routeA1;
  await suite.test('POST /admin/numbers assigns phone number to agent and audits mutation', async () => {
    currentPrincipal = PRINCIPAL_ADMIN_A;
    auditEvents = [];

    const res = await apiRequest('', {
      method: 'POST',
      body: {
        did_e164: '+15550100101',
        agent_id: 'agt_auto_claims',
        workflow_id: 'wf_intake_v1',
        locale: 'en-US'
      }
    });

    assert.equal(res.status, 201);
    assert.ok(res.data.number);
    routeA1 = res.data.number;
    assert.equal(routeA1.did_e164, '+15550100101');
    assert.equal(routeA1.tenant_id, TENANT_A);
    assert.equal(routeA1.agent_id, 'agt_auto_claims');
    assert.equal(routeA1.workflow_id, 'wf_intake_v1');
    assert.equal(routeA1.locale, 'en-US');
    assert.ok(routeA1.route_id);
    assert.ok(routeA1.created_at);

    // Verify audit log
    const audit = auditEvents.find((e) => e.action === 'numbers.create' && e.outcome === 'success');
    assert.ok(audit, 'Mutation must be audited to audit_log');
    assert.equal(audit.tenantId, TENANT_A);
    assert.equal(audit.principalId, PRINCIPAL_ADMIN_A.id);
    assert.equal(audit.did_e164, '+15550100101');
  });

  // 7. Uniqueness Constraint within same tenant
  await suite.test('POST /admin/numbers rejects duplicate DID within same tenant (409 Conflict)', async () => {
    currentPrincipal = PRINCIPAL_ADMIN_A;

    const res = await apiRequest('', {
      method: 'POST',
      body: {
        did_e164: '+15550100101',
        agent_id: 'agt_other'
      }
    });

    assert.equal(res.status, 409);
    assert.equal(res.data.error, 'did_conflict');
  });

  // 8. One tenant per DID uniqueness constraint (cross-tenant conflict)
  await suite.test('One tenant per DID uniqueness constraint rejects cross-tenant assignment (409 Conflict)', async () => {
    // Tenant B attempts to assign the DID already held by Tenant A
    currentPrincipal = PRINCIPAL_ADMIN_B;
    auditEvents = [];

    const res = await apiRequest('', {
      method: 'POST',
      body: {
        did_e164: '+15550100101',
        agent_id: 'agt_beta_sales'
      }
    });

    assert.equal(res.status, 409);
    assert.equal(res.data.error, 'did_conflict');
    assert.match(res.data.message, /already assigned to a tenant/i);

    // Audit log records conflict
    const conflictAudit = auditEvents.find((e) => e.action === 'numbers.create' && e.outcome === 'conflict');
    assert.ok(conflictAudit, 'Conflict attempt must be audited');
  });

  // 9. GET /admin/numbers lists tenant routes and enforces tenant isolation
  await suite.test('GET /admin/numbers enforces tenant isolation', async () => {
    // Tenant A sees routeA1
    currentPrincipal = PRINCIPAL_ADMIN_A;
    const resA = await apiRequest('');
    assert.equal(resA.status, 200);
    assert.equal(resA.data.numbers.length, 1);
    assert.equal(resA.data.numbers[0].route_id, routeA1.route_id);

    // Tenant B sees 0 routes
    currentPrincipal = PRINCIPAL_ADMIN_B;
    const resB = await apiRequest('');
    assert.equal(resB.status, 200);
    assert.equal(resB.data.numbers.length, 0);
  });

  // 10. GET /admin/numbers/:id
  await suite.test('GET /admin/numbers/:id retrieves route and prevents cross-tenant access', async () => {
    // Tenant A retrieves own route by route_id
    currentPrincipal = PRINCIPAL_ADMIN_A;
    const resGet = await apiRequest(`/${routeA1.route_id}`);
    assert.equal(resGet.status, 200);
    assert.equal(resGet.data.number.did_e164, '+15550100101');

    // Tenant A retrieves own route by DID
    const resGetDid = await apiRequest(`/${encodeURIComponent('+15550100101')}`);
    assert.equal(resGetDid.status, 200);
    assert.equal(resGetDid.data.number.route_id, routeA1.route_id);

    // Tenant B cannot retrieve Tenant A's route (returns 404, never leaking existence)
    currentPrincipal = PRINCIPAL_ADMIN_B;
    const resCross = await apiRequest(`/${routeA1.route_id}`);
    assert.equal(resCross.status, 404);
  });

  // 11. PUT /admin/numbers/:id
  await suite.test('PUT /admin/numbers/:id updates assignment and audits mutation', async () => {
    currentPrincipal = PRINCIPAL_ADMIN_A;
    auditEvents = [];

    const res = await apiRequest(`/${routeA1.route_id}`, {
      method: 'PUT',
      body: {
        agent_id: 'agt_updated_claims',
        locale: 'es-US'
      }
    });

    assert.equal(res.status, 200);
    assert.equal(res.data.number.agent_id, 'agt_updated_claims');
    assert.equal(res.data.number.locale, 'es-US');
    assert.equal(res.data.number.did_e164, '+15550100101');

    // Audit log records update
    const updateAudit = auditEvents.find((e) => e.action === 'numbers.update' && e.outcome === 'success');
    assert.ok(updateAudit);
    assert.equal(updateAudit.tenantId, TENANT_A);
    assert.equal(updateAudit.route_id, routeA1.route_id);
  });

  // 12. Tenant B assigns a distinct DID
  let routeB1;
  await suite.test('Tenant B successfully assigns an available distinct DID', async () => {
    currentPrincipal = PRINCIPAL_ADMIN_B;

    const res = await apiRequest('', {
      method: 'POST',
      body: {
        did_e164: '+15550100202',
        agent_id: 'agt_b_support',
        workflow_id: 'wf_support_v1'
      }
    });

    assert.equal(res.status, 201);
    routeB1 = res.data.number;
    assert.equal(routeB1.did_e164, '+15550100202');
    assert.equal(routeB1.tenant_id, TENANT_B);
  });

  // 13. Updating DID collision rejection
  await suite.test('PUT /admin/numbers/:id rejects updating to a DID already held by another tenant', async () => {
    currentPrincipal = PRINCIPAL_ADMIN_A;

    // Tenant A tries to change its DID to Tenant B's +15550100202
    const res = await apiRequest(`/${routeA1.route_id}`, {
      method: 'PUT',
      body: {
        did_e164: '+15550100202'
      }
    });

    assert.equal(res.status, 409);
    assert.equal(res.data.error, 'did_conflict');
  });

  // 14. DELETE /admin/numbers/:id
  await suite.test('DELETE /admin/numbers/:id unassigns route, audits mutation, and frees DID', async () => {
    // Tenant B cannot delete Tenant A's route
    currentPrincipal = PRINCIPAL_ADMIN_B;
    const resDeny = await apiRequest(`/${routeA1.route_id}`, { method: 'DELETE' });
    assert.equal(resDeny.status, 404);

    // Tenant A deletes own route
    currentPrincipal = PRINCIPAL_ADMIN_A;
    auditEvents = [];
    const resDelete = await apiRequest(`/${routeA1.route_id}`, { method: 'DELETE' });
    assert.equal(resDelete.status, 200);
    assert.equal(resDelete.data.deleted, true);

    // Verify audit log
    const delAudit = auditEvents.find((e) => e.action === 'numbers.delete' && e.outcome === 'success');
    assert.ok(delAudit);
    assert.equal(delAudit.tenantId, TENANT_A);
    assert.equal(delAudit.route_id, routeA1.route_id);

    // Subsequent GET returns 404
    const resCheck = await apiRequest(`/${routeA1.route_id}`);
    assert.equal(resCheck.status, 404);

    // Freed DID can now be assigned to Tenant B
    currentPrincipal = PRINCIPAL_ADMIN_B;
    const resReassign = await apiRequest('', {
      method: 'POST',
      body: {
        did_e164: '+15550100101',
        agent_id: 'agt_beta_intake'
      }
    });
    assert.equal(resReassign.status, 201);
    assert.equal(resReassign.data.number.tenant_id, TENANT_B);
  });

  // 15. Live Twilio ban check
  await suite.test('Architecture assertion: zero live Twilio calls or dependencies', () => {
    const candidates = [
      path.resolve(__dirname, '../../src/admin/numbers_routes.js'),
      path.resolve(__dirname, '../../../RT/src/admin/numbers_routes.js'),
      path.resolve(__dirname, '../../../DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/src/admin/numbers_routes.js')
    ];
    let code = '';
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        code = fs.readFileSync(p, 'utf8');
        break;
      }
    }
    assert.ok(code.length > 0, 'Must find numbers_routes.js file to assert');
    assert.equal(/require\(['"]twilio['"]\)/.test(code), false);
    assert.equal(code.includes('api.twilio.com'), false);
  });

  // 16. Integration: createDidRouterFromStore replacing example file
  await suite.test('createDidRouterFromStore creates live router from did_routes repository', async () => {
    const router = await createDidRouterFromStore(repos.did_routes);
    assert.ok(router, 'Router instance created from did_routes');
    assert.equal(typeof router.route, 'function');
    assert.equal(typeof router.has, 'function');
    assert.equal(typeof router.list, 'function');

    // Mapped numbers from previous tests
    assert.equal(router.has('+15550100101'), true);
    assert.equal(router.has('+15550100202'), true);

    const route101 = router.route('+15550100101');
    assert.ok(route101);
    assert.equal(route101.tenant_id, TENANT_B);
    assert.equal(route101.agent_id, 'agt_beta_intake');

    // Unmapped number returns strict null
    assert.equal(router.route('+15550100999'), null);
    assert.equal(router.has('+15550100999'), false);
  });

  // 17. Teardown test server
  await suite.test('Teardown test server', async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
