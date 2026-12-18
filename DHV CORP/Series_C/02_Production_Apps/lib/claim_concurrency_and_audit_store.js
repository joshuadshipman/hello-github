'use strict';
/**
 * claim_concurrency_and_audit_store.js — GL-UAT-02 & GL-UAT-03
 * =============================================================================
 * Production Claim & Job Record Repository with:
 *   1. GL-UAT-02: Per-claim async FIFO write lock + optimistic CAS version check
 *      + non-destructive field-level merge so two simultaneous calls touching
 *      the same claim/job NEVER overwrite each other or drop fields.
 *   2. GL-UAT-03: Mandatory SHA-256 hash-chained immutable change-log on every
 *      mutation ({ seq, ts, actorId, actorRole, claimId, field, oldValue, newValue,
 *      prevHash, entryHash }) + direct-file-tamper detection (detects and logs/
 *      refuses unlogged direct DB/disk edits).
 * Zero external dependencies.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ALLOWED_ROLES = new Set(['system', 'customer', 'adjuster', 'leader', 'admin']);

function sha256(str) {
  return crypto.createHash('sha256').update(String(str)).digest('hex');
}

function stableJson(obj) {
  if (obj === null || typeof obj !== 'object') return JSON.stringify(obj);
  if (Array.isArray(obj)) return '[' + obj.map(stableJson).join(',') + ']';
  const keys = Object.keys(obj).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableJson(obj[k])).join(',') + '}';
}

function createClaimStore(opts = {}) {
  const storageDir = opts.storageDir || null;
  const nowFn = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const dbPath = storageDir ? path.join(storageDir, 'claims_db.json') : null;
  const logPath = storageDir ? path.join(storageDir, 'claims_change_log.jsonl') : null;

  const claims = new Map();       // claimId -> record
  const claimLocks = new Map();   // claimId -> Promise tail for FIFO serialization
  const changeLog = [];           // immutable append-only array
  let lastDbSnapshotHash = null;

  function computeDbHash() {
    const obj = {};
    for (const [k, v] of claims.entries()) obj[k] = v;
    return sha256(stableJson(obj));
  }

  function persistState() {
    lastDbSnapshotHash = computeDbHash();
    if (!storageDir) return;
    fs.mkdirSync(storageDir, { recursive: true });
    const tmp = `${dbPath}.tmp.${process.pid}.${Date.now()}`;
    const dump = { snapshotHash: lastDbSnapshotHash, claims: Object.fromEntries(claims.entries()) };
    fs.writeFileSync(tmp, JSON.stringify(dump, null, 2), 'utf8');
    fs.renameSync(tmp, dbPath);
  }

  function appendLogEntry({ actorId, actorRole, claimId, action, field, oldValue, newValue }) {
    const prevHash = changeLog.length ? changeLog[changeLog.length - 1].entryHash : 'GENESIS';
    const entryBase = {
      seq: changeLog.length + 1,
      ts: new Date(nowFn()).toISOString(),
      actorId: String(actorId),
      actorRole: String(actorRole),
      claimId: String(claimId),
      action: String(action),
      field: String(field),
      oldValue: oldValue === undefined ? null : oldValue,
      newValue: newValue === undefined ? null : newValue,
      prevHash
    };
    const entryHash = sha256(stableJson(entryBase));
    const entry = Object.freeze(Object.assign({}, entryBase, { entryHash }));
    changeLog.push(entry);
    if (logPath) {
      fs.mkdirSync(storageDir, { recursive: true });
      fs.appendFileSync(logPath, JSON.stringify(entry) + '\n', 'utf8');
    }
    return entry;
  }

  function withClaimLock(claimId, fn) {
    const prev = claimLocks.get(claimId) || Promise.resolve();
    let release;
    const next = new Promise((r) => { release = r; });
    const tail = prev.then(() => next);
    claimLocks.set(claimId, tail);
    return prev.then(async () => {
      try {
        return await fn();
      } finally {
        release();
        if (claimLocks.get(claimId) === tail) claimLocks.delete(claimId);
      }
    });
  }

  function assertActor(actor) {
    if (!actor || !actor.id || !ALLOWED_ROLES.has(actor.role)) {
      throw new Error('ERR_UNAUTHORIZED_ACTOR: every claim write requires valid { id, role }');
    }
  }

  async function createClaim(claimId, initialFields, actor) {
    assertActor(actor);
    if (!claimId) throw new Error('ERR_CLAIM_ID_REQUIRED');
    return withClaimLock(claimId, async () => {
      if (claims.has(claimId)) throw new Error(`ERR_CLAIM_ALREADY_EXISTS: ${claimId}`);
      const nowIso = new Date(nowFn()).toISOString();
      const record = Object.assign(
        {
          claimId,
          version: 1,
          createdAt: nowIso,
          updatedAt: nowIso,
          callSids: [],
          notes: []
        },
        JSON.parse(JSON.stringify(initialFields || {}))
      );
      claims.set(claimId, record);
      appendLogEntry({
        actorId: actor.id,
        actorRole: actor.role,
        claimId,
        action: 'CREATE',
        field: '*',
        oldValue: null,
        newValue: JSON.parse(JSON.stringify(record))
      });
      persistState();
      return JSON.parse(JSON.stringify(record));
    });
  }

  /**
   * Concurrent-safe update: serializes per claimId, supports optimistic CAS
   * (expectedVersion), performs non-destructive patch merge (appending callSids/notes
   * rather than clobbering arrays), and logs every changed field to the immutable audit chain.
   */
  async function updateClaim(claimId, patch, actor, optsUpdate = {}) {
    assertActor(actor);
    return withClaimLock(claimId, async () => {
      if (optsUpdate.simulateWorkMs) {
        await new Promise((r) => setTimeout(r, optsUpdate.simulateWorkMs));
      }
      const current = claims.get(claimId);
      if (!current) throw new Error(`ERR_CLAIM_NOT_FOUND: ${claimId}`);

      if (optsUpdate.expectedVersion !== undefined && optsUpdate.expectedVersion !== current.version) {
        throw new Error(`ERR_OPTIMISTIC_LOCK_CONFLICT: expected v${optsUpdate.expectedVersion}, actual v${current.version}`);
      }

      const nextRec = JSON.parse(JSON.stringify(current));
      const changedEntries = [];

      for (const [key, val] of Object.entries(patch || {})) {
        if (key === 'claimId' || key === 'version' || key === 'createdAt') continue;
        const oldVal = current[key];
        let mergedVal = val;
        // Non-destructive array union for callSids / notes / attachments so simultaneous calls never lose data
        if ((key === 'callSids' || key === 'notes' || key === 'attachments') && Array.isArray(val)) {
          const prevArr = Array.isArray(oldVal) ? oldVal : [];
          mergedVal = key === 'callSids'
            ? Array.from(new Set([...prevArr, ...val]))
            : [...prevArr, ...val];
        }
        if (stableJson(oldVal) !== stableJson(mergedVal)) {
          nextRec[key] = mergedVal;
          changedEntries.push(
            appendLogEntry({
              actorId: actor.id,
              actorRole: actor.role,
              claimId,
              action: 'UPDATE',
              field: key,
              oldValue: oldVal === undefined ? null : oldVal,
              newValue: mergedVal
            })
          );
        }
      }

      if (changedEntries.length > 0) {
        nextRec.version = current.version + 1;
        nextRec.updatedAt = new Date(nowFn()).toISOString();
        claims.set(claimId, nextRec);
        persistState();
      }

      return {
        record: JSON.parse(JSON.stringify(nextRec)),
        changesLogged: changedEntries.length
      };
    });
  }

  function getClaim(claimId) {
    const rec = claims.get(claimId);
    return rec ? JSON.parse(JSON.stringify(rec)) : null;
  }

  function getChangeLog(claimId = null) {
    const rows = claimId ? changeLog.filter((e) => e.claimId === claimId) : changeLog;
    return rows.map((e) => Object.assign({}, e));
  }

  /**
   * Verifies hash-chain continuity of the immutable change-log AND checks on-disk
   * claims_db.json against expected snapshotHash to detect unauthorized direct DB edits!
   */
  function verifyIntegrity() {
    const errors = [];
    for (let i = 0; i < changeLog.length; i++) {
      const e = changeLog[i];
      const expectedPrev = i === 0 ? 'GENESIS' : changeLog[i - 1].entryHash;
      if (e.prevHash !== expectedPrev) {
        errors.push(`BROKEN_HASH_CHAIN_AT_SEQ_${e.seq}`);
      }
      const { entryHash, ...rest } = e;
      if (sha256(stableJson(rest)) !== entryHash) {
        errors.push(`TAMPERED_LOG_ENTRY_AT_SEQ_${e.seq}`);
      }
    }

    let directDbTamperDetected = false;
    if (dbPath && fs.existsSync(dbPath)) {
      const disk = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
      const actualDiskClaimsHash = sha256(stableJson(disk.claims || {}));
      if (actualDiskClaimsHash !== disk.snapshotHash || (lastDbSnapshotHash && actualDiskClaimsHash !== lastDbSnapshotHash)) {
        directDbTamperDetected = true;
        errors.push('ERR_DIRECT_DB_EDIT_DETECTED_WITHOUT_CHANGELOG');
        appendLogEntry({
          actorId: 'integrity_watchdog',
          actorRole: 'system',
          claimId: '*',
          action: 'TAMPER_ALERT',
          field: 'claims_db.json',
          oldValue: lastDbSnapshotHash,
          newValue: actualDiskClaimsHash
        });
      }
    }

    return {
      ok: errors.length === 0,
      logEntriesVerified: changeLog.length,
      directDbTamperDetected,
      errors
    };
  }

  return {
    createClaim,
    updateClaim,
    getClaim,
    getChangeLog,
    verifyIntegrity,
    dbPath,
    logPath
  };
}

module.exports = { createClaimStore, ALLOWED_ROLES };
