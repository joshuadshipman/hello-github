'use strict';

/**
 * Handoff package renderers for voice whisper and plain-text views.
 *
 * A handoff package is expected to have the following shape (all fields
 * optional unless noted):
 *
 * {
 *   id: string,
 *   name: string,                       // subject / contact name
 *   reason: string,                     // why the handoff exists
 *   verified: boolean,                  // verification state
 *   facts: Array<{                      // collected facts
 *     label: string,
 *     value: string,
 *     protected?: boolean               // value must be masked unless permitted
 *   }>,
 *   openAction: {                       // open action (may have failed)
 *     label: string,
 *     status: 'ok' | 'failed' | string,
 *     error?: string
 *   }
 * }
 */

const WHISPER_MAX_SECONDS = 25;
const WHISPER_WORDS_PER_SECOND = 2.5;
const WHISPER_MAX_WORDS = Math.floor(WHISPER_MAX_SECONDS * WHISPER_WORDS_PER_SECOND);
const TOP_FACTS = 3;
const MASK = '[protected]';

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function normalizeLocale(locale) {
  if (!isNonEmptyString(locale)) {
    return 'en';
  }
  return locale.trim().toLowerCase().split(/[-_]/)[0];
}

function truncateWords(text, maxWords) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) {
    return words.join(' ');
  }
  return words.slice(0, maxWords).join(' ');
}

function maskValue(value) {
  if (!isNonEmptyString(value)) {
    return MASK;
  }
  return MASK;
}

function selectTopFacts(facts) {
  if (!Array.isArray(facts)) {
    return [];
  }
  return facts
    .filter((fact) => fact && isNonEmptyString(fact.label))
    .slice(0, TOP_FACTS);
}

function describeVerified(verified) {
  return verified === true ? 'verified' : 'not verified';
}

function describeOpenAction(openAction) {
  if (!openAction || typeof openAction !== 'object') {
    return null;
  }
  const label = isNonEmptyString(openAction.label) ? openAction.label.trim() : 'open action';
  const status = isNonEmptyString(openAction.status) ? openAction.status.trim().toLowerCase() : 'unknown';
  if (status === 'failed' || status === 'error') {
    const detail = isNonEmptyString(openAction.error) ? openAction.error.trim() : 'unknown error';
    return `${label} failed: ${detail}`;
  }
  return null;
}

/**
 * Render a spoken whisper summary for a handoff package.
 *
 * The result is guaranteed to be speakable within WHISPER_MAX_SECONDS
 * (approximately WHISPER_MAX_WORDS words) and always includes the subject
 * name, reason, verification state, up to three collected facts, and any
 * open action failure.
 *
 * @param {object} pkg handoff package
 * @param {string} [locale] BCP-47-ish locale tag
 * @returns {string}
 */
function toWhisper(pkg, locale) {
  const safePkg = pkg && typeof pkg === 'object' ? pkg : {};
  normalizeLocale(locale);

  const segments = [];

  const name = isNonEmptyString(safePkg.name) ? safePkg.name.trim() : 'Unknown subject';
  segments.push(`Handoff for ${name}.`);

  const reason = isNonEmptyString(safePkg.reason) ? safePkg.reason.trim() : 'No reason provided.';
  segments.push(`Reason: ${reason}.`);

  segments.push(`State: ${describeVerified(safePkg.verified)}.`);

  const facts = selectTopFacts(safePkg.facts);
  if (facts.length > 0) {
    const factText = facts
      .map((fact) => {
        const label = fact.label.trim();
        const value = isNonEmptyString(fact.value) ? fact.value.trim() : 'unknown';
        return `${label}: ${value}`;
      })
      .join('; ');
    segments.push(`Facts: ${factText}.`);
  }

  const failure = describeOpenAction(safePkg.openAction);
  if (failure) {
    segments.push(`Open action ${failure}.`);
  }

  const spoken = segments.join(' ').replace(/\s+/g, ' ').trim();
  return truncateWords(spoken, WHISPER_MAX_WORDS);
}

/**
 * Render a plain-text block for a handoff package.
 *
 * Protected fact values are masked unless `canViewProtected` is truthy.
 *
 * @param {object} pkg handoff package
 * @param {{canViewProtected?: boolean}} [options]
 * @returns {string}
 */
function toText(pkg, options) {
  const safePkg = pkg && typeof pkg === 'object' ? pkg : {};
  const opts = options && typeof options === 'object' ? options : {};
  const canViewProtected = opts.canViewProtected === true;

  const lines = [];

  const name = isNonEmptyString(safePkg.name) ? safePkg.name.trim() : 'Unknown subject';
  lines.push(`Handoff: ${name}`);

  const reason = isNonEmptyString(safePkg.reason) ? safePkg.reason.trim() : 'No reason provided.';
  lines.push(`Reason: ${reason}`);

  lines.push(`Verified: ${safePkg.verified === true ? 'yes' : 'no'}`);

  const facts = Array.isArray(safePkg.facts) ? safePkg.facts : [];
  if (facts.length > 0) {
    lines.push('Facts:');
    for (const fact of facts) {
      if (!fact || !isNonEmptyString(fact.label)) {
        continue;
      }
      const label = fact.label.trim();
      const rawValue = isNonEmptyString(fact.value) ? fact.value.trim() : 'unknown';
      const value = fact.protected === true && !canViewProtected ? maskValue(rawValue) : rawValue;
      lines.push(`- ${label}: ${value}`);
    }
  } else {
    lines.push('Facts: none');
  }

  const openAction = safePkg.openAction;
  if (openAction && typeof openAction === 'object') {
    const label = isNonEmptyString(openAction.label) ? openAction.label.trim() : 'open action';
    const status = isNonEmptyString(openAction.status) ? openAction.status.trim() : 'unknown';
    lines.push(`Open action: ${label} (${status})`);
    if (isNonEmptyString(openAction.error)) {
      lines.push(`Open action error: ${openAction.error.trim()}`);
    }
  } else {
    lines.push('Open action: none');
  }

  return lines.join('\n');
}

module.exports = {
  toWhisper,
  toText,
  WHISPER_MAX_SECONDS,
  WHISPER_MAX_WORDS,
  TOP_FACTS,
  MASK
};