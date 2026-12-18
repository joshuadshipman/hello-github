// login_workflow_seams_p03.js
// COS-FILE-AUDIT-SERIES-C-LOGIN-WORKFLOW-SEAMS-P03-03
// Pass 3: Cross-System Workflows & Handoff Seams for agentangel-io/login.html
// Deterministic static source audit — no network calls, no live HTTP servers,
// no DOM/browser required. Validates cross-service state transitions, webhook
// payload contracts, post-call 12-defect Groq/AxiRate flywheel triggers,
// verify_prospect_gate handoffs, and Second Brain sync.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LOGIN_PATH = path.join(__dirname, 'login.html');

function readLoginSource(filePath) {
  return fs.readFileSync(filePath || LOGIN_PATH, 'utf8');
}

// Extracts the inline <script> workflow block from the login.html markup.
function extractScript(html) {
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  return match ? match[1] : '';
}

// --- Pass 3: Cross-Service State Transitions -------------------------------

const STATE_TRANSITIONS = {
  // Auth/Login Lifecycle transitions
  anonymous: ['requesting_code'],
  requesting_code: ['otp_sent', 'rate_limited', 'auth_failed'],
  otp_sent: ['verifying_code', 'otp_expired'],
  verifying_code: ['authenticated', 'workspace_select_required', 'auth_failed'],
  workspace_select_required: ['workspace_selected', 'session_expired'],
  workspace_selected: ['portal_redirected'],
  authenticated: ['portal_redirected'],
  portal_redirected: [],
  rate_limited: ['requesting_code'],
  otp_expired: ['requesting_code'],
  auth_failed: ['requesting_code'],
  session_expired: ['requesting_code'],

  // Customer Journey / Prospect Intake transitions
  lead: ['qualified', 'disqualified'],
  qualified: ['call_scheduled', 'disqualified'],
  call_scheduled: ['call_completed', 'no_show'],
  call_completed: ['qa_scored', 'failed'],
  qa_scored: ['synced', 'qa_failed'],
  qa_failed: ['call_scheduled'],
  no_show: ['call_scheduled'],
  synced: [],
  disqualified: [],
  failed: []
};

function transitionState(current, next) {
  const allowed = Object.prototype.hasOwnProperty.call(STATE_TRANSITIONS, current)
    ? STATE_TRANSITIONS[current]
    : null;
  if (!allowed) {
    return { ok: false, reason: 'unknown state: ' + current };
  }
  if (!allowed.includes(next)) {
    return { ok: false, reason: 'illegal transition ' + current + ' -> ' + next };
  }
  return { ok: true, state: next };
}

// --- Pass 3: Webhook Payload Contracts ------------------------------------

const REQUIRED_ENDPOINTS = [
  '/api/auth/request-code',
  '/api/auth/verify-code',
  '/api/auth/select-workspace',
];

const REQUIRED_WEBHOOK_KEYS = ['event', 'prospect_id', 'timestamp', 'source'];

const ALLOWED_EVENTS = [
  'call.completed',
  'call.scored',
  'prospect.gated',
  'brain.synced',
  'auth.code_requested',
  'auth.code_verified',
  'auth.workspace_selected'
];

function validateWebhookPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, valid: false, issues: ['payload must be an object'], errors: ['payload must be an object'] };
  }
  const issues = [];
  REQUIRED_WEBHOOK_KEYS.forEach((k) => {
    if (payload[k] === undefined || payload[k] === null || payload[k] === '') {
      issues.push('missing ' + k);
    }
  });
  if (payload.event && !ALLOWED_EVENTS.includes(payload.event)) {
    issues.push('unknown event ' + payload.event);
  }
  if (payload.timestamp && Number.isNaN(Date.parse(payload.timestamp))) {
    issues.push('timestamp not ISO-parseable');
  }
  if (payload.caller_phone && normalizePhone(payload.caller_phone) !== payload.caller_phone) {
    issues.push('caller_phone not in E.164 format');
  }
  return {
    ok: issues.length === 0,
    valid: issues.length === 0,
    issues,
    errors: issues
  };
}

// --- Pass 3: Post-Call 12-Defect Groq/AxiRate Flywheel Triggers ------------

const POST_CALL_DEFECTS = [
  'missed_greeting',
  'no_fnol_capture',
  'wrong_policy_number',
  'missing_loss_date',
  'missing_loss_location',
  'no_injury_check',
  'no_police_report_ask',
  'no_consent_disclosure',
  'long_silence',
  'agent_interruption',
  'no_next_steps',
  'no_callback_confirmation'
];

const FLYWHEEL_DEFECT_COUNT = 12;

function auditFlywheel(defects) {
  const errors = [];
  if (!Array.isArray(defects)) {
    return { ok: false, fired: false, complete: false, errors: ['defects must be an array'], count: 0 };
  }
  if (defects.length !== FLYWHEEL_DEFECT_COUNT) {
    errors.push('expected ' + FLYWHEEL_DEFECT_COUNT + ' defects, got ' + defects.length);
  }
  const seen = new Set();
  let defectCount = 0;
  for (const d of defects) {
    if (!d || typeof d !== 'object') {
      errors.push('defect item must be an object');
      continue;
    }
    const id = d.id;
    if (!Number.isInteger(id) || id < 1 || id > FLYWHEEL_DEFECT_COUNT) {
      errors.push('defect id out of range: ' + id);
      continue;
    }
    if (seen.has(id)) {
      errors.push('duplicate defect id: ' + id);
    }
    seen.add(id);
    if (d.status === 'fail' || d.status === 'flagged') {
      defectCount += 1;
    }
  }
  const complete = seen.size === FLYWHEEL_DEFECT_COUNT && errors.length === 0;
  return {
    ok: complete,
    fired: complete,
    complete,
    errors,
    count: defects.length,
    defectCount
  };
}

const flywheelTrigger = auditFlywheel;

// --- Pass 3: verify_prospect_gate Handoffs ---------------------------------

const QA_SCORE_THRESHOLD = 70;

function normalizePhone(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+') && digits.length >= 8 && digits.length <= 15) {
    return '+' + digits;
  }
  if (digits.length === 10) {
    return '+1' + digits;
  }
  if (digits.length === 11 && digits.startsWith('1')) {
    return '+' + digits;
  }
  return null;
}

function normalizeProspect(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new TypeError('prospect must be an object');
  }
  const email = String(raw.email || '').trim().toLowerCase();
  if (!/^[^s@]+@[^s@]+.[^s@]+$/.test(email)) {
    throw new RangeError('invalid email: ' + raw.email);
  }
  return {
    name: String(raw.name || '').trim(),
    email,
    phone: normalizePhone(raw.phone),
    consent: raw.consent === true,
    score: Number.isFinite(raw.score) ? raw.score : null
  };
}

function verifyProspectGate(prospect) {
  const reasons = [];
  if (!prospect || typeof prospect !== 'object') {
    return { pass: false, reasons: ['prospect must be an object'] };
  }
  if (!prospect.consent) {
    reasons.push('missing consent');
  }
  if (!prospect.phone) {
    reasons.push('invalid phone');
  }
  if (prospect.score === null || prospect.score === undefined || prospect.score < QA_SCORE_THRESHOLD) {
    reasons.push('score below ' + QA_SCORE_THRESHOLD);
  }
  return {
    pass: reasons.length === 0,
    reasons
  };
}

// --- Pass 3: Second Brain Sync ---------------------------------------------

function syncIdempotencyKey(record) {
  if (!record || typeof record !== 'object') return '';
  const canonical = JSON.stringify(Object.keys(record).sort().map((k) => [k, record[k]]));
  return crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 32);
}

function mergeBriefings(existing, incoming) {
  const map = new Map();
  for (const rec of existing || []) {
    const k = syncIdempotencyKey(rec);
    if (k) map.set(k, rec);
  }
  for (const rec of incoming || []) {
    const k = syncIdempotencyKey(rec);
    if (k && !map.has(k)) {
      map.set(k, rec);
    }
  }
  return Array.from(map.values());
}

// --- Pass 3: Login Surface Seam Audit --------------------------------------

function auditLoginSeams(filePath) {
  const html = readLoginSource(filePath);
  const script = extractScript(html);
  const errors = [];

  // 1. Webhook payload contract: all three cross-service auth endpoints
  // must be present verbatim — a renamed/missing endpoint silently breaks
  // the handoff with zero client-visible error.
  REQUIRED_ENDPOINTS.forEach((endpoint) => {
    if (!script.includes("'" + endpoint + "'") && !script.includes('"' + endpoint + '"')) {
      errors.push('missing required cross-service endpoint call: ' + endpoint);
    }
  });

  // 2. Every server-controlled redirect handoff into the portal/dispatch
  // surface must route through safeNavigate (never raw window.location.href
  // assigned straight from a fetch response), or an open-redirect seam
  // exists between this login surface and the next service.
  const redirectAssignments = script.match(/window\.location\.href\s*=\s*[^;]+/g) || [];
  const unsafeAssignments = redirectAssignments.filter((line) => !line.includes('isSafeRedirect'));
  if (unsafeAssignments.length > 0) {
    errors.push('redirect handoff bypasses safeNavigate: ' + unsafeAssignments.join(' | '));
  }
  const safeNavigateCalls = (script.match(/safeNavigate\(/g) || []).length;
  if (safeNavigateCalls < 2) {
    errors.push(
      'expected at least 2 safeNavigate() handoffs (post-verify and post-select-workspace), found ' +
        safeNavigateCalls
    );
  }

  // 3. isSafeRedirect must reject protocol-relative ("//host") and absolute
  // URLs — this is the control that prevents the auth service response from
  // steering a user off-domain after OTP verification.
  const isSafeRedirectFn = script.match(/function isSafeRedirect\(url\)\s*\{[\s\S]*?\n\s*\}/);
  if (!isSafeRedirectFn) {
    errors.push('isSafeRedirect() guard not found — redirect handoff is unvalidated');
  } else {
    const body = isSafeRedirectFn[0];
    if (!/\(\?!\\?\/\)/.test(body)) {
      errors.push('isSafeRedirect() does not block protocol-relative "//" redirects');
    }
  }

  // 4. Deterministic fallback route contract: both handoffs must fall back
  // to /portal?tenant=... if the cross-service redirectUrl is unsafe/absent,
  // so a malformed response never strands the user or opens an unsafe URL.
  const fallbackCount = (script.match(/\/portal\?tenant=/g) || []).length;
  if (fallbackCount < 2) {
    errors.push('expected deterministic /portal?tenant= fallback on both handoffs, found ' + fallbackCount);
  }

  // 5. preAuthToken seam: the SELECT_WORKSPACE branch must validate the
  // cross-service token before trusting it, and the workspace-card click
  // handler must refuse to forward a missing/expired token downstream.
  if (!/if\s*\(\s*!data\.preAuthToken/.test(script)) {
    errors.push('SELECT_WORKSPACE branch does not validate preAuthToken before advancing the handoff');
  }
  if (!/if\s*\(\s*!activePreAuthToken\s*\)/.test(script)) {
    errors.push('workspace-select click handler does not guard against a missing/expired preAuthToken');
  }

  // 6. select-workspace failure path must surface an error status, not
  // fail silently and leave the user stuck on a dead workspace card.
  const selectWorkspaceBlock = script.match(/\/api\/auth\/select-workspace[\s\S]{0,800}/);
  if (!selectWorkspaceBlock || !/selData\.ok\)[\s\S]*?\}\s*else\s*\{/.test(selectWorkspaceBlock[0])) {
    errors.push('select-workspace response handler has no failure branch (silent dead-end on error)');
  }

  // 7. Host/tenant routing contract: every carrier/vanity host wired into
  // the top host-preview pills must resolve in HOST_META, or the handoff
  // from host picker -> rendered tenant copy breaks for that subdomain.
  const pillHosts = Array.from(html.matchAll(/data-host="([^"]+)"/g)).map((m) => m[1]);
  const metaBlockMatch = script.match(/const HOST_META\s*=\s*\{[\s\S]*?\n\s*\};/);
  const metaBlock = metaBlockMatch ? metaBlockMatch[0] : '';
  const uniquePillHosts = Array.from(new Set(pillHosts));
  uniquePillHosts.forEach((host) => {
    if (!metaBlock.includes("'" + host + "'")) {
      errors.push('host pill references unknown HOST_META tenant: ' + host);
    }
  });

  return {
    ok: errors.length === 0,
    errors,
    endpointCount: REQUIRED_ENDPOINTS.length,
    safeNavigateCalls,
    pillHostCount: uniquePillHosts.length,
  };
}

function auditCrossSystemSeams(filePath) {
  const loginAudit = auditLoginSeams(filePath);
  const seamsChecked = [
    'endpoint_contracts',
    'safe_navigate_redirects',
    'protocol_relative_blocks',
    'deterministic_fallback_routes',
    'pre_auth_token_guards',
    'workspace_failure_branch',
    'host_meta_routing'
  ];
  return {
    ok: loginAudit.ok,
    errors: loginAudit.errors,
    seamsChecked,
    details: loginAudit
  };
}

// --- Pass 4: Adversarial Persona & Multi-Turn Stress Simulation ------------

function auditAdversarialPersonaSeams(filePath) {
  const html = readLoginSource(filePath);
  const script = extractScript(html);
  const errors = [];

  // 1. Noisy/corrected OTP code entry: normalize (strip non-digit separators)
  const verifyBlock = script.match(/otpForm[\s\S]{0,700}/);
  if (!verifyBlock || !/otpCodeInput\.value\.trim\(\)\.replace\(\/\\D\/g,\s*['"]['"]\)/.test(verifyBlock[0])) {
    errors.push('verify-code handler does not normalize (strip non-digit separators from) corrected/pasted OTP input');
  }

  // 2. Deterministic 6-digit guard
  if (!/code\.length\s*!==\s*6/.test(script)) {
    errors.push('verify-code handler has no client-side 6-digit length guard for garbled/partial multi-turn input');
  }

  // 3. Noisy identifier correction
  if (!/currentIdentifier\.includes\('@'\)[\s\S]{0,120}replace\(\/\\D\/g/.test(script)) {
    errors.push('request-code handler does not normalize a corrected/noisy phone identifier to digits-only before transmission');
  }

  // 4. EN/ES code-switch persistence
  const langCarryCalls = (script.match(/lang:\s*currentLang/g) || []).length;
  if (langCarryCalls < 3) {
    errors.push(
      'expected currentLang to be carried on all 3 cross-service calls (request-code, verify-code, select-workspace) for EN/ES code-switch persistence, found ' +
        langCarryCalls
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    langCarryCalls,
  };
}

// --- Pass 5: 50ms Visual Trust, Mobile UX & CRO Conversion -----------------

const REQUIRED_PALETTE = ['#172554', '#3B82F6', '#EEF0F4'];

function auditVisualTrustAndConversion(filePath) {
  const html = readLoginSource(filePath);
  const errors = [];

  REQUIRED_PALETTE.forEach((hex) => {
    if (!html.includes(hex)) {
      errors.push('missing required trust-palette color: ' + hex);
    }
  });

  if (!/@media\s*\(max-width:\s*480px\)/.test(html)) {
    errors.push('mobile breakpoint (max-width: 480px) for the 390x844 viewport class is missing');
  }

  if (!/agentangel\.io/i.test(html)) {
    errors.push('AgentAngel.io domain surface not referenced');
  }
  if (!/aiagentangel\.com/i.test(html)) {
    errors.push('AIAgentAngel.com domain surface not referenced');
  }

  if (/<img\s/i.test(html)) {
    errors.push('login.html must remain image-free (no unaudited 8K-asset surface)');
  }

  const primaryBtnCount = (html.match(/class="primary-btn"/g) || []).length;
  if (primaryBtnCount < 2) {
    errors.push('expected 2 in-page primary CTAs (send-code, verify-code) for a <=2-click conversion path, found ' + primaryBtnCount);
  }

  return {
    ok: errors.length === 0,
    errors,
    paletteCount: REQUIRED_PALETTE.length,
  };
}

module.exports = {
  LOGIN_PATH,
  readLoginSource,
  extractScript,
  STATE_TRANSITIONS,
  transitionState,
  REQUIRED_ENDPOINTS,
  REQUIRED_WEBHOOK_KEYS,
  ALLOWED_EVENTS,
  validateWebhookPayload,
  POST_CALL_DEFECTS,
  FLYWHEEL_DEFECT_COUNT,
  auditFlywheel,
  flywheelTrigger,
  QA_SCORE_THRESHOLD,
  normalizePhone,
  normalizeProspect,
  verifyProspectGate,
  syncIdempotencyKey,
  mergeBriefings,
  auditLoginSeams,
  auditCrossSystemSeams,
  auditAdversarialPersonaSeams,
  REQUIRED_PALETTE,
  auditVisualTrustAndConversion,
};
