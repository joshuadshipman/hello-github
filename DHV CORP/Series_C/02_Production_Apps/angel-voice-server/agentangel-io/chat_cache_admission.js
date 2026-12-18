'use strict';

/**
 * chat_cache_admission.js — Pure Cache Admission Gate (CHATTRUST-01)
 * Decides whether a runtime LLM response is safe to persist to cross-visitor cache.
 */

const OVERPROMISE_PATTERNS = [
  /\bfully approved\b/i,
  /\bclaim(?:s)? (?:is|are) (?:fully )?approved\b/i,
  /\bcoverage (?:is )?confirmed\b/i,
  /\bmaximum amount\b/i,
  /\bguarantee(?:d)? payout\b/i,
  /\bunconditional guarantee\b/i
];

const PHONE_PII_PATTERN = /\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?(?:\d{3}[-.\s]?)?\d{4}\b|\b\d{3}[-.\s]\d{4}\b/;

function admit({ persona, message, history, response, provider } = {}) {
  const reasons = [];

  // Check 1: Client history present
  if (Array.isArray(history) && history.length > 0) {
    reasons.push('client_history_present');
  }

  // Check 2: Error / Fallback response
  if (provider === 'fallback_handler' || !response) {
    reasons.push('error_response');
  }

  const text = String(response || '').trim();

  // Check 3: Response too short
  if (text.length < 20) {
    reasons.push('too_short');
  }

  // Check 4: PII / Phone number in response
  if (PHONE_PII_PATTERN.test(text)) {
    reasons.push('pii_in_response');
  }

  // Check 5: Over-promise phrases
  for (const pattern of OVERPROMISE_PATTERNS) {
    if (pattern.test(text)) {
      reasons.push('overpromise');
      break;
    }
  }

  // Check 6: Oversized input message
  if (typeof message === 'string' && message.length > 1000) {
    reasons.push('message_too_long');
  }

  return {
    admit: reasons.length === 0,
    reasons
  };
}

module.exports = {
  admit,
  OVERPROMISE_PATTERNS,
  PHONE_PII_PATTERN
};
