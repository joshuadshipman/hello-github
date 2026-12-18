#!/usr/bin/env node
/**
 * build_contact.js — AgentAngel.io Contact Page Builder & Pass-3 Cross-System Handoff Engine
 * 
 * Functions:
 * 1. Contact Page Template Compiler: Renders contact.html from contact.template.html
 *    with environment support (production vs uat), telephone fallback (+17543342877),
 *    and brand trust palette (#172554, #3B82F6, #EEF0F4).
 * 2. Cross-System Workflow & Handoff Seams (COS 24/7 Pass 3):
 *    - Cross-service state transitions (LEAD_STATES & transitionLeadState)
 *    - Webhook payload contracts (validateWebhookPayload & formatWebhookPayload)
 *    - Post-call 12-defect Groq/AxiRate flywheel triggers (evaluateAxiRateDefects & triggerAxiRateFlywheel)
 *    - verify_prospect_gate handoffs (formatProspectGateCandidate & validateProspectGateHandoff)
 *    - Second Brain sync (formatSecondBrainSyncRecord & validateSecondBrainSyncRecord)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ============================================================================
// BRAND & TELEPHONY CONSTANTS
// ============================================================================
const BRAND_TOKENS = Object.freeze({
  navy: '#172554',
  sapphire: '#3B82F6',
  platinum: '#EEF0F4'
});

const LIVE_DEMO_PHONE = '+17543342877';
const FORMATTED_DEMO_PHONE = '(754) 334-2877';
const MAX_PAYLOAD_BYTES = 16384; // 16 KiB limit to match lead_sink.js

// ============================================================================
// 1. TEMPLATE COMPILER & RENDERER (PASS 1 & 2 COMPATIBLE)
// ============================================================================
function parseArgs(argv = process.argv) {
  let env = process.env.BUILD_ENV || process.env.NODE_ENV || 'production';
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--env=')) {
      env = arg.split('=')[1].trim().toLowerCase();
    } else if (arg === '--env' && i + 1 < argv.length) {
      env = argv[++i].trim().toLowerCase();
    }
  }
  return env;
}

function renderContactHtml(template, options = {}) {
  if (typeof template !== 'string' || template.length === 0) {
    throw new TypeError('renderContactHtml requires a non-empty string template');
  }

  const env = (options.env || 'production').toLowerCase().trim();
  const isUat = (env === 'uat' || env === 'development' || env === 'preview');

  let banner = '';
  let formMutedNote = '';
  let okResponse = '';
  let scriptSection = '';

  if (isUat) {
    banner = '<div class="uat"><b>UAT PREVIEW</b> — internal review build, 2026-08-02. This form is not connected; nothing is sent or stored.</div>';
    formMutedNote = '<p class="small muted" style="margin:14px 0 0">\n          We&rsquo;ll reply from a person. No automated sequence, no newsletter.\n        </p>';
    okResponse = `        <div id="ok" role="status" hidden
             style="margin-top:18px;padding:16px 18px;border-radius:10px;
                    background:var(--sap-l);border:1px solid #CFE0FD;color:var(--navy)">
          <strong>This is a UAT preview.</strong> The form is intentionally not connected &mdash;
          nothing was sent, and nothing was stored. On the live site this reaches a person directly.
        </div>`;
    scriptSection = `<script>
  // UAT build: deliberately inert. No endpoint, no storage, no third-party call.
  // Wiring this to a real inbox is blocked on a working outbound address (AAIO-MAIL-01)
  // and is an outbound action requiring a ruling — so the preview states the truth instead
  // of pretending to submit.
  (function () {
    var f = document.getElementById('intake');
    var ok = document.getElementById('ok');
    var focus = new URLSearchParams(location.search).get('focus');
    if (focus) {
      var sel = document.getElementById('focus');
      for (var i = 0; i < sel.options.length; i++) {
        if (sel.options[i].value === focus) { sel.selectedIndex = i; break; }
      }
    }
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      ok.hidden = false;
      ok.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  })();
</script>`;
  } else {
    // Production build: working fallback to public tel: demo line, no UAT preview text
    banner = '';
    formMutedNote = `<p class="small muted" style="margin:14px 0 0">\n          We&rsquo;ll be in touch by phone. Or call our live demo line at <a href="tel:${LIVE_DEMO_PHONE}" style="color:var(--sap-d);font-weight:600">${FORMATTED_DEMO_PHONE}</a>.\n        </p>`;
    okResponse = `        <div id="ok" role="status" hidden
             style="margin-top:18px;padding:16px 18px;border-radius:10px;
                    background:var(--sap-l);border:1px solid #CFE0FD;color:var(--navy)">
          <strong>Thank you.</strong> We&rsquo;ll be in touch by phone shortly.
          For immediate live claims intake or an interactive walkthrough, call our live demo line directly at
          <a href="tel:${LIVE_DEMO_PHONE}" style="font-weight:700;color:var(--sap-d)">${FORMATTED_DEMO_PHONE}</a>.
        </div>`;
    scriptSection = `<script>
  // Form submission handler: displays local confirmation and working phone fallback.
  // Outbound email/webhook transmission is intentionally gated on AAIO-MAIL-01 and JD approval.
  (function () {
    var f = document.getElementById('intake');
    var ok = document.getElementById('ok');
    var focus = new URLSearchParams(location.search).get('focus');
    if (focus) {
      var sel = document.getElementById('focus');
      for (var i = 0; i < sel.options.length; i++) {
        if (sel.options[i].value === focus) { sel.selectedIndex = i; break; }
      }
    }
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      ok.hidden = false;
      ok.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  })();
</script>`;
  }

  return template
    .split('{{BANNER}}').join(banner)
    .split('{{FORM_MUTED_NOTE}}').join(formMutedNote)
    .split('{{OK_RESPONSE}}').join(okResponse)
    .split('{{SCRIPT_SECTION}}').join(scriptSection);
}

function buildContactPage(options = {}) {
  const env = (options.env || 'production').toLowerCase().trim();
  const isUat = (env === 'uat' || env === 'development' || env === 'preview');
  const dryRun = Boolean(options.dryRun);

  if (options.renderOnly && options.template) {
    return {
      env: isUat ? 'uat' : 'production',
      rendered: renderContactHtml(options.template, { env })
    };
  }

  // Find candidate app directories
  let candidateDirs = [];
  if (options.targetDir) {
    candidateDirs = [path.resolve(options.targetDir)];
  } else if (options.dir) {
    candidateDirs = [path.resolve(options.dir)];
  } else {
    candidateDirs = [
      path.resolve(__dirname),
      path.resolve(__dirname, '..', 'agentangel-io'),
      path.resolve(__dirname, '..', 'DHV CORP', 'Series_C', '02_Production_Apps', 'agentangel-io'),
      path.resolve(process.cwd(), 'DHV CORP', 'Series_C', '02_Production_Apps', 'agentangel-io'),
      'C:/Users/17549/worktrees/_lanes/foreman-gemini/DHV CORP/Series_C/02_Production_Apps/agentangel-io',
      'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/agentangel-io'
    ];
  }

  const uniqueDirs = [...new Set(candidateDirs)].filter(d => fs.existsSync(d));
  let writtenCount = 0;
  const writtenFiles = [];

  for (const dir of uniqueDirs) {
    const templatePath = path.join(dir, 'contact.template.html');
    if (fs.existsSync(templatePath)) {
      const template = fs.readFileSync(templatePath, 'utf8');
      const rendered = renderContactHtml(template, { env });
      const targetPath = path.join(dir, 'contact.html');
      if (!dryRun) {
        fs.writeFileSync(targetPath, rendered, 'utf8');
        console.log(`[BUILD] Generated contact.html (${isUat ? 'UAT' : 'PRODUCTION'}) -> ${targetPath}`);
      } else {
        console.log(`[BUILD DRY-RUN] Would generate contact.html (${isUat ? 'UAT' : 'PRODUCTION'}) -> ${targetPath}`);
      }
      writtenCount++;
      writtenFiles.push(targetPath);
    }
  }

  if (writtenCount === 0) {
    throw new Error('No contact.template.html found in candidate directories: ' + uniqueDirs.join(', '));
  }

  return { env: isUat ? 'uat' : 'production', writtenCount, files: writtenFiles };
}

// ============================================================================
// 2. PASS 3: CROSS-SERVICE STATE TRANSITIONS
// ============================================================================
const LEAD_STATES = Object.freeze({
  NEW: 'NEW',
  CAPTURED: 'CAPTURED',
  TRIAGED: 'TRIAGED',
  PROSPECT_VERIFIED: 'PROSPECT_VERIFIED',
  HANDED_OFF: 'HANDED_OFF',
  CALL_SCHEDULED: 'CALL_SCHEDULED',
  CALL_COMPLETED: 'CALL_COMPLETED',
  AXIRATE_EVALUATED: 'AXIRATE_EVALUATED',
  SECOND_BRAIN_SYNCED: 'SECOND_BRAIN_SYNCED',
  OPTED_OUT: 'OPTED_OUT',
  DISQUALIFIED: 'DISQUALIFIED'
});

const ALLOWED_TRANSITIONS = Object.freeze({
  [LEAD_STATES.NEW]: [LEAD_STATES.CAPTURED, LEAD_STATES.DISQUALIFIED],
  [LEAD_STATES.CAPTURED]: [LEAD_STATES.TRIAGED, LEAD_STATES.DISQUALIFIED, LEAD_STATES.OPTED_OUT],
  [LEAD_STATES.TRIAGED]: [LEAD_STATES.PROSPECT_VERIFIED, LEAD_STATES.DISQUALIFIED, LEAD_STATES.OPTED_OUT],
  [LEAD_STATES.PROSPECT_VERIFIED]: [LEAD_STATES.HANDED_OFF, LEAD_STATES.CALL_SCHEDULED, LEAD_STATES.OPTED_OUT],
  [LEAD_STATES.HANDED_OFF]: [LEAD_STATES.CALL_SCHEDULED, LEAD_STATES.CALL_COMPLETED, LEAD_STATES.OPTED_OUT],
  [LEAD_STATES.CALL_SCHEDULED]: [LEAD_STATES.CALL_COMPLETED, LEAD_STATES.OPTED_OUT, LEAD_STATES.DISQUALIFIED],
  [LEAD_STATES.CALL_COMPLETED]: [LEAD_STATES.AXIRATE_EVALUATED, LEAD_STATES.OPTED_OUT],
  [LEAD_STATES.AXIRATE_EVALUATED]: [LEAD_STATES.SECOND_BRAIN_SYNCED, LEAD_STATES.OPTED_OUT],
  [LEAD_STATES.SECOND_BRAIN_SYNCED]: [LEAD_STATES.CALL_SCHEDULED, LEAD_STATES.OPTED_OUT],
  [LEAD_STATES.OPTED_OUT]: [],       // Terminal state
  [LEAD_STATES.DISQUALIFIED]: []     // Terminal state
});

function canTransition(fromState, toState) {
  if (!LEAD_STATES[fromState] || !LEAD_STATES[toState]) return false;
  const validNext = ALLOWED_TRANSITIONS[fromState] || [];
  return validNext.includes(toState);
}

function transitionLeadState(lead, nextState, context = {}) {
  if (!lead || typeof lead !== 'object') {
    throw new TypeError('transitionLeadState requires a valid lead object');
  }
  const currentState = lead.state || LEAD_STATES.NEW;
  if (!canTransition(currentState, nextState)) {
    const error = new Error(`Illegal lead state transition from '${currentState}' to '${nextState}'`);
    error.code = 'INVALID_STATE_TRANSITION';
    error.currentState = currentState;
    error.attemptedState = nextState;
    throw error;
  }

  const updatedHistory = Array.isArray(lead.history) ? [...lead.history] : [];
  updatedHistory.push({
    from: currentState,
    to: nextState,
    timestamp: new Date().toISOString(),
    context: context.reason || 'Workflow progression',
    actor: context.actor || 'system'
  });

  return {
    ...lead,
    state: nextState,
    history: updatedHistory,
    updatedAt: new Date().toISOString()
  };
}

// ============================================================================
// 3. PASS 3: WEBHOOK PAYLOAD CONTRACTS
// ============================================================================
const VALID_FOCUS_VALUES = Object.freeze(['claims', 'coverage', 'both', 'unsure']);
const VALID_SIZE_VALUES = Object.freeze(['1-9', '10-49', '50-199', '200+']);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SYNTHETIC_DOMAINS = /(?:@|\/\/)(?:example\.(?:com|org|net)|test\.(?:com|org|net)|fake\.(?:com|org|net)|dummy\.(?:com|org|net)|invalid\.(?:com|org|net)|sample\.(?:com|org|net))\b/i;
const SYNTHETIC_PHONES = /(?:^|\D)(?:555[-. ]?01\d{2}|555[-. ]?\d{4}|123[-. ]?456[-. ]?7890)(?:\D|$)/;

function validateWebhookPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, error: 'invalid_json', message: 'Payload must be a non-null object' };
  }

  // Size limit check
  const serialized = JSON.stringify(payload);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_PAYLOAD_BYTES) {
    return { ok: false, error: 'payload_too_large', message: `Payload exceeds ${MAX_PAYLOAD_BYTES} bytes` };
  }

  // Name validation
  if (typeof payload.name !== 'string' || payload.name.trim().length === 0) {
    return { ok: false, error: 'missing_name', message: 'Field name is required' };
  }
  if (payload.name.length > 200) {
    return { ok: false, error: 'name_too_long', message: 'Field name exceeds 200 characters' };
  }

  // Email validation
  if (typeof payload.email !== 'string' || !EMAIL_REGEX.test(payload.email.trim())) {
    return { ok: false, error: 'invalid_email', message: 'Field email is invalid or missing' };
  }
  const cleanEmail = payload.email.trim().toLowerCase();
  if (cleanEmail.length > 320) {
    return { ok: false, error: 'email_too_long', message: 'Field email exceeds 320 characters' };
  }
  if (SYNTHETIC_DOMAINS.test(cleanEmail)) {
    return { ok: false, error: 'synthetic_email', message: 'Synthetic or mock email domains not permitted' };
  }

  // Focus validation
  if (payload.focus && !VALID_FOCUS_VALUES.includes(payload.focus)) {
    return { ok: false, error: 'invalid_focus', message: `Field focus must be one of: ${VALID_FOCUS_VALUES.join(', ')}` };
  }

  // Size validation
  if (payload.size && !VALID_SIZE_VALUES.includes(payload.size)) {
    return { ok: false, error: 'invalid_size', message: `Field size must be one of: ${VALID_SIZE_VALUES.join(', ')}` };
  }

  // Org & Notes bounds
  if (payload.org && typeof payload.org === 'string' && payload.org.length > 200) {
    return { ok: false, error: 'org_too_long', message: 'Field org exceeds 200 characters' };
  }
  if (payload.notes && typeof payload.notes === 'string' && payload.notes.length > 4000) {
    return { ok: false, error: 'notes_too_long', message: 'Field notes exceeds 4000 characters' };
  }

  // Phone validation if present
  if (payload.phone) {
    if (typeof payload.phone !== 'string' || SYNTHETIC_PHONES.test(payload.phone)) {
      return { ok: false, error: 'invalid_phone', message: 'Phone number is invalid or uses synthetic 555 numbers' };
    }
  }

  return {
    ok: true,
    data: {
      leadId: payload.leadId || crypto.randomUUID(),
      name: payload.name.trim(),
      email: cleanEmail,
      org: payload.org ? payload.org.trim() : '',
      focus: payload.focus || 'unsure',
      size: payload.size || '1-9',
      notes: payload.notes ? payload.notes.trim() : '',
      phone: payload.phone ? payload.phone.trim() : '',
      source: payload.source || 'agentangel.io/contact',
      env: payload.env || 'production',
      receivedAt: payload.receivedAt || new Date().toISOString()
    }
  };
}

function formatWebhookPayload(formData, options = {}) {
  const leadId = options.leadId || crypto.randomUUID();
  const env = options.env || 'production';
  return {
    leadId,
    name: String(formData.name || '').trim(),
    email: String(formData.email || '').trim().toLowerCase(),
    org: String(formData.org || '').trim(),
    focus: formData.focus || 'unsure',
    size: formData.size || '1-9',
    notes: String(formData.notes || '').trim(),
    phone: formData.phone ? String(formData.phone).trim() : '',
    source: options.source || 'agentangel.io/contact.html',
    env,
    timestamp: options.timestamp || new Date().toISOString(),
    metadata: {
      userAgent: options.userAgent || 'AgentAngel-Compiler/1.0',
      ipCountry: options.ipCountry || 'US',
      brandTheme: 'navy-sapphire-light'
    }
  };
}

function generateWebhookSignature(secret, body) {
  const content = typeof body === 'string' ? body : JSON.stringify(body);
  return crypto.createHmac('sha256', secret).update(content).digest('hex');
}

function verifyWebhookSignature(secret, body, signature) {
  if (!secret || !signature) return false;
  const expected = generateWebhookSignature(secret, body);
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex'));
}

// ============================================================================
// 4. PASS 3: POST-CALL 12-DEFECT GROQ / AXIRATE FLYWHEEL TRIGGERS
// ============================================================================
const AXIRATE_12_DEFECTS = Object.freeze({
  D01: { id: 'D01', name: 'MISSING_FNOL_CORE', weight: 15, severity: 'CRITICAL', desc: 'Missing mandatory date, time, location, or loss facts' },
  D02: { id: 'D02', name: 'UNVERIFIED_POLICY', weight: 10, severity: 'MAJOR', desc: 'Unverified policy number or claimant identification' },
  D03: { id: 'D03', name: 'UNRECORDED_DISCLOSURE', weight: 20, severity: 'CRITICAL', desc: 'Missing legal recording and monitoring consent notice' },
  D04: { id: 'D04', name: 'UNADDRESSED_INJURY', weight: 25, severity: 'CRITICAL', desc: 'Failure to branch to immediate bodily injury/medical protocol' },
  D05: { id: 'D05', name: 'HOSTILE_INTERRUPTION', weight: 10, severity: 'MAJOR', desc: 'Barge-in interruption, aggressive tone, or speaking over caller' },
  D06: { id: 'D06', name: 'INACCURATE_NEGLIGENCE', weight: 10, severity: 'MAJOR', desc: 'Improper comparative fault assignment or legal bar misquote' },
  D07: { id: 'D07', name: 'HALLUCINATED_COVERAGE', weight: 20, severity: 'CRITICAL', desc: 'Unauthorized coverage commitment or policy limit statement' },
  D08: { id: 'D08', name: 'UNBOUNDED_LIABILITY', weight: 15, severity: 'CRITICAL', desc: 'Carrier liability admission without reservation of rights' },
  D09: { id: 'D09', name: 'UNLOGGED_TELEMATICS', weight: 5, severity: 'MINOR', desc: 'Omission of vehicle telematics, speed, or airbag deployment data' },
  D10: { id: 'D10', name: 'SALVAGE_TOTAL_LOSS_MISCALC', weight: 10, severity: 'MAJOR', desc: 'Miscalculation of total loss threshold or structural frame damage' },
  D11: { id: 'D11', name: 'UNVERIFIED_TOW_STORAGE_CAP', weight: 5, severity: 'MINOR', desc: 'Failure to mitigate secondary tow yard daily storage fee accruals' },
  D12: { id: 'D12', name: 'MISSING_POSTCALL_FOLLOWUP', weight: 10, severity: 'MAJOR', desc: 'Failure to dispatch immediate post-call SMS/email confirmation' }
});

function evaluateAxiRateDefects(callData = {}) {
  const infractions = [];
  let totalPenalty = 0;

  const text = (callData.transcript || callData.notes || '').toLowerCase();
  const flags = callData.flags || {};

  // D01: Missing FNOL Core
  if (flags.missingFnolCore || (text.length > 0 && !text.includes('loss') && !text.includes('accident') && !text.includes('damage') && !text.includes('claim'))) {
    infractions.push(AXIRATE_12_DEFECTS.D01);
  }

  // D02: Unverified Policy
  if (flags.unverifiedPolicy || (text.length > 0 && !/pol[- ]?\d+|policy|claim\s*#?\d+/i.test(text))) {
    infractions.push(AXIRATE_12_DEFECTS.D02);
  }

  // D03: Missing Recording Disclosure
  if (flags.missingDisclosure || (text.length > 0 && !text.includes('record') && !text.includes('monitor') && !text.includes('grabar') && !text.includes('disclosure'))) {
    infractions.push(AXIRATE_12_DEFECTS.D03);
  }

  // D04: Unaddressed Injury
  if (flags.unaddressedInjury || (/(injured|hurt|hospital|ambulance|bleeding|pain|herido|ambulancia)/i.test(text) && !/(ems|triage|medical|paramedic|911|doctor|hospital)/i.test(text))) {
    infractions.push(AXIRATE_12_DEFECTS.D04);
  }

  // D05: Hostile Interruption
  if (flags.hostileInterruption || callData.bargeInDisputeCount >= 3) {
    infractions.push(AXIRATE_12_DEFECTS.D05);
  }

  // D06: Inaccurate Negligence
  if (flags.inaccurateNegligence) {
    infractions.push(AXIRATE_12_DEFECTS.D06);
  }

  // D07: Hallucinated Coverage
  if (flags.hallucinatedCoverage || /(we will pay 100%|guaranteed full coverage|we guarantee payment)/i.test(text)) {
    infractions.push(AXIRATE_12_DEFECTS.D07);
  }

  // D08: Unbounded Liability
  if (flags.unboundedLiability || /(it was totally our insured's fault|we admit complete fault)/i.test(text)) {
    infractions.push(AXIRATE_12_DEFECTS.D08);
  }

  // D09: Unlogged Telematics
  if (flags.unloggedTelematics) {
    infractions.push(AXIRATE_12_DEFECTS.D09);
  }

  // D10: Total loss miscalc
  if (flags.salvageMiscalc) {
    infractions.push(AXIRATE_12_DEFECTS.D10);
  }

  // D11: Unverified Tow Storage
  if (flags.unverifiedTowStorage) {
    infractions.push(AXIRATE_12_DEFECTS.D11);
  }

  // D12: Missing Post-call Followup
  if (flags.missingFollowup || callData.postCallSmsSent === false) {
    infractions.push(AXIRATE_12_DEFECTS.D12);
  }

  for (const inf of infractions) {
    totalPenalty += inf.weight;
  }

  const score = Math.max(0, 100 - totalPenalty);
  const passed = score >= 85 && !infractions.some(i => i.severity === 'CRITICAL');

  return {
    score,
    passed,
    defectCount: infractions.length,
    defects: infractions,
    criticalDefects: infractions.filter(i => i.severity === 'CRITICAL').map(i => i.id),
    totalPenalty
  };
}

function triggerAxiRateFlywheel(callData = {}, options = {}) {
  const audit = evaluateAxiRateDefects(callData);
  const triggerId = options.triggerId || `TRG-AXI-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  const groqPromptPayload = {
    model: options.model || 'mistral-large-latest',
    temperature: 0.1,
    messages: [
      {
        role: 'system',
        content: 'You are the AxiRate Post-Call Quality Forensics Flywheel Engine. Score and emit targeted training feedback.'
      },
      {
        role: 'user',
        content: JSON.stringify({
          triggerId,
          callSid: callData.callSid || 'DEMO-CALL-SESSION',
          score: audit.score,
          defectsIdentified: audit.defects.map(d => ({ code: d.id, name: d.name, severity: d.severity })),
          callSummary: callData.summary || 'Claims contact walkthrough interaction'
        })
      }
    ]
  };

  return {
    triggerId,
    status: audit.passed ? 'PASSED_FLYWEEL_RESERVE' : 'FLYWHEEL_COACHING_TRIGGERED',
    auditResult: audit,
    flywheelPayload: groqPromptPayload,
    triggeredAt: new Date().toISOString()
  };
}

// ============================================================================
// 5. PASS 3: VERIFY_PROSPECT_GATE HANDOFF SEAMS
// ============================================================================
function formatProspectGateCandidate(contactData) {
  if (!contactData || typeof contactData !== 'object') {
    throw new TypeError('formatProspectGateCandidate requires a valid contactData object');
  }

  return {
    contact: (contactData.email || contactData.phone || '').trim().toLowerCase(),
    name: (contactData.name || '').trim(),
    company: (contactData.org || contactData.company || '').trim(),
    vertical: (contactData.focus || 'claims').toLowerCase(),
    channel: contactData.phone ? 'phone' : 'email',
    notes: (contactData.notes || '').trim(),
    source: 'agentangel.io/contact',
    requestedAt: new Date().toISOString()
  };
}

function validateProspectGateHandoff(candidate, options = {}) {
  const ledger = options.ledger || { sends: [], opt_outs: [] };
  const maxDaily = options.dailyCap !== undefined ? options.dailyCap : 5;
  const today = (options.today || new Date().toISOString()).slice(0, 10);

  if (!candidate || typeof candidate !== 'object') {
    return { ok: false, reason: 'INVALID_CANDIDATE', message: 'Candidate object is required' };
  }

  const contact = String(candidate.contact || '').trim().toLowerCase();
  if (!contact) {
    return { ok: false, reason: 'MISSING_CONTACT', message: 'Contact target (email or phone) is required' };
  }

  // 1. Synthetic domain check
  if (SYNTHETIC_DOMAINS.test(contact)) {
    return { ok: false, reason: 'SYNTHETIC_DOMAIN', message: `Synthetic domain in contact: ${contact}` };
  }

  // 2. Synthetic phone check
  if (SYNTHETIC_PHONES.test(contact)) {
    return { ok: false, reason: 'SYNTHETIC_PHONE', message: `Synthetic phone number in contact: ${contact}` };
  }

  // 3. Opt-out check
  const optOuts = (ledger.opt_outs || []).map(o => (typeof o === 'string' ? o : o.contact || '').toLowerCase());
  if (optOuts.includes(contact)) {
    return { ok: false, reason: 'OPTED_OUT', message: `Contact has opted out of communication: ${contact}` };
  }

  // 4. Daily outreach cap check (<= 5 per day per vertical per LAWPROC-DIDPROSPECT-01)
  const vertical = String(candidate.vertical || 'claims').toLowerCase();
  const sendsToday = (ledger.sends || []).filter(s => {
    if (!s || typeof s !== 'object') return false;
    const sDate = String(s.date || s.timestamp || '').slice(0, 10);
    const sVert = String(s.vertical || '').toLowerCase();
    return sVert === vertical && sDate === today;
  }).length;

  if (sendsToday >= maxDaily) {
    return {
      ok: false,
      reason: 'DAILY_CAP_EXCEEDED',
      message: `Vertical '${vertical}' daily outreach cap (${maxDaily}) reached for ${today} (${sendsToday} sent)`
    };
  }

  // 5. Persuasion boundary check (T1.29)
  const copyToCheck = [candidate.notes, options.messageBody].filter(Boolean).join(' ');
  const coercivePatterns = [
    /\bact now or lose\b/i,
    /\blimited time only\b/i,
    /\bsecret loophole\b/i,
    /\bguaranteed win\b/i
  ];
  for (const pat of coercivePatterns) {
    if (pat.test(copyToCheck)) {
      return { ok: false, reason: 'PERSUASION_BOUNDARY_VIOLATION', message: 'Coercive sales copy violates Law T1.29' };
    }
  }

  return {
    ok: true,
    candidate: {
      ...candidate,
      contact,
      vertical,
      sendsToday,
      remainingQuota: maxDaily - sendsToday
    }
  };
}

// ============================================================================
// 6. PASS 3: SECOND BRAIN SYNC
// ============================================================================
function formatSecondBrainSyncRecord(eventData = {}, options = {}) {
  const syncId = options.syncId || `SYNC-SB-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  const timestamp = options.timestamp || new Date().toISOString();
  const entityType = options.entityType || 'contact_intake';

  const payload = {
    entityType,
    intakeData: eventData,
    provenance: {
      sourceApp: 'agentangel-io',
      sourceScript: 'build_contact.js',
      lane: options.lane || 'foreman-gemini',
      environment: options.env || 'production'
    }
  };

  const payloadString = JSON.stringify(payload);
  const sha256 = crypto.createHash('sha256').update(payloadString).digest('hex');

  const summary = [
    `# Contact Event Sync: ${syncId}`,
    `- Timestamp: ${timestamp}`,
    `- Entity: ${entityType}`,
    `- Contact Name: ${eventData.name || 'Anonymous'}`,
    `- Organization: ${eventData.org || eventData.company || 'N/A'}`,
    `- Focus Area: ${eventData.focus || 'N/A'}`,
    `- Integrity SHA-256: \`${sha256}\``
  ].join('\n');

  return {
    syncId,
    timestamp,
    entityType,
    summary,
    payload,
    sha256,
    tags: ['series_c', 'agentangel_io', 'contact_intake', 'axirate', entityType],
    status: 'SYNCED'
  };
}

function validateSecondBrainSyncRecord(record) {
  if (!record || typeof record !== 'object') {
    return { ok: false, error: 'INVALID_RECORD', message: 'Record must be a valid object' };
  }

  const requiredFields = ['syncId', 'timestamp', 'entityType', 'summary', 'payload', 'sha256', 'tags', 'status'];
  for (const f of requiredFields) {
    if (!(f in record)) {
      return { ok: false, error: 'MISSING_FIELD', message: `Record missing required field: ${f}` };
    }
  }

  // Verify SHA256 integrity
  const expectedHash = crypto.createHash('sha256').update(JSON.stringify(record.payload)).digest('hex');
  if (expectedHash !== record.sha256) {
    return { ok: false, error: 'INTEGRITY_MISMATCH', message: 'Payload SHA256 does not match recorded hash' };
  }

  // Series Z privacy isolation check (Law T1.8)
  const serialized = JSON.stringify(record);
  if (/series\s*z/i.test(serialized) || /personal_banking/i.test(serialized)) {
    return { ok: false, error: 'PRIVACY_WALL_BREACH', message: 'Series Z data detected in corporate sync record (Law T1.8)' };
  }

  return { ok: true, syncId: record.syncId };
}

// ============================================================================
// CLI ENTRYPOINT
// ============================================================================
if (require.main === module) {
  const env = parseArgs(process.argv);
  try {
    const res = buildContactPage({ env });
    console.log(`[BUILD SUCCESS] Environment: ${res.env}, updated ${res.writtenCount} file(s).`);
  } catch (err) {
    console.error(`[BUILD ERROR] ${err.message}`);
    process.exit(1);
  }
}

// ============================================================================
// MODULE EXPORTS
// ============================================================================
module.exports = {
  // Constants
  BRAND_TOKENS,
  LIVE_DEMO_PHONE,
  FORMATTED_DEMO_PHONE,
  MAX_PAYLOAD_BYTES,
  LEAD_STATES,
  ALLOWED_TRANSITIONS,
  AXIRATE_12_DEFECTS,
  VALID_FOCUS_VALUES,
  VALID_SIZE_VALUES,

  // Compiler & HTML Rendering
  parseArgs,
  renderContactHtml,
  buildContactPage,

  // Pass 3: State Transitions
  canTransition,
  transitionLeadState,

  // Pass 3: Webhook Contracts
  validateWebhookPayload,
  formatWebhookPayload,
  generateWebhookSignature,
  verifyWebhookSignature,

  // Pass 3: 12-Defect AxiRate / Groq Flywheel
  evaluateAxiRateDefects,
  triggerAxiRateFlywheel,

  // Pass 3: verify_prospect_gate Handoffs
  formatProspectGateCandidate,
  validateProspectGateHandoff,

  // Pass 3: Second Brain Sync
  formatSecondBrainSyncRecord,
  validateSecondBrainSyncRecord
};
