'use strict';
/**
 * nlm_client_isolation_guard.js — GL-NLM-04
 * =============================================================================
 * Enforces NotebookLM client & claimant isolation policy against
 * DHV CORP/Governance/00_Governance/CLIENT_NOTEBOOKLM_ISOLATION_REGISTER.json
 * and live_nlmtools_snapshot.json. Blocks any ingestion of client MOUs,
 * client SOTs, or collision/claimant records into personal Google accounts
 * or non-isolated collections.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_REGISTER_PATH = path.resolve(
  __dirname, '..', '..', '..', 'Governance', '00_Governance', 'CLIENT_NOTEBOOKLM_ISOLATION_REGISTER.json'
);

const SENSITIVE_CLIENT_OR_CLAIM_RX = /\b(danny\s+e?arnest|dre\s+armor\s+up|b2b\s+mou|wilderness\s+oak|kiest\s+boulevard|collision\s+report|police\s+crash\s+report|claimant|ssn|policy\s+number|client_sot)\b/i;

function loadIsolationRegister(registerPath = DEFAULT_REGISTER_PATH) {
  return JSON.parse(fs.readFileSync(registerPath, 'utf8'));
}

function validateRegisterIntegrity(register) {
  if (!register || register.id !== 'GL-NLM-04') {
    throw new Error('Invalid GL-NLM-04 register header');
  }
  const accountMap = new Map((register.accounts || []).map((a) => [a.accountId, a]));
  const collectionMap = new Map((register.collections || []).map((c) => [c.collectionId, c]));
  const requiredShortIds = ['f257c207', '7eaedf28', '0f57d81c'];
  const presentShorts = new Set((register.notebooks || []).map((n) => n.shortId));
  for (const reqId of requiredShortIds) {
    if (!presentShorts.has(reqId)) {
      throw new Error(`Missing mandatory notebook ${reqId} in isolation register`);
    }
  }
  const violations = [];
  for (const nb of register.notebooks || []) {
    const reqAcct = accountMap.get(nb.requiredAccountId);
    const reqCol = collectionMap.get(nb.requiredCollectionId);
    if (!reqAcct) throw new Error(`Unknown requiredAccountId ${nb.requiredAccountId} on ${nb.shortId}`);
    if (!reqCol) throw new Error(`Unknown requiredCollectionId ${nb.requiredCollectionId} on ${nb.shortId}`);
    if (nb.containsClientOrClaimantData) {
      if (!reqAcct.allowedForClientOrClaimantData) {
        throw new Error(`Register misconfiguration: ${nb.shortId} requires non-isolated account ${reqAcct.email}`);
      }
      if (!reqCol.allowedForClientOrClaimantData) {
        throw new Error(`Register misconfiguration: ${nb.shortId} requires non-isolated collection ${reqCol.collectionId}`);
      }
      if (nb.observedAccountId !== nb.requiredAccountId) {
        violations.push({
          shortId: nb.shortId,
          observedAccount: nb.observedAccountEmail,
          requiredAccount: nb.requiredAccountEmail,
          status: nb.isolationStatus
        });
      }
    }
  }
  return {
    ok: true,
    totalRegistered: (register.notebooks || []).length,
    stagedMigrationCount: violations.length,
    violations
  };
}

/**
 * Runtime ingestion gate: returns { allowed: false, reason } if a caller tries to
 * upload client/claimant data into a personal Google account or non-isolated collection.
 */
function checkNotebookIngestionAllowed({ targetAccountEmail, targetCollectionId, sourceTitle, sourceText, targetNotebookShortId }, register = null) {
  const reg = register || loadIsolationRegister();
  const acct = (reg.accounts || []).find((a) => a.email.toLowerCase() === String(targetAccountEmail || '').toLowerCase());
  const col = (reg.collections || []).find((c) => c.collectionId === targetCollectionId);
  const content = `${sourceTitle || ''} ${sourceText || ''}`;
  const hasSensitiveClientData = SENSITIVE_CLIENT_OR_CLAIM_RX.test(content);

  if (!acct) {
    return { allowed: false, code: 'ERR_UNKNOWN_GOOGLE_ACCOUNT', reason: `Unregistered Google account: ${targetAccountEmail}` };
  }
  if (hasSensitiveClientData && !acct.allowedForClientOrClaimantData) {
    return {
      allowed: false,
      code: 'ERR_CLIENT_DATA_IN_PERSONAL_ACCOUNT',
      reason: `Blocked client/claimant upload to personal account ${acct.email}; must use service@agentangel.io`
    };
  }
  if (hasSensitiveClientData && col && !col.allowedForClientOrClaimantData) {
    return {
      allowed: false,
      code: 'ERR_CLIENT_DATA_IN_NON_ISOLATED_COLLECTION',
      reason: `Blocked client/claimant upload into non-isolated collection ${col.collectionId}`
    };
  }
  if (hasSensitiveClientData && targetNotebookShortId === '7eaedf28') {
    return {
      allowed: false,
      code: 'ERR_CLIENT_DATA_IN_PLAYBOOK_NOTEBOOK',
      reason: 'Notebook 7eaedf28 is verified non-PII playbook-only; client/claimant uploads are blocked.'
    };
  }
  return { allowed: true, code: 'ALLOWED', hasSensitiveClientData };
}

function verifyAgainstLiveSnapshot(register = null) {
  const reg = register || loadIsolationRegister();
  const snapPath = reg.sourceInventory && reg.sourceInventory.snapshotPath;
  if (!snapPath || !fs.existsSync(snapPath)) {
    return { verified: false, reason: 'Snapshot file absent' };
  }
  const raw = fs.readFileSync(snapPath, 'utf8');
  const sha = crypto.createHash('sha256').update(raw).digest('hex');
  const snap = JSON.parse(raw);
  const projs = snap.YT_NOTEBOOKLM_TOOLS_NOTEBOOKLM_PROJECTS || [];
  const projIds = new Set(projs.map((p) => p.id));
  const missing = (reg.notebooks || []).filter((n) => !projIds.has(n.notebookId)).map((n) => n.notebookId);
  return {
    verified: missing.length === 0,
    snapshotShaMatch: sha === reg.sourceInventory.snapshotSha256,
    snapshotNotebookCount: projs.length,
    missingFromSnapshot: missing
  };
}

module.exports = {
  DEFAULT_REGISTER_PATH,
  SENSITIVE_CLIENT_OR_CLAIM_RX,
  loadIsolationRegister,
  validateRegisterIntegrity,
  checkNotebookIngestionAllowed,
  verifyAgainstLiveSnapshot
};
