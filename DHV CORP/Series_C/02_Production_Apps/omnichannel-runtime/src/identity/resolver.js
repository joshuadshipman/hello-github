'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { normalizePhoneE164, normalizeEmail } = require('./normalize');
const { systemClock } = require('../contracts/clock');
const { createMemoryRepos } = require('../persistence/memory');

/**
 * Deep-clones an object or value to prevent reference leakage.
 * @template T
 * @param {T} val
 * @returns {T}
 */
function clone(val) {
  if (val === undefined || val === null) return val;
  if (typeof structuredClone === 'function') {
    return structuredClone(val);
  }
  return JSON.parse(JSON.stringify(val));
}

/**
 * Recursively deep-freezes an object.
 * @template T
 * @param {T} obj
 * @returns {T}
 */
function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  Object.freeze(obj);
  for (const key of Object.getOwnPropertyNames(obj)) {
    const val = obj[key];
    if (val !== null && typeof val === 'object' && !Object.isFrozen(val)) {
      deepFreeze(val);
    }
  }
  return obj;
}

/**
 * Normalizes identifier kind and value according to canonical omnichannel standards.
 * @param {string} kind
 * @param {string} value
 * @param {Function|Object} [customNormalize]
 * @returns {{ normalizedKind: string, normalizedValue: string }}
 */
function normalizeIdentifier(kind, value, customNormalize) {
  if (!kind || typeof kind !== 'string') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'Identifier kind must be a non-empty string');
  }
  if (value === undefined || value === null) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'Identifier value is required');
  }

  const rawKind = kind.trim().toUpperCase();
  const rawValue = typeof value === 'string' ? value.trim() : String(value);

  if (typeof customNormalize === 'function') {
    const customResult = customNormalize({ kind: rawKind, value: rawValue });
    if (typeof customResult === 'string') {
      return { normalizedKind: rawKind, normalizedValue: customResult };
    }
    if (customResult && typeof customResult === 'object') {
      return {
        normalizedKind: customResult.kind || rawKind,
        normalizedValue: customResult.value || rawValue
      };
    }
  }

  if (rawKind === 'PHONE' || rawKind === 'PHONE_E164') {
    const norm = normalizePhoneE164(rawValue);
    if (!norm) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, `Invalid phone number for E.164 normalization: "${rawValue}"`);
    }
    return { normalizedKind: 'PHONE_E164', normalizedValue: norm };
  }

  if (rawKind === 'EMAIL') {
    const norm = normalizeEmail(rawValue);
    if (!norm) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, `Invalid email address format: "${rawValue}"`);
    }
    return { normalizedKind: 'EMAIL', normalizedValue: norm };
  }

  return { normalizedKind: rawKind, normalizedValue: rawValue };
}

/**
 * Creates an identity resolver instance for channel identifier resolution and customer mapping.
 * @param {Object} [opts={}]
 * @param {Object} [opts.repos] - Persistence repository handles
 * @param {Object} [opts.clock] - Clock instance
 * @param {Object} [opts.ids] - ID generator
 * @param {Function|Object} [opts.normalize] - Custom normalization override
 */
function createIdentityResolver(opts = {}) {
  const repos = opts.repos || createMemoryRepos();
  const customerRepo = repos.customers;
  const identifierRepo = repos.customer_identifiers;
  const clock = opts.clock || systemClock;
  const ids = opts.ids;
  const customNormalize = opts.normalize;

  if (!customerRepo || !identifierRepo) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'createIdentityResolver requires repos with customers and customer_identifiers');
  }

  // Mutex locks for concurrent resolveOrCreate/link operations
  const locks = new Map();

  function withLock(lockKey, fn) {
    const prev = locks.get(lockKey) || Promise.resolve();
    let release;
    const current = new Promise((resolve) => {
      release = resolve;
    });
    locks.set(lockKey, prev.then(() => current));

    return prev.then(async () => {
      try {
        return await fn();
      } finally {
        release();
      }
    });
  }

  function generateId(prefix) {
    if (ids && typeof ids.newId === 'function') {
      return ids.newId(prefix);
    }
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
  }

  function getTimestamp() {
    if (clock && typeof clock.iso === 'function') {
      return clock.iso();
    }
    if (clock && typeof clock.now === 'function') {
      return clock.now().toISOString();
    }
    return new Date().toISOString();
  }

  /**
   * Helper to find an identifier document in a tenant.
   */
  async function findIdentifierDoc(tenantId, normKind, normValue) {
    const docs = await identifierRepo.query(tenantId);
    if (!Array.isArray(docs)) return null;
    return docs.find((d) => d.kind === normKind && d.value === normValue) || null;
  }

  /**
   * Finds a customer by an identifier within a tenant.
   * @param {string} tenantId
   * @param {Object|string} identifierOrKind
   * @param {string} [maybeValue]
   * @returns {Promise<Record<string, any>|null>}
   */
  async function findCustomer(tenantId, identifierOrKind, maybeValue) {
    if (!tenantId || typeof tenantId !== 'string') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'tenantId must be a non-empty string');
    }

    const kind = typeof identifierOrKind === 'object' ? identifierOrKind.kind : identifierOrKind;
    const value = typeof identifierOrKind === 'object' ? identifierOrKind.value : maybeValue;

    const { normalizedKind, normalizedValue } = normalizeIdentifier(kind, value, customNormalize);
    const idDoc = await findIdentifierDoc(tenantId, normalizedKind, normalizedValue);
    if (!idDoc || !idDoc.customer_id) {
      return null;
    }

    const customer = await customerRepo.get(tenantId, idDoc.customer_id);
    return customer ? deepFreeze(clone(customer)) : null;
  }

  /**
   * Resolves an existing customer by channel identifier, or creates a new customer if none exists.
   * Concurrent calls for the same identifier serialize cleanly.
   * @param {string} tenantId
   * @param {Object} identifier
   * @param {string} identifier.kind
   * @param {string} identifier.value
   * @param {boolean} [identifier.verified=false]
   * @param {Record<string, any>} [identifier.metadata={}]
   * @returns {Promise<{ customer: Record<string, any>, identifier: Record<string, any>, identifierRecord: Record<string, any>, created: boolean }>}
   */
  async function resolveOrCreate(tenantId, identifier) {
    if (!tenantId || typeof tenantId !== 'string') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'tenantId must be a non-empty string');
    }
    if (!identifier || typeof identifier !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'identifier must be an object with kind and value');
    }

    const { kind, value, verified = false, metadata = {} } = identifier;
    const { normalizedKind, normalizedValue } = normalizeIdentifier(kind, value, customNormalize);

    const lockKey = `${tenantId}:${normalizedKind}:${normalizedValue}`;

    return withLock(lockKey, async () => {
      // 1. Check if identifier already exists
      const existingId = await findIdentifierDoc(tenantId, normalizedKind, normalizedValue);
      if (existingId && existingId.customer_id) {
        const existingCustomer = await customerRepo.get(tenantId, existingId.customer_id);
        if (existingCustomer) {
          const frozenCustomer = deepFreeze(clone(existingCustomer));
          const frozenId = deepFreeze(clone(existingId));
          return {
            customer: frozenCustomer,
            identifier: frozenId,
            identifierRecord: frozenId,
            created: false
          };
        }
      }

      // 2. Create new customer
      const customerId = generateId('cus');
      const now = getTimestamp();
      const customerDoc = {
        customer_id: customerId,
        tenant_id: tenantId,
        status: 'ACTIVE',
        created_at: now,
        updated_at: now
      };

      // 3. Create identifier record
      const identifierId = generateId('cid');
      const idRecord = {
        identifier_id: identifierId,
        customer_id: customerId,
        tenant_id: tenantId,
        kind: normalizedKind,
        value: normalizedValue,
        raw_value: String(value),
        verified: Boolean(verified),
        metadata: clone(metadata || {}),
        created_at: now,
        updated_at: now
      };

      // Persist in repository
      await customerRepo.put(tenantId, customerDoc);
      await identifierRepo.put(tenantId, idRecord);

      const frozenCustomer = deepFreeze(clone(customerDoc));
      const frozenId = deepFreeze(clone(idRecord));

      return {
        customer: frozenCustomer,
        identifier: frozenId,
        identifierRecord: frozenId,
        created: true
      };
    });
  }

  /**
   * Links a new channel identifier to an existing customer.
   * If identifier is already owned by another customer, returns { conflict: { existing_customer_id } } and leaves state unchanged.
   * Prohibits unverified CHAT_ANON_ID linking to PHONE/EMAIL.
   * @param {string} tenantId
   * @param {string} customerId
   * @param {Object} identifier
   * @param {string} identifier.kind
   * @param {string} identifier.value
   * @param {boolean} [identifier.verified=false]
   * @param {Record<string, any>} [identifier.metadata={}]
   * @returns {Promise<{ linked: boolean, identifier?: Record<string, any>, identifierRecord?: Record<string, any>, conflict?: { existing_customer_id: string } }>}
   */
  async function link(tenantId, customerId, identifier) {
    if (!tenantId || typeof tenantId !== 'string') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'tenantId must be a non-empty string');
    }
    if (!customerId || typeof customerId !== 'string') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'customerId must be a non-empty string');
    }
    if (!identifier || typeof identifier !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'identifier must be an object with kind and value');
    }

    const { kind, value, verified = false, metadata = {} } = identifier;
    const { normalizedKind, normalizedValue } = normalizeIdentifier(kind, value, customNormalize);

    const lockKey = `${tenantId}:${normalizedKind}:${normalizedValue}`;

    return withLock(lockKey, async () => {
      // 1. Verify customer exists
      const customer = await customerRepo.get(tenantId, customerId);
      if (!customer) {
        throw new OmniError(ERROR_CODES.NOT_FOUND, `Customer "${customerId}" not found in tenant "${tenantId}"`);
      }

      // 2. Protection: CHAT_ANON_ID never links to PHONE/EMAIL without verified=true
      const existingCustomerIds = await identifierRepo.query(tenantId);
      const customerIdentifiers = Array.isArray(existingCustomerIds)
        ? existingCustomerIds.filter((d) => d.customer_id === customerId)
        : [];

      const isAnonOnly = customerIdentifiers.length > 0 &&
        customerIdentifiers.every((d) => d.kind === 'CHAT_ANON_ID');
      const isTargetPhoneOrEmail = normalizedKind === 'PHONE_E164' || normalizedKind === 'EMAIL';

      if (isAnonOnly && isTargetPhoneOrEmail && !verified) {
        throw new OmniError(
          ERROR_CODES.PERMISSION_DENIED,
          'CHAT_ANON_ID cannot be linked to PHONE or EMAIL without verified=true'
        );
      }

      // Also protect existing PHONE/EMAIL customer from unverified CHAT_ANON_ID claiming it
      if (normalizedKind === 'CHAT_ANON_ID' && !verified && customerIdentifiers.some((d) => d.kind === 'PHONE_E164' || d.kind === 'EMAIL')) {
        throw new OmniError(
          ERROR_CODES.PERMISSION_DENIED,
          'Unverified CHAT_ANON_ID cannot be linked to an existing customer with verified credentials'
        );
      }

      // 3. Check if identifier is already registered
      const existingId = await findIdentifierDoc(tenantId, normalizedKind, normalizedValue);
      if (existingId) {
        if (existingId.customer_id === customerId) {
          // Already linked to this customer
          const frozenId = deepFreeze(clone(existingId));
          return {
            linked: true,
            identifier: frozenId,
            identifierRecord: frozenId
          };
        }

        // Owned by a DIFFERENT customer -> return conflict without mutating
        return {
          conflict: {
            existing_customer_id: existingId.customer_id
          }
        };
      }

      // 4. Create new link
      const identifierId = generateId('cid');
      const now = getTimestamp();
      const idRecord = {
        identifier_id: identifierId,
        customer_id: customerId,
        tenant_id: tenantId,
        kind: normalizedKind,
        value: normalizedValue,
        raw_value: String(value),
        verified: Boolean(verified),
        metadata: clone(metadata || {}),
        created_at: now,
        updated_at: now
      };

      await identifierRepo.put(tenantId, idRecord);
      const frozenId = deepFreeze(clone(idRecord));

      return {
        linked: true,
        identifier: frozenId,
        identifierRecord: frozenId
      };
    });
  }

  return {
    resolveOrCreate,
    link,
    findCustomer
  };
}

module.exports = {
  createIdentityResolver,
  normalizeIdentifier
};
