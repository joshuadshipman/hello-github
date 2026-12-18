'use strict';

/**
 * Tenant Repository Scope Guard
 *
 * Wraps repository collections and event logs with tenant scoping,
 * automatically injecting the ambient tenant context and intercepting
 * cross-tenant contamination attempts.
 */

const { OmniError, ERROR_CODES } = require('../contracts/errors');

/**
 * Wraps persistence repositories with tenant scoping.
 *
 * @param {Record<string, any>} repos Persistence repositories collection map + events
 * @param {{ tenantId: string, actor?: any, correlationId?: string|null }} tenantContext Valid tenant context
 * @param {Object} [options={}]
 * @param {(violation: { type: string, tenantId: string, [key: string]: any }) => void} [options.onViolation] Violation callback
 * @returns {Record<string, any>} Scoped repository collections and event log
 */
function scopeRepos(repos, tenantContext, options = {}) {
  if (!repos || typeof repos !== 'object') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'scopeRepos requires a repos object');
  }

  if (!tenantContext || typeof tenantContext !== 'object' || !tenantContext.tenantId) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'scopeRepos requires a valid tenantContext with tenantId'
    );
  }

  const { tenantId } = tenantContext;
  const onViolation = typeof options.onViolation === 'function' ? options.onViolation : null;

  const scoped = {};

  for (const [colName, repo] of Object.entries(repos)) {
    if (colName === 'events') {
      // EventLog port wrapping
      scoped.events = {
        async append(event) {
          if (!event || typeof event !== 'object') {
            throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'event must be an object');
          }

          if (event.tenant_id && event.tenant_id !== tenantId) {
            const violation = {
              type: 'CROSS_TENANT_EVENT_APPEND',
              tenantId,
              eventTenantId: event.tenant_id
            };
            if (onViolation) onViolation(violation);
            throw new OmniError(
              ERROR_CODES.TENANT_SCOPE_VIOLATION,
              `Cross-tenant event append rejected: context is "${tenantId}" but event has "${event.tenant_id}"`,
              violation
            );
          }

          const stampedEvent = event.tenant_id ? event : { ...event, tenant_id: tenantId };
          return repo.append(tenantId, stampedEvent);
        },

        async listByConversation(conversationId, listOpts = {}) {
          return repo.listByConversation(tenantId, conversationId, listOpts);
        },

        async findByIdempotencyKey(key) {
          return repo.findByIdempotencyKey(tenantId, key);
        }
      };
    } else if (repo && typeof repo === 'object' && typeof repo.get === 'function') {
      // Collection repository wrapping
      scoped[colName] = {
        async get(id) {
          if (!id) return null;
          const doc = await repo.get(tenantId, id);
          if (!doc) return null;
          if (doc.tenant_id && doc.tenant_id !== tenantId) {
            return null;
          }
          return doc;
        },

        async put(doc) {
          if (!doc || typeof doc !== 'object') {
            throw new OmniError(ERROR_CODES.VALIDATION_FAILED, `Document must be an object for "${colName}"`);
          }

          if (doc.tenant_id && doc.tenant_id !== tenantId) {
            const violation = {
              type: 'CROSS_TENANT_PUT',
              tenantId,
              docTenantId: doc.tenant_id
            };
            if (onViolation) onViolation(violation);
            throw new OmniError(
              ERROR_CODES.TENANT_SCOPE_VIOLATION,
              `Cross-tenant put rejected in "${colName}": context is "${tenantId}" but document has "${doc.tenant_id}"`,
              violation
            );
          }

          const stampedDoc = doc.tenant_id ? doc : { ...doc, tenant_id: tenantId };
          return repo.put(tenantId, stampedDoc);
        },

        async query(queryOpts = {}) {
          const mergedWhere = { ...(queryOpts.where || {}), tenant_id: tenantId };
          const injectedOpts = { ...queryOpts, where: mergedWhere };
          return repo.query(tenantId, injectedOpts);
        },

        async delete(id) {
          if (!id) return false;
          return repo.delete(tenantId, id);
        }
      };
    } else {
      scoped[colName] = repo;
    }
  }

  Object.defineProperty(scoped, 'tenantContext', {
    value: tenantContext,
    writable: false,
    enumerable: false,
    configurable: false
  });

  return Object.freeze(scoped);
}

module.exports = {
  scopeRepos
};
