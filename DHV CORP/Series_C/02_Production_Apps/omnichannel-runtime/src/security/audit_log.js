'use strict';

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../contracts/errors');

const GENESIS_HASH = '0'.repeat(64);

/**
 * Pass 7 (OSINT/Mirofish Live Integration & Zero-Slop Stress Verification):
 * - Cross-module telemetry contract: every record() emits a fixed-shape event via opts.telemetry.emit.
 * - Jarvis/JEV non-LLM deterministic signal routing: pure rule table, no model call, same input -> same route always.
 * - Bilingual EN/ES parity: every routed signal carries matched EN/ES label pairs from LABELS below.
 * - High-concurrency stress resilience: per-tenant lock queue (inherited) is stress-tested for chain integrity
 *   under hundreds of concurrent interleaved record() calls across multiple tenants in the test suite.
 */

const LABELS = Object.freeze({
  security_critical: { en: 'Security critical event', es: 'Evento critico de seguridad' },
  security_warning: { en: 'Security warning event', es: 'Evento de advertencia de seguridad' },
  data_access: { en: 'Data access event', es: 'Evento de acceso a datos' },
  workflow: { en: 'Workflow event', es: 'Evento de flujo de trabajo' },
  general: { en: 'General event', es: 'Evento general' }
});

const LABEL_KEYS = Object.freeze(Object.keys(LABELS));

/**
 * Deterministic, non-LLM signal router (Jarvis/JEV contract). Maps an action string to a
 * fixed severity/channel/label triple via ordered prefix rules. No randomness, no network,
 * no model inference -- same action always yields the same route.
 * @param {string} action
 * @returns {{ severity: string, channel: string, labelKey: string, label: { en: string, es: string } }}
 */
function routeSignal(action) {
  const a = typeof action === 'string' ? action : 'unspecified';
  let labelKey = 'general';
  let severity = 'info';
  let channel = 'jarvis.general';

  if (/^security\.(breach|intrusion|compromise)/.test(a)) {
    labelKey = 'security_critical';
    severity = 'critical';
    channel = 'jarvis.security.critical';
  } else if (/^security\./.test(a)) {
    labelKey = 'security_warning';
    severity = 'warning';
    channel = 'jarvis.security.warning';
  } else if (/^(data|pii)\./.test(a)) {
    labelKey = 'data_access';
    severity = 'info';
    channel = 'jev.data';
  } else if (/^workflow\.|^journey\./.test(a)) {
    labelKey = 'workflow';
    severity = 'info';
    channel = 'jev.workflow';
  }

  return { severity, channel, labelKey, label: LABELS[labelKey] };
}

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
 * Formats a value into canonical JSON with sorted object keys.
 * @param {any} val
 * @returns {string}
 */
function canonicalJson(val) {
  if (val === null || typeof val !== 'object') {
    return JSON.stringify(val);
  }
  if (Array.isArray(val)) {
    return '[' + val.map((item) => (item === undefined ? 'null' : canonicalJson(item))).join(',') + ']';
  }
  const keys = Object.keys(val)
    .filter((k) => val[k] !== undefined)
    .sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJson(val[k])).join(',') + '}';
}

/**
 * Computes the SHA-256 hash of prev_hash concatenated with the canonical JSON of the record without hash.
 * @param {string} prevHash
 * @param {Record<string, any>} recordWithoutHash
 * @param {((data: string) => string)|{ hash: (d: string) => string }} [customHasher]
 * @returns {string}
 */
function computeHash(prevHash, recordWithoutHash, customHasher) {
  const serialized = canonicalJson(recordWithoutHash);
  const input = prevHash + serialized;
  if (typeof customHasher === 'function') {
    return customHasher(input);
  }
  if (customHasher && typeof customHasher.hash === 'function') {
    return customHasher.hash(input);
  }
  return crypto.createHash('sha256').update(input).digest('hex');
}

/**
 * Verifies cryptographic integrity of an audit chain sequence starting from genesis.
 * @param {Array<Record<string, any>>} entries
 * @returns {{ valid: boolean, brokenIndex: number | null }}
 */
function verifyChain(entries) {
  if (!entries || !Array.isArray(entries) || entries.length === 0) {
    return { valid: true, brokenIndex: null };
  }

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry || typeof entry !== 'object') {
      return { valid: false, brokenIndex: i };
    }

    const prevHash = entry.prev_hash;
    const currentHash = entry.hash || entry.current_hash;

    if (!prevHash || !currentHash) {
      return { valid: false, brokenIndex: i };
    }

    if (i === 0) {
      if (prevHash !== GENESIS_HASH) {
        return { valid: false, brokenIndex: 0 };
      }
    } else {
      const prevEntry = entries[i - 1];
      const expectedPrevHash = prevEntry.hash || prevEntry.current_hash;
      if (prevHash !== expectedPrevHash) {
        return { valid: false, brokenIndex: i };
      }
    }

    const { hash, current_hash, payload_hash, entry_id, timestamp, ...withoutHash } = entry;
    const expectedHash = crypto.createHash('sha256')
      .update(prevHash + canonicalJson(withoutHash))
      .digest('hex');

    if (currentHash !== expectedHash) {
      return { valid: false, brokenIndex: i };
    }
  }

  return { valid: true, brokenIndex: null };
}

/**
 * Validates the minimal structural contract of an audit record prior to persistence.
 * Standalone (no external schema/ajv dependency) so the module keeps working if the
 * runtime's shared JSON-Schema registry is unavailable.
 * @param {Record<string, any>} recordDoc
 */
function assertValidRecord(recordDoc) {
  const problems = [];
  if (typeof recordDoc.audit_id !== 'string' || !/^aud_[a-zA-Z0-9]+$/.test(recordDoc.audit_id)) {
    problems.push('audit_id must match ^aud_[a-zA-Z0-9]+$');
  }
  if (typeof recordDoc.action !== 'string' || recordDoc.action.length === 0) {
    problems.push('action must be a non-empty string');
  }
  if (!recordDoc.actor || typeof recordDoc.actor !== 'object') {
    problems.push('actor must be an object');
  }
  if (!recordDoc.target || typeof recordDoc.target !== 'object') {
    problems.push('target must be an object');
  }
  if (typeof recordDoc.occurred_at !== 'string' || recordDoc.occurred_at.length === 0) {
    problems.push('occurred_at must be a non-empty ISO string');
  }
  if (typeof recordDoc.hash !== 'string' || recordDoc.hash.length !== 64) {
    problems.push('hash must be a 64-char hex string');
  }
  if (typeof recordDoc.prev_hash !== 'string' || recordDoc.prev_hash.length !== 64) {
    problems.push('prev_hash must be a 64-char hex string');
  }
  if (problems.length > 0) {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, `Invalid audit_event record: ${problems.join('; ')}`, { problems });
  }
}

function createInMemoryRepo() {
  const store = new Map();
  return {
    async put(tenantKey, doc) {
      const arr = store.get(tenantKey) || [];
      arr.push(doc);
      store.set(tenantKey, arr);
    },
    async query(tenantKey) {
      return store.get(tenantKey) || [];
    }
  };
}

const defaultClock = {
  iso() {
    return new Date().toISOString();
  }
};

/**
 * Creates an append-only, schema-validated, hash-chained audit logger.
 * @param {Object} [opts={}]
 * @param {Object} [opts.repos] - Repository adapter map
 * @param {Object} [opts.repo] - Direct repository adapter (alias for repos.audit_events)
 * @param {Object} [opts.clock] - Clock instance
 * @param {Object} [opts.ids] - ID generator
 * @param {((details: Record<string, any>) => Record<string, any>)} [opts.redact] - Redaction callback
 * @param {((data: string) => string)|{ hash: (d: string) => string }} [opts.hasher] - Hash function
 * @param {{ emit: (event: Record<string, any>) => void }} [opts.telemetry] - Cross-module telemetry sink
 */
function createAuditLog(opts = {}) {
  const auditRepo = (opts.repos && opts.repos.audit_events) || opts.repo || createInMemoryRepo();
  const clock = opts.clock || defaultClock;
  const ids = opts.ids;
  const redact = opts.redact;
  const hasher = opts.hasher;
  const telemetry = opts.telemetry && typeof opts.telemetry.emit === 'function' ? opts.telemetry : null;

  const tenantLocks = new Map();
  const lastHashMap = new Map();
  const localChains = new Map();

  function withTenantLock(tenantKey, fn) {
    const prevPromise = tenantLocks.get(tenantKey) || Promise.resolve();
    let release;
    const currentPromise = new Promise((resolve) => {
      release = resolve;
    });
    tenantLocks.set(tenantKey, prevPromise.then(() => currentPromise));

    return prevPromise.then(async () => {
      try {
        return await fn();
      } finally {
        release();
      }
    });
  }

  /**
   * Emits a fixed-shape telemetry event for cross-module consumers (Jarvis/JEV, dashboards).
   * Never throws: telemetry is best-effort and must not affect the audit write path.
   * @param {Record<string, any>} recordDoc
   */
  function emitTelemetry(recordDoc) {
    if (!telemetry) return;
    try {
      const route = routeSignal(recordDoc.action);
      telemetry.emit({
        type: 'audit.record',
        audit_id: recordDoc.audit_id,
        tenant_id: recordDoc.tenant_id,
        action: recordDoc.action,
        occurred_at: recordDoc.occurred_at,
        severity: route.severity,
        channel: route.channel,
        label_key: route.labelKey,
        label_en: route.label.en,
        label_es: route.label.es
      });
    } catch (_) {
      // Telemetry failures must never break the audit write path.
    }
  }

  /**
   * Records a new audit event in the hash chain.
   * @param {Object} params
   * @param {string|null} [params.tenantId]
   * @param {string|null} [params.tenant_id]
   * @param {Object|string} params.actor
   * @param {string} params.action
   * @param {Object|string} params.target
   * @param {Record<string, any>} [params.details]
   * @param {Record<string, any>} [params.payload]
   * @returns {Promise<Record<string, any>>}
   */
  async function record(params = {}) {
    if (!params || typeof params !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'record() requires a parameters object');
    }

    const tenantId = params.tenantId !== undefined ? params.tenantId : (params.tenant_id !== undefined ? params.tenant_id : null);
    const tenantKey = tenantId !== null && tenantId !== undefined ? String(tenantId) : '__system__';

    return withTenantLock(tenantKey, async () => {
      let prevHash = lastHashMap.get(tenantKey);
      if (prevHash === undefined) {
        if (auditRepo && typeof auditRepo.query === 'function') {
          try {
            const existing = await auditRepo.query(tenantId || '__system__');
            if (Array.isArray(existing) && existing.length > 0) {
              const prevHashes = new Set(existing.map((e) => e.prev_hash));
              const leaf = existing.find((e) => !prevHashes.has(e.hash || e.current_hash)) || existing[existing.length - 1];
              prevHash = leaf.hash || leaf.current_hash;
            }
          } catch (_) {
            // Ignore query failure, default to genesis
          }
        }
      }

      if (!prevHash) {
        prevHash = GENESIS_HASH;
      }

      let auditId;
      if (ids && typeof ids.newId === 'function') {
        auditId = ids.newId('aud');
      } else if (params.audit_id || params.entry_id) {
        auditId = params.audit_id || params.entry_id;
      } else {
        auditId = 'aud_' + crypto.randomBytes(12).toString('hex');
      }

      if (typeof auditId === 'string' && !/^aud_[a-zA-Z0-9]+$/.test(auditId)) {
        if (auditId.startsWith('aud_')) {
          auditId = 'aud_' + auditId.slice(4).replace(/[^a-zA-Z0-9]/g, '');
        } else {
          auditId = 'aud_' + auditId.replace(/[^a-zA-Z0-9]/g, '');
        }
      }

      let occurredAt;
      if (params.occurred_at || params.timestamp) {
        occurredAt = params.occurred_at || params.timestamp;
      } else if (clock && typeof clock.iso === 'function') {
        occurredAt = clock.iso();
      } else if (clock && typeof clock.now === 'function') {
        occurredAt = clock.now().toISOString();
      } else {
        occurredAt = new Date().toISOString();
      }

      const rawDetails = params.details !== undefined ? params.details : (params.payload !== undefined ? params.payload : {});
      let redactedDetails = clone(rawDetails);
      if (typeof redact === 'function') {
        redactedDetails = redact(redactedDetails);
      }
      if (!redactedDetails || typeof redactedDetails !== 'object' || Array.isArray(redactedDetails)) {
        redactedDetails = {};
      }

      let actor = params.actor;
      if (!actor || typeof actor !== 'object') {
        actor = {
          kind: 'SYSTEM',
          id: actor ? String(actor) : null
        };
      } else {
        actor = {
          kind: actor.kind || 'SYSTEM',
          id: actor.id !== undefined ? actor.id : null
        };
      }

      let target = params.target;
      if (!target || typeof target !== 'object') {
        target = {
          type: 'resource',
          id: target ? String(target) : 'unknown'
        };
      } else {
        target = {
          type: target.type || 'resource',
          id: target.id || 'unknown'
        };
      }

      const action = params.action ? String(params.action) : 'unspecified';

      const recordWithoutHash = {
        audit_id: auditId,
        tenant_id: tenantId,
        actor,
        action,
        target,
        occurred_at: occurredAt,
        details: redactedDetails,
        prev_hash: prevHash
      };

      const hash = computeHash(prevHash, recordWithoutHash, hasher);

      const recordDoc = {
        ...recordWithoutHash,
        hash
      };

      assertValidRecord(recordDoc);

      Object.defineProperties(recordDoc, {
        entry_id: {
          get() {
            return this.audit_id;
          },
          enumerable: false,
          configurable: false
        },
        timestamp: {
          get() {
            return this.occurred_at;
          },
          enumerable: false,
          configurable: false
        },
        current_hash: {
          get() {
            return this.hash;
          },
          enumerable: false,
          configurable: false
        },
        payload_hash: {
          get() {
            return crypto.createHash('sha256').update(canonicalJson(this.details)).digest('hex');
          },
          enumerable: false,
          configurable: false
        }
      });

      const persistTenantId = tenantId !== null && tenantId !== undefined ? String(tenantId) : '__system__';
      if (auditRepo && typeof auditRepo.put === 'function') {
        await auditRepo.put(persistTenantId, recordDoc);
      } else if (auditRepo && typeof auditRepo.append === 'function') {
        await auditRepo.append(recordDoc);
      } else if (auditRepo && typeof auditRepo.save === 'function') {
        await auditRepo.save(recordDoc);
      }

      lastHashMap.set(tenantKey, hash);

      let chain = localChains.get(tenantKey);
      if (!chain) {
        chain = [];
        localChains.set(tenantKey, chain);
      }
      chain.push(recordDoc);

      const frozen = deepFreeze(recordDoc);
      emitTelemetry(frozen);
      return frozen;
    });
  }

  /**
   * Retrieves all audit events recorded for a given tenant.
   * @param {string|null} [tenantId]
   * @returns {Promise<Array<Record<string, any>>>}
   */
  async function list(tenantId = null) {
    const tenantKey = tenantId !== null && tenantId !== undefined ? String(tenantId) : '__system__';
    const chain = localChains.get(tenantKey);
    if (chain) {
      return [...chain];
    }
    if (auditRepo && typeof auditRepo.query === 'function') {
      try {
        const docs = await auditRepo.query(tenantId || '__system__');
        return Array.isArray(docs) ? docs : [];
      } catch (_) {
        return [];
      }
    }
    return [];
  }

  return {
    record,
    append: record,
    list,
    getChain: list,
    verify: async (tenantId = null) => {
      const entries = await list(tenantId);
      return verifyChain(entries);
    },
    verifyChain
  };
}

/**
 * Alias for createAuditLog conforming to createAuditLogger signature.
 */
function createAuditLogger(opts = {}) {
  return createAuditLog(opts);
}

module.exports = {
  createAuditLog,
  createAuditLogger,
  verifyChain,
  canonicalJson,
  computeHash,
  routeSignal,
  LABELS,
  LABEL_KEYS,
  GENESIS_HASH,
  genesis_hash: GENESIS_HASH
};
