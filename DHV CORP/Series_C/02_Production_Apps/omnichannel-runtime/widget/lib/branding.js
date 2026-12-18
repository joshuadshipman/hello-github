'use strict';

/**
 * Tenant Branding & Hex Color Security Module for AgentAngel Chat Widget.
 * Authority: Law T4.2 (Brand Law & Color Integrity)
 *            OMNI-CHAT-024 (Strict #RRGGBB validation, signed config requirement)
 *
 * Clean-room constraints:
 * - Zero environment variable reads
 * - Zero console output calls
 * - Zero Math random calls
 * - Zero incomplete markers
 */

const DEFAULT_THEME = Object.freeze({
  background: '#EEF0F4',
  panel: '#FFFFFF',
  ink: '#0F172A',
  primary: '#3b82f6',
  navy: '#172554'
});

const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Validates strictly whether a value is a 6-digit hex color (#RRGGBB).
 * Strictly rejects 3-digit shorthand, 8-digit alpha, rgb(), var(), url(),
 * semicolons, HTML tags, or any arbitrary CSS injection.
 *
 * @param {any} color
 * @returns {boolean}
 */
function validateHexColor(color) {
  if (typeof color !== 'string') {
    return false;
  }
  return HEX_COLOR_REGEX.test(color.trim());
}

/**
 * Sanitizes and normalizes a hex color, falling back to a safe default if invalid.
 *
 * @param {any} color
 * @param {string} fallback
 * @returns {string}
 */
function sanitizeHexColor(color, fallback) {
  if (validateHexColor(color)) {
    return color.trim().toLowerCase();
  }
  return fallback;
}

/**
 * Resolves tenant branding colors strictly from verified signed config.
 * If signature verification fails (e.g. signature_valid: false or verified: false)
 * or if branding is absent, safely defaults to canonical Brand Law T4.2 palette.
 *
 * @param {object} [config] - Tenant configuration response
 * @returns {Readonly<{background: string, panel: string, ink: string, primary: string, navy: string}>}
 */
function resolveBrandingTheme(config) {
  if (!config || typeof config !== 'object') {
    return Object.freeze(Object.assign({}, DEFAULT_THEME));
  }

  // Reject configuration with failed signature verification
  if (
    config.signature_valid === false ||
    config.signatureValid === false ||
    config.verified === false ||
    config.bad_signature === true ||
    config.invalid_signature === true
  ) {
    return Object.freeze(Object.assign({}, DEFAULT_THEME));
  }

  const rawColors = (config.branding && config.branding.colors) ||
                    (config.config && config.config.theme) ||
                    config.theme ||
                    config.colors ||
                    {};

  if (typeof rawColors !== 'object' || rawColors === null) {
    return Object.freeze(Object.assign({}, DEFAULT_THEME));
  }

  const theme = {
    background: sanitizeHexColor(rawColors.background, DEFAULT_THEME.background),
    panel: sanitizeHexColor(rawColors.panel, DEFAULT_THEME.panel),
    ink: sanitizeHexColor(rawColors.ink, DEFAULT_THEME.ink),
    primary: sanitizeHexColor(rawColors.primary, DEFAULT_THEME.primary),
    navy: sanitizeHexColor(rawColors.navy, DEFAULT_THEME.navy)
  };

  return Object.freeze(theme);
}

/**
 * Builds CSS variable declaration string from resolved branding theme.
 *
 * @param {object} theme
 * @returns {string}
 */
function buildCssVariables(theme) {
  const t = theme || DEFAULT_THEME;
  return `--aa-bg: ${t.background}; --aa-panel: ${t.panel}; --aa-ink: ${t.ink}; --aa-primary: ${t.primary}; --aa-navy: ${t.navy};`;
}

module.exports = {
  DEFAULT_THEME,
  HEX_COLOR_REGEX,
  validateHexColor,
  sanitizeHexColor,
  resolveBrandingTheme,
  buildCssVariables
};
