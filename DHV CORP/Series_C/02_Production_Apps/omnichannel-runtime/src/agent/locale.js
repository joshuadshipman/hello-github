'use strict';

/**
 * Locale detection and conversation locale state for the omnichannel runtime.
 *
 * Responsibilities:
 *  - detectLocale(text): 'en' | 'es' | 'unknown' via stopword-ratio heuristic.
 *  - Explicit switch phrases ("español", "English please", ...) and voice DTMF keypad option.
 *  - Update conversation.locale and append a locale.changed event.
 *  - A locale switch is never consumed as a workflow answer.
 */

const EN_STOPWORDS = new Set([
  'i', 'me', 'my', 'we', 'our', 'you', 'your', 'he', 'she', 'it', 'they',
  'the', 'a', 'an', 'and', 'or', 'but', 'if', 'then', 'than', 'so',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being',
  'do', 'does', 'did', 'have', 'has', 'had',
  'to', 'of', 'in', 'on', 'at', 'for', 'with', 'about', 'from', 'by',
  'this', 'that', 'these', 'those', 'there', 'here',
  'not', 'no', 'yes', 'ok', 'okay',
  'need', 'want', 'would', 'could', 'should', 'can', 'will',
  'please', 'help', 'report', 'claim', 'car', 'my',
]);

const ES_STOPWORDS = new Set([
  'yo', 'me', 'mi', 'mis', 'nosotros', 'nuestro', 'nuestra',
  'tu', 'tus', 'usted', 'ustedes', 'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas',
  'y', 'o', 'pero', 'si', 'entonces', 'que',
  'es', 'soy', 'eres', 'somos', 'son', 'era', 'eran', 'fue', 'fueron', 'ser', 'estar', 'estoy', 'esta', 'estan',
  'hacer', 'hago', 'hace', 'hizo', 'tener', 'tengo', 'tiene', 'tenia',
  'a', 'de', 'en', 'por', 'para', 'con', 'sin', 'sobre', 'desde', 'hasta',
  'este', 'esta', 'esto', 'estos', 'estas', 'ese', 'esa', 'eso', 'esos', 'esas',
  'no', 'si', 'ok', 'bueno',
  'necesito', 'quiero', 'puedo', 'podria', 'deberia', 'ayuda', 'ayudar',
  'por', 'favor', 'reportar', 'reclamacion', 'reclamo', 'carro', 'auto', 'coche', 'choque', 'accidente',
]);

const EXPLICIT_SWITCH_PHRASES = [
  { locale: 'es', patterns: [/\bespa[nñ]ol\b/i, /\bspanish\b/i, /\bcastellano\b/i, /\bhablar\s+espa[nñ]ol\b/i] },
  { locale: 'en', patterns: [/\benglish\s+please\b/i, /\bin\s+english\b/i, /\bspeak\s+english\b/i, /\benglish\b/i] },
];

const DTMF_LOCALE_MAP = {
  '1': 'en',
  '2': 'es',
};

function normalizeText(text) {
  if (text === null || text === undefined) return '';
  return String(text).trim();
}

function tokenize(text) {
  return normalizeText(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 0);
}

function stopwordRatio(tokens, stopwords) {
  if (tokens.length === 0) return 0;
  let hits = 0;
  for (const token of tokens) {
    if (stopwords.has(token)) hits += 1;
  }
  return hits / tokens.length;
}

function detectExplicitSwitch(text) {
  const normalized = normalizeText(text);
  if (!normalized) return null;
  for (const entry of EXPLICIT_SWITCH_PHRASES) {
    for (const pattern of entry.patterns) {
      if (pattern.test(normalized)) {
        return entry.locale;
      }
    }
  }
  return null;
}

/**
 * Detect the locale of a piece of text.
 * @param {string} text
 * @returns {'en'|'es'|'unknown'}
 */
function detectLocale(text) {
  const normalized = normalizeText(text);
  if (!normalized) return 'unknown';

  const explicit = detectExplicitSwitch(normalized);
  if (explicit) return explicit;

  const tokens = tokenize(normalized);
  if (tokens.length === 0) return 'unknown';

  const enRatio = stopwordRatio(tokens, EN_STOPWORDS);
  const esRatio = stopwordRatio(tokens, ES_STOPWORDS);

  const MIN_RATIO = 0.2;
  const MIN_MARGIN = 0.1;

  if (enRatio < MIN_RATIO && esRatio < MIN_RATIO) {
    return 'unknown';
  }

  if (Math.abs(enRatio - esRatio) < MIN_MARGIN) {
    return 'unknown';
  }

  return enRatio > esRatio ? 'en' : 'es';
}

function resolveDtmfLocale(dtmf) {
  if (dtmf === null || dtmf === undefined) return null;
  const key = String(dtmf).trim();
  return DTMF_LOCALE_MAP[key] || null;
}

function appendLocaleChangedEvent(conversation, from, to) {
  if (!conversation) return;
  if (!Array.isArray(conversation.events)) {
    conversation.events = [];
  }
  conversation.events.push({
    type: 'locale.changed',
    payload: { from, to },
    timestamp: new Date().toISOString(),
  });
}

function hasLocaleChangedEvent(conversation, from, to) {
  if (!conversation || !Array.isArray(conversation.events)) return false;
  return conversation.events.some(
    (event) =>
      event &&
      event.type === 'locale.changed' &&
      event.payload &&
      event.payload.from === from &&
      event.payload.to === to
  );
}

/**
 * Apply a locale switch to a conversation.
 * Returns { switched, locale, consumed }.
 * A locale switch is never consumed as a workflow answer.
 */
function applyLocaleSwitch(conversation, targetLocale) {
  if (!conversation) {
    return { switched: false, locale: null, consumed: false };
  }

  const currentLocale = conversation.locale || 'en';

  if (!targetLocale || targetLocale === currentLocale) {
    return { switched: false, locale: currentLocale, consumed: false };
  }

  if (hasLocaleChangedEvent(conversation, currentLocale, targetLocale)) {
    return { switched: false, locale: currentLocale, consumed: false };
  }

  conversation.locale = targetLocale;
  appendLocaleChangedEvent(conversation, currentLocale, targetLocale);

  return { switched: true, locale: targetLocale, consumed: true };
}

/**
 * Handle an inbound message for locale purposes.
 *
 * @param {object} conversation
 * @param {object} inbound - { text, dtmf, languageMenuActive }
 * @returns {{switched:boolean, locale:string|null, consumed:boolean}}
 */
function handleInbound(conversation, inbound) {
  const message = inbound || {};
  const languageMenuActive = Boolean(message.languageMenuActive);

  if (message.dtmf !== undefined && message.dtmf !== null && message.dtmf !== '') {
    if (!languageMenuActive) {
      return { switched: false, locale: conversation ? conversation.locale || 'en' : null, consumed: false };
    }
    const dtmfLocale = resolveDtmfLocale(message.dtmf);
    if (!dtmfLocale) {
      return { switched: false, locale: conversation ? conversation.locale || 'en' : null, consumed: false };
    }
    return applyLocaleSwitch(conversation, dtmfLocale);
  }

  const text = normalizeText(message.text);
  if (!text) {
    return { switched: false, locale: conversation ? conversation.locale || 'en' : null, consumed: false };
  }

  const explicit = detectExplicitSwitch(text);
  if (explicit) {
    return applyLocaleSwitch(conversation, explicit);
  }

  return { switched: false, locale: conversation ? conversation.locale || 'en' : null, consumed: false };
}

module.exports = {
  detectLocale,
  detectExplicitSwitch,
  resolveDtmfLocale,
  applyLocaleSwitch,
  handleInbound,
  appendLocaleChangedEvent,
  hasLocaleChangedEvent,
  EN_STOPWORDS,
  ES_STOPWORDS,
  EXPLICIT_SWITCH_PHRASES,
  DTMF_LOCALE_MAP,
};