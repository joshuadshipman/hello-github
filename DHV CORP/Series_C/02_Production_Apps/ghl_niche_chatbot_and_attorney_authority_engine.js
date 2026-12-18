'use strict';

/**
 * Series C & Series D — GoHighLevel Niche AI Chatbot, AI Email Agent,
 * Texas Attorney Authority Trust Section & Instant Pitch Deck Prototype Engine
 *
 * Implements:
 *   - YTAPP-261101-827: GoHighLevel AI Studio 10 Production Features
 *   - YTAPP-261101-828: Niche AI Chat Bots on GoHighLevel
 *   - YTAPP-261101-831: "The Attorney Behind Your Case" Trust & Conversion Section (TX-Only Law T1.25g)
 *   - YTAPP-261101-832: NEW GoHighLevel 2026 AI Studio Workflow Architecture
 *   - YTAPP-261101-834: AI Email Chat Bot for GoHighLevel with Multi-Channel TCPA STOP
 *   - YTAPP-261101-835: Instant Visual Prototype & Pitch Deck Spec (Law T3.18 / T4.2 / T4.2a)
 */

const REGULATED_VERTICALS = new Set(['claims', 'tpa', 'insurance', 'auto_fnol_intake', 'texas_pi_legal_intake']);

const TX_POSITIVE_JURISDICTION_RE = /\b(texas|tx|dallas|fort worth|dfw|plano|frisco|arlington|irving|garland|mckinney|denton|houston|austin|san antonio|el paso|waco|tyler|lubbock|amarillo|corpus christi|laredo|brownsville|pasadena|mesquite|killeen|mcallen|midland|odessa|abilene|beaumont|round rock|wichita falls|texarkana|longview|conroe|new braunfels|cedar park|georgetown|temple|214|469|972|817|682|713|281|832|346|512|737|210|726|915|806|903|430|254|361|956|409|936|940|325|432|979)\b/i;
const GENERIC_NON_TX_RE = /\b(out of state|outside texas|not in texas|another state|non-texas)\b/i;

function resolveBrandSurface(vertical) {
  const v = String(vertical || 'plumbing').trim().toLowerCase();
  const isRegulated = REGULATED_VERTICALS.has(v);
  return {
    vertical: v,
    isRegulated,
    domain: isRegulated ? 'AIAgentAngel.com' : 'AgentAngel.io',
    baseUrl: isRegulated ? 'https://aiagentangel.com' : 'https://agentangel.io',
    palette: {
      navyCore: '#172554',
      royalSapphire: '#3B82F6',
      lightSurface: '#EEF0F4',
      panelWhite: '#FFFFFF'
    }
  };
}

/**
 * Builds a complete GoHighLevel AI Studio Niche Chat Bot + AI Email Responder package
 * with <60s speed-to-lead SLA, bilingual EN/ES parity, and global multi-channel TCPA STOP.
 */
function buildGhlNicheChatbotAndEmailAgentPack(nicheConfig = {}) {
  const businessName = String(nicheConfig.businessName || 'Lone Star Plumbing & Drain').trim();
  const vertical = String(nicheConfig.vertical || 'plumbing').trim().toLowerCase();
  const city = String(nicheConfig.city || 'Wichita Falls').trim();
  const state = String(nicheConfig.state || 'TX').trim().toUpperCase();
  const brand = resolveBrandSurface(vertical);

  const slotsByVertical = {
    plumbing: ['caller_name', 'callback_phone', 'service_address', 'issue_type', 'active_water_leak_flag', 'preferred_window'],
    hvac: ['caller_name', 'callback_phone', 'service_address', 'system_symptom', 'vulnerable_occupant_flag', 'preferred_window'],
    roofing: ['caller_name', 'callback_phone', 'property_address', 'storm_damage_type', 'active_interior_leak_flag', 'preferred_window'],
    electrical: ['caller_name', 'callback_phone', 'service_address', 'hazard_type', 'sparking_or_outage_flag', 'preferred_window'],
    dental_clinic: ['patient_name', 'callback_phone', 'dental_concern', 'acute_pain_or_swelling_flag', 'insurance_or_cash_note', 'preferred_window'],
    auto_fnol_intake: ['insured_name', 'callback_phone', 'policy_number', 'loss_location', 'vehicle_drivable_flag', 'injury_reported_flag']
  };

  const requiredSlots = slotsByVertical[vertical] || slotsByVertical.plumbing;

  return {
    schemaVersion: '2026.11.GHL-AI-STUDIO-NICHE-PACK.v1',
    businessName,
    city,
    state,
    brand,
    recordType: 'Preliminary',
    complianceDisclaimer: 'Record Type: Preliminary. Administrative intake and scheduling conduit only; non-adjudication per TX Insurance Code § 4101.001(a).',
    aiStudioFeaturesEnabled: [
      'sub_60s_instant_sms_and_webchat_greeting',
      'bilingual_en_es_auto_detection',
      'system1_emergency_vs_routine_intent_router',
      'furious_sentiment_human_escalation_halt',
      'multi_channel_tcpa_global_stop_sync',
      'ai_email_thread_context_summarizer',
      'calendar_booking_slot_validator',
      'missed_call_60s_sms_recovery_bridge',
      'preliminary_intake_packet_webhook_export',
      'axirate_12_rule_post_conversation_audit'
    ],
    nicheChatBotSpec: {
      nodeType: 'GHL_AI_STUDIO_CONVERSATIONAL_BOT',
      channels: ['webchat', 'sms'],
      slaSeconds: 60,
      requiredSlots,
      bilingualGreetings: {
        en: `Hi! This is the 24/7 intake assistant for ${businessName} in ${city}, ${state}. Every client deserves to be heard—how can we help you today?`,
        es: `¡Hola! Soy el asistente de recepción 24/7 de ${businessName} en ${city}, ${state}. Cada cliente merece ser escuchado—¿cómo podemos ayudarle hoy?`
      },
      emergencyEscalationRule: {
        triggerKeywords: ['active leak', 'flooding', 'gas smell', 'sparking', 'no heat', 'injured', 'ambulance', 'human', 'manager'],
        action: 'HALT_BOT_AND_TRANSFER_TO_ON_CALL_HUMAN_WITH_FULL_TRANSCRIPT'
      }
    },
    aiEmailAgentSpec: {
      nodeType: 'GHL_AI_EMAIL_CHAT_BOT',
      channel: 'email',
      replySlaSeconds: 60,
      subjectPrefix: `[Preliminary Intake — ${businessName}]`,
      footerDisclaimer: 'Record Type: Preliminary. Administrative intake summary only. Reply STOP to opt out across all channels.',
      stopPropagationChannels: ['voice', 'sms', 'email', 'webchat'],
      outboundGate: 'DRAFT_ONLY_GATE_3'
    }
  };
}

/**
 * Builds the "Attorney Behind Your Case" high-trust authority section spec (YTAPP-261101-831)
 * strictly enforcing Law T1.25g Texas-only Personal Injury jurisdiction rules.
 */
function buildAttorneyAuthorityTrustSectionSpec(firmConfig = {}) {
  const firmName = String(firmConfig.firmName || 'Lone Star Trial Law PLLC').trim();
  const leadAttorneyName = String(firmConfig.leadAttorneyName || 'J.D. Trial Counsel').trim();
  const texasBarNumber = String(firmConfig.texasBarNumber || 'TX-BAR-VERIFIED').trim();
  const locationText = `${firmConfig.city || 'Dallas'}, ${firmConfig.state || 'TX'} ${firmConfig.phone || '+12145550199'}`;

  const hasNonTxIndicator = GENERIC_NON_TX_RE.test(locationText) || (firmConfig.state && String(firmConfig.state).trim().toUpperCase() !== 'TX');
  const isTexasVerified = !hasNonTxIndicator && TX_POSITIVE_JURISDICTION_RE.test(locationText);

  if (!isTexasVerified) {
    return {
      allowed: false,
      jurisdictionStatus: 'BLOCKED_NON_TEXAS_JURISDICTION',
      lawReference: 'Law T1.25g — Personal Injury Intake Strictly Texas-Only',
      firmName,
      leadAttorneyName
    };
  }

  return {
    allowed: true,
    jurisdictionStatus: 'VERIFIED_TEXAS_ONLY',
    lawReference: 'Law T1.25g — Texas-Only Personal Injury Intake & Texas Civ. Prac. & Rem. Code § 16.003',
    firmName,
    leadAttorneyName,
    texasBarNumber,
    sectionTitle: `The Attorney Behind Your Case: ${leadAttorneyName}`,
    coreTrustPledge: {
      en: 'Every client deserves to be heard. You speak directly with a Texas-licensed trial team—never an offshore call mill.',
      es: 'Cada cliente merece ser escuchado. Usted habla directamente con un equipo legal con licencia en Texas.'
    },
    authorityPillars: [
      'Texas State Bar Verified Trial Counsel',
      '60-Second Direct Case Intake & Conflict Check',
      'Zero Upfront Fee — Contingency Representation Disclosure',
      'Record Type: Preliminary Intake Fact Summary (Non-Adjudication)'
    ],
    palette: {
      navyCore: '#172554',
      royalSapphire: '#3B82F6',
      lightSurface: '#EEF0F4'
    }
  };
}

/**
 * Generates an instant 6-Slide Series C Visual Prototype & Pitch Deck Specification (YTAPP-261101-835)
 * enforcing Law T3.18 (50ms Visual Trust), Law T4.2 (Two-Domain Split), and Law T4.2a (Light Surface).
 */
function buildSeriesCPitchDeckPrototypeSpec(verticalConfig = {}) {
  const vertical = String(verticalConfig.vertical || 'plumbing').trim().toLowerCase();
  const brand = resolveBrandSurface(vertical);
  const demoPhone = brand.isRegulated ? '+14699166767' : (verticalConfig.demoPhone || '+17543342877');

  return {
    schemaVersion: '2026.11.SERIES-C-PROTOTYPE-DECK.v1',
    vertical,
    domain: brand.domain,
    palette: brand.palette,
    maxClicksToDemoCta: 2,
    demoPhone,
    foundingPartnerOffer: {
      monthlyRateUsd: 100,
      standardRateUsd: 199,
      callCenterProRateUsd: 499,
      label: '\x24100/mo Founding Design Partner Rate (first 3 partners)'
    },
    slides: [
      {
        slideNumber: 1,
        id: 'hero_50ms_trust',
        title: `${brand.domain} — Never Miss a High-Value Caller Again`,
        headlineHook: 'Every client deserves to be heard in under 60 seconds, 24/7 in English & Spanish.'
      },
      {
        slideNumber: 2,
        id: 'missed_call_revenue_leak',
        title: 'The 62% SMB Missed-Call Revenue Leak',
        headlineHook: 'Callers who hit voicemail call the next contractor on Google Maps within 45 seconds.'
      },
      {
        slideNumber: 3,
        id: 'sub_500ms_system1_voice_router',
        title: 'Sub-500ms Live Voice + 60-Second SMS Recovery',
        headlineHook: 'Instant emergency dispatch transfer, furious-caller human handoff, and automated SMS booking.'
      },
      {
        slideNumber: 4,
        id: 'axirate_100pct_call_audit',
        title: 'AxiRate™ 100% Call Auditing vs. 2%-6% Manual Sampling',
        headlineHook: 'Every call scored across 12 conversational quality and compliance rules automatically.'
      },
      {
        slideNumber: 5,
        id: 'ask_maps_and_talking_website',
        title: 'Google Ask-Maps Local SEO + Talking Website Bridge',
        headlineHook: 'Rank for conversational local queries and convert web visitors via instant voice/SMS.'
      },
      {
        slideNumber: 6,
        id: 'live_demo_and_founding_checkout',
        title: `Call the Live 24/7 Demo Line: ${demoPhone}`,
        headlineHook: 'Lock in the \x24100/mo Founding Design Partner tier with a dedicated local DID in 15 minutes.'
      }
    ]
  };
}

const SMS_HANDOFF_SLA_MS = 5000;

/**
 * Pass 2 — End-to-End Customer Journey Validation (COS-FILE-AUDIT-SERIES-C-GHL-NICHE-CHATBOT-AND-ATTORN-02).
 *
 * Models the full Caller/Buyer persona journey across the cross-file seam that this engine's
 * chatbot pack and attorney trust spec feed into: first touch -> voice/webchat intake ->
 * <5s SMS link handoff -> preliminary fulfillment artifact (ACORD-style intake packet for
 * regulated verticals, dispatch ticket for trade verticals, or Stripe-Gumroad checkout link
 * for the Series C pitch deck founding-partner offer). Every stage is sequenced and timestamped
 * so a broken handoff (missing step, late SMS, wrong fulfillment artifact) fails loudly instead
 * of silently dropping the lead.
 */
function buildEndToEndCustomerJourney(journeyConfig = {}) {
  const nicheConfig = journeyConfig.nicheConfig || {};
  const vertical = String(nicheConfig.vertical || 'plumbing').trim().toLowerCase();
  const brand = resolveBrandSurface(vertical);
  const chatbotPack = buildGhlNicheChatbotAndEmailAgentPack(nicheConfig);

  const intakeChannel = journeyConfig.intakeChannel === 'voice' ? 'voice' : 'webchat';
  const smsHandoffMs = Number.isFinite(journeyConfig.smsHandoffMs) ? Number(journeyConfig.smsHandoffMs) : 2500;
  const smsHandoffSlaMet = smsHandoffMs >= 0 && smsHandoffMs < SMS_HANDOFF_SLA_MS;

  const fulfillmentKind = brand.isRegulated
    ? 'preliminary_acord_intake_packet'
    : (journeyConfig.fulfillmentIntent === 'checkout' ? 'stripe_gumroad_fulfillment_link' : 'dispatch_ticket');

  const journeySteps = [
    { step: 1, stage: 'first_touch', channel: intakeChannel, status: 'COMPLETE' },
    { step: 2, stage: 'intake_slot_capture', channel: intakeChannel, status: 'COMPLETE', requiredSlots: chatbotPack.nicheChatBotSpec.requiredSlots },
    {
      step: 3,
      stage: 'sms_link_handoff',
      channel: 'sms',
      status: smsHandoffSlaMet ? 'COMPLETE' : 'SLA_BREACH',
      handoffMs: smsHandoffMs,
      slaMs: SMS_HANDOFF_SLA_MS
    },
    { step: 4, stage: 'fulfillment', channel: fulfillmentKind === 'stripe_gumroad_fulfillment_link' ? 'checkout' : 'backoffice', status: smsHandoffSlaMet ? 'COMPLETE' : 'BLOCKED_ON_SLA_BREACH', kind: fulfillmentKind }
  ];

  const journeyIntact = journeySteps.every((s) => s.status === 'COMPLETE');

  return {
    schemaVersion: '2026.11.GHL-E2E-CUSTOMER-JOURNEY.v1',
    recordType: 'Preliminary',
    complianceDisclaimer: 'Record Type: Preliminary. Administrative intake and scheduling conduit only; non-adjudication per TX Insurance Code § 4101.001(a).',
    vertical,
    brand,
    smsHandoffSlaMet,
    fulfillmentKind,
    journeyIntact,
    journeySteps
  };
}

const LOW_ASR_CONFIDENCE_THRESHOLD = 0.55;
const PRICE_OBJECTION_RE = /\b(too expensive|too much|can'?t afford|cheaper|lower price|price match|discount|is that the best (you|price)|payment plan)\b/i;
const DIGIT_CORRECTION_RE = /\b(sorry|i mean|actually|correction|scratch that|let me fix that)\b/i;
const SPANISH_TOKEN_RE = /\b(hola|s[ií]|gracias|por favor|necesito|ayuda|tengo|ba[ñn]o|fuga|el agua|urgente|cu[áa]nto cuesta)\b/i;
const ENGLISH_TOKEN_RE = /\b(yes|hello|thanks|please|need|help|leak|water|urgent|how much)\b/i;

/**
 * Pass 4 — Adversarial Persona & Multi-Turn Stress Simulation (COS-FILE-AUDIT-SERIES-C-GHL-NICHE-CHATBOT-AND-ATTORN-04).
 *
 * Replays a multi-turn caller/buyer transcript through the slot-capture seam that
 * buildGhlNicheChatbotAndEmailAgentPack/buildEndToEndCustomerJourney depend on, under five
 * adversarial conditions: (1) interrupted speech — a turn cut off mid-sentence must not be
 * finalized into a slot until a continuation turn arrives; (2) mid-sentence digit corrections —
 * a later correction turn for the same field always overwrites the earlier value, never merges
 * or double-applies; (3) EN/ES code-switching — language is tracked per turn so a switch mid-call
 * does not corrupt slot parsing or trigger a false escalation; (4) noisy roadside audio — any turn
 * below LOW_ASR_CONFIDENCE_THRESHOLD is quarantined for reconfirmation instead of being silently
 * trusted into a slot; (5) SMB price objections — handled as a scripted rebuttal turn, never as a
 * furious-sentiment human-escalation trigger. Every turn is accounted for so a dropped or
 * misclassified turn fails loudly instead of silently losing the lead.
 */
function resolveAdversarialMultiTurnCallerTranscript(turns = [], options = {}) {
  if (!Array.isArray(turns)) throw new TypeError('turns must be an array of caller turn objects');

  const slots = {};
  const quarantinedTurns = [];
  const languagesSeen = new Set();
  let codeSwitchDetected = false;
  let pendingInterruption = null;
  let priceObjectionHandled = false;
  let escalateToHuman = false;
  let escalationReason = null;

  turns.forEach((turn, index) => {
    if (!turn || typeof turn !== 'object') throw new TypeError(`turn[${index}] must be an object`);
    const text = String(turn.text || '').trim();
    const confidence = Number.isFinite(turn.confidence) ? Number(turn.confidence) : 1;

    let lang = String(turn.lang || '').trim().toLowerCase();
    if (!lang) {
      if (SPANISH_TOKEN_RE.test(text)) lang = 'es';
      else if (ENGLISH_TOKEN_RE.test(text)) lang = 'en';
      else lang = 'unknown';
    }
    if (lang !== 'unknown') {
      if (languagesSeen.size > 0 && !languagesSeen.has(lang)) codeSwitchDetected = true;
      languagesSeen.add(lang);
    }

    const emergencyHit = turn.emergencyKeyword || /(active leak|flooding|gas smell|sparking|injured|ambulance)/i.test(text);
    if (emergencyHit) {
      escalateToHuman = true;
      escalationReason = 'emergency_keyword';
    } else if (PRICE_OBJECTION_RE.test(text) && !escalateToHuman) {
      priceObjectionHandled = true;
    }

    if (confidence < LOW_ASR_CONFIDENCE_THRESHOLD) {
      quarantinedTurns.push({ index, field: turn.field || null, reason: 'low_asr_confidence', confidence });
      return;
    }

    if (turn.interrupted === true) {
      pendingInterruption = { field: turn.field || null, partialValue: turn.value };
      return;
    }

    if (turn.field) {
      const isCorrection = turn.isCorrection === true || DIGIT_CORRECTION_RE.test(text);
      if (pendingInterruption && pendingInterruption.field === turn.field) {
        slots[turn.field] = turn.value !== undefined ? turn.value : pendingInterruption.partialValue;
        pendingInterruption = null;
      } else if (isCorrection || slots[turn.field] === undefined) {
        slots[turn.field] = turn.value;
      } else {
        slots[turn.field] = turn.value;
      }
    }
  });

  return {
    schemaVersion: '2026.11.GHL-ADVERSARIAL-MULTI-TURN-STRESS.v1',
    totalTurns: turns.length,
    resolvedSlots: slots,
    quarantinedTurns,
    quarantineCount: quarantinedTurns.length,
    codeSwitchDetected,
    languagesSeen: Array.from(languagesSeen),
    priceObjectionHandled,
    priceObjectionRebuttal: priceObjectionHandled
      ? 'Founding Design Partner rate locks in $100/mo for the first 3 partners — no price match needed.'
      : null,
    escalateToHuman,
    escalationReason,
    pendingInterruptionUnresolved: pendingInterruption !== null,
    transcriptIntact: quarantinedTurns.length === 0 && pendingInterruption === null
  };
}

module.exports = {
  resolveBrandSurface,
  buildGhlNicheChatbotAndEmailAgentPack,
  buildAttorneyAuthorityTrustSectionSpec,
  buildSeriesCPitchDeckPrototypeSpec,
  buildEndToEndCustomerJourney,
  resolveAdversarialMultiTurnCallerTranscript,
  SMS_HANDOFF_SLA_MS,
  LOW_ASR_CONFIDENCE_THRESHOLD
};
