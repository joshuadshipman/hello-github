'use strict';

const { randomUUID } = require('crypto');

/**
 * Builds a tenant-scoped repository accessor from the authenticated principal.
 * The tenant is derived exclusively from principal.tenant_id.
 */
function buildTenantContext(principal) {
  const tenantId = principal.tenant_id;
  return {
    tenantId,
    principalId: principal.id,
    roles: Array.isArray(principal.roles) ? principal.roles.slice() : [],
    permissions: Array.isArray(principal.permissions) ? principal.permissions.slice() : [],
  };
}

/**
 * Builds tenant-scoped repositories. Every repository method is bound to the
 * tenant derived from the principal, never from request input.
 */
function buildScopedRepos(tenantCtx, deps) {
  const base = (deps && deps.repos) || {};
  const scoped = {};
  for (const name of Object.keys(base)) {
    const repo = base[name];
    if (!repo || typeof repo !== 'object') {
      scoped[name] = repo;
      continue;
    }
    const bound = {};
    for (const method of Object.keys(repo)) {
      const fn = repo[method];
      if (typeof fn !== 'function') {
        bound[method] = fn;
        continue;
      }
      bound[method] = function scopedMethod(...args) {
        return fn.apply(repo, [tenantCtx.tenantId, ...args]);
      };
    }
    scoped[name] = bound;
  }
  return scoped;
}

function isValidTenantId(tenantId) {
  return typeof tenantId === 'string' && tenantId.length > 0;
}

function hasPermission(principal, permission) {
  if (!principal) return false;
  if (typeof permission !== 'string' || permission.length === 0) return false;
  const perms = principal.permissions;
  if (!Array.isArray(perms)) return false;
  // Exact, case-sensitive match only: permission tokens must never be
  // normalized (e.g. by locale/case folding across EN/ES caller turns),
  // since that would let a differently-cased token bypass the check.
  return perms.indexOf(permission) !== -1;
}

function writeAudit(auditLog, record) {
  if (!auditLog) return;
  try {
    if (typeof auditLog.record === 'function') {
      auditLog.record(record);
    } else if (typeof auditLog.write === 'function') {
      auditLog.write(record);
    } else if (typeof auditLog.log === 'function') {
      auditLog.log(record);
    } else if (typeof auditLog.push === 'function') {
      auditLog.push(record);
    }
  } catch (err) {
    // Audit failures must not alter the authorization decision.
  }
}

/**
 * Express authorization middleware factory.
 * Enforces exactly one permission per route using only the authenticated
 * principal's tenant. Never reads tenant identity from request input.
 *
 * @param {string} permission
 * @param {{ auditLog?: object, repos?: object }} [options]
 * @returns {import('express').RequestHandler}
 */
function requirePermission(permission, options) {
  const opts = options || {};
  const auditLog = opts.auditLog;
  const repos = opts.repos;

  return function authorizeMiddleware(req, res, next) {
    const principal = req.principal;

    if (!principal) {
      return res.status(401).json({ error: 'unauthenticated' });
    }

    const tenantCtx = buildTenantContext(principal);

    // A principal can arrive mid-session with a corrupted or missing
    // tenant_id (e.g. a dropped/resumed call or chat turn that rehydrated
    // only part of the session). Never fall through with an undefined/empty
    // tenant: every scoped repo call binds this value, and an undefined
    // tenantId can be read by a repo as "no tenant filter", leaking data
    // across tenants. Treat it as a hard deny, not a silent default.
    const validTenant = isValidTenantId(tenantCtx.tenantId);
    const allowed = validTenant && hasPermission(principal, permission);

    const auditRecord = {
      id: randomUUID(),
      action: allowed ? 'authz.allow' : 'authz.deny',
      permission,
      principalId: principal.id,
      tenantId: tenantCtx.tenantId,
      reason: allowed ? undefined : (validTenant ? 'missing_permission' : 'invalid_tenant'),
      timestamp: new Date().toISOString(),
    };
    writeAudit(auditLog, auditRecord);

    if (!allowed) {
      return res.status(403).json({ error: 'forbidden' });
    }

    req.tenantCtx = tenantCtx;
    req.repos = buildScopedRepos(tenantCtx, { repos });

    return next();
  };
}

module.exports = {
  requirePermission,
  buildTenantContext,
  buildScopedRepos,
  hasPermission,
  isValidTenantId,
};