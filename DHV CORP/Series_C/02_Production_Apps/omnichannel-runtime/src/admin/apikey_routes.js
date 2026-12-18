'use strict';

const crypto = require('crypto');
const express = require('express');
let createKey;
let ROLE_PERMISSIONS;
let can;

try {
  ({ createKey } = require('../security/authn'));
  ({ ROLE_PERMISSIONS, can } = require('../security/rbac'));
} catch (e) {
  ({ createKey } = require('../../src/security/authn'));
  ({ ROLE_PERMISSIONS, can } = require('../../src/security/rbac'));
}

const VALID_ROLES = Object.freeze(['VIEWER', 'OPERATOR', 'ADMIN', 'OWNER']);

const ROLE_RANK = Object.freeze({
  VIEWER: 1,
  OPERATOR: 2,
  ADMIN: 3,
  OWNER: 4,
});

function principalTenantId(req) {
  const p = req.principal || req.user || req.operator;
  if (!p || typeof p !== 'object') return null;
  return p.tenant_id || p.tenantId || null;
}

function principalId(req) {
  const p = req.principal || req.user || req.operator;
  if (!p || typeof p !== 'object') return null;
  return p.id || p.key_id || p.keyId || p.sub || 'anonymous';
}

function getCallerRoles(principal) {
  if (!principal || typeof principal !== 'object') return [];
  if (Array.isArray(principal.roles)) return principal.roles.slice();
  if (typeof principal.role === 'string') return [principal.role];
  return [];
}

function getCallerMaxRoleRank(principal) {
  const roles = getCallerRoles(principal);
  if (roles.length === 0) return 0;
  return Math.max(0, ...roles.map((r) => ROLE_RANK[r] || 0));
}

function hasManagePermission(principal, tenantId) {
  if (!principal) return false;
  if (Array.isArray(principal.permissions)) {
    if (principal.permissions.includes('apikeys.manage') || principal.permissions.includes('members.manage')) {
      return true;
    }
  }
  const roles = getCallerRoles(principal);
  for (const r of roles) {
    const granted = ROLE_PERMISSIONS[r];
    if (granted && (granted.includes('apikeys.manage') || granted.includes('members.manage'))) {
      return true;
    }
  }
  return can(principal, 'apikeys.manage', { tenantId });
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
    else if (typeof auditLogger.write === 'function') auditLogger.write(record);
    else if (typeof auditLogger.log === 'function') auditLogger.log(record);
    else if (typeof auditLogger.push === 'function') auditLogger.push(record);
    else if (typeof auditLogger.append === 'function') auditLogger.append(record);
  } catch (_) {}
}

async function getTenantKeys(store, tenantId) {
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

async function getKey(store, tenantId, keyId) {
  if (!store || !tenantId || !keyId) return null;
  if (typeof store.get === 'function') {
    return await store.get(tenantId, keyId);
  }
  if (typeof store.findOne === 'function') {
    return await store.findOne({ key_id: keyId, tenant_id: tenantId });
  }
  return null;
}

async function saveKey(store, tenantId, doc) {
  if (!store || !tenantId || !doc) return doc;
  if (typeof store.put === 'function') {
    return await store.put(tenantId, doc);
  }
  if (typeof store.save === 'function') {
    return await store.save(doc);
  }
  return doc;
}

function createApiKeyRouter(deps = {}) {
  const router = express.Router();
  const store = deps.apiKeyStore || (deps.repos && deps.repos.api_keys) || deps.store;
  const auditLogger = deps.auditLogger || deps.auditLog || deps.audit;
  const authenticate = deps.authenticate;

  if (typeof authenticate === 'function') {
    router.use(authenticate);
  }

  function handleList(req, res) {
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
        action: 'apikeys.list',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'tenant_spoofing_rejected'
      });
      return res.status(403).json({ error: 'forbidden', message: 'Tenant spoofing rejected' });
    }

    if (!hasManagePermission(principal, tenantId)) {
      recordAudit(auditLogger, {
        action: 'apikeys.list',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'missing_permission'
      });
      return res.status(403).json({ error: 'forbidden', message: 'Missing apikeys.manage permission' });
    }

    getTenantKeys(store, tenantId)
      .then((keys) => {
        const safeKeys = keys.map((k) => {
          const id = k.key_id || k.id;
          const role = k.role || (Array.isArray(k.roles) ? k.roles[0] : 'VIEWER');
          const roles = Array.isArray(k.roles) ? k.roles : [role];
          return {
            key_id: id,
            id,
            tenant_id: k.tenant_id,
            role,
            roles,
            status: k.status || 'active',
            name: k.name || null,
            created_at: k.created_at,
            masked_key: `aak_${String(id).slice(0, 4)}...${String(id).slice(-4)}`
          };
        });

        recordAudit(auditLogger, {
          action: 'apikeys.list',
          outcome: 'success',
          tenantId,
          principalId: principalId(req),
          count: safeKeys.length
        });

        res.status(200).json({
          apikeys: safeKeys,
          items: safeKeys
        });
      })
      .catch((err) => {
        recordAudit(auditLogger, {
          action: 'apikeys.list',
          outcome: 'error',
          tenantId,
          principalId: principalId(req),
          error: err.message
        });
        res.status(500).json({ error: 'internal_error', message: err.message });
      });
  }

  function handleCreate(req, res) {
    const principal = req.principal || req.user;
    if (!principal) {
      return res.status(401).json({ error: 'unauthorized', message: 'Authentication required' });
    }

    const tenantId = principalTenantId(req);
    if (!tenantId) {
      return res.status(401).json({ error: 'unauthenticated', message: 'Principal missing tenant_id' });
    }

    // Check path/query/body tenant spoofing
    const spoofCandidate = (req.body && (req.body.tenant_id || req.body.tenantId)) ||
                           (req.query && (req.query.tenant_id || req.query.tenantId));
    if (spoofCandidate && spoofCandidate !== tenantId) {
      recordAudit(auditLogger, {
        action: 'apikeys.create',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'tenant_spoofing_rejected'
      });
      return res.status(403).json({ error: 'forbidden', message: 'Tenant spoofing rejected' });
    }

    if (!hasManagePermission(principal, tenantId)) {
      recordAudit(auditLogger, {
        action: 'apikeys.create',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'missing_permission'
      });
      return res.status(403).json({ error: 'forbidden', message: 'Missing apikeys.manage permission' });
    }

    const role = (req.body && (req.body.role || (Array.isArray(req.body.roles) ? req.body.roles[0] : null))) || 'VIEWER';
    if (!VALID_ROLES.includes(role)) {
      recordAudit(auditLogger, {
        action: 'apikeys.create',
        outcome: 'bad_request',
        tenantId,
        principalId: principalId(req),
        error: 'invalid_role',
        attemptedRole: role
      });
      return res.status(400).json({
        error: 'invalid_role',
        message: `Invalid role: ${role}. Must be one of ${VALID_ROLES.join(', ')}`
      });
    }

    // Role ceiling verification
    const callerMaxRank = getCallerMaxRoleRank(principal);
    const targetRank = ROLE_RANK[role];
    if (targetRank > callerMaxRank) {
      recordAudit(auditLogger, {
        action: 'apikeys.create',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'role_ceiling_exceeded',
        callerRank: callerMaxRank,
        targetRank
      });
      return res.status(403).json({
        error: 'forbidden',
        message: `Caller cannot grant a role (${role}) above their own role.`
      });
    }

    try {
      const { doc, plaintext } = createKey({
        tenantId,
        roles: [role],
        name: req.body && req.body.name ? String(req.body.name) : undefined
      });

      doc.id = doc.key_id;
      doc.role = role;
      if (req.body && req.body.name) {
        doc.name = String(req.body.name);
      }

      saveKey(store, tenantId, doc)
        .then(() => {
          recordAudit(auditLogger, {
            action: 'apikeys.create',
            outcome: 'success',
            tenantId,
            principalId: principalId(req),
            keyId: doc.key_id,
            role
          });

          res.status(201).json({
            key_id: doc.key_id,
            id: doc.key_id,
            tenant_id: tenantId,
            role,
            roles: [role],
            name: doc.name || null,
            status: 'active',
            plaintext,
            apiKey: plaintext,
            created_at: doc.created_at
          });
        })
        .catch((err) => {
          recordAudit(auditLogger, {
            action: 'apikeys.create',
            outcome: 'error',
            tenantId,
            principalId: principalId(req),
            error: err.message
          });
          res.status(500).json({ error: 'internal_error', message: err.message });
        });
    } catch (err) {
      recordAudit(auditLogger, {
        action: 'apikeys.create',
        outcome: 'error',
        tenantId,
        principalId: principalId(req),
        error: err.message
      });
      res.status(500).json({ error: 'internal_error', message: err.message });
    }
  }

  function handleDelete(req, res) {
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
        action: 'apikeys.revoke',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'tenant_spoofing_rejected'
      });
      return res.status(403).json({ error: 'forbidden', message: 'Tenant spoofing rejected' });
    }

    if (!hasManagePermission(principal, tenantId)) {
      recordAudit(auditLogger, {
        action: 'apikeys.revoke',
        outcome: 'denied',
        tenantId,
        principalId: principalId(req),
        error: 'missing_permission'
      });
      return res.status(403).json({ error: 'forbidden', message: 'Missing apikeys.manage permission' });
    }

    const targetKeyId = req.params.id;
    if (!targetKeyId) {
      return res.status(400).json({ error: 'missing_key_id', message: 'Key ID parameter is required' });
    }

    getKey(store, tenantId, targetKeyId)
      .then(async (keyDoc) => {
        if (!keyDoc) {
          recordAudit(auditLogger, {
            action: 'apikeys.revoke',
            outcome: 'not_found',
            tenantId,
            principalId: principalId(req),
            keyId: targetKeyId
          });
          return res.status(404).json({ error: 'not_found', message: 'API key not found' });
        }

        const isOwner = keyDoc.role === 'OWNER' || (Array.isArray(keyDoc.roles) && keyDoc.roles.includes('OWNER'));
        const isActive = keyDoc.status === 'active' || !keyDoc.status;

        if (isOwner && isActive) {
          const allKeys = await getTenantKeys(store, tenantId);
          const activeOwners = allKeys.filter((k) => {
            const kOwner = k.role === 'OWNER' || (Array.isArray(k.roles) && k.roles.includes('OWNER'));
            const kActive = k.status === 'active' || !k.status;
            return kOwner && kActive;
          });

          if (activeOwners.length <= 1) {
            recordAudit(auditLogger, {
              action: 'apikeys.revoke',
              outcome: 'denied',
              tenantId,
              principalId: principalId(req),
              keyId: targetKeyId,
              error: 'cannot_revoke_last_owner_key'
            });
            return res.status(400).json({
              error: 'cannot revoke last owner key',
              message: 'Cannot revoke the last active owner key for this tenant'
            });
          }
        }

        keyDoc.status = 'revoked';
        keyDoc.revoked_at = new Date().toISOString();
        await saveKey(store, tenantId, keyDoc);

        recordAudit(auditLogger, {
          action: 'apikeys.revoke',
          outcome: 'success',
          tenantId,
          principalId: principalId(req),
          keyId: targetKeyId
        });

        res.status(200).json({
          success: true,
          key_id: targetKeyId,
          status: 'revoked'
        });
      })
      .catch((err) => {
        recordAudit(auditLogger, {
          action: 'apikeys.revoke',
          outcome: 'error',
          tenantId,
          principalId: principalId(req),
          error: err.message
        });
        res.status(500).json({ error: 'internal_error', message: err.message });
      });
  }

  // Support both mounted at root ('/admin/apikeys') and nested ('/')
  router.get('/', handleList);
  router.get('/admin/apikeys', handleList);

  router.post('/', handleCreate);
  router.post('/admin/apikeys', handleCreate);

  router.delete('/:id', handleDelete);
  router.delete('/admin/apikeys/:id', handleDelete);

  return router;
}

module.exports = {
  createApiKeyRouter,
  VALID_ROLES,
  ROLE_RANK,
  getCallerMaxRoleRank,
  hasManagePermission,
};
