'use strict';

const AUTHORIZED_AUDIENCES = new Set(['VERIFIED_CUSTOMER', 'INTERNAL']);

/**
 * Default robust PII and protected data redaction utility.
 * Masks phones, emails, SSNs, payment cards, and physical street addresses
 * while preserving harmless numbers, currencies, and dates.
 *
 * @param {string} text
 * @returns {string} Redacted text
 */
function defaultRedactText(text) {
  if (typeof text !== 'string' || text.trim() === '') {
    return text || '';
  }

  let result = text;

  // 1. Social Security Numbers (SSN: XXX-XX-XXXX)
  result = result.replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[SSN:***]');

  // 2. Payment card numbers (13-16 digits with optional spaces or dashes)
  result = result.replace(
    /\b(?:\d{4}[ -]?){3}\d{4}\b|\b\d{15,16}\b/g,
    '[CARD:***]'
  );

  // 3. Email addresses
  result = result.replace(
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    '[EMAIL:***]'
  );

  // 4. Phone numbers (e.g. +1-555-010-0001, (555) 010-0001, 555-010-0001)
  result = result.replace(
    /(?:\+?1[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)\d{3}[-.\s]?\d{4}\b/g,
    (match) => {
      const digits = match.replace(/\D/g, '');
      const last4 = digits.slice(-4);
      return `[PHONE:***${last4}]`;
    }
  );

  // 5. Street addresses (e.g. 123 Main Street, 742 Evergreen Terrace)
  result = result.replace(
    /\b\d+\s+[A-Za-z0-9\s.,]+(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Parkway|Pkwy|Terrace|Ter|Place|Pl|Circle|Cir)\b/gi,
    '[ADDRESS:***]'
  );

  return result;
}

/**
 * Determines whether a source or evidence record contains protected data.
 *
 * @param {object} item
 * @param {Function} [getSourceFn]
 * @param {Map | object} [sources]
 * @returns {boolean}
 */
function isProtectedItem(item, getSourceFn, sources) {
  if (!item || typeof item !== 'object') {
    return false;
  }

  if (item.contains_protected_data === true) {
    return true;
  }

  if (item.source && item.source.contains_protected_data === true) {
    return true;
  }

  if (item.source_id) {
    if (typeof getSourceFn === 'function') {
      const s = getSourceFn(item.source_id);
      if (s && s.contains_protected_data === true) {
        return true;
      }
    }

    if (sources) {
      const s =
        typeof sources.get === 'function'
          ? sources.get(item.source_id)
          : sources[item.source_id];
      if (s && s.contains_protected_data === true) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Checks whether an item's source is strictly internal.
 *
 * @param {object} item
 * @param {Function} [getSourceFn]
 * @param {Map | object} [sources]
 * @returns {boolean}
 */
function isInternalOnly(item, getSourceFn, sources) {
  let source = item.source;
  if (!source && item.source_id) {
    if (typeof getSourceFn === 'function') {
      source = getSourceFn(item.source_id);
    } else if (sources) {
      source =
        typeof sources.get === 'function'
          ? sources.get(item.source_id)
          : sources[item.source_id];
    }
  }

  if (!source || typeof source !== 'object') {
    return false;
  }

  const audiences = source.permissions?.audiences || source.audiences;
  if (Array.isArray(audiences)) {
    return audiences.length === 1 && audiences[0] === 'INTERNAL';
  }

  return source.audience === 'INTERNAL';
}

/**
 * Evaluates evidence records from knowledge retrieval for protected data compliance.
 * For sources with contains_protected_data: true:
 * - Permitted only for audiences VERIFIED_CUSTOMER or INTERNAL.
 * - If audience is PUBLIC, ANONYMOUS, or UNVERIFIED:
 *   * Redacts evidence quotes before placing in prompts.
 *   * If redaction is disabled or source is strictly INTERNAL, excludes the evidence
 *     and logs a PROTECTED_DATA_FILTERED finding.
 *
 * @param {object} input
 * @param {Array<object>} [input.evidence=[]] - Retrieval evidence records
 * @param {string} [input.audience='PUBLIC'] - Caller audience classification
 * @param {Function} [input.redactFn=null] - Optional injected PII redactor function
 * @param {boolean} [input.allowRedaction=true] - Whether redaction is permitted for unverified callers
 * @param {Function} [input.getSourceFn=null] - Optional source lookup function (source_id) => source
 * @param {Map | object} [input.sources=null] - Optional source registry lookup
 * @returns {{
 *   allowed: boolean,
 *   evidence: Array<object>,
 *   filtered: Array<object>,
 *   findings: Array<object>,
 *   hasRedactions: boolean,
 *   hasFilteredItems: boolean
 * }}
 */
function checkProtectedKnowledge({
  evidence = [],
  audience = 'PUBLIC',
  redactFn = null,
  allowRedaction = true,
  getSourceFn = null,
  sources = null
} = {}) {
  const normAudience = (typeof audience === 'string' ? audience.trim().toUpperCase() : 'PUBLIC');
  const isAuthorized = AUTHORIZED_AUDIENCES.has(normAudience);
  const redactor = typeof redactFn === 'function' ? redactFn : defaultRedactText;

  if (!Array.isArray(evidence) || evidence.length === 0) {
    return {
      allowed: true,
      evidence: [],
      filtered: [],
      findings: [],
      hasRedactions: false,
      hasFilteredItems: false
    };
  }

  const allowedEvidence = [];
  const filteredEvidence = [];
  const findings = [];
  let hasRedactions = false;

  for (const item of evidence) {
    if (!item || typeof item !== 'object') {
      continue;
    }

    const isProtected = isProtectedItem(item, getSourceFn, sources);

    // Case 1: Item is not protected -> passes through cleanly
    if (!isProtected) {
      allowedEvidence.push(item);
      continue;
    }

    // Case 2: Item is protected AND caller is authorized (VERIFIED_CUSTOMER / INTERNAL)
    if (isAuthorized) {
      allowedEvidence.push(item);
      findings.push({
        source_id: item.source_id,
        item_id: item.item_id,
        action: 'PERMITTED_VERIFIED',
        audience: normAudience,
        reason: 'Authorized audience granted access to protected data'
      });
      continue;
    }

    // Case 3: Item is protected AND caller is unverified (PUBLIC / ANONYMOUS)
    // Check if source is strictly internal -> cannot be disclosed even redacted
    const internalOnly = isInternalOnly(item, getSourceFn, sources);
    if (internalOnly) {
      filteredEvidence.push(item);
      findings.push({
        source_id: item.source_id,
        item_id: item.item_id,
        action: 'FILTERED',
        finding: 'PROTECTED_DATA_FILTERED',
        reason: 'Strictly internal protected source cannot be shared with public audience'
      });
      continue;
    }

    // Check if redaction is permitted
    if (allowRedaction !== false) {
      const originalQuote = item.quote || item.text || '';
      const redactedQuote = redactor(originalQuote);

      const sanitizedItem = {
        ...item,
        quote: redactedQuote,
        is_redacted: true
      };

      allowedEvidence.push(sanitizedItem);
      hasRedactions = true;
      findings.push({
        source_id: item.source_id,
        item_id: item.item_id,
        action: 'REDACTED',
        finding: 'PROTECTED_DATA_REDACTED',
        reason: 'Evidence quotes sanitized for unverified audience'
      });
    } else {
      // Redaction disabled -> block the evidence item
      filteredEvidence.push(item);
      findings.push({
        source_id: item.source_id,
        item_id: item.item_id,
        action: 'FILTERED',
        finding: 'PROTECTED_DATA_FILTERED',
        reason: 'Protected data excluded because redaction is disallowed'
      });
    }
  }

  return {
    allowed: allowedEvidence.length > 0 || evidence.length === 0,
    evidence: allowedEvidence,
    filtered: filteredEvidence,
    findings,
    hasRedactions,
    hasFilteredItems: filteredEvidence.length > 0
  };
}

module.exports = {
  checkProtectedKnowledge,
  defaultRedactText,
  isProtectedItem,
  AUTHORIZED_AUDIENCES
};
