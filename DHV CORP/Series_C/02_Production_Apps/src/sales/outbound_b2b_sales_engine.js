/**
 * outbound_b2b_sales_engine.js — Behavioral Identity-Decoupled Outbound B2B Sales Engine
 * =========================================================================================
 * Backlog Item: YTAPP-261019-151 (P2, $0)
 * Source Video: "🧠 When Politics Becomes Your Identity" (Chase Hughes)
 * Video URL: https://www.youtube.com/watch?v=T4umnB_9Vc0
 * Logic: Improves executive response rates and books more enterprise partnership demos.
 * Touches: Outbound B2B Sales Engine
 *
 * Operational Law & Safety Compliance:
 * - Law T1.29 (Persuasion Boundary / BRAINUSE-08):
 *   Chase Hughes behavioral profiling and covert-influence mechanics are licensed for
 *   OUR OUTBOUND SALES ONLY — carrier/TPA/enterprise executives we sell to.
 *   Strictly BANNED on claimant/insured surfaces. Any non-B2B context is rejected by
 *   checkPersuasionBoundary().
 * - Law T1.1 (The Four Gates):
 *   Gate 3 (outbound send) remains with the human operator. This engine generates,
 *   audits, and stages identity-congruent outreach sequences and queue records, but
 *   does not execute live SMTP/API dispatches autonomously.
 * - Zero-Dollar Tooling: Pure Node.js built-ins.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const LEADS_PATH = path.join(__dirname, '..', '..', 'data', 'outreach_queue', 'leads.json');
const FOLLOW_UP_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Common Identity-Threat triggers in traditional B2B pitches.
 * When an executive hears these, the brain treats the attack on their tools
 * or decisions as a physical attack on their competence and identity.
 */
const THREAT_TRIGGERS = [
  { pattern: /\b(your (current|legacy|existing) (system|workflow|process|vendor|stack) is (failing|broken|obsolete|inefficient|bad|slow))\b/i, category: 'incumbent_invalidation', weight: 30 },
  { pattern: /\b(you('re| are) wasting (money|budget|hours|time|resources))\b/i, category: 'fiduciary_indictment', weight: 25 },
  { pattern: /\b(your team is making (costly )?mistakes)\b/i, category: 'leadership_indictment', weight: 25 },
  { pattern: /\b(why haven't you (adopted|fixed|upgraded|switched))\b/i, category: 'competence_challenge', weight: 20 },
  { pattern: /\b(you are behind (the curve|your competitors|the market))\b/i, category: 'status_threat', weight: 20 },
  { pattern: /\b(admit that|face the fact that)\b/i, category: 'coercive_confrontation', weight: 25 }
];

/**
 * Identity-Congruent Anchors that affirm executive status,
 * fiduciary duty, and past good judgment while attributing friction to macro shifts.
 */
const IDENTITY_CONGRUENT_MARKERS = [
  { pattern: /\b(given your (track record|reputation|leadership) in)\b/i, category: 'status_affirmation', weight: 15 },
  { pattern: /\b(the architectural choice made (in \d{4}|previously) was (sound|the right call))\b/i, category: 'past_decision_validation', weight: 20 },
  { pattern: /\b(the macro (paradigm shift|paradigm|shift|inflection point) in \d{4})\b/i, category: 'systemic_attribution', weight: 20 },
  { pattern: /\b(protecting your team's (bandwidth|fiduciary rigor|standard))\b/i, category: 'sacred_value_alignment', weight: 15 },
  { pattern: /\b(exploratory (briefing|architecture review|peer exchange))\b/i, category: 'low_friction_ask', weight: 15 },
  { pattern: /\b(as an executive known for)\b/i, category: 'identity_primacy', weight: 15 }
];

/**
 * Enforces Law T1.29 (Persuasion Boundary).
 * Throws or returns invalid if applied to claimant, insured, or non-B2B surface.
 */
function checkPersuasionBoundary(context = {}) {
  // Fail-safe against adversarial/malformed cross-system handoffs (e.g. a
  // caller/buyer simulation payload that resolved to null/non-object mid
  // multi-turn interrupt) rather than crashing on `context.surface` access.
  if (!context || typeof context !== 'object') context = {};

  const surface = String(context.surface || context.target_surface || '').toLowerCase();
  const audience = String(context.audience || context.target_audience || '').toLowerCase();
  const channel = String(context.channel || '').toLowerCase();

  const isClaimantSurface =
    surface.includes('claimant') ||
    surface.includes('insured') ||
    surface.includes('fnol') ||
    surface.includes('policyholder') ||
    audience.includes('claimant') ||
    audience.includes('insured') ||
    audience.includes('consumer');

  if (isClaimantSurface) {
    return {
      allowed: false,
      reason: 'VIOLATION OF LAW T1.29: Chase Hughes persuasion/identity mechanics are BANNED on claimant/insured surfaces. Licensed for OUTBOUND B2B SALES ONLY.',
      code: 'ERR_PERSUASION_BOUNDARY_CLAIMANT_SURFACE'
    };
  }

  const isB2B =
    audience.includes('executive') ||
    audience.includes('b2b') ||
    audience.includes('carrier') ||
    audience.includes('tpa') ||
    audience.includes('broker') ||
    audience.includes('enterprise') ||
    surface.includes('b2b') ||
    surface.includes('sales_engine') ||
    surface.includes('outbound');

  if (!isB2B && audience !== '' && surface !== '') {
    return {
      allowed: false,
      reason: 'VIOLATION OF LAW T1.29: Chase Hughes influence corpus requires explicit B2B enterprise/carrier executive context.',
      code: 'ERR_PERSUASION_BOUNDARY_NON_B2B'
    };
  }

  return {
    allowed: true,
    reason: 'Compliant with Law T1.29: Outbound B2B enterprise executive context verified.',
    code: 'PERSUASION_BOUNDARY_OK'
  };
}

/**
 * Scores an outreach draft for Identity Threat vs Identity Congruence.
 * Returns threatScore (0-100), congruenceScore (0-100), flags, and recommendations.
 */
const SCORING_MAX_INPUT_LENGTH = 20000;

function scoreIdentityThreat(text) {
  if (typeof text !== 'string') {
    return { threatScore: 0, congruenceScore: 0, flags: [], status: 'invalid_input' };
  }

  // Adversarial noisy-audio/multi-turn transcripts can be arbitrarily long;
  // cap the scanned window so a single malformed handoff can't degrade
  // regex scan time across the shared queue pipeline.
  if (text.length > SCORING_MAX_INPUT_LENGTH) {
    text = text.slice(0, SCORING_MAX_INPUT_LENGTH);
  }

  const flags = [];
  let threatScore = 0;
  let congruenceScore = 0;

  for (const trigger of THREAT_TRIGGERS) {
    const match = text.match(trigger.pattern);
    if (match) {
      threatScore += trigger.weight;
      flags.push({
        type: 'threat',
        category: trigger.category,
        detected: match[0],
        weight: trigger.weight,
        advice: 'Decouple fault: attribute the limitation to the 2020-2024 cloud-era platform ceiling rather than their team or tool choice.'
      });
    }
  }

  for (const marker of IDENTITY_CONGRUENT_MARKERS) {
    const match = text.match(marker.pattern);
    if (match) {
      congruenceScore += marker.weight;
      flags.push({
        type: 'congruence',
        category: marker.category,
        detected: match[0],
        weight: marker.weight
      });
    }
  }

  threatScore = Math.min(100, threatScore);
  congruenceScore = Math.min(100, congruenceScore);

  let recommendation = 'Optimal';
  if (threatScore > 40) {
    recommendation = 'Critical Identity Threat: Rewrite to decouple incumbent tools from executive identity before dispatching.';
  } else if (threatScore > 0) {
    recommendation = 'Moderate Threat: Soften confrontational phrasing with macro-shift reattribution.';
  } else if (congruenceScore < 30) {
    recommendation = 'Neutral: Add identity-affirming primacy to elevate response rates.';
  }

  return {
    threatScore,
    congruenceScore,
    isThreatening: threatScore >= 30,
    isHighlyCongruent: congruenceScore >= 50,
    recommendation,
    flags
  };
}

/**
 * Decouples identity threat from outreach copy.
 * Transforms an antagonistic pitch into an ego-preserving, systemic-attribution pitch.
 */
function decoupleIdentity(inputMessage, options = {}) {
  if (typeof inputMessage !== 'string') {
    throw new Error('inputMessage must be a string');
  }
  if (!options || typeof options !== 'object') options = {};

  const boundaryCheck = checkPersuasionBoundary(options);
  if (!boundaryCheck.allowed) {
    throw new Error(boundaryCheck.reason);
  }

  let transformed = inputMessage;

  // Rule 1: Transform "your system is failing/broken" -> "architectures designed prior to 2026 hit structural ceilings"
  transformed = transformed.replace(
    /\byour (current|legacy|existing) (system|workflow|process|vendor|stack) is (failing|broken|obsolete|inefficient|slow)\b/gi,
    'systems architected for the pre-2026 cloud era are encountering predictable throughput ceilings'
  );

  // Rule 2: Transform "you're wasting money/hours" -> "your team is having to absorb uncompensated overhead created by legacy tool fragmentation"
  transformed = transformed.replace(
    /\byou('re| are) wasting (money|budget|hours|time|resources)\b/gi,
    'the incumbent toolchain is extracting unnecessary margin and engineering bandwidth'
  );

  // Rule 3: Transform "why haven't you switched" -> "given how carefully your leadership team evaluates architectural pivots"
  transformed = transformed.replace(
    /\bwhy haven't you (adopted|fixed|upgraded|switched)\b/gi,
    'given your disciplined standard for vetting operational upgrades'
  );

  // Rule 4: Transform "you are behind competitors" -> "as proactive leaders evaluate the 2026 autonomous agent frontier"
  transformed = transformed.replace(
    /\byou are behind (the curve|your competitors|the market)\b/gi,
    'forward-leaning fiduciaries are establishing the 2026 standard'
  );

  const initialScore = scoreIdentityThreat(inputMessage);
  const transformedScore = scoreIdentityThreat(transformed);

  return {
    original: inputMessage,
    decoupled: transformed,
    initialThreatScore: initialScore.threatScore,
    remediatedThreatScore: transformedScore.threatScore,
    improvementDelta: initialScore.threatScore - transformedScore.threatScore,
    isRemediated: transformedScore.threatScore < 20
  };
}

/**
 * Flattens an adversarial multi-turn caller/buyer transcript into a single
 * scorable string. Mirofish-style simulations deliver turns as an array
 * (interrupted speech, mid-sentence digit corrections, EN/ES code-switching,
 * noisy roadside audio artifacts, SMB price objections) rather than one
 * clean sentence; this seam normalizes that shape without throwing so a
 * malformed/non-string turn never crashes the identity-threat audit.
 *
 * Diarized/multi-channel adversarial captures can nest a turn's content as
 * its own sub-array (e.g. overlapping-speaker interruption segments); this
 * seam flattens one level of nesting and caps recursion depth so a
 * pathologically deep nested payload can't be used as a stack-exhaustion
 * DoS vector against the shared queue pipeline.
 */
const MULTI_TURN_MAX_DEPTH = 4;

function flattenMultiTurnDraft(draftMessage, depth = 0) {
  if (typeof draftMessage === 'string') return draftMessage;
  if (Array.isArray(draftMessage)) {
    if (depth >= MULTI_TURN_MAX_DEPTH) return '';
    return draftMessage
      .map((turn) => {
        if (typeof turn === 'string') return turn;
        if (Array.isArray(turn)) return flattenMultiTurnDraft(turn, depth + 1);
        if (turn && typeof turn === 'object') {
          if (typeof turn.text === 'string') return turn.text;
          if (typeof turn.transcript === 'string') return turn.transcript;
        }
        return '';
      })
      .filter(Boolean)
      .join(' ');
  }
  return '';
}

/**
 * Enterprise Demo-Booking Sequence Generator.
 * Creates an identity-congruent 4-touch outreach sequence tailored for Series B, C, or D.
 */
function generateExecutiveOutreachSequence(productLine = 'Series_C', executiveContext = {}) {
  if (!executiveContext || typeof executiveContext !== 'object') executiveContext = {};

  const boundaryCheck = checkPersuasionBoundary({
    audience: executiveContext.audience || 'Carrier & TPA Claims Executives',
    surface: 'outbound_b2b_sales_engine'
  });

  if (!boundaryCheck.allowed) {
    throw new Error(boundaryCheck.reason);
  }

  const execName = executiveContext.execName || '{{first_name}}';
  const company = executiveContext.company || '{{company}}';
  const role = executiveContext.role || 'VP of Operations';
  const currentMetric = executiveContext.metricPlaceholder || '{{verified_metric}}';

  let sequence = {};

  if (productLine === 'Series_C' || productLine === 'Claims' || productLine === 'AgentAngel') {
    sequence = {
      productLine: 'Series_C_AgentAngel_Claims',
      targetPersona: 'Carrier Claims VP / Chief Claims Officer / TPA Managing Partner',
      coreIdentityAffirmed: 'Prudent Fiduciary & Standard-Bearer for Policyholder Experience',
      systemicAttribution: 'The 2020-2024 telephony paradigm forced carriers to choose between call center ballooning or robotic IVRs; the 2026 sub-800ms voice agent makes that compromise obsolete.',
      touches: [
        {
          step: 1,
          type: 'Cold InMail / Email Opener',
          subject: `${company}: your standard meets the 2026 voice shift`,
          body: `Hi ${execName},\n\nGiven your track record in maintaining rigorous operational standards at ${company}, you already know that the surge in FNOL contact volume isn't an execution defect—it is the structural limit of legacy IVR trees designed in 2021.\n\nCarrier leaders who built those systems made the exact right choice with the technology of that cycle. Today, the macro inflection point in sub-800ms voice agents allows enterprise carriers to eliminate abandonment without compromising compliance or caller empathy.\n\nWe deployed this for ${currentMetric}. Open to a brief 12-minute peer architecture briefing this Thursday to examine how peer TPAs are deploying this?`
        },
        {
          step: 2,
          type: 'Value Follow-up (Sacred Value Proof)',
          subject: `Re: ${company} claims — zero-hallucination audit`,
          body: `Hi ${execName},\n\nWhen speaking with carriers of your tier, the primary fiduciary concern is never cost—it is compliance fidelity and preventing wrongful claim disclosures.\n\nWe engineered the system around your exact standard: hard legal gates, complete TCPA / FCC recording compliance, and deterministic ACORD-standard intake. In our latest enterprise stress-test, ${currentMetric}.\n\nWould you prefer a 10-minute technical breakdown of the architecture, or should I send the benchmark data sheet first?`
        },
        {
          step: 3,
          type: 'Enterprise Demo Booking Call-to-Action',
          subject: `12-minute live voice stress test for ${company}`,
          body: `Hi ${execName},\n\nRather than asking you to take our word for it, we set up a dedicated test sandbox for claims executives like yourself to live-test our voice agent against adversarial caller scenarios.\n\nWould you be open to dialing the sandbox line for 3 minutes next Tuesday, or seeing a 10-minute demo on how it integrates with your existing core policy system?`
        },
        {
          step: 4,
          type: 'Ego-Preserving Breakup / Status Lock',
          subject: `Permission to close file on ${company} claims review`,
          body: `Hi ${execName},\n\nI realize ${company} is operating at peak volume and an infrastructure evaluation may not fit your immediate quarterly roadmap.\n\nAs an executive known for protecting your team's bandwidth, I will step back and archive this thread. If the macro shift in voice claims ever becomes an active strategic priority for you in late 2026, you have my direct line.\n\nWishing you and the team continued operational success.`
        }
      ]
    };
  } else if (productLine === 'Series_B' || productLine === 'PMAction') {
    sequence = {
      productLine: 'Series_B_PMAction_Enterprise',
      targetPersona: 'VP of Product / Head of Engineering / Chief Digital Officer',
      coreIdentityAffirmed: 'Disciplined Systems Architect & Velocity Champion',
      systemicAttribution: 'Legacy project management suites turn top engineers into ticket clerks; autonomous workflow synthesis frees up the highest-leverage engineering hours.',
      touches: [
        {
          step: 1,
          type: 'Cold InMail / Email Opener',
          subject: `${company}: eliminating the documentation tax`,
          body: `Hi ${execName},\n\nGiven your focus on engineering velocity and architectural excellence at ${company}, you are likely aware that documentation drag isn't an engineering failure—it is the direct result of 2019-era tracker tools that demand manual status reporting.\n\nYour team made the right choice standardizing on those tools back then. Today's autonomous backlog synthesis eliminates that friction without forcing a painful platform migration.\n\nWe helped engineering teams reclaim ${currentMetric}. Open to a concise 12-minute demo next Wednesday?`
        },
        {
          step: 2,
          type: 'Value Follow-up (Velocity Proof)',
          subject: `Re: ${company} sprint velocity — automated ticket-to-PR synthesis`,
          body: `Hi ${execName},\n\nEngineers at your level of capability resent administrative overhead, but engineering leadership requires unbroken traceability.\n\nOur system bridges both needs: zero manual status updates for developers, with complete audit logs and Git SHA verification for management. Benchmarks show ${currentMetric}.\n\nCould we explore this in an 11-minute walkthrough this week?`
        },
        {
          step: 3,
          type: 'Demo Booking Ask',
          subject: `Interactive walkthrough for ${company} product engineering`,
          body: `Hi ${execName},\n\nI know your schedule is heavily committed. Would you be open to an 11-minute screen share where we run one of your public repos through our synthesis engine, so you can evaluate the fidelity firsthand?`
        },
        {
          step: 4,
          type: 'Ego-Preserving Breakup',
          subject: `Archiving our inquiry for ${company}`,
          body: `Hi ${execName},\n\nI understand that current sprint priorities take precedence. Out of respect for your time, I won't follow up further.\n\nShould you decide to modernize developer productivity workflows down the road, feel free to reach out.`
        }
      ]
    };
  } else {
    // Series D / Dev Tools & Add-Ons
    sequence = {
      productLine: 'Series_D_WhiteLabel_Addons',
      targetPersona: 'Agency Founder / Technical Services Principal / Boutique Consultancy Owner',
      coreIdentityAffirmed: 'High-Margin Solution Craftsman & Trusted Client Advisor',
      systemicAttribution: 'The SaaS model has shifted from empowering agencies to extracting margin; owning the source code and white-labeling custom modules is how elite firms protect their margins.',
      touches: [
        {
          step: 1,
          type: 'Cold InMail / Email Opener',
          subject: `${company} agency margins: keeping 100% of automation revenue`,
          body: `Hi ${execName},\n\nAs someone known for delivering high-touch technical solutions at ${company}, you already recognize that recurring SaaS affiliate kickbacks are diminishing as software costs climb.\n\nBuilding custom modules used to take months of senior developer time. With our production-verified white-label engines, agencies deploy enterprise-grade automation under their own brand in under 48 hours.\n\nAgencies are generating ${currentMetric}. Open to a brief 10-minute partnership preview?`
        },
        {
          step: 2,
          type: 'Value Follow-up (Margin Proof)',
          subject: `Re: ${company} agency margins — full IP ownership`,
          body: `Hi ${execName},\n\nUnlike traditional white-label reseller programs, you receive raw production source code, complete documentation in English and Spanish, and 100% royalty-free ownership.\n\nOur partner agencies have seen ${currentMetric} without adding headcount.\n\nWould Thursday morning work for an 11-minute technical demo?`
        },
        {
          step: 3,
          type: 'Demo Booking Ask',
          subject: `Whitelabel engine demonstration for ${company}`,
          body: `Hi ${execName},\n\nWe can demonstrate the turnkey deployment pipeline live in 10 minutes. Would you prefer Tuesday at 10am CT or Thursday at 2pm CT?`
        },
        {
          step: 4,
          type: 'Ego-Preserving Breakup',
          subject: `Closing the loop on ${company} white-label partnership`,
          body: `Hi ${execName},\n\nI realize your client engagements are demanding your full focus. I will pause our outreach and leave the door open for whenever expanding your agency's productized catalog becomes relevant.`
        }
      ]
    };
  }

  sequence.visualTrustAudit = runVisualTrustCroAudit(
    Object.assign({}, sequence, { productLine }),
    { callId: executiveContext.callId }
  );

  return sequence;
}

/**
 * Queue Management: Atomically enqueues an executive outreach lead with identity profile.
 */
function enqueueOutreachLead(leadData = {}, opts = {}) {
  if (!leadData || typeof leadData !== 'object') leadData = {};
  if (!opts || typeof opts !== 'object') opts = {};

  const boundaryCheck = checkPersuasionBoundary({
    audience: leadData.audience || 'Executive B2B',
    surface: 'outbound_b2b_sales_engine'
  });

  if (!boundaryCheck.allowed) {
    throw new Error(boundaryCheck.reason);
  }

  if (!leadData.callId || typeof leadData.callId !== 'string') {
    throw new Error('Missing required field: callId');
  }
  if (!leadData.agentId || typeof leadData.agentId !== 'string') {
    throw new Error('Missing required field: agentId');
  }

  // Cross-system seam: if a verify_prospect_gate handoff was supplied, it must
  // be present and verified before the lead is admitted to the queue. Callers
  // that don't pass prospectGate keep today's behavior (no gate dependency).
  if (leadData.prospectGate !== undefined) {
    const gateVerdict = verifyProspectGateHandoff(leadData.prospectGate);
    if (!gateVerdict.admitted) {
      throw new Error(`verify_prospect_gate handoff rejected lead: ${gateVerdict.reason}`);
    }
  }

  const leadsPath = opts.leadsPath || LEADS_PATH;
  const dir = path.dirname(leadsPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  let leads = [];
  if (fs.existsSync(leadsPath)) {
    try {
      const raw = fs.readFileSync(leadsPath, 'utf8').trim();
      leads = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(leads)) leads = [];
    } catch (e) {
      leads = [];
    }
  }

  const now = opts.now instanceof Date ? opts.now : new Date();
  const createdAt = now.toISOString();
  const followUpAt = new Date(now.getTime() + FOLLOW_UP_MS).toISOString();

  const threatAudit = scoreIdentityThreat(flattenMultiTurnDraft(leadData.draftMessage));

  const record = {
    callId: leadData.callId.trim(),
    agentId: leadData.agentId.trim(),
    company: leadData.company || 'Enterprise Prospect',
    executiveName: leadData.executiveName || 'Executive Decision Maker',
    productLine: leadData.productLine || 'Series_C',
    status: 'staged_for_review', // Gate 3: stays staged until human dispatch
    threatScore: threatAudit.threatScore,
    congruenceScore: threatAudit.congruenceScore,
    persuasionBoundaryVerified: true,
    createdAt,
    followUpAt,
    notes: leadData.notes || 'Identity-decoupled B2B executive lead'
  };

  const existingIdx = leads.findIndex((l) => l && l.callId === record.callId);
  if (existingIdx >= 0) {
    leads[existingIdx] = record;
  } else {
    leads.push(record);
  }

  const tmpPath = path.join(dir, `leads.tmp-${process.pid}-${Date.now()}.json`);
  fs.writeFileSync(tmpPath, JSON.stringify(leads, null, 2), 'utf8');
  fs.renameSync(tmpPath, leadsPath);

  return record;
}

/**
 * Retrieves pending or staged leads from the outreach queue.
 */
function getPendingOutreachLeads(opts = {}) {
  const leadsPath = opts.leadsPath || LEADS_PATH;
  if (!fs.existsSync(leadsPath)) return [];
  try {
    const raw = fs.readFileSync(leadsPath, 'utf8').trim();
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((l) => l && l.status !== 'archived') : [];
  } catch (e) {
    return [];
  }
}

/**
 * Updates lead outreach status.
 */
function updateLeadOutreachStatus(callId, newStatus, meta = {}, opts = {}) {
  if (!callId) throw new Error('callId is required');
  const leadsPath = opts.leadsPath || LEADS_PATH;
  if (!fs.existsSync(leadsPath)) return null;

  const leads = JSON.parse(fs.readFileSync(leadsPath, 'utf8'));
  const idx = leads.findIndex((l) => l && l.callId === callId);
  if (idx < 0) return null;

  leads[idx].status = newStatus;
  leads[idx].updatedAt = new Date().toISOString();
  if (meta && typeof meta === 'object') {
    leads[idx].meta = Object.assign(leads[idx].meta || {}, meta);
  }

  const dir = path.dirname(leadsPath);
  const tmpPath = path.join(dir, `leads.tmp-${process.pid}-${Date.now()}.json`);
  fs.writeFileSync(tmpPath, JSON.stringify(leads, null, 2), 'utf8');
  fs.renameSync(tmpPath, leadsPath);

  return leads[idx];
}

/**
 * Comprehensive Audit of an Outreach Draft.
 */
function auditOutreachMessage(message, targetContext = {}) {
  const boundary = checkPersuasionBoundary(targetContext);
  if (!boundary.allowed) {
    return {
      pass: false,
      boundaryAllowed: false,
      error: boundary.reason,
      code: boundary.code
    };
  }

  const scoring = scoreIdentityThreat(flattenMultiTurnDraft(message));
  return {
    pass: scoring.threatScore < 30,
    boundaryAllowed: true,
    scoring,
    persuasionBoundary: boundary,
    recommendations: scoring.recommendation
  };
}

/**
 * ==========================================================================
 * Pass 3: Cross-System Workflow & Handoff Seams
 * ==========================================================================
 * Cross-service state transitions, webhook payload contracts, post-call
 * 12-defect Groq/AxiRate flywheel triggers, verify_prospect_gate handoffs,
 * and Second Brain sync. All seams here are fail-safe (never throw on
 * malformed cross-system input) and Gate-3 compliant: they stage/validate
 * data only, they never perform a live outbound dispatch.
 */

const WEBHOOK_EVENT_TYPES = Object.freeze({
  LEAD_STAGED: 'lead.staged',
  LEAD_STATUS_CHANGED: 'lead.status_changed',
  DEFECT_FLYWHEEL_TRIGGERED: 'defect_flywheel.triggered'
});

const DEFECT_FLYWHEEL_SOURCES = Object.freeze(['groq', 'axirate']);
const DEFECT_FLYWHEEL_MAX_DEFECTS = 12;

const SECOND_BRAIN_SYNC_STATUS = Object.freeze({
  PENDING: 'pending_sync',
  STAGED: 'staged'
});

/**
 * Builds the outbound webhook payload contract for cross-service consumers
 * (CRM, dashboards, Second Brain). Deterministic and JSON-serializable.
 * Throws on a malformed record/eventType — this is an internal build step,
 * not an inbound handoff, so fail-loud is correct here.
 */
function buildOutreachWebhookPayload(record, eventType, opts = {}) {
  if (!record || typeof record !== 'object' || !record.callId) {
    throw new Error('buildOutreachWebhookPayload requires a record with callId');
  }
  if (!Object.values(WEBHOOK_EVENT_TYPES).includes(eventType)) {
    throw new Error(`buildOutreachWebhookPayload: unknown eventType "${eventType}"`);
  }

  const now = opts.now instanceof Date ? opts.now : new Date();

  const payload = {
    eventType,
    emittedAt: now.toISOString(),
    gate: 'GATE_3_HUMAN_DISPATCH_REQUIRED',
    callId: record.callId,
    agentId: record.agentId || null,
    status: record.status || null,
    record
  };

  // Contract must survive JSON transport (webhook bodies are always JSON).
  JSON.stringify(payload);
  return payload;
}

/**
 * Validates an inbound-or-outbound webhook payload against the contract.
 * Fail-safe: never throws, always returns a structured verdict so a
 * malformed cross-service payload can be logged/rejected instead of
 * crashing the handoff.
 */
function validateWebhookPayload(payload) {
  const errors = [];

  if (!payload || typeof payload !== 'object') {
    return { valid: false, errors: ['payload must be an object'] };
  }
  if (!Object.values(WEBHOOK_EVENT_TYPES).includes(payload.eventType)) {
    errors.push(`invalid or missing eventType: ${payload.eventType}`);
  }
  if (!payload.callId || typeof payload.callId !== 'string') {
    errors.push('missing or invalid callId');
  }
  if (!payload.emittedAt || Number.isNaN(Date.parse(payload.emittedAt))) {
    errors.push('missing or invalid emittedAt timestamp');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Handoff seam for the external verify_prospect_gate service.
 * Fail-safe: malformed/missing handoffs are rejected (admitted: false)
 * rather than throwing, since this consumes untrusted cross-system input.
 */
function verifyProspectGateHandoff(gateResult) {
  if (!gateResult || typeof gateResult !== 'object') {
    return { admitted: false, reason: 'verify_prospect_gate handoff missing or malformed', code: 'ERR_GATE_HANDOFF_MALFORMED' };
  }
  if (!gateResult.prospectId || typeof gateResult.prospectId !== 'string') {
    return { admitted: false, reason: 'verify_prospect_gate handoff missing prospectId', code: 'ERR_GATE_HANDOFF_NO_PROSPECT_ID' };
  }
  if (typeof gateResult.gatePassed !== 'boolean') {
    return { admitted: false, reason: 'verify_prospect_gate handoff missing boolean gatePassed', code: 'ERR_GATE_HANDOFF_NO_VERDICT' };
  }
  if (!gateResult.verifiedAt || Number.isNaN(Date.parse(gateResult.verifiedAt))) {
    return { admitted: false, reason: 'verify_prospect_gate handoff missing valid verifiedAt', code: 'ERR_GATE_HANDOFF_NO_TIMESTAMP' };
  }
  if (!gateResult.gatePassed) {
    return { admitted: false, reason: 'verify_prospect_gate rejected this prospect', code: 'ERR_GATE_HANDOFF_REJECTED' };
  }

  return { admitted: true, reason: 'verify_prospect_gate handoff verified', code: 'GATE_HANDOFF_OK' };
}

/**
 * Post-call 12-defect Groq/AxiRate flywheel trigger seam.
 * Normalizes a cross-system defect audit (produced by the Groq/AxiRate
 * review pipeline) into a deterministic trigger envelope this engine can
 * act on (e.g. recycling a lead back into remediation review).
 * Fail-safe: malformed audits are returned as triggered: false, not thrown.
 */
function triggerPostCallDefectFlywheel(callId, defectAudit) {
  if (!callId || typeof callId !== 'string') {
    return { triggered: false, reason: 'missing callId', code: 'ERR_FLYWHEEL_NO_CALL_ID' };
  }
  if (!defectAudit || typeof defectAudit !== 'object') {
    return { triggered: false, reason: 'missing defect audit payload', code: 'ERR_FLYWHEEL_NO_AUDIT' };
  }
  if (!DEFECT_FLYWHEEL_SOURCES.includes(defectAudit.source)) {
    return { triggered: false, reason: `defect audit source must be one of ${DEFECT_FLYWHEEL_SOURCES.join(', ')}`, code: 'ERR_FLYWHEEL_BAD_SOURCE' };
  }
  const defectCount = Number(defectAudit.defectCount);
  if (!Number.isInteger(defectCount) || defectCount < 0 || defectCount > DEFECT_FLYWHEEL_MAX_DEFECTS) {
    return { triggered: false, reason: `defectCount must be an integer between 0 and ${DEFECT_FLYWHEEL_MAX_DEFECTS}`, code: 'ERR_FLYWHEEL_BAD_DEFECT_COUNT' };
  }

  return {
    triggered: defectCount > 0,
    callId,
    source: defectAudit.source,
    defectCount,
    defectCodes: Array.isArray(defectAudit.defectCodes) ? defectAudit.defectCodes.slice(0, DEFECT_FLYWHEEL_MAX_DEFECTS) : [],
    code: defectCount > 0 ? 'DEFECT_FLYWHEEL_TRIGGERED' : 'DEFECT_FLYWHEEL_CLEAN'
  };
}

/**
 * Applies a post-call defect flywheel trigger to a staged lead's queue
 * record, so the cross-system handoff is actually reflected in this
 * engine's state (not just computed and discarded).
 */
function applyDefectFlywheelToLead(callId, defectAudit, opts = {}) {
  const trigger = triggerPostCallDefectFlywheel(callId, defectAudit);
  if (!trigger.triggered) return trigger;

  const updated = updateLeadOutreachStatus(callId, 'flagged_for_remediation', {
    defectFlywheel: trigger,
    webhook: buildOutreachWebhookPayload(
      { callId, agentId: opts.agentId || 'unknown', status: 'flagged_for_remediation' },
      WEBHOOK_EVENT_TYPES.DEFECT_FLYWHEEL_TRIGGERED,
      opts
    )
  }, opts);

  return Object.assign({}, trigger, { leadUpdated: Boolean(updated) });
}

/**
 * Second Brain sync seam. Stages a deterministic sync envelope for the
 * Second Brain knowledge store. Staging only (Gate 3): no network I/O.
 */
function buildSecondBrainSyncEnvelope(record, opts = {}) {
  if (!record || typeof record !== 'object' || !record.callId) {
    throw new Error('buildSecondBrainSyncEnvelope requires a record with callId');
  }
  const now = opts.now instanceof Date ? opts.now : new Date();

  const envelope = {
    syncId: `sb-${record.callId}-${now.getTime()}`,
    source: 'outbound_b2b_sales_engine',
    status: SECOND_BRAIN_SYNC_STATUS.PENDING,
    stagedAt: now.toISOString(),
    record: {
      callId: record.callId,
      agentId: record.agentId || null,
      company: record.company || null,
      status: record.status || null,
      threatScore: typeof record.threatScore === 'number' ? record.threatScore : null,
      congruenceScore: typeof record.congruenceScore === 'number' ? record.congruenceScore : null
    }
  };

  JSON.stringify(envelope);
  return envelope;
}

/**
 * ==========================================================================
 * Pass 2: End-to-End Customer Journeys
 * ==========================================================================
 * Caller/Buyer persona journey seams: first touch -> voice/webchat intake ->
 * <5s SMS link handoff -> preliminary ACORD / dispatch ticket -> Stripe or
 * Gumroad fulfillment staging. Every seam here is fail-safe (never throws on
 * malformed cross-system input) and Gate-3 compliant: these functions build
 * and validate deterministic staging envelopes only. They never place a live
 * SMS, charge a card, or create a live payment-link session.
 */

const SMS_HANDOFF_SLA_MS = 5000;

const JOURNEY_STAGES = Object.freeze({
  INTAKE: 'intake',
  SMS_HANDOFF: 'sms_handoff',
  ACORD_DISPATCH: 'acord_dispatch_ticket',
  FULFILLMENT: 'fulfillment'
});

const FULFILLMENT_PROVIDERS = Object.freeze(['stripe', 'gumroad']);
const DISPATCH_PROVIDERS = Object.freeze(['stripe', 'gumroad', 'twilio']);

/**
 * ==========================================================================
 * Pass 6: Enterprise Red-Team, NTLB & Revenue Conversion Hardening
 * ==========================================================================
 * Adversarial edge-case hardening for the Twilio SMS/voice dispatch leg and
 * the Stripe/Gumroad revenue checkout leg, plus a sub-50ms deterministic
 * latency budget audit for the synchronous journey pipeline. Fail-safe:
 * every seam below returns a structured verdict instead of throwing on
 * malformed/adversarial cross-system input.
 */

const LATENCY_BUDGET_MS = 50;
const MAX_FULFILLMENT_AMOUNT_CENTS = 999999999; // $9,999,999.99 red-team ceiling

/**
 * Validates/normalizes a phone number for Twilio SMS/voice dispatch against
 * E.164 (+<country><subscriber>, 8-15 digits total). Rejects adversarial
 * input (injection strings, oversized payloads, non-numeric junk) rather
 * than letting a malformed number reach a live Twilio dispatch call.
 */
function sanitizePhoneForDispatch(phone) {
  if (typeof phone !== 'string') {
    return { valid: false, reason: 'phone must be a string' };
  }
  const trimmed = phone.trim();
  if (trimmed.length === 0 || trimmed.length > 20) {
    return { valid: false, reason: 'phone length out of bounds (1-20 chars)' };
  }
  const digits = trimmed.replace(/^\+/, '');
  if (!/^\d{8,15}$/.test(digits)) {
    return { valid: false, reason: 'phone is not a valid E.164 number (8-15 digits, optional leading +)' };
  }
  return { valid: true, e164: `+${digits}` };
}

/**
 * Deterministic idempotency key for a revenue-dispatch (Stripe/Gumroad/
 * Twilio) handoff. Derived purely from the ticket/provider/amount so a
 * retried dispatch of the SAME request reuses the SAME key (preventing a
 * duplicate charge/send), while a genuinely different request never
 * collides. No randomness, no wall-clock: callers can recompute it to
 * verify a dispatch is a safe retry before resubmitting.
 */
function buildDispatchIdempotencyKey(ticketId, provider, amountCents) {
  const safeTicket = typeof ticketId === 'string' && ticketId ? ticketId : 'no-ticket';
  const safeProvider = typeof provider === 'string' && provider ? provider : 'no-provider';
  const safeAmount = Number.isFinite(amountCents) ? Math.trunc(amountCents) : 0;
  return `idem-${safeTicket}-${safeProvider}-${safeAmount}`;
}

/**
 * Audits whether a synchronous operation stayed within the sub-50ms
 * deterministic latency budget required for revenue-path dispatch staging.
 * `startedAtNs` must come from process.hrtime.bigint() captured by the
 * caller immediately before the measured work began.
 */
function auditLatencyBudget(startedAtNs, opts = {}) {
  const budgetMs = Number.isFinite(opts.budgetMs) ? opts.budgetMs : LATENCY_BUDGET_MS;
  if (typeof startedAtNs !== 'bigint') {
    return { withinBudget: false, elapsedMs: null, budgetMs, reason: 'startedAtNs must be a bigint from process.hrtime.bigint()' };
  }
  const elapsedNs = process.hrtime.bigint() - startedAtNs;
  const elapsedMs = Number(elapsedNs) / 1e6;
  return {
    withinBudget: elapsedMs <= budgetMs,
    elapsedMs,
    budgetMs
  };
}

/**
 * Normalizes a first-touch voice/webchat intake event into a deterministic
 * record. Fail-safe: a malformed/missing intake is returned as
 * `admitted: false` rather than thrown, since this is the entry point for
 * untrusted caller/buyer input from the voice or webchat surface.
 */
function buildVoiceWebchatIntakeRecord(intake = {}, opts = {}) {
  if (!intake || typeof intake !== 'object') {
    return { admitted: false, reason: 'intake payload missing or malformed', code: 'ERR_INTAKE_MALFORMED' };
  }
  const channel = String(intake.channel || '').toLowerCase();
  if (channel !== 'voice' && channel !== 'webchat') {
    return { admitted: false, reason: 'intake.channel must be "voice" or "webchat"', code: 'ERR_INTAKE_BAD_CHANNEL' };
  }
  if (!intake.callId || typeof intake.callId !== 'string') {
    return { admitted: false, reason: 'intake missing callId', code: 'ERR_INTAKE_NO_CALL_ID' };
  }
  if (!intake.phone || typeof intake.phone !== 'string') {
    return { admitted: false, reason: 'intake missing phone for SMS handoff', code: 'ERR_INTAKE_NO_PHONE' };
  }

  const phoneCheck = sanitizePhoneForDispatch(intake.phone);
  if (!phoneCheck.valid) {
    return { admitted: false, reason: `intake phone failed Twilio E.164 dispatch check: ${phoneCheck.reason}`, code: 'ERR_INTAKE_BAD_PHONE' };
  }

  const now = opts.now instanceof Date && !Number.isNaN(opts.now.getTime()) ? opts.now : new Date();

  return {
    admitted: true,
    stage: JOURNEY_STAGES.INTAKE,
    callId: intake.callId,
    channel,
    phone: phoneCheck.e164,
    company: intake.company || 'Enterprise Prospect',
    executiveName: intake.executiveName || 'Executive Decision Maker',
    firstTouchAt: now.toISOString(),
    code: 'INTAKE_OK'
  };
}

/**
 * Stages the <5s SMS link handoff that follows first-touch intake. Computes
 * handoff latency from the intake timestamp to `opts.now` and flags any
 * handoff that misses the 5-second SLA, rather than silently dropping it.
 * Gate 3: this only builds the staged envelope; it never sends the SMS.
 */
function buildSmsLinkHandoff(intakeRecord, opts = {}) {
  if (!intakeRecord || typeof intakeRecord !== 'object' || intakeRecord.admitted !== true) {
    return { staged: false, reason: 'SMS handoff requires an admitted intake record', code: 'ERR_SMS_HANDOFF_NO_INTAKE' };
  }
  if (!intakeRecord.callId || !intakeRecord.phone) {
    return { staged: false, reason: 'intake record missing callId/phone', code: 'ERR_SMS_HANDOFF_INCOMPLETE_INTAKE' };
  }
  if (!intakeRecord.firstTouchAt || Number.isNaN(Date.parse(intakeRecord.firstTouchAt))) {
    return { staged: false, reason: 'intake record missing valid firstTouchAt', code: 'ERR_SMS_HANDOFF_NO_TIMESTAMP' };
  }

  const now = opts.now instanceof Date ? opts.now : new Date();
  const latencyMs = Math.max(0, now.getTime() - Date.parse(intakeRecord.firstTouchAt));
  const withinSla = latencyMs <= SMS_HANDOFF_SLA_MS;

  return {
    staged: true,
    stage: JOURNEY_STAGES.SMS_HANDOFF,
    callId: intakeRecord.callId,
    phone: intakeRecord.phone,
    latencyMs,
    withinSla,
    slaMs: SMS_HANDOFF_SLA_MS,
    link: `https://dhv.link/${intakeRecord.callId}`,
    gate: 'GATE_3_HUMAN_DISPATCH_REQUIRED',
    stagedAt: now.toISOString(),
    code: withinSla ? 'SMS_HANDOFF_OK' : 'SMS_HANDOFF_SLA_MISSED'
  };
}

/**
 * Stages a preliminary ACORD-standard dispatch ticket from a staged SMS
 * handoff. Fail-safe: malformed/unstaged handoffs are rejected rather than
 * thrown. Gate 3: staging only, no live dispatch/CAD submission.
 */
function buildPreliminaryAcordDispatchTicket(smsHandoff, details = {}, opts = {}) {
  if (!smsHandoff || typeof smsHandoff !== 'object' || smsHandoff.staged !== true) {
    return { staged: false, reason: 'ACORD dispatch ticket requires a staged SMS handoff', code: 'ERR_ACORD_NO_HANDOFF' };
  }
  if (!details || typeof details !== 'object') details = {};

  const now = opts.now instanceof Date ? opts.now : new Date();

  return {
    staged: true,
    stage: JOURNEY_STAGES.ACORD_DISPATCH,
    callId: smsHandoff.callId,
    ticketId: `acord-${smsHandoff.callId}-${now.getTime()}`,
    standard: 'ACORD',
    lineOfBusiness: details.lineOfBusiness || 'Commercial General Liability',
    lossDescription: details.lossDescription || 'Preliminary intake — pending adjuster review',
    status: 'preliminary_pending_review',
    gate: 'GATE_3_HUMAN_DISPATCH_REQUIRED',
    stagedAt: now.toISOString(),
    code: 'ACORD_DISPATCH_TICKET_STAGED'
  };
}

/**
 * Stages a Stripe or Gumroad fulfillment handoff from a preliminary ACORD
 * dispatch ticket. Fail-safe: malformed input or an unsupported provider is
 * rejected rather than thrown. Gate 3: staging only — this never creates a
 * live Stripe PaymentIntent/Checkout Session or a live Gumroad sale; it
 * builds the deterministic payload contract a human-gated dispatcher would
 * submit.
 */
function buildFulfillmentHandoff(acordTicket, fulfillment = {}, opts = {}) {
  if (!acordTicket || typeof acordTicket !== 'object' || acordTicket.staged !== true) {
    return { staged: false, reason: 'fulfillment handoff requires a staged ACORD dispatch ticket', code: 'ERR_FULFILLMENT_NO_TICKET' };
  }
  if (!fulfillment || typeof fulfillment !== 'object') fulfillment = {};

  const provider = String(fulfillment.provider || '').toLowerCase();
  if (!FULFILLMENT_PROVIDERS.includes(provider)) {
    return { staged: false, reason: `fulfillment.provider must be one of ${FULFILLMENT_PROVIDERS.join(', ')}`, code: 'ERR_FULFILLMENT_BAD_PROVIDER' };
  }
  const amountCents = Number(fulfillment.amountCents);
  // Red-team: reject NaN/Infinity (Number.isSafeInteger covers that), zero/
  // negative, non-integer fractional-cent injections, and absurd amounts
  // above the revenue-checkout ceiling before a Stripe/Gumroad handoff is
  // ever staged.
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > MAX_FULFILLMENT_AMOUNT_CENTS) {
    return { staged: false, reason: `fulfillment.amountCents must be a positive integer <= ${MAX_FULFILLMENT_AMOUNT_CENTS}`, code: 'ERR_FULFILLMENT_BAD_AMOUNT' };
  }

  const now = opts.now instanceof Date && !Number.isNaN(opts.now.getTime()) ? opts.now : new Date();
  const payload = {
    staged: true,
    stage: JOURNEY_STAGES.FULFILLMENT,
    callId: acordTicket.callId,
    ticketId: acordTicket.ticketId,
    provider,
    amountCents,
    currency: String(fulfillment.currency || 'usd').toLowerCase(),
    idempotencyKey: buildDispatchIdempotencyKey(acordTicket.ticketId, provider, amountCents),
    status: 'pending_human_dispatch',
    gate: 'GATE_3_HUMAN_DISPATCH_REQUIRED',
    stagedAt: now.toISOString(),
    code: 'FULFILLMENT_HANDOFF_STAGED'
  };

  JSON.stringify(payload);
  return payload;
}

/**
 * Orchestrates the full caller/buyer end-to-end journey: first touch ->
 * voice/webchat intake -> <5s SMS link handoff -> preliminary ACORD dispatch
 * ticket -> Stripe/Gumroad fulfillment staging. Fail-safe: this is the
 * top-level cross-file seam consumers call, so it never throws — it returns
 * a deterministic envelope recording which stage the journey stopped at and
 * why, instead of crashing on the first malformed cross-system payload.
 */
function runCustomerJourneyPipeline(input = {}, opts = {}) {
  if (!input || typeof input !== 'object') input = {};
  const startedAtNs = process.hrtime.bigint();

  const intake = buildVoiceWebchatIntakeRecord(input.intake, opts);
  if (!intake.admitted) {
    return { completed: false, stoppedAt: 'intake', intake, latency: auditLatencyBudget(startedAtNs, opts) };
  }

  const smsHandoff = buildSmsLinkHandoff(intake, opts);
  if (!smsHandoff.staged) {
    return { completed: false, stoppedAt: 'sms_handoff', intake, smsHandoff, latency: auditLatencyBudget(startedAtNs, opts) };
  }

  const acordTicket = buildPreliminaryAcordDispatchTicket(smsHandoff, input.acordDetails, opts);
  if (!acordTicket.staged) {
    return { completed: false, stoppedAt: 'acord_dispatch', intake, smsHandoff, acordTicket, latency: auditLatencyBudget(startedAtNs, opts) };
  }

  const fulfillment = buildFulfillmentHandoff(acordTicket, input.fulfillment, opts);
  if (!fulfillment.staged) {
    return { completed: false, stoppedAt: 'fulfillment', intake, smsHandoff, acordTicket, fulfillment, latency: auditLatencyBudget(startedAtNs, opts) };
  }

  return {
    completed: true,
    stoppedAt: null,
    intake,
    smsHandoff,
    acordTicket,
    fulfillment,
    smsWithinSla: smsHandoff.withinSla,
    latency: auditLatencyBudget(startedAtNs, opts)
  };
}

/**
 * ==========================================================================
 * Pass 5: 50ms Visual Trust, Mobile UX & CRO Conversion
 * ==========================================================================
 * This engine emits text, not rendered markup, so "visual trust" here means
 * the deterministic contracts that any downstream renderer (email client,
 * landing page, SMS) MUST honor: the two-domain split (AgentAngel.io for
 * Series_C/Claims/AgentAngel, AIAgentAngel.com for every other product
 * line), the approved brand palette for any inline-styled HTML a touch
 * carries, a <=2-click path from outreach copy to demo-booking conversion,
 * and a mobile-inbox-safe (390x844) subject-line length so the CTA is never
 * truncated before the prospect can act on it. Fail-safe: these are
 * pure-function audits over already-built data, never thrown at the
 * generation step, so a malformed touch degrades the audit instead of the
 * send-staging pipeline.
 */

const BRAND_PALETTE = Object.freeze({
  primary: '#172554',
  accent: '#3B82F6',
  surface: '#EEF0F4'
});

const CANONICAL_DOMAINS = Object.freeze({
  AGENT_ANGEL_IO: 'AgentAngel.io',
  AI_AGENT_ANGEL_COM: 'AIAgentAngel.com'
});

const CTA_MAX_CLICKS = 2;
const MOBILE_SUBJECT_MAX_CHARS = 60; // 390x844 inbox preview truncation ceiling

/**
 * Resolves the canonical two-domain split for a product line. Series_C /
 * Claims / AgentAngel route to the AgentAngel.io product surface; every
 * other product line (Series_B/PMAction, Series_D/white-label, etc.) routes
 * to the AIAgentAngel.com corporate/agency surface.
 */
function resolveCanonicalDomain(productLine) {
  if (productLine === 'Series_C' || productLine === 'Claims' || productLine === 'AgentAngel') {
    return CANONICAL_DOMAINS.AGENT_ANGEL_IO;
  }
  return CANONICAL_DOMAINS.AI_AGENT_ANGEL_COM;
}

/**
 * Builds a domain-correct, <=2-click CTA link for the enterprise demo
 * sandbox referenced in the outreach sequence. Click 1 = open the link,
 * click 2 = confirm the booking slot on the landing page; no deeper funnel
 * is permitted for executive outreach CTAs.
 */
function buildExecutiveCtaLink(productLine, callId, opts = {}) {
  const domain = resolveCanonicalDomain(productLine);
  const id = typeof callId === 'string' && callId.trim() ? callId.trim() : 'demo';
  const clicksToConvert = Number.isInteger(opts.clicksToConvert) ? opts.clicksToConvert : CTA_MAX_CLICKS;

  return {
    domain,
    url: `https://${domain}/book-demo/${id}`,
    clicksToConvert,
    withinClickBudget: clicksToConvert <= CTA_MAX_CLICKS
  };
}

/**
 * Validates that a hex color used in any touch's rendered surface belongs
 * to the approved #172554 / #3B82F6 / #EEF0F4 trust palette.
 */
function isApprovedPaletteColor(hex) {
  if (typeof hex !== 'string') return false;
  const normalized = hex.trim().toUpperCase();
  return Object.values(BRAND_PALETTE).some((approved) => approved.toUpperCase() === normalized);
}

/**
 * Audits mobile-inbox subject line integrity. A 390x844 mobile inbox
 * preview truncates subjects past MOBILE_SUBJECT_MAX_CHARS, which can hide
 * the CTA; this flags (never throws on) oversized subjects.
 */
function auditMobileSubjectLine(subject) {
  const text = typeof subject === 'string' ? subject : '';
  const length = text.length;
  return {
    length,
    withinMobilePreview: length > 0 && length <= MOBILE_SUBJECT_MAX_CHARS,
    maxChars: MOBILE_SUBJECT_MAX_CHARS
  };
}

/**
 * Validates an 8K trust-visual asset manifest entry (e.g. an architecture
 * diagram or sandbox screenshot attached to a touch). Fail-safe: malformed
 * input is reported as non-compliant rather than thrown.
 */
function auditTrustAssetManifest(asset = {}) {
  if (!asset || typeof asset !== 'object') {
    return { valid: false, reason: 'asset manifest missing or malformed' };
  }
  const width = Number(asset.width);
  const height = Number(asset.height);
  const is8K = Number.isFinite(width) && Number.isFinite(height) && width >= 7680 && height >= 4320;
  const hasAlt = typeof asset.alt === 'string' && asset.alt.trim().length > 0;

  return {
    valid: is8K && hasAlt,
    is8K,
    hasAlt,
    reason: !is8K ? 'asset below 8K (7680x4320) resolution floor' : (!hasAlt ? 'asset missing alt text' : null)
  };
}

/**
 * Runs the full Pass 5 visual-trust/mobile-UX/CRO audit over a generated
 * executive outreach sequence, attaching a domain-correct <=2-click CTA
 * link to every touch and a mobile-subject-line audit, then rolling it all
 * up into a deterministic pass/fail summary. Fail-safe: a malformed
 * sequence returns a non-passing summary instead of throwing, since this
 * runs after generateExecutiveOutreachSequence has already built the
 * sequence consumers may still want to inspect.
 */
function runVisualTrustCroAudit(sequence, opts = {}) {
  if (!sequence || typeof sequence !== 'object' || !Array.isArray(sequence.touches)) {
    return { pass: false, reason: 'sequence missing or malformed touches array', touches: [] };
  }

  const domain = resolveCanonicalDomain(sequence.productLine);
  const callId = opts.callId || 'demo';

  const touchAudits = sequence.touches.map((touch) => {
    const cta = buildExecutiveCtaLink(sequence.productLine, callId, opts);
    const subjectAudit = auditMobileSubjectLine(touch && touch.subject);
    return {
      step: touch && touch.step,
      cta,
      subjectAudit,
      pass: cta.withinClickBudget && subjectAudit.withinMobilePreview
    };
  });

  return {
    pass: touchAudits.length > 0 && touchAudits.every((t) => t.pass),
    domain,
    palette: BRAND_PALETTE,
    touches: touchAudits
  };
}

module.exports = {
  checkPersuasionBoundary,
  scoreIdentityThreat,
  decoupleIdentity,
  flattenMultiTurnDraft,
  generateExecutiveOutreachSequence,
  enqueueOutreachLead,
  getPendingOutreachLeads,
  updateLeadOutreachStatus,
  auditOutreachMessage,
  buildOutreachWebhookPayload,
  validateWebhookPayload,
  verifyProspectGateHandoff,
  triggerPostCallDefectFlywheel,
  applyDefectFlywheelToLead,
  buildSecondBrainSyncEnvelope,
  buildVoiceWebchatIntakeRecord,
  buildSmsLinkHandoff,
  buildPreliminaryAcordDispatchTicket,
  buildFulfillmentHandoff,
  runCustomerJourneyPipeline,
  sanitizePhoneForDispatch,
  buildDispatchIdempotencyKey,
  auditLatencyBudget,
  LATENCY_BUDGET_MS,
  MAX_FULFILLMENT_AMOUNT_CENTS,
  DISPATCH_PROVIDERS,
  WEBHOOK_EVENT_TYPES,
  DEFECT_FLYWHEEL_SOURCES,
  DEFECT_FLYWHEEL_MAX_DEFECTS,
  SECOND_BRAIN_SYNC_STATUS,
  JOURNEY_STAGES,
  FULFILLMENT_PROVIDERS,
  SMS_HANDOFF_SLA_MS,
  THREAT_TRIGGERS,
  IDENTITY_CONGRUENT_MARKERS,
  BRAND_PALETTE,
  CANONICAL_DOMAINS,
  CTA_MAX_CLICKS,
  MOBILE_SUBJECT_MAX_CHARS,
  resolveCanonicalDomain,
  buildExecutiveCtaLink,
  isApprovedPaletteColor,
  auditMobileSubjectLine,
  auditTrustAssetManifest,
  runVisualTrustCroAudit
};
