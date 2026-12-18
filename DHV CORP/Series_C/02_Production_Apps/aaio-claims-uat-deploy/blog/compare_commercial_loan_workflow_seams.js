#!/usr/bin/env node
'use strict';
// COS-FILE-AUDIT-SERIES-C-COMPARE-COMMERCIAL-LOAN-UNDE-03
// Pass 3: Cross-System Workflows & Handoff Seams for
// compare-commercial-loan-underwriting-software-2026-aloan-ai.html's
// claimed underwriting intake pipeline: webhook payload contracts,
// the post-call 12-defect Groq/AxiRate flywheel, verify_prospect_gate
// handoffs, and Second Brain sync records.

const fs = require('fs');
const path = require('path');

const CANONICAL_UNDERWRITING_NUMBER = '+14699166767';

// --- Webhook payload contract (telephony -> FNOL parser handoff) ---
const WEBHOOK_REQUIRED_FIELDS = ['callSid', 'policyNumber', 'fnolIntent', 'timestamp', 'language'];

function validateWebhookPayload(payload) {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new TypeError('webhook payload must be a non-null object');
  }
  const missing = WEBHOOK_REQUIRED_FIELDS.filter((f) => !(f in payload));
  if (missing.length > 0) {
    return { ok: false, missing };
  }
  if (!['en', 'es'].includes(payload.language)) {
    return { ok: false, missing: [], reason: 'unsupported language: ' + payload.language };
  }
  if (typeof payload.timestamp !== 'number' || payload.timestamp <= 0) {
    return { ok: false, missing: [], reason: 'timestamp must be a positive epoch number' };
  }
  return { ok: true, missing: [] };
}

// --- Post-call 12-defect Groq/AxiRate flywheel ---
const POST_CALL_DEFECTS = [
  'MISSING_POLICY_NUMBER',
  'MISSING_FNOL_LINK_SENT',
  'TRANSCRIPT_NOT_ARCHIVED',
  'ASR_LOW_CONFIDENCE_UNRESOLVED',
  'LANGUAGE_MISMATCH_CALLER_VS_ROUTE',
  'DISPATCH_RULE_NOT_APPLIED',
  'GATE_DECISION_MISSING',
  'SECOND_BRAIN_SYNC_FAILED',
  'CALLBACK_NUMBER_UNRESOLVED',
  'COVERAGE_HALLUCINATION_FLAG',
  'DUPLICATE_CLAIM_NOT_DEDUPED',
  'WEBHOOK_RETRY_EXHAUSTED'
];

function runDefectFlywheel(callRecord) {
  if (typeof callRecord !== 'object' || callRecord === null) {
    throw new TypeError('callRecord must be an object');
  }
  const triggered = POST_CALL_DEFECTS.filter((code) => callRecord[code] === true);
  const flywheel = triggered.length > 0
    ? { engine: 'groq', action: 'AXIRATE_RESCORE', triggeredDefects: triggered }
    : { engine: 'none', action: 'NONE', triggeredDefects: [] };
  return {
    defectCount: triggered.length,
    totalDefects: POST_CALL_DEFECTS.length,
    flywheel
  };
}

// --- verify_prospect_gate handoff ---
function verifyProspectGateHandoff(prospect) {
  if (typeof prospect !== 'object' || prospect === null) {
    throw new TypeError('prospect must be an object');
  }
  if (typeof prospect.hasActivePolicy !== 'boolean') {
    throw new RangeError('prospect.hasActivePolicy must be a boolean');
  }
  if (!prospect.hasActivePolicy) {
    return { gate: 'BLOCKED', reason: 'NO_ACTIVE_POLICY', forwardTo: null };
  }
  if (prospect.severity === 'TOTAL_LOSS' || prospect.severity === 'MAJOR') {
    return { gate: 'PASS', reason: 'ESCALATE_UNDERWRITER', forwardTo: 'senior_underwriter_queue' };
  }
  return { gate: 'PASS', reason: 'STANDARD_INTAKE', forwardTo: 'fnol_parser_queue' };
}

// --- Second Brain sync record ---
function buildSecondBrainSyncRecord(callRecord) {
  if (typeof callRecord !== 'object' || callRecord === null) {
    throw new TypeError('callRecord must be an object');
  }
  if (!callRecord.callSid || !callRecord.policyNumber) {
    throw new RangeError('callRecord must include callSid and policyNumber to sync');
  }
  return {
    source: 'aaio-claims-uat-deploy',
    callSid: callRecord.callSid,
    policyNumber: callRecord.policyNumber,
    severity: callRecord.severity || 'UNKNOWN',
    syncedAt: typeof callRecord.timestamp === 'number' ? callRecord.timestamp : null,
    tags: ['commercial-underwriting', 'fnol', 'cross-system-seam']
  };
}

// --- Cross-file journey seam validation (links resolve on disk) ---
function validateJourneySeams() {
  const blogDir = __dirname;
  const file = 'compare-commercial-loan-underwriting-software-2026-aloan-ai.html';
  const html = fs.readFileSync(path.join(blogDir, file), 'utf8');
  const hrefRe = /href="([^"]+)"/g;
  const findings = [];
  let hrefCount = 0;
  let resolvedCount = 0;
  let m;
  while ((m = hrefRe.exec(html)) !== null) {
    const href = m[1];
    hrefCount++;
    if (href.startsWith('tel:') || href.startsWith('mailto:') || /^https?:\/\//.test(href)) {
      resolvedCount++;
      continue;
    }
    const clean = href.split('#')[0];
    const siteRoot = path.join(blogDir, '..');
    const relPath = clean.startsWith('/') ? clean.slice(1) : clean;
    let candidate = path.join(siteRoot, relPath);
    if (clean.endsWith('/')) candidate = path.join(candidate, 'index.html');
    if (fs.existsSync(candidate) || fs.existsSync(candidate + '.html') || fs.existsSync(path.join(candidate, 'index.html'))) {
      resolvedCount++;
    } else {
      findings.push('unresolved href: ' + href);
    }
  }
  return { ok: findings.length === 0, hrefCount, resolvedCount, findings };
}

module.exports = {
  CANONICAL_UNDERWRITING_NUMBER,
  WEBHOOK_REQUIRED_FIELDS,
  validateWebhookPayload,
  POST_CALL_DEFECTS,
  runDefectFlywheel,
  verifyProspectGateHandoff,
  buildSecondBrainSyncRecord,
  validateJourneySeams
};
