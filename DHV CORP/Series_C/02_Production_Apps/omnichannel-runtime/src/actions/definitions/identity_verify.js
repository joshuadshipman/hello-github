'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../../contracts/errors');
const { systemClock } = require('../../contracts/clock');

const EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const MAX_ATTEMPTS = 3;
const LOCK_DURATION_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Canonical Action Definition for identity.verify (OMNI-ACT-011).
 *
 * Invariants & Contract:
 * 1. Generates 6-digit one-time code (crypto.randomInt(100000, 1000000)).
 * 2. Stored at rest as salted SHA-256 hash (crypto.createHash('sha256').update(salt + ':' + code)).
 * 3. Plaintext code is NEVER logged or placed in events, receipts, or storage.
 * 4. Expiry window: 10 minutes.
 * 5. Max 3 attempts, followed by a 30-minute lockout.
 * 6. On success: sets customer.verification_state = 'VERIFIED' and identifier.verified = true.
 */
const identityVerifyDef = Object.freeze({
  name: 'identity.verify',
  version: '1.0.0',
  input_schema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['start', 'check']
      },
      channel: {
        type: 'string',
        enum: ['SMS', 'EMAIL']
      },
      target: {
        type: 'string'
      },
      code: {
        type: 'string'
      },
      customerId: {
        type: 'string'
      },
      customer_id: {
        type: 'string'
      },
      tenantId: {
        type: 'string'
      },
      tenant_id: {
        type: 'string'
      },
      identifier: {
        type: 'string'
      }
    },
    additionalProperties: true
  },
  output_schema: {
    type: 'object',
    properties: {
      status: {
        type: 'string',
        enum: ['PENDING', 'VERIFIED', 'FAILED', 'LOCKED', 'EXPIRED', 'NO_CHALLENGE']
      },
      verified: {
        type: 'boolean'
      },
      locked: {
        type: 'boolean'
      },
      expired: {
        type: 'boolean'
      },
      attempts_remaining: {
        type: 'integer',
        minimum: 0
      },
      channel: {
        type: 'string'
      },
      customer_id: {
        oneOf: [{ type: 'string' }, { type: 'null' }]
      },
      expires_at: {
        oneOf: [{ type: 'string' }, { type: 'null' }]
      },
      lock_expires_at: {
        oneOf: [{ type: 'string' }, { type: 'null' }]
      },
      message: {
        type: 'string'
      }
    },
    required: ['status'],
    additionalProperties: false
  },
  required_permission: 'identity:verify',
  risk: 'LOW',
  confirmation_policy: 'NONE',
  timeout_ms: 5000,
  retry: {
    max_attempts: 0,
    backoff_ms: [],
    retry_on: []
  },
  idempotency: {
    key_fields: ['action', 'channel', 'target', 'customerId']
  },
  audit_fields: ['action', 'channel', 'status', 'verified'],
  compensation: {
    action: null
  },
  human_approval_required: false,
  success_receipt: {
    external_ref_path: 'customer_id'
  },
  failure_receipt: {
    error_code_path: 'error.code'
  }
});

/**
 * Creates an in-memory verification challenge store.
 */
function createInMemoryVerificationStore() {
  const records = new Map();

  return {
    get(tenantId, customerId, target) {
      if (customerId && records.has(`${tenantId}:cust:${customerId}`)) {
        return records.get(`${tenantId}:cust:${customerId}`);
      }
      if (target && records.has(`${tenantId}:tgt:${target}`)) {
        return records.get(`${tenantId}:tgt:${target}`);
      }
      for (const rec of records.values()) {
        if (rec.tenantId === tenantId && !rec.verified) {
          if (!customerId && !target) return rec;
        }
      }
      return null;
    },
    save(record) {
      if (record.customerId) {
        records.set(`${record.tenantId}:cust:${record.customerId}`, record);
      }
      if (record.target) {
        records.set(`${record.tenantId}:tgt:${record.target}`, record);
      }
      records.set(`${record.tenantId}:last`, record);
    },
    clear(tenantId, customerId, target) {
      if (customerId) records.delete(`${tenantId}:cust:${customerId}`);
      if (target) records.delete(`${tenantId}:tgt:${target}`);
      records.delete(`${tenantId}:last`);
    }
  };
}

/**
 * Masks destination target for privacy-safe evidence recording.
 *
 * @param {string|null} target
 * @returns {string|null}
 */
function maskTarget(target) {
  if (!target || typeof target !== 'string') return null;
  const trimmed = target.trim();
  if (trimmed.includes('@')) {
    const [user, domain] = trimmed.split('@');
    if (user.length <= 2) return `*@${domain}`;
    return `${user[0]}***${user[user.length - 1]}@${domain}`;
  }
  if (trimmed.length > 6) {
    return `${trimmed.slice(0, 4)}***${trimmed.slice(-2)}`;
  }
  if (trimmed.length > 4) {
    return `${trimmed.slice(0, 2)}***${trimmed.slice(-2)}`;
  }
  return '***';
}

/**
 * Resolves millisecond timestamp from clock or Date.
 */
function getNowMs(clock) {
  if (clock && typeof clock.now === 'function') {
    const val = clock.now();
    if (val instanceof Date) return val.getTime();
    if (typeof val === 'number') return val;
    return new Date(val).getTime();
  }
  return Date.now();
}

/**
 * Factory creating an executable action handler for identity verification.
 *
 * @param {object} [options={}]
 * @param {object} [options.store] - Challenge state store
 * @param {Function|object} [options.sender] - Injected OTP sender
 * @param {object} [options.clock] - Injected clock (defaults to systemClock)
 * @param {object} [options.crypto] - Injected crypto module
 * @param {object} [options.connector] - Pre-configured SystemOfRecord connector
 * @param {number} [options.expiryMs=600000] - OTP expiration window (ms)
 * @param {number} [options.lockDurationMs=1800000] - Lockout duration window (ms)
 * @returns {Function} Action handler (input, ctx) => Promise<object>
 */
function createIdentityVerifyHandler(options = {}) {
  const defaultStore = options.store || createInMemoryVerificationStore();
  const defaultSender = options.sender || null;
  const clock = options.clock || systemClock;
  const cryptoModule = options.crypto || crypto;
  const expiryMs = options.expiryMs || EXPIRY_MS;
  const lockDurationMs = options.lockDurationMs || LOCK_DURATION_MS;

  return async function identityVerifyHandler(input = {}, ctx = {}) {
    const store = (ctx && ctx.store) || defaultStore;
    const sender = (ctx && ctx.sender) || defaultSender;
    const connector = (ctx && ctx.connector) || options.connector || null;

    const tenantId = input.tenantId
      || input.tenant_id
      || (ctx.tenantCtx && (ctx.tenantCtx.tenantId || ctx.tenantCtx.tenant_id))
      || 'ten_default';

    const customerId = input.customerId
      || input.customer_id
      || (ctx.customer && ctx.customer.id)
      || (ctx.tenantCtx && ctx.tenantCtx.customerId)
      || null;

    const target = input.target
      || input.phone
      || input.email
      || (ctx.customer && (input.channel === 'EMAIL' ? ctx.customer.email : ctx.customer.phone))
      || null;

    const subAction = (input.action || (input.code !== undefined ? 'check' : 'start')).toLowerCase();
    const nowMs = getNowMs(clock);

    // MODE 1: START
    if (subAction === 'start' || subAction === 'send' || subAction === 'request') {
      const channel = input.channel ? String(input.channel).toUpperCase() : null;
      if (!channel || (channel !== 'SMS' && channel !== 'EMAIL')) {
        throw new OmniError(
          ERROR_CODES.VALIDATION_FAILED,
          'channel must be SMS or EMAIL to start verification'
        );
      }

      // Check if this entity is currently locked
      const existing = store.get(tenantId, customerId, target);
      if (existing && existing.lockedUntil && nowMs < existing.lockedUntil) {
        if (ctx.evidence) {
          ctx.evidence.status = 'LOCKED';
          ctx.evidence.locked = true;
        }
        return {
          status: 'LOCKED',
          verified: false,
          locked: true,
          attempts_remaining: 0,
          lock_expires_at: new Date(existing.lockedUntil).toISOString(),
          message: 'Account is locked due to too many failed attempts'
        };
      }

      // Generate 6-digit one-time code
      const code = String(cryptoModule.randomInt(100000, 1000000));
      const salt = cryptoModule.randomBytes(16).toString('hex');
      const hash = cryptoModule.createHash('sha256').update(`${salt}:${code}`).digest('hex');

      const expiresAt = nowMs + expiryMs;
      const record = {
        tenantId,
        customerId,
        channel,
        target,
        salt,
        hash,
        createdAt: nowMs,
        expiresAt,
        attempts: 0,
        lockedUntil: null,
        verified: false
      };

      store.save(record);

      // Transmit code through injected sender (Plaintext NEVER stored)
      if (sender) {
        const payload = {
          channel,
          target,
          code,
          tenantId,
          customerId
        };
        if (typeof sender.send === 'function') {
          await sender.send(payload);
        } else if (typeof sender === 'function') {
          await sender(payload);
        }
      }

      // Record non-PII evidence
      if (ctx.evidence) {
        ctx.evidence.action = 'start';
        ctx.evidence.channel = channel;
        ctx.evidence.target_masked = maskTarget(target);
        ctx.evidence.status = 'PENDING';
      }

      return {
        status: 'PENDING',
        channel,
        attempts_remaining: MAX_ATTEMPTS,
        expires_at: new Date(expiresAt).toISOString()
      };
    }

    // MODE 2: CHECK
    if (subAction === 'check' || subAction === 'verify') {
      if (input.code === undefined || input.code === null || String(input.code).trim() === '') {
        throw new OmniError(
          ERROR_CODES.VALIDATION_FAILED,
          'code is required for verification check'
        );
      }

      const record = store.get(tenantId, customerId, target);
      if (!record) {
        if (ctx.evidence) {
          ctx.evidence.status = 'NO_CHALLENGE';
        }
        return {
          status: 'NO_CHALLENGE',
          verified: false,
          message: 'No active verification challenge found'
        };
      }

      // Check active lockout
      if (record.lockedUntil && nowMs < record.lockedUntil) {
        if (ctx.evidence) {
          ctx.evidence.status = 'LOCKED';
          ctx.evidence.locked = true;
        }
        return {
          status: 'LOCKED',
          verified: false,
          locked: true,
          attempts_remaining: 0,
          lock_expires_at: new Date(record.lockedUntil).toISOString(),
          message: 'Account is locked due to too many failed attempts'
        };
      }

      // Check expiration
      if (nowMs > record.expiresAt) {
        if (ctx.evidence) {
          ctx.evidence.status = 'EXPIRED';
          ctx.evidence.expired = true;
        }
        return {
          status: 'EXPIRED',
          verified: false,
          expired: true,
          message: 'Verification code has expired'
        };
      }

      const candidateCode = String(input.code).trim();
      const candidateHash = cryptoModule
        .createHash('sha256')
        .update(`${record.salt}:${candidateCode}`)
        .digest('hex');

      // Successful verification
      if (candidateHash === record.hash) {
        record.verified = true;
        store.save(record);

        // Invariant: On success sets customer.verification_state = 'VERIFIED' and identifier.verified = true
        if (ctx.customer) {
          ctx.customer.verification_state = 'VERIFIED';
          if (typeof ctx.customer.identifier === 'object' && ctx.customer.identifier !== null) {
            ctx.customer.identifier.verified = true;
          } else {
            ctx.customer.identifier = { verified: true };
          }
        }

        if (input.customer && typeof input.customer === 'object') {
          input.customer.verification_state = 'VERIFIED';
          if (typeof input.customer.identifier === 'object' && input.customer.identifier !== null) {
            input.customer.identifier.verified = true;
          } else {
            input.customer.identifier = { verified: true };
          }
        }

        if (ctx.identifier && typeof ctx.identifier === 'object') {
          ctx.identifier.verified = true;
        }

        if (ctx.session && ctx.session.customer) {
          ctx.session.customer.verification_state = 'VERIFIED';
          if (!ctx.session.customer.identifier) ctx.session.customer.identifier = {};
          ctx.session.customer.identifier.verified = true;
        }

        const resolvedCustId = record.customerId || customerId;
        if (connector && typeof connector.findCustomer === 'function' && resolvedCustId) {
          try {
            const res = await connector.findCustomer({ id: resolvedCustId }, ctx.tenantCtx);
            if (res && res.data && res.data.customer) {
              res.data.customer.verification_state = 'VERIFIED';
              if (typeof res.data.customer.identifier === 'object' && res.data.customer.identifier !== null) {
                res.data.customer.identifier.verified = true;
              } else {
                res.data.customer.identifier = { verified: true };
              }
            }
          } catch (_) {
            // Non-fatal if customer record absent from connector
          }
        }

        if (typeof options.updateCustomer === 'function' && resolvedCustId) {
          try {
            await options.updateCustomer(resolvedCustId, {
              verification_state: 'VERIFIED',
              verified: true
            });
          } catch (_) {
            // Non-fatal
          }
        }

        if (ctx.evidence) {
          ctx.evidence.action = 'check';
          ctx.evidence.status = 'VERIFIED';
          ctx.evidence.verified = true;
          ctx.evidence.attempts = record.attempts;
        }

        return {
          status: 'VERIFIED',
          verified: true,
          customer_id: resolvedCustId
        };
      }

      // Mismatched code: increment attempts
      record.attempts = (record.attempts || 0) + 1;

      if (record.attempts >= MAX_ATTEMPTS) {
        record.lockedUntil = nowMs + lockDurationMs;
        store.save(record);

        if (ctx.evidence) {
          ctx.evidence.action = 'check';
          ctx.evidence.status = 'LOCKED';
          ctx.evidence.locked = true;
          ctx.evidence.attempts = record.attempts;
        }

        return {
          status: 'LOCKED',
          verified: false,
          locked: true,
          attempts_remaining: 0,
          lock_expires_at: new Date(record.lockedUntil).toISOString(),
          message: 'Verification locked due to 3 failed attempts'
        };
      }

      store.save(record);

      if (ctx.evidence) {
        ctx.evidence.action = 'check';
        ctx.evidence.status = 'FAILED';
        ctx.evidence.attempts = record.attempts;
      }

      return {
        status: 'FAILED',
        verified: false,
        locked: false,
        attempts_remaining: MAX_ATTEMPTS - record.attempts,
        message: 'Invalid verification code'
      };
    }

    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Unsupported identity.verify action: "${input.action}"`
    );
  };
}

module.exports = {
  identityVerifyDef,
  createIdentityVerifyHandler,
  createInMemoryVerificationStore,
  maskTarget,
  EXPIRY_MS,
  MAX_ATTEMPTS,
  LOCK_DURATION_MS
};
