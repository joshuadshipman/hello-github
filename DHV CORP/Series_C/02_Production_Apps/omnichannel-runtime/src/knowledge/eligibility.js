'use strict';

/**
 * Evaluates whether a knowledge source is eligible based on lifecycle status,
 * temporal boundaries (effective_from <= at < expires_at), and audience permissions.
 *
 * @param {object} source - Knowledge source object
 * @param {object} [options={}]
 * @param {Date | string | number} [options.at] - Evaluation timestamp
 * @param {string} [options.audience='PUBLIC'] - Query audience
 * @returns {boolean}
 */
function isSourceEligible(source, { at, audience = 'PUBLIC' } = {}) {
  if (!source || typeof source !== 'object') {
    return false;
  }

  // 1. Status check: must be strictly ACTIVE
  if (source.status !== 'ACTIVE') {
    return false;
  }

  // 2. Lifecycle date evaluation
  const queryDate = at ? (at instanceof Date ? at : new Date(at)) : new Date();
  const queryTime = queryDate.getTime();

  if (Number.isNaN(queryTime)) {
    return false;
  }

  if (source.effective_from) {
    const effectiveTime = new Date(source.effective_from).getTime();
    if (!Number.isNaN(effectiveTime) && effectiveTime > queryTime) {
      return false;
    }
  }

  if (source.expires_at !== null && source.expires_at !== undefined) {
    const expiresTime = new Date(source.expires_at).getTime();
    if (!Number.isNaN(expiresTime) && expiresTime <= queryTime) {
      return false;
    }
  }

  // 3. Audience permissions
  const targetAudience = audience || 'PUBLIC';
  if (source.permissions && Array.isArray(source.permissions.audiences)) {
    if (!source.permissions.audiences.includes(targetAudience)) {
      return false;
    }
  } else if (Array.isArray(source.audiences)) {
    if (!source.audiences.includes(targetAudience)) {
      return false;
    }
  } else if (typeof source.audience === 'string') {
    if (source.audience !== targetAudience && source.audience !== 'PUBLIC') {
      return false;
    }
  }

  return true;
}

/**
 * Filters items by eligibility and ranks them primarily by priority descending,
 * and secondarily by score descending.
 *
 * @param {Array<object>} items - Array of sources or chunks
 * @param {object} [options={}]
 * @param {Date | string | number} [options.at] - Evaluation timestamp
 * @param {string} [options.audience='PUBLIC'] - Query audience
 * @param {Function} [options.queryScoreFn] - Scoring accessor (item) => number
 * @param {Function} [options.getSourceFn] - Source accessor (item) => source
 * @returns {Array<object>} Filtered and ranked items
 */
function filterAndRankEligible(
  items,
  { at, audience = 'PUBLIC', queryScoreFn, getSourceFn } = {}
) {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }

  const eligibleEntries = [];

  for (const item of items) {
    if (!item) continue;

    let source = item;
    if (typeof getSourceFn === 'function') {
      source = getSourceFn(item);
    } else if (item.source && typeof item.source === 'object') {
      source = item.source;
    }

    if (!isSourceEligible(source, { at, audience })) {
      continue;
    }

    const priority =
      item.priority !== undefined
        ? item.priority
        : source && source.priority !== undefined
          ? source.priority
          : 0;

    const score =
      typeof queryScoreFn === 'function'
        ? queryScoreFn(item)
        : item.score !== undefined
          ? item.score
          : 0;

    eligibleEntries.push({
      item,
      priority,
      score
    });
  }

  eligibleEntries.sort((a, b) => {
    if (b.priority !== a.priority) {
      return b.priority - a.priority;
    }
    return b.score - a.score;
  });

  return eligibleEntries.map((e) => e.item);
}

module.exports = {
  isSourceEligible,
  filterAndRankEligible
};
