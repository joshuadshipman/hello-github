'use strict';
/**
 * DHV CORP — Series C & Series D Unified Canonical SOT
 * FABLE51-ARCH-02-ADDON-SANDBOX-OPENFGA
 * OpenFGA Fine-Grained Authorization & Sandboxed Extension Manifests
 * Authority: Law T0.1, Law T1.25b, Law T4.10
 *
 * Restored 2026-11-04 (NTLB-GEMINI3-PILLAR-3-AGENT-01) from git 290ee9703^
 * (Series_C/04_Canonical_SOT/openfga_authorizer.js, removed by the bulk
 * "brain: ingest" commit 290ee9703) and hardened:
 *   - tuple keys are collision-proof (JSON-encoded triple, not "u#r@o" concat,
 *     so a user/object containing '#' or '@' can no longer forge another key)
 *   - tuple components must be non-empty strings (no silent coercion)
 *   - compiled manifests are DEEP-frozen (per-feature entitlement objects were
 *     previously mutable, allowing mid-session `allowed = true` escalation)
 *   - catalog entries whose status is present and not 'ACTIVE' are denied
 *   - malformed candidate features are denied instead of crashing the compile
 *   - full wildcard tuple ('*' user AND '*' object) is honoured
 */

class SessionImmutableError extends Error {
  constructor(message = 'Session manifest is compiled and immutable; mid-session mutations are forbidden.') {
    super(message);
    this.name = 'SessionImmutableError';
  }
}

function assertComponent(name, value) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${name} must be a non-empty string for relation tuple`);
  }
}

function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const key of Object.keys(obj)) deepFreeze(obj[key]);
  }
  return obj;
}

class OpenFGAAuthorizer {
  constructor(initialTuples = []) {
    // Set of serialized tuples: JSON.stringify([user, relation, object])
    this.tuples = new Set();
    if (Array.isArray(initialTuples)) {
      this.addTuples(initialTuples);
    }
  }

  static formatTupleKey(user, relation, object) {
    return JSON.stringify([String(user), String(relation), String(object)]);
  }

  addTuple({ user, relation, object } = {}) {
    if (!user || !relation || !object) {
      throw new Error('user, relation, and object are required for relation tuple');
    }
    assertComponent('user', user);
    assertComponent('relation', relation);
    assertComponent('object', object);
    this.tuples.add(OpenFGAAuthorizer.formatTupleKey(user, relation, object));
  }

  addTuples(tuples) {
    for (const t of tuples) {
      this.addTuple(t);
    }
  }

  removeTuple({ user, relation, object } = {}) {
    return this.tuples.delete(OpenFGAAuthorizer.formatTupleKey(user, relation, object));
  }

  get size() {
    return this.tuples.size;
  }

  /**
   * Check if a user has a specific relation to an object.
   * Supports direct tuples and wildcard user / wildcard object / full wildcard.
   */
  check({ user, relation, object } = {}) {
    if (typeof user !== 'string' || typeof relation !== 'string' || typeof object !== 'string') return false;
    if (!user || !relation || !object) return false;
    const has = (u, o) => this.tuples.has(OpenFGAAuthorizer.formatTupleKey(u, relation, o));
    return has(user, object) || has('*', object) || has(user, '*') || has('*', '*');
  }

  /**
   * Directus-style JSON schema manifest compilation.
   * Compiles add-on entitlements before the call starts and deep-freezes the manifest.
   */
  compileManifest(tenantId, candidateFeatures = []) {
    if (typeof tenantId !== 'string' || !tenantId) throw new Error('tenantId is required to compile manifest');
    const user = tenantId.startsWith('tenant:') ? tenantId : `tenant:${tenantId}`;
    const compiledEntitlements = {};
    const allowedFeatures = [];
    const rejected = [];

    for (const feat of Array.isArray(candidateFeatures) ? candidateFeatures : []) {
      const isObj = feat !== null && typeof feat === 'object';
      const featureId = isObj ? (feat.addon_id || feat.id) : feat;
      if (typeof featureId !== 'string' || !featureId) {
        rejected.push({ feature: feat, reason: 'MALFORMED_FEATURE_ID' });
        continue;
      }
      const object = featureId.startsWith('addon:') ? featureId : `addon:${featureId}`;
      const inactive = isObj && feat.status !== undefined && feat.status !== 'ACTIVE';
      const isAllowed = !inactive && this.check({ user, relation: 'can_execute', object });
      compiledEntitlements[featureId] = {
        allowed: isAllowed,
        object_id: object,
        tier: isAllowed ? ((isObj && feat.tier) || 'ACTIVE') : (inactive ? 'INACTIVE' : 'DENIED')
      };
      if (isAllowed) {
        allowedFeatures.push(featureId);
      }
    }

    const manifest = {
      tenant_id: tenantId,
      user_urn: user,
      compiled_at: new Date().toISOString(),
      schema_version: '1.1.0',
      frozen: true,
      allowed_features: allowedFeatures,
      entitlements: compiledEntitlements,
      rejected_features: rejected,

      // Verification method on manifest instance
      isFeatureAllowed(featureId) {
        return Boolean(
          Object.prototype.hasOwnProperty.call(this.entitlements, featureId) &&
          this.entitlements[featureId].allowed === true
        );
      },

      // Attempting mid-session mutation throws SessionImmutableError
      mutate() {
        throw new SessionImmutableError();
      }
    };

    return deepFreeze(manifest);
  }
}

module.exports = {
  OpenFGAAuthorizer,
  SessionImmutableError,
  deepFreeze
};
