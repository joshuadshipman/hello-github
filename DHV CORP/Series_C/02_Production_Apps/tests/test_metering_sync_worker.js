/**
 * test_metering_sync_worker.js
 * DoD test suite for FABLE51-ARCH-04-STRIPE-METERING-OPENMETER
 */
'use strict';

const assert = require('assert');
const {
  toDateKey,
  aggregateEvents,
  buildIdempotencyKey,
  syncMeterUsage,
} = require('../lib/metering_sync_worker');

console.log('=== Running test_metering_sync_worker (FABLE51-ARCH-04-STRIPE-METERING-OPENMETER) ===');

// [1/6] toDateKey normalization and validation
console.log('  [1/6] toDateKey normalization and error handling...');
assert.strictEqual(toDateKey('2026-10-05T14:32:00.000Z'), '2026-10-05');
assert.strictEqual(toDateKey(new Date('2026-10-01T00:00:00Z')), '2026-10-01');
assert.throws(() => toDateKey('invalid-date'), /invalid event timestamp/);
console.log('  [1/6] toDateKey normalization: OK');

// [2/6] aggregateEvents summing quantity and event count across buckets
console.log('  [2/6] aggregateEvents multi-tenant and multi-date bucketing...');
const rawEvents = [
  { tenant_id: 'tenant_plumb_01', billable_metric: 'voice_minutes', timestamp: '2026-10-05T10:00:00Z', quantity: 3.5 },
  { tenant_id: 'tenant_plumb_01', billable_metric: 'voice_minutes', timestamp: '2026-10-05T12:00:00Z', quantity: 4.0 },
  { tenant_id: 'tenant_plumb_01', billable_metric: 'sms_sent', timestamp: '2026-10-05T12:05:00Z', quantity: 1 },
  { tenant_id: 'tenant_plumb_02', billable_metric: 'voice_minutes', timestamp: '2026-10-05T15:00:00Z', quantity: 2.0 },
  { tenant_id: 'tenant_plumb_01', billable_metric: 'voice_minutes', timestamp: '2026-10-06T09:00:00Z', quantity: 1.5 },
];
const aggregates = aggregateEvents(rawEvents);
assert.strictEqual(aggregates.length, 4, 'Should produce 4 distinct aggregate buckets');

const plumb01Oct05Voice = aggregates.find(
  a => a.tenant_id === 'tenant_plumb_01' && a.billable_metric === 'voice_minutes' && a.date === '2026-10-05'
);
assert.ok(plumb01Oct05Voice, 'Expected bucket tenant_plumb_01 voice_minutes on 2026-10-05');
assert.strictEqual(plumb01Oct05Voice.quantity, 7.5);
assert.strictEqual(plumb01Oct05Voice.event_count, 2);
console.log('  [2/6] aggregateEvents multi-tenant bucketing: OK');

// [3/6] Deterministic Idempotency Key Generation
console.log('  [3/6] buildIdempotencyKey deterministic SHA256 hashing...');
const key1 = buildIdempotencyKey('tenant_plumb_01', 'voice_minutes', '2026-10-05');
const key2 = buildIdempotencyKey('tenant_plumb_01', 'voice_minutes', '2026-10-05');
const keyDiffTenant = buildIdempotencyKey('tenant_plumb_02', 'voice_minutes', '2026-10-05');
const keyDiffDate = buildIdempotencyKey('tenant_plumb_01', 'voice_minutes', '2026-10-06');

assert.strictEqual(key1, key2, 'Keys for identical inputs must be byte-for-byte identical');
assert.notStrictEqual(key1, keyDiffTenant, 'Different tenant must yield different key');
assert.notStrictEqual(key1, keyDiffDate, 'Different date must yield different key');
assert.ok(key1.startsWith('meter_'), 'Key must start with meter_ prefix');
console.log('  [3/6] buildIdempotencyKey deterministic SHA256 hashing: OK');

// [4/6] End-to-end syncMeterUsage with Mock Stripe Client
console.log('  [4/6] syncMeterUsage Stripe v2 Meter Events integration...');
(async () => {
  const dispatchedCalls = [];
  const fakeStripeClient = {
    async createMeterEvent(params) {
      dispatchedCalls.push(params);
      return { id: `mevt_test_${dispatchedCalls.length}`, status: 'delivered' };
    },
  };

  const syncResults = await syncMeterUsage(rawEvents, { stripeClient: fakeStripeClient });
  assert.strictEqual(syncResults.length, 4);
  assert.strictEqual(dispatchedCalls.length, 4);

  for (const res of syncResults) {
    assert.strictEqual(res.status, 'synced');
    assert.ok(res.stripe_event_id.startsWith('mevt_test_'));
    assert.ok(res.idempotency_key.startsWith('meter_'));
  }
  console.log('  [4/6] syncMeterUsage Stripe v2 integration: OK');

  // [5/6] Error handling and resilient partial failure reporting
  console.log('  [5/6] syncMeterUsage error isolation and reporting...');
  const failingStripeClient = {
    async createMeterEvent(params) {
      if (params.payload.stripe_customer_id === 'tenant_plumb_02') {
        throw new Error('Customer billing portal suspended');
      }
      return { id: 'mevt_ok', status: 'delivered' };
    },
  };

  const partialResults = await syncMeterUsage(rawEvents, { stripeClient: failingStripeClient });
  const failedRow = partialResults.find(r => r.tenant_id === 'tenant_plumb_02');
  const successRows = partialResults.filter(r => r.tenant_id !== 'tenant_plumb_02');

  assert.ok(failedRow);
  assert.strictEqual(failedRow.status, 'error');
  assert.strictEqual(failedRow.error, 'Customer billing portal suspended');
  assert.strictEqual(successRows.length, 3);
  for (const s of successRows) {
    assert.strictEqual(s.status, 'synced');
  }
  console.log('  [5/6] syncMeterUsage error isolation: OK');

  // [6/6] Validation checks on input contracts
  console.log('  [6/6] Contract assertion failures...');
  assert.throws(() => aggregateEvents('not-an-array'), /events must be an array/);
  assert.throws(() => aggregateEvents([{ tenant_id: 't1' }]), /missing tenant_id\/billable_metric\/timestamp/);
  await assert.rejects(
    async () => syncMeterUsage(rawEvents, {}),
    /opts\.stripeClient\.createMeterEvent is required/
  );
  console.log('  [6/6] Contract assertion failures: OK');

  console.log('\n6/6 tests passed.');
  console.log('=== test_metering_sync_worker: ALL TESTS PASSED ===');
})().catch(err => {
  console.error('[TEST ERROR]', err);
  process.exit(1);
});
