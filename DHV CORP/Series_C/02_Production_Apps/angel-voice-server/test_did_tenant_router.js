/**
 * PLUMBER-GTM-DID-PER-CUSTOMER-01 verification.
 * Confirms: (1) each customer row routes by its own assigned_did to its own
 * tenant, (2) an unassigned/unknown number falls back instead of matching,
 * (3) the voice server's resolveSpecialist() wires the per-customer lookup
 * ahead of the generic shared-demo trade persona.
 */
const assert = require('assert');
const { resolveTenantByCalledNumber, normalizeE164 } = require('./did_tenant_router');
const { resolveSpecialist } = require('./voice_webhook_server');

// 1) Per-customer rows each resolve to their own tenant via their own DID.
const fountain = resolveTenantByCalledNumber('+14304432269');
assert.strictEqual(fountain.matched, true, 'Fountain Plumbing DID should match');
assert.strictEqual(fountain.business, 'Fountain Plumbing, Inc.');

const shepherd = resolveTenantByCalledNumber('(737) 520-7260');
assert.strictEqual(shepherd.matched, true, 'Shepherd Plumbing DID should match');
assert.strictEqual(shepherd.business, 'Shepherd Plumbing');
assert.notStrictEqual(fountain.tenantId, shepherd.tenantId, 'distinct customers must get distinct tenant ids');

// 2) An unassigned number falls back, never silently matches a customer.
const unassigned = resolveTenantByCalledNumber('+19995551234');
assert.strictEqual(unassigned.matched, false);
assert.strictEqual(unassigned.fallback, true);

// 3) Voice server routes a customer's DID straight to their tenant, ahead of
//    the generic shared-demo plumbing persona (+17543342877 stays generic).
const fountainRoute = resolveSpecialist('+14304432269', {});
assert.strictEqual(fountainRoute.customerTenant, true, 'customer DID must route via tenant lookup');
assert.strictEqual(fountainRoute.business, 'Fountain Plumbing, Inc.');
assert.strictEqual(fountainRoute.specialist, 'plumbing');

const genericRoute = resolveSpecialist('+17543342877', {});
assert.strictEqual(genericRoute.specialist, 'plumbing');
assert.strictEqual(genericRoute.business, 'Demo Plumbing Co', 'the shared demo DID is itself a registry row (the demo tenant)');

// 4b) A number with NO registry row and NO DID_MAP entry fails closed to the
//     defect apology, never silently answering as any customer or as claims.
const noRow = resolveSpecialist('+19995551234', {});
assert.strictEqual(typeof noRow.defect, 'string', 'fully unknown number must fail closed, not silently fall back');

// 4) Frozen claims DID is untouched by the new tenant lookup.
const claimsRoute = resolveSpecialist('+14699166767', {});
assert.strictEqual(claimsRoute.specialist, 'claims');

console.log('PLUMBER-GTM-DID-PER-CUSTOMER-01: ALL ASSERTIONS PASSED');
