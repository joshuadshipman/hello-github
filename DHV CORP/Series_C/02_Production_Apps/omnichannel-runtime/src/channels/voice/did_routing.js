'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

// Pass 6 red-team guardrail: reject adversarially oversized raw input before
// it ever reaches the digit-extraction regex, so a malicious caller-ID blob
// (e.g. a multi-KB string fuzzed into a SIP/Twilio "To" header) cannot be
// used to burn CPU or memory on every inbound call.
const MAX_RAW_PHONE_LENGTH = 64;

/**
 * Normalizes an E.164 phone number string.
 * Strips whitespace, hyphens, parentheses, and dots.
 * Ensures leading '+'.
 *
 * @param {string} raw - Raw phone number string
 * @returns {string} Normalized E.164 string, or empty string if invalid
 */
function normalizeE164(raw) {
  if (!raw || typeof raw !== 'string') return '';
  if (raw.length > MAX_RAW_PHONE_LENGTH) return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_RAW_PHONE_LENGTH) return '';
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  // A real E.164 number tops out at 15 digits; anything beyond that is
  // adversarial padding, not a routable number.
  if (digits.length > 15) return '';

  if (trimmed.startsWith('+')) {
    return '+' + digits;
  }
  // Standard 10-digit US number -> +1xxxxxxxxxx
  if (digits.length === 10) {
    return '+1' + digits;
  }
  // 11-digit US number starting with 1 -> +1xxxxxxxxxx
  if (digits.length === 11 && digits.startsWith('1')) {
    return '+' + digits;
  }
  return '+' + digits;
}

const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Rejects entries that attempt prototype-pollution via dangerous own/inherited
 * keys. Red-team hardening: a malicious DID-table JSON payload (loaded from
 * disk or an upstream admin API) must not be able to taint Object.prototype.
 *
 * @param {Object} entry
 * @returns {boolean}
 */
function hasDangerousKey(entry) {
  for (const key of Object.keys(entry)) {
    if (RESERVED_KEYS.has(key)) return true;
  }
  return false;
}

/**
 * Validates and normalizes an optional ordered list of failover agent ids
 * used for NTLB (Next-Tier Load Balancing) revenue-conversion resilience:
 * when the primary agent for a DID is unavailable, the call is handed to the
 * next agent in this list instead of being dropped.
 *
 * @param {*} raw
 * @param {Object} entry
 * @returns {Array<string>}
 */
function normalizeFallbackAgentIds(raw, entry) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'DID entry fallback_agent_ids must be an array',
      { entry }
    );
  }
  const seen = new Set();
  const out = [];
  for (const id of raw) {
    if (!id || typeof id !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'DID entry fallback_agent_ids must contain only non-empty strings',
        { entry }
      );
    }
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return Object.freeze(out);
}

/**
 * Creates an in-memory DID routing table.
 *
 * @param {Object} [options={}]
 * @param {Array<{did_e164: string, tenant_id: string, agent_id: string, workflow_id: string, locale: string, fallback_agent_ids?: string[], revenue_tier?: string}>} [options.entries=[]]
 * @param {string} [options.revenueFallbackAgentId] - Last-resort agent id used by routeWithFailover when every configured agent for a DID is excluded (e.g. all busy), so revenue-tagged calls (Stripe/Gumroad checkout-assist lines) are never silently dropped.
 * @returns {{ route: (toNumber: string) => Object|null, routeWithFailover: (toNumber: string, opts?: { excludeAgentIds?: string[] }) => Object|null, has: (toNumber: string) => boolean, list: () => Array<Object> }}
 */
function createDidRouter({ entries = [], revenueFallbackAgentId } = {}) {
  if (!Array.isArray(entries)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'entries must be an array',
      { entries }
    );
  }
  if (
    revenueFallbackAgentId !== undefined &&
    (typeof revenueFallbackAgentId !== 'string' || !revenueFallbackAgentId)
  ) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'revenueFallbackAgentId must be a non-empty string when provided',
      { revenueFallbackAgentId }
    );
  }

  const routesByDid = new Map();

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'DID entry must be an object',
        { entry }
      );
    }
    if (hasDangerousKey(entry)) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'DID entry contains a disallowed key',
        { entry }
      );
    }

    const { did_e164, tenant_id, agent_id, workflow_id, locale, fallback_agent_ids, revenue_tier } = entry;

    if (!did_e164 || typeof did_e164 !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'DID entry missing did_e164',
        { entry }
      );
    }
    if (!tenant_id || typeof tenant_id !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'DID entry missing tenant_id',
        { entry }
      );
    }
    if (!agent_id || typeof agent_id !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'DID entry missing agent_id',
        { entry }
      );
    }
    if (!workflow_id || typeof workflow_id !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'DID entry missing workflow_id',
        { entry }
      );
    }
    if (!locale || typeof locale !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'DID entry missing locale',
        { entry }
      );
    }
    if (revenue_tier !== undefined && typeof revenue_tier !== 'string') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'DID entry revenue_tier must be a string when provided',
        { entry }
      );
    }

    const normDid = normalizeE164(did_e164);
    if (!normDid) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Invalid E.164 phone number: ${did_e164}`,
        { did_e164 }
      );
    }

    if (routesByDid.has(normDid)) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Duplicate DID configured in DID table: ${did_e164} (${normDid})`,
        { did_e164, normDid }
      );
    }

    const normFallbacks = normalizeFallbackAgentIds(fallback_agent_ids, entry);

    const frozenEntry = Object.freeze({
      did_e164: normDid,
      tenant_id: String(tenant_id),
      agent_id: String(agent_id),
      workflow_id: String(workflow_id),
      locale: String(locale),
      fallback_agent_ids: normFallbacks,
      revenue_tier: revenue_tier !== undefined ? String(revenue_tier) : null
    });

    routesByDid.set(normDid, frozenEntry);
  }

  return Object.freeze({
    /**
     * Maps a called number to its configured tenant and agent route.
     * Returns strict null for any unknown or invalid number.
     *
     * @param {string} toNumber - Called phone number
     * @returns {Object|null} Frozen route entry or strict null
     */
    route(toNumber) {
      if (!toNumber || typeof toNumber !== 'string') {
        return null;
      }
      const normTo = normalizeE164(toNumber);
      if (!normTo) {
        return null;
      }
      const match = routesByDid.get(normTo);
      return match || null;
    },

    /**
     * Revenue-conversion-aware routing: resolves the primary agent for a
     * called number, but skips any agent id present in excludeAgentIds
     * (e.g. agents currently at capacity) in favor of the entry's configured
     * fallback_agent_ids, and finally the router-level revenueFallbackAgentId.
     * This prevents inbound checkout/dispatch calls (Stripe/Gumroad/Twilio
     * revenue lines) from being dropped just because the primary agent is busy.
     *
     * @param {string} toNumber
     * @param {{ excludeAgentIds?: string[] }} [opts]
     * @returns {Object|null} Frozen route entry (possibly with a reassigned
     *   agent_id) or strict null if the number is unmapped
     */
    routeWithFailover(toNumber, opts = {}) {
      const excludeAgentIds = Array.isArray(opts && opts.excludeAgentIds)
        ? opts.excludeAgentIds
        : [];
      const excluded = new Set(excludeAgentIds.filter((id) => typeof id === 'string'));

      const match = this.route(toNumber);
      if (!match) return null;

      if (!excluded.has(match.agent_id)) {
        return match;
      }

      for (const candidate of match.fallback_agent_ids) {
        if (!excluded.has(candidate)) {
          return Object.freeze({ ...match, agent_id: candidate, failed_over: true });
        }
      }

      if (revenueFallbackAgentId && !excluded.has(revenueFallbackAgentId)) {
        return Object.freeze({ ...match, agent_id: revenueFallbackAgentId, failed_over: true });
      }

      return null;
    },

    /**
     * Checks if a called number is mapped in the routing table.
     *
     * @param {string} toNumber - Called phone number
     * @returns {boolean}
     */
    has(toNumber) {
      if (!toNumber || typeof toNumber !== 'string') {
        return false;
      }
      const normTo = normalizeE164(toNumber);
      return Boolean(normTo && routesByDid.has(normTo));
    },

    /**
     * Returns all registered route entries.
     *
     * @returns {Array<Object>}
     */
    list() {
      return Array.from(routesByDid.values());
    }
  });
}

/**
 * Loads a DID routing table from a JSON configuration file.
 *
 * @param {string} [filePath] - Path to JSON file (defaults to config/did_routes.example.json)
 * @returns {ReturnType<typeof createDidRouter>}
 */
function loadDidRouterFromFile(filePath) {
  const targetPath = filePath
    ? path.resolve(filePath)
    : path.resolve(__dirname, '../../../config/did_routes.example.json');

  if (!fs.existsSync(targetPath)) {
    throw new OmniError(
      ERROR_CODES.CONFIG_MISSING,
      `DID routes config file not found: ${targetPath}`,
      { targetPath }
    );
  }

  let content;
  try {
    content = fs.readFileSync(targetPath, 'utf8');
  } catch (err) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Failed to read DID routes file: ${err.message}`,
      { targetPath, originalError: err.message }
    );
  }

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch (err) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Invalid JSON in DID routes file: ${err.message}`,
      { targetPath, originalError: err.message }
    );
  }

  const entries = Array.isArray(parsed) ? parsed : (parsed && parsed.entries);
  if (!entries || !Array.isArray(entries)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'DID routes file must contain an entries array or be an array',
      { targetPath, parsed }
    );
  }

  const revenueFallbackAgentId = (!Array.isArray(parsed) && parsed && typeof parsed.revenueFallbackAgentId === 'string')
    ? parsed.revenueFallbackAgentId
    : undefined;

  return createDidRouter({ entries, revenueFallbackAgentId });
}

module.exports = {
  createDidRouter,
  loadDidRouterFromFile,
  normalizeE164,
  MAX_RAW_PHONE_LENGTH
};
