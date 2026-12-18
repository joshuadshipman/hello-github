'use strict';

/**
 * RBAC runtime roles, permissions, and frozen role-to-permission matrix.
 *
 * OMNI-SEC-006
 */

const ROLES = Object.freeze([
  'OWNER',
  'ADMIN',
  'SUPERVISOR',
  'OPERATOR',
  'ANALYST',
  'DEVELOPER',
  'VIEWER',
  'SERVICE',
]);

const PERMISSIONS = Object.freeze([
  'tenant.settings.write',
  'members.manage',
  'agents.publish',
  'prompts.publish',
  'knowledge.write',
  'handoff.read',
  'handoff.accept',
  'conversation.reply',
  'conversation.read',
  'records.read',
  'actions.approve',
  'analytics.read',
  'data.export',
  'data.delete',
  'apikeys.manage',
  'audit.read',
  'numbers.manage',
]);

const ROLE_PERMISSIONS = Object.freeze({
  OWNER: Object.freeze([
    'tenant.settings.write',
    'members.manage',
    'agents.publish',
    'prompts.publish',
    'knowledge.write',
    'handoff.read',
    'handoff.accept',
    'conversation.reply',
    'conversation.read',
    'records.read',
    'actions.approve',
    'analytics.read',
    'data.export',
    'data.delete',
    'apikeys.manage',
    'audit.read',
    'numbers.manage',
  ]),
  ADMIN: Object.freeze([
    'tenant.settings.write',
    'members.manage',
    'agents.publish',
    'prompts.publish',
    'knowledge.write',
    'handoff.read',
    'handoff.accept',
    'conversation.reply',
    'conversation.read',
    'records.read',
    'actions.approve',
    'analytics.read',
    'data.export',
    'apikeys.manage',
    'audit.read',
    'numbers.manage',
  ]),
  SUPERVISOR: Object.freeze([
    'agents.publish',
    'prompts.publish',
    'knowledge.write',
    'handoff.read',
    'handoff.accept',
    'conversation.reply',
    'conversation.read',
    'records.read',
    'actions.approve',
    'analytics.read',
    'data.export',
    'audit.read',
  ]),
  OPERATOR: Object.freeze([
    'handoff.read',
    'handoff.accept',
    'conversation.reply',
    'conversation.read',
    'records.read',
  ]),
  ANALYST: Object.freeze([
    'conversation.read',
    'records.read',
    'analytics.read',
    'data.export',
    'audit.read',
  ]),
  DEVELOPER: Object.freeze([
    'agents.publish',
    'prompts.publish',
    'knowledge.write',
    'conversation.read',
    'records.read',
    'analytics.read',
    'apikeys.manage',
    'audit.read',
  ]),
  VIEWER: Object.freeze([
    'conversation.read',
    'records.read',
    'analytics.read',
  ]),
  SERVICE: Object.freeze([
    'handoff.read',
    'handoff.accept',
    'conversation.reply',
    'conversation.read',
    'records.read',
  ]),
});

function normalizeTenantId(value) {
  if (value === null || value === undefined) {
    return null;
  }
  return String(value);
}

function can(principal, permission, options) {
  if (!principal || typeof principal !== 'object') {
    return false;
  }

  const principalTenantId = normalizeTenantId(principal.tenant_id);
  const targetTenantId = normalizeTenantId(
    options && typeof options === 'object' ? options.tenantId : undefined
  );

  if (principalTenantId === null || targetTenantId === null) {
    return false;
  }

  if (principalTenantId !== targetTenantId) {
    return false;
  }

  if (typeof permission !== 'string' || !PERMISSIONS.includes(permission)) {
    return false;
  }

  const roles = Array.isArray(principal.roles) ? principal.roles : [];
  for (const role of roles) {
    const granted = ROLE_PERMISSIONS[role];
    if (granted && granted.includes(permission)) {
      return true;
    }
  }

  return false;
}

module.exports = {
  ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  can,
};