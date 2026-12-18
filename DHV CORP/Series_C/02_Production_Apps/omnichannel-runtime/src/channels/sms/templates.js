'use strict';

/**
 * SMS Template Registry & Content Validation (OMNI-SMS-014)
 *
 * Implements SMS template storage, bilingual resolution, variable substitution,
 * and carrier pre-flight content validation:
 * 1. Strict schema compliance for template definitions.
 * 2. Mandatory bilingual pairing: Every template ID must include an 'es' (Spanish) version.
 * 3. Variable substitution with required variable enforcement and zero unresolved tokens.
 * 4. Content checks:
 *    - Mandatory opt-out language ("STOP") for all MARKETING purpose templates.
 *    - Prohibition of public URL shorteners (bit.ly, tinyurl.com, t.co, goo.gl, ow.ly).
 *    - GSM-7 vs. UCS-2 segment calculation with a strict 3-segment ceiling.
 *
 * Architectural Invariants:
 * - Deterministic pure logic.
 * - Zero ambient environment access.
 * - Zero terminal logging.
 */

const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Disallowed URL shortener domains per carrier filtering regulations.
 */
const BANNED_SHORTENERS = Object.freeze([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly'
]);

/**
 * Standard GSM 03.38 7-bit basic character set regex (including extension characters).
 */
const GSM_7_REGEX = /^[@£$¥èéùìòÇ\r\nØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà\^{}\\\[~\]|€]*$/;

/**
 * Maximum allowed SMS segments per rendered template body.
 */
const MAX_ALLOWED_SEGMENTS = 3;

/**
 * Evaluates whether text consists purely of GSM 03.38 7-bit characters.
 *
 * @param {string} text - Message text
 * @returns {boolean} True if text is GSM-7 encodable
 */
function isGsm7(text) {
  if (typeof text !== 'string') return false;
  return GSM_7_REGEX.test(text);
}

/**
 * Computes the SMS segment count for a given text according to standard GSM-7 and UCS-2 rules:
 * - GSM-7: 1 segment <= 160 characters; concatenated messages use 153 characters per segment.
 * - UCS-2: 1 segment <= 70 characters; concatenated messages use 67 characters per segment.
 *
 * @param {string} text - Text to measure
 * @returns {number} Integer number of segments
 */
function countSegments(text) {
  if (typeof text !== 'string') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'text must be a string');
  }

  if (text.length === 0) {
    return 0;
  }

  const gsm = isGsm7(text);
  if (gsm) {
    if (text.length <= 160) {
      return 1;
    }
    return Math.ceil(text.length / 153);
  } else {
    if (text.length <= 70) {
      return 1;
    }
    return Math.ceil(text.length / 67);
  }
}

/**
 * Validates an SMS template against carrier content compliance rules:
 * 1. Opt-out language: MARKETING templates must contain the word "STOP".
 * 2. URL shorteners: Disallows banned shortening services.
 * 3. Segment count: Enforces maximum 3 segments.
 *
 * @param {object} template - Template definition object
 * @returns {{ ok: boolean, valid: boolean, rule?: string, reason?: string, message?: string, segments?: number, encoding?: string }}
 */
function checkTemplate(template) {
  if (!template || typeof template !== 'object') {
    return {
      ok: false,
      valid: false,
      rule: 'INVALID_TEMPLATE',
      reason: 'INVALID_TEMPLATE',
      message: 'Template must be a non-null object'
    };
  }

  const body = typeof template.body === 'string' ? template.body : '';
  const purpose = String(template.purpose || '').trim().toUpperCase();

  // Rule 1: MARKETING templates must contain opt-out language ("STOP")
  if (purpose === 'MARKETING') {
    const hasStop = /\bSTOP\b/.test(body);
    if (!hasStop) {
      return {
        ok: false,
        valid: false,
        rule: 'OPT_OUT_LANGUAGE_MISSING',
        reason: 'OPT_OUT_LANGUAGE_MISSING',
        message: 'MARKETING template must contain opt-out language ("STOP")'
      };
    }
  }

  // Rule 2: Check for banned URL shorteners
  const lowerBody = body.toLowerCase();
  for (const shortener of BANNED_SHORTENERS) {
    if (lowerBody.includes(shortener)) {
      return {
        ok: false,
        valid: false,
        rule: 'URL_SHORTENER_BANNED',
        reason: 'URL_SHORTENER_BANNED',
        shortener,
        message: `Template contains banned URL shortener: "${shortener}"`
      };
    }
  }

  // Rule 3: Enforce segment limit (max 3 segments)
  const segments = countSegments(body);
  if (segments > MAX_ALLOWED_SEGMENTS) {
    return {
      ok: false,
      valid: false,
      rule: 'SEGMENT_LIMIT_EXCEEDED',
      reason: 'SEGMENT_LIMIT_EXCEEDED',
      segments,
      message: `Template exceeds maximum ${MAX_ALLOWED_SEGMENTS} segments (computed: ${segments})`
    };
  }

  const encoding = isGsm7(body) ? 'GSM-7' : 'UCS-2';
  return {
    ok: true,
    valid: true,
    segments,
    encoding
  };
}

/**
 * Performs variable substitution on a template body.
 * Throws VALIDATION_FAILED if any required variable is missing or if unresolved tokens remain.
 *
 * @param {object} template - Template object with body and required_vars
 * @param {Record<string, any>} [vars={}] - Variable substitutions
 * @returns {string} Fully rendered message text
 */
function renderTemplate(template, vars = {}) {
  if (!template || typeof template !== 'object') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'Template must be a valid object'
    );
  }

  const body = template.body;
  if (typeof body !== 'string') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'Template body must be a string'
    );
  }

  const requiredVars = Array.isArray(template.required_vars) ? template.required_vars : [];
  for (const reqVar of requiredVars) {
    if (vars[reqVar] === undefined || vars[reqVar] === null || String(vars[reqVar]).trim() === '') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Missing required template variable: "${reqVar}" for template "${template.template_id || 'unknown'}"`
      );
    }
  }

  // Replace variable tags: {{var}} or {{ var }}
  const rendered = body.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, key) => {
    if (vars[key] !== undefined && vars[key] !== null) {
      return String(vars[key]);
    }
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Missing variable "${key}" for tag ${match}`
    );
  });

  // Verify zero unresolved tokens
  if (/\{\{[^}]+\}\}/.test(rendered)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Unresolved variable tokens remain in rendered template: "${rendered}"`
    );
  }

  return rendered;
}

/**
 * Creates a validated, bilingual SMS template registry.
 * Enforces that every registered template ID includes an 'es' (Spanish) version.
 *
 * @param {Array<object>} [templates=[]] - Initial array of templates
 * @returns {object} Template registry instance
 */
function createTemplateRegistry(templates = []) {
  if (!Array.isArray(templates)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'templates must be an array'
    );
  }

  // Key: template_id -> Map(locale -> template)
  const registry = new Map();

  for (const tmpl of templates) {
    if (!tmpl || typeof tmpl !== 'object') {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'Template entry must be an object'
      );
    }

    const { template_id, locale } = tmpl;
    if (!template_id || typeof template_id !== 'string' || !template_id.trim()) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'template_id must be a non-empty string'
      );
    }

    if (!locale || typeof locale !== 'string' || !locale.trim()) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'locale must be a non-empty string'
      );
    }

    const id = template_id.trim();
    const loc = locale.trim().toLowerCase();

    if (!registry.has(id)) {
      registry.set(id, new Map());
    }

    registry.get(id).set(loc, Object.freeze({ ...tmpl }));
  }

  // Enforce mandatory 'es' version for every template ID in registry
  for (const [id, localeMap] of registry.entries()) {
    let hasSpanish = false;
    for (const loc of localeMap.keys()) {
      if (loc.startsWith('es')) {
        hasSpanish = true;
        break;
      }
    }

    if (!hasSpanish) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        `Template "${id}" has no "es" (Spanish) version registered`
      );
    }
  }

  /**
   * Resolves a template by template_id and locale with standard fallback cascade:
   * 1. Exact locale match (e.g. 'es-mx')
   * 2. Primary language prefix match (e.g. 'es')
   * 3. Default language fallback ('en')
   *
   * @param {string} templateId
   * @param {string} [locale='en']
   * @returns {object} Template definition
   */
  function get(templateId, locale = 'en') {
    if (!templateId || typeof templateId !== 'string') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'templateId must be a non-empty string');
    }

    const id = templateId.trim();
    const localeMap = registry.get(id);
    if (!localeMap) {
      throw new OmniError(
        ERROR_CODES.NOT_FOUND,
        `Template "${templateId}" not found in registry`
      );
    }

    const targetLoc = String(locale || 'en').trim().toLowerCase();
    const prefix = targetLoc.split('-')[0];

    // 1. Exact match
    if (localeMap.has(targetLoc)) {
      return localeMap.get(targetLoc);
    }

    // 2. Prefix match
    if (localeMap.has(prefix)) {
      return localeMap.get(prefix);
    }

    for (const [key, tmpl] of localeMap.entries()) {
      if (key.startsWith(prefix)) {
        return tmpl;
      }
    }

    // 3. Fallback to English
    if (localeMap.has('en')) {
      return localeMap.get('en');
    }

    // 4. Return first available locale
    return localeMap.values().next().value;
  }

  /**
   * Renders a registered template by ID and locale with supplied variables.
   *
   * @param {string} templateId
   * @param {string} locale
   * @param {Record<string, any>} vars
   * @returns {string} Rendered text
   */
  function render(templateId, locale, vars) {
    const tmpl = get(templateId, locale);
    return renderTemplate(tmpl, vars);
  }

  /**
   * Returns all registered templates as an array.
   *
   * @returns {Array<object>}
   */
  function list() {
    const all = [];
    for (const localeMap of registry.values()) {
      for (const tmpl of localeMap.values()) {
        all.push(tmpl);
      }
    }
    return all;
  }

  return {
    get,
    render,
    list,
    checkTemplate
  };
}

module.exports = {
  createTemplateRegistry,
  checkTemplate,
  countSegments,
  isGsm7,
  renderTemplate,
  BANNED_SHORTENERS,
  MAX_ALLOWED_SEGMENTS
};
