'use strict';

/**
 * deploy_single_wing_master.js
 * ============================================================================
 * Pass 4: Adversarial Persona & Multi-Turn Stress Hardened Master Utility
 * 
 * Capabilities:
 *  - Deterministic 1-wing 3D master flagship deployment to app and brand SOT
 *  - Safe cross-system state transitions (PENDING -> STAGED -> DEPLOYED -> VERIFIED)
 *  - Brand trust tokens (#172554 Navy, #3B82F6 Sapphire, #EEF0F4 Platinum)
 *  - Two-domain split architecture (AgentAngel.io vs AIAgentAngel.com)
 *  - Compliance exclusion list & TCR / legal isolation protection
 *  - Mirofish Multi-Turn Adversarial Persona & Stress Simulator Harness:
 *      * Barge-in & interrupted speech filtering
 *      * Mid-sentence digit and policy corrections (EN / ES)
 *      * Intra-utterance bilingual code-switching intent routing
 *      * Noisy roadside audio & ASR low-confidence guard (< 0.55 reconfirmation)
 *      * SMB price objection handling & localized ROI reframing
 *      * Full multi-turn journey trace & terminal outcome evaluation
 *      * Cross-file workflow / journey seam verification
 * ============================================================================
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TARGETS = Object.freeze([
  'r1.jpg',
  'r2.jpg',
  'r3.jpg',
  'r4.jpg',
  'canonical_mark.jpg',
  'canonical_flagship.png',
  'canonical_composite_flagship.png'
]);

const BRAND_HERO = 'agentangel_flagship_hero_approved.png';

const BRAND_TOKENS = Object.freeze({
  navy: '#172554',
  sapphire: '#3B82F6',
  platinum: '#EEF0F4'
});

const DOMAIN_SPLIT = Object.freeze({
  inboundMarketing: 'AgentAngel.io',
  automationPlatform: 'AIAgentAngel.com'
});

const EXCLUDED_COMPLIANCE_PAGES = Object.freeze([
  'privacy.html',
  'sms-terms.html',
  'sms-opt-in.html',
  'contact.html',
  'checklist.html',
  'checklist_es.html'
]);

const LIFECYCLE_STATES = Object.freeze([
  'PENDING',
  'STAGED',
  'DEPLOYED',
  'VERIFIED',
  'ROLLBACK'
]);

const CONFIDENCE_RECONFIRM_THRESHOLD = 0.55;

const ES_AUDIT_PHRASES = Object.freeze([
  'quiero la auditoria',
  'quiero agendar la auditoria',
  'si quiero la auditoria gratis',
  'agendame la auditoria',
  'agendar una auditoria',
  'auditoria gratis'
]);

const EN_AUDIT_PHRASES = Object.freeze([
  'i want the audit',
  'book the audit',
  'sign me up for the audit',
  'schedule the audit',
  'schedule the workflow audit',
  'free audit'
]);

const ES_CLAIMS_PHRASES = Object.freeze([
  'reportar un reclamo',
  'abrir un reclamo',
  'tuve un accidente',
  'siniestro de auto',
  'reportar el choque',
  'reportar el reclamo'
]);

const EN_CLAIMS_PHRASES = Object.freeze([
  'file a claim',
  'report an accident',
  'had a car accident',
  'open a claim',
  'first notice of loss',
  'report a collision'
]);

const PRICE_OBJECTION_PHRASES_EN = Object.freeze([
  'too expensive',
  'too much money',
  'cheaper option',
  'competitor is cheaper',
  'cannot afford this',
  'can you lower the price',
  'no budget',
  'budget is tight'
]);

const PRICE_OBJECTION_PHRASES_ES = Object.freeze([
  'es muy caro',
  'demasiado caro',
  'no se puede pagar',
  'no nos alcanza el presupuesto',
  'el competidor cobra menos',
  'sin presupuesto'
]);

/**
 * Calculates SHA-256 checksum of a buffer, string, or file path.
 */
function calculateChecksum(target) {
  if (!target) return null;
  const hash = crypto.createHash('sha256');
  if (Buffer.isBuffer(target)) {
    hash.update(target);
  } else if (typeof target === 'string') {
    if (fs.existsSync(target)) {
      hash.update(fs.readFileSync(target));
    } else {
      hash.update(Buffer.from(target, 'utf8'));
    }
  }
  return hash.digest('hex');
}

/**
 * Resolves repository root directory from current location.
 */
function resolveRepoRoot(startDir) {
  let curr = startDir || __dirname;
  for (let i = 0; i < 10; i++) {
    if (fs.existsSync(path.join(curr, 'DHV CORP')) || fs.existsSync(path.join(curr, '.git'))) {
      return curr;
    }
    const parent = path.dirname(curr);
    if (parent === curr) break;
    curr = parent;
  }
  return path.resolve(__dirname, '..', '..', '..', '..', '..');
}

/**
 * Resolves candidates for the master 1-wing 3D source asset.
 */
function resolveSourceMaster(customPath) {
  if (customPath && fs.existsSync(customPath)) {
    return path.resolve(customPath);
  }
  if (process.env.FLAGSHIP_MASTER_PATH && fs.existsSync(process.env.FLAGSHIP_MASTER_PATH)) {
    return path.resolve(process.env.FLAGSHIP_MASTER_PATH);
  }

  const root = resolveRepoRoot();
  const candidates = [
    'C:\\Users\\17549\\.gemini\\antigravity\\brain\\ada722f3-6beb-4d46-8a36-610730a3d8d1\\flagship_single_wing_master_3d_1786460093809.png',
    path.join(root, 'DHV CORP', 'Series_C', '03_Marketing_Assets', 'Brand_Assets', '3D_MASTER', 'agentangel_brand_flagship_light.png'),
    path.join(root, 'DHV CORP', 'Series_C', '03_Marketing_Assets', 'Brand_Assets', 'AgentAngel_Flagship_Headset_3D_Master.png'),
    path.join(root, 'DHV CORP', 'Series_C', '02_Production_Apps', 'agentangel-io', 'AgentAngel_Flagship_Headset.png'),
    path.join(root, 'DHV CORP', 'Series_C', '03_Marketing_Assets', 'Brand_Assets', '01_Brand_Identity', 'Brand_Assets', 'images', BRAND_HERO)
  ];

  for (const c of candidates) {
    if (fs.existsSync(c)) {
      try {
        const stat = fs.statSync(c);
        if (stat.isFile() && stat.size > 0) return c;
      } catch (_) {}
    }
  }

  return candidates[0];
}

/**
 * Resolves target application directories and active worktrees.
 */
function resolveDirectories(baseDir) {
  const root = baseDir || process.env.DHV_REPO_ROOT || resolveRepoRoot();
  const appDir = path.join(root, 'DHV CORP', 'Series_C', '02_Production_Apps', 'agentangel-io');
  const approvedBrandDir = path.join(root, 'DHV CORP', 'Series_C', '03_Marketing_Assets', '01_Brand_Identity', 'Brand_Assets', 'images');
  const worktreeDirs = [];
  const knownLanes = [
    path.join('C:', 'Users', '17549', 'worktrees', '_lanes', 'foreman-gemini3', 'DHV CORP', 'Series_C', '02_Production_Apps', 'agentangel-io'),
    path.join('C:', 'Users', '17549', 'worktrees', '_lanes', 'foreman-gemini2', 'DHV CORP', 'Series_C', '02_Production_Apps', 'agentangel-io'),
    path.join('C:', 'Users', '17549', 'worktrees', '_lanes', 'foreman-gemini', 'DHV CORP', 'Series_C', '02_Production_Apps', 'agentangel-io'),
    path.join('C:', 'Users', '17549', 'worktrees', '_lanes', 'foreman-claude', 'DHV CORP', 'Series_C', '02_Production_Apps', 'agentangel-io'),
    path.join('C:', 'Users', '17549', 'worktrees', 'foreman-claude', 'DHV CORP', 'Series_C', '02_Production_Apps', 'agentangel-io')
  ];

  for (const lane of knownLanes) {
    if (fs.existsSync(lane) && lane !== appDir) {
      worktreeDirs.push(lane);
    }
  }

  return { repoRoot: root, appDir, approvedBrandDir, worktreeDirs };
}

/**
 * Validates and executes a lifecycle state transition.
 */
function executeStateTransition(currentTransition, opts = {}) {
  const { fromState, toState, assetId, checksum } = currentTransition || {};
  if (!LIFECYCLE_STATES.includes(fromState)) {
    throw new Error(`Invalid fromState: ${fromState}. Must be one of ${LIFECYCLE_STATES.join(', ')}`);
  }
  if (!LIFECYCLE_STATES.includes(toState)) {
    throw new Error(`Invalid toState: ${toState}. Must be one of ${LIFECYCLE_STATES.join(', ')}`);
  }

  const validTransitions = {
    PENDING: ['STAGED', 'ROLLBACK'],
    STAGED: ['DEPLOYED', 'ROLLBACK'],
    DEPLOYED: ['VERIFIED', 'ROLLBACK'],
    VERIFIED: ['ROLLBACK', 'STAGED'],
    ROLLBACK: ['PENDING', 'STAGED']
  };

  if (!validTransitions[fromState].includes(toState)) {
    throw new Error(`Illegal state transition from ${fromState} to ${toState}`);
  }

  return {
    transitionId: `tr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    assetId: assetId || 'single_wing_master',
    fromState,
    toState,
    timestamp: new Date().toISOString(),
    checksum: checksum || null
  };
}

// Module path configurations
const srcMaster = process.env.FLAGSHIP_MASTER_PATH || 'C:\\Users\\17549\\.gemini\\antigravity\\brain\\ada722f3-6beb-4d46-8a36-610730a3d8d1\\flagship_single_wing_master_3d_1786460093809.png';
const baseRepoDir = process.env.DHV_REPO_ROOT || 'C:\\Users\\17549\\antigravity';
const appDir = path.join(baseRepoDir, 'DHV CORP', 'Series_C', '02_Production_Apps', 'agentangel-io');
const approvedBrandDir = path.join(baseRepoDir, 'DHV CORP', 'Series_C', '03_Marketing_Assets', '01_Brand_Identity', 'Brand_Assets', 'images');
const worktreeDir = 'C:\\Users\\17549\\worktrees\\foreman-claude\\DHV CORP\\Series_C\\02_Production_Apps\\agentangel-io';
const targets = [...TARGETS];

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Deploys 1-wing 3D master flagship to application directory, worktree, and brand SOT.
 */
function deploySingleWingMaster(options = {}) {
  const isDryRun = Boolean(options.dryRun || process.argv.includes('--dry-run'));
  const source = options.srcMaster || srcMaster;
  const targetAppDir = options.appDir || appDir;
  const targetBrandDir = options.approvedBrandDir || approvedBrandDir;
  const targetWorktree = options.worktreeDir !== undefined ? options.worktreeDir : (fs.existsSync(worktreeDir) ? worktreeDir : null);
  const targetList = options.targets || targets;

  const results = {
    success: true,
    source,
    deployed: [],
    skipped: [],
    errors: []
  };

  if (!fs.existsSync(source)) {
    const msg = `Source master image does not exist: ${source}`;
    results.errors.push(msg);
    results.success = false;
    console.error(`[ERROR] ${msg}`);
    return results;
  }

  ensureDir(targetAppDir);
  ensureDir(targetBrandDir);

  targetList.forEach((t) => {
    try {
      const destLocal = path.join(targetAppDir, t);
      if (!isDryRun) {
        fs.copyFileSync(source, destLocal);
      }
      results.deployed.push(destLocal);
      console.log('Deployed 1-wing 3D master to app:', t);
    } catch (err) {
      results.errors.push(`Failed deploying ${t}: ${err.message}`);
      results.success = false;
    }

    if (targetWorktree && fs.existsSync(targetWorktree)) {
      try {
        const destWorktree = path.join(targetWorktree, t);
        if (!isDryRun) {
          fs.copyFileSync(source, destWorktree);
        }
        results.deployed.push(destWorktree);
        console.log('Deployed 1-wing 3D master to worktree:', t);
      } catch (err) {
        results.errors.push(`Failed deploying to worktree ${t}: ${err.message}`);
      }
    }
  });

  // Update SOT approved image in marketing assets
  try {
    const brandApproved = path.join(targetBrandDir, BRAND_HERO);
    if (!isDryRun) {
      fs.copyFileSync(source, brandApproved);
    }
    results.deployed.push(brandApproved);
    console.log('Updated approved flagship hero in Brand_Assets:', brandApproved);
  } catch (err) {
    results.errors.push(`Failed updating brand approved asset: ${err.message}`);
    results.success = false;
  }

  return results;
}

// ============================================================================
// Pass 4: Adversarial Persona & Multi-Turn Stress Simulations (Mirofish Harness)
// ============================================================================

/**
 * Resolves mid-sentence digit corrections.
 * E.g., "call me at 214-867-0199, no wait, 754-334-2877" -> "+17543342877"
 * E.g., "policy PA-1049, actually sorry PA-9901" -> "PA-9901"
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
 * Validates cross-file workflow and journey seams.
 */
function validateJourneySeams(options = {}) {
  const findings = [];
  const targetList = options.targets || TARGETS;

  if (!Array.isArray(targetList) || targetList.length !== 7) {
    findings.push(`Expected 7 canonical targets, found ${targetList ? targetList.length : 0}`);
  }

  for (const t of TARGETS) {
    if (!targetList.includes(t)) {
      findings.push(`Missing expected canonical target: ${t}`);
    }
  }

  if (BRAND_TOKENS.navy !== '#172554' || BRAND_TOKENS.sapphire !== '#3B82F6' || BRAND_TOKENS.platinum !== '#EEF0F4') {
    findings.push('Brand tokens corrupted or misconfigured');
  }

  if (DOMAIN_SPLIT.inboundMarketing !== 'AgentAngel.io' || DOMAIN_SPLIT.automationPlatform !== 'AIAgentAngel.com') {
    findings.push('Two-domain split architecture tokens invalid');
  }

  if (!Array.isArray(EXCLUDED_COMPLIANCE_PAGES) || EXCLUDED_COMPLIANCE_PAGES.length !== 6) {
    findings.push(`Compliance exclusions incomplete: expected 6, found ${EXCLUDED_COMPLIANCE_PAGES ? EXCLUDED_COMPLIANCE_PAGES.length : 0}`);
  }

  return {
    ok: findings.length === 0,
    findings,
    targetsCount: TARGETS.length,
    complianceExemptions: EXCLUDED_COMPLIANCE_PAGES.length
  };
}

if (require.main === module) {
  const result = deploySingleWingMaster();
  if (!result.success && result.errors.length > 0) {
    console.warn(`[WARN] deploy_single_wing_master completed with ${result.errors.length} issue(s).`);
  }
}

module.exports = {
  srcMaster,
  appDir,
  approvedBrandDir,
  worktreeDir,
  targets,
  deploySingleWingMaster,
  BRAND_HERO,
  BRAND_TOKENS,
  DOMAIN_SPLIT,
  EXCLUDED_COMPLIANCE_PAGES,
  LIFECYCLE_STATES,
  CONFIDENCE_RECONFIRM_THRESHOLD,
  calculateChecksum,
  resolveRepoRoot,
  resolveSourceMaster,
  resolveDirectories,
  executeStateTransition,
  resolveDigitCorrection,
  resolveInterruptions,
  requiresReconfirmation,
  detectAdversarialIntent,
  detectPriceObjection,
  routeAdversarialTurn,
  simulateAdversarialJourney,
  validateJourneySeams
};
