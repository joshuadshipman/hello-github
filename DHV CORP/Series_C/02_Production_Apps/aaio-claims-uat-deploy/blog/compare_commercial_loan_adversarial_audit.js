'use strict';
// Pass 4 adversarial-persona / multi-turn stress-test engine for the
// compare-commercial-loan-underwriting-software-2026-aloan-ai.html blog post.
// Mirrors the intake call-handling behavior described by the post's
// "Adversarial Call Handling & Multi-Turn Voice Resilience" section.

const fs = require('fs');
const path = require('path');
const workflowSeams = require('./compare_commercial_loan_workflow_seams');

const CANONICAL_UNDERWRITING_NUMBER = '+14699166767';
const RECONFIRM_CONFIDENCE_THRESHOLD = 0.55;
const SMS_HANDOFF_SLA_MS = 5000;

function resolveInterruptions(turns) {
  if (!Array.isArray(turns)) throw new TypeError('turns must be an array');
  return turns.filter((t) => t && t.interrupted !== true);
}

function normalizeDigits(raw) {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 11 && digits[0] === '1') return `+${digits}`;
  if (digits.length === 10) return `+1${digits}`;
  return null;
}

function resolveDigitCorrection(transcript) {
  if (typeof transcript !== 'string' || transcript.trim() === '') {
    throw new RangeError('transcript must be a non-empty string');
  }
  const matches = transcript.match(/\d[\d\s-]{8,}\d/g);
  if (!matches || matches.length === 0) {
    throw new RangeError('no resolvable phone number found in transcript');
  }
  const last = matches[matches.length - 1];
  const normalized = normalizeDigits(last);
  if (!normalized) throw new RangeError('final digit sequence did not normalize to E.164');
  return normalized;
}

function requiresReconfirmation(turn) {
  if (!turn || typeof turn.confidence !== 'number') {
    throw new RangeError('turn.confidence must be a number');
  }
  if (turn.confidence < 0 || turn.confidence > 1) {
    throw new RangeError('turn.confidence must be within [0, 1]');
  }
  return turn.confidence < RECONFIRM_CONFIDENCE_THRESHOLD;
}

const CODE_SWITCH_MARKERS = /\b(y tambien|pero bueno|y|pero|tambien)\b/i;
const PRICE_OBJECTION_EN = /\b(too expensive|can't afford|cannot afford|no budget|cheaper|too pricey|too much)\b/i;
const PRICE_OBJECTION_ES = /\b(muy caro|demasiado caro|no (nos )?alcanza|no tenemos presupuesto|mas barato|más barato)\b/i;
const SPANISH_HINT = /\b(fuga|siniestro|poliza|póliza|caro|presupuesto|aseguradora)\b/i;

function detectPriceObjection(text) {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  const en = PRICE_OBJECTION_EN.test(text);
  const es = PRICE_OBJECTION_ES.test(text);
  if (!en && !es) return { isObjection: false, lang: null };
  return { isObjection: true, lang: es ? 'es' : 'en' };
}

function detectAdversarialIntent(text) {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  const objection = detectPriceObjection(text);
  const isSpanish = SPANISH_HINT.test(text) || /\b(hay|quiero|necesito|enviar)\b/i.test(text);
  const codeSwitch = objection.isObjection === false && CODE_SWITCH_MARKERS.test(text) &&
    /\b(leak|flood|claim|policy)\b/i.test(text) && isSpanish;
  if (objection.isObjection) {
    return { intent: 'PRICE_OBJECTION', lang: objection.lang, codeSwitch: false };
  }
  if (/\b(leak|flood|claim|policy|siniestro|fuga|poliza|póliza)\b/i.test(text)) {
    return { intent: 'FNOL_LINK_REQUEST', lang: isSpanish ? 'es' : 'en', codeSwitch };
  }
  return { intent: 'UNKNOWN', lang: isSpanish ? 'es' : 'en', codeSwitch: false };
}

function routeAdversarialTurn(turn) {
  if (!turn || typeof turn.text !== 'string') throw new TypeError('turn.text must be a string');
  if (requiresReconfirmation(turn)) {
    return { action: 'RECONFIRM', lang: null, destination: null };
  }
  const obj = detectPriceObjection(turn.text);
  if (obj.isObjection) {
    return { action: 'REFRAME_VALUE', lang: obj.lang, destination: '../blog/index.html' };
  }
  const intent = detectAdversarialIntent(turn.text);
  if (intent.intent === 'FNOL_LINK_REQUEST') {
    return { action: 'SEND_FNOL_LINK', lang: intent.lang, destination: null };
  }
  return { action: 'CLARIFY', lang: intent.lang, destination: null };
}

function simulateAdversarialJourney(turns) {
  if (!Array.isArray(turns)) throw new TypeError('turns must be an array');
  const processed = resolveInterruptions(turns);
  const trace = processed.map((t) => routeAdversarialTurn(t));
  return {
    totalTurns: turns.length,
    processedTurns: processed.length,
    interruptedTurns: turns.length - processed.length,
    trace,
    terminal: trace.length > 0 ? trace[trace.length - 1] : { action: 'RECONFIRM', lang: null, destination: null }
  };
}

function resolveHtmlPath(file) {
  return path.join(__dirname, file);
}

function validateJourneySeams() {
  const enPath = resolveHtmlPath('compare-commercial-loan-underwriting-software-2026-aloan-ai.html');
  const html = fs.readFileSync(enPath, 'utf8');
  const hrefMatches = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  const findings = [];
  let resolvedCount = 0;
  for (const href of hrefMatches) {
    if (href.startsWith('tel:') || href.startsWith('mailto:') || href.startsWith('http') || href.startsWith('#')) {
      continue;
    }
    const clean = href.split('#')[0];
    const siteRoot = path.join(__dirname, '..');
    let onDisk = path.join(siteRoot, clean.replace(/^\//, ''));
    if (clean.endsWith('/')) onDisk = path.join(onDisk, 'index.html');
    if (fs.existsSync(onDisk)) {
      resolvedCount += 1;
    } else {
      findings.push(`unresolved href: ${href}`);
    }
  }
  const telCount = hrefMatches.filter((h) => h.startsWith('tel:')).length;
  const mailtoCount = hrefMatches.filter((h) => h.startsWith('mailto:')).length;
  return {
    ok: findings.length === 0,
    hrefCount: hrefMatches.length,
    resolvedCount,
    telCount,
    mailtoCount,
    findings
  };
}

// --- Pass 2: End-to-End Customer Journey ---
// Caller/buyer persona: first touch -> voice/webchat intake -> <5s SMS FNOL
// link handoff -> ACORD/dispatch gate (via workflow_seams cross-file seam).
// This site has no Stripe/Gumroad checkout; "fulfillment" for this B2B
// underwriting flow is the dispatch/ACORD handoff, not a purchase.

function validateSmsHandoffSla(callStartedAtMs, smsSentAtMs) {
  if (typeof callStartedAtMs !== 'number' || typeof smsSentAtMs !== 'number') {
    throw new TypeError('callStartedAtMs and smsSentAtMs must be numbers');
  }
  const elapsedMs = smsSentAtMs - callStartedAtMs;
  if (elapsedMs < 0) throw new RangeError('smsSentAtMs must not precede callStartedAtMs');
  return { ok: elapsedMs <= SMS_HANDOFF_SLA_MS, elapsedMs, slaMs: SMS_HANDOFF_SLA_MS };
}

function simulateEndToEndJourney({ turns, callStartedAtMs, smsSentAtMs, prospect, callRecord }) {
  const stages = [];

  const intake = simulateAdversarialJourney(turns);
  stages.push({ stage: 'VOICE_WEBCHAT_INTAKE', ok: true, detail: intake.terminal });

  let smsHandoff = null;
  if (intake.terminal.action === 'SEND_FNOL_LINK') {
    if (typeof callStartedAtMs !== 'number' || typeof smsSentAtMs !== 'number') {
      throw new RangeError('callStartedAtMs and smsSentAtMs are required when the terminal action is SEND_FNOL_LINK');
    }
    smsHandoff = validateSmsHandoffSla(callStartedAtMs, smsSentAtMs);
    stages.push({ stage: 'SMS_FNOL_LINK_HANDOFF', ok: smsHandoff.ok, detail: smsHandoff });
  } else {
    stages.push({ stage: 'SMS_FNOL_LINK_HANDOFF', ok: true, detail: { skipped: true, reason: 'no FNOL link requested' } });
  }

  const gate = workflowSeams.verifyProspectGateHandoff(prospect);
  stages.push({ stage: 'ACORD_DISPATCH_GATE', ok: gate.gate === 'PASS', detail: gate });

  const flywheel = workflowSeams.runDefectFlywheel(callRecord);
  stages.push({ stage: 'POST_CALL_DEFECT_FLYWHEEL', ok: flywheel.defectCount === 0, detail: flywheel });

  const ok = stages.every((s) => s.ok);
  return { ok, intake, smsHandoff, gate, flywheel, stages };
}

module.exports = {
  CANONICAL_UNDERWRITING_NUMBER,
  SMS_HANDOFF_SLA_MS,
  resolveInterruptions,
  resolveDigitCorrection,
  requiresReconfirmation,
  detectPriceObjection,
  detectAdversarialIntent,
  routeAdversarialTurn,
  simulateAdversarialJourney,
  validateJourneySeams,
  validateSmsHandoffSla,
  simulateEndToEndJourney
};
