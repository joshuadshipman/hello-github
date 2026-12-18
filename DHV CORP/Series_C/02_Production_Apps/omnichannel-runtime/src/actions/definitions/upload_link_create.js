'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');

/**
 * Action Definition for upload_link.create (OMNI-ACT-020).
 *
 * Capabilities & Invariants:
 * 1. Name: upload_link.create (v1.0.0).
 * 2. Risk: LOW, Confirmation Policy: NONE.
 * 3. Required permission: uploads:create.
 * 4. Human approval required: false.
 * 5. Idempotency: ['conversation_id', 'purpose'] deriving `${conversation_id}:${purpose}`.
 * 6. Audit fields: ['conversation_id', 'purpose', 'max_files', 'expires_at', 'ok'].
 * 7. Compensation Action: null (temporary signed link creation is non-destructive).
 * 8. Input validation:
 *    - conversation_id: string minLength 1 (or conversationId)
 *    - purpose: string minLength 1
 *    - max_files: integer, default 5, minimum 1, maximum 5
 *    - ttl_seconds: integer, default 86400 (24 hours), minimum 60, maximum 86400
 *    - tenant_id: optional string (defaults to tenantCtx or 'ten_default')
 * 9. Token & URL:
 *    - Generates signed_token link {tenant_id, conversation_id, purpose, max_files: 5} with ttl <= 24h
 *    - URL: `${publicBaseUrl}/uploads/${token}`
 * 10. Receipt evidence invariant:
 *    - receipt evidence.local_record_id = sha256 of the token (never the token itself).
 * 11. Zero environment variable reads, deep immutability with Object.freeze.
 */
const uploadLinkCreateDef = Object.freeze({
  name: 'upload_link.create',
  version: '1.0.0',
  input_schema: {
    type: 'object',
    properties: {
      conversation_id: { type: 'string', minLength: 1 },
      conversationId: { type: 'string' },
      purpose: { type: 'string', minLength: 1 },
      max_files: { type: 'integer', minimum: 1, maximum: 5 },
      ttl_seconds: { type: 'integer', minimum: 60, maximum: 86400 },
      tenant_id: { type: 'string' },
      tenantId: { type: 'string' },
      metadata: { type: 'object' }
    },
    required: [
      'conversation_id',
      'purpose'
    ],
    additionalProperties: true
  },
  output_schema: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      upload_id: { type: 'string' },
      upload_url: { type: 'string' },
      url: { type: 'string' },
      token_hash: { type: 'string' },
      expires_at: { type: 'string' },
      ttl_seconds: { type: 'integer' },
      max_files: { type: 'integer' },
      purpose: { type: 'string' },
      tenant_id: { type: 'string' },
      conversation_id: { type: 'string' },
      idempotency_key: { type: 'string' },
      data: { type: 'object' },
      code: { type: 'string' },
      message: { type: 'string' }
    },
    required: ['ok'],
    additionalProperties: false
  },
  required_permission: 'uploads:create',
  risk: 'LOW',
  confirmation_policy: 'NONE',
  timeout_ms: 5000,
  retry: {
    max_attempts: 1,
    backoff_ms: [500],
    retry_on: ['NETWORK_ERROR', 'TIMEOUT', 'CONNECTOR_ERROR']
  },
  idempotency: {
    key_fields: ['conversation_id', 'purpose']
  },
  audit_fields: ['conversation_id', 'purpose', 'max_files', 'expires_at', 'ok'],
  compensation: {
    action: null
  },
  human_approval_required: false,
  success_receipt: {
    external_ref_path: 'upload_id'
  },
  failure_receipt: {
    error_code_path: 'code'
  }
});

/**
 * Creates an in-memory test upload link storage connector.
 *
 * @param {object} [opts={}]
 * @returns {object} Storage connector
 */
function createFakeUploadLinkStorage(opts = {}) {
  const store = new Map();

  return {
    async storeLink(record) {
      if (opts.shouldFail) {
        throw new OmniError(
          opts.errorCode || 'CONNECTOR_ERROR',
          opts.errorMessage || 'Upload storage provider failure'
        );
      }
      store.set(record.upload_id, record);
      store.set(record.token_hash, record);
      return { id: record.upload_id, ...record };
    },
    async getByTokenHash(tokenHash) {
      return store.get(tokenHash) || null;
    },
    async getById(id) {
      return store.get(id) || null;
    }
  };
}

/**
 * Verifies a signed upload link token.
 *
 * @param {string} token
 * @param {object} [options={}]
 * @returns {object} Verification result { valid: boolean, ... }
 */
function verifyUploadToken(token, options = {}) {
  if (!token || typeof token !== 'string') return { valid: false, reason: 'Invalid token' };
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false, reason: 'Malformed token' };
  const [b64Payload, sig] = parts;
  const signingSecret = options.signingSecret || options.tokenSecret || 'aa_upload_link_token_secret_v1';
  let payloadStr;
  try {
    payloadStr = Buffer.from(b64Payload, 'base64url').toString('utf8');
  } catch {
    return { valid: false, reason: 'Malformed payload' };
  }
  const expectedSig = crypto.createHmac('sha256', signingSecret).update(payloadStr).digest('hex').slice(0, 32);
  try {
    if (sig.length !== expectedSig.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
      return { valid: false, reason: 'Signature mismatch' };
    }
  } catch {
    return { valid: false, reason: 'Signature mismatch' };
  }
  const segments = payloadStr.split(':');
  if (segments.length < 5) return { valid: false, reason: 'Malformed payload' };
  const tenant_id = segments[0];
  const conversation_id = segments[1];
  const purpose = segments[2];
  const max_files = segments[3];
  const expires_at_ms = parseInt(segments[4], 10);
  if (!Number.isFinite(expires_at_ms)) return { valid: false, reason: 'Malformed payload' };
  const expires_at = new Date(expires_at_ms).toISOString();

  const clock = options.clock || { now: () => new Date() };
  if (expires_at_ms < clock.now().getTime()) {
    return { valid: false, reason: 'Token expired' };
  }
  return {
    valid: true,
    tenant_id,
    conversation_id,
    purpose,
    max_files: parseInt(max_files, 10),
    expires_at
  };
}

/**
 * Factory creating an executable action handler for upload_link.create.
 *
 * @param {object} [options={}]
 * @param {object} [options.storage] - Storage connector
 * @param {object} [options.clock] - Injected clock instance { now: () => Date }
 * @param {string} [options.publicBaseUrl] - Base public URL for uploads
 * @param {string} [options.signingSecret] - Secret for token signing
 * @returns {Function} Action handler (input, ctx) => Promise<object>
 */
function createUploadLinkCreateHandler(options = {}) {
  const defaultStorage = options.storage || options.connector || createFakeUploadLinkStorage(options);
  const defaultClock = options.clock || { now: () => new Date() };

  return async function uploadLinkCreateHandler(input = {}, ctx = {}) {
    if (!input || typeof input !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'Input must be a valid non-null object');
    }

    // 1. Validate conversation_id
    const rawConvId = input.conversation_id || input.conversationId;
    if (!rawConvId || typeof rawConvId !== 'string' || rawConvId.trim().length === 0) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'conversation_id is required',
        { missing_fields: ['conversation_id'] }
      );
    }
    const conversationId = rawConvId.trim();

    // 2. Validate purpose
    if (!input.purpose || typeof input.purpose !== 'string' || input.purpose.trim().length === 0) {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'purpose is required',
        { missing_fields: ['purpose'] }
      );
    }
    const purpose = input.purpose.trim();

    // 3. Validate max_files (default 5, min 1, max 5)
    let maxFiles = 5;
    if (input.max_files !== undefined && input.max_files !== null) {
      const parsed = Number(input.max_files);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
        throw new OmniError(
          ERROR_CODES.VALIDATION_FAILED,
          'max_files must be an integer between 1 and 5',
          { invalid_field: 'max_files', value: input.max_files }
        );
      }
      maxFiles = parsed;
    }

    // 4. Validate ttl_seconds (default 86400, min 60, max 86400)
    let ttlSeconds = 86400; // 24 hours
    if (input.ttl_seconds !== undefined && input.ttl_seconds !== null) {
      const parsed = Number(input.ttl_seconds);
      if (!Number.isInteger(parsed) || parsed < 60 || parsed > 86400) {
        throw new OmniError(
          ERROR_CODES.VALIDATION_FAILED,
          'ttl_seconds must be an integer between 60 and 86400 (<= 24 hours)',
          { invalid_field: 'ttl_seconds', value: input.ttl_seconds }
        );
      }
      ttlSeconds = parsed;
    }

    // 4b. Validate metadata (cross-file journey seam: fnol.create / lead.create
    // downstream consume this as a plain object to prefill preliminary ACORD /
    // dispatch tickets -- an array or primitive here would silently corrupt
    // that prefill, so reject it at the source instead of passing it along).
    if (input.metadata !== undefined && input.metadata !== null) {
      if (typeof input.metadata !== 'object' || Array.isArray(input.metadata)) {
        throw new OmniError(
          ERROR_CODES.VALIDATION_FAILED,
          'metadata must be a plain object',
          { invalid_field: 'metadata', value: input.metadata }
        );
      }
    }

    // 5. Tenant resolution
    const tenantId = input.tenant_id
      || input.tenantId
      || (ctx.tenantCtx && (ctx.tenantCtx.tenantId || ctx.tenantCtx.tenant_id))
      || 'ten_default';

    // 6. Idempotency key
    const idempotencyKey = `${conversationId}:${purpose}`;

    // 7. Base URL
    const baseUrl = (options && (options.publicBaseUrl || (options.config && options.config.publicBaseUrl)))
      || (ctx && (ctx.publicBaseUrl || (ctx.config && ctx.config.publicBaseUrl)))
      || 'https://api.agentangel.io';

    const clock = options.clock || (ctx && ctx.clock) || defaultClock;
    const now = clock.now();
    const expiresAtMs = now.getTime() + (ttlSeconds * 1000);
    const expiresAt = new Date(expiresAtMs).toISOString();

    // 8. Generate token & signed link
    const signingSecret = (options && (options.signingSecret || options.tokenSecret))
      || (ctx && (ctx.signingSecret || ctx.tokenSecret))
      || 'aa_upload_link_token_secret_v1';

    const randomNonce = crypto.randomBytes(24).toString('hex');
    const tokenPayload = `${tenantId}:${conversationId}:${purpose}:${maxFiles}:${expiresAtMs}:${randomNonce}`;
    const tokenSig = crypto.createHmac('sha256', signingSecret).update(tokenPayload).digest('hex').slice(0, 32);
    const token = `${Buffer.from(tokenPayload).toString('base64url')}.${tokenSig}`;
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

    const uploadId = `upl_${tokenHash.slice(0, 16)}`;
    const cleanBaseUrl = String(baseUrl).replace(/\/+$/, '');
    const uploadUrl = `${cleanBaseUrl}/uploads/${token}`;

    const linkRecord = {
      upload_id: uploadId,
      token_hash: tokenHash,
      tenant_id: tenantId,
      conversation_id: conversationId,
      purpose,
      max_files: maxFiles,
      ttl_seconds: ttlSeconds,
      expires_at: expiresAt,
      created_at: now.toISOString(),
      metadata: input.metadata || {}
    };

    // 9. Storage persistence
    const storage = (ctx && (ctx.storage || ctx.connector)) || defaultStorage;
    let storedData = {};
    if (storage && typeof storage.storeLink === 'function') {
      try {
        storedData = await storage.storeLink(linkRecord);
      } catch (err) {
        if (err instanceof OmniError) throw err;
        throw new OmniError(
          'CONNECTOR_ERROR',
          `Failed to persist upload link: ${err.message}`,
          { original_error: err.message }
        );
      }
    }

    // 10. Record evidence: receipt evidence.local_record_id = sha256 of the token (never the token itself!)
    if (ctx && ctx.evidence) {
      ctx.evidence.local_record_id = tokenHash;
      ctx.evidence.purpose = purpose;
      ctx.evidence.max_files = maxFiles;
      ctx.evidence.expires_at = expiresAt;
      ctx.evidence.upload_id = uploadId;
      ctx.evidence.tenant_id = tenantId;
    }

    return Object.freeze({
      ok: true,
      upload_id: uploadId,
      upload_url: uploadUrl,
      url: uploadUrl,
      token_hash: tokenHash,
      expires_at: expiresAt,
      ttl_seconds: ttlSeconds,
      max_files: maxFiles,
      purpose,
      tenant_id: tenantId,
      conversation_id: conversationId,
      idempotency_key: idempotencyKey,
      data: storedData
    });
  };
}

module.exports = {
  uploadLinkCreateDef,
  createUploadLinkCreateHandler,
  createFakeUploadLinkStorage,
  verifyUploadToken
};
