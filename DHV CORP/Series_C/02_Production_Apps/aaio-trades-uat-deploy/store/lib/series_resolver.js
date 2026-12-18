'use strict';
/*
 * PAY-ALLOC-01 — series resolution for THIS store's own webhook events.
 *
 * WHY THIS DUPLICATES LOGIC THAT ALSO LIVES IN DHV CORP/_Shared/controller/:
 * white_label_store deploys independently to Vercel (see FULFILLMENT_RUNBOOK.md)
 * and deliberately stays dependency-free (see lib/fulfillment.js header) — a
 * `require('../../../worktrees/foreman-claude/...')` would work on this
 * machine and break the instant it runs on Vercel, where that path does not
 * exist. So this file carries its own small, self-contained resolver rather
 * than reaching across repos. The canonical, estate-wide version (with the
 * full attribution.js agent map and the live Payment-Link API lookup) is
 * DHV CORP/_Shared/controller/payment_resolver.js + payment_reconcile.js —
 * THAT is the durable monitoring mechanism (polls Stripe on a schedule and
 * does not depend on this endpoint being reachable at all). This file is
 * best-effort, for the case where the webhook DOES fire and DOES have local
 * disk access (true in local/dev; NOT true on Vercel serverless, which has no
 * access to C:\Users\17549 — see webhook.js for how that's handled).
 *
 * Resolution order (mirrors payment_resolver.js):
 *   1. metadata.series (valid)
 *   2. metadata.agent === 'known agent' — not attempted here; this store has
 *      never stamped an agent tag (only series:'C' via LeadRecall, which is
 *      not this store) and duplicating attribution.js's full AGENTS map here
 *      would drift the moment that file changes. Skipped deliberately.
 *   3. payment_link id against this store's own known catalog (from
 *      fulfillment_manifest.json's price_id, cross-checked against a small
 *      hardcoded plink id map resolved live against Stripe 2026-08-16 — see
 *      DHV CORP/_Shared/controller/payment_series_lookup.js for the source
 *      of truth; keep these two in sync when a SKU's payment link rotates)
 *   4. UNALLOCATED
 */

const F = require('./fulfillment');

const VALID_SERIES = new Set(['A', 'B', 'C', 'D', 'Z', 'corp']);

// Mirror of payment_series_lookup.js's SEED_SERIES_D plink entries. This
// store only ever sells Series D SKUs, so every entry here is 'D' by
// construction — resolved live against Stripe 2026-08-16.
const KNOWN_PAYMENT_LINK_IDS = new Set([
  'plink_1U9OXXQQiGeNDoPNvzUw380m', // listing_truth_action (created 2026-08-28)
  'plink_1U1q8oQQiGeNDoPNKZhbAYxD', // rate_limiter
  'plink_1U1q8rQQiGeNDoPNKj93V4PU', // prompt_mastery
  'plink_1U1q8rQQiGeNDoPNQKKSb7cR', // saas_starter
  'plink_1U1q8qQQiGeNDoPNnzPQCQIP', // axirate_demo
  'plink_1U1q8sQQiGeNDoPNRQ5CQEr9', // b2b_ai_workflow
]);

function isValidSeries(s) {
  return typeof s === 'string' && VALID_SERIES.has(s);
}

/*
 * `obj` is event.data.object (a Checkout Session, PaymentIntent, or Charge).
 * Returns { series, method, reason }. method: 'metadata' | 'lookup' | 'unallocated'.
 */
function resolveSeries(obj) {
  const meta = (obj && obj.metadata) || {};
  if (isValidSeries(meta.series)) {
    return { series: meta.series, method: 'metadata', reason: `metadata.series=${meta.series}` };
  }

  const candidateIds = [];
  if (obj) {
    if (obj.payment_link) candidateIds.push(obj.payment_link);
    const items = (obj.line_items && obj.line_items.data) || [];
    for (const li of items) {
      if (li.price && li.price.id) candidateIds.push(li.price.id);
    }
  }

  let manifest = null;
  try { manifest = F.loadManifest(); } catch (_) { /* manifest unreadable — id lookup degrades to plink-only */ }

  for (const id of candidateIds) {
    if (KNOWN_PAYMENT_LINK_IDS.has(id)) {
      return { series: 'D', method: 'lookup', reason: `payment_link ${id} -> D (this store's own catalog)` };
    }
    if (manifest && F.skuForPriceId(manifest, id)) {
      return { series: 'D', method: 'lookup', reason: `price_id ${id} -> D (fulfillment_manifest.json)` };
    }
  }

  return {
    series: 'UNALLOCATED',
    method: 'unallocated',
    reason: candidateIds.length
      ? `no metadata.series, and none of [${candidateIds.join(', ')}] matched this store's known catalog`
      : 'no metadata.series and no payment_link/price id present on the event object to look up',
  };
}

module.exports = { resolveSeries, isValidSeries, KNOWN_PAYMENT_LINK_IDS };
