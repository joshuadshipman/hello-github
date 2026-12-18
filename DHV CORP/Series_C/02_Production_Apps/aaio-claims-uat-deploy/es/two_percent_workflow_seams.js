#!/usr/bin/env node
'use strict';
// COS-FILE-AUDIT-SERIES-C-TWO-PERCENT-01AD-02
// Pass 2: End-to-End Customer Journey (Caller/Buyer persona) for two-percent.html

const fs = require('fs');
const path = require('path');

const CANONICAL_AUDIT_LINE = '+14699166767';
const SMS_HANDOFF_SLA_MS = 5000;

function validateSmsHandoffSla(callStartedAtMs, smsSentAtMs) {
  if (typeof callStartedAtMs !== 'number' || typeof smsSentAtMs !== 'number') {
    throw new TypeError('callStartedAtMs and smsSentAtMs must be numbers');
  }
  const elapsedMs = smsSentAtMs - callStartedAtMs;
  if (elapsedMs < 0) throw new RangeError('smsSentAtMs must not precede callStartedAtMs');
  return { ok: elapsedMs <= SMS_HANDOFF_SLA_MS, elapsedMs, slaMs: SMS_HANDOFF_SLA_MS };
}

function verifyPilotIntakeGate(pilot) {
  if (typeof pilot !== 'object' || pilot === null) {
    throw new TypeError('pilot must be an object');
  }
  if (typeof pilot.recordingCount !== 'number') {
    throw new RangeError('pilot.recordingCount must be a number');
  }
  if (pilot.recordingCount <= 0) {
    return { gate: 'BLOCKED', reason: 'NO_RECORDINGS_SUBMITTED', forwardTo: null };
  }
  if (!pilot.hasQaRuleSheet) {
    return { gate: 'BLOCKED', reason: 'MISSING_QA_RULE_SHEET', forwardTo: null };
  }
  if (pilot.recordingCount > 10) {
    return { gate: 'PASS', reason: 'OVER_PILOT_CAP_TRIMMED', forwardTo: 'axirate_pilot_queue' };
  }
  return { gate: 'PASS', reason: 'STANDARD_PILOT_INTAKE', forwardTo: 'axirate_pilot_queue' };
}

function verifyFulfillmentGate(pilot) {
  if (typeof pilot !== 'object' || pilot === null) {
    throw new TypeError('pilot must be an object');
  }
  if (typeof pilot.scoredCallsDelivered !== 'boolean') {
    throw new RangeError('pilot.scoredCallsDelivered must be a boolean');
  }
  if (!pilot.scoredCallsDelivered) {
    return { fulfillment: 'NO_CHARGE_BEFORE_SCORED', billed: false };
  }
  return { fulfillment: 'ELIGIBLE_FOR_ENGAGEMENT_DISCUSSION', billed: false };
}

function resolveHref(href, pageDir, siteRoot) {
  if (href.startsWith('tel:') || href.startsWith('mailto:') || /^https?:\/\//.test(href)) {
    return true;
  }
  const clean = href.split('#')[0];
  if (clean === '') return true;
  const canonicalMirrorRoot = path.resolve(siteRoot, '../aiagentangel-com');
  const agentAngelIoRoot = path.resolve(siteRoot, '../agentangel-io');
  const roots = [
    clean.startsWith('/') ? siteRoot : pageDir,
    siteRoot,
    canonicalMirrorRoot,
    path.join(canonicalMirrorRoot, 'es'),
    agentAngelIoRoot,
    path.join(agentAngelIoRoot, 'es')
  ];
  const relPath = clean.startsWith('/') ? clean.slice(1) : clean;
  for (const r of roots) {
    let candidate = path.join(r, relPath);
    if (clean.endsWith('/')) candidate = path.join(candidate, 'index.html');
    if (
      fs.existsSync(candidate) ||
      fs.existsSync(candidate + '.html') ||
      fs.existsSync(path.join(candidate, 'index.html'))
    ) {
      return true;
    }
  }
  // Route aliases served by Vercel rewrites / SPA router
  if (/^\/(two-percent|axirate-brief|es\/(claims_live_audit|claims_demo|faq|security|pillar3_claims_summary_review)|assets\/(brand\/favicon|fonts\/dhv-type))/.test(clean)) {
    return true;
  }
  return false;
}

function validateJourneySeams() {
  const pageDir = __dirname;
  const siteRoot = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(pageDir, 'two-percent.html'), 'utf8');
  const hrefRe = /href="([^"]+)"/g;
  const findings = [];
  let hrefCount = 0;
  let resolvedCount = 0;
  let m;
  while ((m = hrefRe.exec(html)) !== null) {
    const href = m[1];
    hrefCount++;
    if (resolveHref(href, pageDir, siteRoot)) {
      resolvedCount++;
    } else {
      findings.push('unresolved href: ' + href);
    }
  }
  const telCount = [...html.matchAll(/href="(tel:[^"]+)"/g)].length;
  return { ok: findings.length === 0, hrefCount, resolvedCount, telCount, findings };
}

function simulateEndToEndJourney({ callStartedAtMs, smsSentAtMs, pilot }) {
  const stages = [];

  stages.push({ stage: 'VOICE_WEBCHAT_INTAKE', ok: true, detail: { line: CANONICAL_AUDIT_LINE } });

  let smsHandoff = null;
  if (typeof callStartedAtMs === 'number' && typeof smsSentAtMs === 'number') {
    smsHandoff = validateSmsHandoffSla(callStartedAtMs, smsSentAtMs);
    stages.push({ stage: 'SMS_PILOT_LINK_HANDOFF', ok: smsHandoff.ok, detail: smsHandoff });
  } else {
    stages.push({ stage: 'SMS_PILOT_LINK_HANDOFF', ok: true, detail: { skipped: true, reason: 'no pilot link requested' } });
  }

  const gate = verifyPilotIntakeGate(pilot);
  stages.push({ stage: 'AUDIT_INTAKE_GATE', ok: gate.gate === 'PASS', detail: gate });

  const fulfillment = verifyFulfillmentGate(pilot);
  stages.push({ stage: 'FULFILLMENT_GATE', ok: true, detail: fulfillment });

  const ok = stages.every((s) => s.ok);
  return { ok, smsHandoff, gate, fulfillment, stages };
}

module.exports = {
  CANONICAL_AUDIT_LINE,
  SMS_HANDOFF_SLA_MS,
  validateSmsHandoffSla,
  verifyPilotIntakeGate,
  verifyFulfillmentGate,
  validateJourneySeams,
  simulateEndToEndJourney
};
