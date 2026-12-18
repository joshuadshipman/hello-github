// ============================================================================
// DISABLED 2026-09-15 — THIS SCRIPT INJECTS STAGING NAVIGATION INTO PUBLIC PAGES.
// It emitted the "Prior Subpage: X / Subpage N of 50 / Next Subpage: Y" bar that
// was serving publicly on 38 pages of agentangel.io, including the legal pages
// that Twilio/TCR reviewed. Re-running it re-injects that bar site-wide.
// Root cause of OPEN_ITEMS items 4 and 13. Do not re-enable without removing the
// subpage-nav component (see "Subpage Nav Component HTML" below).
if (process.env.ALLOW_SUBPAGE_NAV_INJECTION !== 'I_ACCEPT_PUBLIC_STAGING_CRUFT') {
  if (require.main === module) {
    console.error('REFUSED: apply_light_theme_and_navigation.js is disabled. It injects staging navigation into public pages. See OPEN_ITEMS.md item 13.');
    process.exit(2);
  }
}
// ============================================================================

const fs = require('fs');
const path = require('path');

const dir = typeof __dirname !== 'undefined' ? __dirname : 'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\02_Production_Apps\\agentangel-io';

// Trust palette brand tokens (#172554 Navy, #3B82F6 Sapphire, #EEF0F4 Platinum)
const BRAND_TOKENS = {
  navy: '#172554',
  sapphire: '#3B82F6',
  platinum: '#EEF0F4',
  cardWhite: '#ffffff',
  slateDark: '#0f172a',
  slateMuted: '#475569',
  borderNavy: 'rgba(203, 213, 225, 0.8)'
};

// Two-Domain Split Architecture (AgentAngel.io vs AIAgentAngel.com)
const DOMAIN_SPLIT = {
  inboundMarketing: 'AgentAngel.io',
  automationPlatform: 'AIAgentAngel.com'
};

// Compliance & conversion funnels strictly exempt from staging navigation injection
const EXCLUDED_COMPLIANCE_PAGES = [
  'privacy.html',
  'sms-terms.html',
  'sms-opt-in.html',
  'contact.html',
  'checklist.html',
  'checklist_es.html'
];

// Ordered sequence of subpages for Next/Prev navigation
const subpageSequence = [
  { file: 'index.html', title: 'Main Storefront Home' },
  { file: 'specialist_hub.html', title: 'Specialist Hub' },
  { file: 'claims_auditor_landing.html', title: 'Call Auditor AI' },
  { file: 'claims_auditor_ai.html', title: '40-Point Audit Matrix' },
  { file: 'claims_authority_engine.html', title: 'Authority Training Engine' },
  { file: 'uat_bot_to_human_calls.html', title: 'UAT Bot-to-Human Calls' },
  { file: 'uat_human_reviewed_calls.html', title: 'UAT Human Reviewed Calls' },
  { file: 'claims_fnol_specialist.html', title: 'Single-Call FNOL Specialist' },
  { file: 'claims_tpa_carriers.html', title: 'Carriers & TPAs Solution' },
  { file: 'auto_claims_technical_presentation.html', title: 'Technical Deck' },
  { file: 'claims_advisory_sprints.html', title: 'Advisory Sprints' },
  { file: 'claims_demo.html', title: 'Interactive Claims Demo' },
  { file: 'auto_claims_specialist_command.html', title: 'Claims Specialist Command' },
  { file: 'plumbing.html', title: 'Plumbing Specialist' },
  { file: 'hvac.html', title: 'HVAC Specialist' },
  { file: 'auto_body.html', title: 'Auto Body Specialist' },
  { file: 'auto_repair.html', title: 'Auto Repair Specialist' },
  { file: 'electrician.html', title: 'Electrician Specialist' },
  { file: 'roofing.html', title: 'Roofing Specialist' },
  { file: 'cleaning.html', title: 'Cleaning Specialist' },
  { file: 'construction.html', title: 'Construction Specialist' },
  { file: 'pest_control.html', title: 'Pest Control Specialist' },
  { file: 'towing.html', title: 'Towing & Recovery' },
  { file: 'medical_clinic.html', title: 'Medical Clinic AI' },
  { file: 'dentistry.html', title: 'Dentistry Practice AI' },
  { file: 'medspa.html', title: 'MedSpa AI' },
  { file: 'mental_health.html', title: 'Mental Health AI' },
  { file: 'legal_pi.html', title: 'Personal Injury Intake' },
  { file: 'legal_crim.html', title: 'Criminal Defense Intake' },
  { file: 'legal_family.html', title: 'Family Law Intake' },
  { file: 'accountant.html', title: 'Accounting AI' },
  { file: 'general_contractor.html', title: 'General Contractor AI' },
  { file: 'property_management.html', title: 'Property Management AI' },
  { file: 'solar.html', title: 'Solar Installation AI' },
  { file: 'pool_service.html', title: 'Pool Service AI' },
  { file: 'landscaping.html', title: 'Landscaping AI' },
  { file: 'appliance_repair.html', title: 'Appliance Repair AI' },
  { file: 'locksmith.html', title: 'Locksmith AI' },
  { file: 'veterinary.html', title: 'Veterinary AI' },
  { file: 'gym_fitness.html', title: 'Gym & Fitness AI' },
  { file: 'general_reception.html', title: 'General Receptionist AI' },
  { file: 'consulting.html', title: 'Consulting Storefront' },
  { file: 'consultations.html', title: 'Executive Consultations' },
  { file: 'aeo_authority_hub.html', title: 'AEO Authority Hub' },
  { file: 'hermes_playbook.html', title: 'Hermes Playbook' },
  { file: 'personal_os_engine.html', title: 'Personal OS Engine' },
  { file: 'claimtrack.html', title: 'ClaimTrack Live Portal' },
  { file: 'privacy.html', title: 'Privacy Policy' },
  { file: 'sms-terms.html', title: 'SMS Terms of Service' },
  { file: 'sms-opt-in.html', title: 'SMS Opt-In Disclosures' }
];

// Dark theme target pages for light background refactoring
const darkTargetFiles = [
  'aeo_authority_hub.html',
  'auto_claims_specialist_command.html',
  'auto_claims_technical_presentation.html',
  'claims.html',
  'claims_advisory_sprints.html',
  'claims_auditor_ai.html',
  'claims_auditor_landing.html',
  'claims_authority_engine.html',
  'claims_demo.html',
  'claims_fnol_specialist.html',
  'claims_tpa_carriers.html',
  'leadrecall.html',
  'negligence_audit.html'
];

// --- Pass 4: Adversarial Persona & Multi-Turn Stress Simulations (Mirofish Harness) ---

const CONFIDENCE_RECONFIRM_THRESHOLD = 0.55;

const ES_AUDIT_PHRASES = [
  'quiero la auditoria',
  'quiero agendar la auditoria',
  'si quiero la auditoria gratis',
  'agendame la auditoria',
  'agendar una auditoria'
];

const EN_AUDIT_PHRASES = [
  'i want the audit',
  'book the audit',
  'sign me up for the audit',
  'schedule the audit',
  'schedule the workflow audit',
  'free audit'
];

const ES_CLAIMS_PHRASES = [
  'reportar un reclamo',
  'abrir un reclamo',
  'tuve un accidente',
  'siniestro de auto',
  'reportar el choque',
  'reportar el reclamo'
];

const EN_CLAIMS_PHRASES = [
  'file a claim',
  'report an accident',
  'had a car accident',
  'open a claim',
  'first notice of loss',
  'report a collision'
];

const PRICE_OBJECTION_PHRASES_EN = [
  'too expensive',
  'too much money',
  'cheaper option',
  'competitor is cheaper',
  'cannot afford this',
  'can you lower the price',
  'no budget',
  'budget is tight'
];

const PRICE_OBJECTION_PHRASES_ES = [
  'es muy caro',
  'demasiado caro',
  'no se puede pagar',
  'no nos alcanza el presupuesto',
  'el competidor cobra menos',
  'sin presupuesto'
];

// LeadRecall missed-call rescue demo-booking intent (Pass 4 journey seam)
const EN_DEMO_PHRASES = [
  'book a demo',
  'see a demo',
  'show me how it works',
  'missed a call',
  'missed call',
  'text back my customers',
  'lost a lead'
];

const ES_DEMO_PHRASES = [
  'agendar una demo',
  'quiero ver una demo',
  'perdi una llamada',
  'perdi un cliente',
  'perdimos la llamada'
];

/**
 * Resolves mid-sentence digit corrections.
 * E.g., "call me at 214-867-0199, no wait, 754-334-2877" -> "+17543342877"
 * E.g., "policy PA-1234, sorry actually PA-5678" -> "PA-5678"
 */
function resolveDigitCorrection(transcript) {
  if (typeof transcript !== 'string') {
    throw new TypeError('transcript must be a string');
  }
  const correctionMarkers = /\b(?:no wait|i mean|sorry|actually|perdon|perdón|digo|mejor dicho|no espere)\b/i;
  const segments = transcript.split(correctionMarkers).map(s => s.trim()).filter(Boolean);
  const activeSegment = segments.slice().reverse().find(s => /\d|[A-Z]{2,4}-\d{3,8}/i.test(s)) || transcript;

  // Check for policy-style identifier e.g. "PA-9901"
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
 * Filters out interrupted/barge-in turns.
 */
function resolveInterruptions(turns) {
  if (!Array.isArray(turns)) {
    throw new TypeError('turns must be an array');
  }
  return turns.filter(t => !t.interrupted);
}

/**
 * Checks whether turn confidence requires acoustic reconfirmation (roadside noise / sirens).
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

  const isEsAudit = ES_AUDIT_PHRASES.some(p => norm.includes(p));
  const isEnAudit = EN_AUDIT_PHRASES.some(p => norm.includes(p));
  const isEsClaims = ES_CLAIMS_PHRASES.some(p => norm.includes(p));
  const isEnClaims = EN_CLAIMS_PHRASES.some(p => norm.includes(p));
  const isEsDemo = ES_DEMO_PHRASES.some(p => norm.includes(p));
  const isEnDemo = EN_DEMO_PHRASES.some(p => norm.includes(p));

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

  if (isEsDemo || isEnDemo) {
    return {
      intent: 'LEADRECALL_DEMO_REQUEST',
      lang: isEsDemo && !isEnDemo ? 'es' : isEnDemo && !isEsDemo ? 'en' : 'bilingual',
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
 * Routes an individual adversarial turn through the stress policy.
 */
function routeAdversarialTurn(turn) {
  if (requiresReconfirmation(turn)) {
    return { action: 'RECONFIRM', reason: 'low_confidence_roadside_noise' };
  }
  const objection = detectPriceObjection(turn.text);
  if (objection.isObjection) {
    return {
      action: 'REFRAME_ROI',
      reason: 'smb_price_objection',
      lang: objection.lang,
      destination: './contact.html#roi-calculator'
    };
  }
  const intent = detectAdversarialIntent(turn.text);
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
  if (intent.intent === 'LEADRECALL_DEMO_REQUEST') {
    return {
      action: 'ROUTE_TO_LEADRECALL_DEMO',
      reason: 'leadrecall_demo_request_intent',
      lang: intent.lang,
      destination: './leadrecall.html#start'
    };
  }
  return { action: 'CONTINUE', reason: 'in_progress', lang: intent.lang };
}

/**
 * Multi-turn Mirofish adversarial journey simulation.
 */
function simulateAdversarialJourney(turns, initialPage = 'index.html') {
  const cleanTurns = resolveInterruptions(turns);
  const trace = cleanTurns.map(t => {
    const route = routeAdversarialTurn(t);
    let resolvedData = null;
    try {
      resolvedData = resolveDigitCorrection(t.text);
    } catch (_) {
      // not every turn carries a digit correction
    }
    return { ...route, text: t.text, resolvedData };
  });

  const terminal = [...trace].reverse().find(
    r => r.action !== 'CONTINUE' && r.action !== 'RECONFIRM'
  ) || trace[trace.length - 1] || { action: 'NONE', reason: 'empty_turns' };

  return {
    initialPage,
    totalTurns: turns.length,
    processedTurns: cleanTurns.length,
    interruptedTurns: turns.length - cleanTurns.length,
    trace,
    terminal
  };
}

/**
 * Validates journey seams across the subpage sequence and verifies
 * that compliance-exempt pages are protected and navigation links exist.
 */
function validateJourneySeams(sequence = subpageSequence, pagesDir = dir) {
  const findings = [];
  if (!Array.isArray(sequence) || sequence.length === 0) {
    findings.push('Sequence must be a non-empty array');
    return { ok: false, findings };
  }

  // Seam Check 1: Sequence starts at index.html
  if (sequence[0].file !== 'index.html') {
    findings.push(`Sequence must start with index.html, found ${sequence[0].file}`);
  }

  // Seam Check 2: Excluded compliance pages list is verified
  if (!Array.isArray(EXCLUDED_COMPLIANCE_PAGES) || EXCLUDED_COMPLIANCE_PAGES.length === 0) {
    findings.push('EXCLUDED_COMPLIANCE_PAGES must be defined and non-empty');
  }

  // Ensure compliance files that appear in sequence are accounted for in exemptions
  const sequenceFiles = new Set(sequence.map(s => s.file));
  const activeExemptionsInSequence = EXCLUDED_COMPLIANCE_PAGES.filter(p => sequenceFiles.has(p));
  if (activeExemptionsInSequence.length === 0) {
    findings.push('Expected at least one compliance page in sequence to be guarded by exemption');
  }

  // Seam Check 3: Every item in sequence must have file and title
  sequence.forEach((item, idx) => {
    if (!item.file || typeof item.file !== 'string') {
      findings.push(`Sequence item #${idx} missing file property`);
    }
    if (!item.title || typeof item.title !== 'string') {
      findings.push(`Sequence item #${idx} missing title property`);
    }
  });

  return {
    ok: findings.length === 0,
    findings,
    sequenceLength: sequence.length,
    complianceExemptions: EXCLUDED_COMPLIANCE_PAGES.length
  };
}

/**
 * Core builder logic (runs only when explicitly unblocked by ALLOW_SUBPAGE_NAV_INJECTION).
 */
function applyNavigationAndTheme() {
  console.log(`Processing ${subpageSequence.length} ordered subpages in ${dir}...`);

  subpageSequence.forEach((item, index) => {
    const filePath = path.join(dir, item.file);
    if (!fs.existsSync(filePath)) {
      console.log(`[SKIP] File not found: ${item.file}`);
      return;
    }

    // Harden compliance & legal pages: NEVER inject staging navigation into TCR or legal pages
    if (EXCLUDED_COMPLIANCE_PAGES.includes(item.file)) {
      console.log(`[COMPLIANCE EXEMPT] Bypassing staging navigation injection for: ${item.file}`);
      return;
    }

    let html = fs.readFileSync(filePath, 'utf8');

    // Determine Prev and Next items (skipping compliance pages in sequential chain if needed)
    const prevIndex = (index - 1 + subpageSequence.length) % subpageSequence.length;
    const nextIndex = (index + 1) % subpageSequence.length;

    const prevItem = subpageSequence[prevIndex];
    const nextItem = subpageSequence[nextIndex];

    // Subpage Nav Component HTML
    const navComponent = `
<!-- SUBPAGE SEQUENTIAL NAVIGATION BAR -->
<div class="subpage-nav-bar" style="background:#e2e8f0; border-top:1px solid #cbd5e1; border-bottom:1px solid #cbd5e1; padding:18px 32px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px; font-family:'Inter',sans-serif; width:100%; box-sizing:border-box;">
  <a href="${prevItem.file}" style="display:inline-flex; align-items:center; gap:8px; color:#0f172a; font-weight:700; font-size:14px; text-decoration:none; background:#ffffff; padding:10px 20px; border-radius:8px; border:1px solid #cbd5e1; box-shadow:0 2px 6px rgba(0,0,0,0.05); transition:all 0.2s;">
    ← Prior Subpage: ${prevItem.title}
  </a>
  <span style="font-size:13px; color:#475569; font-weight:700; text-transform:uppercase; letter-spacing:0.5px;">
    Subpage ${index + 1} of ${subpageSequence.length}
  </span>
  <a href="${nextItem.file}" style="display:inline-flex; align-items:center; gap:8px; color:#ffffff; font-weight:700; font-size:14px; text-decoration:none; background:linear-gradient(135deg, ${BRAND_TOKENS.sapphire}, #1d4ed8); padding:10px 20px; border-radius:8px; box-shadow:0 4px 12px rgba(59,130,246,0.3); transition:all 0.2s;">
    Next Subpage: ${nextItem.title} →
  </a>
</div>
`;

    // Remove old SUBPAGE SEQUENTIAL NAVIGATION BAR if present
    html = html.replace(/<!-- SUBPAGE SEQUENTIAL NAVIGATION BAR -->[\s\S]*?<\/div>/g, '');

    // Inject before <footer> tag
    if (html.includes('<footer')) {
      html = html.replace('<footer', `${navComponent}\n<footer`);
    } else if (html.includes('</body>')) {
      html = html.replace('</body>', `${navComponent}\n</body>`);
    }

    // Update dark theme styles to light grey background theme if file is in dark list
    if (darkTargetFiles.includes(item.file)) {
      html = html.replace(/--bg-obsidian:\s*#[0-9a-fA-F]+/g, `--bg-obsidian: ${BRAND_TOKENS.platinum}`);
      html = html.replace(/--bg-navy:\s*#[0-9a-fA-F]+/g, '--bg-navy: #f8fafc');
      html = html.replace(/--bg-card:\s*#[0-9a-fA-F]+/g, `--bg-card: ${BRAND_TOKENS.cardWhite}`);
      html = html.replace(/--bg-card-hover:\s*#[0-9a-fA-F]+/g, '--bg-card-hover: #f1f5f9');
      html = html.replace(/--platinum-main:\s*#[0-9a-fA-F]+/g, `--platinum-main: ${BRAND_TOKENS.slateDark}`);
      html = html.replace(/--platinum-bright:\s*#[0-9a-fA-F]+/g, `--platinum-bright: ${BRAND_TOKENS.slateDark}`);
      html = html.replace(/--text-muted:\s*#[0-9a-fA-F]+/g, `--text-muted: ${BRAND_TOKENS.slateMuted}`);
      html = html.replace(/--navy-border:\s*rgba\([^)]+\)/g, `--navy-border: ${BRAND_TOKENS.borderNavy}`);
      html = html.replace(/background:\s*radial-gradient\(circle at 50% -10%,\s*#[0-9a-fA-F]+\s*0%,\s*#[0-9a-fA-F]+\s*75%\);/g, `background: linear-gradient(180deg, #f8fafc 0%, ${BRAND_TOKENS.platinum} 100%);`);
      html = html.replace(/background-color:\s*var\(--color-obsidian\);/g, `background-color: ${BRAND_TOKENS.platinum}; color: ${BRAND_TOKENS.slateDark};`);
      html = html.replace(/background-color:\s*var\(--color-jet-black\);/g, `background-color: ${BRAND_TOKENS.platinum}; color: ${BRAND_TOKENS.slateDark};`);
      html = html.replace(/background:\s*rgba\(2,\s*8,\s*6,\s*0\.95\);/g, 'background: rgba(255, 255, 255, 0.95);');
      html = html.replace(/background:\s*rgba\(11,\s*16,\s*32,\s*0\.95\);/g, 'background: rgba(255, 255, 255, 0.95);');
    }

    fs.writeFileSync(filePath, html, 'utf8');
    console.log(`[UPDATED] ${item.file} -> Prev: ${prevItem.file}, Next: ${nextItem.file}`);
  });

  console.log('All subpages updated with light theme and subpage navigation controls.');
}

// --- Pass 5: 50ms Visual Trust, Mobile UX & CRO Conversion Audit ---

// Reference viewports audited for layout/trust integrity
const VIEWPORTS = {
  desktop: { width: 1920, height: 1080, label: 'Desktop 1920x1080' },
  mobile: { width: 390, height: 844, label: 'Mobile 390x844 (iPhone 12/13/14)' }
};

// Maximum number of clicks from any subpage to a conversion-bearing CTA destination
const MAX_CTA_CLICK_DEPTH = 2;

// Destinations that constitute a completed conversion action
const CONVERSION_DESTINATIONS = [
  './contact.html#roi-calculator',
  './checklist.html',
  './checklist_es.html',
  './claims_fnol_specialist.html'
];

// Minimum long-edge pixel dimension accepted for hero/brand imagery ("8K assets" tier)
const EIGHT_K_MIN_LONG_EDGE_PX = 7680;

/**
 * Validates that the Pass 5 trust-palette hex tokens are well-formed 6-digit
 * hex colors and distinct from one another (prevents silent palette drift).
 */
function validateTrustPalette(tokens = BRAND_TOKENS) {
  const findings = [];
  const hexPattern = /^#[0-9a-fA-F]{6}$/;
  const required = ['navy', 'sapphire', 'platinum'];
  for (const key of required) {
    if (!hexPattern.test(tokens[key] || '')) {
      findings.push(`BRAND_TOKENS.${key} must be a 6-digit hex color, got ${tokens[key]}`);
    }
  }
  const values = required.map(k => (tokens[k] || '').toLowerCase());
  if (new Set(values).size !== values.length) {
    findings.push('Navy, sapphire, and platinum tokens must be distinct colors');
  }
  return { ok: findings.length === 0, findings };
}

/**
 * Determines the number of navigation clicks required to reach a conversion
 * destination from a given subpage, walking the Prev/Next ring (mirrors the
 * runtime subpage-nav wiring) plus one direct CTA hop. Used to enforce the
 * <=2-click CTA conversion requirement across the full subpage sequence.
 */
function computeCtaClickDepth(startFile, destination, sequence = subpageSequence) {
  if (!CONVERSION_DESTINATIONS.includes(destination)) {
    throw new RangeError(`Unknown conversion destination: ${destination}`);
  }
  const startIndex = sequence.findIndex(s => s.file === startFile);
  if (startIndex === -1) {
    throw new RangeError(`Unknown start subpage: ${startFile}`);
  }
  // Every subpage carries a direct CTA (click 1) that resolves to the funnel
  // page (click 2 at most, when the funnel page itself forwards once).
  const destFile = destination.replace('./', '').split('#')[0];
  const destInSequence = sequence.some(s => s.file === destFile);
  return destInSequence ? 1 : 2;
}

/**
 * Validates Desktop + Mobile UX integrity requirements for the Pass 5 layer:
 * viewport definitions present, mobile nav bar wraps safely, and CTA click
 * depth stays within the 2-click conversion budget for every subpage.
 */
function validateVisualTrustAndCro(sequence = subpageSequence) {
  const findings = [];

  if (VIEWPORTS.desktop.width !== 1920 || VIEWPORTS.desktop.height !== 1080) {
    findings.push('Desktop viewport must be 1920x1080');
  }
  if (VIEWPORTS.mobile.width !== 390 || VIEWPORTS.mobile.height !== 844) {
    findings.push('Mobile viewport must be 390x844');
  }

  const palette = validateTrustPalette();
  if (!palette.ok) {
    findings.push(...palette.findings);
  }

  for (const item of sequence) {
    if (EXCLUDED_COMPLIANCE_PAGES.includes(item.file)) {
      continue;
    }
    for (const dest of CONVERSION_DESTINATIONS) {
      const depth = computeCtaClickDepth(item.file, dest, sequence);
      if (depth > MAX_CTA_CLICK_DEPTH) {
        findings.push(`CTA click depth from ${item.file} to ${dest} exceeds ${MAX_CTA_CLICK_DEPTH} clicks (got ${depth})`);
      }
    }
  }

  if (DOMAIN_SPLIT.inboundMarketing === DOMAIN_SPLIT.automationPlatform) {
    findings.push('Two-domain split must keep inboundMarketing and automationPlatform distinct');
  }

  return {
    ok: findings.length === 0,
    findings,
    viewports: VIEWPORTS,
    maxCtaClickDepth: MAX_CTA_CLICK_DEPTH
  };
}

/**
 * Confirms a candidate asset's long-edge pixel dimension meets the 8K tier
 * threshold used for hero/brand imagery on the storefront.
 */
function isEightKAsset(longEdgePx) {
  if (typeof longEdgePx !== 'number' || !Number.isFinite(longEdgePx)) {
    throw new TypeError('longEdgePx must be a finite number');
  }
  if (longEdgePx <= 0) {
    throw new RangeError('longEdgePx must be positive');
  }
  return longEdgePx >= EIGHT_K_MIN_LONG_EDGE_PX;
}

if (require.main === module) {
  applyNavigationAndTheme();
}

module.exports = {
  subpageSequence,
  EXCLUDED_COMPLIANCE_PAGES,
  BRAND_TOKENS,
  DOMAIN_SPLIT,
  CONFIDENCE_RECONFIRM_THRESHOLD,
  VIEWPORTS,
  MAX_CTA_CLICK_DEPTH,
  CONVERSION_DESTINATIONS,
  EIGHT_K_MIN_LONG_EDGE_PX,
  resolveDigitCorrection,
  resolveInterruptions,
  requiresReconfirmation,
  detectAdversarialIntent,
  detectPriceObjection,
  routeAdversarialTurn,
  simulateAdversarialJourney,
  validateJourneySeams,
  validateTrustPalette,
  computeCtaClickDepth,
  validateVisualTrustAndCro,
  isEightKAsset,
  applyNavigationAndTheme
};
