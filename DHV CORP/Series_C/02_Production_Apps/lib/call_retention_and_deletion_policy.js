'use strict';
/**
 * call_retention_and_deletion_policy.js — GL-DATA-01
 * =============================================================================
 * Enforces Call Recording & Transcript Retention windows and Deletion-on-Request
 * (DSAR / carrier purge) across call_evidence_store.json and local transcript
 * artifact directories, emitting zero-PII SHA-256 deletion audit receipts.
 * Zero external dependencies.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const evidenceStore = require(path.resolve(__dirname, '..', 'call_evidence_store.js'));

const DEFAULT_POLICY_PATH = path.resolve(
  __dirname, '..', '..', '..', 'Governance', '00_Governance', 'CALL_RECORDING_AND_TRANSCRIPT_RETENTION_POLICY.json'
);

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function loadRetentionPolicy(policyPath = DEFAULT_POLICY_PATH) {
  return JSON.parse(fs.readFileSync(policyPath, 'utf8'));
}

function hashIdentifier(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex');
}

function resolveRetentionDays(entry, policy) {
  const w = (policy && policy.retentionWindowsDays) || {};
  if (entry && entry.zeroRetention === true) return 0;
  const surface = String((entry && (entry.surface || entry.vertical || entry.mode)) || 'trades').toLowerCase();
  if (surface.includes('claim')) return Number(w.claims_fnol_audio_recordings ?? 90);
  if (surface.includes('cos') || surface.includes('support')) return Number(w.cos_support_audio_recordings ?? 30);
  return Number(w.trades_demo_audio_recordings ?? 30);
}

function readEvidenceList(storeDir) {
  const p = evidenceStore.storePath(storeDir);
  if (!fs.existsSync(p)) return [];
  const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
  return Array.isArray(parsed) ? parsed : [];
}

function writeEvidenceListAtomic(storeDir, list) {
  fs.mkdirSync(storeDir, { recursive: true });
  const p = evidenceStore.storePath(storeDir);
  const tmp = `${p}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf8');
  fs.renameSync(tmp, p);
}

function removeCallArtifacts(artifactsDir, callSid) {
  const removedFiles = [];
  if (!artifactsDir || !fs.existsSync(artifactsDir) || !callSid) return removedFiles;
  const safeSid = String(callSid).replace(/[^A-Za-z0-9_-]/g, '');
  if (!safeSid) return removedFiles;
  for (const name of fs.readdirSync(artifactsDir)) {
    if (name.includes(safeSid)) {
      const full = path.join(artifactsDir, name);
      if (fs.statSync(full).isFile()) {
        fs.unlinkSync(full);
        removedFiles.push(name);
      }
    }
  }
  return removedFiles;
}

function purgeExpiredEvidence(storeDir, opts = {}) {
  const nowMs = typeof opts.nowMs === 'number' ? opts.nowMs : Date.now();
  const policy = opts.policy || loadRetentionPolicy();
  const artifactsDir = opts.artifactsDir || null;
  const list = readEvidenceList(storeDir);
  const kept = [];
  const purgedCallSids = [];
  const deletedFiles = [];

  for (const row of list) {
    const retentionDays = resolveRetentionDays(row, policy);
    const capturedAt = Number(row.capturedAt || 0);
    const ageMs = nowMs - capturedAt;
    const isExpired = retentionDays === 0 ? ageMs >= 0 : ageMs > retentionDays * MS_PER_DAY;
    if (isExpired) {
      purgedCallSids.push(row.callSid);
      deletedFiles.push(...removeCallArtifacts(artifactsDir, row.callSid));
    } else {
      kept.push(row);
    }
  }

  writeEvidenceListAtomic(storeDir, kept);
  return { ok: true, purgedCount: purgedCallSids.length, remainingCount: kept.length, purgedCallSids, deletedFiles };
}

function executeDeletionOnRequest(storeDir, request = {}) {
  const { callSid, claimRef, requester = 'verified_requester', reason = 'data_subject_deletion_request', artifactsDir = null, auditLogPath = null } = request;
  if (!callSid && !claimRef) {
    throw new Error('ERR_DELETION_TARGET_REQUIRED: provide callSid or claimRef');
  }
  const list = readEvidenceList(storeDir);
  const kept = [];
  const removedRows = [];
  const deletedFiles = [];

  for (const row of list) {
    const match = (callSid && row.callSid === callSid) || (claimRef && row.claimRef === claimRef);
    if (match) {
      removedRows.push(row);
      deletedFiles.push(...removeCallArtifacts(artifactsDir, row.callSid));
    } else {
      kept.push(row);
    }
  }

  writeEvidenceListAtomic(storeDir, kept);

  const receipt = {
    receiptId: 'DEL-' + crypto.randomBytes(6).toString('hex').toUpperCase(),
    policyId: 'GL-DATA-01',
    executedAt: new Date().toISOString(),
    requesterRole: String(requester),
    reason: String(reason),
    targetHashSha256: hashIdentifier(callSid || claimRef),
    recordsDeleted: removedRows.length,
    artifactFilesDeletedCount: deletedFiles.length,
    piiRetained: false
  };

  const logTarget = auditLogPath || path.join(storeDir, 'deletion_requests_audit.jsonl');
  fs.mkdirSync(path.dirname(logTarget), { recursive: true });
  fs.appendFileSync(logTarget, JSON.stringify(receipt) + '\n', 'utf8');

  return { ok: true, receipt, remainingCount: kept.length, deletedFiles };
}

module.exports = {
  DEFAULT_POLICY_PATH,
  loadRetentionPolicy,
  resolveRetentionDays,
  purgeExpiredEvidence,
  executeDeletionOnRequest,
  hashIdentifier
};
