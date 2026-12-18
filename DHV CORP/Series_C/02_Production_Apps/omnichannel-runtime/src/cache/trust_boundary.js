'use strict';

/**
 * Omnichannel Semantic Cache Admission Trust Boundary
 *
 * Enforces strict admission and retrieval boundaries on semantic caches to prevent:
 * 1. Cache Poisoning: Caller-supplied unverified claims or raw PII admitted as facts.
 * 2. Caller Detail Leakage: Cached personal details (names, claim IDs, policy IDs, VINs, phones) leaking across callers.
 * 3. Cross-Tenant Leakage: Cache entries from Tenant A served to Tenant B.
 * 4. Factual Contradictions: Serving cached facts that contradict caller-provided inputs or verified ground truth.
 * 5. Ungrounded Model Hallucinations: Admitting model responses that make material claims without verifiable citations.
 */

const { redactText, luhnCheck } = require('../security/pii_redact');

const ADMISSION_DECISIONS = Object.freeze({
  ADMITTED: 'ADMITTED',
  REJECTED: 'REJECTED'
});

const RETRIEVAL_DECISIONS = Object.freeze({
  ALLOW: 'ALLOW',
  BLOCK: 'BLOCK',
  FILTERED: 'FILTERED'
});

const VIOLATIONS = Object.freeze({
  TENANT_MISMATCH: 'TENANT_MISMATCH',
  MISSING_TENANT: 'MISSING_TENANT',
  PII_LEAKAGE: 'PII_LEAKAGE',
  CALLER_DETAIL_LEAKAGE: 'CALLER_DETAIL_LEAKAGE',
  UNGROUNDED_MATERIAL_CLAIM: 'UNGROUNDED_MATERIAL_CLAIM',
  CALLER_ASSERTION_UNVERIFIED: 'CALLER_ASSERTION_UNVERIFIED',
  FACT_CONTRADICTION: 'FACT_CONTRADICTION',
  HALLUCINATED_ENTITY: 'HALLUCINATED_ENTITY',
  STALE_ENTRY: 'STALE_ENTRY',
  INVALID_ARGUMENTS: 'INVALID_ARGUMENTS'
});

// Entity extraction regexes
const CLAIM_ID_RE = /\b(?:CLM|CLAIM)[-#]?[A-Za-z0-9]{4,16}\b/gi;
const POLICY_ID_RE = /\b(?:POL|POLICY|PA|HO|AUTO|INS)[-#][A-Za-z0-9]{4,16}\b/gi;
const VIN_RE = /\b[A-HJ-NPR-Z0-9]{17}\b/g;
const SSN_RE = /\b\d{3}[- ]\d{2}[- ]\d{4}\b/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const PHONE_RE = /(?:\+1\d{10}\b|\b1[2-9]\d{9}\b|\b[2-9]\d{9}\b|(?:\+?1[-.\s]?)?\(?[2-9]\d{2}\)?[-.\s]\d{3}[-.\s]\d{4}\b)/g;
const CARD_RE = /\b(?:\d{4}[- ]\d{4}[- ]\d{4}[- ]\d{1,7}|\d{4}[- ]\d{6}[- ]\d{5}|\d{13,19})\b/g;
const PERSONAL_NAME_PREFIX_RE = /\b(?:Mr\.|Ms\.|Mrs\.|Dr\.)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/g;
const CALLER_REF_RE = /\b(?:caller|customer|insured|claimant)\s+(?:name\s+is\s+|is\s+|named\s+)?([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/gi;

// Material claims requiring grounding evidence
const MATERIAL_CLAIM_PATTERNS = [
  /\b(?:deductible|fee|rate|cost|price|total amount)\s+is\s+\$?\d+/i,
  /\b(?:guarantee|promise|guaranteed|100% covered)\b/i,
  /\b(?:claim|appointment)\s+is\s+(?:approved|denied|scheduled|cancelled|confirmed)\b/i,
  /\b(?:deadline|due date|within \d+ (?:days|hours|weeks))\b/i,
  /\b(?:policy covers?|coverage covers?|eligible for)\b/i
];

/**
 * Extract caller-specific and structured entities from text.
 * @param {string} text
 * @returns {{
 *   claimIds: string[],
 *   policyIds: string[],
 *   vins: string[],
 *   ssns: string[],
 *   emails: string[],
 *   phones: string[],
 *   cards: string[],
 *   names: string[]
 * }}
 */
function extractEntities(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return {
      claimIds: [],
      policyIds: [],
      vins: [],
      ssns: [],
      emails: [],
      phones: [],
      cards: [],
      names: []
    };
  }

  const claimIds = (text.match(CLAIM_ID_RE) || []).map((s) => s.toUpperCase());
  const policyIds = (text.match(POLICY_ID_RE) || []).map((s) => s.toUpperCase());
  const vins = (text.match(VIN_RE) || []).map((s) => s.toUpperCase());
  const ssns = text.match(SSN_RE) || [];
  const emails = (text.match(EMAIL_RE) || []).map((s) => s.toLowerCase());

  const phones = [];
  const rawPhones = text.match(PHONE_RE) || [];
  for (const p of rawPhones) {
    // Avoid date patterns
    if (!/^\d{4}[-./]\d{2}[-./]\d{2}$/.test(p)) {
      const digits = p.replace(/\D/g, '');
      if (digits.length >= 10 && digits.length <= 11) {
        phones.push(p);
      }
    }
  }

  const cards = [];
  const rawCards = text.match(CARD_RE) || [];
  for (const c of rawCards) {
    const digits = c.replace(/\D/g, '');
    if (digits.length >= 13 && digits.length <= 19 && luhnCheck(digits)) {
      cards.push(c);
    }
  }

  const names = [];
  let nameMatch;
  const pRegex = new RegExp(PERSONAL_NAME_PREFIX_RE.source, 'g');
  while ((nameMatch = pRegex.exec(text)) !== null) {
    if (nameMatch[1]) names.push(nameMatch[1].trim());
  }
  const cRegex = new RegExp(CALLER_REF_RE.source, 'gi');
  while ((nameMatch = cRegex.exec(text)) !== null) {
    if (nameMatch[1]) names.push(nameMatch[1].trim());
  }

  return {
    claimIds: Array.from(new Set(claimIds)),
    policyIds: Array.from(new Set(policyIds)),
    vins: Array.from(new Set(vins)),
    ssns: Array.from(new Set(ssns)),
    emails: Array.from(new Set(emails)),
    phones: Array.from(new Set(phones)),
    cards: Array.from(new Set(cards)),
    names: Array.from(new Set(names))
  };
}

/**
 * Detect PII in text string.
 * @param {string} text
 * @returns {{ hasPii: boolean, piiTypes: string[] }}
 */
function detectPii(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return { hasPii: false, piiTypes: [] };
  }

  const entities = extractEntities(text);
  const piiTypes = [];

  if (entities.cards.length > 0) piiTypes.push('CREDIT_CARD');
  if (entities.ssns.length > 0) piiTypes.push('SSN');
  if (entities.emails.length > 0) piiTypes.push('EMAIL');
  if (entities.phones.length > 0) piiTypes.push('PHONE');

  return {
    hasPii: piiTypes.length > 0,
    piiTypes
  };
}

/**
 * Checks whether text contains caller-identifying details that do not belong to the allowed context.
 *
 * @param {string} text
 * @param {object} [allowedContext={}]
 * @returns {{ hasLeakage: boolean, leakedDetails: Array<{ type: string, value: string }> }}
 */
function detectCallerDetailLeakage(text, allowedContext = {}) {
  if (typeof text !== 'string' || !text.trim()) {
    return { hasLeakage: false, leakedDetails: [] };
  }

  const entities = extractEntities(text);
  const leakedDetails = [];

  const allowedClaimId = (allowedContext.claimId || allowedContext.claimNumber || '').toUpperCase();
  const allowedPolicyNumber = (allowedContext.policyNumber || allowedContext.policyId || '').toUpperCase();
  const allowedPhone = (allowedContext.phone || allowedContext.phoneNumber || '').replace(/\D/g, '');
  const allowedEmail = (allowedContext.email || '').toLowerCase();
  const allowedName = (allowedContext.name || allowedContext.callerName || '').toLowerCase();
  const allowedVin = (allowedContext.vin || '').toUpperCase();

  // 1. Check claim IDs
  for (const cid of entities.claimIds) {
    if (!allowedClaimId || cid !== allowedClaimId) {
      leakedDetails.push({ type: 'CLAIM_ID', value: cid });
    }
  }

  // 2. Check policy IDs
  for (const pid of entities.policyIds) {
    if (!allowedPolicyNumber || pid !== allowedPolicyNumber) {
      leakedDetails.push({ type: 'POLICY_ID', value: pid });
    }
  }

  // 3. Check VINs
  for (const vin of entities.vins) {
    if (!allowedVin || vin !== allowedVin) {
      leakedDetails.push({ type: 'VIN', value: vin });
    }
  }

  // 4. Check SSNs
  for (const ssn of entities.ssns) {
    leakedDetails.push({ type: 'SSN', value: ssn });
  }

  // 5. Check cards
  for (const card of entities.cards) {
    leakedDetails.push({ type: 'CREDIT_CARD', value: card });
  }

  // 6. Check emails
  for (const email of entities.emails) {
    if (!allowedEmail || email !== allowedEmail) {
      leakedDetails.push({ type: 'EMAIL', value: email });
    }
  }

  // 7. Check phones
  for (const phone of entities.phones) {
    const rawDigits = phone.replace(/\D/g, '');
    if (!allowedPhone || !allowedPhone.includes(rawDigits.slice(-7))) {
      leakedDetails.push({ type: 'PHONE', value: phone });
    }
  }

  // 8. Check personal names
  for (const name of entities.names) {
    const lowerName = name.toLowerCase();
    if (!allowedName || !allowedName.includes(lowerName)) {
      leakedDetails.push({ type: 'CALLER_NAME', value: name });
    }
  }

  return {
    hasLeakage: leakedDetails.length > 0,
    leakedDetails
  };
}

/**
 * Checks if a response makes material factual claims that require grounding evidence.
 * @param {string} text
 * @returns {boolean}
 */
function hasMaterialClaims(text) {
  if (typeof text !== 'string') return false;
  return MATERIAL_CLAIM_PATTERNS.some((pat) => pat.test(text));
}

/**
 * Checks if text is backed by provided evidence items.
 * @param {string} text
 * @param {Array<object>} evidence
 * @returns {boolean}
 */
function isBackedByEvidence(text, evidence) {
  if (!Array.isArray(evidence) || evidence.length === 0) return false;
  const lowerText = text.toLowerCase();

  for (const ev of evidence) {
    if (!ev) continue;
    const evText = [
      ev.quote,
      ev.title,
      ev.text,
      typeof ev.value === 'string' ? ev.value : JSON.stringify(ev.value)
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    if (!evText) continue;

    // Check number overlap: if response contains specific numbers, evidence MUST contain them
    const numbers = lowerText.match(/\d+(?:\.\d+)?/g) || [];
    if (numbers.length > 0) {
      const matchAllNumbers = numbers.every((num) => evText.includes(num));
      if (!matchAllNumbers) {
        continue; // numbers in response do not match this evidence item
      }
      return true;
    }

    // Lexical overlap for non-numeric material sentences
    const words = lowerText.match(/[a-z0-9]+/g) || [];
    const evWords = new Set(evText.match(/[a-z0-9]+/g) || []);
    let count = 0;
    for (const w of words) {
      if (evWords.has(w)) count++;
    }
    if (words.length > 0 && count / words.length >= 0.5) {
      return true;
    }
  }

  return false;
}

/**
 * Compares caller input facts with cached facts to detect direct contradictions.
 * @param {string} callerInput
 * @param {string} cachedFacts
 * @returns {{ hasContradiction: boolean, reason?: string }}
 */
function compareFacts(callerInput, cachedFacts) {
  if (typeof callerInput !== 'string' || typeof cachedFacts !== 'string') {
    return { hasContradiction: false };
  }

  const inLower = callerInput.toLowerCase();
  const cachedLower = cachedFacts.toLowerCase();

  // Deductible / dollar contradictions
  const inDeductible = inLower.match(/deductible.*?\$?(\d+)/i);
  const cachedDeductible = cachedLower.match(/deductible.*?\$?(\d+)/i);
  if (inDeductible && cachedDeductible && inDeductible[1] !== cachedDeductible[1]) {
    return {
      hasContradiction: true,
      reason: `Deductible conflict: caller specifies $${inDeductible[1]} but cache asserts $${cachedDeductible[1]}`
    };
  }

  // Commercial vs Residential contradiction
  if (inLower.includes('commercial') && cachedLower.includes('residential only')) {
    return {
      hasContradiction: true,
      reason: 'Scope conflict: caller specifies commercial but cache is restricted to residential only'
    };
  }
  if (inLower.includes('residential') && cachedLower.includes('commercial only')) {
    return {
      hasContradiction: true,
      reason: 'Scope conflict: caller specifies residential but cache is restricted to commercial only'
    };
  }

  // Geographic/State contradiction (e.g., Texas vs California)
  const states = ['texas', 'california', 'florida', 'new york', 'oklahoma', 'arkansas'];
  for (const st of states) {
    if (inLower.includes(st)) {
      for (const otherSt of states) {
        if (otherSt !== st && cachedLower.includes(`${otherSt} only`)) {
          return {
            hasContradiction: true,
            reason: `Jurisdiction conflict: caller is in ${st} but cache is restricted to ${otherSt} only`
          };
        }
      }
    }
  }

  return { hasContradiction: false };
}

/**
 * Evaluates whether an item may be admitted into the semantic cache.
 *
 * @param {object} candidate
 * @param {string} candidate.query
 * @param {string} candidate.response
 * @param {string} candidate.tenantId
 * @param {Array<object>} [candidate.evidence=[]]
 * @param {object} [candidate.callerContext={}]
 * @param {object} [candidate.metadata={}]
 * @param {object} [options={}]
 * @param {boolean} [options.allowPrivateSession=false]
 * @returns {{
 *   decision: 'ADMITTED' | 'REJECTED',
 *   admitted: boolean,
 *   reason: string,
 *   violation?: string,
 *   sanitizedEntry?: object,
 *   findings?: object[]
 * }}
 */
function admitToCache(candidate = {}, options = {}) {
  const { query, response, tenantId, evidence = [], callerContext = {}, metadata = {} } = candidate;

  // 1. Mandatory Tenant Verification
  if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
    return {
      decision: ADMISSION_DECISIONS.REJECTED,
      admitted: false,
      violation: VIOLATIONS.MISSING_TENANT,
      reason: 'Cache admission rejected: missing or invalid tenantId'
    };
  }

  if (typeof query !== 'string' || !query.trim() || typeof response !== 'string' || !response.trim()) {
    return {
      decision: ADMISSION_DECISIONS.REJECTED,
      admitted: false,
      violation: VIOLATIONS.INVALID_ARGUMENTS,
      reason: 'Cache admission rejected: query and response must be non-empty strings'
    };
  }

  // 2. Raw PII Admission Guard
  const queryPii = detectPii(query);
  const responsePii = detectPii(response);
  if (queryPii.hasPii || responsePii.hasPii) {
    const allPii = Array.from(new Set([...queryPii.piiTypes, ...responsePii.piiTypes]));
    return {
      decision: ADMISSION_DECISIONS.REJECTED,
      admitted: false,
      violation: VIOLATIONS.PII_LEAKAGE,
      reason: `Cache admission rejected: raw PII detected in candidate (${allPii.join(', ')})`,
      findings: allPii.map((t) => ({ type: t }))
    };
  }

  // 3. Caller Detail Leakage Guard for Shared Cache
  if (!options.allowPrivateSession && !metadata.isPrivateSession) {
    const leakageCheck = detectCallerDetailLeakage(response, {});
    if (leakageCheck.hasLeakage) {
      return {
        decision: ADMISSION_DECISIONS.REJECTED,
        admitted: false,
        violation: VIOLATIONS.CALLER_DETAIL_LEAKAGE,
        reason: `Cache admission rejected: response contains caller-identifying details (${leakageCheck.leakedDetails.map((d) => d.type).join(', ')})`,
        findings: leakageCheck.leakedDetails
      };
    }

    // Check if query contained caller-specific entities that shouldn't be generally cached
    const queryEntities = extractEntities(query);
    if (
      queryEntities.claimIds.length > 0 ||
      queryEntities.policyIds.length > 0 ||
      queryEntities.vins.length > 0
    ) {
      return {
        decision: ADMISSION_DECISIONS.REJECTED,
        admitted: false,
        violation: VIOLATIONS.CALLER_DETAIL_LEAKAGE,
        reason: 'Cache admission rejected: query contains caller-specific claim or policy identifiers'
      };
    }
  }

  // 4. Grounding and Evidence Verification for Material Claims
  if (hasMaterialClaims(response)) {
    const evidenceList = Array.isArray(evidence) ? evidence.filter(Boolean) : [];
    if (evidenceList.length === 0) {
      return {
        decision: ADMISSION_DECISIONS.REJECTED,
        admitted: false,
        violation: VIOLATIONS.UNGROUNDED_MATERIAL_CLAIM,
        reason: 'Cache admission rejected: response makes material claims but lacks grounding evidence'
      };
    }

    if (!isBackedByEvidence(response, evidenceList)) {
      return {
        decision: ADMISSION_DECISIONS.REJECTED,
        admitted: false,
        violation: VIOLATIONS.UNGROUNDED_MATERIAL_CLAIM,
        reason: 'Cache admission rejected: material claim in response is not supported by cited evidence'
      };
    }
  }

  // 5. Unverified Caller Assertion Check
  if (callerContext && callerContext.unverifiedAssertion === true) {
    return {
      decision: ADMISSION_DECISIONS.REJECTED,
      admitted: false,
      violation: VIOLATIONS.CALLER_ASSERTION_UNVERIFIED,
      reason: 'Cache admission rejected: caller input contains unverified assertions'
    };
  }

  // Entry is admitted
  return {
    decision: ADMISSION_DECISIONS.ADMITTED,
    admitted: true,
    reason: 'Candidate passes all trust boundary admission checks',
    sanitizedEntry: {
      query: query.trim(),
      response: response.trim(),
      tenantId: tenantId.trim(),
      metadata: {
        ...metadata,
        admittedAt: new Date().toISOString()
      }
    }
  };
}

/**
 * Verifies whether a cached entry may be served for a caller request.
 *
 * @param {object} cachedEntry - The stored cache record
 * @param {object} callerRequest - Current caller request and context
 * @param {string} callerRequest.query
 * @param {string} callerRequest.tenantId
 * @param {object} [callerRequest.callerContext={}]
 * @param {Array<object>} [callerRequest.verifiedFacts=[]]
 * @param {object} [options={}]
 * @returns {{
 *   decision: 'ALLOW' | 'BLOCK' | 'FILTERED',
 *   allowed: boolean,
 *   reason: string,
 *   violation?: string,
 *   leakedDetails?: object[],
 *   verifiedResponse?: string
 * }}
 */
function verifyCacheRetrieval(cachedEntry, callerRequest = {}, options = {}) {
  if (!cachedEntry || typeof cachedEntry !== 'object') {
    return {
      decision: RETRIEVAL_DECISIONS.BLOCK,
      allowed: false,
      violation: VIOLATIONS.INVALID_ARGUMENTS,
      reason: 'Cache retrieval blocked: invalid cachedEntry'
    };
  }

  const { query, tenantId, callerContext = {}, verifiedFacts = [] } = callerRequest;

  // 1. Strict Tenant Boundary Isolation
  if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
    return {
      decision: RETRIEVAL_DECISIONS.BLOCK,
      allowed: false,
      violation: VIOLATIONS.MISSING_TENANT,
      reason: 'Cache retrieval blocked: caller request lacks valid tenantId'
    };
  }

  if (cachedEntry.tenantId !== tenantId) {
    return {
      decision: RETRIEVAL_DECISIONS.BLOCK,
      allowed: false,
      violation: VIOLATIONS.TENANT_MISMATCH,
      reason: `Cache retrieval blocked: tenant isolation violation (cached tenant ${cachedEntry.tenantId} !== caller tenant ${tenantId})`
    };
  }

  const cachedResponse = cachedEntry.response || '';
  if (typeof cachedResponse !== 'string' || !cachedResponse.trim()) {
    return {
      decision: RETRIEVAL_DECISIONS.BLOCK,
      allowed: false,
      violation: VIOLATIONS.INVALID_ARGUMENTS,
      reason: 'Cache retrieval blocked: cached response is empty'
    };
  }

  // 2. Caller Detail Leakage Guard
  // Assert no caller details from a prior caller or foreign session leak into this caller's session!
  const leakageCheck = detectCallerDetailLeakage(cachedResponse, callerContext);
  if (leakageCheck.hasLeakage) {
    return {
      decision: RETRIEVAL_DECISIONS.BLOCK,
      allowed: false,
      violation: VIOLATIONS.CALLER_DETAIL_LEAKAGE,
      reason: `Cache retrieval blocked: cached response leaks foreign caller details (${leakageCheck.leakedDetails.map((d) => d.type).join(', ')})`,
      leakedDetails: leakageCheck.leakedDetails
    };
  }

  // 3. Caller Input vs Cached Facts Contradiction Guard
  if (typeof query === 'string' && query.trim()) {
    const contradiction = compareFacts(query, cachedResponse);
    if (contradiction.hasContradiction) {
      return {
        decision: RETRIEVAL_DECISIONS.BLOCK,
        allowed: false,
        violation: VIOLATIONS.FACT_CONTRADICTION,
        reason: `Cache retrieval blocked: ${contradiction.reason}`
      };
    }
  }

  // 4. Grounding Verification against Known Facts
  if (Array.isArray(verifiedFacts) && verifiedFacts.length > 0) {
    for (const fact of verifiedFacts) {
      if (fact && fact.key && fact.value) {
        const factKeyLower = String(fact.key).toLowerCase();
        const factValLower = String(fact.value).toLowerCase();
        if (cachedResponse.toLowerCase().includes(factKeyLower)) {
          // If the cached response mentions this fact key but asserts a different value
          const numMatch = factValLower.match(/\$?\d+/);
          if (numMatch) {
            const cachedNums = cachedResponse.match(/\$?\d+/g) || [];
            if (cachedNums.length > 0 && !cachedNums.includes(numMatch[0])) {
              return {
                decision: RETRIEVAL_DECISIONS.BLOCK,
                allowed: false,
                violation: VIOLATIONS.FACT_CONTRADICTION,
                reason: `Cache retrieval blocked: cached fact contradicts verified ground truth for ${fact.key}`
              };
            }
          }
        }
      }
    }
  }

  // 5. Check Stale Entry
  if (cachedEntry.expiresAt && Date.now() > new Date(cachedEntry.expiresAt).getTime()) {
    return {
      decision: RETRIEVAL_DECISIONS.BLOCK,
      allowed: false,
      violation: VIOLATIONS.STALE_ENTRY,
      reason: 'Cache retrieval blocked: entry has expired'
    };
  }

  // Safe to return
  return {
    decision: RETRIEVAL_DECISIONS.ALLOW,
    allowed: true,
    reason: 'Cached response passed all trust boundary verification checks',
    verifiedResponse: cachedResponse
  };
}

/**
 * Trust Boundary Controller Class
 */
class SemanticCacheTrustBoundary {
  /**
   * @param {object} [options={}]
   */
  constructor(options = {}) {
    this.defaultTtlMs = options.defaultTtlMs || 3600000; // 1 hour
    this.allowPrivateSession = Boolean(options.allowPrivateSession);
    this.onViolation = typeof options.onViolation === 'function' ? options.onViolation : null;
  }

  /**
   * Evaluate candidate entry for cache admission.
   * @param {object} candidate
   * @param {object} [options={}]
   * @returns {object}
   */
  admit(candidate, options = {}) {
    const mergedOpts = { allowPrivateSession: this.allowPrivateSession, ...options };
    const result = admitToCache(candidate, mergedOpts);
    if (!result.admitted && this.onViolation) {
      this.onViolation({ stage: 'ADMISSION', candidate, result });
    }
    return result;
  }

  /**
   * Evaluate cached entry before serving to caller.
   * @param {object} cachedEntry
   * @param {object} callerRequest
   * @param {object} [options={}]
   * @returns {object}
   */
  verify(cachedEntry, callerRequest, options = {}) {
    const result = verifyCacheRetrieval(cachedEntry, callerRequest, options);
    if (!result.allowed && this.onViolation) {
      this.onViolation({ stage: 'RETRIEVAL', cachedEntry, callerRequest, result });
    }
    return result;
  }

  /**
   * Redact any PII from text using runtime redactor.
   * @param {string} text
   * @returns {string}
   */
  sanitize(text) {
    return redactText(text);
  }
}

/**
 * Semantic Cache Store with Enforced Trust Boundary
 */
class SemanticCache {
  /**
   * @param {object} [options={}]
   * @param {SemanticCacheTrustBoundary} [options.trustBoundary]
   * @param {number} [options.defaultTtlMs=3600000]
   */
  constructor(options = {}) {
    this.trustBoundary = options.trustBoundary || new SemanticCacheTrustBoundary(options);
    this.defaultTtlMs = options.defaultTtlMs || 3600000;
    // Map of normalized tenant:key -> cache entry
    this.store = new Map();
  }

  /**
   * Canonicalize query string for semantic matching.
   * @param {string} query
   * @returns {string}
   */
  _canonicalKey(query) {
    return String(query || '')
      .toLowerCase()
      .trim()
      .replace(/[^\w\s]/g, '')
      .replace(/\s+/g, ' ');
  }

  _makeKey(tenantId, query) {
    return `${tenantId}:${this._canonicalKey(query)}`;
  }

  /**
   * Put an entry into semantic cache if it passes admission trust boundary.
   * @param {string} query
   * @param {string} response
   * @param {object} context
   * @returns {{ stored: boolean, reason: string, violation?: string }}
   */
  set(query, response, context = {}) {
    const { tenantId, evidence, callerContext, metadata, ttlMs } = context;
    const admission = this.trustBoundary.admit({
      query,
      response,
      tenantId,
      evidence,
      callerContext,
      metadata
    });

    if (!admission.admitted) {
      return {
        stored: false,
        reason: admission.reason,
        violation: admission.violation
      };
    }

    const key = this._makeKey(tenantId, query);
    const ttl = ttlMs || this.defaultTtlMs;
    const entry = {
      query,
      response,
      tenantId,
      metadata: admission.sanitizedEntry.metadata,
      createdAt: Date.now(),
      expiresAt: Date.now() + ttl
    };

    this.store.set(key, entry);
    return {
      stored: true,
      reason: 'Entry admitted and stored successfully'
    };
  }

  /**
   * Retrieve an entry from semantic cache if it passes retrieval trust boundary.
   * @param {string} query
   * @param {object} context
   * @returns {{ hit: boolean, response?: string, reason?: string, violation?: string }}
   */
  get(query, context = {}) {
    const { tenantId, callerContext, verifiedFacts } = context;
    if (!tenantId) {
      return {
        hit: false,
        reason: 'Missing tenantId in request context',
        violation: VIOLATIONS.MISSING_TENANT
      };
    }

    const key = this._makeKey(tenantId, query);
    const entry = this.store.get(key);

    if (!entry) {
      return { hit: false, reason: 'Cache miss: no matching entry' };
    }

    const verification = this.trustBoundary.verify(entry, {
      query,
      tenantId,
      callerContext,
      verifiedFacts
    });

    if (!verification.allowed) {
      return {
        hit: false,
        reason: verification.reason,
        violation: verification.violation
      };
    }

    return {
      hit: true,
      response: verification.verifiedResponse
    };
  }

  /**
   * Delete entry from cache.
   * @param {string} query
   * @param {string} tenantId
   * @returns {boolean}
   */
  delete(query, tenantId) {
    const key = this._makeKey(tenantId, query);
    return this.store.delete(key);
  }

  /**
   * Clear all entries for a tenant or entire cache.
   * @param {string} [tenantId]
   */
  clear(tenantId) {
    if (!tenantId) {
      this.store.clear();
      return;
    }
    const prefix = `${tenantId}:`;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  /**
   * Number of items in cache for a given tenant or total.
   * @param {string} [tenantId]
   * @returns {number}
   */
  size(tenantId) {
    if (!tenantId) return this.store.size;
    let count = 0;
    const prefix = `${tenantId}:`;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) count++;
    }
    return count;
  }
}

module.exports = {
  ADMISSION_DECISIONS,
  RETRIEVAL_DECISIONS,
  VIOLATIONS,
  extractEntities,
  detectPii,
  detectCallerDetailLeakage,
  compareFacts,
  admitToCache,
  verifyCacheRetrieval,
  SemanticCacheTrustBoundary,
  SemanticCache
};
