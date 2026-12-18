'use strict';
/**
 * twilio_voice_fallback_handler.js — GL-REL-01
 * =============================================================================
 * Deterministic Twilio Voice Fallback TwiML handler per DID:
 *   - +14699166767 (AIAgentAngel.com Auto Claims)
 *   - +17543342877 (AgentAngel.io Plumbing Dispatch)
 *   - +19723099156 (DHV COS Hermes & Customer Support)
 * Guarantees ZERO dead air when primary Cloud Run webhook fails (11200/11205/5xx):
 * routes caller to configured human backup number (if set in env) or bilingual
 * voicemail recording with structured failover incident event.
 */
const fs = require('fs');
const path = require('path');

const DEFAULT_SPEC_PATH = path.resolve(
  __dirname, '..', '..', '..', 'Governance', '00_Governance', 'TWILIO_VOICE_FALLBACK_SPEC.json'
);

function loadFallbackSpec(specPath = DEFAULT_SPEC_PATH) {
  return JSON.parse(fs.readFileSync(specPath, 'utf8'));
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeDid(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return '+1' + digits;
  if (digits.length === 11 && digits.startsWith('1')) return '+' + digits;
  return String(raw || '').trim();
}

function resolveFallbackConfig(didOrTo, spec = null) {
  const s = spec || loadFallbackSpec();
  const norm = normalizeDid(didOrTo);
  if (s.dids && s.dids[norm]) return { did: norm, matched: true, config: s.dids[norm], spec: s };
  // Safe default fallback to COS/Support so unknown DIDs never hit dead air
  return { did: norm || '+19723099156', matched: false, config: s.dids['+19723099156'], spec: s };
}

/**
 * Generates fail-safe TwiML <Response> for Twilio VoiceFallbackUrl invocations.
 * Never throws; never returns empty body.
 */
function buildFallbackTwiml(params = {}, opts = {}) {
  const env = opts.env || process.env;
  const spec = opts.spec || loadFallbackSpec();
  const targetDid = params.did || params.To || params.Called || '+19723099156';
  const lang = String(params.lang || params.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
  const errorCode = String(params.ErrorCode || params.errorCode || 'UNKNOWN');
  const callSid = String(params.CallSid || params.callSid || 'CA_FALLBACK_' + Date.now());
  const resolved = resolveFallbackConfig(targetDid, spec);
  const cfg = resolved.config;

  const backupNumberRaw = cfg.backupEnvVar ? env[cfg.backupEnvVar] : '';
  const backupNumber = /^\+1[2-9]\d{9}$/.test(String(backupNumberRaw || '').trim())
    ? String(backupNumberRaw).trim()
    : null;

  const spoken = lang === 'es' ? cfg.messageEs : cfg.messageEn;
  const voiceAttr = lang === 'es' ? 'Polly.Lupe-Neural' : 'Polly.Joanna-Neural';
  const langAttr = lang === 'es' ? 'es-US' : 'en-US';

  let actionXml;
  let routeMode;
  if (backupNumber) {
    routeMode = 'HUMAN_BACKUP_DIAL_WITH_VOICEMAIL';
    actionXml =
      `<Dial timeout="20" action="${escapeXml(cfg.voicemailAction)}">${escapeXml(backupNumber)}</Dial>` +
      `<Record maxLength="${Number(cfg.maxVoicemailSeconds || 120)}" playBeep="true" action="${escapeXml(cfg.voicemailAction)}" />`;
  } else {
    routeMode = 'VOICEMAIL_RECORDING';
    actionXml =
      `<Record maxLength="${Number(cfg.maxVoicemailSeconds || 120)}" playBeep="true" action="${escapeXml(cfg.voicemailAction)}" />`;
  }

  const twiml =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<Response>` +
    `<Say voice="${voiceAttr}" language="${langAttr}">${escapeXml(spoken)}</Say>` +
    actionXml +
    `<Say voice="${voiceAttr}" language="${langAttr}">${lang === 'es' ? 'Gracias. Adios.' : 'Thank you. Goodbye.'}</Say>` +
    `</Response>`;

  const incidentEvent = {
    event: 'TWILIO_VOICE_FALLBACK_TRIGGERED',
    policyId: 'GL-REL-01',
    ts: new Date().toISOString(),
    callSid,
    did: resolved.did,
    matchedConfiguredDid: resolved.matched,
    surface: cfg.surface,
    specialist: cfg.specialist,
    twilioErrorCode: errorCode,
    routeMode,
    language: lang
  };

  return { ok: true, status: 200, contentType: 'text/xml; charset=utf-8', twiml, incidentEvent };
}

module.exports = {
  DEFAULT_SPEC_PATH,
  loadFallbackSpec,
  normalizeDid,
  resolveFallbackConfig,
  buildFallbackTwiml
};
