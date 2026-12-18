'use strict';

const VALID_BADGES = ['ACTUAL', 'ESTIMATED', 'ALLOCATED', 'STALE', 'UNAVAILABLE'];
const DOMAINS = ['DHV Corp', 'Tab 7'];
const DIRECT_COST_KEYS = ['model', 'telephony', 'compute', 'fulfillment'];

class FinancialReconciliationError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'FinancialReconciliationError';
    this.code = code;
  }
}

class DomainSeparationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DomainSeparationError';
    this.code = 'DOMAIN_SEPARATION_VIOLATION';
  }
}

function assertBadgedValue(field, badgedValue) {
  if (!badgedValue || typeof badgedValue !== 'object') {
    throw new FinancialReconciliationError(
      `${field} must be a badged value object { value, badge }`,
      'MISSING_BADGE'
    );
  }
  const { value, badge } = badgedValue;
  if (!VALID_BADGES.includes(badge)) {
    throw new FinancialReconciliationError(
      `${field} has invalid data-quality badge "${badge}"`,
      'INVALID_BADGE'
    );
  }
  if (badge === 'UNAVAILABLE') {
    if (value !== null) {
      throw new FinancialReconciliationError(
        `${field} badged UNAVAILABLE must carry value=null, not a numeric placeholder (never render disconnected sources as $0.00)`,
        'FABRICATED_ZERO'
      );
    }
    return badgedValue;
  }
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new FinancialReconciliationError(
      `${field} badged ${badge} must carry a numeric value`,
      'INVALID_VALUE'
    );
  }
  if (value === 0 && badge !== 'ACTUAL') {
    throw new FinancialReconciliationError(
      `${field} is $0.00 under badge ${badge}; a zero must be badge ACTUAL (a verified real zero), never ESTIMATED/ALLOCATED/STALE masking a disconnected source`,
      'FABRICATED_ZERO'
    );
  }
  return badgedValue;
}

function numericOrZero(badgedValue) {
  return badgedValue.badge === 'UNAVAILABLE' ? 0 : badgedValue.value;
}

function computeContributionMargin(specialist) {
  if (!specialist || typeof specialist !== 'object') {
    throw new FinancialReconciliationError('specialist record required', 'MISSING_RECORD');
  }
  const { specialist_id, attribution_rule_version, revenue, direct_costs, domain } = specialist;
  if (!specialist_id) {
    throw new FinancialReconciliationError('specialist_id is required', 'MISSING_ID');
  }
  if (!attribution_rule_version) {
    throw new FinancialReconciliationError(
      `specialist ${specialist_id}: attribution_rule_version is required`,
      'MISSING_ATTRIBUTION_VERSION'
    );
  }
  if (!DOMAINS.includes(domain)) {
    throw new FinancialReconciliationError(
      `specialist ${specialist_id}: domain must be one of ${DOMAINS.join(', ')}`,
      'INVALID_DOMAIN'
    );
  }

  const badgedRevenue = assertBadgedValue(`${specialist_id}.revenue`, revenue);

  if (!direct_costs || typeof direct_costs !== 'object') {
    throw new FinancialReconciliationError(
      `specialist ${specialist_id}: direct_costs required`,
      'MISSING_DIRECT_COSTS'
    );
  }
  let directCostTotal = 0;
  const badgedDirectCosts = {};
  for (const key of DIRECT_COST_KEYS) {
    const badged = assertBadgedValue(`${specialist_id}.direct_costs.${key}`, direct_costs[key]);
    badgedDirectCosts[key] = badged;
    directCostTotal += numericOrZero(badged);
  }

  const revenueNumeric = numericOrZero(badgedRevenue);
  const directCostsUnavailable = DIRECT_COST_KEYS.some(
    (key) => badgedDirectCosts[key].badge === 'UNAVAILABLE'
  );
  // Revenue being unavailable must not mask direct_cost_total, which is already fully known;
  // each output field's badge reflects only the availability of the inputs it is derived from.
  const hasUnavailable = badgedRevenue.badge === 'UNAVAILABLE' || directCostsUnavailable;

  const contributionMargin = {
    value: hasUnavailable ? null : round2(revenueNumeric - directCostTotal),
    badge: hasUnavailable ? 'UNAVAILABLE' : 'ACTUAL',
  };

  return {
    specialist_id,
    attribution_rule_version,
    domain,
    revenue: badgedRevenue,
    direct_costs: badgedDirectCosts,
    direct_cost_total: {
      value: directCostsUnavailable ? null : round2(directCostTotal),
      badge: directCostsUnavailable ? 'UNAVAILABLE' : 'ACTUAL',
    },
    contribution_margin: contributionMargin,
  };
}

function allocateSharedOverhead(overheadPool, allocations) {
  if (!overheadPool || typeof overheadPool !== 'object') {
    throw new FinancialReconciliationError('overheadPool required', 'MISSING_OVERHEAD_POOL');
  }
  const { pool_id, allocation_rule_version, total_overhead } = overheadPool;
  if (!pool_id || !allocation_rule_version) {
    throw new FinancialReconciliationError(
      'overheadPool requires pool_id and allocation_rule_version',
      'MISSING_OVERHEAD_VERSION'
    );
  }
  const badgedTotal = assertBadgedValue(`${pool_id}.total_overhead`, total_overhead);

  if (!Array.isArray(allocations) || allocations.length === 0) {
    throw new FinancialReconciliationError('allocations array required', 'MISSING_ALLOCATIONS');
  }

  let sharePct = 0;
  const seenIds = new Set();
  const classified = allocations.map((alloc) => {
    const { target_id, is_cost_center, share_pct } = alloc;
    if (!target_id) {
      throw new FinancialReconciliationError('allocation target_id required', 'MISSING_TARGET_ID');
    }
    if (seenIds.has(target_id)) {
      throw new FinancialReconciliationError(`duplicate allocation target_id ${target_id}`, 'DUPLICATE_TARGET');
    }
    seenIds.add(target_id);
    if (typeof share_pct !== 'number' || share_pct < 0) {
      throw new FinancialReconciliationError(
        `allocation ${target_id}: share_pct must be a non-negative number`,
        'INVALID_SHARE_PCT'
      );
    }
    if (alloc.is_builder_lane && is_cost_center !== true) {
      throw new FinancialReconciliationError(
        `allocation ${target_id}: internal builder lanes must be classified strictly as Cost Centers (is_cost_center: true)`,
        'BUILDER_LANE_NOT_COST_CENTER'
      );
    }
    sharePct += share_pct;
    return {
      target_id,
      is_cost_center: Boolean(is_cost_center),
      share_pct,
      allocated_amount: {
        value: badgedTotal.badge === 'UNAVAILABLE' ? null : round2(numericOrZero(badgedTotal) * (share_pct / 100)),
        badge: badgedTotal.badge === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'ALLOCATED',
      },
    };
  });

  if (Math.abs(sharePct - 100) > 1e-6) {
    throw new FinancialReconciliationError(
      `allocation shares for pool ${pool_id} sum to ${sharePct}%, must sum to exactly 100% of source overhead`,
      'OVERHEAD_SHARES_NOT_100PCT'
    );
  }

  if (badgedTotal.badge !== 'UNAVAILABLE') {
    const allocatedSum = classified.reduce((sum, alloc) => sum + alloc.allocated_amount.value, 0);
    const totalValue = numericOrZero(badgedTotal);
    const roundingTolerance = classified.length * 0.01;
    if (Math.abs(allocatedSum - totalValue) > roundingTolerance) {
      throw new FinancialReconciliationError(
        `pool ${pool_id}: allocated amounts sum to ${allocatedSum} but total_overhead is ${totalValue}; allocation does not reconcile to source within rounding tolerance`,
        'ALLOCATION_RECONCILIATION_MISMATCH'
      );
    }
  }

  return {
    pool_id,
    allocation_rule_version,
    total_overhead: badgedTotal,
    allocations: classified,
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function assertDomainSeparation(record) {
  if (!record || typeof record !== 'object') {
    throw new DomainSeparationError('record required for domain separation check');
  }
  const { domain, line_items } = record;
  if (!DOMAINS.includes(domain)) {
    throw new DomainSeparationError(`record domain "${domain}" is not a recognized firewall domain`);
  }
  if (Array.isArray(line_items)) {
    for (const item of line_items) {
      if (item && item.domain && item.domain !== domain) {
        throw new DomainSeparationError(
          `line item domain "${item.domain}" crosses the Corporate Finance (DHV Corp) / Personal Wealth Desk (Tab 7) firewall against record domain "${domain}"`
        );
      }
    }
  }
  return true;
}

module.exports = {
  VALID_BADGES,
  DOMAINS,
  FinancialReconciliationError,
  DomainSeparationError,
  assertBadgedValue,
  computeContributionMargin,
  allocateSharedOverhead,
  assertDomainSeparation,
};
