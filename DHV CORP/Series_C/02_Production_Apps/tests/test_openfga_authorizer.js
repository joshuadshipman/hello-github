'use strict';
/**
 * DHV CORP — Series C Canonical SOT Tests
 * FABLE51-ARCH-02-ADDON-SANDBOX-OPENFGA
 *
 * Verifies OpenFGA relation tuples and Directus-style JSON schema manifest
 * compilation with mid-session immutability guarantees.
 */

const assert = require('assert');
const {
  OpenFGAAuthorizer,
  SessionImmutableError
} = require('../openfga_authorizer');
const { ADDON_CATALOG } = require('../addon_marketplace/addon_registry');

console.log('=== Running test_openfga_authorizer (FABLE51-ARCH-02-ADDON-SANDBOX-OPENFGA) ===');

async function run() {
  let passed = 0;

  // Test 1: Tuple creation and relationship check
  {
    const authorizer = new OpenFGAAuthorizer();
    authorizer.addTuple({
      user: 'tenant:plumber_101',
      relation: 'can_execute',
      object: 'addon:ADDON-TRD-01'
    });

    const allowed = authorizer.check({
      user: 'tenant:plumber_101',
      relation: 'can_execute',
      object: 'addon:ADDON-TRD-01'
    });
    assert.strictEqual(allowed, true, 'User should be authorized for explicit tuple');
    console.log('  [1/6] explicit relation tuple authorized: OK');
    passed++;
  }

  // Test 2: Negative authorization check
  {
    const authorizer = new OpenFGAAuthorizer();
    authorizer.addTuple({
      user: 'tenant:plumber_101',
      relation: 'can_execute',
      object: 'addon:ADDON-TRD-01'
    });

    const denied = authorizer.check({
      user: 'tenant:plumber_101',
      relation: 'can_execute',
      object: 'addon:ADDON-CLM-01'
    });
    assert.strictEqual(denied, false, 'Unassigned feature must return false');
    console.log('  [2/6] unassigned feature correctly denied: OK');
    passed++;
  }

  // Test 3: Directus-style manifest compilation
  {
    const authorizer = new OpenFGAAuthorizer();
    authorizer.addTuple({ user: 'tenant:plumber_102', relation: 'can_execute', object: 'addon:ADDON-TRD-01' });
    authorizer.addTuple({ user: 'tenant:plumber_102', relation: 'can_execute', object: 'addon:ADDON-TRD-04' });

    const manifest = authorizer.compileManifest('plumber_102', ADDON_CATALOG);
    assert.strictEqual(manifest.tenant_id, 'plumber_102');
    assert.strictEqual(manifest.frozen, true);
    assert.strictEqual(manifest.isFeatureAllowed('ADDON-TRD-01'), true);
    assert.strictEqual(manifest.isFeatureAllowed('ADDON-TRD-04'), true);
    assert.strictEqual(manifest.isFeatureAllowed('ADDON-CLM-01'), false);
    assert.ok(manifest.allowed_features.includes('ADDON-TRD-01'));
    assert.ok(manifest.allowed_features.includes('ADDON-TRD-04'));
    console.log('  [3/6] Directus-style JSON schema manifest compilation: OK');
    passed++;
  }

  // Test 4: Mid-session immutability enforcement
  {
    const authorizer = new OpenFGAAuthorizer();
    authorizer.addTuple({ user: 'tenant:plumber_103', relation: 'can_execute', object: 'addon:ADDON-TRD-02' });

    const manifest = authorizer.compileManifest('plumber_103', ADDON_CATALOG);
    
    // Attempting mutate() must throw SessionImmutableError
    assert.throws(() => {
      manifest.mutate();
    }, SessionImmutableError, 'Mid-session mutation must throw SessionImmutableError');

    // Attempting direct property mutation must fail or be ignored on frozen object
    assert.strictEqual(Object.isFrozen(manifest), true);
    assert.strictEqual(Object.isFrozen(manifest.allowed_features), true);
    assert.strictEqual(Object.isFrozen(manifest.entitlements), true);

    console.log('  [4/6] mid-session immutability enforcement: OK');
    passed++;
  }

  // Test 5: Wildcard tenant authorization
  {
    const authorizer = new OpenFGAAuthorizer();
    authorizer.addTuple({ user: '*', relation: 'can_execute', object: 'addon:ADDON-TRD-01' });

    const tenantA = authorizer.check({ user: 'tenant:any_plumber_a', relation: 'can_execute', object: 'addon:ADDON-TRD-01' });
    const tenantB = authorizer.check({ user: 'tenant:any_plumber_b', relation: 'can_execute', object: 'addon:ADDON-TRD-01' });
    const unallowed = authorizer.check({ user: 'tenant:any_plumber_a', relation: 'can_execute', object: 'addon:ADDON-TRD-02' });

    assert.strictEqual(tenantA, true);
    assert.strictEqual(tenantB, true);
    assert.strictEqual(unallowed, false);
    console.log('  [5/6] wildcard user relations: OK');
    passed++;
  }

  // Test 6: Dynamic removal and re-compilation
  {
    const authorizer = new OpenFGAAuthorizer();
    const tuple = { user: 'tenant:trial_001', relation: 'can_execute', object: 'addon:ADDON-TRD-03' };
    authorizer.addTuple(tuple);
    assert.strictEqual(authorizer.check(tuple), true);

    authorizer.removeTuple(tuple);
    assert.strictEqual(authorizer.check(tuple), false);

    const manifestAfterRemoval = authorizer.compileManifest('trial_001', ADDON_CATALOG);
    assert.strictEqual(manifestAfterRemoval.isFeatureAllowed('ADDON-TRD-03'), false);
    console.log('  [6/6] dynamic revocation and manifest refresh: OK');
    passed++;
  }

  console.log(`\n${passed}/6 tests passed.`);
  console.log('=== test_openfga_authorizer: ALL TESTS PASSED ===');
}

run().catch((err) => {
  console.error('TEST SUITE FAILED:', err && err.stack ? err.stack : err);
  process.exit(1);
});
