'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const {
  createDidRouter,
  loadDidRouterFromFile,
  normalizeE164
} = require('../../../src/channels/voice/did_routing.js');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors.js');

const EXAMPLE_CONFIG_PATH = path.resolve(__dirname, '../../../config/did_routes.example.json');

test('did_routing: source module contains zero process.env', () => {
  const sourcePath = path.resolve(__dirname, '../../../src/channels/voice/did_routing.js');
  const source = fs.readFileSync(sourcePath, 'utf8');
  assert.equal(source.includes('process.env'), false, 'did_routing.js must not contain process.env');
});

test('did_routing: DoD assertion - loadDidRouterFromFile on example file routes known DID', () => {
  const router = loadDidRouterFromFile(EXAMPLE_CONFIG_PATH);
  const route = router.route('+15550100101');
  assert.notEqual(route, null);
  assert.equal(route.tenant_id, 'ten_11111111-1111-4111-8111-111111111111');
  assert.equal(route.did_e164, '+15550100101');
  assert.equal(route.agent_id, 'agent_claims_v1');
  assert.equal(route.workflow_id, 'wf_claims_intake');
  assert.equal(route.locale, 'en-US');
});

test('did_routing: DoD assertion - route unmapped number returns strict null', () => {
  const router = loadDidRouterFromFile(EXAMPLE_CONFIG_PATH);
  const result = router.route('+15550100199');
  assert.strictEqual(result, null, 'Unmapped DID must return strict null, never undefined or fallback');
});

test('did_routing: DoD assertion - example config contains exactly 2 matches for 555010', () => {
  const content = fs.readFileSync(EXAMPLE_CONFIG_PATH, 'utf8');
  const matches = content.match(/555010/g);
  assert.equal(matches ? matches.length : 0, 2, 'Pattern 555010 must appear exactly twice');
});

test('did_routing: normalizeE164 formats numbers properly', () => {
  assert.equal(normalizeE164('+15550100101'), '+15550100101');
  assert.equal(normalizeE164('15550100101'), '+15550100101');
  assert.equal(normalizeE164('5550100101'), '+15550100101');
  assert.equal(normalizeE164('+1 (555) 010-0101'), '+15550100101');
  assert.equal(normalizeE164(''), '');
  assert.equal(normalizeE164(null), '');
  assert.equal(normalizeE164(undefined), '');
  assert.equal(normalizeE164('invalid'), '');
});

test('did_routing: route handles formatted inputs for mapped numbers', () => {
  const router = loadDidRouterFromFile(EXAMPLE_CONFIG_PATH);
  const route1 = router.route('15550100101');
  assert.notEqual(route1, null);
  assert.equal(route1.tenant_id, 'ten_11111111-1111-4111-8111-111111111111');

  const route2 = router.route('+1 (555) 010-0102');
  assert.notEqual(route2, null);
  assert.equal(route2.tenant_id, 'ten_22222222-2222-4222-8222-222222222222');
  assert.equal(route2.locale, 'es-US');
});

test('did_routing: route handles invalid or null inputs returning strict null', () => {
  const router = loadDidRouterFromFile(EXAMPLE_CONFIG_PATH);
  assert.strictEqual(router.route(''), null);
  assert.strictEqual(router.route(null), null);
  assert.strictEqual(router.route(undefined), null);
  assert.strictEqual(router.route('not-a-number'), null);
});

test('did_routing: router.has and router.list methods', () => {
  const router = loadDidRouterFromFile(EXAMPLE_CONFIG_PATH);
  assert.equal(router.has('+15550100101'), true);
  assert.equal(router.has('+15550100199'), false);
  assert.equal(router.has(null), false);

  const list = router.list();
  assert.equal(list.length, 2);
  assert.equal(list[0].did_e164, '+15550100101');
  assert.equal(list[1].did_e164, '+15550100102');
});

test('did_routing: returned route entry is immutable', () => {
  const router = loadDidRouterFromFile(EXAMPLE_CONFIG_PATH);
  const route = router.route('+15550100101');
  assert.ok(Object.isFrozen(route));
  assert.throws(() => {
    route.tenant_id = 'ten_hacked';
  }, /Cannot assign to read only property/);
});

test('did_routing: throws VALIDATION_FAILED on duplicate DID entries', () => {
  assert.throws(
    () => {
      createDidRouter({
        entries: [
          {
            did_e164: '+15550100101',
            tenant_id: 'ten_1',
            agent_id: 'ag_1',
            workflow_id: 'wf_1',
            locale: 'en-US'
          },
          {
            did_e164: '15550100101',
            tenant_id: 'ten_2',
            agent_id: 'ag_2',
            workflow_id: 'wf_2',
            locale: 'es-US'
          }
        ]
      });
    },
    (err) => {
      return err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED;
    }
  );
});

test('did_routing: throws VALIDATION_FAILED on missing required entry fields', () => {
  assert.throws(
    () => {
      createDidRouter({
        entries: [
          {
            did_e164: '+15550100101',
            tenant_id: 'ten_1'
            // missing agent_id, workflow_id, locale
          }
        ]
      });
    },
    (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
  );
});

test('did_routing: loadDidRouterFromFile throws CONFIG_MISSING for non-existent file', () => {
  assert.throws(
    () => {
      loadDidRouterFromFile('/non/existent/path/did.json');
    },
    (err) => err instanceof OmniError && err.code === ERROR_CODES.CONFIG_MISSING
  );
});
