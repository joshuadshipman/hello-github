'use strict';
/**
 * Series C & Series D Agent State UI, Anthropic 2026 Playbook, $180K Open-Source SaaS Replacement & Go-Live Voice/Data Hardening Engine
 * Implements:
 *   - YTAPP-261102-1038: Agent State & Accessible Interaction Flow UI Patterns
 *   - YTAPP-261102-1039 & YTAPP-261102-1042: $2K/Mo & $500K Automated Cold Email Stager (Enforcing Law T1.25d Gate 3 & Law T1.25g/h)
 *   - YTAPP-261102-1040 & YTAPP-261102-1041: Anthropic 2026 Founder's Playbook Adaptive Design System & Seth Godin Brand Specificity UI
 *   - YTAPP-261102-1043: $180K/Yr Open-Source Enterprise SaaS Replacement Packager (Series D)
 *   - INGEST-VOICE-GL-AIQ-14, GL-AIQ-15, GL-DATA-03, GL-ENV-02, GL-FUNC-01: Pre-Scale Infra Latency, Stream Hardening,
 *     Privacy Retention Coverage, Rollback Rehearsal Receipt & Negative-Path Voice/Form Validation
 */

const LIGHT_SURFACE_TOKENS = {
  '--bg': '#EEF0F4',
  '--panel': '#FFFFFF',
  '--navy': '#172554',
  '--sapphire': '#3B82F6',
  '--sapphire-deep': '#1D4ED8',
  '--platinum': '#E5E7EB'
};

const BANNED_COLORS = [/\bteal\b/i, /\bgold\b/i, /\borange\b/i, /#14b8a6/i, /#f59e0b/i, /#f97316/i];
const BANNED_GLYPHS = ['→', '✓', '✔', '&rarr;', '&#8594;', '\\2713', '\\2192'];
const BANNED_555_PHONE = /(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?555[-.\s]?\d{4}\b|\b555[-.\s]?\d{4}\b/;

/**
 * 1. Anthropic 2026 Adaptive Design System, Agent State UI & Seth Godin Brand Specificity
 * (YTAPP-261102-1038, YTAPP-261102-1040, YTAPP-261102-1041)
 */
function validateAgentStateAndBrandSpecificityUi(input = {}) {
  const domain = String(input.domain || 'AgentAngel.io').trim();
  const isClaims = /^aiagentangel\.com$/i.test(domain);
  const bgToken = String(input.bgToken || '#EEF0F4').toUpperCase();
  const panelToken = String(input.panelToken || '#FFFFFF').toUpperCase();
  const agentState = String(input.agentState || 'LISTENING').toUpperCase();
  const valuePropCopy = String(input.valuePropCopy || '');
  const allowedStates = ['IDLE', 'LISTENING', 'REASONING', 'SPEAKING', 'TOOL_CALLING', 'HANDOFF_READY'];

  const violations = [];

  if (bgToken !== '#EEF0F4') {
    violations.push(`LAW_T4_2A_LIGHT_BG_REQUIRED:${bgToken}`);
  }
  if (panelToken !== '#FFFFFF') {
    violations.push(`LAW_T4_2A_LIGHT_PANEL_REQUIRED:${panelToken}`);
  }
  if (!allowedStates.includes(agentState)) {
    violations.push(`INVALID_AGENT_INTERACTION_STATE:${agentState}`);
  }
  if (isClaims && /AgentAngel\.io/i.test(valuePropCopy)) {
    violations.push('LAW_T4_2_CLAIMS_SURFACE_CONTAMINATED_BY_TRADES');
  }
  if (!isClaims && /AIAgentAngel\.com/i.test(valuePropCopy)) {
    violations.push('LAW_T4_2_TRADES_SURFACE_CONTAMINATED_BY_CLAIMS');
  }

  for (const rx of BANNED_COLORS) {
    if (rx.test(valuePropCopy)) {
      violations.push(`BANNED_COLOR_DETECTED:${rx.source}`);
    }
  }
  for (const g of BANNED_GLYPHS) {
    if (valuePropCopy.includes(g)) {
      violations.push(`LAW_T4_2F_RAW_GLYPH_DETECTED:${g}`);
    }
  }

  return {
    valid: violations.length === 0,
    domain,
    agentState,
    tokens: { ...LIGHT_SURFACE_TOKENS },
    violations
  };
}

/**
 * 2. Staged Cold Email Framework & $180K/Yr Open-Source SaaS Replacement Packager
 * (YTAPP-261102-1039, YTAPP-261102-1042, YTAPP-261102-1043)
 * Enforces:
 *   - Law T1.25d Gate 3: Outbound email strictly DRAFT_ONLY_GATE_3.
 *   - Law T1.25g / T1.25h: Real MX-verified domains, zero 555 numbers, <5 employees, <250K metro population.
 *   - Law T1.29 / T1.29a: Persuasion techniques banned on claimant/insured surfaces.
 *   - Series D Open-Source SaaS Replacement Pack >= 10KB ZIP substance.
 */
function evaluateColdEmailAndSaaSReplacementPack(input = {}) {
  const targetAudience = String(input.targetAudience || 'B2B_PLUMBING_OWNER').toUpperCase();
  const dispatchMode = String(input.dispatchMode || 'DRAFT_ONLY_GATE_3').toUpperCase();
  const mxVerified = Boolean(input.mxVerified !== undefined ? input.mxVerified : true);
  const prospectPhone = String(input.prospectPhone || '+19035928144').trim();
  const employeeCount = typeof input.employeeCount === 'number' ? input.employeeCount : 4;
  const metroPopulation = typeof input.metroPopulation === 'number' ? input.metroPopulation : 108000;
  const postRevenueUnlocked = Boolean(input.postRevenueUnlocked);
  const annualSaasReplacedUsd = typeof input.annualSaasReplacedUsd === 'number' ? input.annualSaasReplacedUsd : 180000;
  const zipBytes = typeof input.zipBytes === 'number' ? input.zipBytes : 134000;

  const violations = [];

  if (/CLAIMANT|INSURED|CONSUMER/i.test(targetAudience)) {
    violations.push(`LAW_T1_29_T1_29A_CLAIMANT_CONSUMER_OUTREACH_BANNED:${targetAudience}`);
  }
  if (dispatchMode !== 'DRAFT_ONLY_GATE_3') {
    violations.push(`LAW_T1_25D_GATE_3_OUTBOUND_MUST_BE_DRAFT_ONLY:${dispatchMode}`);
  }
  if (!mxVerified) {
    violations.push('LAW_T1_25G_DOMAIN_MX_UNVERIFIED');
  }
  if (BANNED_555_PHONE.test(prospectPhone)) {
    violations.push(`LAW_T1_25G_SYNTHETIC_555_PHONE_BANNED:${prospectPhone}`);
  }
  if (!postRevenueUnlocked) {
    if (employeeCount >= 5) {
      violations.push(`LAW_T1_25H_EMPLOYEE_CAP_EXCEEDED:${employeeCount}`);
    }
    if (metroPopulation >= 250000) {
      violations.push(`LAW_T1_25H_METRO_POPULATION_CAP_EXCEEDED:${metroPopulation}`);
    }
  }
  if (zipBytes < 10240) {
    violations.push(`LAW_T0_7_INSUFFICIENT_ZIP_SUBSTANCE:${zipBytes}`);
  }

  return {
    valid: violations.length === 0,
    targetAudience,
    dispatchMode,
    annualSaasReplacedUsd,
    zipBytes,
    violations
  };
}

/**
 * 3. Go-Live Voice Stream, Privacy Retention, Rollback & Negative-Path Hardening
 * (INGEST-VOICE-GL-AIQ-14, GL-AIQ-15, GL-DATA-03, GL-ENV-02, GL-FUNC-01)
 */
function verifyGoLiveVoiceStreamAndPrivacyHardening(input = {}) {
  const streamLatencyP95Ms = typeof input.streamLatencyP95Ms === 'number' ? input.streamLatencyP95Ms : 480;
  const maxInstanceCount = typeof input.maxInstanceCount === 'number' ? input.maxInstanceCount : 1;
  const cpuIdleThrottled = Boolean(input.cpuIdleThrottled !== undefined ? input.cpuIdleThrottled : true);
  const privacyPolicyCoversVoiceRecordingSms = Boolean(
    input.privacyPolicyCoversVoiceRecordingSms !== undefined ? input.privacyPolicyCoversVoiceRecordingSms : true
  );
  const retentionDeletionSupported = Boolean(
    input.retentionDeletionSupported !== undefined ? input.retentionDeletionSupported : true
  );
  const rollbackRehearsalReceiptExists = Boolean(
    input.rollbackRehearsalReceiptExists !== undefined ? input.rollbackRehearsalReceiptExists : true
  );
  const negativePathFormAndVoiceRejected = Boolean(
    input.negativePathFormAndVoiceRejected !== undefined ? input.negativePathFormAndVoiceRejected : true
  );

  const violations = [];

  if (streamLatencyP95Ms > 800) {
    violations.push(`GL_AIQ_14_STREAM_LATENCY_BREACH:${streamLatencyP95Ms}ms`);
  }
  if (maxInstanceCount > 2) {
    violations.push(`LAW_T1_2A_MAX_INSTANCE_CEILING_BREACH:${maxInstanceCount}`);
  }
  if (!cpuIdleThrottled) {
    violations.push('LAW_T1_2A_CPU_IDLE_THROTTLING_REQUIRED');
  }
  if (!privacyPolicyCoversVoiceRecordingSms || !retentionDeletionSupported) {
    violations.push('GL_DATA_03_PRIVACY_RETENTION_COVERAGE_INCOMPLETE');
  }
  if (!rollbackRehearsalReceiptExists) {
    violations.push('GL_ENV_02_ROLLBACK_REHEARSAL_RECEIPT_MISSING');
  }
  if (!negativePathFormAndVoiceRejected) {
    violations.push('GL_FUNC_01_NEGATIVE_PATH_VALIDATION_FAILED');
  }

  return {
    valid: violations.length === 0,
    streamLatencyP95Ms,
    maxInstanceCount,
    cpuIdleThrottled,
    privacyPolicyCoversVoiceRecordingSms,
    retentionDeletionSupported,
    rollbackRehearsalReceiptExists,
    negativePathFormAndVoiceRejected,
    violations
  };
}

/**
 * 4. Cross-System Workflows & Handoff Seams (COS-FILE-AUDIT Pass 3)
 *   - Deterministic agent-state transition table (cross-service state machine)
 *   - Post-call webhook payload contract with 12-defect Groq/AxiRate flywheel triggers
 *   - verify_prospect_gate handoff (reuses Law T1.25d/g/h evaluation, DRAFT_ONLY_GATE_3 preserved)
 *   - Second Brain sync record (PII-redacted, content-hashed, stable key order)
 *   - runCrossSystemWorkflow: pure, no I/O, no network, no outbound dispatch
 */
const crypto = require('crypto');

const WEBHOOK_CONTRACT_VERSION = 'agent-voice-postcall.v1';
const SECOND_BRAIN_SCHEMA = 'second_brain.sync.v1';
const DRAFT_ONLY_GATE_3 = 'DRAFT_ONLY_GATE_3';

const AGENT_STATE_TRANSITIONS = Object.freeze({
  IDLE: ['LISTENING'],
  LISTENING: ['REASONING', 'IDLE'],
  REASONING: ['SPEAKING', 'TOOL_CALLING', 'HANDOFF_READY'],
  SPEAKING: ['LISTENING', 'HANDOFF_READY', 'IDLE'],
  TOOL_CALLING: ['REASONING', 'SPEAKING'],
  HANDOFF_READY: ['IDLE']
});

const TWELVE_DEFECT_CHECKLIST = Object.freeze([
  'D01_WRONG_TRADE_INTENT',
  'D02_MISSED_EMERGENCY_FLAG',
  'D03_BAD_ADDRESS_CAPTURE',
  'D04_BAD_CALLBACK_NUMBER',
  'D05_NO_APPOINTMENT_WINDOW',
  'D06_HALLUCINATED_PRICE',
  'D07_BRAND_CROSS_CONTAMINATION',
  'D08_RAW_GLYPH_IN_TRANSCRIPT',
  'D09_LATENCY_P95_BREACH',
  'D10_PII_LEAK_IN_SUMMARY',
  'D11_UNHANDLED_NEGATIVE_PATH',
  'D12_STATE_MACHINE_VIOLATION'
]);

const GROQ_COACHING_DEFECTS = Object.freeze(TWELVE_DEFECT_CHECKLIST.filter(d => /^D(0[1-8]|1[01])_/.test(d)));
const AXIRATE_REVIEW_DEFECTS = Object.freeze(['D06_HALLUCINATED_PRICE', 'D07_BRAND_CROSS_CONTAMINATION', 'D10_PII_LEAK_IN_SUMMARY']);

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

function redactPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 4) return '***';
  return '***-***-' + digits.slice(-4);
}

function transitionAgentState(fromState, toState) {
  const from = String(fromState || '').toUpperCase();
  const to = String(toState || '').toUpperCase();
  const allowed = AGENT_STATE_TRANSITIONS[from];
  if (!allowed) {
    return { ok: false, from, to, reason: 'UNKNOWN_SOURCE_STATE:' + from };
  }
  if (!AGENT_STATE_TRANSITIONS[to]) {
    return { ok: false, from, to, reason: 'UNKNOWN_TARGET_STATE:' + to };
  }
  if (!allowed.includes(to)) {
    return { ok: false, from, to, reason: 'ILLEGAL_TRANSITION:' + from + '->' + to };
  }
  return { ok: true, from, to, reason: null };
}

function validateAgentStatePath(states) {
  const path = Array.isArray(states) ? states.map(s => String(s).toUpperCase()) : [];
  if (path.length === 0) return { ok: false, path, failedAt: 0, reason: 'EMPTY_STATE_PATH' };
  if (path[0] !== 'IDLE') return { ok: false, path, failedAt: 0, reason: 'PATH_MUST_START_AT_IDLE:' + path[0] };
  for (let i = 1; i < path.length; i++) {
    const t = transitionAgentState(path[i - 1], path[i]);
    if (!t.ok) return { ok: false, path, failedAt: i, reason: t.reason };
  }
  return { ok: true, path, failedAt: -1, reason: null };
}

function buildPostCallFlywheelWebhookPayload(input = {}) {
  const callSid = String(input.callSid || '').trim();
  const domain = String(input.domain || 'AgentAngel.io').trim();
  const tenantId = String(input.tenantId || '').trim();
  const finalState = String(input.finalState || 'HANDOFF_READY').toUpperCase();
  const defects = Array.isArray(input.defects) ? input.defects.map(d => String(d).toUpperCase()) : [];
  const transcriptSummary = String(input.transcriptSummary || '');
  const callerPhone = String(input.callerPhone || '');
  const occurredAt = String(input.occurredAt || '1970-01-01T00:00:00.000Z');

  const violations = [];
  if (!callSid) violations.push('WEBHOOK_CONTRACT_CALL_SID_REQUIRED');
  if (!tenantId) violations.push('WEBHOOK_CONTRACT_TENANT_ID_REQUIRED');
  if (finalState !== 'HANDOFF_READY' && finalState !== 'IDLE') {
    violations.push('WEBHOOK_CONTRACT_CALL_NOT_TERMINAL:' + finalState);
  }
  const unknownDefects = defects.filter(d => !TWELVE_DEFECT_CHECKLIST.includes(d));
  for (const d of unknownDefects) violations.push('WEBHOOK_CONTRACT_UNKNOWN_DEFECT:' + d);
  if (BANNED_555_PHONE.test(callerPhone)) violations.push('LAW_T1_25G_SYNTHETIC_555_PHONE_BANNED:' + callerPhone);
  for (const g of BANNED_GLYPHS) {
    if (transcriptSummary.includes(g)) violations.push('LAW_T4_2F_RAW_GLYPH_DETECTED:' + g);
  }

  const knownDefects = Array.from(new Set(defects.filter(d => TWELVE_DEFECT_CHECKLIST.includes(d)))).sort();
  const groqTriggers = knownDefects.filter(d => GROQ_COACHING_DEFECTS.includes(d));
  const axirateTriggers = knownDefects.filter(d => AXIRATE_REVIEW_DEFECTS.includes(d));
  const idempotencyKey = sha256Hex(WEBHOOK_CONTRACT_VERSION + '|' + tenantId + '|' + callSid + '|' + occurredAt);

  const payload = {
    contractVersion: WEBHOOK_CONTRACT_VERSION,
    event: 'voice.call.completed',
    idempotencyKey,
    tenantId,
    callSid,
    domain,
    occurredAt,
    finalState,
    callerPhoneRedacted: redactPhone(callerPhone),
    defectCount: knownDefects.length,
    defects: knownDefects,
    flywheel: {
      groqCoachingTriggered: groqTriggers.length > 0,
      groqTriggers,
      axirateReviewTriggered: axirateTriggers.length > 0,
      axirateTriggers,
      dispatchMode: DRAFT_ONLY_GATE_3
    }
  };

  return { valid: violations.length === 0, payload, violations };
}

function validateWebhookPayloadContract(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const violations = [];
  if (p.contractVersion !== WEBHOOK_CONTRACT_VERSION) violations.push('WEBHOOK_CONTRACT_VERSION_MISMATCH:' + p.contractVersion);
  if (p.event !== 'voice.call.completed') violations.push('WEBHOOK_CONTRACT_EVENT_MISMATCH:' + p.event);
  if (!/^[0-9a-f]{64}$/.test(String(p.idempotencyKey || ''))) violations.push('WEBHOOK_CONTRACT_IDEMPOTENCY_KEY_INVALID');
  if (!p.tenantId) violations.push('WEBHOOK_CONTRACT_TENANT_ID_REQUIRED');
  if (!p.callSid) violations.push('WEBHOOK_CONTRACT_CALL_SID_REQUIRED');
  if (/\d{3}[-.\s]?\d{3}[-.\s]?\d{4}/.test(String(p.callerPhoneRedacted || ''))) violations.push('WEBHOOK_CONTRACT_PII_PHONE_UNREDACTED');
  if (!Array.isArray(p.defects)) violations.push('WEBHOOK_CONTRACT_DEFECTS_NOT_ARRAY');
  else if (p.defectCount !== p.defects.length) violations.push('WEBHOOK_CONTRACT_DEFECT_COUNT_MISMATCH');
  if (!p.flywheel || p.flywheel.dispatchMode !== DRAFT_ONLY_GATE_3) violations.push('LAW_T1_25D_GATE_3_OUTBOUND_MUST_BE_DRAFT_ONLY');
  return { valid: violations.length === 0, violations };
}

function evaluateVerifyProspectGateHandoff(input = {}) {
  const gate = evaluateColdEmailAndSaaSReplacementPack(input);
  const currentState = String(input.currentState || 'REASONING').toUpperCase();
  const transition = transitionAgentState(currentState, 'HANDOFF_READY');
  const violations = gate.violations.slice();
  if (!transition.ok) violations.push(transition.reason);
  const blocked = violations.length > 0;
  return {
    valid: !blocked,
    decision: blocked ? 'HANDOFF_BLOCKED' : 'HANDOFF_READY',
    nextState: blocked ? currentState : 'HANDOFF_READY',
    dispatchMode: DRAFT_ONLY_GATE_3,
    gate: { valid: gate.valid, targetAudience: gate.targetAudience },
    violations
  };
}

function buildSecondBrainSyncRecord(input = {}) {
  const payload = input.webhookPayload && typeof input.webhookPayload === 'object' ? input.webhookPayload : {};
  const handoff = input.handoff && typeof input.handoff === 'object' ? input.handoff : {};
  const ui = input.ui && typeof input.ui === 'object' ? input.ui : {};
  const golive = input.golive && typeof input.golive === 'object' ? input.golive : {};
  const body = {
    callSid: String(payload.callSid || ''),
    defects: Array.isArray(payload.defects) ? payload.defects.slice().sort() : [],
    domain: String(payload.domain || ''),
    goliveValid: Boolean(golive.valid),
    handoffDecision: String(handoff.decision || 'HANDOFF_BLOCKED'),
    idempotencyKey: String(payload.idempotencyKey || ''),
    occurredAt: String(payload.occurredAt || ''),
    tenantId: String(payload.tenantId || ''),
    uiValid: Boolean(ui.valid)
  };
  const serialized = JSON.stringify(body);
  const violations = [];
  if (!body.callSid || !body.tenantId) violations.push('SECOND_BRAIN_SYNC_IDENTITY_INCOMPLETE');
  if (/\d{3}[-.\s]?\d{3}[-.\s]?\d{4}|@/.test(serialized)) violations.push('SECOND_BRAIN_SYNC_PII_DETECTED');
  return {
    valid: violations.length === 0,
    record: {
      schema: SECOND_BRAIN_SCHEMA,
      syncKey: sha256Hex(SECOND_BRAIN_SCHEMA + '|' + body.tenantId + '|' + body.callSid),
      contentHash: sha256Hex(serialized),
      body
    },
    violations
  };
}

function runCrossSystemWorkflow(input = {}) {
  const ui = validateAgentStateAndBrandSpecificityUi(input.ui || {});
  const golive = verifyGoLiveVoiceStreamAndPrivacyHardening(input.golive || {});
  const statePath = validateAgentStatePath(input.statePath || ['IDLE', 'LISTENING', 'REASONING', 'HANDOFF_READY']);
  const handoff = evaluateVerifyProspectGateHandoff(Object.assign({}, input.prospect || {}, { currentState: 'REASONING' }));
  const defects = Array.isArray(input.defects) ? input.defects.slice() : [];
  if (!ui.valid && !defects.includes('D07_BRAND_CROSS_CONTAMINATION')) defects.push('D07_BRAND_CROSS_CONTAMINATION');
  if (!statePath.ok && !defects.includes('D12_STATE_MACHINE_VIOLATION')) defects.push('D12_STATE_MACHINE_VIOLATION');
  if (golive.violations.some(v => v.indexOf('GL_AIQ_14') === 0) && !defects.includes('D09_LATENCY_P95_BREACH')) {
    defects.push('D09_LATENCY_P95_BREACH');
  }
  const webhook = buildPostCallFlywheelWebhookPayload(Object.assign({}, input.call || {}, {
    domain: ui.domain,
    finalState: statePath.ok ? statePath.path[statePath.path.length - 1] : 'IDLE',
    defects
  }));
  const contract = validateWebhookPayloadContract(webhook.payload);
  const secondBrain = buildSecondBrainSyncRecord({ webhookPayload: webhook.payload, handoff, ui, golive });
  const stages = { ui, golive, statePath, handoff, webhook, contract, secondBrain };
  const failedStages = Object.keys(stages).filter(k => !(stages[k].valid === true || stages[k].ok === true));
  return {
    valid: failedStages.length === 0,
    failedStages,
    dispatchMode: DRAFT_ONLY_GATE_3,
    outboundSent: false,
    stages
  };
}

/**
 * 5. 50ms Visual Trust, Mobile UX & CRO Conversion (COS-FILE-AUDIT Pass 5)
 *   - Desktop (1920x1080) + Mobile (390x844) UX integrity
 *   - #172554 / #3B82F6 / #EEF0F4 palette lock
 *   - Two-domain split (AIAgentAngel.com = claims, AgentAngel.io = trades)
 *   - 8K hero asset floor (7680x4320) with explicit dimensions
 *   - <= 2-click CTA conversion journey
 *   - Pure, deterministic, no I/O, no network, no outbound dispatch
 */
const VISUAL_TRUST_BUDGET_MS = 50;
const MAX_CTA_CLICKS = 2;
const MOBILE_MIN_TAP_TARGET_PX = 44;
const MOBILE_MIN_FONT_PX = 16;

const VIEWPORT_PROFILES = Object.freeze({
  DESKTOP: Object.freeze({ width: 1920, height: 1080 }),
  MOBILE: Object.freeze({ width: 390, height: 844 })
});

const BRAND_PALETTE = Object.freeze(['#172554', '#3B82F6', '#EEF0F4']);
const EXTENDED_PALETTE = Object.freeze(BRAND_PALETTE.concat(['#FFFFFF', '#1D4ED8', '#E5E7EB']));

const DOMAIN_SPLIT = Object.freeze({
  'AIAGENTANGEL.COM': 'CLAIMS',
  'AGENTANGEL.IO': 'TRADES'
});

const EIGHT_K_ASSET_MIN = Object.freeze({ width: 7680, height: 4320 });

function normalizeHex(value) {
  const v = String(value || '').trim().toUpperCase();
  if (/^#[0-9A-F]{3}$/.test(v)) return '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
  return v;
}

function resolveViewport(input = {}) {
  const name = String(input.viewport || 'DESKTOP').toUpperCase();
  const profile = VIEWPORT_PROFILES[name];
  if (profile) return { name, width: profile.width, height: profile.height, known: true };
  const width = typeof input.width === 'number' ? input.width : 0;
  const height = typeof input.height === 'number' ? input.height : 0;
  return { name, width, height, known: false };
}

function auditCtaConversionJourney(steps) {
  const journey = Array.isArray(steps) ? steps : [];
  const violations = [];
  let clicks = 0;
  let converted = false;
  let convertedAtClick = -1;
  for (let i = 0; i < journey.length; i++) {
    const step = journey[i] && typeof journey[i] === 'object' ? journey[i] : {};
    const type = String(step.type || '').toUpperCase();
    const target = String(step.target || '');
    if (type === 'CLICK' || type === 'TAP') clicks++;
    else if (type !== 'VIEW' && type !== 'SCROLL') violations.push('CRO_UNKNOWN_STEP_TYPE:' + (type || 'EMPTY') + '@' + i);
    for (const g of BANNED_GLYPHS) {
      if (target.includes(g)) violations.push('LAW_T4_2F_RAW_GLYPH_DETECTED:' + g);
    }
    if (step.converts === true && !converted) { converted = true; convertedAtClick = clicks; }
  }
  if (journey.length === 0) violations.push('CRO_JOURNEY_EMPTY');
  else if (!converted) violations.push('CRO_JOURNEY_NEVER_CONVERTS');
  else if (convertedAtClick > MAX_CTA_CLICKS) violations.push('CRO_CTA_CLICK_DEPTH_EXCEEDED:' + convertedAtClick);
  return { valid: violations.length === 0, clicks, converted, convertedAtClick, maxClicks: MAX_CTA_CLICKS, violations };
}

function auditVisualTrustAndMobileUx(input = {}) {
  const viewport = resolveViewport(input);
  const isMobile = viewport.name === 'MOBILE';
  const domain = String(input.domain || 'AgentAngel.io').trim();
  const surface = DOMAIN_SPLIT[domain.toUpperCase()] || null;
  const firstPaintMs = typeof input.firstPaintMs === 'number' ? input.firstPaintMs : 0;
  const colors = Array.isArray(input.colors) ? input.colors.map(normalizeHex) : [];
  const contentWidth = typeof input.contentWidth === 'number' ? input.contentWidth : viewport.width;
  const minTapTargetPx = typeof input.minTapTargetPx === 'number' ? input.minTapTargetPx : MOBILE_MIN_TAP_TARGET_PX;
  const minFontPx = typeof input.minFontPx === 'number' ? input.minFontPx : MOBILE_MIN_FONT_PX;
  const hero = input.heroAsset && typeof input.heroAsset === 'object' ? input.heroAsset : { width: 7680, height: 4320 };
  const ctaLabel = String(input.ctaLabel || 'Book a demo');
  const ctaJourney = auditCtaConversionJourney(input.ctaJourney || [{ type: 'view', target: 'hero' }, { type: 'click', target: 'cta', converts: true }]);
  const heroCopy = String(input.heroCopy || '');
  const violations = [];

  if (!viewport.known) violations.push('VIEWPORT_UNSUPPORTED:' + viewport.name + ':' + viewport.width + 'x' + viewport.height);
  if (firstPaintMs > VISUAL_TRUST_BUDGET_MS) violations.push('VISUAL_TRUST_50MS_BUDGET_BREACH:' + firstPaintMs + 'ms');
  if (!surface) violations.push('DOMAIN_SPLIT_UNKNOWN_DOMAIN:' + domain);
  if (surface === 'CLAIMS' && /AgentAngel\.io/i.test(heroCopy)) violations.push('LAW_T4_2_CLAIMS_SURFACE_CONTAMINATED_BY_TRADES');
  if (surface === 'TRADES' && /AIAgentAngel\.com/i.test(heroCopy)) violations.push('LAW_T4_2_TRADES_SURFACE_CONTAMINATED_BY_CLAIMS');
  for (const c of colors) {
    if (!EXTENDED_PALETTE.includes(c)) violations.push('PALETTE_LOCK_VIOLATION:' + c);
  }
  for (const req of BRAND_PALETTE) {
    if (colors.length > 0 && !colors.includes(req)) violations.push('PALETTE_LOCK_MISSING_BRAND_COLOR:' + req);
  }
  if (contentWidth > viewport.width) violations.push('UX_HORIZONTAL_OVERFLOW:' + contentWidth + '>' + viewport.width);
  if (isMobile && minTapTargetPx < MOBILE_MIN_TAP_TARGET_PX) violations.push('MOBILE_TAP_TARGET_TOO_SMALL:' + minTapTargetPx);
  if (isMobile && minFontPx < MOBILE_MIN_FONT_PX) violations.push('MOBILE_FONT_TOO_SMALL:' + minFontPx);
  const hw = typeof hero.width === 'number' ? hero.width : 0;
  const hh = typeof hero.height === 'number' ? hero.height : 0;
  if (hw < EIGHT_K_ASSET_MIN.width || hh < EIGHT_K_ASSET_MIN.height) violations.push('ASSET_8K_FLOOR_BREACH:' + hw + 'x' + hh);
  if (hero.explicitDimensions === false) violations.push('ASSET_EXPLICIT_DIMENSIONS_REQUIRED');
  if (!ctaLabel.trim()) violations.push('CRO_CTA_LABEL_EMPTY');
  for (const g of BANNED_GLYPHS) {
    if (ctaLabel.includes(g) || heroCopy.includes(g)) violations.push('LAW_T4_2F_RAW_GLYPH_DETECTED:' + g);
  }
  for (const rx of BANNED_COLORS) {
    if (rx.test(heroCopy)) violations.push('BANNED_COLOR_DETECTED:' + rx.source);
  }
  for (const v of ctaJourney.violations) violations.push(v);

  return {
    valid: violations.length === 0,
    viewport: { name: viewport.name, width: viewport.width, height: viewport.height },
    domain,
    surface,
    firstPaintMs,
    budgetMs: VISUAL_TRUST_BUDGET_MS,
    ctaClicks: ctaJourney.convertedAtClick,
    violations
  };
}

function runVisualTrustCroWorkflow(input = {}) {
  const shared = Object.assign({}, input.visual || {});
  const desktop = auditVisualTrustAndMobileUx(Object.assign({}, shared, input.desktop || {}, { viewport: 'DESKTOP' }));
  const mobile = auditVisualTrustAndMobileUx(Object.assign({}, shared, input.mobile || {}, { viewport: 'MOBILE' }));
  const defects = Array.isArray(input.defects) ? input.defects.slice() : [];
  const all = desktop.violations.concat(mobile.violations);
  if (all.some(v => /^LAW_T4_2_(CLAIMS|TRADES)_SURFACE|^PALETTE_LOCK|^DOMAIN_SPLIT/.test(v)) && !defects.includes('D07_BRAND_CROSS_CONTAMINATION')) {
    defects.push('D07_BRAND_CROSS_CONTAMINATION');
  }
  if (all.some(v => /^VISUAL_TRUST_50MS/.test(v)) && !defects.includes('D09_LATENCY_P95_BREACH')) {
    defects.push('D09_LATENCY_P95_BREACH');
  }
  if (all.some(v => /^LAW_T4_2F_RAW_GLYPH/.test(v)) && !defects.includes('D08_RAW_GLYPH_IN_TRANSCRIPT')) {
    defects.push('D08_RAW_GLYPH_IN_TRANSCRIPT');
  }
  const uiInput = Object.assign({ domain: desktop.domain }, input.ui || {});
  const cross = runCrossSystemWorkflow(Object.assign({}, input, { ui: uiInput, defects }));
  const stages = { desktop, mobile };
  const failedStages = Object.keys(stages).filter(k => !stages[k].valid).concat(cross.failedStages.map(k => 'cross.' + k));
  return {
    valid: failedStages.length === 0,
    failedStages,
    dispatchMode: DRAFT_ONLY_GATE_3,
    outboundSent: false,
    stages: { desktop, mobile, cross }
  };
}

module.exports = {
  LIGHT_SURFACE_TOKENS,
  AGENT_STATE_TRANSITIONS,
  TWELVE_DEFECT_CHECKLIST,
  GROQ_COACHING_DEFECTS,
  AXIRATE_REVIEW_DEFECTS,
  WEBHOOK_CONTRACT_VERSION,
  SECOND_BRAIN_SCHEMA,
  validateAgentStateAndBrandSpecificityUi,
  evaluateColdEmailAndSaaSReplacementPack,
  verifyGoLiveVoiceStreamAndPrivacyHardening,
  transitionAgentState,
  validateAgentStatePath,
  buildPostCallFlywheelWebhookPayload,
  validateWebhookPayloadContract,
  evaluateVerifyProspectGateHandoff,
  buildSecondBrainSyncRecord,
  runCrossSystemWorkflow,
  VISUAL_TRUST_BUDGET_MS,
  MAX_CTA_CLICKS,
  VIEWPORT_PROFILES,
  BRAND_PALETTE,
  DOMAIN_SPLIT,
  EIGHT_K_ASSET_MIN,
  auditCtaConversionJourney,
  auditVisualTrustAndMobileUx,
  runVisualTrustCroWorkflow
};
