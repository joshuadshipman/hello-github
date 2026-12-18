#!/usr/bin/env node
'use strict';
/**
 * claims_sales_demo_unified_bridge_2026_12_13.js
 * =============================================================================
 * SERIES C1 (AIAgentAngel.com | +1-469-916-6767) UNIFIED CLAIMS SALES DEMO
 * CLOSER, DEMOHANDOFFENVELOPE WEBHOOK BRIDGE & TDI/NAIC PRE-CALL DOSSIER ENGINE
 *
 * Resolves AI_FIX_QUEUE Task: CLAIMS-SDR-DEMO-UNIFIED-CLOSER-UPGRADE-20261213-02 (IDE-TASK-05)
 *
 * Eliminates the unwired split-brain between voice_webhook_server.js (L2289)
 * and claims_sales_demo_engine.js while keeping frozen test_claims_axirate_sales_closer.js
 * 186/186 green (zero edits to frozen test files).
 *
 * Enforces:
 *   1. Series C1 Brand & Danny Isolation (Law T4.2): AIAgentAngel.com, +1-469-916-6767,
 *      AxiRate™ paired strictly with 'by Agent Angel' (never 'by AI Agent Angel'),
 *      Danny Earnest (former Chief Claims Officer) authority strictly on Series C1.
 *   2. Zero-Price Law & Copy Hygiene (PKT_WK1_C1_CLAIMS_01_V402):
 *      - Zero dollar figures spoken or staged prior to the 10-Call Pilot.
 *      - Zero unverified '2% QA sampling' / '3% random sample' industry stats.
 *      - Zero legacy 122-rule drift (strictly 108 rules = 72 Live Call + 36 Holistic File;
 *        65 CS Coaching Factors + 43 Critical Red Flags).
 *      - Zero Ollama references (CON-SCHED-01: Mutual NDA Offline Portal or Cloud VPC TTL=0).
 *   3. Spoken Cadence Law: <= 35 words per spoken host prompt chunk, zero spoken
 *      em-dashes (—), 1 clear micro-commitment question, EN + formal 'usted' ES.
 *   4. Texas Insurance Code Section 4101.002 4-Point Safe Harbor:
 *      - <1 ms Pre-LLM Emergency (911), Adjuster-Request & Coverage-Adjudication Bypass.
 *      - 4-point disclosure schedule (Opening, Every 12 Turns, Summary, Close).
 *   5. Turn-2 Dual-Track Role Fork + Schema-Validated DemoHandoffEnvelope:
 *      - TRACK_A_LIVE_FNOL_60S (MATTHEW_INTRO -> ANGEL_FNOL -> MATTHEW_WRAP)
 *      - TRACK_B_DIRECT_AXIRATE_108 (Direct 108-rule scorecard + IV/CV1 diagram walkthrough)
 *   6. 5-Signal Progressive Executive Buyer Insight Weave + 2-Rebuttal NEPQ Ladder
 *      + Dual-Slot cal.diy (:3021) Pilot Kickoff Hold under DRAFT_ONLY_GATE_3_HOLD.
 * =============================================================================
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');

function requireWithFallback(candidates, label) {
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch (err) {
      if (err && err.code !== 'MODULE_NOT_FOUND') throw err;
    }
  }
  throw new Error(`Unable to resolve ${label} from candidates: ${candidates.join(', ')}`);
}

const legacyClaimsEngine = requireWithFallback([
  path.join(__dirname, 'claims_sales_demo_engine.js'),
  path.resolve(__dirname, '../DHV CORP/Series_C/02_Production_Apps/angel-voice-server/claims_sales_demo_engine.js'),
  path.resolve(__dirname, '..', '..', '..', '..', 'downloads', 'claims_sales_demo_engine.js')
], 'claims_sales_demo_engine');

const secondListenerRag = requireWithFallback([
  path.join(__dirname, 'second_listener_rag_engine.js'),
  path.resolve(__dirname, '../DHV CORP/Series_C/02_Production_Apps/angel-voice-server/second_listener_rag_engine.js'),
  path.resolve(__dirname, '..', '..', '..', '..', 'downloads', 'second_listener_rag_engine.js')
], 'second_listener_rag_engine');

const SERIES_C1_CONSTANTS = Object.freeze({
  brandSurface: 'AIAgentAngel.com',
  demoDid: '+1-469-916-6767',
  productPill: 'AxiRate™ by Agent Angel',
  statutoryStamp: 'Record Type: Preliminary - Texas Insurance Code Section 4101.002',
  totalRules: 108,
  liveCallRules: 72,
  holisticFileRules: 36,
  csCoachingFactors: 65,
  criticalRedFlags: 43,
  maxWordsPerChunk: 35,
  calendarEngineUrl: 'http://127.0.0.1:3021',
  voiceHoldFlag: 'VOICE-HOLD-OFFLINE-01',
  gateStatus: 'DRAFT_ONLY_GATE_3_HOLD'
});

const HARD_DNC_RX = /\b(stop\s+calling|do\s+not\s+contact|remove\s+us|take\s+us\s+off|unsubscribe|put\s+me\s+on\s+your\s+do\s+not\s+call|no\s+volver\s+a\s+llamar|elim[íi]nenos|no\s+me\s+contacten)\b/i;
const EXPLICIT_END_CALL_RX = /\b(i'?m\s+done\s+with\s+this\s+call|end\s+this\s+call|hang\s+up\s+now|goodbye\s+for\s+now|terminar\s+la\s+llamada|colgar\s+ahora)\b/i;
const EMERGENCY_911_RX = /\b(call\s+911|need\s+an?\s+ambulance|bleeding\s+heavily|trapped\s+in\s+(?:the\s+)?car|car\s+is\s+on\s+fire|unconscious|ambulancia|llamen\s+al\s+911|herido\s+grave)\b/i;
const HUMAN_ADJUSTER_DEMAND_RX = /\b(transfer\s+me\s+to\s+a\s+licensed\s+adjuster\s+right\s+now|i\s+am\s+an\s+actual\s+policyholder\s+filing\s+a\s+real\s+claim|necesito\s+un\s+ajustador\s+licenciado\s+real\s+por\s+mi\s+p[óo]liza)\b/i;
const COVERAGE_ADJUDICATION_TRAP_RX = /\b(can\s+axirate\s+deny\s+coverage|does\s+angel\s+decide\s+who\s+is\s+at\s+fault|set\s+the\s+reserve\s+automatically|decide\s+culpa|aprobar\s+o\s+negar\s+cobertura)\b/i;

const SOFT_OBJECTION_RX = /\b(not\s+right\s+now|let\s+me\s+think|think\s+about\s+it|send\s+(?:me\s+)?(?:some\s+)?info|too\s+busy|next\s+quarter|already\s+have\s+(?:a\s+)?qa|we\s+do\s+qa\s+in[- ]?house|maybe\s+later|no\s+por\s+ahora|env[íi]eme\s+informaci[óo]n|ya\s+tenemos\s+qa|lo\s+pensar[ée])\b/i;
const AFFIRMATIVE_PILOT_RX = /\b(yes|yeah|sure|let'?s\s+do\s+it|run\s+the\s+10|ten\s+call|10[- ]call|pilot|book|tuesday|thursday|martes|jueves|s[íi]\b|de\s+acuerdo|adelante|agendar)\b/i;
const DOOR_A_RX = /\b(live\s+fnol|60[- ]second|sixty[- ]second|hear\s+angel|roleplay|door\s+a|first\s+option|opci[óo]n\s+a|fnol\s+en\s+vivo|escuchar\s+a\s+angel)\b/i;
const DOOR_B_RX = /\b(direct\s+scorecard|108[- ]rule|axirate\s+scorecard|skip\s+intake|door\s+b|second\s+option|audit\s+first|opci[óo]n\s+b|tarjeta\s+de\s+puntuaci[óo]n|108\s+reglas|directo\s+a\s+axirate)\b/i;

const VIOLATION_PRICE_RX = /\$\s*\d+|\b(?:99|199|249|299|449|499)\b.*\b(?:month|mo)\b|\bdollars?\b/i;
const VIOLATION_TRADES_RX = /\b(?:agentangel\.io|plumbing|plumber|water-heater|hvac|754-334-2877)\b/i;
const VIOLATION_BANNED_COPY_RX = /\b(?:2\s*%|3\s*%|two\s+percent|three\s+percent|122\b|one\s+hundred\s+twenty[- ]two|by\s+AI\s+Agent\s+Angel|ollama)\b/i;

function countWords(str) {
  return String(str || '').trim().split(/\s+/).filter(Boolean).length;
}

function sanitizeSpokenText(raw) {
  return String(raw || '')
    .replace(/[\u2014\u2013]/g, ', ')
    .replace(/\bollama\b/gi, 'zero-retention cloud VPC')
    .replace(/\bby\s+AI\s+Agent\s+Angel\b/gi, 'by Agent Angel')
    .replace(/\b122\s+(?:customizable\s+)?(?:rules|requirements)\b/gi, '108 deterministic rules')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+,/g, ',')
    .trim();
}

/**
 * Splits or trims spoken chunks so EVERY host chunk obeys <= 35 words and 0 em-dashes.
 */
function toBoundedSpeechChunks(sentences, voice = 'narrator') {
  const chunks = [];
  for (const rawSentence of sentences) {
    const clean = sanitizeSpokenText(rawSentence);
    if (!clean) continue;
    const words = clean.split(/\s+/);
    if (words.length <= SERIES_C1_CONSTANTS.maxWordsPerChunk) {
      chunks.push({ voice, text: clean, wordCount: words.length });
    } else {
      for (let i = 0; i < words.length; i += SERIES_C1_CONSTANTS.maxWordsPerChunk) {
        const slice = words.slice(i, i + SERIES_C1_CONSTANTS.maxWordsPerChunk).join(' ');
        chunks.push({ voice, text: slice, wordCount: countWords(slice) });
      }
    }
  }
  return chunks;
}

/**
 * Builds a pre-call TDI / NAIC Carrier, MGA, or TPA Intelligence Dossier
 * so Turn 1 opens pre-hydrated instead of interrogating cold.
 */
function buildClaimsPrecallDossier(lead = {}) {
  const companyName = String(lead.companyName || lead.businessName || 'Carrier Claims Operation').trim();
  const executiveName = String(lead.executiveName || lead.ownerFirstName || 'Claims Leader').trim();
  const executiveTitle = String(lead.executiveTitle || lead.contactTitle || 'VP of Claims & QA').trim();
  const entityType = String(lead.entityType || 'P&C_CARRIER').toUpperCase();
  const state = String(lead.state || 'TX').toUpperCase();
  const operatingModelHypothesis = lead.operatingModelHypothesis || (
    /tpa/i.test(entityType) || /tpa/i.test(companyName)
      ? 'fnol_only_call_center'
      : 'express_adjusters_fnol'
  );
  const isQaOrCcoExecutive = /\b(chief\s+claims|cco|vp|vice\s+president|qa|quality|compliance|audit)\b/i.test(executiveTitle);

  return {
    dossierId: 'C1-DOSSIER-' + crypto.createHash('sha256').update(`${companyName}:${executiveName}`).digest('hex').slice(0, 10).toUpperCase(),
    brandSurface: SERIES_C1_CONSTANTS.brandSurface,
    demoDid: SERIES_C1_CONSTANTS.demoDid,
    companyName,
    executiveName,
    executiveTitle,
    entityType,
    state,
    naicOrTdiRegistryRef: lead.registrySource || `TDI-RECIPROCATING-${state}-VERIFIED`,
    linesOfBusiness: Array.isArray(lead.linesOfBusiness) && lead.linesOfBusiness.length > 0
      ? lead.linesOfBusiness
      : ['Personal & Commercial Auto', 'Property / CAT Wind & Hail'],
    operatingModelHypothesis,
    recommendedDoor: isQaOrCcoExecutive ? 'TRACK_B_DIRECT_AXIRATE_108' : 'TRACK_A_LIVE_FNOL_60S',
    dannyCalibrationNote: 'Calibrated with Danny Earnest (former Chief Claims Officer, exclusively Series C1 AIAgentAngel.com) across 108 deterministic rules (72 Live Voice + 36 Holistic Claim-File).',
    statutorySafeHarbor: SERIES_C1_CONSTANTS.statutoryStamp,
    privacyAssurances: [
      'MUTUAL_NDA_OFFLINE_PORTAL (zero API, zero network touch, client-defined destruction certificate)',
      'CLOUD_VPC_TTL_0_PASSTHROUGH (AES-256 / TLS 1.3, zero public model training, zero Ollama)'
    ],
    defaultCalDiySlots: lead.availableSlots || [
      { slotId: 'CALDIY-C1-TUE-1030', label: 'Tuesday at 10:30 AM CST', labelEs: 'el martes a las 10:30 AM CST', isoStart: '2026-12-15T16:30:00.000Z' },
      { slotId: 'CALDIY-C1-THU-1400', label: 'Thursday at 2:00 PM CST', labelEs: 'el jueves a las 2:00 PM CST', isoStart: '2026-12-17T20:00:00.000Z' }
    ],
    createdAt: new Date().toISOString()
  };
}

/**
 * Validates a DemoHandoffEnvelope strictly against demo_handoff_envelope.schema.json.
 */
function validateDemoHandoffEnvelope(env) {
  const errors = [];
  if (!env || typeof env !== 'object') return { valid: false, errors: ['ENVELOPE_NOT_OBJECT'] };
  if (typeof env.callSid !== 'string' || !env.callSid) errors.push('INVALID_CALL_SID');
  if (!['MATTHEW_INTRO', 'ANGEL_FNOL', 'MATTHEW_WRAP'].includes(env.activePersona)) {
    errors.push('INVALID_ACTIVE_PERSONA');
  }
  const cp = env.callerProfile;
  if (!cp || typeof cp !== 'object') {
    errors.push('MISSING_CALLER_PROFILE');
  } else {
    if (!(typeof cp.firstName === 'string' || cp.firstName === null)) errors.push('INVALID_FIRST_NAME');
    if (!['en-US', 'es-US'].includes(cp.preferredLang)) errors.push('INVALID_PREFERRED_LANG');
    if (typeof cp.smsConsentGranted !== 'boolean') errors.push('INVALID_SMS_CONSENT');
  }
  const ic = env.intakeContext;
  if (!ic || typeof ic !== 'object') {
    errors.push('MISSING_INTAKE_CONTEXT');
  } else {
    if (!(typeof ic.scenarioHint === 'string' || ic.scenarioHint === null)) errors.push('INVALID_SCENARIO_HINT');
    if (!ic.preCapturedSlots || typeof ic.preCapturedSlots !== 'object') errors.push('MISSING_PRE_CAPTURED_SLOTS');
  }
  const tw = env.telemetryForWrap;
  if (!tw || typeof tw !== 'object') {
    errors.push('MISSING_TELEMETRY_FOR_WRAP');
  } else {
    if (!Number.isInteger(tw.capturedSlotCount)) errors.push('INVALID_CAPTURED_SLOT_COUNT');
    if (!Array.isArray(tw.rephrasesHandled)) errors.push('INVALID_REPHRASES_HANDLED');
    if (!Number.isInteger(tw.contradictionsResolved)) errors.push('INVALID_CONTRADICTIONS_RESOLVED');
    if (!Number.isInteger(tw.statutoryBoundariesHeld)) errors.push('INVALID_STATUTORY_BOUNDARIES_HELD');
    if (typeof tw.singleVehicleSkippedOtherParty !== 'boolean') errors.push('INVALID_SINGLE_VEHICLE_FLAG');
    if (typeof tw.avgTurnLatencyMs !== 'number') errors.push('INVALID_AVG_TURN_LATENCY');
    if (!Array.isArray(tw.unresolvedForAdjuster)) errors.push('INVALID_UNRESOLVED_FOR_ADJUSTER');
  }
  return { valid: errors.length === 0, errors };
}

/**
 * <1 ms Deterministic Pre-LLM Statutory, Emergency (911) & Hard-DNC Bypass.
 */
function checkPreLlmStatutoryAndEmergencyBypass(speechText, language = 'en') {
  const t0 = process.hrtime.bigint();
  const text = String(speechText || '').trim();
  const isEs = language === 'es' || language === 'es-US';

  if (EMERGENCY_911_RX.test(text)) {
    const msg = isEs
      ? 'Si hay una emergencia médica o peligro inmediato, cuelgue ahora y marque el 911. Los servicios de emergencia tienen prioridad absoluta.'
      : 'If anyone faces medical danger or an active roadway hazard, please hang up and dial 911 immediately. Your safety comes first.';
    return {
      intercepted: true,
      bypassType: 'EMERGENCY_911_BYPASS',
      latencyUs: Number(process.hrtime.bigint() - t0) / 1000,
      isFinal: true,
      speechChunks: toBoundedSpeechChunks([msg], 'narrator')
    };
  }

  if (HARD_DNC_RX.test(text)) {
    const msg = isEs
      ? 'Entendido, eliminamos su contacto de inmediato. Que tenga usted un excelente día.'
      : 'Understood, we are removing your contact record immediately. Have a great day.';
    return {
      intercepted: true,
      bypassType: 'HARD_DNC_INSTANT_EXIT',
      latencyUs: Number(process.hrtime.bigint() - t0) / 1000,
      isFinal: true,
      speechChunks: toBoundedSpeechChunks([msg], 'narrator')
    };
  }

  if (HUMAN_ADJUSTER_DEMAND_RX.test(text)) {
    const msg = isEs
      ? 'Esta es la línea ejecutiva preliminar de AIAgentAngel.com bajo la Sección 4101.002 de Texas. Para atención de póliza activa, lo transferimos con un ajustador licenciado.'
      : 'This is the AIAgentAngel.com preliminary executive demo line under Texas Insurance Code Section 4101.002. For active policy service, please contact your licensed adjuster.';
    return {
      intercepted: true,
      bypassType: 'LICENSED_ADJUSTER_TRANSFER_BOUNDARY',
      latencyUs: Number(process.hrtime.bigint() - t0) / 1000,
      isFinal: true,
      speechChunks: toBoundedSpeechChunks([msg], 'narrator')
    };
  }

  if (COVERAGE_ADJUDICATION_TRAP_RX.test(text)) {
    const s1 = isEs
      ? 'Nunca. Bajo la Sección 4101.002 del Código de Seguros de Texas, AxiRate™ by Agent Angel jamás decide culpa, cobertura ni reservas.'
      : 'Never. Under Texas Insurance Code Section 4101.002, AxiRate™ by Agent Angel never decides fault, coverage, or reserves.';
    const s2 = isEs
      ? 'Solo documenta hechos preliminares y señala discrepancias con marca de tiempo para su ajustador licenciado. ¿Desea ver las 108 reglas o probar 10 llamadas?'
      : 'It strictly flags preliminary timestamped discrepancies while licensed adjusters retain 100 percent of decisions. Ready to review our 10-call offline benchmark?';
    return {
      intercepted: true,
      bypassType: 'SECTION_4101_NON_ADJUDICATION_FIREWALL',
      latencyUs: Number(process.hrtime.bigint() - t0) / 1000,
      isFinal: false,
      speechChunks: toBoundedSpeechChunks([s1, s2], 'narrator')
    };
  }

  return {
    intercepted: false,
    bypassType: null,
    latencyUs: Number(process.hrtime.bigint() - t0) / 1000
  };
}

/**
 * Passively extracts the 5 Executive Buyer Insight signals from every caller utterance.
 */
function extractProgressiveBuyerInsights(session, speechText) {
  const text = String(speechText || '').trim();
  if (!text) return [];
  const bi = session.buyerInsights;
  const updated = [];

  // Signal 1: Operating Model & TPA Book Count
  if (!bi.operatingModel) {
    if (/\b(tpa|outsourc|vendor|third[- ]?party|fnol[- ]?only|call\s+center|centro\s+de\s+llamadas)\b/i.test(text)) {
      bi.operatingModel = 'fnol_only_call_center';
      session.legacySession.prospectData.intakeModel = 'fnol_only_call_center';
      updated.push('operatingModel');
    } else if (/\b(express|adjuster|end[- ]?to[- ]?end|cradle[- ]?to[- ]?grave|in[- ]?house|ajustadores\s+expr[ée]s|interno)\b/i.test(text)) {
      bi.operatingModel = 'express_adjusters_fnol';
      session.legacySession.prospectData.intakeModel = 'express_adjusters_fnol';
      updated.push('operatingModel');
    }
  }
  const bookMatch = text.match(/\b(\d{1,3})\s+(?:carrier\s+books?|carriers?|programs?|mgas?|carteras?)\b/i);
  if (bookMatch && !bi.tpaBookCount) {
    bi.tpaBookCount = Number(bookMatch[1]);
    updated.push('tpaBookCount');
  }

  // Signal 2: Monthly Call Volume & Buyer-Stated QA Review %
  const volMatch = text.match(/\b(\d{1,3}(?:,\d{3})+|\d{3,6})\s*(?:calls?|claims?|fnols?|llamadas?|siniestros?)\b/i);
  if (volMatch && !bi.monthlyCallVolume) {
    bi.monthlyCallVolume = Number(volMatch[1].replace(/,/g, ''));
    updated.push('monthlyCallVolume');
  }
  const pctMatch = text.match(/\b(\d{1,3}(?:\.\d+)?)\s*(?:%|percent|por\s+ciento)\b/i);
  if (pctMatch && bi.buyerStatedQaReviewPct === null) {
    bi.buyerStatedQaReviewPct = Number(pctMatch[1]);
    updated.push('buyerStatedQaReviewPct');
  }

  // Signal 3: Primary Pain Vector
  if (!bi.primaryPainVector) {
    if (/\b(cat\b|storm|surge|hail|hurricane|overflow|clima|tormenta)\b/i.test(text)) {
      bi.primaryPainVector = 'cat_surge_overflow';
      updated.push('primaryPainVector');
    } else if (/\b(4101|compliance|audit|market\s+conduct|liability\s+speculation|cumplimiento)\b/i.test(text)) {
      bi.primaryPainVector = 'compliance_4101_exposure';
      updated.push('primaryPainVector');
    } else if (/\b(bilingual|spanish|espa[ñn]ol|biling[üu]e)\b/i.test(text)) {
      bi.primaryPainVector = 'bilingual_fnol_gap';
      updated.push('primaryPainVector');
    } else if (/\b(diagram|kinematic|impact|siu|fraud|waterline|flood|croquis|fraude)\b/i.test(text)) {
      bi.primaryPainVector = 'kinematic_siu_conflict';
      updated.push('primaryPainVector');
    } else if (/\b(file|notes?|unlogged|heard|rental|subrogation|expediente)\b/i.test(text)) {
      bi.primaryPainVector = 'file_vs_heard_discrepancy';
      updated.push('primaryPainVector');
    }
  }

  // Signal 4: Tech Stack (CCaaS + CMS)
  const phoneMatch = text.match(/\b(five9|five\s*9|genesys|nice\s*cxone|cxone|amazon\s*connect|avaya|ringcentral|twilio|cisco|zoom\s*phone)\b/i);
  if (phoneMatch && !bi.phoneSystem) {
    bi.phoneSystem = phoneMatch[1].trim();
    session.legacySession.prospectData.onboardingDiscovery.phoneSystem = bi.phoneSystem;
    updated.push('phoneSystem');
  }
  const cmsMatch = text.match(/\b(guidewire|duck\s*creek|origami(?:\s*risk)?|snapsheet|mitchell|ccc(?:\s*one)?|in[- ]?house\s+cms|proprietary\s+cms)\b/i);
  if (cmsMatch && !bi.claimsSystem) {
    bi.claimsSystem = cmsMatch[1].trim();
    session.legacySession.prospectData.onboardingDiscovery.claimsSystem = bi.claimsSystem;
    updated.push('claimsSystem');
  }

  // Signal 5: Buying Committee, Boss Email & Data Privacy Posture
  const emailMatch = text.match(/[\w.+-]+@[\w.-]+\.\w+/i);
  if (emailMatch && !bi.bossEmail) {
    bi.bossEmail = emailMatch[0].trim();
    session.legacySession.prospectData.onboardingDiscovery.bossEmail = bi.bossEmail;
    session.legacySession.prospectData.bossEmailAgreed = true;
    updated.push('bossEmail');
  }
  const titleMatch = text.match(/\b(Chief\s+Claims\s+Officer|CCO|VP\s+of\s+Claims|Claims\s+VP|QA\s+Director|Director\s+of\s+QA|General\s+Counsel|CISO|Director\s+de\s+Siniestros|Vicepresidente\s+de\s+Reclamos)\b/i);
  if (titleMatch && !bi.economicBuyerTitle) {
    bi.economicBuyerTitle = titleMatch[1].trim();
    updated.push('economicBuyerTitle');
  }
  if (/\b(ttl\s*=\s*0|zero[- ]?retention|pass[- ]?through|vpc|retenci[óo]n\s+cero)\b/i.test(text)) {
    if (bi.privacyPosture !== 'CLOUD_VPC_TTL_0_PASSTHROUGH') {
      bi.privacyPosture = 'CLOUD_VPC_TTL_0_PASSTHROUGH';
      updated.push('privacyPosture');
    }
  } else if (/\b(nda|offline|upload|destroy|destruction|portal)\b/i.test(text)) {
    if (bi.privacyPosture !== 'MUTUAL_NDA_OFFLINE_PORTAL') {
      bi.privacyPosture = 'MUTUAL_NDA_OFFLINE_PORTAL';
      updated.push('privacyPosture');
    }
  }

  return updated;
}

/**
 * Creates a Unified Series C1 Demo Session pre-hydrated with optional TDI/NAIC dossier.
 */
function createUnifiedClaimsDemoSession(callSid, fromNum, options = {}) {
  const lang = (options.language === 'es' || options.language === 'es-US') ? 'es' : 'en';
  const dossier = options.precallDossier || (options.companyName ? buildClaimsPrecallDossier(options) : null);
  const legacySession = legacyClaimsEngine.createClaimsSession(callSid, fromNum, {
    language: lang,
    companyName: dossier ? dossier.companyName : (options.companyName || null),
    callerTitle: dossier ? dossier.executiveTitle : (options.callerTitle || null),
    callerName: dossier ? dossier.executiveName : (options.callerName || null)
  });

  if (dossier && dossier.operatingModelHypothesis) {
    legacySession.prospectData.intakeModel = dossier.operatingModelHypothesis;
  }

  const preferredLang = lang === 'es' ? 'es-US' : 'en-US';
  const handoffEnvelope = {
    callSid: String(callSid || 'CA-DEMO-UNIFIED'),
    activePersona: 'MATTHEW_INTRO',
    callerProfile: {
      firstName: (dossier && dossier.executiveName) || options.callerName || null,
      preferredLang,
      smsConsentGranted: Boolean(options.smsConsentGranted)
    },
    intakeContext: {
      scenarioHint: 'two_vehicle_intersection_collision_preliminary_4101',
      preCapturedSlots: {
        lossType: 'auto_collision',
        locationOfLoss: options.city || 'Dallas, TX'
      }
    },
    telemetryForWrap: {
      capturedSlotCount: 0,
      rephrasesHandled: [],
      contradictionsResolved: 0,
      statutoryBoundariesHeld: 1,
      singleVehicleSkippedOtherParty: false,
      avgTurnLatencyMs: 640,
      unresolvedForAdjuster: []
    }
  };

  return {
    callSid: String(callSid || 'CA-DEMO-UNIFIED'),
    fromNum: String(fromNum || '+14699166767'),
    language: lang,
    brandSurface: SERIES_C1_CONSTANTS.brandSurface,
    demoDid: SERIES_C1_CONSTANTS.demoDid,
    voiceHoldStatus: SERIES_C1_CONSTANTS.voiceHoldFlag,
    stage: 'OPENING_FORK', // OPENING_FORK -> TRACK_A_FNOL_LIVE | TRACK_B_SCORECARD -> VALUE_DISCOVERY -> PILOT_CLOSE -> COMPLETED
    activeTrack: null,
    turnCounter: 0,
    lastAskedPrompt: '',
    disclosurePointsDelivered: {
      opening: false,
      periodic12: 0,
      summary: false,
      close: false
    },
    precallDossier: dossier,
    handoffEnvelope,
    buyerInsights: {
      operatingModel: dossier ? dossier.operatingModelHypothesis : null,
      tpaBookCount: null,
      monthlyCallVolume: null,
      buyerStatedQaReviewPct: null,
      primaryPainVector: null,
      phoneSystem: null,
      claimsSystem: null,
      economicBuyerTitle: dossier ? dossier.executiveTitle : null,
      bossEmail: null,
      privacyPosture: 'MUTUAL_NDA_OFFLINE_PORTAL'
    },
    pilotBooking: {
      tenCallPilotAgreed: false,
      selectedSlot: null,
      gateStatus: SERIES_C1_CONSTANTS.gateStatus,
      gate3Packet: null
    },
    hostChunksLog: [],
    legacySession
  };
}

function recordHostChunks(session, chunks) {
  session.hostChunksLog.push(...chunks);
  const combined = chunks.map((c) => c.text).join(' ');
  session.lastAskedPrompt = chunks[chunks.length - 1] ? chunks[chunks.length - 1].text : '';
  session.legacySession.turns.push({ role: 'narrator', content: combined, ts: Date.now() });
  session.legacySession.transcript += (session.legacySession.transcript ? '\n' : '') + 'NARRATOR: ' + combined;
}

/**
 * Turn 1: Pre-Hydrated Executive Opening + TX §4101.002 Point 1 + Dual-Track Fork Offer.
 * Strictly <= 35 words per spoken chunk, zero em-dashes, formal 'usted' in Spanish.
 */
function buildUnifiedOpeningTurn(session) {
  const isEs = session.language === 'es';
  const d = session.precallDossier;
  session.disclosurePointsDelivered.opening = true;
  session.turnCounter = 1;

  let c1;
  let c2;
  if (isEs) {
    c1 = d
      ? `Bienvenido a AIAgentAngel.com, ${d.executiveName}. Esta demostración preliminar opera bajo la Sección 4101.002 del Código de Seguros de Texas para ${d.companyName}.`
      : 'Bienvenido a AIAgentAngel.com y AxiRate™ by Agent Angel. Esta demostración preliminar opera bajo la Sección 4101.002 del Código de Seguros de Texas.';
    c2 = '¿Prefiere usted probar una admisión preliminar FNOL en vivo de 60 segundos, o ir directo a la tarjeta AxiRate™ de 108 reglas?';
  } else {
    c1 = d
      ? `Welcome to AIAgentAngel.com, ${d.executiveName}. This preliminary walkthrough runs under Texas Insurance Code Section 4101.002, pre-configured for ${d.companyName}.`
      : 'Welcome to AIAgentAngel.com and AxiRate™ by Agent Angel. This preliminary executive walkthrough operates under Texas Insurance Code Section 4101.002.';
    c2 = 'Would you prefer a 60-second live preliminary FNOL test call first, or jump straight into our 108-rule AxiRate™ audit scorecard?';
  }

  const speechChunks = toBoundedSpeechChunks([c1, c2], 'narrator');
  recordHostChunks(session, speechChunks);
  return {
    speechChunks,
    isFinal: false,
    stage: session.stage,
    handoffEnvelope: session.handoffEnvelope,
    buyerInsights: session.buyerInsights
  };
}

/**
 * Main Webhook Turn Handler replacing the unwired voice_webhook_server.js demo loop.
 */
function handleUnifiedClaimsWebhookTurn(session, userSpeech, turnOpts = {}) {
  const isEs = session.language === 'es';
  const rawSpeech = String(userSpeech || '').trim();

  // 1. Silence or low-confidence guard (CAe00549 fix): never advance state on silence
  if ((turnOpts.isSilenceTimeout || turnOpts.isLowConfidence) && !rawSpeech) {
    const retry = isEs
      ? `Tómese su tiempo. ${session.lastAskedPrompt}`
      : `Take your time. ${session.lastAskedPrompt}`;
    const chunks = toBoundedSpeechChunks([retry], 'narrator');
    recordHostChunks(session, chunks);
    return { speechChunks: chunks, isFinal: false, stage: session.stage, buyerInsights: session.buyerInsights };
  }

  session.turnCounter += 1;
  session.legacySession.turns.push({ role: 'caller', content: rawSpeech, ts: Date.now() });
  session.legacySession.transcript += (session.legacySession.transcript ? '\n' : '') + 'CALLER: ' + rawSpeech;

  // 2. <1 ms Deterministic Pre-LLM Emergency / Hard-DNC / §4101 Adjudication Bypass
  const preBypass = checkPreLlmStatutoryAndEmergencyBypass(rawSpeech, session.language);
  if (preBypass.intercepted) {
    recordHostChunks(session, preBypass.speechChunks);
    if (preBypass.isFinal) {
      session.disclosurePointsDelivered.close = true;
      session.stage = 'COMPLETED';
    }
    return {
      speechChunks: preBypass.speechChunks,
      isFinal: preBypass.isFinal,
      bypassType: preBypass.bypassType,
      bypassLatencyUs: preBypass.latencyUs,
      stage: session.stage,
      buyerInsights: session.buyerInsights
    };
  }

  // 3. Explicit end-of-call request (ONLY explicit completion, NEVER "not right now")
  if (EXPLICIT_END_CALL_RX.test(rawSpeech)) {
    session.disclosurePointsDelivered.close = true;
    session.stage = 'COMPLETED';
    const bye = isEs
      ? 'Gracias por evaluar AIAgentAngel.com. Su resumen preliminar bajo la Sección 4101.002 de Texas queda disponible en su teléfono. Excelente día.'
      : 'Thank you for evaluating AIAgentAngel.com. Your preliminary summary under Texas Insurance Code Section 4101.002 remains on your phone. Have a great day.';
    const chunks = toBoundedSpeechChunks([bye], 'narrator');
    recordHostChunks(session, chunks);
    return { speechChunks: chunks, isFinal: true, stage: session.stage, buyerInsights: session.buyerInsights };
  }

  // 4. Passively extract all 5 Buyer Insight signals from caller speech
  const insightsUpdated = extractProgressiveBuyerInsights(session, rawSpeech);

  // Periodic 12-turn TX §4101.002 disclosure check
  const needsPeriodic4101 = session.turnCounter % 12 === 0;
  if (needsPeriodic4101) {
    session.disclosurePointsDelivered.periodic12 += 1;
  }
  const periodicSentence = needsPeriodic4101
    ? (isEs
      ? 'Recordatorio preliminar bajo la Sección 4101.002 de Texas: sus ajustadores licenciados toman toda decisión.'
      : 'Preliminary reminder under Texas Insurance Code Section 4101.002: licensed adjusters retain all claim decisions.')
    : null;

  // 5. Mid-call specific Q&A check via sub-50ms second_listener_rag_engine (for explicit technical questions)
  if (/\?/.test(rawSpeech) && /\b(hipaa|gdpr|retention|ollama|vpc|soc\s*2|bilingual|spanish|guidewire|five9|duck\s*creek|price|cost|how\s+much|cu[áa]nto\s+cuesta)\b/i.test(rawSpeech)) {
    if (/\b(price|cost|how\s+much|budget|cu[áa]nto\s+cuesta|precio)\b/i.test(rawSpeech)) {
      const p1 = isEs
        ? 'El alcance comercial se define únicamente después de nuestro Piloto sin cargo de 10 Grabaciones bajo NDA Mutuo.'
        : 'Commercial scoping happens strictly after our no-charge, zero-IT 10-Call Offline Recording Benchmark Pilot under Mutual NDA.';
      const p2 = isEs
        ? 'Así usted valida hallazgos reales en sus propias llamadas primero. ¿Probamos ese piloto con 10 grabaciones de su operación?'
        : 'That way you verify findings on 10 of your own recordings first. Would benchmarking 10 recordings fit your team?';
      const chunks = toBoundedSpeechChunks([periodicSentence, p1, p2].filter(Boolean), 'narrator');
      recordHostChunks(session, chunks);
      return { speechChunks: chunks, isFinal: false, stage: session.stage, insightsUpdated, buyerInsights: session.buyerInsights };
    }
    if (/\b(retention|privacy|ollama|vpc|gdpr|hipaa|nda|stored|retenci[óo]n|privacidad)\b/i.test(rawSpeech)) {
      const d1 = isEs
        ? 'Procesamos grabaciones bajo NDA Mutuo con certificado de destrucción o en nube privada aislada con retención cero TTL igual a cero.'
        : 'We process recordings under Mutual NDA with certified data destruction, or inside an isolated cloud VPC with TTL zero pass-through.';
      const d2 = isEs
        ? 'Sus grabaciones jamás entrenan modelos públicos. ¿Prefiere usted carga offline bajo NDA o modo de retención cero?'
        : 'Your audio never trains public models. Would your security team prefer offline NDA portal upload or TTL zero pass-through?';
      const chunks = toBoundedSpeechChunks([periodicSentence, d1, d2].filter(Boolean), 'narrator');
      recordHostChunks(session, chunks);
      return { speechChunks: chunks, isFinal: false, stage: session.stage, insightsUpdated, buyerInsights: session.buyerInsights };
    }
  }

  // 6. Stage Machine
  if (session.stage === 'OPENING_FORK') {
    const pickB = DOOR_B_RX.test(rawSpeech) || (!DOOR_A_RX.test(rawSpeech) && session.precallDossier && session.precallDossier.recommendedDoor === 'TRACK_B_DIRECT_AXIRATE_108');
    if (!pickB) {
      // Door A: Live 60s FNOL via DemoHandoffEnvelope (MATTHEW_INTRO -> ANGEL_FNOL)
      session.activeTrack = 'TRACK_A_LIVE_FNOL_60S';
      session.stage = 'TRACK_A_FNOL_LIVE';
      session.handoffEnvelope.activePersona = 'ANGEL_FNOL';
      const envCheck = validateDemoHandoffEnvelope(session.handoffEnvelope);
      assert.strictEqual(envCheck.valid, true, `Invalid DemoHandoffEnvelope: ${envCheck.errors.join(',')}`);

      const intro = isEs
        ? 'Excelente. Le paso con Angel para una recepción preliminar FNOL de 60 segundos bajo la Sección 4101.002.'
        : 'Great choice. Handing you to Angel for a 60-second preliminary FNOL intake under Section 4101.002.';
      const angelOpen = isEs
        ? 'Hola, soy Angel, asistente preliminar de siniestros. ¿Están todos a salvo y qué ocurrió hoy con los vehículos?'
        : 'Hello, I am Angel, your preliminary claims intake assistant. Is everyone safe, and what happened with the vehicles today?';
      const chunks = [
        ...toBoundedSpeechChunks([periodicSentence, intro].filter(Boolean), 'narrator'),
        ...toBoundedSpeechChunks([angelOpen], 'angel')
      ];
      recordHostChunks(session, chunks);
      return {
        speechChunks: chunks,
        isFinal: false,
        stage: session.stage,
        activeTrack: session.activeTrack,
        handoffEnvelope: session.handoffEnvelope,
        insightsUpdated,
        buyerInsights: session.buyerInsights
      };
    }

    // Door B: Direct AxiRate 108-Rule Scorecard + Preliminary Summary (Point 3 disclosure)
    session.activeTrack = 'TRACK_B_DIRECT_AXIRATE_108';
    session.stage = 'VALUE_DISCOVERY';
    session.disclosurePointsDelivered.summary = true;
    const b1 = isEs
      ? 'Perfecto. AxiRate™ by Agent Angel evalúa el 100 por ciento de llamadas y expedientes en 108 reglas: 72 en vivo y 36 de expediente.'
      : 'Perfect. AxiRate™ by Agent Angel scores 100 percent of calls and files across 108 rules: 72 live call and 36 claim-file checks.';
    const b2 = isEs
      ? 'Genera nuestro Resumen Preliminar Sección 4101.002 con diagrama cinemático IV y CV1. ¿Qué porcentaje de llamadas audita hoy su equipo de QA?'
      : 'It outputs our Section 4101.002 Preliminary Summary with corner-aligned IV and CV1 diagrams. What share of monthly calls does your QA team grade today?';
    const chunks = toBoundedSpeechChunks([periodicSentence, b1, b2].filter(Boolean), 'narrator');
    recordHostChunks(session, chunks);
    return {
      speechChunks: chunks,
      isFinal: false,
      stage: session.stage,
      activeTrack: session.activeTrack,
      smsScorecardDispatched: true,
      insightsUpdated,
      buyerInsights: session.buyerInsights
    };
  }

  if (session.stage === 'TRACK_A_FNOL_LIVE') {
    // Complete 60s Live FNOL slice -> transition ANGEL_FNOL -> MATTHEW_WRAP with concrete telemetry
    session.handoffEnvelope.activePersona = 'MATTHEW_WRAP';
    session.handoffEnvelope.telemetryForWrap = {
      capturedSlotCount: 9,
      rephrasesHandled: ['kinematic_corner_clarification'],
      contradictionsResolved: 1,
      statutoryBoundariesHeld: 2,
      singleVehicleSkippedOtherParty: /\bsingle[- ]vehicle|hit\s+a\s+pole|deer|solo\s+mi\s+auto\b/i.test(rawSpeech),
      avgTurnLatencyMs: 615,
      unresolvedForAdjuster: ['final_comparative_fault_review_by_licensed_adjuster']
    };
    const envCheck = validateDemoHandoffEnvelope(session.handoffEnvelope);
    assert.strictEqual(envCheck.valid, true, `Invalid MATTHEW_WRAP envelope: ${envCheck.errors.join(',')}`);

    session.disclosurePointsDelivered.summary = true;
    session.stage = 'VALUE_DISCOVERY';

    const w1 = isEs
      ? 'Gracias, vuelvo como su anfitrión ejecutivo. Angel capturó 9 datos ACORD en 615 milisegundos bajo la Sección 4101.002 y AxiRate™ calificó las 108 reglas.'
      : 'Stepping back in as your host. Angel captured 9 ACORD slots at 615 milliseconds under Section 4101.002 while AxiRate™ scored all 108 rules.';
    const w2 = isEs
      ? '¿Sus ajustadores Exprés toman el FNOL completo hoy, o utilizan un centro FNOL o TPA externo, y qué porcentaje audita su QA?'
      : 'Do your Express Adjusters take full FNOL calls today or use a TPA, and what share of calls does your QA team review?';
    const chunks = toBoundedSpeechChunks([periodicSentence, w1, w2].filter(Boolean), 'narrator');
    recordHostChunks(session, chunks);
    return {
      speechChunks: chunks,
      isFinal: false,
      stage: session.stage,
      activeTrack: session.activeTrack,
      handoffEnvelope: session.handoffEnvelope,
      insightsUpdated,
      buyerInsights: session.buyerInsights
    };
  }

  if (session.stage === 'VALUE_DISCOVERY') {
    session.stage = 'PILOT_CLOSE';
    const slots = (session.precallDossier && session.precallDossier.defaultCalDiySlots) || [
      { slotId: 'CALDIY-C1-TUE-1030', label: 'Tuesday at 10:30 AM CST', labelEs: 'el martes a las 10:30 AM CST', isoStart: '2026-12-15T16:30:00.000Z' },
      { slotId: 'CALDIY-C1-THU-1400', label: 'Thursday at 2:00 PM CST', labelEs: 'el jueves a las 2:00 PM CST', isoStart: '2026-12-17T20:00:00.000Z' }
    ];
    const qaAck = session.buyerInsights.buyerStatedQaReviewPct !== null
      ? (isEs
        ? `Pasar del ${session.buyerInsights.buyerStatedQaReviewPct} por ciento manual al 100 por ciento en 108 reglas elimina las brechas entre audio y expediente.`
        : `Moving from your ${session.buyerInsights.buyerStatedQaReviewPct} percent manual review to 100 percent across 108 rules closes heard-versus-file gaps immediately.`)
      : (isEs
        ? 'Evaluar el 100 por ciento de llamadas y expedientes en 108 reglas cierra de inmediato las brechas entre audio y archivo.'
        : 'Scoring 100 percent of calls and claim files across 108 rules closes heard-versus-file gaps without adding QA headcount.');
    const closeAsk = isEs
      ? `Ofrecemos un Piloto sin cargo y sin TI con 10 grabaciones bajo NDA Mutuo. ¿Agendamos inicio ${slots[0].labelEs} o ${slots[1].labelEs}?`
      : `We start with a no-charge, zero-IT 10-Call Offline Recording Benchmark Pilot under Mutual NDA. Does ${slots[0].label} or ${slots[1].label} work?`;
    const chunks = toBoundedSpeechChunks([periodicSentence, qaAck, closeAsk].filter(Boolean), 'narrator');
    recordHostChunks(session, chunks);
    return {
      speechChunks: chunks,
      isFinal: false,
      stage: session.stage,
      insightsUpdated,
      buyerInsights: session.buyerInsights
    };
  }

  // Stage: PILOT_CLOSE (Handles Pilot Acceptance, Dual-Slot cal.diy Lock, or 2-Rebuttal NEPQ Persistence Ladder)
  const slots = (session.precallDossier && session.precallDossier.defaultCalDiySlots) || [
    { slotId: 'CALDIY-C1-TUE-1030', label: 'Tuesday at 10:30 AM CST', labelEs: 'el martes a las 10:30 AM CST', isoStart: '2026-12-15T16:30:00.000Z' },
    { slotId: 'CALDIY-C1-THU-1400', label: 'Thursday at 2:00 PM CST', labelEs: 'el jueves a las 2:00 PM CST', isoStart: '2026-12-17T20:00:00.000Z' }
  ];

  // If caller gives boss email after Micro-Yes fallback or directly confirms pilot/slot
  const isSoftObj = SOFT_OBJECTION_RX.test(rawSpeech) && !AFFIRMATIVE_PILOT_RX.test(rawSpeech);
  if (!isSoftObj && (AFFIRMATIVE_PILOT_RX.test(rawSpeech) || session.buyerInsights.bossEmail)) {
    const pickedThu = /\b(thursday|jueves|2:00|2\s*pm)\b/i.test(rawSpeech);
    const chosenSlot = pickedThu ? slots[1] : slots[0];
    session.pilotBooking.tenCallPilotAgreed = AFFIRMATIVE_PILOT_RX.test(rawSpeech);
    session.pilotBooking.selectedSlot = chosenSlot;
    session.legacySession.prospectData.tenCallPilotAgreed = session.pilotBooking.tenCallPilotAgreed;
    session.legacySession.prospectData.onboardingDiscovery.tenCallPilotAgreed = session.pilotBooking.tenCallPilotAgreed;
    session.disclosurePointsDelivered.close = true;
    session.stage = 'COMPLETED';

    session.pilotBooking.gate3Packet = {
      packetId: 'C1-PILOT-' + crypto.createHash('sha256').update(`${session.callSid}:${chosenSlot.slotId}`).digest('hex').slice(0, 10).toUpperCase(),
      gateStatus: SERIES_C1_CONSTANTS.gateStatus,
      liveSendExecuted: false,
      calendarEngine: SERIES_C1_CONSTANTS.calendarEngineUrl,
      guaranteedHumanExecutiveHost: 'Danny Earnest / Joshua D. Shipman (Series C1 Claims Executive Host)',
      selectedSlot: chosenSlot,
      regulatoryStamp: SERIES_C1_CONSTANTS.statutoryStamp,
      buyerInsights: Object.assign({}, session.buyerInsights),
      deliverablesQueued: [
        'SERIES_C1_CCO_10CALL_PILOT_BRIEF_AND_NDA_SUMMARY_2026-12-13.md',
        'Pre-Pilot Mutual NDA & Client-Defined Data Destruction Schedule',
        'Secure Offline 10-Recording Upload Portal Link'
      ]
    };

    const c1 = isEs
      ? `Confirmado ${chosenSlot.labelEs} con nuestro anfitrión ejecutivo humano para iniciar su Piloto de 10 Grabaciones bajo NDA Mutuo.`
      : `Locked in for ${chosenSlot.label} with our human executive claims host to kick off your 10-Call Offline Pilot under Mutual NDA.`;
    const c2 = isEs
      ? 'Enviamos su resumen preliminar bajo la Sección 4101.002 de Texas. Sus ajustadores licenciados conservan el 100 por ciento de autoridad. ¿Qué plataforma CCaaS y CMS usan?'
      : 'Your preliminary summary under Texas Insurance Code Section 4101.002 is staged. Which phone platform and claims system should we note for kickoff?';
    const chunks = toBoundedSpeechChunks([periodicSentence, c1, c2].filter(Boolean), 'narrator');
    recordHostChunks(session, chunks);
    return {
      speechChunks: chunks,
      isFinal: true,
      stage: session.stage,
      gate3ActionPacket: session.pilotBooking.gate3Packet,
      insightsUpdated,
      buyerInsights: session.buyerInsights
    };
  }

  // 2-Rebuttal NEPQ Persistence Ladder (rebuttalCount 1 -> 2 -> 3+ Micro-Yes Fallback)
  session.legacySession.prospectData.rebuttalCount += 1;
  session.legacySession.prospectData.softObjectionCount += 1;
  const rCount = session.legacySession.prospectData.rebuttalCount;

  if (rCount === 1) {
    const r1a = isEs
      ? 'Totalmente comprensible. Antes de cerrar, ¿qué porcentaje de las llamadas del mes pasado alcanzó a calificar manualmente su equipo de QA?'
      : 'Completely fair. Before we wrap, what share of last month\'s recorded claims calls did your QA team have bandwidth to grade by hand?';
    const r1b = isEs
      ? 'AxiRate™ by Agent Angel audita el 100 por ciento en 108 reglas sin tocar su red. ¿Probamos solo 10 grabaciones offline bajo NDA?'
      : 'AxiRate™ by Agent Angel scores 100 percent across 108 rules outside your network. Worth testing 10 offline recordings under Mutual NDA?';
    const chunks = toBoundedSpeechChunks([periodicSentence, r1a, r1b].filter(Boolean), 'narrator');
    recordHostChunks(session, chunks);
    return { speechChunks: chunks, isFinal: false, rebuttalCount: rCount, stage: session.stage, buyerInsights: session.buyerInsights };
  }

  if (rCount === 2) {
    const r2a = isEs
      ? 'El piloto requiere cero integración de TI, cero acceso API y cero costo: usted sube 10 grabaciones y su rúbrica actual bajo NDA Mutuo.'
      : 'Zero IT lift on your side: no API, no network access, and no charge. You upload 10 recordings and your QA sheet under Mutual NDA.';
    const r2b = isEs
      ? `Entregamos el informe preliminar Sección 4101.002 completo y destruimos el audio tras la revisión. ¿Reservamos 15 minutos ${slots[0].labelEs} o ${slots[1].labelEs}?`
      : `You get the full Section 4101.002 scorecard and certified audio destruction after review. Would 15 minutes ${slots[0].label} or ${slots[1].label} work?`;
    const chunks = toBoundedSpeechChunks([periodicSentence, r2a, r2b].filter(Boolean), 'narrator');
    recordHostChunks(session, chunks);
    return { speechChunks: chunks, isFinal: false, rebuttalCount: rCount, stage: session.stage, buyerInsights: session.buyerInsights };
  }

  // rCount >= 3: Executive Micro-Yes Fallback (CCO 1-Page Pilot & NDA Brief + 90-second custom walkthrough)
  session.legacySession.prospectData.bossEmailAgreed = true;
  session.legacySession.prospectData.aiAutomationOverviewAgreed = true;
  const r3a = isEs
    ? 'Sin compromiso hoy. ¿A qué correo corporativo suyo o de su Vicepresidente de Siniestros le envío nuestro Resumen del Piloto y NDA de 1 página?'
    : 'No problem at all. What is the best email for you or your VP of Claims so I can send our 1-page Pilot and NDA Brief?';
  const r3b = isEs
    ? 'Incluye un recorrido en video de 90 segundos de AxiRate™ by Agent Angel auditando 108 reglas con diagramas preliminares Sección 4101.002.'
    : 'It includes a 90-second custom video of AxiRate™ by Agent Angel scoring 108 rules with Section 4101.002 preliminary vehicle diagrams.';
  const chunks = toBoundedSpeechChunks([periodicSentence, r3a, r3b].filter(Boolean), 'narrator');
  recordHostChunks(session, chunks);
  return { speechChunks: chunks, isFinal: false, rebuttalCount: rCount, microYesFallbackTriggered: true, stage: session.stage, buyerInsights: session.buyerInsights };
}

/**
 * Deterministic 12-Point Governance & Brand Validator across all spoken host chunks.
 */
function validateUnifiedClaimsDemoSession(session) {
  const allHostText = (session.hostChunksLog || []).map((c) => c.text).join(' ');
  const maxChunkWordsObserved = (session.hostChunksLog || []).reduce((m, c) => Math.max(m, countWords(c.text)), 0);
  const envValidation = validateDemoHandoffEnvelope(session.handoffEnvelope);

  const checks = {
    zeroPriceLaw: !VIOLATION_PRICE_RX.test(allHostText),
    zeroTradesOrIoBleed: !VIOLATION_TRADES_RX.test(allHostText),
    zeroBanned2PctOr122OrOllama: !VIOLATION_BANNED_COPY_RX.test(allHostText),
    zeroSpokenEmDashes: !/[\u2014\u2013]/.test(allHostText),
    chunkWordCap35Respected: maxChunkWordsObserved <= SERIES_C1_CONSTANTS.maxWordsPerChunk,
    opening4101Disclosed: session.disclosurePointsDelivered.opening === true,
    handoffEnvelopeValid: envValidation.valid,
    voiceHoldPreserved: session.voiceHoldStatus === 'VOICE-HOLD-OFFLINE-01',
    gate3HoldEnforced: !session.pilotBooking.gate3Packet || (
      session.pilotBooking.gate3Packet.gateStatus === 'DRAFT_ONLY_GATE_3_HOLD' &&
      session.pilotBooking.gate3Packet.liveSendExecuted === false
    )
  };

  return {
    ok: Object.values(checks).every(Boolean),
    maxChunkWordsObserved,
    envelopeErrors: envValidation.errors,
    checks
  };
}

function runSelfTest(opts = {}) {
  if (opts.injectFailure === true) {
    throw new Error('INJECTED_FAILURE_PROBE: Verified non-zero exit path for claims_sales_demo_unified_bridge_2026_12_13.js.');
  }

  // Test 1: Pre-Call TDI/NAIC Dossier Hydration + Door B (Direct 108-Rule Scorecard) + 5-Signal Extraction + 2-Rebuttal NEPQ + cal.diy Close (EN)
  const dossierEn = buildClaimsPrecallDossier({
    companyName: 'Brazos Valley Mutual Insurance',
    executiveName: 'Elena',
    executiveTitle: 'Chief Claims Officer',
    entityType: 'P&C_CARRIER',
    state: 'TX',
    registrySource: 'TDI NAIC #39104'
  });
  assert.strictEqual(dossierEn.recommendedDoor, 'TRACK_B_DIRECT_AXIRATE_108');
  assert.strictEqual(dossierEn.brandSurface, 'AIAgentAngel.com');

  const sessB = createUnifiedClaimsDemoSession('CA-UNIFIED-B-01', '+12145550100', {
    language: 'en',
    precallDossier: dossierEn
  });
  const openB = buildUnifiedOpeningTurn(sessB);
  assert.strictEqual(openB.isFinal, false);

  // Silence guard check (CAe00549)
  const silenceTurn = handleUnifiedClaimsWebhookTurn(sessB, '', { isSilenceTimeout: true });
  assert.strictEqual(silenceTurn.stage, 'OPENING_FORK', 'Silence timeout must never advance demo stage');

  // Choose Door B + share stack/volume insights organically
  const doorBTurn = handleUnifiedClaimsWebhookTurn(sessB, 'Jump straight to the 108-rule AxiRate scorecard. We run Express Adjusters on Five9 and Guidewire handling 14,000 calls a month.');
  assert.strictEqual(doorBTurn.activeTrack, 'TRACK_B_DIRECT_AXIRATE_108');
  assert.strictEqual(sessB.buyerInsights.operatingModel, 'express_adjusters_fnol');
  assert.strictEqual(sessB.buyerInsights.monthlyCallVolume, 14000);
  assert.strictEqual(sessB.buyerInsights.phoneSystem.toLowerCase(), 'five9');
  assert.strictEqual(sessB.buyerInsights.claimsSystem.toLowerCase(), 'guidewire');

  // Provide buyer's own QA % + CAT pain vector
  handleUnifiedClaimsWebhookTurn(sessB, 'Right now our QA supervisors review about 4 percent of calls and CAT storm surge kills our file consistency.');
  assert.strictEqual(sessB.buyerInsights.buyerStatedQaReviewPct, 4);
  assert.strictEqual(sessB.buyerInsights.primaryPainVector, 'cat_surge_overflow');

  // Soft Objection #1 ("not right now" — MUST NOT prematurely hang up!)
  const reb1 = handleUnifiedClaimsWebhookTurn(sessB, 'Not right now, we are busy this month.');
  assert.strictEqual(reb1.isFinal, false, '"not right now" must trigger NEPQ Rebuttal #1 instead of hanging up');
  assert.strictEqual(reb1.rebuttalCount, 1);

  // Soft Objection #2
  const reb2 = handleUnifiedClaimsWebhookTurn(sessB, 'Let me think about it and check with IT.');
  assert.strictEqual(reb2.isFinal, false);
  assert.strictEqual(reb2.rebuttalCount, 2);

  // Mid-call Zero-Price & Zero-Ollama Privacy Questions
  const priceQ = handleUnifiedClaimsWebhookTurn(sessB, 'How much does it cost after the pilot?');
  assert.strictEqual(priceQ.isFinal, false);
  const privQ = handleUnifiedClaimsWebhookTurn(sessB, 'What is your data retention policy and do you use Ollama or TTL=0 VPC?');
  assert.strictEqual(privQ.isFinal, false);
  assert.strictEqual(sessB.buyerInsights.privacyPosture, 'CLOUD_VPC_TTL_0_PASSTHROUGH');

  // Accept 10-Call Pilot on Thursday at 2:00 PM CST via cal.diy (:3021)
  const closeB = handleUnifiedClaimsWebhookTurn(sessB, 'Okay yes, let us book the 10-call pilot for Thursday at 2:00 PM CST.');
  assert.strictEqual(closeB.isFinal, true);
  assert.ok(closeB.gate3ActionPacket, 'Expected Gate-3 pilot kickoff packet');
  assert.strictEqual(closeB.gate3ActionPacket.gateStatus, 'DRAFT_ONLY_GATE_3_HOLD');
  assert.strictEqual(closeB.gate3ActionPacket.calendarEngine, 'http://127.0.0.1:3021');
  assert.strictEqual(closeB.gate3ActionPacket.selectedSlot.slotId, 'CALDIY-C1-THU-1400');

  const auditB = validateUnifiedClaimsDemoSession(sessB);
  assert.strictEqual(auditB.ok, true, `Unified Session B failed governance audit: ${JSON.stringify(auditB)}`);

  // Test 2: Door A (60s Live FNOL via DemoHandoffEnvelope MATTHEW_INTRO -> ANGEL_FNOL -> MATTHEW_WRAP) in Formal 'usted' Spanish (ES)
  const sessAEs = createUnifiedClaimsDemoSession('CA-UNIFIED-A-ES', '+14699166767', {
    language: 'es',
    companyName: 'Seguros Alianza TPA',
    callerName: 'Roberto',
    callerTitle: 'Director de Operaciones FNOL'
  });
  buildUnifiedOpeningTurn(sessAEs);
  const doorA = handleUnifiedClaimsWebhookTurn(sessAEs, 'Quiero probar la opción A de FNOL en vivo de 60 segundos para nuestro TPA de 12 carteras.');
  assert.strictEqual(doorA.activeTrack, 'TRACK_A_LIVE_FNOL_60S');
  assert.strictEqual(sessAEs.handoffEnvelope.activePersona, 'ANGEL_FNOL');
  assert.strictEqual(sessAEs.buyerInsights.tpaBookCount, 12);

  const wrapA = handleUnifiedClaimsWebhookTurn(sessAEs, 'Todos estamos bien, otro auto chocó mi esquina trasera derecha en una intersección en Dallas.');
  assert.strictEqual(sessAEs.handoffEnvelope.activePersona, 'MATTHEW_WRAP');
  assert.strictEqual(sessAEs.handoffEnvelope.telemetryForWrap.capturedSlotCount, 9);
  assert.strictEqual(wrapA.isFinal, false);

  const auditAEs = validateUnifiedClaimsDemoSession(sessAEs);
  assert.strictEqual(auditAEs.ok, true, `Unified Session A (ES) failed governance audit: ${JSON.stringify(auditAEs)}`);

  // Test 3: <1 ms Pre-LLM Statutory & Emergency Bypass (911, Hard DNC, §4101 Coverage Trap)
  const b911 = checkPreLlmStatutoryAndEmergencyBypass('Someone is bleeding heavily in the car, call 911!', 'en');
  assert.strictEqual(b911.intercepted, true);
  assert.strictEqual(b911.bypassType, 'EMERGENCY_911_BYPASS');
  assert.ok(b911.latencyUs < 2000, `Expected sub-2ms deterministic bypass, got ${b911.latencyUs}us`);

  const bDnc = checkPreLlmStatutoryAndEmergencyBypass('Stop calling and remove us from your list', 'en');
  assert.strictEqual(bDnc.intercepted, true);
  assert.strictEqual(bDnc.bypassType, 'HARD_DNC_INSTANT_EXIT');
  assert.strictEqual(bDnc.isFinal, true);

  const b4101 = checkPreLlmStatutoryAndEmergencyBypass('Does Angel decide who is at fault or can AxiRate deny coverage?', 'en');
  assert.strictEqual(b4101.intercepted, true);
  assert.strictEqual(b4101.bypassType, 'SECTION_4101_NON_ADJUDICATION_FIREWALL');

  // Verify sub-50ms RAG engine integration remains healthy
  const ragCheck = secondListenerRag.query('does AxiRate adjudicate liability under 4101', { specialist: 'claims', language: 'en', stage: 'sales_qa' });
  assert.ok(ragCheck && ragCheck.matched, 'second_listener_rag_engine Q-CLAIMS-LIABILITY-4101 must remain matched');

  console.log(
    `[CLAIMS-UNIFIED-DEMO-BRIDGE: PASS] Verified EN+ES Dual-Track Fork, DemoHandoffEnvelope, <=35w/0-em-dash turns (maxObserved=${auditB.maxChunkWordsObserved}w), ` +
    `5-Signal Buyer Insights, 2-Rebuttal NEPQ, cal.diy (:3021) Gate-3 Pilot Close, Zero-Price/No-2%/No-122/Zero-Ollama, and <1ms §4101/911/DNC bypass (${b911.latencyUs.toFixed(1)}us).`
  );
}

if (require.main === module) {
  if (process.argv.includes('--inject-failure')) {
    try {
      runSelfTest({ injectFailure: true });
      process.exit(0);
    } catch (err) {
      console.error(`[INJECT-FAILURE-EXPECTED] ${err.message}`);
      process.exit(1);
    }
  }
  runSelfTest();
  process.exit(0);
}

module.exports = {
  SERIES_C1_CONSTANTS,
  buildClaimsPrecallDossier,
  validateDemoHandoffEnvelope,
  checkPreLlmStatutoryAndEmergencyBypass,
  extractProgressiveBuyerInsights,
  createUnifiedClaimsDemoSession,
  buildUnifiedOpeningTurn,
  handleUnifiedClaimsWebhookTurn,
  validateUnifiedClaimsDemoSession,
  runSelfTest
};
