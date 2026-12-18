'use strict';
/**
 * cloud_durable_store.js — Shared Multi-Instance Durable Storage for Cloud Run & Pilot Controls
 * Entity: Dub Hujar Ventures LLC
 *
 * Primary Backend: Google Cloud Firestore REST API (project `gravityclaw-hub-2026`, database `(default)`).
 * Zero external npm dependencies (native Node.js http, https, crypto, fs, os, path).
 *
 * Production Rule:
 *   When running in production (`NODE_ENV === 'production'` or `K_SERVICE` set) without an explicit
 *   offline test harness flag (`FIRESTORE_TEST_MODE`), operations MUST persist to Google Cloud
 *   Firestore and FAIL CLOSED (`ok: false, persisted: false`) on any network/storage error — never
 *   silently falling back to container-ephemeral local disk while reporting durable persistence.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');

const FIRESTORE_PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCP_PROJECT || 'gravityclaw-hub-2026';
const FIRESTORE_DATABASE = '(default)';

const _memoryCollections = new Map();
let _cachedToken = null;
let _cachedTokenExpMs = 0;

function isTestHarnessMode() {
  return process.env.FIRESTORE_TEST_MODE === 'memory' || Boolean(process.env.FIRESTORE_LOCAL_EMULATOR_DIR);
}

function getBackendMode() {
  if (process.env.FIRESTORE_TEST_MODE === 'memory') return 'test_harness_memory';
  if (process.env.FIRESTORE_LOCAL_EMULATOR_DIR) return 'test_harness_dir';
  return 'gcp_firestore';
}

function sanitizeDocId(raw) {
  return String(raw || 'unknown').replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 128);
}

function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: Number.isFinite(val) ? val : 0 };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((v) => toFirestoreValue(v)) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return String(v.stringValue);
  if ('timestampValue' in v) return String(v.timestampValue);
  if ('arrayValue' in v) {
    const arr = (v.arrayValue && v.arrayValue.values) || [];
    return arr.map((x) => fromFirestoreValue(x));
  }
  if ('mapValue' in v) {
    const out = {};
    const fields = (v.mapValue && v.mapValue.fields) || {};
    for (const [k, fv] of Object.entries(fields)) out[k] = fromFirestoreValue(fv);
    return out;
  }
  return null;
}

function toFirestoreDoc(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }
  return { fields };
}

function fromFirestoreDoc(doc) {
  if (!doc || !doc.fields) return null;
  const out = {};
  for (const [k, v] of Object.entries(doc.fields)) {
    out[k] = fromFirestoreValue(v);
  }
  out._firestoreName = doc.name || null;
  out._firestoreUpdateTime = doc.updateTime || doc.createTime || null;
  return out;
}

function httpsRaw(options, bodyStr = null, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        resolve({ statusCode: res.statusCode, body: Buffer.concat(chunks).toString('utf8') });
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('FIRESTORE_HTTPS_TIMEOUT')));
    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

async function getGcpAccessToken() {
  if (process.env.GOOGLE_OAUTH_TOKEN) return process.env.GOOGLE_OAUTH_TOKEN;
  if (_cachedToken && Date.now() < _cachedTokenExpMs - 30000) return _cachedToken;

  // 1. Try Cloud Run / GCE Metadata Server
  const metaToken = await new Promise((resolve) => {
    const req = http.get({
      hostname: 'metadata.google.internal',
      path: '/computeMetadata/v1/instance/service-accounts/default/token',
      headers: { 'Metadata-Flavor': 'Google' }
    }, (res) => {
      let b = '';
      res.on('data', (d) => { b += d; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(b);
          if (parsed && parsed.access_token) {
            resolve({ token: parsed.access_token, expiresIn: Number(parsed.expires_in || 300) });
          } else resolve(null);
        } catch (_) { resolve(null); }
      });
    });
    req.setTimeout(1800, () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });

  if (metaToken && metaToken.token) {
    _cachedToken = metaToken.token;
    _cachedTokenExpMs = Date.now() + metaToken.expiresIn * 1000;
    return _cachedToken;
  }

  // 2. Try local gcloud ADC credentials (for CLI verification tools)
  const home = process.env.USERPROFILE || os.homedir() || '';
  const adcCandidates = [
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    path.join(home, 'AppData', 'Roaming', 'gcloud', 'application_default_credentials.json'),
    path.join(home, '.config', 'gcloud', 'application_default_credentials.json')
  ].filter(Boolean);

  for (const adcPath of adcCandidates) {
    if (!fs.existsSync(adcPath)) continue;
    try {
      const adc = JSON.parse(fs.readFileSync(adcPath, 'utf8'));
      if (!adc.client_id || !adc.client_secret || !adc.refresh_token) continue;
      const form = new URLSearchParams({
        client_id: adc.client_id,
        client_secret: adc.client_secret,
        refresh_token: adc.refresh_token,
        grant_type: 'refresh_token'
      }).toString();
      const res = await httpsRaw({
        hostname: 'oauth2.googleapis.com',
        path: '/token',
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(form)
        }
      }, form, 5000);
      const parsed = JSON.parse(res.body || '{}');
      if (parsed.access_token) {
        _cachedToken = parsed.access_token;
        _cachedTokenExpMs = Date.now() + Number(parsed.expires_in || 300) * 1000;
        return _cachedToken;
      }
    } catch (_) {}
  }

  throw new Error('GCP_FIRESTORE_AUTH_UNAVAILABLE');
}

async function putDocument(collection, docId, payload, options = {}) {
  if (options.injectFailure === true) {
    return { ok: false, persisted: false, storageBackend: getBackendMode(), error: 'INJECTED_DURABLE_WRITE_FAILURE' };
  }
  const cleanCol = sanitizeDocId(collection);
  const cleanId = sanitizeDocId(docId);
  const nowIso = new Date().toISOString();
  const record = Object.assign({}, payload, { persistedAtUtc: nowIso });

  if (process.env.FIRESTORE_TEST_MODE === 'memory') {
    if (!_memoryCollections.has(cleanCol)) _memoryCollections.set(cleanCol, new Map());
    const colMap = _memoryCollections.get(cleanCol);
    if (options.createOnly && colMap.has(cleanId)) {
      return { ok: false, persisted: false, alreadyExists: true, storageBackend: 'test_harness_memory', error: 'ALREADY_EXISTS' };
    }
    colMap.set(cleanId, JSON.parse(JSON.stringify(record)));
    return {
      ok: true,
      persisted: true,
      storageBackend: 'test_harness_memory',
      documentPath: `memory://${cleanCol}/${cleanId}`,
      receiptId: cleanId,
      persistedAtUtc: nowIso
    };
  }

  if (process.env.FIRESTORE_LOCAL_EMULATOR_DIR) {
    const dir = path.join(process.env.FIRESTORE_LOCAL_EMULATOR_DIR, cleanCol);
    fs.mkdirSync(dir, { recursive: true });
    const fp = path.join(dir, `${cleanId}.json`);
    if (options.createOnly && fs.existsSync(fp)) {
      return { ok: false, persisted: false, alreadyExists: true, storageBackend: 'test_harness_dir', error: 'ALREADY_EXISTS' };
    }
    fs.writeFileSync(fp, JSON.stringify(record, null, 2), 'utf8');
    return {
      ok: true,
      persisted: true,
      storageBackend: 'test_harness_dir',
      documentPath: fp,
      receiptId: cleanId,
      persistedAtUtc: nowIso
    };
  }

  try {
    const token = await getGcpAccessToken();
    const baseDocPath = `/v1/projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DATABASE}/documents/${encodeURIComponent(cleanCol)}`;
    const reqPath = options.createOnly
      ? `${baseDocPath}?documentId=${encodeURIComponent(cleanId)}`
      : `${baseDocPath}/${encodeURIComponent(cleanId)}`;
    const method = options.createOnly ? 'POST' : 'PATCH';
    const bodyStr = JSON.stringify(toFirestoreDoc(record));
    const res = await httpsRaw({
      hostname: 'firestore.googleapis.com',
      path: reqPath,
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(bodyStr)
      }
    }, bodyStr, 6000);

    if (res.statusCode === 409) {
      return { ok: false, persisted: false, alreadyExists: true, storageBackend: 'gcp_firestore', error: 'ALREADY_EXISTS' };
    }
    if (res.statusCode < 200 || res.statusCode >= 300) {
      return {
        ok: false,
        persisted: false,
        storageBackend: 'gcp_firestore',
        error: `FIRESTORE_HTTP_${res.statusCode}:${res.body.slice(0, 180)}`
      };
    }
    const parsed = JSON.parse(res.body || '{}');
    return {
      ok: true,
      persisted: true,
      storageBackend: 'gcp_firestore',
      documentPath: parsed.name || `projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DATABASE}/documents/${cleanCol}/${cleanId}`,
      receiptId: cleanId,
      persistedAtUtc: parsed.updateTime || parsed.createTime || nowIso
    };
  } catch (err) {
    return {
      ok: false,
      persisted: false,
      storageBackend: 'gcp_firestore',
      error: err && err.message ? err.message : String(err)
    };
  }
}

async function getDocument(collection, docId) {
  const cleanCol = sanitizeDocId(collection);
  const cleanId = sanitizeDocId(docId);

  if (process.env.FIRESTORE_TEST_MODE === 'memory') {
    const colMap = _memoryCollections.get(cleanCol);
    if (!colMap || !colMap.has(cleanId)) return null;
    return Object.assign({}, colMap.get(cleanId), { _storageBackend: 'test_harness_memory' });
  }

  if (process.env.FIRESTORE_LOCAL_EMULATOR_DIR) {
    const fp = path.join(process.env.FIRESTORE_LOCAL_EMULATOR_DIR, cleanCol, `${cleanId}.json`);
    if (!fs.existsSync(fp)) return null;
    try {
      return Object.assign({}, JSON.parse(fs.readFileSync(fp, 'utf8')), { _storageBackend: 'test_harness_dir' });
    } catch (_) { return null; }
  }

  try {
    const token = await getGcpAccessToken();
    const reqPath = `/v1/projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DATABASE}/documents/${encodeURIComponent(cleanCol)}/${encodeURIComponent(cleanId)}`;
    const res = await httpsRaw({
      hostname: 'firestore.googleapis.com',
      path: reqPath,
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` }
    }, null, 5000);
    if (res.statusCode === 404) return null;
    if (res.statusCode < 200 || res.statusCode >= 300) return null;
    const parsed = fromFirestoreDoc(JSON.parse(res.body || '{}'));
    if (!parsed) return null;
    parsed._storageBackend = 'gcp_firestore';
    return parsed;
  } catch (_) {
    return null;
  }
}

async function getKillSwitchState() {
  if (process.env.PILOT_KILL_SWITCH_ACTIVE === 'true') {
    return { killSwitchActive: true, source: 'env', storageBackend: getBackendMode() };
  }
  const doc = await getDocument('pilot_controls', 'kill_switch');
  if (!doc) {
    return { killSwitchActive: false, source: 'default_off', storageBackend: getBackendMode() };
  }
  return {
    killSwitchActive: Boolean(doc.killSwitchActive),
    reason: doc.reason || null,
    updatedAt: doc.updatedAt || doc.persistedAtUtc || null,
    storageBackend: doc._storageBackend || getBackendMode(),
    documentPath: doc._firestoreName || null
  };
}

async function setKillSwitchState({ active, reason, updatedBy } = {}, opts = {}) {
  const nextActive = Boolean(active);
  const record = {
    killSwitchActive: nextActive,
    reason: String(reason || 'operator_command').slice(0, 200),
    updatedBy: String(updatedBy || 'authenticated_operator').slice(0, 80),
    updatedAt: new Date().toISOString()
  };
  const res = await putDocument('pilot_controls', 'kill_switch', record, opts);
  return Object.assign({}, record, res);
}

async function writePriorityCallback(entry = {}, opts = {}) {
  const id = sanitizeDocId(entry.id || `CB-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`);
  const record = Object.assign({ id, status: 'PENDING_IMMEDIATE_HUMAN_CALLBACK', createdAt: new Date().toISOString() }, entry, { id });
  const res = await putDocument('priority_human_callbacks', id, record, opts);
  return Object.assign({ id, record }, res);
}

async function getPriorityCallback(id) {
  return getDocument('priority_human_callbacks', id);
}

async function writeEmergencyEvent(entry = {}, opts = {}) {
  const id = sanitizeDocId(entry.id || `EMERG-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`);
  const record = Object.assign({ id, status: 'LIFE_SAFETY_911_DIRECTIVE_ISSUED', createdAt: new Date().toISOString() }, entry, { id });
  const res = await putDocument('emergency_events', id, record, opts);
  return Object.assign({ id, record }, res);
}

async function getEmergencyEvent(id) {
  return getDocument('emergency_events', id);
}

async function claimTenantHmacNonce(tenantId, nonce, meta = {}) {
  const hash = crypto.createHash('sha256').update(`${tenantId}:${nonce}`).digest('hex');
  const res = await putDocument('tenant_hmac_nonces', hash, {
    tenantId: String(tenantId || ''),
    nonceHash: hash,
    path: String(meta.path || ''),
    method: String(meta.method || ''),
    claimedAtUtc: new Date().toISOString()
  }, { createOnly: true });
  if (res.alreadyExists) {
    return { ok: false, replayed: true, storageBackend: res.storageBackend };
  }
  return { ok: res.ok && res.persisted, replayed: false, storageBackend: res.storageBackend, error: res.error || null };
}

async function writeRecordingArtifact(entry = {}, opts = {}) {
  const sid = sanitizeDocId(entry.recordingSid || entry.callSid || `REC-${Date.now()}`);
  const now = Date.now();
  const retentionDays = Number(entry.retentionDays || 90);
  const record = Object.assign({
    recordingSid: sid,
    retentionDays,
    retentionPolicy: '90_DAY_ENCRYPTED_CLAIM_EVIDENCE_RETENTION',
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + retentionDays * 86400000).toISOString()
  }, entry);
  const res = await putDocument('call_recordings', sid, record, opts);
  return Object.assign({ recordingSid: sid, record }, res);
}

async function getRecordingArtifact(sid) {
  return getDocument('call_recordings', sid);
}

async function writeProductionCallRecord(callSid, record = {}, opts = {}) {
  if (record && record.claimRef) {
    try { await indexClaimRefForLookup(record.claimRef, { callSid: sanitizeDocId(callSid || record.callSid), specialist: record.specialist || 'claims' }); } catch (_) {}
  }
  const sid = sanitizeDocId(callSid || record.callSid || `CALL-${Date.now()}`);
  const res = await putDocument('production_call_records', sid, record, opts);
  return Object.assign({ callSid: sid }, res);
}

async function getProductionCallRecord(callSid) {
  return getDocument('production_call_records', callSid);
}

async function writeQuarantinedMms(entry = {}, opts = {}) {
  const id = sanitizeDocId(entry.messageSid || entry.id || `QMMS-${Date.now()}`);
  const res = await putDocument('quarantined_mms_media', id, Object.assign({
    id,
    status: 'QUARANTINED_AMBIGUOUS_CLAIM_MATCH',
    quarantinedAt: new Date().toISOString()
  }, entry), opts);
  return Object.assign({ id }, res);
}

async function getQuarantinedMms(id) {
  return getDocument('quarantined_mms_media', id);
}

function resetMemoryStoreForTests() {
  _memoryCollections.clear();
}


/* ZZ25_CLAIM_MATCHED_ATTACHMENTS */
async function findClaimByRef(claimRef) {
  const norm = String(claimRef || '').trim().toUpperCase();
  if (!norm) return null;
  const direct = await getDocument('claim_ref_index', sanitizeDocId(norm));
  if (direct && direct.callSid) return direct;
  if (_memoryCollections && _memoryCollections.has('production_call_records')) {
    for (const rec of _memoryCollections.get('production_call_records').values()) {
      if (rec && String(rec.claimRef || '').toUpperCase() === norm) {
        return { claimRef: norm, callSid: rec.callSid, toDid: rec.toDid || '+14699166767' };
      }
    }
  }
  return null;
}

async function indexClaimRefForLookup(claimRef, meta = {}, opts = {}) {
  const norm = String(claimRef || '').trim().toUpperCase();
  if (!norm) return { ok: false, persisted: false };
  return putDocument('claim_ref_index', sanitizeDocId(norm), Object.assign({
    claimRef: norm,
    indexedAtUtc: new Date().toISOString()
  }, meta), opts);
}

async function writeClaimMatchedAttachment(entry = {}, opts = {}) {
  const claimRef = String(entry.claimRef || '').trim().toUpperCase();
  const id = sanitizeDocId(entry.attachmentId || entry.messageSid || ('ATT-' + Date.now()));
  const payload = Object.assign({
    attachmentId: id,
    claimRef,
    status: 'CLAIM_MATCHED_AND_PERSISTED',
    persistedAtUtc: new Date().toISOString()
  }, entry);
  const res = await putDocument('claim_matched_attachments', id, payload, opts);
  if (res && res.persisted && claimRef) {
    const idxDoc = (await getDocument('claim_attachments_by_ref', sanitizeDocId(claimRef))) || { claimRef, attachments: [] };
    const list = Array.isArray(idxDoc.attachments) ? idxDoc.attachments.filter((x) => x && x.attachmentId !== id) : [];
    list.push(payload);
    await putDocument('claim_attachments_by_ref', sanitizeDocId(claimRef), {
      claimRef,
      attachmentCount: list.length,
      updatedAtUtc: payload.persistedAtUtc,
      attachments: list
    });
    if (entry.callSid) {
      const existingCall = await getProductionCallRecord(entry.callSid);
      if (existingCall && typeof existingCall === 'object') {
        const prevAtt = Array.isArray(existingCall.matchedAttachments) ? existingCall.matchedAttachments.filter((a) => a && a.attachmentId !== id) : [];
        prevAtt.push({
          attachmentId: id,
          claimRef,
          mediaSha256: entry.mediaSha256 || null,
          byteLength: entry.byteLength || 0,
          contentType: entry.contentType || null,
          persistedAtUtc: payload.persistedAtUtc
        });
        existingCall.matchedAttachments = prevAtt;
        await writeProductionCallRecord(entry.callSid, existingCall);
      }
    }
  }
  return Object.assign({ attachmentId: id, persistedAtUtc: payload.persistedAtUtc }, res);
}

async function getClaimMatchedAttachments(claimRef) {
  const norm = String(claimRef || '').trim().toUpperCase();
  if (!norm) return { claimRef: null, attachmentCount: 0, attachments: [] };
  const doc = await getDocument('claim_attachments_by_ref', sanitizeDocId(norm));
  return doc || { claimRef: norm, attachmentCount: 0, attachments: [] };
}

module.exports = {
  findClaimByRef,
  indexClaimRefForLookup,
  writeClaimMatchedAttachment,
  getClaimMatchedAttachments,
  FIRESTORE_PROJECT_ID,
  isTestHarnessMode,
  getBackendMode,
  putDocument,
  getDocument,
  getKillSwitchState,
  setKillSwitchState,
  writePriorityCallback,
  getPriorityCallback,
  writeEmergencyEvent,
  getEmergencyEvent,
  claimTenantHmacNonce,
  writeRecordingArtifact,
  getRecordingArtifact,
  writeProductionCallRecord,
  getProductionCallRecord,
  writeQuarantinedMms,
  getQuarantinedMms,
  resetMemoryStoreForTests
};
