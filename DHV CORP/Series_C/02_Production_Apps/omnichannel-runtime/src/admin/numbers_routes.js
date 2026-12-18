'use strict';

/**
 * Phone Number to Agent Assignment API (OMNI-ADM-006)
 * ===================================================
 * CRUD /admin/numbers (numbers.manage) for DID routing entries stored
 * in the did_routes collection (replacing the example file as the source).
 *
 * Requirements:
 * 1. E.164 checked (+1XXXXXXXXXX format validation).
 * 2. One tenant per DID uniqueness constraint (a DID can belong to at most one tenant).
 * 3. Tenant-scoped and principal role checked (numbers.manage).
 * 4. Every mutation (create, update, delete) audited to audit_log.
 * 5. Does NOT make live calls to Twilio (persistence and routing configuration only).
 * 6. Loads and provides DID routing entries from did_routes repository.
 */

const crypto = require('crypto');
const express = require('express');

let ROLE_PERMISSIONS;
let can;
try {
  ({ ROLE_PERMISSIONS, can } = require('../security/rbac'));
} catch (_) {
  try {
    ({ ROLE_PERMISSIONS, can } = require('../../src/security/rbac'));
  } catch (_) {
    try {
      ({ ROLE_PERMISSIONS, can } = require('../../../DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/src/security/rbac'));
    } catch (_) {
      ROLE_PERMISSIONS = Object.freeze({
        OWNER: ['numbers.manage'],
        ADMIN: ['numbers.manage']
      });
      can = (principal, perm, opts) => {
        if (!principal || !opts || !opts.tenantId) return false;
        if (principal.tenant_id !== opts.tenantId) return false;
        const roles = principal.roles || [principal.role].filter(Boolean);
        return roles.some((r) => (ROLE_PERMISSIONS[r] || []).includes(perm));
      };
    }
  }
}

let createDidRouter;
let normalizeE164Base;
try {
  ({ createDidRouter, normalizeE164: normalizeE164Base } = require('../channels/voice/did_routing'));
} catch (_) {
  try {
    ({ createDidRouter, normalizeE164: normalizeE164Base } = require('../../src/channels/voice/did_routing'));
  } catch (_) {
    try {
      ({ createDidRouter, normalizeE164: normalizeE164Base } = require('../../../DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/src/channels/voice/did_routing'));
    } catch (_) {
      normalizeE164Base = (raw) => {
        if (!raw || typeof raw !== 'string') return '';
        const trimmed = raw.trim();
        const digits = trimmed.replace(/\D/g, '');
        if (!digits) return '';
        if (trimmed.startsWith('+')) return '+' + digits;
        if (digits.length === 10) return '+1' + digits;
        if (digits.length === 11 && digits.startsWith('1')) return '+' + digits;
        return '+' + digits;
      };
      createDidRouter = ({ entries = [] } = {}) => {
        const routes = new Map();
        for (const e of entries) {
          if (e && e.did_e164) routes.set(e.did_e164, Object.freeze({ ...e }));
        }
        return {
          route(num) {
            const norm = normalizeE164Base(num);
            return routes.get(norm) || null;
          },
          has(num) {
            const norm = normalizeE164Base(num);
            return routes.has(norm);
          },
          list() {
            return Array.from(routes.values());
          }
        };
      };
    }
  }
}

/**
 * Validates and normalizes an E.164 phone number string strictly adhering to
 * North American (+1XXXXXXXXXX) 10-digit format requirement.
 *
 * @param {string} raw - Phone number input
 * @returns {string|null} Normalized +1XXXXXXXXXX string or null if invalid
 */
function validateE164(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  // Must start with +1
  if (!trimmed.startsWith('+1')) return null;

  // Extract digits
  const digits = trimmed.replace(/\D/g, '');
  // Must have 11 digits total: leading '1' followed by 10 digits
  if (digits.length !== 11 || !digits.startsWith('1')) {
    return null;
  }

  const normalized = '+1' + digits.slice(1);
  // Strict regex: +1 followed by exactly 10 digits
  if (!/^\+1\d{10}$/.test(normalized)) {
    return null;
  }
  return normalized;
}

function principalTenantId(req) {
  const p = req.principal || req.user || req.operator;
  if (!p || typeof p !== 'object') return null;
  return p.tenant_id || p.tenantId || null;
}

function principalId(req) {
  const p = req.principal || req.user || req.operator;
  if (!p || typeof p !== 'object') return 'anonymous';
  return p.id || p.key_id || p.keyId || p.sub || 'anonymous';
}

function getCallerRoles(principal) {
  if (!principal || typeof principal !== 'object') return [];
  if (Array.isArray(principal.roles)) return principal.roles.slice();
  if (typeof principal.role === 'string') return [principal.role];
  return [];
}

/**
 * Verifies if caller principal has numbers.manage permission for tenant.
 */
function hasNumbersManagePermission(principal, tenantId) {
  if (!principal) return false;
  if (Array.isArray(principal.permissions) && principal.permissions.includes('numbers.manage')) {
    return true;
  }
  const roles = getCallerRoles(principal);
  for (const r of roles) {
    const granted = ROLE_PERMISSIONS ? ROLE_PERMISSIONS[r] : null;
    if (granted && granted.includes('numbers.manage')) {
      return true;
    }
  }
  if (typeof can === 'function') {
    return can(principal, 'numbers.manage', { tenantId });
  }
  return false;
}

function recordAudit(auditLogger, entry) {
  if (!auditLogger) return;
  const record = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    ...entry,
  };
  try {
    if (typeof auditLogger.record === 'function') auditLogger.record(record);
    else if (typeof auditLogger.append === 'function') auditLogger.append(record);
    else if (typeof auditLogger.write === 'function') auditLogger.write(record);
    else if (typeof auditLogger.log === 'function') auditLogger.log(record);
  } catch (_) {}
}

async function getRoutesForTenant(store, tenantId) {
  if (!store || !tenantId) return [];
  if (typeof store.query === 'function') {
    const res = await store.query(tenantId);
    return Array.isArray(res) ? res : [];
  }
  if (typeof store.find === 'function') {
    const res = await store.find({ tenant_id: tenantId });
    return Array.isArray(res) ? res : [];
  }
  return [];
}

async function getRouteById(store, tenantId, routeIdOrDid) {
  if (!store || !tenantId || !routeIdOrDid) return null;
  if (typeof store.get === 'function') {
    const byId = await store.get(tenantId, routeIdOrDid);
    if (byId) return byId;
  }
  if (typeof store.query === 'function') {
    const routes = await store.query(tenantId);
    const found = routes.find((r) => r.route_id === routeIdOrDid || r.did_e164 === routeIdOrDid);
    if (found) return found;
  }
  if (typeof store.findOne === 'function') {
    return await store.findOne({
      tenant_id: tenantId,
      $or: [{ route_id: routeIdOrDid }, { did_e164: routeIdOrDid }]
    });
  }
  return null;
}

/**
 * Searches across all tenants for a route matching a specific DID.
 * Enforces the "One tenant per DID uniqueness constraint".
 */
async function findExistingDidGlobally(store, did, repos) {
  if (!store || !did) return null;

  // 1. Check dedicated helper if provided by store
  if (typeof store.findByDid === 'function') {
    const found = await store.findByDid(did);
    if (found) return found;
  }
  if (typeof store.findGlobalByDid === 'function') {
    const found = await store.findGlobalByDid(did);
    if (found) return found;
  }

  // 2. Check queryAll on in-memory store
  if (typeof store.queryAll === 'function') {
    const all = await store.queryAll({ where: { did_e164: did } });
    if (all && all.length > 0) return all[0];
  }

  // 3. Inspect _store Map on reference in-memory repository
  if (store._store instanceof Map) {
    for (const doc of store._store.values()) {
      if (doc && doc.did_e164 === did) return doc;
    }
  }

  // 4. Check global scan if supported
  if (typeof store.scan === 'function') {
    const all = await store.scan();
    const match = all.find((r) => r && r.did_e164 === did);
    if (match) return match;
  }

  // 5. Check if repos has tenants collection to query across registered tenants
  if (repos && repos.tenants && typeof repos.tenants.query === 'function') {
    try {
      const tenants = await repos.tenants.query();
      if (Array.isArray(tenants)) {
        for (const t of tenants) {
          const tid = t.tenant_id || t.id;
          if (tid) {
            const matches = await store.query(tid, { where: { did_e164: did } });
            if (matches && matches.length > 0) return matches[0];
          }
        }
      }
    } catch (_) {}
  }

  return null;
}

async function saveRoute(store, tenantId, doc) {
  if (!store || !tenantId || !doc) return doc;
  if (typeof store.put === 'function') {
    return await store.put(tenantId, doc);
  }
  if (typeof store.save === 'function') {
    return await store.save(doc);
  }
  return doc;
}

async function deleteRoute(store, tenantId, routeId) {
  if (!store || !tenantId || !routeId) return false;
  if (typeof store.delete === 'function') {
    return await store.delete(tenantId, routeId);
  }
  if (typeof store.deleteOne === 'function') {
    const res = await store.deleteOne({ tenant_id: tenantId, route_id: routeId });
    return Boolean(res);
  }
  return false;
}

/**
 * Creates an Express router providing CRUD operations on /admin/numbers.
 *
 * @param {Object} deps
 * @param {Object} [deps.didRoutesStore] - Repository for did_routes collection
 * @param {Object} [deps.repos] - Repository bundle containing repos.did_routes
 * @param {Object} [deps.store] - Alternative store injection
 * @param {Object} [deps.auditLogger] - Audit logger instance
 * @param {Function} [deps.authenticate] - Optional authentication middleware
 * @returns {express.Router}
 */
function createNumbersRouter(deps = {}) {
  const router = express.Router();
  const store = deps.didRoutesStore || (deps.repos && deps.repos.did_routes) || deps.store;
  const auditLogger = deps.auditLogger || deps.auditLog || deps.audit;
  const authenticate = deps.authenticate;

  if (typeof authenticate === 'function') {
    router.use(authenticate);
  }

  // GET /admin/numbers - List numbers for tenant
  router.get('/', async (req, res) => {
    const principal = req.principal || req.user;
    if (!principal) {
      return res.status(401).json({ error: 'unauthorized', message: 'Authentication required' });
    }

    const tenantId = principalTenantId(req);
    if (!tenantId) {
      return res.status(401).json({ error: 'unauthenticated', message: 'Principal missing tenant_id' });
    }

    // Check path/query/body tenant spoofing
    const spoofCandidate = (req.query && (req.query.tenant_id || req.query.tenantId)) ||
                           (req.body && (req.body.tenant_id || req.body.tenantId));
    if (spoofCandidate && spoofCandidate !== tenantId) {
      recordAudit(auditLogger, {
        action: 'numbers.list',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'tenant_spoofing_rejected'
      });
      return res.status(403).json({ error: 'forbidden', message: 'Tenant spoofing rejected' });
    }

    if (!hasNumbersManagePermission(principal, tenantId)) {
      recordAudit(auditLogger, {
        action: 'numbers.list',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'missing_permission'
      });
      return res.status(403).json({ error: 'forbidden', message: 'Missing numbers.manage permission' });
    }

    try {
      const routes = await getRoutesForTenant(store, tenantId);
      recordAudit(auditLogger, {
        action: 'numbers.list',
        outcome: 'success',
        tenantId,
        principalId: principalId(req),
        count: routes.length
      });
      return res.status(200).json({
        numbers: routes,
        items: routes
      });
    } catch (err) {
      recordAudit(auditLogger, {
        action: 'numbers.list',
        outcome: 'error',
        tenantId,
        principalId: principalId(req),
        error: err.message
      });
      return res.status(500).json({ error: 'internal_error', message: err.message });
    }
  });

  // GET /admin/numbers/:id - Get specific number assignment
  router.get('/:id', async (req, res) => {
    const principal = req.principal || req.user;
    if (!principal) {
      return res.status(401).json({ error: 'unauthorized', message: 'Authentication required' });
    }

    const tenantId = principalTenantId(req);
    if (!tenantId) {
      return res.status(401).json({ error: 'unauthenticated', message: 'Principal missing tenant_id' });
    }

    const spoofCandidate = (req.query && (req.query.tenant_id || req.query.tenantId)) ||
                           (req.body && (req.body.tenant_id || req.body.tenantId));
    if (spoofCandidate && spoofCandidate !== tenantId) {
      recordAudit(auditLogger, {
        action: 'numbers.get',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'tenant_spoofing_rejected'
      });
      return res.status(403).json({ error: 'forbidden', message: 'Tenant spoofing rejected' });
    }

    if (!hasNumbersManagePermission(principal, tenantId)) {
      recordAudit(auditLogger, {
        action: 'numbers.get',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'missing_permission'
      });
      return res.status(403).json({ error: 'forbidden', message: 'Missing numbers.manage permission' });
    }

    const id = req.params.id;
    try {
      const route = await getRouteById(store, tenantId, id);
      if (!route) {
        recordAudit(auditLogger, {
          action: 'numbers.get',
          outcome: 'not_found',
          tenantId,
          principalId: principalId(req),
          route_id: id
        });
        return res.status(404).json({ error: 'not_found', message: 'DID routing entry not found' });
      }

      recordAudit(auditLogger, {
        action: 'numbers.get',
        outcome: 'success',
        tenantId,
        principalId: principalId(req),
        route_id: route.route_id,
        did_e164: route.did_e164
      });
      return res.status(200).json({
        number: route,
        item: route
      });
    } catch (err) {
      return res.status(500).json({ error: 'internal_error', message: err.message });
    }
  });

  // POST /admin/numbers - Assign / create phone number route
  router.post('/', async (req, res) => {
    const principal = req.principal || req.user;
    if (!principal) {
      return res.status(401).json({ error: 'unauthorized', message: 'Authentication required' });
    }

    const tenantId = principalTenantId(req);
    if (!tenantId) {
      return res.status(401).json({ error: 'unauthenticated', message: 'Principal missing tenant_id' });
    }

    const spoofCandidate = (req.body && (req.body.tenant_id || req.body.tenantId)) ||
                           (req.query && (req.query.tenant_id || req.query.tenantId));
    if (spoofCandidate && spoofCandidate !== tenantId) {
      recordAudit(auditLogger, {
        action: 'numbers.create',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'tenant_spoofing_rejected'
      });
      return res.status(403).json({ error: 'forbidden', message: 'Tenant spoofing rejected' });
    }

    if (!hasNumbersManagePermission(principal, tenantId)) {
      recordAudit(auditLogger, {
        action: 'numbers.create',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'missing_permission'
      });
      return res.status(403).json({ error: 'forbidden', message: 'Missing numbers.manage permission' });
    }

    const body = req.body || {};
    const rawDid = body.did_e164 || body.number || body.did || body.phone_number;
    const validatedDid = validateE164(rawDid);

    if (!validatedDid) {
      recordAudit(auditLogger, {
        action: 'numbers.create',
        outcome: 'bad_request',
        tenantId,
        principalId: principalId(req),
        error: 'invalid_e164',
        rawDid
      });
      return res.status(400).json({
        error: 'invalid_e164',
        message: 'Phone number must be in E.164 format (+1XXXXXXXXXX)'
      });
    }

    const agentId = body.agent_id ? String(body.agent_id).trim() : '';
    if (!agentId) {
      recordAudit(auditLogger, {
        action: 'numbers.create',
        outcome: 'bad_request',
        tenantId,
        principalId: principalId(req),
        error: 'missing_agent_id'
      });
      return res.status(400).json({
        error: 'validation_error',
        message: 'agent_id is required'
      });
    }

    try {
      // One tenant per DID uniqueness constraint
      const existing = await findExistingDidGlobally(store, validatedDid, deps.repos);
      if (existing) {
        recordAudit(auditLogger, {
          action: 'numbers.create',
          outcome: 'conflict',
          tenantId,
          principalId: principalId(req),
          error: 'did_conflict',
          did_e164: validatedDid,
          existingTenantId: existing.tenant_id,
          existingRouteId: existing.route_id
        });
        return res.status(409).json({
          error: 'did_conflict',
          message: `Phone number ${validatedDid} is already assigned to a tenant`
        });
      }

      const routeId = body.route_id ? String(body.route_id).trim() : `route_${crypto.randomUUID()}`;
      const now = new Date().toISOString();

      const newRoute = {
        route_id: routeId,
        tenant_id: tenantId,
        did_e164: validatedDid,
        agent_id: agentId,
        workflow_id: body.workflow_id ? String(body.workflow_id).trim() : 'default',
        locale: body.locale ? String(body.locale).trim() : 'en-US',
        status: body.status ? String(body.status).trim() : 'active',
        created_at: now,
        updated_at: now
      };

      const saved = await saveRoute(store, tenantId, newRoute);

      recordAudit(auditLogger, {
        action: 'numbers.create',
        outcome: 'success',
        tenantId,
        principalId: principalId(req),
        route_id: routeId,
        did_e164: validatedDid,
        agent_id: agentId
      });

      return res.status(201).json({
        number: saved,
        item: saved
      });
    } catch (err) {
      recordAudit(auditLogger, {
        action: 'numbers.create',
        outcome: 'error',
        tenantId,
        principalId: principalId(req),
        error: err.message
      });
      return res.status(500).json({ error: 'internal_error', message: err.message });
    }
  });

  // PUT/PATCH /admin/numbers/:id - Update number route
  const handleUpdate = async (req, res) => {
    const principal = req.principal || req.user;
    if (!principal) {
      return res.status(401).json({ error: 'unauthorized', message: 'Authentication required' });
    }

    const tenantId = principalTenantId(req);
    if (!tenantId) {
      return res.status(401).json({ error: 'unauthenticated', message: 'Principal missing tenant_id' });
    }

    const spoofCandidate = (req.body && (req.body.tenant_id || req.body.tenantId)) ||
                           (req.query && (req.query.tenant_id || req.query.tenantId));
    if (spoofCandidate && spoofCandidate !== tenantId) {
      recordAudit(auditLogger, {
        action: 'numbers.update',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'tenant_spoofing_rejected'
      });
      return res.status(403).json({ error: 'forbidden', message: 'Tenant spoofing rejected' });
    }

    if (!hasNumbersManagePermission(principal, tenantId)) {
      recordAudit(auditLogger, {
        action: 'numbers.update',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'missing_permission'
      });
      return res.status(403).json({ error: 'forbidden', message: 'Missing numbers.manage permission' });
    }

    const id = req.params.id;
    try {
      const existing = await getRouteById(store, tenantId, id);
      if (!existing) {
        recordAudit(auditLogger, {
          action: 'numbers.update',
          outcome: 'not_found',
          tenantId,
          principalId: principalId(req),
          route_id: id
        });
        return res.status(404).json({ error: 'not_found', message: 'DID routing entry not found' });
      }

      const body = req.body || {};
      let updatedDid = existing.did_e164;

      const rawDid = body.did_e164 || body.number || body.did || body.phone_number;
      if (rawDid !== undefined) {
        const validatedDid = validateE164(rawDid);
        if (!validatedDid) {
          recordAudit(auditLogger, {
            action: 'numbers.update',
            outcome: 'bad_request',
            tenantId,
            principalId: principalId(req),
            error: 'invalid_e164',
            rawDid
          });
          return res.status(400).json({
            error: 'invalid_e164',
            message: 'Phone number must be in E.164 format (+1XXXXXXXXXX)'
          });
        }

        // If changing DID, enforce uniqueness constraint across tenants
        if (validatedDid !== existing.did_e164) {
          const conflict = await findExistingDidGlobally(store, validatedDid, deps.repos);
          if (conflict && (conflict.route_id !== existing.route_id || conflict.tenant_id !== tenantId)) {
            recordAudit(auditLogger, {
              action: 'numbers.update',
              outcome: 'conflict',
              tenantId,
              principalId: principalId(req),
              error: 'did_conflict',
              did_e164: validatedDid
            });
            return res.status(409).json({
              error: 'did_conflict',
              message: `Phone number ${validatedDid} is already assigned to a tenant`
            });
          }
          updatedDid = validatedDid;
        }
      }

      let updatedAgentId = existing.agent_id;
      if (body.agent_id !== undefined) {
        const aId = String(body.agent_id).trim();
        if (!aId) {
          return res.status(400).json({ error: 'validation_error', message: 'agent_id cannot be empty' });
        }
        updatedAgentId = aId;
      }

      const updated = {
        ...existing,
        did_e164: updatedDid,
        agent_id: updatedAgentId,
        workflow_id: body.workflow_id !== undefined ? String(body.workflow_id).trim() : existing.workflow_id,
        locale: body.locale !== undefined ? String(body.locale).trim() : existing.locale,
        status: body.status !== undefined ? String(body.status).trim() : existing.status,
        updated_at: new Date().toISOString()
      };

      const saved = await saveRoute(store, tenantId, updated);

      recordAudit(auditLogger, {
        action: 'numbers.update',
        outcome: 'success',
        tenantId,
        principalId: principalId(req),
        route_id: existing.route_id,
        did_e164: updated.did_e164,
        agent_id: updated.agent_id
      });

      return res.status(200).json({
        number: saved,
        item: saved
      });
    } catch (err) {
      return res.status(500).json({ error: 'internal_error', message: err.message });
    }
  };

  router.put('/:id', handleUpdate);
  router.patch('/:id', handleUpdate);

  // DELETE /admin/numbers/:id - Delete / unassign number route
  router.delete('/:id', async (req, res) => {
    const principal = req.principal || req.user;
    if (!principal) {
      return res.status(401).json({ error: 'unauthorized', message: 'Authentication required' });
    }

    const tenantId = principalTenantId(req);
    if (!tenantId) {
      return res.status(401).json({ error: 'unauthenticated', message: 'Principal missing tenant_id' });
    }

    const spoofCandidate = (req.query && (req.query.tenant_id || req.query.tenantId)) ||
                           (req.body && (req.body.tenant_id || req.body.tenantId));
    if (spoofCandidate && spoofCandidate !== tenantId) {
      recordAudit(auditLogger, {
        action: 'numbers.delete',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'tenant_spoofing_rejected'
      });
      return res.status(403).json({ error: 'forbidden', message: 'Tenant spoofing rejected' });
    }

    if (!hasNumbersManagePermission(principal, tenantId)) {
      recordAudit(auditLogger, {
        action: 'numbers.delete',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'missing_permission'
      });
      return res.status(403).json({ error: 'forbidden', message: 'Missing numbers.manage permission' });
    }

    const id = req.params.id;
    try {
      const existing = await getRouteById(store, tenantId, id);
      if (!existing) {
        recordAudit(auditLogger, {
          action: 'numbers.delete',
          outcome: 'not_found',
          tenantId,
          principalId: principalId(req),
          route_id: id
        });
        return res.status(404).json({ error: 'not_found', message: 'DID routing entry not found' });
      }

      await deleteRoute(store, tenantId, existing.route_id);

      recordAudit(auditLogger, {
        action: 'numbers.delete',
        outcome: 'success',
        tenantId,
        principalId: principalId(req),
        route_id: existing.route_id,
        did_e164: existing.did_e164
      });

      return res.status(200).json({
        deleted: true,
        route_id: existing.route_id,
        did_e164: existing.did_e164
      });
    } catch (err) {
      return res.status(500).json({ error: 'internal_error', message: err.message });
    }
  });

  return router;
}

/**
 * Creates a DID router from the live did_routes persistence store,
 * replacing the static example file as the source.
 *
 * @param {Object} didRoutesStore - Persistence store for did_routes
 * @returns {Promise<ReturnType<typeof createDidRouter>>}
 */
async function createDidRouterFromStore(didRoutesStore) {
  let entries = [];
  if (didRoutesStore) {
    if (typeof didRoutesStore.queryAll === 'function') {
      entries = await didRoutesStore.queryAll();
    } else if (didRoutesStore._store instanceof Map) {
      entries = Array.from(didRoutesStore._store.values());
    } else if (typeof didRoutesStore.scan === 'function') {
      entries = await didRoutesStore.scan();
    }
  }
  return createDidRouter({ entries });
}

module.exports = {
  createNumbersRouter,
  validateE164,
  hasNumbersManagePermission,
  findExistingDidGlobally,
  createDidRouterFromStore,
};
