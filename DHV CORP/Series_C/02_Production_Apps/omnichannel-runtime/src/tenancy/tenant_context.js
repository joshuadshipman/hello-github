'use strict';

/**
 * Tenant Context Definition and Validation
 *
 * Provides immutable tenant context creation with strict validation
 * against reserved system identifiers and empty scopes.
 *
 * Pass 4 hardening (adversarial persona / multi-turn stress): inbound
 * tenantId/correlationId values on this seam often originate from ASR
 * transcripts, DTMF digit-correction flows, and EN/ES code-switched
 * caller speech before any upstream sanitization runs. Reject invisible
 * Unicode (used to smuggle reserved words like "ad​min" past the
 * reserved-id check), control characters (garbled/noisy audio decode
 * artifacts, log-injection vectors), and absurd lengths outright rather
 * than silently coercing them.
 */

const { OmniError } = require('../contracts/errors');

/**
 * Reserved tenant identifiers that cannot be used for isolated tenant contexts.
 * Normalized to lowercase for case-insensitive checks.
 */
const RESERVED_TENANT_IDS = Object.freeze([
  '*',
  'all',
  'default',
  'global',
  'admin',
  'root',
  'test',
  'none',
  'null',
  'undefined',
  // Prototype-pollution-shaped identifiers: never let a caller "digit
  // correct" or code-switch their way into one of these being used as
  // a plain-object key downstream (e.g. per-tenant caches/maps).
  '__proto__',
  'constructor',
  'prototype',
  // Spanish equivalents of the English reserved words above, so a
  // code-switching caller ("todos los clientes" / "ninguno" mid-turn)
  // cannot smuggle an equivalent reserved scope past an EN-only list.
  'todos',
  'todo',
  'ninguno',
  'ninguna',
  'sistema',
  'raiz',
  'raíz',
  'prueba'
]);

const MAX_TENANT_ID_LENGTH = 128;
const MAX_CORRELATION_ID_LENGTH = 256;

/**
 * Matches ASCII control characters plus common invisible/formatting
 * Unicode code points (zero-width space/joiners, BOM, word joiner,
 * invisible math operators) that can be used to bypass the reserved-id
 * check or inject garbage into downstream logs/transcripts.
 */
const INVISIBLE_OR_CONTROL_CHARS = /[\u0000-\u001F\u007F​-‏‪-‮⁠-⁤﻿]/;

/**
 * Creates an immutable TenantContext object.
 *
 * @param {Object} options
 * @param {string} options.tenantId Valid non-reserved tenant identifier
 * @param {any} [options.actor=null] Optional actor identity or metadata
 * @param {string|null} [options.correlationId=null] Optional request correlation identifier
 * @returns {Readonly<{ tenantId: string, actor: any, correlationId: string|null }>}
 * @throws {OmniError} With code 'INVALID_TENANT_ID' if tenantId is missing, invalid, or reserved
 */
function createTenantContext(options = {}) {
  if (!options || typeof options !== 'object') {
    throw new OmniError('INVALID_TENANT_ID', 'createTenantContext requires an options object');
  }

  const { tenantId, actor = null, correlationId = null } = options;

  if (!tenantId || typeof tenantId !== 'string' || tenantId.trim() === '') {
    throw new OmniError(
      'INVALID_TENANT_ID',
      'tenantId must be a non-empty string'
    );
  }

  // Normalize compatibility/width forms (e.g. fullwidth Latin letters from
  // code-switched or ASR-corrected input) before any further checks so
  // visually-equivalent identifiers are not treated as distinct tenants.
  const normalizedForm = tenantId.normalize('NFKC');

  // Check for invisible/control characters BEFORE trimming: String.prototype.trim()
  // silently strips BOM/ZWNBSP (U+FEFF) along with ordinary whitespace, which would
  // otherwise let a BOM-prefixed value slip through this guard undetected.
  if (INVISIBLE_OR_CONTROL_CHARS.test(normalizedForm)) {
    throw new OmniError(
      'INVALID_TENANT_ID',
      'tenantId must not contain control or invisible characters',
      { tenantId: normalizedForm.trim() }
    );
  }

  const trimmed = normalizedForm.trim();

  if (trimmed.length > MAX_TENANT_ID_LENGTH) {
    throw new OmniError(
      'INVALID_TENANT_ID',
      `tenantId must not exceed ${MAX_TENANT_ID_LENGTH} characters`,
      { length: trimmed.length, maxLength: MAX_TENANT_ID_LENGTH }
    );
  }

  const normalized = trimmed.toLowerCase();

  if (RESERVED_TENANT_IDS.includes(normalized)) {
    throw new OmniError(
      'INVALID_TENANT_ID',
      `tenantId "${trimmed}" is reserved and cannot be assigned to tenant context`,
      { tenantId: trimmed, reserved: true }
    );
  }

  let resolvedCorrelationId = null;
  if (correlationId !== undefined && correlationId !== null) {
    if (typeof correlationId !== 'string' || correlationId.trim() === '') {
      throw new OmniError(
        'INVALID_TENANT_ID',
        'correlationId must be a non-empty string when provided'
      );
    }

    const normalizedCorrelationId = correlationId.normalize('NFKC');

    if (INVISIBLE_OR_CONTROL_CHARS.test(normalizedCorrelationId)) {
      throw new OmniError(
        'INVALID_TENANT_ID',
        'correlationId must not contain control or invisible characters'
      );
    }

    const trimmedCorrelationId = normalizedCorrelationId.trim();

    if (trimmedCorrelationId.length > MAX_CORRELATION_ID_LENGTH) {
      throw new OmniError(
        'INVALID_TENANT_ID',
        `correlationId must not exceed ${MAX_CORRELATION_ID_LENGTH} characters`,
        { length: trimmedCorrelationId.length, maxLength: MAX_CORRELATION_ID_LENGTH }
      );
    }

    resolvedCorrelationId = trimmedCorrelationId;
  }

  return Object.freeze({
    tenantId: trimmed,
    actor: actor !== undefined ? actor : null,
    correlationId: resolvedCorrelationId
  });
}

module.exports = {
  createTenantContext,
  RESERVED_TENANT_IDS,
  MAX_TENANT_ID_LENGTH,
  MAX_CORRELATION_ID_LENGTH
};
