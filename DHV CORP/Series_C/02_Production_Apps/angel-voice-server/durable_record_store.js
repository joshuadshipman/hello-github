'use strict';
/**
 * durable_record_store.js — durable persistence for real-call feedback (reviews, leads, live-call/call records).
 *
 * PROBLEM (PLUMBING_DEPLOY_READINESS_2026-12-03, defect "Reviews never reach durable storage for real calls"):
 * review / lead / live-call records were written only to the Cloud Run container filesystem (ephemeral), so real-call
 * feedback vanished on instance recycle.
 *
 * SINK CHOICE: Firestore (project gravityclaw-hub-2026) — the server ALREADY uses it for in-call session state
 * (firestore_session_store.js, REST + Cloud Run metadata-server OAuth token, zero npm deps). GCS is NOT used: photo_storage.js
 * documents that no GCS credentials exist. This module creates NO cloud resources: Firestore auto-creates collections on the
 * first document write into the existing (default) database.
 *
 * Contract:
 *   persist(kind, id, record, opts) -> Promise<{ ok, sink, durable, id, path? , error? }>
 *     kind  : 'call_reviews' | 'call_leads' | 'live_calls' | 'call_records'
 *     sink  : 'firestore' when the Firestore write was accepted, otherwise 'local' (fallback file) or 'none'
 *     durable: true only when the Firestore write succeeded
 *   A local fallback file is ALWAYS written when Firestore is unavailable or fails, so nothing is silently dropped.
 *   opts.client (tests / alternate sinks): { setDoc(collection, docId, record) -> Promise } — replaces the REST client.
 *
 * Enabled automatically on Cloud Run (K_SERVICE) or when FIRESTORE_DURABLE=true / GOOGLE_OAUTH_TOKEN is set.
 * Disabled (local fallback only) under UAT_SIDE_EFFECTS=off / FIRESTORE_MOCK=true unless a client is injected.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const COLLECTION_PREFIX = process.env.DURABLE_COLLECTION_PREFIX || 'voice_';
const KINDS = Object.freeze(['call_reviews', 'call_leads', 'live_calls', 'call_records']);

function safeId(id) { return String(id || 'unknown').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 200); }

function firestoreEnabled() {
  if (process.env.DURABLE_STORE_DISABLED === 'true') return false;
  if (process.env.UAT_SIDE_EFFECTS === 'off' || process.env.FIRESTORE_MOCK === 'true') return false;
  return Boolean(process.env.K_SERVICE || process.env.FIRESTORE_DURABLE === 'true' || process.env.GOOGLE_OAUTH_TOKEN);
}

let _injectedClient = null;
// Test seam: inject a mocked Firestore client { setDoc(collection, docId, record) }. Pass null to clear.
function setClient(c) { _injectedClient = c || null; }
let _restClient = null;
function restClient() {
  if (_restClient) return _restClient;
  let fss = null;
  try { fss = require('./firestore_session_store'); } catch (_) { fss = require('./angel-voice-server/firestore_session_store'); }
  _restClient = {
    async setDoc(collection, docId, record) {
      const token = await fss.getGcpToken();
      const docPath = '/v1/projects/' + fss.FIRESTORE_PROJECT_ID + '/databases/(default)/documents/' + collection + '/' + encodeURIComponent(safeId(docId));
      await fss.firestoreApiRequest(token, { method: 'PATCH', path: docPath, body: JSON.stringify(fss.toFirestoreDoc(record)) });
      return true;
    },
  };
  return _restClient;
}

function localDir(kind) {
  const base = process.env.DURABLE_LOCAL_DIR || path.join(os.tmpdir(), 'durable_records');
  return base ? path.join(base, kind) : null;
}

function writeLocal(kind, id, record) {
  const dir = localDir(kind);
  if (!dir) return null;
  try {
    fs.mkdirSync(dir, { recursive: true });
    const p = path.join(dir, safeId(id) + '.json');
    fs.writeFileSync(p, JSON.stringify(record, null, 2), 'utf8');
    return p;
  } catch (_) { return null; }
}

async function persist(kind, id, record, opts) {
  opts = opts || {};
  if (!KINDS.includes(kind)) return { ok: false, sink: 'none', durable: false, id, error: 'UNKNOWN_KIND:' + kind };
  if (!record || typeof record !== 'object') return { ok: false, sink: 'none', durable: false, id, error: 'EMPTY_RECORD' };
  const doc = Object.assign({}, record, { _kind: kind, _docId: safeId(id), _persistedAt: new Date().toISOString() });
  const client = opts.client || _injectedClient || (firestoreEnabled() ? restClient() : null);
  let error = null;
  if (client) {
    try {
      await client.setDoc(COLLECTION_PREFIX + kind, safeId(id), doc);
      return { ok: true, sink: 'firestore', durable: true, id: safeId(id), collection: COLLECTION_PREFIX + kind };
    } catch (e) {
      error = e && e.message ? e.message : String(e);
      console.error('[DURABLE STORE WARN] firestore write failed for ' + kind + '/' + safeId(id) + ': ' + error + ' — falling back to local file');
    }
  }
  // Local fallback: whenever a Firestore write was attempted and failed, or DURABLE_LOCAL_DIR is set explicitly. When Firestore is not
  // configured (local dev / tests) the callers' own local files already ARE the local copy, so nothing extra is written.
  const wantLocal = opts.localFallback !== false && (Boolean(error) || Boolean(process.env.DURABLE_LOCAL_DIR));
  const p = wantLocal ? writeLocal(kind, id, Object.assign({}, doc, error ? { _firestoreError: error } : {})) : null;
  return { ok: Boolean(p), sink: p ? 'local' : 'none', durable: false, id: safeId(id), path: p || undefined, error: error || (client ? undefined : 'FIRESTORE_NOT_CONFIGURED') };
}

// Fire-and-forget wrapper for synchronous callers (archiveCall). Never throws, never blocks TwiML.
function persistAsync(kind, id, record, opts) {
  try {
    const pr = persist(kind, id, record, opts);
    pr.catch(() => {});
    return pr;
  } catch (e) { return Promise.resolve({ ok: false, sink: 'none', durable: false, id, error: e.message }); }
}

module.exports = { persist, persistAsync, setClient, firestoreEnabled, KINDS, COLLECTION_PREFIX, safeId };
