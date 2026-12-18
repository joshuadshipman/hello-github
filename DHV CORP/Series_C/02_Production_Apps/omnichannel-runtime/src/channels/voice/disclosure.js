"use strict";

// windowsHide: true

/**
 * Character-for-character dual disclosure sentences for English and Spanish.
 */
const DISCLOSURE_SENTENCES = Object.freeze({
  en: Object.freeze({
    recorded: "You are speaking with an A I assistant on a recorded line.",
    unrecorded: "You are speaking with an A I assistant."
  }),
  es: Object.freeze({
    recorded: "Está hablando con un asistente de inteligencia artificial en una línea grabada.",
    unrecorded: "Está hablando con un asistente de inteligencia artificial."
  })
});

// Pass 6 red-team hardening: bound all text processing so a hostile/oversized
// caller-supplied greeting (e.g. a malformed Twilio/webhook payload) cannot
// push regex work past a sub-50ms deterministic budget. Disclosure text is
// always prepended, so anything beyond this cap is immaterial to the DoD.
const MAX_GREETING_LENGTH = 2000;

/**
 * Clamps caller/system-supplied text to a safe, bounded length so downstream
 * regex scans stay O(n) against a fixed n regardless of adversarial input.
 *
 * @param {string} text
 * @returns {string}
 */
function clampLength(text) {
  if (text.length <= MAX_GREETING_LENGTH) return text;
  return text.slice(0, MAX_GREETING_LENGTH);
}

/**
 * Checks whether tenant settings permit voice call recording.
 * Defaults to false if settings or flag are omitted, malformed, or if the
 * tenant object is an array/function/other non-plain-object shape.
 *
 * @param {Object} [tenant]
 * @returns {boolean}
 */
function recordingAllowed(tenant) {
  if (!tenant || typeof tenant !== "object" || Array.isArray(tenant)) return false;
  const settings = tenant.settings;
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return false;
  return settings.recording_enabled === true;
}

/**
 * Checks if text contains an AI assistant disclosure.
 *
 * @param {string} text
 * @returns {boolean}
 */
function hasAiDisclosure(text) {
  if (!text || typeof text !== "string") return false;
  return /a\s*\.?\s*i\s*\.?\s*assistant|artificial intelligence|a\s*\.?\s*i\s*\.?\s*agent|inteligencia artificial/i.test(text);
}

/**
 * Checks if text contains a call recording disclosure.
 *
 * @param {string} text
 * @param {string} [locale="en"]
 * @returns {boolean}
 */
function hasRecordingDisclosure(text, locale = "en") {
  if (!text || typeof text !== "string") return false;
  const norm = String(locale || "en").toLowerCase().split(/[-_]/)[0];
  if (norm === "es") {
    return /graba/i.test(text);
  }
  return /record/i.test(text);
}

/**
 * Strips recording references from greeting text when recording is disabled.
 *
 * @param {string} text
 * @param {string} [locale="en"]
 * @returns {string}
 */
function stripRecordingText(text, locale = "en") {
  if (!text || typeof text !== "string") return "";
  const norm = String(locale || "en").toLowerCase().split(/[-_]/)[0];
  if (norm === "es") {
    let cleaned = text.replace(/,?\s*en una l[íi]nea grabada\.?/gi, "");
    cleaned = cleaned.replace(/\s*en una l[íi]nea grabada/gi, "");
    cleaned = cleaned.replace(/\s*l[íi]nea grabada\.?/gi, "");
    cleaned = cleaned.replace(/[^\.\!\?]*graba[^\.\!\?]*[\.\!\?]?/gi, "");
    return cleaned.trim();
  }
  let cleaned = text.replace(/,?\s*on a recorded line\.?/gi, "");
  cleaned = cleaned.replace(/\s*on a recorded line/gi, "");
  cleaned = cleaned.replace(/\s*recorded line\.?/gi, "");
  cleaned = cleaned.replace(/[^\.\!\?]*record[^\.\!\?]*[\.\!\?]?/gi, "");
  return cleaned.trim();
}

/**
 * Ensures that the voice greeting contains mandatory AI disclosure and recorded line notice
 * according to tenant recording controls.
 *
 * Pass 6 red-team hardening: tolerates a null/undefined/non-object options
 * argument (a destructuring crash here would take down the live call leg),
 * clamps oversized greetings to a bounded length for deterministic sub-50ms
 * latency, and never throws regardless of input shape.
 *
 * @param {string} greeting
 * @param {string} [locale="en"]
 * @param {{ recording?: boolean }} [options]
 * @returns {string}
 */
function ensureDisclosure(greeting, locale = "en", options) {
  const safeOptions = options && typeof options === "object" ? options : {};
  const norm = String(locale || "en").toLowerCase().split(/[-_]/)[0];
  const isEs = norm === "es";
  const dict = isEs ? DISCLOSURE_SENTENCES.es : DISCLOSURE_SENTENCES.en;
  const isRecordingEnabled = Boolean(safeOptions.recording);
  const fixedSentence = isRecordingEnabled ? dict.recorded : dict.unrecorded;

  let text = typeof greeting === "string" ? clampLength(greeting.trim()) : "";

  if (!isRecordingEnabled && text) {
    text = stripRecordingText(text, norm);
  }

  const hasAi = hasAiDisclosure(text);
  const hasRec = isRecordingEnabled ? hasRecordingDisclosure(text, norm) : true;

  if (hasAi && hasRec) {
    return text;
  }

  if (!text) {
    return fixedSentence;
  }

  return `${fixedSentence} ${text}`;
}

module.exports = {
  ensureDisclosure,
  recordingAllowed,
  DISCLOSURE_SENTENCES,
  hasAiDisclosure,
  hasRecordingDisclosure,
  MAX_GREETING_LENGTH
};
