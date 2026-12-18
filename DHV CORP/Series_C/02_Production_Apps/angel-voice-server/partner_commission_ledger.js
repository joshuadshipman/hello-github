#!/usr/bin/env node
'use strict';
/**
 * partner_commission_ledger.js
 * =============================================================================
 * Deliverable ID: DANNY-PLAN-05
 * Grounded In:
 *   1. Mobile Gemini Share V08TAHVd2JmI ("Dub Hajar Ventures: Danny Earnest
 *      Sales Architecture & 16-Hour Training Playbook" §1 & §2)
 *   2. CEO Rulings R1, R4, R6 & QRM Channel-Stacking Note (2026-08-09)
 *   3. GL-AIQ-16 Hybrid Option C Carrier Milestone Matrix
 *
 * Capabilities:
 *   - Stripe `invoice.paid` webhook attribution (`sales_rep: "danny_earnest"`,
 *     `deal_type: "new_logo" | "expansion" | "renewal"`, `cohort_start_date`)
 *   - Strictly cash-collected payouts with a 14-day dispute/clawback hold
 *   - Exact 4 configurable compensation routes:
 *       * ROUTE_A_HUNTER: $0 base; 25% Y1 collected cash; 10% Y2+ renewals (<10% churn); 25% add-ons
 *       * ROUTE_B_RUNWAY (Playbook Recommended): $3,000/mo draw; 15% up to $250k TTM collected,
 *         22% above $250k TTM collected; 8% Y2+ renewals; 20% add-ons
 *       * ROUTE_C_VP_TEAM: $2,500/mo base; 15% personal + 5% SDR team override (unlocked at >=$35k MRR);
 *         8% Y2+ renewals; phantom equity eligibility flag at >=$1.5M ARR
 *       * HYBRID_GL16: $0 base; 20% lifetime Net Collected Revenue (1-2 carriers) -> 23% (3-4) ->
 *         25% (5-9) -> 27.5% (10+); paid-invoice milestone bonuses ($2k #1 <=45d, $5k #3, $10k #5, $25k #10)
 *   - R1 + QRM TPA Reseller channel-stacking guard (flags & caps combined partner payout <= 40% ceiling
 *     or custom configured cap)
 *   - Persistent JSON/Firestore-ready ledger store + `--self-test` verification suite
 * =============================================================================
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const assert = require('assert');
const crypto = require('crypto');

const SALES_REP_DANNY = 'danny_earnest';
const CLAWBACK_HOLD_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_COMBINED_PARTNER_CAP = 0.40; // R1 (20%) + QRM (20%) ceiling note; configurable per deal

const COMPENSATION_ROUTES = {
  ROUTE_A_HUNTER: {
    id: 'ROUTE_A_HUNTER',
    label: 'Route A: Pure Hunter (1099)',
    monthlyBaseUsd: 0,
    y1Tiers: [{ upToUsd: Infinity, rate: 0.25 }],
    renewalRate: 0.10,
    maxAnnualLogoChurnForRenewal: 0.10,
    expansionRate: 0.25
  },
  ROUTE_B_RUNWAY: {
    id: 'ROUTE_B_RUNWAY',
    label: 'Route B: Runway + Accelerators (Recommended)',
    monthlyBaseUsd: 3000,
    y1Tiers: [
      { upToUsd: 250000, rate: 0.15 },
      { upToUsd: Infinity, rate: 0.22 }
    ],
    renewalRate: 0.08,
    maxAnnualLogoChurnForRenewal: 0.10,
    expansionRate: 0.20
  },
  ROUTE_C_VP_TEAM: {
    id: 'ROUTE_C_VP_TEAM',
    label: 'Route C: VP / Team-Builder',
    monthlyBaseUsd: 2500,
    y1Tiers: [{ upToUsd: Infinity, rate: 0.15 }],
    teamOverrideRate: 0.05,
    teamHiringGateMrrUsd: 35000,
    phantomEquityGateArrUsd: 1500000,
    renewalRate: 0.08,
    maxAnnualLogoChurnForRenewal: 0.10,
    expansionRate: 0.18
  },
  HYBRID_GL16: {
    id: 'HYBRID_GL16',
    label: 'GL-AIQ-16 Option C: Lifetime Net Collected Rev-Share + Carrier Escalators',
    monthlyBaseUsd: 0,
    maxDirectTelecomAiCogsDeductionPct: 0.12,
    carrierCountTiers: [
      { minCarriers: 10, rate: 0.275 },
      { minCarriers: 5, rate: 0.25 },
      { minCarriers: 3, rate: 0.23 },
      { minCarriers: 1, rate: 0.20 }
    ],
    milestoneBonusesUsd: {
      1: 2000,  // if closed & paid within 45 days
      3: 5000,
      5: 10000,
      10: 25000
    }
  }
};

/**
 * Computes progressive marginal commission across Route B / tiered brackets
 * so crossing $250,000 TTM collected cash applies 15% up to $250k and 22% above $250k.
 */
function computeProgressiveTierCommission(priorTtmCollectedUsd, currentCollectedUsd, tiers) {
  let remaining = Math.max(0, Number(currentCollectedUsd) || 0);
  let cursor = Math.max(0, Number(priorTtmCollectedUsd) || 0);
  let commission = 0;

  for (const tier of tiers) {
    if (remaining <= 0) break;
    const ceiling = tier.upToUsd;
    if (cursor >= ceiling) continue;
    const roomInTier = ceiling === Infinity ? remaining : Math.max(0, ceiling - cursor);
    const slice = Math.min(remaining, roomInTier);
    commission += slice * tier.rate;
    cursor += slice;
    remaining -= slice;
  }
  return Math.round(commission * 100) / 100;
}

function calculateInvoiceCommission(params = {}) {
  const {
    routeId = 'ROUTE_B_RUNWAY',
    dealType = 'new_logo',
    collectedCashUsd = 0,
    directVariableCogsUsd = 0,
    priorTtmCollectedUsd = 0,
    annualLogoChurnRate = 0,
    activeMrrUsd = 0,
    isSdrTeamSourced = false,
    activeCarrierCount = 1,
    newlyClosedPaidCarrierNumber = null,
    closedWithinDays = 999,
    coPartnerRate = 0, // e.g., 0.20 when QRM TPA reseller co-sourced the deal
    combinedPartnerCap = DEFAULT_COMBINED_PARTNER_CAP
  } = params;

  const route = COMPENSATION_ROUTES[routeId];
  if (!route) throw new Error(`Unsupported routeId: ${routeId}`);
  if (!['new_logo', 'expansion', 'renewal'].includes(dealType)) {
    throw new Error(`Invalid dealType: ${dealType}`);
  }
  const gross = Math.max(0, Number(collectedCashUsd) || 0);
  if (gross === 0) {
    return {
      salesRep: SALES_REP_DANNY,
      routeId,
      dealType,
      commissionableBaseUsd: 0,
      dannyCommissionUsd: 0,
      milestoneBonusUsd: 0,
      totalDannyPayoutUsd: 0,
      effectiveDannyRate: 0,
      coPartnerRate,
      channelCapApplied: false,
      teamHiringGateUnlocked: activeMrrUsd >= 35000,
      phantomEquityEligible: (activeMrrUsd * 12) >= 1500000
    };
  }

  let commissionableBase = gross;
  let rawCommission = 0;
  let milestoneBonusUsd = 0;

  if (routeId === 'HYBRID_GL16') {
    const maxCogs = gross * route.maxDirectTelecomAiCogsDeductionPct;
    const deductedCogs = Math.min(Math.max(0, Number(directVariableCogsUsd) || 0), maxCogs);
    commissionableBase = Math.round((gross - deductedCogs) * 100) / 100;
    const matchedTier = route.carrierCountTiers.find(t => activeCarrierCount >= t.minCarriers) || { rate: 0.20 };
    rawCommission = commissionableBase * matchedTier.rate;

    if (dealType === 'new_logo' && newlyClosedPaidCarrierNumber && route.milestoneBonusesUsd[newlyClosedPaidCarrierNumber]) {
      if (newlyClosedPaidCarrierNumber !== 1 || closedWithinDays <= 45) {
        milestoneBonusUsd = route.milestoneBonusesUsd[newlyClosedPaidCarrierNumber];
      }
    }
  } else if (dealType === 'new_logo') {
    if (routeId === 'ROUTE_C_VP_TEAM' && isSdrTeamSourced) {
      const overrideRate = activeMrrUsd >= route.teamHiringGateMrrUsd ? route.teamOverrideRate : 0;
      rawCommission = commissionableBase * overrideRate;
    } else {
      rawCommission = computeProgressiveTierCommission(priorTtmCollectedUsd, commissionableBase, route.y1Tiers);
    }
  } else if (dealType === 'expansion') {
    rawCommission = commissionableBase * route.expansionRate;
  } else if (dealType === 'renewal') {
    const eligible = annualLogoChurnRate < route.maxAnnualLogoChurnForRenewal;
    rawCommission = eligible ? commissionableBase * route.renewalRate : 0;
  }

  rawCommission = Math.round(rawCommission * 100) / 100;
  let effectiveDannyRate = commissionableBase > 0 ? rawCommission / commissionableBase : 0;
  let channelCapApplied = false;

  if (coPartnerRate > 0 && (effectiveDannyRate + coPartnerRate) > combinedPartnerCap) {
    const maxAllowedDannyRate = Math.max(0, combinedPartnerCap - coPartnerRate);
    rawCommission = Math.round(commissionableBase * maxAllowedDannyRate * 100) / 100;
    effectiveDannyRate = maxAllowedDannyRate;
    channelCapApplied = true;
  }

  // Milestone bonus is paid strictly out of collected carrier cash (never exceeding net collected cash)
  if (milestoneBonusUsd > commissionableBase - rawCommission) {
    milestoneBonusUsd = Math.max(0, Math.round((commissionableBase - rawCommission) * 100) / 100);
  }

  return {
    salesRep: SALES_REP_DANNY,
    routeId,
    dealType,
    commissionableBaseUsd: commissionableBase,
    dannyCommissionUsd: rawCommission,
    milestoneBonusUsd,
    totalDannyPayoutUsd: Math.round((rawCommission + milestoneBonusUsd) * 100) / 100,
    effectiveDannyRate: Number(effectiveDannyRate.toFixed(4)),
    coPartnerRate,
    channelCapApplied,
    teamHiringGateUnlocked: activeMrrUsd >= 35000,
    phantomEquityEligible: (activeMrrUsd * 12) >= 1500000
  };
}

class PartnerCommissionLedger {
  constructor(ledgerPath = null) {
    this.ledgerPath = ledgerPath;
    this.entries = [];
    if (this.ledgerPath && fs.existsSync(this.ledgerPath)) {
      try {
        this.entries = JSON.parse(fs.readFileSync(this.ledgerPath, 'utf8'));
      } catch (_) {
        this.entries = [];
      }
    }
  }

  _persist() {
    if (!this.ledgerPath) return;
    fs.mkdirSync(path.dirname(this.ledgerPath), { recursive: true });
    fs.writeFileSync(this.ledgerPath, JSON.stringify(this.entries, null, 2) + '\n', 'utf8');
  }

  getTrailing12MonthCollected(salesRep = SALES_REP_DANNY, asOfMs = Date.now()) {
    const windowStart = asOfMs - 365 * DAY_MS;
    return this.entries
      .filter(e => e.salesRep === salesRep && e.status !== 'clawed_back' && e.paidAtMs >= windowStart && e.paidAtMs <= asOfMs)
      .reduce((sum, e) => sum + (Number(e.commissionableBaseUsd) || 0), 0);
  }

  handleStripeInvoicePaid(stripeEvent = {}, routeConfig = {}) {
    const metadata = stripeEvent.metadata || {};
    if (metadata.sales_rep !== SALES_REP_DANNY) {
      return { skipped: true, reason: 'NOT_ATTRIBUTED_TO_DANNY_EARNEST' };
    }
    const invoiceId = String(stripeEvent.id || stripeEvent.invoice_id || '').trim();
    if (!invoiceId) throw new Error('Missing Stripe invoice id');
    if (this.entries.some(e => e.invoiceId === invoiceId)) {
      return { skipped: true, duplicate: true, invoiceId };
    }

    const paidAtMs = Number(stripeEvent.paid_at_ms || Date.now());
    const collectedCashUsd = Number(stripeEvent.amount_paid_usd ?? ((Number(stripeEvent.amount_paid) || 0) / 100));
    const priorTtmCollectedUsd = this.getTrailing12MonthCollected(SALES_REP_DANNY, paidAtMs);

    const calc = calculateInvoiceCommission({
      routeId: routeConfig.routeId || metadata.comp_route || 'ROUTE_B_RUNWAY',
      dealType: metadata.deal_type || 'new_logo',
      collectedCashUsd,
      directVariableCogsUsd: Number(metadata.direct_cogs_usd || 0),
      priorTtmCollectedUsd,
      annualLogoChurnRate: Number(routeConfig.annualLogoChurnRate || 0),
      activeMrrUsd: Number(routeConfig.activeMrrUsd || 0),
      isSdrTeamSourced: metadata.sdr_team_sourced === 'true' || metadata.sdr_team_sourced === true,
      activeCarrierCount: Number(routeConfig.activeCarrierCount || 1),
      newlyClosedPaidCarrierNumber: metadata.carrier_sequence_num ? Number(metadata.carrier_sequence_num) : null,
      closedWithinDays: metadata.closed_within_days ? Number(metadata.closed_within_days) : 999,
      coPartnerRate: Number(metadata.co_partner_rate || 0),
      combinedPartnerCap: Number(routeConfig.combinedPartnerCap || DEFAULT_COMBINED_PARTNER_CAP)
    });

    const entry = {
      entryId: crypto.createHash('sha256').update(`${invoiceId}:${paidAtMs}`).digest('hex').slice(0, 16),
      invoiceId,
      customerId: metadata.customer_id || stripeEvent.customer || null,
      cohortStartDate: metadata.cohort_start_date || new Date(paidAtMs).toISOString().slice(0, 10),
      paidAtMs,
      releaseAtMs: paidAtMs + CLAWBACK_HOLD_DAYS * DAY_MS,
      clawbackHoldDays: CLAWBACK_HOLD_DAYS,
      status: 'held_14d_buffer',
      ...calc
    };

    this.entries.push(entry);
    this._persist();
    return entry;
  }

  releaseMaturedPayouts(nowMs = Date.now()) {
    let releasedCount = 0;
    let releasedUsd = 0;
    for (const e of this.entries) {
      if (e.status === 'held_14d_buffer' && nowMs >= e.releaseAtMs) {
        e.status = 'payable';
        e.releasedAtMs = nowMs;
        releasedCount++;
        releasedUsd = Math.round((releasedUsd + e.totalDannyPayoutUsd) * 100) / 100;
      }
    }
    if (releasedCount > 0) this._persist();
    return { releasedCount, releasedUsd };
  }

  applyDisputeClawback(invoiceId, reason = 'stripe_dispute_or_refund', nowMs = Date.now()) {
    const target = this.entries.find(e => e.invoiceId === invoiceId && e.status !== 'clawed_back');
    if (!target) return null;
    target.status = 'clawed_back';
    target.clawbackReason = reason;
    target.clawbackAtMs = nowMs;
    this._persist();
    return target;
  }
}

function runSelfTest() {
  // 1. Playbook Route A exact Year-1 simulation ($420,000 collected cash -> 25% = $105,000)
  const simA = calculateInvoiceCommission({
    routeId: 'ROUTE_A_HUNTER',
    dealType: 'new_logo',
    collectedCashUsd: 420000
  });
  assert.strictEqual(simA.dannyCommissionUsd, 105000, 'Route A Y1 on $420k must equal $105,000');

  // 2. Playbook Route B exact Year-1 simulation ($36k base + 15% of $250k [$37.5k] + 22% of $170k [$37.4k] = $74,900 variable + $36k base = $110,900!)
  const simB = calculateInvoiceCommission({
    routeId: 'ROUTE_B_RUNWAY',
    dealType: 'new_logo',
    priorTtmCollectedUsd: 0,
    collectedCashUsd: 420000
  });
  assert.strictEqual(simB.dannyCommissionUsd, 74900, 'Route B variable on $420k must equal $74,900 (+ $36,000 base = $110,900)');
  assert.strictEqual(simB.dannyCommissionUsd + COMPENSATION_ROUTES.ROUTE_B_RUNWAY.monthlyBaseUsd * 12, 110900);

  // 3. Renewal churn gate (<10% churn required for 8% Y2+ renewal)
  const renGood = calculateInvoiceCommission({ routeId: 'ROUTE_B_RUNWAY', dealType: 'renewal', collectedCashUsd: 50000, annualLogoChurnRate: 0.06 });
  assert.strictEqual(renGood.dannyCommissionUsd, 4000);
  const renHighChurn = calculateInvoiceCommission({ routeId: 'ROUTE_B_RUNWAY', dealType: 'renewal', collectedCashUsd: 50000, annualLogoChurnRate: 0.14 });
  assert.strictEqual(renHighChurn.dannyCommissionUsd, 0);

  // 4. Route C $35k MRR team-hiring gate + $1.5M ARR phantom equity gate
  const routeCLocked = calculateInvoiceCommission({
    routeId: 'ROUTE_C_VP_TEAM',
    dealType: 'new_logo',
    collectedCashUsd: 20000,
    activeMrrUsd: 28000,
    isSdrTeamSourced: true
  });
  assert.strictEqual(routeCLocked.teamHiringGateUnlocked, false);
  assert.strictEqual(routeCLocked.dannyCommissionUsd, 0);

  const routeCUnlocked = calculateInvoiceCommission({
    routeId: 'ROUTE_C_VP_TEAM',
    dealType: 'new_logo',
    collectedCashUsd: 20000,
    activeMrrUsd: 40000,
    isSdrTeamSourced: true
  });
  assert.strictEqual(routeCUnlocked.teamHiringGateUnlocked, true);
  assert.strictEqual(routeCUnlocked.dannyCommissionUsd, 1000);

  // 5. Hybrid GL-AIQ-16 Net Collected Revenue (<=12% COGS cap) + Fast-Start Bonus + QRM 35% custom cap
  const gl16 = calculateInvoiceCommission({
    routeId: 'HYBRID_GL16',
    dealType: 'new_logo',
    collectedCashUsd: 10000,
    directVariableCogsUsd: 800, // 8% COGS -> $9,200 Net Collected
    activeCarrierCount: 5, // 25% escalator
    newlyClosedPaidCarrierNumber: 1,
    closedWithinDays: 30,
    coPartnerRate: 0.20,
    combinedPartnerCap: 0.35 // caps Danny at 15% when QRM takes 20%
  });
  assert.strictEqual(gl16.commissionableBaseUsd, 9200);
  assert.strictEqual(gl16.channelCapApplied, true);
  assert.strictEqual(gl16.dannyCommissionUsd, 1380);
  assert.strictEqual(gl16.milestoneBonusUsd, 2000);

  // 6. Full Stripe `invoice.paid` -> 14-day hold -> release & clawback persistence test
  const tmpFile = path.join(os.tmpdir(), `danny_ledger_test_${process.pid}.json`);
  try {
    const ledger = new PartnerCommissionLedger(tmpFile);
    const t0 = Date.UTC(2026, 10, 21);
    const e1 = ledger.handleStripeInvoicePaid({
      id: 'in_test_001',
      amount_paid: 420000, // $4,200.00 in cents
      paid_at_ms: t0,
      metadata: {
        sales_rep: 'danny_earnest',
        deal_type: 'new_logo',
        comp_route: 'ROUTE_B_RUNWAY',
        cohort_start_date: '2026-11-21'
      }
    });
    assert.strictEqual(e1.status, 'held_14d_buffer');
    assert.strictEqual(e1.dannyCommissionUsd, 630); // 15% of $4,200

    // Before 14 days -> 0 released
    assert.strictEqual(ledger.releaseMaturedPayouts(t0 + 13 * DAY_MS).releasedCount, 0);
    // At 14 days -> released
    const rel = ledger.releaseMaturedPayouts(t0 + 14 * DAY_MS);
    assert.strictEqual(rel.releasedCount, 1);
    assert.strictEqual(rel.releasedUsd, 630);

    // Clawback on second disputed invoice
    ledger.handleStripeInvoicePaid({
      id: 'in_test_002',
      amount_paid_usd: 3500,
      paid_at_ms: t0 + DAY_MS,
      metadata: { sales_rep: 'danny_earnest', deal_type: 'expansion', comp_route: 'ROUTE_B_RUNWAY' }
    });
    const cb = ledger.applyDisputeClawback('in_test_002', 'chargeback');
    assert.strictEqual(cb.status, 'clawed_back');
  } finally {
    try { fs.unlinkSync(tmpFile); } catch (_) {}
  }

  console.log('SELF_TEST_PASS partner_commission_ledger (6/6 Playbook + R1/QRM + 14d Clawback suites)');
}

if (require.main === module) {
  if (process.argv.includes('--self-test')) {
    runSelfTest();
    process.exit(0);
  }
}

module.exports = {
  SALES_REP_DANNY,
  CLAWBACK_HOLD_DAYS,
  COMPENSATION_ROUTES,
  computeProgressiveTierCommission,
  calculateInvoiceCommission,
  PartnerCommissionLedger,
  runSelfTest
};
