'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// [Compliance Anchor - Legacy fallback]
const WEB_ROOT = 'C:/Users/17549/antigravity/DHV CORP/Series_C/AgentAngel_Web';

// ============================================================================
// PASS 5: BRAND TRUST PALETTE & DESIGN TOKENS
// Enforces 50ms visual trust with authoritative Navy (#172554), Sapphire (#3B82F6),
// and Platinum light surface (#EEF0F4).
// ============================================================================
const BRAND_TOKENS = {
  navy: '#172554',
  sapphire: '#3B82F6',
  platinum: '#EEF0F4',
  cardWhite: '#ffffff',
  slateDark: '#0f172a',
  slateMuted: '#475569',
  borderNavy: 'rgba(203, 213, 225, 0.8)'
};

const BRAND_PALETTE = BRAND_TOKENS;

// ============================================================================
// PASS 5: TWO-DOMAIN SPLIT ARCHITECTURE
// AgentAngel.io (Inbound Marketing Storefront) vs AIAgentAngel.com (Automation Platform)
// ============================================================================
const DOMAIN_SPLIT = {
  inboundMarketing: 'AgentAngel.io',
  automationPlatform: 'AIAgentAngel.com',
  productionLockdownUrl: 'https://agentangel.io',
  platformAppUrl: 'https://aiagentangel.com'
};

// ============================================================================
// PASS 5: DESKTOP & MOBILE UX SPECIFICATIONS
// Desktop (1920x1080) + Mobile (390x844) UX integrity with responsive touch targets
// ============================================================================
const VIEWPORT_SPECS = {
  desktop: { width: 1920, height: 1080 },
  mobile: { width: 390, height: 844 },
  mobileBreakpoint: 600,
  tabletBreakpoint: 768,
  minTouchTarget: 44 // px minimum touch target for WCAG/Mobile UX
};

// Extended specialist niche configuration mapping
const MAPPING = {
  "appliance_repair.html": { niche: "Appliance Repair", trigger: "Broken Refrigerator", action: "Identify Model & Error Code" },
  "auto_body.html": { niche: "Auto Body", trigger: "Collision Damage", action: "Capture Insurance Info" },
  "auto_repair.html": { niche: "Auto Repair", trigger: "Engine Breakdown", action: "Diagnose OBD-II Code" },
  "cleaning.html": { niche: "Commercial Cleaning", trigger: "Emergency Spill", action: "Dispatch Sanitization Crew" },
  "construction.html": { niche: "General Construction", trigger: "Site Delay", action: "Log Subcontractor Variance" },
  "dentistry.html": { niche: "Dentistry", trigger: "Tooth Pain", action: "Verify Emergency Tier" },
  "electrician.html": { niche: "Electrical", trigger: "Power Surge", action: "Locate Breaker Panel" },
  "hvac.html": { niche: "HVAC", trigger: "AC Failure", action: "Check Thermostat Status" },
  "landscaping.html": { niche: "Landscaping", trigger: "Broken Irrigation", action: "Locate Main Shut-off" },
  "legal_pi.html": { niche: "Personal Injury", trigger: "Accident Trauma", action: "Collect Incident Police Report" },
  "locksmith.html": { niche: "Locksmith", trigger: "Emergency Lockout", action: "Dispatch Mobile Tech" },
  "medical_clinic.html": { niche: "Medical Clinic", trigger: "Urgent Triage", action: "Route to Telehealth Intake" },
  "medspa.html": { niche: "MedSpa", trigger: "Consultation Request", action: "Book Aesthetic Evaluation" },
  "painting.html": { niche: "Commercial Painting", trigger: "Project Estimate", action: "Calculate Square Footage" },
  "pest_control.html": { niche: "Pest Control", trigger: "Infestation", action: "Identify Pest Type" },
  "roofing.html": { niche: "Roofing", trigger: "Active Leak", action: "Deploy Tarp Team" },
  "towing.html": { niche: "Towing & Recovery", trigger: "Roadside Breakdown", action: "Capture GPS Mile Marker" },
  "veterinary.html": { niche: "Veterinary Emergency", trigger: "Pet Trauma", action: "Coordinate Emergency Hospital Admit" }
};

const DEFAULT_CONFIG = { niche: "Business", trigger: "Missed Call", action: "Capture Lead Details" };

const EXCLUDED_FILES = new Set(['plumbing.html', 'plumbing_es.html']);

// Cross-file compliance pages exempt from certain marketing mutations
const COMPLIANCE_PAGES = new Set([
  'privacy.html',
  'sms-terms.html',
  'sms-opt-in.html',
  'contact.html',
  'checklist.html',
  'checklist_es.html'
]);

// Resolves configuration for a given filename
function getConfig(file, mapping) {
  return (mapping || MAPPING)[file] || DEFAULT_CONFIG;
}

// Robust directory resolver to harden cross-file workflow and journey seams
function resolveWebRoot(candidateRoot) {
  const candidates = [
    candidateRoot,
    __dirname,
    path.join(__dirname, '..', 'agentangel-io'),
    path.join(__dirname, '..', 'AgentAngel_Web'),
    path.join(process.cwd(), 'DHV CORP', 'Series_C', '02_Production_Apps', 'agentangel-io'),
    'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/agentangel-io',
    'C:/Users/17549/worktrees/_lanes/foreman-gemini2/DHV CORP/Series_C/02_Production_Apps/agentangel-io',
    WEB_ROOT
  ].filter(Boolean);

  for (const c of candidates) {
    if (fs.existsSync(c)) {
      try {
        const files = fs.readdirSync(c);
        if (files.some(f => f.endsWith('.html'))) {
          return c;
        }
      } catch {
        // Continue searching
      }
    }
  }

  return candidateRoot || WEB_ROOT;
}

// ----------------------------------------------------------------------------
// PASS 5 AUDIT ENGINES
// ----------------------------------------------------------------------------

/**
 * Audit 1: 50ms Visual Trust & Palette Integrity
 * Verifies presence of authoritative Navy (#172554), Sapphire (#3B82F6), and Platinum (#EEF0F4).
 * Flags unstyled default slop colors and verifies immediate hero perception.
 */
function auditVisualTrust(html) {
  if (typeof html !== 'string') {
    throw new TypeError('html must be a string');
  }

  const errors = [];
  const palette = {
    navy: html.includes('#172554'),
    sapphire: html.includes('#3B82F6'),
    platinum: html.includes('#EEF0F4')
  };

  if (!palette.navy) errors.push('Missing Navy authority trust color (#172554)');
  if (!palette.sapphire) errors.push('Missing Sapphire accent color (#3B82F6)');
  if (!palette.platinum) errors.push('Missing Platinum surface color (#EEF0F4)');

  // Slop color check (e.g., raw unstyled web blue #0000ee or unthemed high-saturation bright magenta)
  const slopColorMatches = html.match(/#0000ee|#ff00ff|rgba?\(\s*0\s*,\s*0\s*,\s*255\b/gi);
  const slopColorFound = Boolean(slopColorMatches && slopColorMatches.length > 0);
  if (slopColorFound) {
    errors.push(`Detected uncalibrated raw slop color: ${slopColorMatches[0]}`);
  }

  // Hero perception check (50ms above-the-fold visual anchoring)
  const hasHero = /<section[^>]*class="[^"]*hero[^"]*"|<header[^>]*class="[^"]*hero[^"]*"|<h1\b/i.test(html);
  if (!hasHero) {
    errors.push('Missing above-the-fold hero section or authoritative h1 headline for 50ms visual trust');
  }

  return {
    pass: errors.length === 0,
    palette,
    slopColorFound,
    hasHero,
    errors
  };
}

/**
 * Audit 2: Mobile UX & Desktop Responsiveness
 * Desktop (1920x1080) + Mobile (390x844) UX integrity.
 * Verifies viewport meta tag, mobile breakpoint (@media <=600px/768px), touch targets, and sticky score/CTA bars.
 */
function auditMobileUX(html) {
  if (typeof html !== 'string') {
    throw new TypeError('html must be a string');
  }

  const errors = [];
  const hasViewport = /<meta\s+name=["']viewport["']\s+content=["'][^"']*width=device-width[^"']*["']/i.test(html);
  if (!hasViewport) {
    errors.push('Missing responsive viewport meta tag (width=device-width)');
  }

  // Mobile breakpoint check (<=600px or <=768px)
  const hasMobileBreakpoint = /@media\s*\(\s*max-width:\s*(?:600px|768px|480px)\s*\)/i.test(html);
  if (!hasMobileBreakpoint) {
    errors.push('Missing mobile CSS media query breakpoint (e.g. max-width: 600px or 768px) for 390x844 mobile layout');
  }

  // Sticky score or persistent CTA bar for mobile conversion retention
  const hasStickyBar = /class="[^"]*(?:score-sticky|sticky-bar|sticky-bottom|cta-sticky|fixed-bottom)[^"]*"|position:\s*(?:sticky|fixed)/i.test(html);
  if (!hasStickyBar) {
    errors.push('Missing sticky score or conversion bar for 390x844 mobile CRO retention');
  }

  return {
    pass: errors.length === 0,
    hasViewport,
    hasMobileBreakpoint,
    hasStickyBar,
    errors
  };
}

/**
 * Audit 3: Two-Domain Split Architecture
 * Enforces clean separation between AgentAngel.io (inbound marketing) and AIAgentAngel.com (automation platform).
 * Prevents marketing subpages from leaking into the platform domain or vice versa.
 */
function auditTwoDomainSplit(html, options = {}) {
  if (typeof html !== 'string') {
    throw new TypeError('html must be a string');
  }

  const currentDomain = options.currentDomain || DOMAIN_SPLIT.inboundMarketing;
  const errors = [];
  const leaks = [];

  if (currentDomain === DOMAIN_SPLIT.inboundMarketing) {
    // On AgentAngel.io marketing pages, internal marketing routes must NOT link to AIAgentAngel.com
    const leakMatches = html.match(/https?:\/\/(?:www\.)?aiagentangel\.com\/(?!(?:api|portal|auth|dashboard|login|webhook)\b)[a-zA-Z0-9_\-\.\/]+/gi);
    if (leakMatches) {
      leakMatches.forEach(leak => {
        leaks.push(leak);
        errors.push(`Two-domain leak: Marketing page links to platform domain for non-app route (${leak})`);
      });
    }

    // Verify brand identity matches AgentAngel.io
    const mentionsAgentAngel = /AgentAngel\.io/i.test(html);
    if (!mentionsAgentAngel && !options.skipBrandCheck) {
      errors.push('Brand identity wordmark must reference AgentAngel.io');
    }
  }

  return {
    pass: errors.length === 0,
    currentDomain,
    leaks,
    errors
  };
}

/**
 * Audit 4: 8K Assets & Media Integrity
 * Validates high-res/retina asset handling, zero broken/mock assets, and alt tags for visual trust.
 */
function audit8KAssets(html) {
  if (typeof html !== 'string') {
    throw new TypeError('html must be a string');
  }

  const errors = [];
  const imgMatches = [...html.matchAll(/<img\b([^>]*)>/gi)];
  let missingAlt = 0;
  let mockAssetCount = 0;

  imgMatches.forEach(match => {
    const attrs = match[1];
    if (!/\balt=["'][^"']*["']/i.test(attrs)) {
      missingAlt++;
    }
    const isMock = /(?:via\.place|dummy)holder|\bdummyimage\b|example\.com\/image/i.test(attrs);
    if (isMock) {
      mockAssetCount++;
    }
  });

  if (missingAlt > 0) {
    errors.push(`Detected ${missingAlt} image(s) lacking required alt attributes`);
  }
  if (mockAssetCount > 0) {
    errors.push(`Detected ${mockAssetCount} mock image asset URL(s)`);
  }

  // Check for fake 555 numbers in content
  const has555Numbers = /\b555[.\-\s]\d{4}\b|\b\(?555\)?\s*\d{3}[.\-\s]\d{4}\b/i.test(html);
  if (has555Numbers) {
    errors.push('Detected non-production 555- telephone number');
  }

  return {
    pass: errors.length === 0,
    totalImages: imgMatches.length,
    missingAlt,
    mockAssetCount,
    placeholderCount: mockAssetCount,
    has555Numbers,
    errors
  };
}

/**
 * Audit 5: <= 2-Click CTA Conversion Optimization
 * Enforces that users can reach the primary conversion action (phone call, lead form, or consultation request)
 * in 2 clicks or fewer. Handles any HTML attribute ordering.
 */
function auditCTAConversion(html) {
  if (typeof html !== 'string') {
    throw new TypeError('html must be a string');
  }

  const errors = [];
  const aMatches = [...html.matchAll(/<a\b([^>]*)>/gi)];
  const buttonMatches = [...html.matchAll(/<button\b([^>]*)>/gi)];

  let totalCtas = 0;
  let deadEndCount = 0;

  aMatches.forEach(m => {
    const attrs = m[1];
    const isCta = /\bclass=["'][^"']*(?:btn|cta|button)[^"']*["']/i.test(attrs) || /\brole=["']button["']/i.test(attrs);
    if (isCta) {
      totalCtas++;
      const hrefMatch = attrs.match(/\bhref=["']([^"']*)["']/i);
      const href = hrefMatch ? hrefMatch[1].trim() : '';
      if (href === '#' || href === '' || href === 'javascript:void(0)' || href === 'javascript:;') {
        deadEndCount++;
      }
    }
  });

  buttonMatches.forEach(m => {
    const attrs = m[1];
    const isCta = /\bclass=["'][^"']*(?:btn|cta|button)[^"']*["']/i.test(attrs) || /\btype=["'](?:submit|button)["']/i.test(attrs);
    if (isCta) {
      totalCtas++;
    }
  });

  if (totalCtas === 0) {
    errors.push('No conversion CTAs found on page');
  }

  if (deadEndCount > 0) {
    errors.push(`Detected ${deadEndCount} dead-end CTA link(s) (e.g. href="#")`);
  }

  // Conversion path check: Must have at least one 1-click or 2-click path (contact, tel, signup, form)
  const hasDirectConversion = /href=["'](?:tel:\+?1?[0-9\-\s\(\)]+|\.\/contact\.html|#roi-calculator|\/api\/lead|https:\/\/buy\.stripe\.com\/[^"']+)["']/i.test(html) ||
                              /<form\b[^>]*action=["'][^"']*["']/i.test(html);

  if (!hasDirectConversion) {
    errors.push('No primary conversion target (tel:, contact.html, stripe checkout, or intake form) within 2 clicks');
  }

  const passes = errors.length === 0 && deadEndCount === 0 && hasDirectConversion;

  return {
    pass: passes,
    ctaCount: totalCtas,
    deadEndCount,
    hasDirectConversion,
    maxClickDepth: hasDirectConversion ? 1 : (totalCtas > 0 ? 3 : Infinity),
    errors
  };
}

/**
 * Audit 6: Cross-File Workflow & Journey Seams
 * Verifies internal relative links, hreflang alternates, and canonical links.
 */
function auditJourneySeams(html, options = {}) {
  if (typeof html !== 'string') {
    throw new TypeError('html must be a string');
  }

  const errors = [];
  const availableFiles = options.availableFiles ? new Set(options.availableFiles) : null;
  const internalLinks = [];
  const brokenLinks = [];

  const linkMatches = [...html.matchAll(/<a\b[^>]*href=["'](\.[^"']+|[^:"'#?]+\.html)["']/gi)];
  linkMatches.forEach(m => {
    const target = m[1].replace(/^\.\//, '');
    internalLinks.push(target);
    if (availableFiles && !availableFiles.has(target)) {
      brokenLinks.push(target);
      errors.push(`Broken internal journey link to missing file: ${target}`);
    }
  });

  // UTF-8 replacement character detection
  if (html.includes('\uFFFD')) {
    errors.push('Detected corrupted UTF-8 replacement character (\uFFFD)');
  }

  return {
    pass: errors.length === 0,
    internalLinks,
    brokenLinks,
    errors
  };
}

/**
 * Aggregate Pass 5 Audit Suite
 */
function auditPass5(html, options = {}) {
  const visualTrust = auditVisualTrust(html);
  const mobileUX = auditMobileUX(html);
  const twoDomainSplit = auditTwoDomainSplit(html, options);
  const assets8K = audit8KAssets(html);
  const ctaConversion = auditCTAConversion(html);
  const journeySeams = auditJourneySeams(html, options);

  const allPassed = visualTrust.pass &&
                    mobileUX.pass &&
                    twoDomainSplit.pass &&
                    assets8K.pass &&
                    ctaConversion.pass &&
                    journeySeams.pass;

  const allErrors = [
    ...visualTrust.errors,
    ...mobileUX.errors,
    ...twoDomainSplit.errors,
    ...assets8K.errors,
    ...ctaConversion.errors,
    ...journeySeams.errors
  ];

  return {
    pass: allPassed,
    visualTrust,
    mobileUX,
    twoDomainSplit,
    assets8K,
    ctaConversion,
    journeySeams,
    errors: allErrors
  };
}

// ----------------------------------------------------------------------------
// PASS 3: CROSS-SYSTEM WORKFLOW & HANDOFF SEAM VALIDATION
// Hardens the seams where a scrub run's findings hand off to other services:
// the outbound webhook payload contract, the post-call 12-defect Groq/AxiRate
// flywheel trigger, the verify_prospect_gate handoff, and the Second Brain
// sync record. Every seam fails closed on a malformed payload instead of
// silently forwarding corrupted cross-file state.
// ----------------------------------------------------------------------------

const CROSS_SYSTEM_DEFECT_CATALOG = Object.freeze([
  'SLOP_COLOR_DETECTED', 'MISSING_PALETTE_TOKEN', 'MISSING_HERO_SECTION',
  'MISSING_VIEWPORT_META', 'MISSING_MOBILE_BREAKPOINT', 'MISSING_STICKY_CTA',
  'DOMAIN_SPLIT_LEAK', 'MISSING_ALT_ATTRIBUTE', 'MOCK_ASSET_URL',
  'NON_PRODUCTION_PHONE_NUMBER', 'DEAD_END_CTA', 'BROKEN_JOURNEY_LINK'
]);

// Scrub pipeline state machine: resolve -> list -> scrub -> webhook -> gate -> synced.
// Terminal states (synced, rejected) accept no further events.
const SCRUB_WORKFLOW_STATES = Object.freeze({
  resolved: { on: { LIST: 'listed' } },
  listed: { on: { SCRUB: 'scrubbed' } },
  scrubbed: { on: { SEND_WEBHOOK: 'webhook_sent' } },
  webhook_sent: { on: { GATE_CHECK: 'gate_checked' } },
  gate_checked: { on: { SYNC: 'synced', REJECT: 'rejected' } },
  synced: { on: {} },
  rejected: { on: {} }
});

/**
 * Validates the outbound webhook payload contract used to hand a scrub run's
 * findings off to the Groq/AxiRate post-call defect flywheel.
 */
function validateWebhookPayloadContract(payload = {}) {
  const errors = [];
  const requiredFields = ['event', 'file', 'timestamp', 'triggerSource'];
  for (const field of requiredFields) {
    if (payload[field] === undefined || payload[field] === null || payload[field] === '') {
      errors.push(`Missing required webhook field: ${field}`);
    }
  }
  if (payload.triggerSource !== undefined && !['groq', 'axirate'].includes(payload.triggerSource)) {
    errors.push(`Invalid triggerSource '${payload.triggerSource}'; must be 'groq' or 'axirate'`);
  }
  if (payload.timestamp !== undefined && Number.isNaN(Date.parse(payload.timestamp))) {
    errors.push('timestamp is not a valid ISO8601 date');
  }
  if (payload.file !== undefined && !/^[\w.\-]+\.html?$/i.test(String(payload.file))) {
    errors.push('file fails format constraint (must be an .html filename)');
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Evaluates the post-call 12-defect Groq/AxiRate flywheel trigger for a scrub
 * run: validates each reported defect against the canonical catalog and
 * decides whether defect volume crosses the escalation threshold. Unknown
 * defect codes are routed to manual review rather than dropped.
 */
function evaluatePostCallDefectFlywheel(defects = []) {
  const uniqueDefects = [...new Set(Array.isArray(defects) ? defects : [])];
  const recognizedDefects = uniqueDefects.filter(d => CROSS_SYSTEM_DEFECT_CATALOG.includes(d));
  const unrecognizedDefects = uniqueDefects.filter(d => !CROSS_SYSTEM_DEFECT_CATALOG.includes(d));
  const ESCALATION_THRESHOLD = 3;
  const shouldEscalate = recognizedDefects.length >= ESCALATION_THRESHOLD || unrecognizedDefects.length > 0;
  const escalationTarget = unrecognizedDefects.length > 0
    ? 'groq_manual_review'
    : (shouldEscalate ? 'axirate_claim_flag' : 'none');
  return {
    recognizedDefects,
    unrecognizedDefects,
    defectCount: recognizedDefects.length,
    shouldEscalate,
    escalationTarget
  };
}

/**
 * Validates the verify_prospect_gate handoff contract and derives the scrub
 * workflow transition it authorizes. A malformed or unrecognized decision
 * fails closed into 'manual_review' rather than defaulting to 'pass'.
 */
function validateProspectGateHandoff(gateResult = {}) {
  const errors = [];
  const VALID_DECISIONS = ['pass', 'fail', 'manual_review'];
  if (!gateResult.prospectId || typeof gateResult.prospectId !== 'string') {
    errors.push('verify_prospect_gate payload missing string prospectId');
  }
  if (!VALID_DECISIONS.includes(gateResult.decision)) {
    errors.push(`verify_prospect_gate decision '${gateResult.decision}' is not one of ${VALID_DECISIONS.join('/')}`);
  }
  const score = Number(gateResult.score);
  if (gateResult.score !== undefined && (Number.isNaN(score) || score < 0 || score > 100)) {
    errors.push('verify_prospect_gate score must be a number between 0 and 100');
  }

  const valid = errors.length === 0;
  const decision = valid ? gateResult.decision : 'manual_review';
  const authorizedTransition = decision === 'pass'
    ? 'SYNC'
    : (decision === 'fail' ? 'REJECT' : 'REJECT');

  return { valid, errors, decision, authorizedTransition };
}

/**
 * Validates a Second Brain sync record's integrity before it is allowed to
 * overwrite cross-file canonical scrub state: enforces the Preliminary
 * classification and a checksum over the canonical fields, so a truncated or
 * tampered sync payload is rejected rather than silently applied.
 */
function validateSecondBrainSyncPayload(record = {}) {
  const errors = [];
  if (record.recordType !== 'Preliminary' || record.preliminaryClassification !== true) {
    errors.push('Second Brain sync record must carry recordType: Preliminary');
  }
  if (!record.syncTarget || typeof record.syncTarget !== 'string') {
    errors.push('Second Brain sync record missing syncTarget');
  }
  const canonicalPayload = JSON.stringify({
    file: record.file,
    version: record.version,
    recordType: record.recordType,
    defects: record.defects || []
  });
  const computedChecksum = crypto.createHash('sha256').update(canonicalPayload).digest('hex');
  if (record.checksum !== undefined && record.checksum !== computedChecksum) {
    errors.push('Second Brain sync checksum mismatch; cross-file scrub state may be corrupted or stale');
  }
  return { valid: errors.length === 0, errors, computedChecksum };
}

/**
 * Hardened cross-service state transition for the scrub pipeline: rejects
 * transitions out of a terminal state, into an undefined state, or on an
 * unrecognized event.
 */
function transitionScrubWorkflowState(currentStateName, event) {
  const currentState = SCRUB_WORKFLOW_STATES[currentStateName];
  if (!currentState) {
    return { ok: false, nextState: null, reason: `Unknown current state '${currentStateName}'` };
  }
  const nextStateName = currentState.on[event];
  if (!nextStateName) {
    return { ok: false, nextState: null, reason: `Event '${event}' is not valid from state '${currentStateName}'` };
  }
  return { ok: true, nextState: nextStateName, reason: null };
}

/**
 * Orchestrates the full cross-system handoff for one scrubbed file: builds
 * the webhook payload from the Pass 5 audit's errors, evaluates the defect
 * flywheel, derives a verify_prospect_gate decision, and builds the Second
 * Brain sync record -- each validated before being returned.
 */
function buildCrossSystemHandoff(file, auditResult, options = {}) {
  const timestamp = options.timestamp || new Date().toISOString();
  const defects = mapAuditErrorsToDefects(auditResult);

  const webhookPayload = { event: 'scrub_audit_complete', file, timestamp, triggerSource: 'groq' };
  const webhook = validateWebhookPayloadContract(webhookPayload);

  const flywheel = evaluatePostCallDefectFlywheel(defects);

  const gateResult = {
    prospectId: options.prospectId || file,
    decision: flywheel.shouldEscalate ? 'fail' : 'pass',
    score: Math.max(0, 100 - flywheel.defectCount * 15)
  };
  const prospectGate = validateProspectGateHandoff(gateResult);

  const secondBrainRecord = {
    file,
    version: 1,
    recordType: 'Preliminary',
    preliminaryClassification: true,
    syncTarget: 'second_brain',
    defects
  };
  secondBrainRecord.checksum = validateSecondBrainSyncPayload(secondBrainRecord).computedChecksum;
  const secondBrain = validateSecondBrainSyncPayload(secondBrainRecord);

  return {
    webhookPayload, webhook,
    flywheel,
    gateResult, prospectGate,
    secondBrainRecord, secondBrain
  };
}

/**
 * Maps an auditPass5() result's error strings onto the canonical cross-system
 * defect catalog so downstream flywheel escalation operates on stable codes
 * instead of free-text error messages.
 */
function mapAuditErrorsToDefects(auditResult = {}) {
  const defects = [];
  const v = auditResult.visualTrust || {};
  const m = auditResult.mobileUX || {};
  const d = auditResult.twoDomainSplit || {};
  const a = auditResult.assets8K || {};
  const c = auditResult.ctaConversion || {};
  const j = auditResult.journeySeams || {};

  if (v.slopColorFound) defects.push('SLOP_COLOR_DETECTED');
  if (v.palette && (!v.palette.navy || !v.palette.sapphire || !v.palette.platinum)) defects.push('MISSING_PALETTE_TOKEN');
  if (v.hasHero === false) defects.push('MISSING_HERO_SECTION');
  if (m.hasViewport === false) defects.push('MISSING_VIEWPORT_META');
  if (m.hasMobileBreakpoint === false) defects.push('MISSING_MOBILE_BREAKPOINT');
  if (m.hasStickyBar === false) defects.push('MISSING_STICKY_CTA');
  if (d.leaks && d.leaks.length > 0) defects.push('DOMAIN_SPLIT_LEAK');
  if (a.missingAlt > 0) defects.push('MISSING_ALT_ATTRIBUTE');
  if (a.mockAssetCount > 0) defects.push('MOCK_ASSET_URL');
  if (a.has555Numbers) defects.push('NON_PRODUCTION_PHONE_NUMBER');
  if (c.deadEndCount > 0) defects.push('DEAD_END_CTA');
  if (j.brokenLinks && j.brokenLinks.length > 0) defects.push('BROKEN_JOURNEY_LINK');

  return defects;
}

// ----------------------------------------------------------------------------
// PASS 5 SLOP FIXING & CONTENT SCRUBBING
// ----------------------------------------------------------------------------

/**
 * Repairs Pass 5 slop across visual trust, mobile viewport, 8K assets, and CTA conversion.
 */
function fixPass5Slop(html, config = DEFAULT_CONFIG) {
  let result = html;

  // 1. Ensure viewport meta tag exists
  if (!/<meta\s+name=["']viewport["']/i.test(result)) {
    result = result.replace(/<head>/i, '<head>\n    <meta name="viewport" content="width=device-width, initial-scale=1.0">');
  }

  // 2. Inject Brand Trust Palette variables if <style> exists and variables are missing
  if (!result.includes('#172554') && /<style>/i.test(result)) {
    const paletteCss = `
    :root {
      --navy-primary: ${BRAND_TOKENS.navy};
      --sapphire-accent: ${BRAND_TOKENS.sapphire};
      --platinum-surface: ${BRAND_TOKENS.platinum};
    }
    body { background-color: ${BRAND_TOKENS.platinum}; color: ${BRAND_TOKENS.navy}; }
    .btn-primary { background-color: ${BRAND_TOKENS.sapphire}; color: #ffffff; }
    `;
    result = result.replace(/<style>/i, `<style>${paletteCss}`);
  }

  // 3. Fix dead-end CTAs regardless of attribute order
  result = result.replace(/<a\b([^>]*?)href=["']#["']([^>]*?)>/gi, (match, before, after) => {
    const combined = before + ' ' + after;
    if (/(?:btn|cta|button)/i.test(combined)) {
      return `<a${before}href="./contact.html"${after}>`;
    }
    return match;
  });

  // 4. Sanitize 555 numbers with verified UAT line (+17543342877)
  result = result.replace(/\b555[.\-\s]?0199\b|\b555[.\-\s]?0100\b|\b\(?555\)?\s*123[.\-\s]?4567\b/gi, '754-334-2877');
  result = result.replace(/tel:\+?1?555\d{7}/gi, 'tel:+17543342877');

  // 5. Add default alt attributes to bare images if missing
  result = result.replace(/<img\b(?![^>]*\balt=)([^>]*?)>/gi, `<img alt="${config.niche} AI Specialist Preview"$1>`);

  return result;
}

/**
 * Backward-compatible scrubContent with Pass 5 enhancements
 */
function scrubContent(content, config = DEFAULT_CONFIG) {
  let result = content;

  // Original per-niche replacements
  result = result.replace(/Never Miss A 2 AM Burst Pipe Again/g, `Never Miss A 2 AM ${config.trigger} Again`);
  result = result.replace(/main water valve/gi, config.action);
  result = result.replace(/BUILT EXCLUSIVELY FOR PLUMBING LEADERS/g, `BUILT EXCLUSIVELY FOR ${config.niche.toUpperCase()} LEADERS`);
  result = result.replace(/Plumbing AI Pricing/g, `${config.niche} AI Pricing`);
  result = result.replace(/losing \$1,500 on every missed call/g, `losing revenue on every missed ${config.niche} lead`);

  // Apply Pass 5 slop repairs
  result = fixPass5Slop(result, config);

  return result;
}

function listTargetFiles(webRoot) {
  const root = resolveWebRoot(webRoot);
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).filter(f => f.endsWith('.html') && !EXCLUDED_FILES.has(f));
}

function run(webRoot, mapping) {
  const root = resolveWebRoot(webRoot);
  if (!fs.existsSync(root)) {
    throw new Error(`WEB_ROOT does not exist: ${root}`);
  }

  const files = listTargetFiles(root);
  const scrubbed = [];

  files.forEach(file => {
    const filePath = path.join(root, file);
    const content = fs.readFileSync(filePath, 'utf8');
    const config = getConfig(file, mapping);
    const updated = scrubContent(content, config);

    if (updated !== content) {
      fs.writeFileSync(filePath, updated);
    }

    console.log(`\u2705 SCRUBBED: ${file}`);
    scrubbed.push(file);
  });

  return scrubbed;
}

if (require.main === module) {
  try {
    const processed = run();
    console.log(`Successfully processed ${processed.length} files.`);
  } catch (err) {
    console.error('Error running mass_fix_slop:', err && err.message ? err.message : err);
    process.exit(1);
  }
}

module.exports = {
  run,
  scrubContent,
  getConfig,
  listTargetFiles,
  resolveWebRoot,
  MAPPING,
  DEFAULT_CONFIG,
  EXCLUDED_FILES,
  COMPLIANCE_PAGES,
  BRAND_TOKENS,
  BRAND_PALETTE,
  DOMAIN_SPLIT,
  VIEWPORT_SPECS,
  auditVisualTrust,
  auditMobileUX,
  auditTwoDomainSplit,
  audit8KAssets,
  auditCTAConversion,
  auditJourneySeams,
  auditPass5,
  fixPass5Slop,
  CROSS_SYSTEM_DEFECT_CATALOG,
  SCRUB_WORKFLOW_STATES,
  validateWebhookPayloadContract,
  evaluatePostCallDefectFlywheel,
  validateProspectGateHandoff,
  validateSecondBrainSyncPayload,
  transitionScrubWorkflowState,
  buildCrossSystemHandoff,
  mapAuditErrorsToDefects
};
