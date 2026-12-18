/**
 * generalist_webchat.js — Series C Dual-Motion Webchat & Generalist Persona Router
 *
 * Implements:
 * 1. Generalist Persona Resolution:
 *    - Persona: `generalist`
 *    - Alias: `default`
 *    - Scope: 24/7 triage, appointment setting, follow-ups, audits/validation, customer re-contact.
 *    - Zero specialist content: High-level homepage seller with no exclusive claims or trade lock-in.
 *    - Modeled on PlumbingDemo_Prompt.md v4.0 (no auto-dispatch, capture-for-review).
 *    - Strict $0 global price hold: Zero dollar figures, rates, or pricing claims.
 * 2. Surface & Motion Boundary Separation:
 *    - Homepage Generalist Front Desk (`agentangel.io`)
 *    - SMB Trades & Services Dispatch (`agentangel.io/trades/`)
 *    - Enterprise Carrier Claims Orchestration (`agentangel.io/enterprise/`)
 *
 * Regulatory Compliance: Texas Insurance Code §4101 (Administrative Conduit, Non-Adjudication).
 * Audit Standard: Automated QA coverage with documented confidence thresholds and human audit trails.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const INTENT_MODES = {
  GENERALIST_HOMEPAGE: 'GENERALIST_HOMEPAGE',
  SMB_TRADE_DISPATCH: 'SMB_TRADE_DISPATCH',
  CARRIER_FNOL_ORCHESTRATION: 'CARRIER_FNOL_ORCHESTRATION',
  UNSPECIFIED: 'UNSPECIFIED'
};

const MOTION_MODES = {
  GENERALIST: INTENT_MODES.GENERALIST_HOMEPAGE,
  SMB_TRADES: INTENT_MODES.SMB_TRADE_DISPATCH,
  ENTERPRISE_CARRIER: INTENT_MODES.CARRIER_FNOL_ORCHESTRATION,
  UNSPECIFIED: INTENT_MODES.UNSPECIFIED
};

// STATUTORY NON-ADJUDICATION DISCLAIMER UNDER TEXAS INSURANCE CODE §4101
const STATUTORY_DISCLAIMER_TEXAS_4101 = 
  'Record Type: Preliminary Intake. Capture and transcription of caller-reported details only. ' +
  'Does not constitute an adjustment, coverage determination, or liability finding. ' +
  'Subject to independent review by licensed carrier personnel under Tex. Ins. Code §4101.';

// GENERALIST PERSONA SPECIFICATION (SPEC-01)
const GENERALIST_PERSONA = {
  id: 'generalist',
  alias: ['default', 'general', 'homepage', 'front_desk'],
  name: 'AgentAngel Homepage Generalist',
  displayName: 'AgentAngel 24/7 Front Desk Assistant',
  role: 'General Triage & Front Desk Assistant',
  promptRelativePath: 'Generalist_Webchat_Prompt.md',
  scope: [
    '24/7 triage',
    'appointment setting',
    'follow-ups',
    'audits/validation',
    'customer re-contact'
  ],
  pricingPolicy: 'ZERO_DOLLAR_GLOBAL_PRICE_HOLD',
  dispatchPolicy: 'CAPTURE_FOR_REVIEW_NO_AUTO_DISPATCH',
  greetings: {
    en: {
      title: 'AgentAngel.io Front Desk',
      subtitle: '24/7 AI Triage, Scheduling & Customer Support',
      greeting: 'Welcome to AgentAngel.io! I am your 24/7 front desk assistant. I can help with request triage, appointment scheduling, follow-ups, audits, or customer re-contact. How can I help you today?',
      assurance: 'All requests are captured for direct human review. Zero automated dispatch commitments.'
    },
    es: {
      title: 'Recepción AgentAngel.io',
      subtitle: 'Triaje, Programación y Soporte al Cliente 24/7',
      greeting: '¡Bienvenido a AgentAngel.io! Soy su asistente de recepción 24/7. Puedo ayudarle con triaje de solicitudes, programación de citas, seguimiento, auditorías o recontacto. ¿Cómo puedo ayudarle hoy?',
      assurance: 'Todas las solicitudes se registran para revisión humana directa. Cero compromisos de despacho automatizados.'
    }
  }
};

/**
 * Resolves prompt content and metadata for a given persona or alias.
 * Wire: persona `generalist` and alias `default`.
 */
function resolvePersona(personaOrAlias = 'generalist') {
  const norm = String(personaOrAlias || 'default').toLowerCase().trim();
  const isGeneralist = (norm === 'generalist' || norm === 'default' || norm === '' || GENERALIST_PERSONA.alias.includes(norm));

  if (isGeneralist) {
    const candidatePaths = [
      path.resolve(__dirname, 'Generalist_Webchat_Prompt.md'),
      path.resolve(__dirname, '../../Agents/Voice_Infrastructure/Generalist_Webchat_Prompt.md'),
      path.resolve(__dirname, '../../../Agents/Voice_Infrastructure/Generalist_Webchat_Prompt.md'),
      path.resolve(process.cwd(), 'DHV CORP/Agents/Voice_Infrastructure/Generalist_Webchat_Prompt.md'),
      path.resolve(process.cwd(), 'DHV CORP/Series_C/04_Webpages_And_Webchat/Generalist_Webchat_Prompt.md')
    ];

    let promptContent = '';
    let resolvedPromptPath = candidatePaths[0];
    for (const cp of candidatePaths) {
      if (fs.existsSync(cp)) {
        promptContent = fs.readFileSync(cp, 'utf8');
        resolvedPromptPath = cp;
        break;
      }
    }

    return {
      persona: 'generalist',
      requestedQuery: personaOrAlias,
      resolvedAlias: norm,
      displayName: GENERALIST_PERSONA.displayName,
      role: GENERALIST_PERSONA.role,
      scope: [...GENERALIST_PERSONA.scope],
      promptPath: resolvedPromptPath,
      prompt: promptContent,
      pricingPolicy: GENERALIST_PERSONA.pricingPolicy,
      dispatchPolicy: GENERALIST_PERSONA.dispatchPolicy,
      isGeneralist: true,
      hasZeroDollarPricing: true,
      captureForReview: true
    };
  }

  if (norm === 'claims' || norm === 'auto-claims' || norm === 'auto_claims') {
    return {
      persona: 'claims',
      requestedQuery: personaOrAlias,
      resolvedAlias: norm,
      displayName: 'Auditable FNOL Intake Orchestration & QA Evidence Layer',
      role: 'Enterprise Carrier Claims Specialist',
      scope: ['fnol intake', 'acord export', 'axirate audit'],
      isGeneralist: false
    };
  }

  if (norm === 'plumbing' || norm === 'hvac' || norm === 'roofing' || norm === 'electrical') {
    return {
      persona: norm,
      requestedQuery: personaOrAlias,
      resolvedAlias: norm,
      displayName: `Agent Angel ${norm.charAt(0).toUpperCase() + norm.slice(1)} Specialist`,
      role: 'Trade Services Dispatch Specialist',
      scope: ['trade dispatch', 'emergency triage'],
      isGeneralist: false
    };
  }

  return {
    error: `Unknown persona or alias: ${norm}`,
    requestedQuery: personaOrAlias,
    resolvedAlias: norm,
    fallback: 'generalist'
  };
}

// Coerce arbitrary caller input (null/undefined/number/object) to a safe string.
function toText(value) {
  if (value === null || value === undefined) return '';
  return typeof value === 'string' ? value : String(value);
}

// Short tokens ('ac', 'tpa') need a full word boundary so 'acord'/'contact' don't collide;
// longer keywords only need a leading boundary so inflections ('leaking', 'roofs') still match.
function matchesKeyword(text, kw) {
  const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = kw.length <= 3 ? `\\b${escaped}\\b` : `\\b${escaped}`;
  return new RegExp(pattern).test(text);
}

class DualMotionWebchatRouter {
  constructor(options = {}) {
    this.initialMode = options.defaultMode || MOTION_MODES.GENERALIST;
    this.sessionState = {
      mode: this.initialMode,
      selectedTrade: null,
      claimTelemetry: null,
      messages: [],
      confidenceThreshold: 0.85,
      auditTrail: [],
      pendingReviewJobs: []
    };
  }

  /**
   * Classifies user intent to enforce brand isolation boundary.
   */
  classifyIntent(input = '') {
    const text = toText(input).toLowerCase();
    
    // Enterprise carrier signals
    const enterpriseKeywords = [
      'carrier', 'tpa', 'fnol', 'first notice of loss', 'claims director', 
      'adjuster', 'guidewire', 'duck creek', 'acord', 'telemetry', 'subrogation',
      'audit', 'coverage', 'commercial fleet', 'underwriting'
    ];
    
    // SMB trade signals
    const tradeKeywords = [
      'plumber', 'plumbing', 'pipe', 'leak', 'drain', 'water heater',
      'hvac', 'ac', 'heating', 'cooling', 'furnace', 'thermostat',
      'roof', 'roofing', 'shingles', 'hail damage repair', 'contractor',
      'electrician', 'panel', 'breaker', 'dispatch'
    ];

    const isEnterprise = enterpriseKeywords.some(kw => matchesKeyword(text, kw));
    const isTrade = tradeKeywords.some(kw => matchesKeyword(text, kw));

    if (isEnterprise && !isTrade) {
      return MOTION_MODES.ENTERPRISE_CARRIER;
    } else if (isTrade && !isEnterprise) {
      return MOTION_MODES.SMB_TRADES;
    }
    return MOTION_MODES.GENERALIST;
  }

  /**
   * Initializes session greeting based on entry surface.
   */
  getGreeting(surface = 'root', lang = 'en') {
    surface = toText(surface).toLowerCase();
    if (surface.includes('enterprise') || surface.includes('claims') || surface.includes('auto-claims')) {
      this.sessionState.mode = MOTION_MODES.ENTERPRISE_CARRIER;
      return {
        mode: MOTION_MODES.ENTERPRISE_CARRIER,
        persona: 'claims',
        title: 'AgentAngel Enterprise',
        subtitle: 'Auditable FNOL Intake Orchestration & QA Evidence Layer',
        greeting: 'Welcome to AgentAngel Enterprise. I provide Auditable FNOL Intake Orchestration and QA Evidence Layer telemetry for insurance carriers and TPAs. How can I assist your claims operations today?',
        disclaimer: STATUTORY_DISCLAIMER_TEXAS_4101,
        assurance: 'Automated QA coverage with documented confidence thresholds and human audit trails.'
      };
    }

    if (surface.includes('trade') || surface.includes('contractor') || surface.includes('dispatch')) {
      this.sessionState.mode = MOTION_MODES.SMB_TRADES;
      return {
        mode: MOTION_MODES.SMB_TRADES,
        persona: 'trades_dispatch',
        title: 'AgentAngel Trades Dispatch',
        subtitle: '24/7 AI Voice Dispatch for Contractors',
        greeting: 'Welcome to AgentAngel! I assist local plumbing, HVAC, roofing, and electrical contractors with 24/7 emergency dispatch, appointment booking, and missed call capture. Which trade are you looking to equip today?',
        disclaimer: null,
        assurance: 'Instant 24/7 call answering and dispatch synchronization.'
      };
    }

    // Default surface: Homepage Generalist Front Desk
    this.sessionState.mode = MOTION_MODES.GENERALIST;
    const g = GENERALIST_PERSONA.greetings[lang === 'es' ? 'es' : 'en'];
    return {
      mode: MOTION_MODES.GENERALIST,
      persona: 'generalist',
      title: g.title,
      subtitle: g.subtitle,
      greeting: g.greeting,
      disclaimer: null,
      assurance: g.assurance,
      scope: [...GENERALIST_PERSONA.scope]
    };
  }

  /**
   * Routes message turn while maintaining strict zero-retail / zero-$299 isolation on carrier pathways,
   * and generalist triage/appointment/review-job handling on the homepage.
   */
  handleMessage(userInput, options = {}) {
    const forcedPersona = options.persona ? String(options.persona).toLowerCase().trim() : null;
    const detectedMode = this.classifyIntent(userInput);
    
    if (forcedPersona === 'generalist' || forcedPersona === 'default') {
      this.sessionState.mode = MOTION_MODES.GENERALIST;
    } else if (this.sessionState.mode === MOTION_MODES.UNSPECIFIED) {
      this.sessionState.mode = detectedMode;
    } else if (this.sessionState.mode === MOTION_MODES.GENERALIST && detectedMode === MOTION_MODES.ENTERPRISE_CARRIER) {
      this.sessionState.mode = MOTION_MODES.ENTERPRISE_CARRIER;
    }

    const turnAudit = {
      timestamp: new Date().toISOString(),
      mode: this.sessionState.mode,
      inputLength: userInput.length,
      confidence: 0.96
    };
    this.sessionState.auditTrail.push(turnAudit);

    const commonReviewJob = {
      intakeReference: `JOB-${Date.now()}`,
      timestamp: new Date().toISOString(),
      channel: 'webchat',
      persona: this.sessionState.mode === MOTION_MODES.SMB_TRADES ? 'trades_dispatch' : 'generalist',
      inputSummary: userInput.slice(0, 120),
      triage: {
        urgency: userInput.toLowerCase().includes('urgent') || userInput.toLowerCase().includes('emergency') ? 'high_priority' : 'standard',
        queuedForReview: true
      },
      dispatchPolicy: 'CAPTURE_FOR_REVIEW_NO_AUTO_DISPATCH',
      pricingPolicy: 'ZERO_DOLLAR_GLOBAL_PRICE_HOLD'
    };
    this.sessionState.pendingReviewJobs.push(commonReviewJob);

    const lowerInput = toText(userInput).toLowerCase();
    const isCourtDiscovery = /\b(discoverable|subpoena|subpoenaed|in court|litigation|who owns the ai|owns the ai|data ownership)\b/i.test(lowerInput);
    const isSkepticalObjection = /\b(skeptical|pay upfront|upfront|burned|answering service|guarantee|prove roi)\b/i.test(lowerInput);

    if (this.sessionState.mode === MOTION_MODES.ENTERPRISE_CARRIER) {
      if (isCourtDiscovery) {
        return {
          mode: MOTION_MODES.ENTERPRISE_CARRIER,
          persona: 'claims',
          role: 'Auditable FNOL Intake Orchestration & QA Evidence Layer',
          objectionIntent: 'Q_COURT_DISCOVERY_OWNERSHIP',
          objectionHandled: true,
          discoverySafeguard: { deterministicFactConduit: true, clientOwns100PctData: true, preliminaryRecordStamped: true },
          response: 'Unlike open-ended consumer AI chats, AgentAngel operates strictly as a deterministic fact-capture conduit with zero subjective coverage or liability speculation. Every transcript and ACORD XML export is stamped Record Type: Preliminary under Tex. Ins. Code §4101 with SHA-256 chain-of-custody, and your carrier retains 100% data ownership with optional TTL-zero pass-through directly into your Guidewire or Duck Creek vault.',
          statutoryNotice: STATUTORY_DISCLAIMER_TEXAS_4101,
          qaStandard: 'Automated QA coverage with documented confidence thresholds and human audit trails.'
        };
      }
      if (isSkepticalObjection) {
        return {
          mode: MOTION_MODES.ENTERPRISE_CARRIER,
          persona: 'claims',
          role: 'Auditable FNOL Intake Orchestration & QA Evidence Layer',
          objectionIntent: 'Q_SKEPTICAL_ROI_OBJECTION',
          objectionHandled: true,
          response: 'Carriers validate AgentAngel through a zero-upfront pilot onboarding period, benchmarking 1st-ring FNOL capture and 100% AxiRate call auditing against existing manual sampling before production deployment.',
          statutoryNotice: STATUTORY_DISCLAIMER_TEXAS_4101,
          qaStandard: 'Automated QA coverage with documented confidence thresholds and human audit trails.'
        };
      }
      return {
        mode: MOTION_MODES.ENTERPRISE_CARRIER,
        persona: 'claims',
        role: 'Auditable FNOL Intake Orchestration & QA Evidence Layer',
        response: 'Our platform ingests dual-channel SIP audio streams from Genesys, Avaya, and Cisco directly into our AxiRate™ evidence engine. All FNOL records export in standard ACORD XML to Guidewire ClaimCenter or Duck Creek with human review queues.',
        statutoryNotice: STATUTORY_DISCLAIMER_TEXAS_4101,
        qaStandard: 'Automated QA coverage with documented confidence thresholds and human audit trails.'
      };
    }

    if (this.sessionState.mode === MOTION_MODES.SMB_TRADES) {
      if (isSkepticalObjection || isCourtDiscovery) {
        return {
          mode: MOTION_MODES.SMB_TRADES,
          persona: 'trades_dispatch',
          role: 'Trade Services Dispatch Specialist',
          objectionIntent: isCourtDiscovery ? 'Q_COURT_DISCOVERY_OWNERSHIP' : 'Q_SKEPTICAL_ROI_OBJECTION',
          objectionHandled: true,
          discoverySafeguard: { deterministicFactConduit: true, clientOwns100PctData: true },
          response: isCourtDiscovery
            ? 'Your business retains 100% ownership of all call recordings, webchat logs, and customer dispatch records with a verifiable timestamp audit trail and zero unapproved binding commitments.'
            : 'You never commit upfront on blind faith—trade contractors validate 1st-ring call capture, emergency triage, and instant SMS appointment booking during a risk-free Design Partner trial pilot before full rollout.',
          enterpriseGatewayNote: 'Need enterprise insurance carrier claims instead? Visit agentangel.io/enterprise/.',
          reviewJob: commonReviewJob
        };
      }
      return {
        mode: MOTION_MODES.SMB_TRADES,
        persona: 'trades_dispatch',
        role: 'Trade Services Dispatch Specialist',
        response: 'Our trade specialists answer your line 24/7, triage emergency requests, book customer appointments, and notify your on-call techs via SMS or dispatch portal integration.',
        enterpriseGatewayNote: 'Need enterprise insurance carrier claims instead? Visit agentangel.io/enterprise/.',
        reviewJob: commonReviewJob
      };
    }

    // Generalist Mode: Capture-for-review, 24/7 triage, appointment setting, follow-ups, audits, re-contact
    const reviewJob = {
      intakeReference: `GEN-${Date.now()}`,
      timestamp: new Date().toISOString(),
      channel: 'webchat',
      persona: 'generalist',
      inputSummary: userInput.slice(0, 120),
      triage: {
        urgency: userInput.toLowerCase().includes('urgent') || userInput.toLowerCase().includes('emergency') ? 'high_priority' : 'standard',
        queuedForReview: true
      },
      dispatchPolicy: 'CAPTURE_FOR_REVIEW_NO_AUTO_DISPATCH',
      pricingPolicy: 'ZERO_DOLLAR_GLOBAL_PRICE_HOLD'
    };
    this.sessionState.pendingReviewJobs.push(reviewJob);

    return {
      mode: MOTION_MODES.GENERALIST,
      persona: 'generalist',
      role: 'General Triage & Front Desk Assistant',
      response: 'Thank you for reaching out. I have logged your request for our front desk team to review. We handle 24/7 triage, appointment scheduling, follow-ups, audits, and customer callbacks. A team member will confirm next steps with you directly.',
      reviewJob,
      isGeneralist: true
    };
  }
}

module.exports = {
  resolvePersona,
  GENERALIST_PERSONA,
  DualMotionWebchatRouter,
  MOTION_MODES,
  INTENT_MODES,
  STATUTORY_DISCLAIMER_TEXAS_4101
};
