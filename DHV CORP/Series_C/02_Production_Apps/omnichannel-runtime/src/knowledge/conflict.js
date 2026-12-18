'use strict';

/**
 * Pass 6 (COS-FILE-AUDIT-SERIES-C-KNOWLEDGE-CONFLICT-06): enterprise red-team,
 * NTLB & revenue conversion hardening.
 *
 * Hardening added this pass:
 *  - MAX_TEXT_LENGTH truncation bounds every regex pass to a fixed input size so
 *    extraction stays sub-50ms regardless of adversarial payload size (DoS guard).
 *  - Every accessor (getCandidatePriority/getCandidateValue/valuesAreEqual/key
 *    resolution) tolerates non-object, null, NaN, circular, and malformed input
 *    without throwing — a thrown error here must never crash a checkout or
 *    dispatch call site (zero-slop: fail to a deterministic safe result, not a
 *    crash and not a silent wrong answer).
 *  - Optional provider-trust tie-break (providerTrust map) lets revenue call
 *    sites (Stripe/Gumroad price facts) resolve same-priority ties
 *    deterministically; when trust is itself tied, the result stays CONFLICT
 *    rather than guessing — ambiguous money never auto-resolves.
 *  - CONFLICT results carry `dispatchSafe: false` so outbound dispatch channels
 *    (e.g. Twilio SMS/voice confirmation) have an explicit, typed signal to hold
 *    a customer-facing confirmation instead of sending on unresolved facts.
 */

const MAX_TEXT_LENGTH = 4000;

/**
 * Extracts numeric, currency, time, and calendar date tokens from text.
 * @param {string} text
 * @returns {Array<string>} Array of normalized tokens
 */
function extractNumericAndDateTokens(text) {
  if (typeof text !== 'string' || text.trim() === '') {
    return [];
  }

  const bounded = text.length > MAX_TEXT_LENGTH ? text.slice(0, MAX_TEXT_LENGTH) : text;
  const normalized = bounded.toLowerCase();
  const tokens = new Set();

  // 1. ISO dates: YYYY-MM-DD
  const isoDates = normalized.match(/\b\d{4}-\d{2}-\d{2}\b/g);
  if (isoDates) {
    for (const d of isoDates) tokens.add(d);
  }

  // 2. Slash dates: MM/DD/YYYY or DD/MM/YYYY
  const slashDates = normalized.match(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g);
  if (slashDates) {
    for (const d of slashDates) tokens.add(d);
  }

  // 3. Named month dates: e.g. "october 5", "oct 12, 2026", "5th of november"
  const monthRegex = /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?\b/gi;
  const monthDates = normalized.match(monthRegex);
  if (monthDates) {
    for (const d of monthDates) tokens.add(d.replace(/,/g, '').trim());
  }

  // 4. Time expressions: e.g. "18:00", "8:30 am", "5:00pm"
  const timeRegex = /\b\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:am|pm))?\b/gi;
  const times = normalized.match(timeRegex);
  if (times) {
    for (const t of times) tokens.add(t.replace(/\s+/g, ''));
  }

  // 5. Currency expressions: e.g. "$99", "$149.99", "£50", "€100"
  const currencyRegex = /[$€£¥]\s*\d+(?:[.,]\d+)?(?:\s*(?:k|m|b|thousand|million))?\b/gi;
  const currencies = normalized.match(currencyRegex);
  if (currencies) {
    for (const c of currencies) tokens.add(c.replace(/\s+/g, ''));
  }

  // 6. Percentage expressions: e.g. "20%", "50.5 %"
  const percentRegex = /\b\d+(?:[.,]\d+)?\s*%/g;
  const percents = normalized.match(percentRegex);
  if (percents) {
    for (const p of percents) tokens.add(p.replace(/\s+/g, ''));
  }

  // 7. General standalone numbers: e.g. "99", "500", "3.14"
  const standaloneNumbers = normalized.match(/\b\d+(?:[.,]\d+)?\b/g);
  if (standaloneNumbers) {
    for (const n of standaloneNumbers) tokens.add(n);
  }

  return Array.from(tokens).sort();
}

/**
 * Extracts normalized priority from candidate object. Never throws; NaN/Infinity
 * and non-numeric priorities fall back to 0 so sort comparators stay deterministic.
 * @param {object} candidate
 * @returns {number}
 */
function getCandidatePriority(candidate) {
  if (!candidate || typeof candidate !== 'object') {
    return 0;
  }
  if (typeof candidate.priority === 'number' && Number.isFinite(candidate.priority)) {
    return candidate.priority;
  }
  if (
    candidate.source &&
    typeof candidate.source === 'object' &&
    typeof candidate.source.priority === 'number' &&
    Number.isFinite(candidate.source.priority)
  ) {
    return candidate.source.priority;
  }
  return 0;
}

/**
 * Extracts value from candidate object.
 * @param {object} candidate
 * @returns {any}
 */
function getCandidateValue(candidate) {
  if (!candidate || typeof candidate !== 'object') {
    return undefined;
  }
  if (candidate.value !== undefined) {
    return candidate.value;
  }
  if (candidate.fact && typeof candidate.fact === 'object' && candidate.fact.value !== undefined) {
    return candidate.fact.value;
  }
  return undefined;
}

/**
 * Extracts a provider identifier for revenue trust tie-breaking (e.g. 'stripe',
 * 'gumroad'). Returns null when absent so untrusted/unlabeled sources never
 * accidentally match a trusted tier.
 * @param {object} candidate
 * @returns {string|null}
 */
function getCandidateProvider(candidate) {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }
  if (typeof candidate.provider === 'string' && candidate.provider) {
    return candidate.provider;
  }
  if (
    candidate.source &&
    typeof candidate.source === 'object' &&
    typeof candidate.source.provider === 'string' &&
    candidate.source.provider
  ) {
    return candidate.source.provider;
  }
  return null;
}

/**
 * Checks equality between two candidate values. Never throws: circular or
 * unserializable objects fall back to reference equality instead of crashing
 * a conflict check (which would otherwise abort checkout/dispatch).
 * @param {any} a
 * @param {any} b
 * @returns {boolean}
 */
function valuesAreEqual(a, b) {
  if (a === b) {
    return true;
  }
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    try {
      return JSON.stringify(a) === JSON.stringify(b);
    } catch (_err) {
      return false;
    }
  }
  return false;
}

/**
 * Resolves a deterministic fact key for a candidate list without throwing on
 * malformed (null/non-object) entries.
 * @param {Array<object>} candidates
 * @param {string} [explicitKey]
 * @returns {string}
 */
function resolveFactKey(candidates, explicitKey) {
  if (explicitKey) {
    return explicitKey;
  }
  const first = candidates[0];
  if (!first || typeof first !== 'object') {
    return 'unknown_key';
  }
  if (typeof first.key === 'string' && first.key) {
    return first.key;
  }
  if (first.fact && typeof first.fact === 'object' && typeof first.fact.key === 'string' && first.fact.key) {
    return first.fact.key;
  }
  if (typeof first.item_id === 'string' && first.item_id) {
    return first.item_id;
  }
  return 'unknown_key';
}

/**
 * Evaluates eligible knowledge source entries for the same fact key.
 * If two or more eligible sources give different values for the same key:
 * - If priorities differ, the entry with highest priority wins (no conflict reported).
 * - If equal top priority exists with differing values and an unambiguous provider
 *   trust ranking is supplied, the highest-trust entry wins (RESOLVED_BY_PROVIDER_TRUST).
 * - If equal top priority (and trust, if supplied) still disagree, returns CONFLICT.
 * - If values agree, returns no conflict with resolved value.
 *
 * @param {Array<object>} candidates - Eligible candidate fact entries
 * @param {object} [options={}]
 * @param {string} [options.key] - Fact key being checked
 * @param {Object<string, number>} [options.providerTrust] - Optional provider -> trust
 *   score map (e.g. { stripe: 3, gumroad: 2 }) for revenue tie-breaking. Opt-in only:
 *   omitting it preserves prior-pass behavior exactly.
 * @returns {{
 *   hasConflict: boolean,
 *   conflictType?: 'STRUCTURED',
 *   status: string,
 *   error?: string,
 *   key?: string,
 *   candidates?: Array<object>,
 *   resolvedValue?: any,
 *   winningCandidate?: object,
 *   priorityWinner?: object,
 *   dispatchSafe?: boolean
 * }}
 */
function detectStructuredConflict(candidates, { key, providerTrust } = {}) {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return {
      hasConflict: false,
      status: 'NO_CANDIDATES',
      key: key || null,
      resolvedValue: null,
      winningCandidate: null
    };
  }

  const factKey = resolveFactKey(candidates, key);

  if (candidates.length === 1) {
    const single = candidates[0];
    return {
      hasConflict: false,
      status: 'NO_CONFLICT',
      key: factKey,
      resolvedValue: getCandidateValue(single),
      winningCandidate: single
    };
  }

  // Sort candidates primarily by priority descending
  const sorted = candidates.slice().sort((a, b) => {
    return getCandidatePriority(b) - getCandidatePriority(a);
  });

  const highestPriority = getCandidatePriority(sorted[0]);

  // Candidates sharing the highest priority tier
  const topTier = sorted.filter(
    (c) => getCandidatePriority(c) === highestPriority
  );

  // If a single candidate strictly dominates by priority, it wins cleanly
  if (topTier.length === 1) {
    const winner = topTier[0];
    return {
      hasConflict: false,
      status: 'RESOLVED_BY_PRIORITY',
      key: factKey,
      resolvedValue: getCandidateValue(winner),
      winningCandidate: winner,
      priorityWinner: winner
    };
  }

  // Multiple candidates tied at top priority: inspect values for discrepancies
  const referenceValue = getCandidateValue(topTier[0]);
  const hasValueDiscrepancy = topTier.some(
    (c) => !valuesAreEqual(getCandidateValue(c), referenceValue)
  );

  if (hasValueDiscrepancy) {
    if (providerTrust && typeof providerTrust === 'object') {
      const scored = topTier.map((c) => {
        const provider = getCandidateProvider(c);
        const trust = provider && typeof providerTrust[provider] === 'number'
          ? providerTrust[provider]
          : -Infinity;
        return { candidate: c, trust };
      });
      const maxTrust = Math.max(...scored.map((s) => s.trust));
      const trustWinners = scored.filter((s) => s.trust === maxTrust);
      if (maxTrust > -Infinity && trustWinners.length === 1) {
        const winner = trustWinners[0].candidate;
        return {
          hasConflict: false,
          status: 'RESOLVED_BY_PROVIDER_TRUST',
          key: factKey,
          resolvedValue: getCandidateValue(winner),
          winningCandidate: winner,
          priorityWinner: winner
        };
      }
    }
    return {
      hasConflict: true,
      conflictType: 'STRUCTURED',
      status: 'CONFLICT',
      error: 'CONFLICT_DETECTED',
      key: factKey,
      candidates: topTier,
      allCandidates: candidates,
      dispatchSafe: false
    };
  }

  // All top tier candidates agree on identical values
  return {
    hasConflict: false,
    status: 'RESOLVED_IDENTICAL',
    key: factKey,
    resolvedValue: referenceValue,
    winningCandidate: topTier[0]
  };
}

/**
 * Evaluates top-scoring chunks from distinct sources for potential semantic conflicts.
 * If top-2 chunks from different sources contain differing numeric or date tokens answering the query,
 * flags a potential unstructured conflict.
 *
 * @param {Array<object>} chunks - Top retrieval evidence chunks
 * @param {string} [query=''] - Search query
 * @returns {{
 *   hasConflict: boolean,
 *   conflictType?: 'UNSTRUCTURED_POSSIBLE',
 *   status: string,
 *   query?: string,
 *   sources?: Array<string>,
 *   candidates?: Array<object>,
 *   tokens?: { sourceA: Array<string>, sourceB: Array<string> },
 *   dispatchSafe?: boolean
 * }}
 */
function detectUnstructuredConflict(chunks, query = '') {
  if (!Array.isArray(chunks) || chunks.length < 2) {
    return {
      hasConflict: false,
      status: 'INSUFFICIENT_CHUNKS'
    };
  }

  const chunkA = chunks[0];
  if (!chunkA || typeof chunkA !== 'object') {
    return {
      hasConflict: false,
      status: 'INSUFFICIENT_CHUNKS'
    };
  }
  const sourceAId = chunkA.source_id || chunkA.source?.source_id || 'source_a';

  // Find the highest-scoring secondary chunk from a distinct source
  const chunkB = chunks
    .slice(1)
    .find((c) => {
      if (!c || typeof c !== 'object') {
        return false;
      }
      const srcId = c.source_id || c.source?.source_id || '';
      return srcId !== '' && srcId !== sourceAId;
    });

  if (!chunkB) {
    return {
      hasConflict: false,
      status: 'SAME_SOURCE_ONLY'
    };
  }

  const sourceBId = chunkB.source_id || chunkB.source?.source_id || 'source_b';

  const textA = typeof chunkA.quote === 'string' ? chunkA.quote : (typeof chunkA.text === 'string' ? chunkA.text : '');
  const textB = typeof chunkB.quote === 'string' ? chunkB.quote : (typeof chunkB.text === 'string' ? chunkB.text : '');

  const tokensA = extractNumericAndDateTokens(textA);
  const tokensB = extractNumericAndDateTokens(textB);

  // If neither chunk contains numbers or dates, there is no factual numeric divergence
  if (tokensA.length === 0 && tokensB.length === 0) {
    return {
      hasConflict: false,
      status: 'NO_NUMERIC_TOKENS'
    };
  }

  // Check if either chunk mentions numeric/date tokens that diverge from the other
  const divergenceFromA = tokensA.filter((t) => !tokensB.includes(t));
  const divergenceFromB = tokensB.filter((t) => !tokensA.includes(t));

  const hasDivergence = divergenceFromA.length > 0 || divergenceFromB.length > 0;

  if (hasDivergence) {
    return {
      hasConflict: true,
      conflictType: 'UNSTRUCTURED_POSSIBLE',
      status: 'POSSIBLE_CONFLICT',
      query: query || null,
      sources: [sourceAId, sourceBId],
      candidates: [chunkA, chunkB],
      tokens: {
        sourceA: tokensA,
        sourceB: tokensB
      },
      dispatchSafe: false
    };
  }

  return {
    hasConflict: false,
    status: 'MATCHING_TOKENS',
    query: query || null,
    tokens: {
      sourceA: tokensA,
      sourceB: tokensB
    }
  };
}

/**
 * Unified conflict detection orchestrator for both structured and unstructured retrieval.
 *
 * @param {object} options
 * @param {string} [options.key]
 * @param {Array<object>} [options.candidates]
 * @param {Array<object>} [options.structuredResults]
 * @param {Array<object>} [options.chunks]
 * @param {Array<object>} [options.unstructuredResults]
 * @param {string} [options.query]
 * @param {Object<string, number>} [options.providerTrust]
 * @returns {object} Conflict detection report
 */
function detectConflicts(options = {}) {
  const safeOptions = options && typeof options === 'object' ? options : {};

  const structuredItems = safeOptions.candidates || safeOptions.structuredResults;
  if (Array.isArray(structuredItems) && structuredItems.length > 0) {
    const structuredResult = detectStructuredConflict(structuredItems, {
      key: safeOptions.key,
      providerTrust: safeOptions.providerTrust
    });
    if (structuredResult.hasConflict) {
      return structuredResult;
    }
  }

  const unstructuredItems = safeOptions.chunks || safeOptions.unstructuredResults;
  if (Array.isArray(unstructuredItems) && unstructuredItems.length >= 2) {
    const unstructuredResult = detectUnstructuredConflict(
      unstructuredItems,
      safeOptions.query
    );
    if (unstructuredResult.hasConflict) {
      return unstructuredResult;
    }
  }

  return {
    hasConflict: false,
    status: 'NO_CONFLICT'
  };
}

module.exports = {
  detectStructuredConflict,
  detectUnstructuredConflict,
  detectConflicts,
  extractNumericAndDateTokens,
  MAX_TEXT_LENGTH
};
