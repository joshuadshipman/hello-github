/**
 * VOICE-PERSIST-01 — Call Evidence Persistence & Retrieval Layer
 * ================================================================
 * Twilio's /recording-status StatusCallback fires RecordingUrl/RecordingSid/
 * RecordingDuration once the call-recording audio is ready, but
 * voice_webhook_server.js only used that callback to finalize the lead
 * session — the recording pointer itself was read off the wire and then
 * dropped, so there was no durable, retrievable record tying a call's audio
 * evidence to its CallSid/claimRef. Container-local disk also does not
 * survive a Cloud Run redeploy, so the index itself must write atomically
 * and tolerate a half-written/corrupt file from a prior crash.
 *
 * Zero npm dependencies, matching voice_webhook_server.js.
 */

const fs = require('fs');
const path = require('path');

const STORE_FILE = 'call_evidence_store.json';
const MAX_ENTRIES = 2000;

function storePath(dir) { return path.join(dir, STORE_FILE); }

function loadAll(dir) {
  if (typeof dir !== 'string' || !dir.trim()) return [];
  const p = storePath(dir);
  if (!fs.existsSync(p)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    // Corrupt/half-written file (e.g. crash mid-write) — do not throw, do not
    // silently wipe evidence on disk; quarantine it and start a fresh index.
    try {
      fs.renameSync(p, p + '.corrupt.' + Date.now());
    } catch (e2) {}
    return [];
  }
}

function saveAll(dir, list) {
  const p = storePath(dir);
  const tmp = p + '.tmp.' + process.pid + '.' + Date.now();
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf8');
  fs.renameSync(tmp, p); // atomic on same filesystem — never leaves a partial store file
}

/**
 * Persist an audio evidence pointer for a call. Upserts on (callSid, recordingSid)
 * so Twilio's in-progress + completed callbacks for the same recording don't
 * duplicate the record.
 */
function recordEvidence(dir, entry) {
  if (!entry || !entry.callSid) throw new Error('call_evidence_store.recordEvidence requires callSid');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const list = loadAll(dir);
  const row = {
    callSid: entry.callSid,
    claimRef: entry.claimRef || null,
    recordingSid: entry.recordingSid || null,
    recordingUrl: entry.recordingUrl || null,
    recordingDuration: entry.recordingDuration != null ? parseInt(entry.recordingDuration, 10) : null,
    recordingStatus: entry.recordingStatus || null,
    capturedAt: entry.capturedAt || Date.now(),
  };
  const existingIdx = list.findIndex(r => r.callSid === row.callSid && r.recordingSid === row.recordingSid);
  let persistedRow = row;
  if (existingIdx >= 0) {
    const prev = list[existingIdx];
    persistedRow = {
      callSid: row.callSid,
      claimRef: entry.claimRef !== undefined ? (entry.claimRef || null) : prev.claimRef,
      recordingSid: row.recordingSid != null ? row.recordingSid : prev.recordingSid,
      recordingUrl: entry.recordingUrl !== undefined ? (entry.recordingUrl || null) : prev.recordingUrl,
      recordingDuration: entry.recordingDuration !== undefined ? row.recordingDuration : prev.recordingDuration,
      recordingStatus: entry.recordingStatus !== undefined ? (entry.recordingStatus || null) : prev.recordingStatus,
      capturedAt: entry.capturedAt || prev.capturedAt || row.capturedAt,
    };
    list[existingIdx] = persistedRow;
  } else {
    list.push(row);
  }
  const trimmed = list.length > MAX_ENTRIES ? list.slice(-MAX_ENTRIES) : list;
  saveAll(dir, trimmed);
  return persistedRow;
}

function getEvidenceByCallSid(dir, callSid) {
  if (typeof callSid !== 'string' || !callSid.trim()) return [];
  return loadAll(dir).filter(r => r.callSid === callSid);
}

function getEvidenceByClaimRef(dir, claimRef) {
  if (typeof claimRef !== 'string' || !claimRef.trim()) return [];
  return loadAll(dir).filter(r => r.claimRef === claimRef);
}

module.exports = { recordEvidence, getEvidenceByCallSid, getEvidenceByClaimRef, storePath };
