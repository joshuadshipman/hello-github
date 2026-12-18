'use strict';

/**
 * Unit and Integration Test Suite for Admin API Key Management (OMNI-ADM-004)
 * ============================================================================
 * Authority: Law T3.1 / Law T0.1 / DoD OMNI-ADM-004
 *
 * Requirements:
 * 1. GET /admin/apikeys:
 *    - Lists keys for tenant (masked/hashed; plaintext never shown).
 *    - Requires 'apikeys.manage' or 'members.manage' permission.
 * 2. POST /admin/apikeys:
 *    - Creates key with role ('VIEWER', 'OPERATOR', 'ADMIN', 'OWNER').
 *    - Caller cannot grant a role above their own role ceiling.
 *    - Plaintext returned strictly ONCE in response.
 *    - Stored hashed with scrypt.
 * 3. DELETE /admin/apikeys/:id:
 *    - Revokes key (status = 'revoked').
 *    - CANNOT revoke the last active OWNER key for the tenant (returns 400 with 'cannot revoke last owner key').
 * 4. Tenant context built strictly from authenticated principal:
 *    - Path/body/query tenant spoofing rejected with 403.
 * 5. Every operation audited via audit log.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const express = require('express');

let createApiKeyRouter;
let VALID_ROLES;
let ROLE_RANK;
let getCallerMaxRoleRank;
let hasManagePermission;
let createMemoryRepos;

try {
  ({
    createApiKeyRouter,
    VALID_ROLES,
    ROLE_RANK,
    getCallerMaxRoleRank,
    hasManagePermission
  } = require('../../src/admin/apikey_routes'));
  ({ createMemoryRepos } = require('../../src/persistence/memory/index'));
} catch (e) {
  ({
    createApiKeyRouter,
    VALID_ROLES,
    ROLE_RANK,
    getCallerMaxRoleRank,
    hasManagePermission
  } = require('../../../src/admin/apikey_routes'));
  ({ createMemoryRepos } = require('../../../src/persistence/memory/index'));
}

test('Admin API Key Management API (OMNI-ADM-004)', async (suite) => {
  let server;
  let baseUrl;
  let repos;
  let auditEvents;
  let currentPrincipal;

  // Setup test server before all tests
  await suite.test('Setup test server and store dependencies', async () => {
    repos = createMemoryRepos();
    auditEvents = [];

    const app = express();
    app.use(express.json());

    // Inject caller principal from dynamic test harness
    app.use((req, res, next) => {
      if (currentPrincipal !== undefined) {
        req.principal = currentPrincipal;
      }
      next();
    });

    const router = createApiKeyRouter({
      repos,
      auditLogger: {
        record: (entry) => auditEvents.push(entry)
      }
    });

    // Mount router at /admin/apikeys
    app.use('/admin/apikeys', router);

    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}/admin/apikeys`;
        resolve();
      });
    });

    assert.ok(baseUrl.startsWith('http://127.0.0.1:'));
  });

  await suite.test('Exports and role ranking contract', () => {
    assert.equal(typeof createApiKeyRouter, 'function');
    assert.deepEqual(VALID_ROLES, ['VIEWER', 'OPERATOR', 'ADMIN', 'OWNER']);
    assert.equal(ROLE_RANK.VIEWER, 1);
    assert.equal(ROLE_RANK.OPERATOR, 2);
    assert.equal(ROLE_RANK.ADMIN, 3);
    assert.equal(ROLE_RANK.OWNER, 4);

    assert.equal(getCallerMaxRoleRank({ role: 'VIEWER' }), 1);
    assert.equal(getCallerMaxRoleRank({ role: 'OPERATOR' }), 2);
    assert.equal(getCallerMaxRoleRank({ role: 'ADMIN' }), 3);
    assert.equal(getCallerMaxRoleRank({ role: 'OWNER' }), 4);
    assert.equal(getCallerMaxRoleRank({ roles: ['VIEWER', 'ADMIN'] }), 3);

    assert.equal(hasManagePermission({ role: 'OWNER' }, 't1'), true);
    assert.equal(hasManagePermission({ role: 'ADMIN' }, 't1'), true);
    assert.equal(hasManagePermission({ role: 'VIEWER' }, 't1'), false);
    assert.equal(hasManagePermission({ role: 'OPERATOR' }, 't1'), false);
    assert.equal(hasManagePermission({ role: 'VIEWER', permissions: ['apikeys.manage'] }, 't1'), true);
  });

  await suite.test('Authentication & authorization on GET /admin/apikeys', async () => {
    // 1. Unauthenticated request -> 401
    currentPrincipal = null;
    const resUnauth = await fetch(baseUrl);
    assert.equal(resUnauth.status, 401);
    const bodyUnauth = await resUnauth.json();
    assert.equal(bodyUnauth.error, 'unauthorized');

    // 2. Principal without tenant_id -> 401
    currentPrincipal = { id: 'usr_1', role: 'ADMIN' };
    const resNoTenant = await fetch(baseUrl);
    assert.equal(resNoTenant.status, 401);

    // 3. Principal lacking apikeys.manage / members.manage (e.g. VIEWER) -> 403
    currentPrincipal = { id: 'usr_2', tenant_id: 'ten_alpha', role: 'VIEWER' };
    const resNoPerm = await fetch(baseUrl);
    assert.equal(resNoPerm.status, 403);
    const bodyNoPerm = await resNoPerm.json();
    assert.equal(bodyNoPerm.error, 'forbidden');
  });

  await suite.test('POST /admin/apikeys creates initial OWNER key for tenant', async () => {
    // Setup caller as OWNER of ten_alpha
    currentPrincipal = {
      id: 'owner_1',
      tenant_id: 'ten_alpha',
      role: 'OWNER',
      permissions: ['apikeys.manage', 'members.manage']
    };

    const res = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'OWNER',
        name: 'Primary Owner Key'
      })
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.ok(body.key_id);
    assert.equal(body.tenant_id, 'ten_alpha');
    assert.equal(body.role, 'OWNER');
    assert.equal(body.name, 'Primary Owner Key');
    assert.equal(body.status, 'active');

    // Plaintext key returned strictly once in creation response
    assert.ok(typeof body.plaintext === 'string' && body.plaintext.length > 20);
    assert.equal(body.apiKey, body.plaintext);

    // Verify stored representation in persistence store
    const stored = await repos.api_keys.get('ten_alpha', body.key_id);
    assert.ok(stored);
    assert.equal(stored.key_id, body.key_id);
    assert.equal(stored.tenant_id, 'ten_alpha');
    assert.equal(stored.role, 'OWNER');
    assert.ok(stored.secret_hash);
    assert.ok(stored.secret_salt);
    // CRITICAL: Plaintext is NEVER stored in repo
    assert.equal(stored.plaintext, undefined);
    assert.equal(stored.apiKey, undefined);
  });

  await suite.test('Role ceiling enforcement on POST /admin/apikeys', async () => {
    // Caller is ADMIN (rank 3)
    currentPrincipal = {
      id: 'admin_1',
      tenant_id: 'ten_alpha',
      role: 'ADMIN',
      permissions: ['apikeys.manage']
    };

    // 1. ADMIN cannot grant OWNER (rank 4) -> 403
    const resOwnerAttempt = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'OWNER', name: 'Escalation Attempt' })
    });
    assert.equal(resOwnerAttempt.status, 403);
    const bodyOwnerAttempt = await resOwnerAttempt.json();
    assert.equal(bodyOwnerAttempt.error, 'forbidden');
    assert.match(bodyOwnerAttempt.message, /cannot grant a role/i);

    // 2. ADMIN can grant ADMIN (rank 3) -> 201
    const resAdmin = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'ADMIN', name: 'Team Admin' })
    });
    assert.equal(resAdmin.status, 201);
    const bodyAdmin = await resAdmin.json();
    assert.equal(bodyAdmin.role, 'ADMIN');

    // 3. ADMIN can grant OPERATOR (rank 2) -> 201
    const resOperator = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'OPERATOR', name: 'Support Operator' })
    });
    assert.equal(resOperator.status, 201);
    const bodyOperator = await resOperator.json();
    assert.equal(bodyOperator.role, 'OPERATOR');

    // 4. ADMIN can grant VIEWER (rank 1) -> 201
    const resViewer = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'VIEWER', name: 'Auditor Viewer' })
    });
    assert.equal(resViewer.status, 201);
    const bodyViewer = await resViewer.json();
    assert.equal(bodyViewer.role, 'VIEWER');

    // 5. Invalid role name -> 400
    const resInvalid = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'SUPERUSER', name: 'Bogus Role' })
    });
    assert.equal(resInvalid.status, 400);
    const bodyInvalid = await resInvalid.json();
    assert.equal(bodyInvalid.error, 'invalid_role');
  });

  await suite.test('GET /admin/apikeys lists masked keys without plaintext', async () => {
    currentPrincipal = {
      id: 'owner_1',
      tenant_id: 'ten_alpha',
      role: 'OWNER',
      permissions: ['apikeys.manage']
    };

    const res = await fetch(baseUrl);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.apikeys));
    assert.ok(body.apikeys.length >= 4);

    for (const key of body.apikeys) {
      assert.equal(key.tenant_id, 'ten_alpha');
      assert.ok(key.key_id);
      assert.ok(key.role);
      assert.ok(key.masked_key);
      assert.ok(key.masked_key.startsWith('aak_'));
      // Plaintext and secret hash MUST NOT be in listing
      assert.equal(key.plaintext, undefined);
      assert.equal(key.apiKey, undefined);
      assert.equal(key.secret_hash, undefined);
      assert.equal(key.secret_salt, undefined);
    }
  });

  await suite.test('DELETE /admin/apikeys/:id: Refusal on last active OWNER key', async () => {
    currentPrincipal = {
      id: 'owner_1',
      tenant_id: 'ten_alpha',
      role: 'OWNER',
      permissions: ['apikeys.manage']
    };

    // Find the single active OWNER key created earlier
    const listRes = await fetch(baseUrl);
    const listBody = await listRes.json();
    const ownerKey = listBody.apikeys.find((k) => k.role === 'OWNER' && k.status === 'active');
    assert.ok(ownerKey, 'Active owner key must exist');

    // Attempting to delete the ONLY active OWNER key must return 400
    const delRes = await fetch(`${baseUrl}/${ownerKey.key_id}`, {
      method: 'DELETE'
    });
    assert.equal(delRes.status, 400);
    const delBody = await delRes.json();
    assert.equal(delBody.error, 'cannot revoke last owner key');
    assert.match(delBody.message, /cannot revoke the last active owner key/i);

    // Verify key remains active in store
    const checkKey = await repos.api_keys.get('ten_alpha', ownerKey.key_id);
    assert.equal(checkKey.status, 'active');
  });

  await suite.test('DELETE /admin/apikeys/:id: Successful revocation of non-owner key', async () => {
    currentPrincipal = {
      id: 'owner_1',
      tenant_id: 'ten_alpha',
      role: 'OWNER',
      permissions: ['apikeys.manage']
    };

    // Find a non-owner key (e.g. VIEWER key)
    const listRes = await fetch(baseUrl);
    const listBody = await listRes.json();
    const viewerKey = listBody.apikeys.find((k) => k.role === 'VIEWER');
    assert.ok(viewerKey, 'Viewer key must exist');

    const delRes = await fetch(`${baseUrl}/${viewerKey.key_id}`, {
      method: 'DELETE'
    });
    assert.equal(delRes.status, 200);
    const delBody = await delRes.json();
    assert.equal(delBody.success, true);
    assert.equal(delBody.key_id, viewerKey.key_id);
    assert.equal(delBody.status, 'revoked');

    // Verify key status in store is 'revoked'
    const stored = await repos.api_keys.get('ten_alpha', viewerKey.key_id);
    assert.equal(stored.status, 'revoked');
    assert.ok(stored.revoked_at);
  });

  await suite.test('DELETE /admin/apikeys/:id: Can revoke an OWNER key if another active OWNER key exists', async () => {
    currentPrincipal = {
      id: 'owner_1',
      tenant_id: 'ten_alpha',
      role: 'OWNER',
      permissions: ['apikeys.manage']
    };

    // Create a second OWNER key
    const createRes = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'OWNER', name: 'Second Owner Key' })
    });
    assert.equal(createRes.status, 201);
    const secondOwner = await createRes.json();

    // Now 2 active OWNER keys exist; revoking one of them must succeed
    const delRes = await fetch(`${baseUrl}/${secondOwner.key_id}`, {
      method: 'DELETE'
    });
    assert.equal(delRes.status, 200);
    const delBody = await delRes.json();
    assert.equal(delBody.status, 'revoked');

    // Revoking the first OWNER key now should fail again with 400 because only 1 remains
    const listRes = await fetch(baseUrl);
    const listBody = await listRes.json();
    const remainingOwner = listBody.apikeys.find((k) => k.role === 'OWNER' && k.status === 'active');
    assert.ok(remainingOwner);

    const failDelRes = await fetch(`${baseUrl}/${remainingOwner.key_id}`, {
      method: 'DELETE'
    });
    assert.equal(failDelRes.status, 400);
    const failDelBody = await failDelRes.json();
    assert.equal(failDelBody.error, 'cannot revoke last owner key');
  });

  await suite.test('Cross-tenant denial and tenant spoofing rejection (403)', async () => {
    // Caller is authenticated as ten_alpha
    currentPrincipal = {
      id: 'owner_1',
      tenant_id: 'ten_alpha',
      role: 'OWNER',
      permissions: ['apikeys.manage']
    };

    // 1. Tenant spoofing in POST body -> 403
    const spoofBodyRes = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenant_id: 'ten_beta', // Spoof attempt
        role: 'VIEWER',
        name: 'Spoofed Key'
      })
    });
    assert.equal(spoofBodyRes.status, 403);
    const spoofBodyData = await spoofBodyRes.json();
    assert.equal(spoofBodyData.error, 'forbidden');
    assert.match(spoofBodyData.message, /tenant spoofing rejected/i);

    // 2. Tenant spoofing in query string -> 403
    const spoofQueryRes = await fetch(`${baseUrl}?tenant_id=ten_beta`);
    assert.equal(spoofQueryRes.status, 403);
    const spoofQueryData = await spoofQueryRes.json();
    assert.equal(spoofQueryData.error, 'forbidden');

    // 3. Caller from ten_beta cannot access ten_alpha keys
    currentPrincipal = {
      id: 'owner_beta',
      tenant_id: 'ten_beta',
      role: 'OWNER',
      permissions: ['apikeys.manage']
    };

    const betaListRes = await fetch(baseUrl);
    assert.equal(betaListRes.status, 200);
    const betaList = await betaListRes.json();
    assert.deepEqual(betaList.apikeys, [], 'Tenant beta must have 0 keys in list');

    // Caller from ten_beta cannot revoke ten_alpha key
    const alphaKeyId = 'non_existent_or_alpha_key';
    const betaDelRes = await fetch(`${baseUrl}/${alphaKeyId}`, {
      method: 'DELETE'
    });
    assert.equal(betaDelRes.status, 404);
  });

  await suite.test('Audit log records every operation and security denial', () => {
    assert.ok(auditEvents.length > 0, 'Audit records must be generated');

    const actions = auditEvents.map((e) => e.action);
    assert.ok(actions.includes('apikeys.list'), 'Audit must contain apikeys.list');
    assert.ok(actions.includes('apikeys.create'), 'Audit must contain apikeys.create');
    assert.ok(actions.includes('apikeys.revoke'), 'Audit must contain apikeys.revoke');

    const deniedEvents = auditEvents.filter((e) => e.outcome === 'denied');
    assert.ok(deniedEvents.length >= 3, 'Must record denied attempts (spoofing, role ceiling, last owner)');

    const spoofDenied = deniedEvents.find((e) => e.error === 'tenant_spoofing_rejected');
    assert.ok(spoofDenied, 'Must record tenant spoofing denial in audit');

    const ceilingDenied = deniedEvents.find((e) => e.error === 'role_ceiling_exceeded');
    assert.ok(ceilingDenied, 'Must record role ceiling denial in audit');

    const lastOwnerDenied = deniedEvents.find((e) => e.error === 'cannot_revoke_last_owner_key');
    assert.ok(lastOwnerDenied, 'Must record last owner denial in audit');
  });

  // Teardown test server after all tests
  await suite.test('Teardown test server', async () => {
    await new Promise((resolve) => server.close(resolve));
  });
});
