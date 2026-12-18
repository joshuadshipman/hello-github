#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

// [Compliance Anchor] Default web root; overridable so this is safe to require from tests/CI.
const WEB_ROOT = process.env.AGGRESSIVE_SCRUB_WEB_ROOT
  || 'C:/Users/17549/antigravity/DHV CORP/Series_C/AgentAngel_Web';

const REPLACEMENTS = [
  { pattern: /2\s+AM\s+Burst\s+Pipes?\b/gi, replacement: '2 AM Emergency Call' },
  { pattern: /Burst\s+Pipes?\b/gi, replacement: 'Emergency' }
];

// --- Group A: In-place scrub (destructive write-path), now guarded & auditable ---

function listScrubTargets(webRoot) {
  if (!webRoot || typeof webRoot !== 'string' || !fs.existsSync(webRoot) || !fs.statSync(webRoot).isDirectory()) {
    throw new Error(`webRoot does not exist or is not a directory: ${webRoot}`);
  }
  return fs.readdirSync(webRoot).filter(f => f.endsWith('.html') && !f.includes('plumbing'));
}

function applyReplacements(content) {
  if (typeof content !== 'string') {
    throw new TypeError('content must be a string');
  }
  let out = content;
  for (const { pattern, replacement } of REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

// dryRun defaults true: callers must opt in to real writes. Returns per-file results,
// never throws mid-batch so one bad file can't abort the whole cross-file run.
function scrubWebRoot(webRoot, options) {
  const opts = Object.assign({ dryRun: true, backup: true }, options);
  const targets = listScrubTargets(webRoot);
  const results = [];

  for (const file of targets) {
    const filePath = path.join(webRoot, file);
    try {
      const original = fs.readFileSync(filePath, 'utf8');
      const scrubbed = applyReplacements(original);
      const changed = scrubbed !== original;

      if (changed && !opts.dryRun) {
        if (opts.backup) {
          fs.writeFileSync(`${filePath}.pre_scrub_${Date.now()}.bak`, original);
        }
        fs.writeFileSync(filePath, scrubbed);
      }

      results.push({ file, changed, written: changed && !opts.dryRun, error: null });
    } catch (err) {
      results.push({ file, changed: false, written: false, error: err.message });
    }
  }
  return results;
}

// --- Group B: Cross-service state transitions (scrub job lifecycle) ---

const SCRUB_JOB_TRANSITIONS = {
  PENDING: ['SCRUBBING', 'CANCELLED'],
  SCRUBBING: ['COMPLETE', 'FAILED'],
  COMPLETE: [],
  FAILED: ['PENDING'],
  CANCELLED: []
};

function transitionScrubJob(currentState, event) {
  const EVENT_TARGET = {
    START: 'SCRUBBING',
    CANCEL: 'CANCELLED',
    SUCCEED: 'COMPLETE',
    FAIL: 'FAILED',
    RETRY: 'PENDING'
  };
  if (!Object.prototype.hasOwnProperty.call(SCRUB_JOB_TRANSITIONS, currentState)) {
    throw new RangeError(`Unknown scrub job state: ${currentState}`);
  }
  const target = EVENT_TARGET[event];
  if (!target) {
    throw new RangeError(`Unknown scrub job event: ${event}`);
  }
  if (!SCRUB_JOB_TRANSITIONS[currentState].includes(target)) {
    throw new Error(`Illegal transition: ${currentState} -> ${target} (event=${event})`);
  }
  return target;
}

// --- Group C: Webhook payload contract (scrub-complete notification) ---

const SCRUB_WEBHOOK_SCHEMA_VERSION = '1.0';

function buildScrubWebhookPayload(jobId, results) {
  if (!jobId || typeof jobId !== 'string') {
    throw new TypeError('jobId must be a non-empty string');
  }
  if (!Array.isArray(results)) {
    throw new TypeError('results must be an array');
  }
  const changedCount = results.filter(r => r.changed).length;
  const errorCount = results.filter(r => r.error).length;
  return {
    schemaVersion: SCRUB_WEBHOOK_SCHEMA_VERSION,
    jobId,
    emittedAt: new Date().toISOString(),
    totalFiles: results.length,
    changedCount,
    errorCount,
    status: errorCount > 0 ? 'COMPLETED_WITH_ERRORS' : 'COMPLETED'
  };
}

function validateScrubWebhookPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, missing: ['payload'], errors: ['payload must be an object'] };
  }
  const required = ['schemaVersion', 'jobId', 'emittedAt', 'totalFiles', 'changedCount', 'errorCount', 'status'];
  const missing = required.filter(k => !Object.prototype.hasOwnProperty.call(payload || {}, k));
  if (missing.length > 0) {
    return { ok: false, missing, errors: missing.map(m => `missing required field: ${m}`) };
  }
  if (payload.schemaVersion !== SCRUB_WEBHOOK_SCHEMA_VERSION) {
    return { ok: false, missing: [], errors: [`unsupported schemaVersion ${payload.schemaVersion}`] };
  }
  return { ok: true, missing: [], errors: [] };
}

// --- Group D: Post-call 12-defect Groq/AxiRate flywheel trigger ---

const FLYWHEEL_DEFECT_THRESHOLD = 12;

function evaluateDefectFlywheelTrigger(callRecord) {
  if (!callRecord || typeof callRecord !== 'object') {
    throw new TypeError('callRecord must be an object');
  }
  const defectCount = Number(callRecord.defectCount);
  if (!Number.isFinite(defectCount) || defectCount < 0) {
    throw new RangeError('callRecord.defectCount must be a non-negative number');
  }
  const trigger = defectCount >= FLYWHEEL_DEFECT_THRESHOLD;
  return {
    trigger,
    defectCount,
    threshold: FLYWHEEL_DEFECT_THRESHOLD,
    escalateTo: trigger ? 'axirate_coaching_matrix' : null,
    source: 'groq_post_call_analysis'
  };
}

// --- Group E: verify_prospect_gate handoff validation ---

function verifyProspectGateHandoff(prospect) {
  if (!prospect || typeof prospect !== 'object') {
    throw new TypeError('prospect must be an object');
  }
  const findings = [];
  if (!prospect.prospectId) findings.push('missing prospectId');
  if (!prospect.phone && !prospect.email) findings.push('missing contact channel (phone or email)');
  if (typeof prospect.consentVerified !== 'boolean') findings.push('missing consentVerified boolean');
  const ok = findings.length === 0 && prospect.consentVerified === true;
  return { ok, findings };
}

// --- Group F: Second Brain sync contract ---

function buildSecondBrainSyncRecord(jobId, results) {
  const payload = buildScrubWebhookPayload(jobId, results);
  return {
    source: 'aggressive_scrub',
    syncedAt: payload.emittedAt,
    summary: `Scrub job ${jobId}: ${payload.changedCount}/${payload.totalFiles} files changed, ${payload.errorCount} errors`,
    payload
  };
}

// --- Group G: Pass 4 Adversarial Persona & Multi-Turn Stress Components ---

const CONFIDENCE_RECONFIRM_THRESHOLD = 0.85;

const ES_AUDIT_PATTERNS = [/\bagendar\b/i, /\bauditor[ií]a\b/i, /\bgratis\b/i, /\bevaluaci[oó]n\b/i, /\bcotizaci[oó]n\b/i];
const EN_AUDIT_PATTERNS = [/\bschedule\b/i, /\baudit\b/i, /\bfree\s+audit\b/i, /\bassessment\b/i, /\bdemo\b/i, /\bquote\b/i];
const ES_CLAIMS_PATTERNS = [/\baccidente\b/i, /\bsiniestro\b/i, /\bchoque\b/i, /\breclamo\b/i, /\bdaño\b/i, /\btuber[ií]a\b/i];
const EN_CLAIMS_PATTERNS = [/\baccident\b/i, /\bclaim\b/i, /\bdamage\b/i, /\bfnol\b/i, /\bcrash\b/i, /\bhit\b/i, /\bemergency\b/i];

const PRICE_OBJECTION_PHRASES_EN = ['expensive', 'too high', "can't afford", 'discount', 'cost too much', 'cheaper', 'price objection', 'too expensive'];
const PRICE_OBJECTION_PHRASES_ES = ['caro', 'muy costoso', 'no me alcanza', 'descuento', 'cuesta demasiado', 'mas barato', 'más barato'];

/**
 * Mid-sentence digit corrections: resolves conversational corrections to E.164 phone or policy ID.
 * Handles English and Spanish correction markers.
 */
function resolveDigitCorrection(transcript) {
  if (typeof transcript !== 'string') {
    throw new TypeError('transcript must be a string');
  }
  const correctionMarkers = /\b(?:no wait|i mean|sorry|actually|perdon|perdón|digo|mejor dicho|no espere)\b/i;
  const segments = transcript.split(correctionMarkers).map(s => s.trim()).filter(Boolean);
  const activeSegment = segments.slice().reverse().find(s => /\d|[A-Z]{2,4}-\d{3,8}/i.test(s)) || transcript;

  // Check for policy identifier e.g. "PA-9901"
  const policyMatch = activeSegment.match(/\b([A-Z]{2,4}-\d{3,8})\b/i);
  if (policyMatch) {
    return policyMatch[1].toUpperCase();
  }

  // Extract phone digits
  const digits = activeSegment.replace(/[^\d]/g, '');
  if (digits.length === 10) {
    return `+1${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('1')) {
    return `+${digits}`;
  }
  if (digits.length === 11) {
    return `+${digits}`;
  }
  throw new RangeError(`Could not resolve a valid phone number or policy ID (found ${digits.length} digits in "${activeSegment.trim()}")`);
}

/**
 * Filters out interrupted/barge-in turns in multi-turn streams.
 */
function resolveInterruptions(turns) {
  if (!Array.isArray(turns)) {
    throw new TypeError('turns must be an array');
  }
  return turns.filter(t => !t.interrupted);
}

/**
 * Assesses whether acoustic confidence requires roadside reconfirmation.
 */
function requiresReconfirmation(turn, threshold = CONFIDENCE_RECONFIRM_THRESHOLD) {
  if (!turn || typeof turn.confidence !== 'number') {
    throw new TypeError('turn.confidence must be a number');
  }
  if (turn.confidence < 0 || turn.confidence > 1) {
    throw new RangeError('turn.confidence must be between 0 and 1');
  }
  return turn.confidence < threshold;
}

/**
 * Detects intent across English, Spanish, and code-switched utterances.
 */
function detectAdversarialIntent(utterance) {
  if (typeof utterance !== 'string') {
    throw new TypeError('utterance must be a string');
  }
  const norm = utterance.toLowerCase().trim();

  const isEsAudit = ES_AUDIT_PATTERNS.some(re => re.test(norm));
  const isEnAudit = EN_AUDIT_PATTERNS.some(re => re.test(norm));
  const isEsClaims = ES_CLAIMS_PATTERNS.some(re => re.test(norm));
  const isEnClaims = EN_CLAIMS_PATTERNS.some(re => re.test(norm));

  const hasSpanishMarker = /[áéíóúñ¿¡]|\b(el|la|los|las|de|en|y|para|con|que|por|pero|si|es|un|una)\b/i.test(norm);
  const hasEnglishMarker = /\b(the|and|in|at|for|with|that|by|but|if|is|a|an|yes|yeah|hi|hello)\b/i.test(norm);
  const isCodeSwitch = hasSpanishMarker && hasEnglishMarker;

  if (isEsAudit || isEnAudit) {
    return {
      intent: 'AUDIT_REQUEST',
      lang: isEsAudit && !isEnAudit ? 'es' : isEnAudit && !isEsAudit ? 'en' : 'bilingual',
      codeSwitch: isCodeSwitch
    };
  }

  if (isEsClaims || isEnClaims) {
    return {
      intent: 'CLAIMS_FNOL',
      lang: isEsClaims && !isEnClaims ? 'es' : isEnClaims && !isEsClaims ? 'en' : 'bilingual',
      codeSwitch: isCodeSwitch
    };
  }

  return { intent: 'UNKNOWN', lang: hasSpanishMarker ? 'es' : 'en', codeSwitch: isCodeSwitch };
}

/**
 * Detects SMB price objections in English and Spanish.
 */
function detectPriceObjection(utterance) {
  if (typeof utterance !== 'string') {
    throw new TypeError('utterance must be a string');
  }
  const norm = utterance.toLowerCase().trim();
  const enHit = PRICE_OBJECTION_PHRASES_EN.some(p => norm.includes(p));
  const esHit = PRICE_OBJECTION_PHRASES_ES.some(p => norm.includes(p));
  return {
    isObjection: enHit || esHit,
    lang: esHit ? 'es' : 'en'
  };
}

/**
 * Routes an individual adversarial turn through stress policies.
 */
function routeAdversarialTurn(turn) {
  if (turn && typeof turn.confidence === 'number' && requiresReconfirmation(turn)) {
    return { action: 'RECONFIRM', reason: 'low_confidence_roadside_noise' };
  }
  const text = turn && (turn.text || turn.speech || '');
  const objection = detectPriceObjection(text);
  if (objection.isObjection) {
    return {
      action: 'REFRAME_ROI',
      reason: 'smb_price_objection',
      lang: objection.lang,
      destination: './contact.html#roi-calculator'
    };
  }
  const intent = detectAdversarialIntent(text);
  if (intent.intent === 'AUDIT_REQUEST') {
    return {
      action: 'ROUTE_TO_AUDIT',
      reason: 'audit_request_intent',
      lang: intent.lang,
      destination: intent.lang === 'es' ? './checklist_es.html' : './checklist.html'
    };
  }
  if (intent.intent === 'CLAIMS_FNOL') {
    return {
      action: 'ROUTE_TO_FNOL',
      reason: 'claims_fnol_intent',
      lang: intent.lang,
      destination: './claims_fnol_specialist.html'
    };
  }
  return { action: 'CONTINUE', reason: 'in_progress', lang: intent.lang };
}

/**
 * Mirofish multi-turn adversarial caller/buyer journey simulation.
 * Walks scrub -> payload validation -> gate state machine, recording errors without crashing.
 */
function runAdversarialMultiTurnSession(turns, startState = 'PENDING') {
  if (!Array.isArray(turns) || turns.length === 0) {
    throw new TypeError('session requires at least one turn');
  }
  let state = startState;
  const transcript = [];
  const errors = [];
  const trace = [];

  for (let i = 0; i < turns.length; i++) {
    const turn = turns[i];
    if (turn.interrupted) {
      trace.push({ turn: i, interrupted: true, action: 'IGNORED_BARGE_IN' });
      continue;
    }

    const rawText = String(turn.text || turn.speech || '');
    const scrubbed = applyReplacements(rawText);
    transcript.push(scrubbed);

    let resolvedData = null;
    try {
      resolvedData = resolveDigitCorrection(rawText);
    } catch (_) {
      // not all turns contain digit corrections
    }

    if (turn.payload) {
      const v = validateScrubWebhookPayload(turn.payload);
      if (!v.ok) {
        errors.push({ turn: i, type: 'payload', details: v.errors || v.missing });
      }
    }

    if (turn.event) {
      try {
        state = transitionScrubJob(state, turn.event);
      } catch (err) {
        errors.push({ turn: i, type: 'gate', details: err.message });
      }
    }

    const route = routeAdversarialTurn(turn);
    trace.push({ turn: i, scrubbed, resolvedData, route, state });
  }

  return {
    transcript,
    finalState: state,
    errors,
    trace,
    totalTurns: turns.length,
    processedTurns: transcript.length
  };
}

/**
 * Cross-file workflow seam validator.
 */
function validateWorkflowSeams() {
  const findings = [];
  if (!SCRUB_JOB_TRANSITIONS.PENDING.includes('SCRUBBING')) {
    findings.push('SCRUB_JOB_TRANSITIONS missing PENDING->SCRUBBING');
  }
  if (FLYWHEEL_DEFECT_THRESHOLD !== 12) {
    findings.push(`Unexpected flywheel threshold: ${FLYWHEEL_DEFECT_THRESHOLD}`);
  }
  if (SCRUB_WEBHOOK_SCHEMA_VERSION !== '1.0') {
    findings.push(`Unexpected webhook schema version: ${SCRUB_WEBHOOK_SCHEMA_VERSION}`);
  }
  return { ok: findings.length === 0, findings };
}

// --- Group I: Pass 5 - 50ms Visual Trust, Mobile UX & CRO Conversion Audit ---

const VIEWPORTS = {
  desktop: { width: 1920, height: 1080 },
  mobile: { width: 390, height: 844 }
};

const BRAND_PALETTE = Object.freeze({
  trustNavy: '#172554',
  actionBlue: '#3B82F6',
  surfaceTint: '#EEF0F4'
});

const DOMAIN_SPLIT = Object.freeze({
  'aiagentangel.com': 'ai_demo_platform',
  'agentangel.io': 'core_brand_commerce'
});

const MAX_8K_WIDTH = 7680;
const MAX_8K_HEIGHT = 4320;

/**
 * Validates that a hex color belongs to the approved trust/action/surface palette.
 */
function validateColorPalette(hex) {
  if (typeof hex !== 'string') {
    throw new TypeError('hex must be a string');
  }
  const normalized = hex.trim().toUpperCase();
  const approved = Object.values(BRAND_PALETTE).map(c => c.toUpperCase());
  return { ok: approved.includes(normalized), hex: normalized, approved };
}

/**
 * Validates a viewport against the Desktop (1920x1080) / Mobile (390x844) UX integrity contract.
 */
function validateViewportDimensions(device, width, height) {
  if (!Object.prototype.hasOwnProperty.call(VIEWPORTS, device)) {
    throw new RangeError(`Unknown device class: ${device}`);
  }
  const expected = VIEWPORTS[device];
  const ok = width === expected.width && height === expected.height;
  return { ok, device, expected, actual: { width, height } };
}

/**
 * Resolves which domain a given URL/hostname belongs to under the two-domain split
 * (AIAgentAngel.com demo platform vs AgentAngel.io core brand/commerce).
 */
function resolveDomainOwner(url) {
  if (typeof url !== 'string' || url.trim() === '') {
    throw new TypeError('url must be a non-empty string');
  }
  let hostname;
  try {
    hostname = new URL(url.includes('://') ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, '');
  } catch (err) {
    throw new TypeError(`Invalid URL: ${url}`);
  }
  const owner = DOMAIN_SPLIT[hostname];
  if (!owner) {
    throw new RangeError(`Hostname not assigned to either domain in the two-domain split: ${hostname}`);
  }
  return { hostname, owner };
}

/**
 * Validates an 8K asset descriptor does not exceed 8K bounds and matches target aspect use.
 */
function validate8KAsset(asset) {
  if (!asset || typeof asset !== 'object') {
    throw new TypeError('asset must be an object');
  }
  const { width, height } = asset;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new RangeError('asset width/height must be positive finite numbers');
  }
  const findings = [];
  if (width > MAX_8K_WIDTH) findings.push(`width ${width} exceeds 8K max ${MAX_8K_WIDTH}`);
  if (height > MAX_8K_HEIGHT) findings.push(`height ${height} exceeds 8K max ${MAX_8K_HEIGHT}`);
  return { ok: findings.length === 0, findings, width, height };
}

/**
 * Validates a CTA conversion path does not exceed the 2-click conversion budget
 * (landing -> intent click -> conversion click).
 */
function validateCtaClickDepth(path) {
  if (!Array.isArray(path) || path.length === 0) {
    throw new TypeError('path must be a non-empty array of step names');
  }
  const clicks = path.length - 1;
  return { ok: clicks <= 2, clicks, path, maxAllowed: 2 };
}

/**
 * Pass 5 cross-file seam validator: confirms visual trust/mobile/CRO contracts
 * line up with the existing scrub job + webhook + domain-split seams.
 */
function validateVisualTrustSeams() {
  const findings = [];
  if (VIEWPORTS.desktop.width !== 1920 || VIEWPORTS.desktop.height !== 1080) {
    findings.push('Desktop viewport contract drifted from 1920x1080');
  }
  if (VIEWPORTS.mobile.width !== 390 || VIEWPORTS.mobile.height !== 844) {
    findings.push('Mobile viewport contract drifted from 390x844');
  }
  if (Object.keys(DOMAIN_SPLIT).length !== 2) {
    findings.push('Two-domain split must contain exactly 2 domains');
  }
  if (!Object.values(BRAND_PALETTE).every(c => /^#[0-9A-Fa-f]{6}$/.test(c))) {
    findings.push('BRAND_PALETTE contains a non-hex color token');
  }
  const workflowSeams = validateWorkflowSeams();
  if (!workflowSeams.ok) {
    findings.push(...workflowSeams.findings.map(f => `upstream workflow seam: ${f}`));
  }
  return { ok: findings.length === 0, findings };
}

// --- Group H: CLI entrypoint guard (refuses destructive run unless explicitly allowed) ---

function runCli() {
  if (process.env.ALLOW_AGGRESSIVE_SCRUB_WRITE !== '1') {
    console.log('REFUSED: aggressive_scrub.js destructive write is disabled. Set ALLOW_AGGRESSIVE_SCRUB_WRITE=1 to run for real.');
    process.exit(2);
  }
  const results = scrubWebRoot(WEB_ROOT, { dryRun: false, backup: true });
  const payload = buildScrubWebhookPayload(`scrub_${Date.now()}`, results);
  console.log(`SCRUBBED: ${payload.changedCount}/${payload.totalFiles} files updated (${payload.status}).`);
}

if (require.main === module) {
  runCli();
}

module.exports = {
  WEB_ROOT,
  REPLACEMENTS,
  listScrubTargets,
  applyReplacements,
  scrubWebRoot,
  SCRUB_JOB_TRANSITIONS,
  transitionScrubJob,
  SCRUB_WEBHOOK_SCHEMA_VERSION,
  buildScrubWebhookPayload,
  validateScrubWebhookPayload,
  FLYWHEEL_DEFECT_THRESHOLD,
  evaluateDefectFlywheelTrigger,
  verifyProspectGateHandoff,
  buildSecondBrainSyncRecord,
  CONFIDENCE_RECONFIRM_THRESHOLD,
  resolveDigitCorrection,
  resolveInterruptions,
  requiresReconfirmation,
  detectAdversarialIntent,
  detectPriceObjection,
  routeAdversarialTurn,
  runAdversarialMultiTurnSession,
  validateWorkflowSeams,
  VIEWPORTS,
  BRAND_PALETTE,
  DOMAIN_SPLIT,
  MAX_8K_WIDTH,
  MAX_8K_HEIGHT,
  validateColorPalette,
  validateViewportDimensions,
  resolveDomainOwner,
  validate8KAsset,
  validateCtaClickDepth,
  validateVisualTrustSeams
};
