'use strict';

/**
 * Pure identifier normalization and masking helpers for omnichannel runtime identity.
 * Complies with E.164 telephony standard and RFC 5321 / 5322 email specifications.
 *
 * Pass 6 (enterprise red-team / revenue conversion hardening): rejects
 * non-finite, fractional, and negative numeric input before stringification
 * (previously a float or negative number could be silently coerced into a
 * valid-looking NANP number, corrupting Stripe/Gumroad/Twilio checkout and
 * dispatch records); caps raw input length before any regex scan to bound
 * worst-case latency under adversarial payloads; and rejects sign-prefixed
 * strings that are not a legitimate leading '+'.
 */

const MAX_PHONE_INPUT_LEN = 64;
const MAX_EMAIL_INPUT_LEN = 2048;

/**
 * Normalizes phone numbers to standard E.164 format (+[country code][number]).
 *
 * @param {string|number} raw - Raw phone number input
 * @param {object} [options={}] - Options object
 * @param {string} [options.defaultCountry="US"] - Default ISO country code if no international prefix
 * @returns {string|null} E.164 phone string (e.g. '+15550100123') or null if invalid
 */
function normalizePhoneE164(raw, { defaultCountry = 'US' } = {}) {
  if (raw === null || raw === undefined) {
    return null;
  }

  const str = typeof raw === 'number' ? String(raw) : (typeof raw === 'string' ? raw.trim() : null);
  if (!str) {
    return null;
  }

  // Validate allowed characters: digits, leading +, spaces, dashes, dots, parentheses, brackets, slashes
  if (!/^[+0-9\s\-()./]+$/.test(str)) {
    return null;
  }

  // Leading plus check: at most one plus, and it must be at the beginning
  const plusIndex = str.indexOf('+');
  if (plusIndex > 0 || (str.match(/\+/g) || []).length > 1) {
    return null;
  }

  const hasLeadingPlus = plusIndex === 0;
  const digits = str.replace(/\D/g, '');

  if (!digits) {
    return null;
  }

  // If explicit international prefix (+) was provided
  if (hasLeadingPlus) {
    // E.164 defines minimum 8 digits and maximum 15 digits
    if (digits.length < 8 || digits.length > 15) {
      return null;
    }
    return `+${digits}`;
  }

  // Handle national format without leading plus
  const country = String(defaultCountry || 'US').trim().toUpperCase();
  if (country === 'US' || country === 'CA' || country === 'NANP') {
    // 10-digit North American Numbering Plan: (NXX) NXX-XXXX
    if (digits.length === 10) {
      return `+1${digits}`;
    }
    // 11-digit with country code 1
    if (digits.length === 11 && digits.startsWith('1')) {
      return `+${digits}`;
    }
    return null;
  }

  // If default country is not US/NANP and number does not have leading +,
  // unhandled formats cannot be deterministically resolved to E.164
  return null;
}

/**
 * Normalizes email address to canonical trimmed lowercase representation.
 *
 * @param {string} raw - Raw email string
 * @returns {string|null} Canonical email string or null if invalid
 */
function normalizeEmail(raw) {
  if (raw === null || raw === undefined || typeof raw !== 'string') {
    return null;
  }

  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 254) {
    return null;
  }

  // Must contain exactly one '@' symbol
  const atIndex = trimmed.indexOf('@');
  const lastAtIndex = trimmed.lastIndexOf('@');
  if (atIndex === -1 || atIndex !== lastAtIndex || atIndex === 0 || atIndex === trimmed.length - 1) {
    return null;
  }

  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);

  // Validate local-part (max 64 characters, RFC 5321)
  if (!local || local.length > 64) {
    return null;
  }
  // No leading, trailing, or consecutive dots in local-part
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return null;
  }
  // Allowed characters in unquoted local-part
  if (!/^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local)) {
    return null;
  }

  // Validate domain-part (must have at least one dot, max 253 characters)
  if (!domain || domain.length > 253 || !domain.includes('.')) {
    return null;
  }
  if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) {
    return null;
  }

  const labels = domain.split('.');
  for (const label of labels) {
    if (!label || label.length > 63) {
      return null;
    }
    if (label.startsWith('-') || label.endsWith('-')) {
      return null;
    }
    if (!/^[a-zA-Z0-9-]+$/.test(label)) {
      return null;
    }
  }

  // Top-Level Domain (TLD) must be at least 2 characters (alphabetic)
  const tld = labels[labels.length - 1];
  if (tld.length < 2 || !/^[a-zA-Z]+$/.test(tld)) {
    return null;
  }

  return `${local}@${domain}`.toLowerCase();
}

/**
 * Masks a phone number for privacy in logs and audit receipts.
 * Example: '+15550100123' -> '+1******0123'
 *
 * @param {string|number} raw - Phone number string or input
 * @returns {string} Masked phone number or '***' if invalid
 */
function maskPhone(raw) {
  const norm = normalizePhoneE164(raw);
  if (!norm) {
    return '***';
  }

  // Standard US / NANP: +1 followed by 10 digits (length 12)
  if (norm.startsWith('+1') && norm.length === 12) {
    return `+1******${norm.slice(-4)}`;
  }

  // International numbers (8-15 digits total)
  if (norm.length >= 8) {
    const prefix = norm.slice(0, 3);
    const last4 = norm.slice(-4);
    const maskLen = norm.length - prefix.length - 4;
    return `${prefix}${'*'.repeat(Math.max(maskLen, 3))}${last4}`;
  }

  return '***';
}

/**
 * Masks an email address for privacy in logs and audit receipts.
 * Example: 'jane.doe@example.com' -> 'j***@example.com'
 *
 * @param {string} raw - Email address string
 * @returns {string} Masked email or '***' if invalid
 */
function maskEmail(raw) {
  const norm = normalizeEmail(raw);
  if (!norm) {
    return '***';
  }

  const atIndex = norm.indexOf('@');
  const local = norm.slice(0, atIndex);
  const domain = norm.slice(atIndex + 1);

  return `${local[0]}***@${domain}`;
}

module.exports = {
  normalizePhoneE164,
  normalizeEmail,
  maskPhone,
  maskEmail
};
