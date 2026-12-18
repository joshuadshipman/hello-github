'use strict';

const crypto = require('crypto');
const { base64UrlEncode, base64UrlDecode } = require('../../security/signed_token');
const { createIdentityResolver } = require('../../identity/resolver');
const { createMemoryRepos } = require('../../persistence/memory');

/**
 * Creates a signed JWT identity assertion for testing or host generation.
 *
 * @param {object} payload - Claims (sub, aud, exp, email, phone, etc.)
 * @param {string} secret - Tenant widget secret
 * @param {object} [headerOverrides={}] - Header overrides (e.g. alg: "none", "HS512")
 * @returns {string} Signed or unsigned JWT
 */
function createIdentityAssertion(payload, secret, headerOverrides = {}) {
  const header = { alg: 'HS256', typ: 'JWT', ...headerOverrides };
  const headerEnc = base64UrlEncode(JSON.stringify(header));
  const payloadEnc = base64UrlEncode(JSON.stringify(payload));
  const dataToSign = `${headerEnc}.${payloadEnc}`;

  if (header.alg === 'none') {
    return `${dataToSign}.`;
  }

  if (header.alg === 'HS512') {
    const sig = crypto.createHmac('sha512', secret).update(dataToSign).digest('base64url');
    return `${dataToSign}.${sig}`;
  }

  if (header.alg === 'RS256') {
    // Return dummy or signature for test purposes
    return `${dataToSign}.dummy_rs256_sig`;
  }

  const sig = crypto.createHmac('sha256', secret).update(dataToSign).digest('base64url');
  return `${dataToSign}.${sig}`;
}

/**
 * Resolves the tenant's widget secret from request or dependencies.
 *
 * @param {object} req - Express request
 * @param {string} tenantId - Tenant ID
 * @param {object} deps - Route dependencies
 * @returns {string|null}
 */
function resolveTenantWidgetSecret(req, tenantId, deps = {}) {
  if (typeof deps.getTenantWidgetSecret === 'function') {
    return deps.getTenantWidgetSecret(tenantId);
  }
  if (deps.tenantWidgetSecrets && deps.tenantWidgetSecrets[tenantId]) {
    return deps.tenantWidgetSecrets[tenantId];
  }
  if (deps.widgetSecret) {
    return deps.widgetSecret;
  }
  if (deps.tenantWidgetSecret) {
    return deps.tenantWidgetSecret;
  }

  if (req) {
    if (req.widget_secret) return req.widget_secret;
    if (req.tenant_widget_secret) return req.tenant_widget_secret;
    if (req.widget_config && (req.widget_config.widget_secret || req.widget_config.secret)) {
      return req.widget_config.widget_secret || req.widget_config.secret;
    }
    if (req.tenant && req.tenant.widget_config && req.tenant.widget_config.widget_secret) {
      return req.tenant.widget_config.widget_secret;
    }
    if (req.tenantConfig && req.tenantConfig.widget_config && req.tenantConfig.widget_config.widget_secret) {
      return req.tenantConfig.widget_config.widget_secret;
    }
    if (req.headers) {
      const headerSecret = req.headers['x-tenant-widget-secret'] || req.headers['x-widget-secret'];
      if (typeof headerSecret === 'string' && headerSecret.length > 0) {
        return headerSecret;
      }
    }
  }

  return null;
}

/**
 * Validates and decodes an identity assertion JWT.
 *
 * Rejection criteria:
 * - alg != HS256 (rejects "none", HS512, RS256, etc. with 401)
 * - Wrong signature (signed with another secret or tampered)
 * - Missing sub
 * - aud != tenantId
 * - Missing exp or exp not a number
 * - Expired exp (exp < now)
 * - exp > 300 seconds ahead (exp - now > 300)
 *
 * @param {string} token
 * @param {string} secret
 * @param {string} expectedTenantId
 * @param {object} [opts={}]
 * @returns {{ valid: boolean, status?: number, error?: string, message?: string, payload?: object }}
 */
function verifyIdentityAssertion(token, secret, expectedTenantId, opts = {}) {
  if (typeof token !== 'string' || token.trim().length === 0) {
    return {
      valid: false,
      status: 401,
      error: 'unauthorized',
      message: 'Identity assertion must be a non-empty string'
    };
  }

  if (!secret || typeof secret !== 'string') {
    return {
      valid: false,
      status: 401,
      error: 'unauthorized',
      message: 'Widget secret is not configured for tenant'
    };
  }

  const parts = token.trim().split('.');
  if (parts.length !== 3 && parts.length !== 2) {
    return {
      valid: false,
      status: 401,
      error: 'unauthorized',
      message: 'Malformed identity assertion JWT'
    };
  }

  const [headerEnc, payloadEnc, sig] = parts;

  // 1. Decode header
  let header;
  try {
    header = JSON.parse(base64UrlDecode(headerEnc));
  } catch (_) {
    return {
      valid: false,
      status: 401,
      error: 'unauthorized',
      message: 'Malformed JWT header'
    };
  }

  if (!header || typeof header !== 'object') {
    return {
      valid: false,
      status: 401,
      error: 'unauthorized',
      message: 'Invalid JWT header object'
    };
  }

  // Reject alg: "none", HS512, RS256 with 401. Only HS256 is permitted.
  if (header.alg !== 'HS256') {
    return {
      valid: false,
      status: 401,
      error: 'unauthorized',
      message: `Prohibited algorithm '${header.alg}', only HS256 is accepted`
    };
  }

  if (parts.length !== 3) {
    return {
      valid: false,
      status: 401,
      error: 'unauthorized',
      message: 'Missing JWT signature'
    };
  }

  // 2. Verify signature
  const dataToSign = `${headerEnc}.${payloadEnc}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(dataToSign).digest('base64url');

  if (
    !sig ||
    sig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))
  ) {
    return {
      valid: false,
      status: 401,
      error: 'unauthorized',
      message: 'Invalid signature on identity assertion'
    };
  }

  // 3. Decode payload
  let payload;
  try {
    payload = JSON.parse(base64UrlDecode(payloadEnc));
  } catch (_) {
    return {
      valid: false,
      status: 401,
      error: 'unauthorized',
      message: 'Malformed JWT payload'
    };
  }

  if (!payload || typeof payload !== 'object') {
    return {
      valid: false,
      status: 401,
      error: 'unauthorized',
      message: 'Invalid JWT payload object'
    };
  }

  // Validate sub
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.trim().length === 0) {
    return {
      valid: false,
      status: 401,
      error: 'unauthorized',
      message: 'Missing or empty sub claim'
    };
  }

  // Validate aud
  if (payload.aud !== expectedTenantId) {
    return {
      valid: false,
      status: 401,
      error: 'unauthorized',
      message: `Audience '${payload.aud}' does not match tenant '${expectedTenantId}'`
    };
  }

  // Validate exp
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    return {
      valid: false,
      status: 401,
      error: 'unauthorized',
      message: 'Missing or non-numeric exp claim'
    };
  }

  const nowSec = opts.clock && typeof opts.clock.now === 'function'
    ? Math.floor(opts.clock.now().getTime() / 1000)
    : Math.floor(Date.now() / 1000);

  if (nowSec > payload.exp) {
    return {
      valid: false,
      status: 401,
      error: 'unauthorized',
      message: 'Identity assertion has expired'
    };
  }

  // Reject exp > 300 seconds ahead with 401
  if (payload.exp - nowSec > 300) {
    return {
      valid: false,
      status: 401,
      error: 'unauthorized',
      message: 'Identity assertion lifetime exceeds 300 seconds limit'
    };
  }

  return { valid: true, payload };
}

/**
 * Handles identity resolution, customer creation/update with PARTIAL verification,
 * identifier linking, and conflict detection for an authenticated chat session.
 *
 * @param {object} params
 * @param {string} params.tenantId
 * @param {object} params.payload - Verified JWT payload
 * @param {string} [params.anonId]
 * @param {object} [params.repos]
 * @param {object} [params.resolver]
 * @param {object} [params.clock]
 * @returns {Promise<{
 *   customerId: string,
 *   customer: object,
 *   hasConflict: boolean,
 *   conflictDetails?: object,
 *   linkedIdentifiers: Array<object>
 * }>}
 */
async function processIdentityAssertion({ tenantId, payload, anonId, repos, resolver, clock }) {
  const activeRepos = repos || createMemoryRepos();
  const activeResolver = resolver || createIdentityResolver({ repos: activeRepos, clock });

  // 1. Resolve or create customer by host identity (HOST_SUB)
  const hostSub = String(payload.sub).trim();
  const subRes = await activeResolver.resolveOrCreate(tenantId, {
    kind: 'HOST_SUB',
    value: hostSub,
    verified: true
  });

  const customerId = subRes.customer.customer_id;
  let customer = subRes.customer;

  // 2. Set customer verification state to PARTIAL
  if (activeRepos.customers && typeof activeRepos.customers.get === 'function') {
    const existingCust = await activeRepos.customers.get(tenantId, customerId);
    if (existingCust) {
      const updatedCust = {
        ...existingCust,
        verification_state: 'PARTIAL',
        verification_level: 'PARTIAL',
        verificationLevel: 'PARTIAL',
        updated_at: clock && typeof clock.iso === 'function' ? clock.iso() : new Date().toISOString()
      };
      await activeRepos.customers.put(tenantId, updatedCust);
      customer = updatedCust;
    }
  } else {
    customer = {
      ...customer,
      verification_state: 'PARTIAL',
      verification_level: 'PARTIAL',
      verificationLevel: 'PARTIAL'
    };
  }

  // 3. Link email and phone identifiers with verified: true
  let hasConflict = false;
  let conflictDetails = null;
  const linkedIdentifiers = [];

  if (payload.email && typeof payload.email === 'string' && payload.email.trim().length > 0) {
    const emailLink = await activeResolver.link(tenantId, customerId, {
      kind: 'EMAIL',
      value: payload.email.trim(),
      verified: true
    });

    if (emailLink && emailLink.conflict) {
      hasConflict = true;
      conflictDetails = emailLink.conflict;
    } else if (emailLink && emailLink.identifier) {
      linkedIdentifiers.push(emailLink.identifier);
    }
  }

  if (payload.phone && typeof payload.phone === 'string' && payload.phone.trim().length > 0) {
    const phoneLink = await activeResolver.link(tenantId, customerId, {
      kind: 'PHONE_E164',
      value: payload.phone.trim(),
      verified: true
    });

    if (phoneLink && phoneLink.conflict) {
      hasConflict = true;
      conflictDetails = phoneLink.conflict;
    } else if (phoneLink && phoneLink.identifier) {
      linkedIdentifiers.push(phoneLink.identifier);
    }
  }

  // If anonId was provided, link it as well if not already linked
  if (anonId && typeof anonId === 'string' && anonId.trim().length > 0) {
    try {
      await activeResolver.link(tenantId, customerId, {
        kind: 'CHAT_ANON_ID',
        value: anonId.trim(),
        verified: true
      });
    } catch (_) {
      // Ignored for secondary anonymous links
    }
  }

  return {
    customerId,
    customer,
    hasConflict,
    conflictDetails,
    linkedIdentifiers
  };
}

module.exports = {
  createIdentityAssertion,
  resolveTenantWidgetSecret,
  verifyIdentityAssertion,
  processIdentityAssertion
};
