/**
 * metering_sync_worker.js — FABLE51-ARCH-04-STRIPE-METERING-OPENMETER
 *
 * Aggregates raw telemetry/usage events by (tenant_id, billable_metric, date)
 * and publishes the aggregates to Stripe Metered Billing v2 (meter events API)
 * with deterministic idempotency keys so repeated sync runs never double-bill.
 *
 * The Stripe client is injected (dependency inversion) so this module never
 * makes a live network/paid API call on its own — callers wire a real Stripe
 * SDK client in production and a fake/stub client in tests.
 */
'use strict';

const crypto = require('crypto');

/**
 * Normalize an ISO timestamp (or Date) to a UTC calendar date string (YYYY-MM-DD).
 */
function toDateKey(timestamp) {
  const d = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`metering_sync_worker: invalid event timestamp: ${timestamp}`);
  }
  return d.toISOString().slice(0, 10);
}

/**
 * Aggregate raw events by (tenant_id, billable_metric, date), summing quantity.
 * Returns a sorted array (stable order) of aggregate rows:
 *   { tenant_id, billable_metric, date, quantity, event_count }
 */
function aggregateEvents(events) {
  if (!Array.isArray(events)) {
    throw new TypeError('metering_sync_worker.aggregateEvents: events must be an array');
  }

  const buckets = new Map();

  for (const evt of events) {
    if (!evt || typeof evt !== 'object') {
      throw new TypeError('metering_sync_worker.aggregateEvents: each event must be an object');
    }
    const { tenant_id, billable_metric, timestamp } = evt;
    if (!tenant_id || !billable_metric || !timestamp) {
      throw new TypeError(
        'metering_sync_worker.aggregateEvents: event missing tenant_id/billable_metric/timestamp'
      );
    }
    const quantity = Number(evt.quantity != null ? evt.quantity : 1);
    if (!Number.isFinite(quantity) || quantity < 0) {
      throw new TypeError(`metering_sync_worker.aggregateEvents: invalid quantity for event: ${evt.quantity}`);
    }

    const date = toDateKey(timestamp);
    const key = `${tenant_id}\u0000${billable_metric}\u0000${date}`;

    const existing = buckets.get(key);
    if (existing) {
      existing.quantity += quantity;
      existing.event_count += 1;
    } else {
      buckets.set(key, { tenant_id, billable_metric, date, quantity, event_count: 1 });
    }
  }

  return Array.from(buckets.values()).sort((a, b) => {
    if (a.tenant_id !== b.tenant_id) return a.tenant_id < b.tenant_id ? -1 : 1;
    if (a.billable_metric !== b.billable_metric) return a.billable_metric < b.billable_metric ? -1 : 1;
    return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
  });
}

/**
 * Deterministic idempotency key for a given aggregate row. Same tenant +
 * metric + date always produces the same key, so re-running the sync for an
 * already-published day is a safe no-op from Stripe's perspective.
 */
function buildIdempotencyKey(tenant_id, billable_metric, date) {
  if (!tenant_id || !billable_metric || !date) {
    throw new TypeError('metering_sync_worker.buildIdempotencyKey: tenant_id, billable_metric, date are required');
  }
  const hash = crypto
    .createHash('sha256')
    .update(`${tenant_id}\u0000${billable_metric}\u0000${date}`)
    .digest('hex');
  return `meter_${hash.slice(0, 32)}`;
}

/**
 * Sync aggregated usage to Stripe Metered Billing v2.
 *
 * @param {Array<object>} events - raw telemetry events
 * @param {object} opts
 * @param {object} opts.stripeClient - must expose
 *   createMeterEvent({ event_name, payload, identifier }) -> Promise<{id, status}>
 *   (matches the Stripe v2 `/v2/billing/meter_events` shape)
 * @returns {Promise<Array<object>>} per-aggregate sync results
 */
async function syncMeterUsage(events, opts) {
  const { stripeClient } = opts || {};
  if (!stripeClient || typeof stripeClient.createMeterEvent !== 'function') {
    throw new TypeError('metering_sync_worker.syncMeterUsage: opts.stripeClient.createMeterEvent is required');
  }

  const aggregates = aggregateEvents(events);
  const results = [];

  for (const agg of aggregates) {
    const identifier = buildIdempotencyKey(agg.tenant_id, agg.billable_metric, agg.date);
    try {
      const response = await stripeClient.createMeterEvent({
        event_name: agg.billable_metric,
        identifier,
        payload: {
          stripe_customer_id: agg.tenant_id,
          value: String(agg.quantity),
        },
      });
      results.push({
        tenant_id: agg.tenant_id,
        billable_metric: agg.billable_metric,
        date: agg.date,
        quantity: agg.quantity,
        event_count: agg.event_count,
        idempotency_key: identifier,
        status: 'synced',
        stripe_event_id: response && response.id ? response.id : null,
      });
    } catch (err) {
      results.push({
        tenant_id: agg.tenant_id,
        billable_metric: agg.billable_metric,
        date: agg.date,
        quantity: agg.quantity,
        event_count: agg.event_count,
        idempotency_key: identifier,
        status: 'error',
        error: err && err.message ? err.message : String(err),
      });
    }
  }

  return results;
}

module.exports = {
  toDateKey,
  aggregateEvents,
  buildIdempotencyKey,
  syncMeterUsage,
};
