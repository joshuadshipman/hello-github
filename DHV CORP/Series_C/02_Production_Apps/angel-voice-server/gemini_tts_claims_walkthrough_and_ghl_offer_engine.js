'use strict';

/**
 * Series C & Series D — Gemini TTS Prosody & Readback Engine,
 * 5-Stage Car Accident Claims Customer Walkthrough (Law T1.29c / T1.25g),
 * and GoHighLevel AI Studio Offer & 15-Minute SaaS Template Clone Specification
 *
 * Implements:
 *   - YTAPP-261101-838: Gemini TTS Bilingual Prosody & Digit-by-Digit Readback Engine
 *   - YTAPP-261101-839: GoHighLevel AI Studio Website Cloning Specification
 *   - YTAPP-261101-840: How to Price AI Studio in GoHighLevel (Full Offer Breakdown)
 *   - YTAPP-261101-841: 7 GoHighLevel AI Features You Need To Know
 *   - YTAPP-261101-842: 15-Minute SaaS Template Provisioning Blueprint
 *   - YTAPP-261101-843: How Car Accident Claims Works (5-Stage Preliminary Walkthrough)
 */

const REGULATED_SURFACES = new Set(['claims', 'auto_fnol', 'tpa', 'insurance', 'texas_pi_legal']);

function formatDigitsForTtsReadback(rawDigits) {
  const cleaned = String(rawDigits || '').replace(/[^0-9A-Za-z-]/g, '');
  return cleaned.split('').join(' ');
}

/**
 * Builds low-latency bilingual (EN/ES) Gemini TTS prosody and readback settings
 * for Series C voice telephony (972 COS, 469 Auto Claims, and Trade Specialist DIDs).
 */
function buildGeminiTtsVoiceProfileAndProsodyConfig(voiceOpts = {}) {
  const vertical = String(voiceOpts.vertical || 'auto_fnol').trim().toLowerCase();
  const locale = String(voiceOpts.locale || 'en-US').trim();
  const isSpanish = /^es/i.test(locale);
  const isRegulated = REGULATED_SURFACES.has(vertical);
  const sampleNumber = String(voiceOpts.confirmDigits || '4699166767');

  return {
    schemaVersion: '2026.11.GEMINI-TTS-PROSODY.v1',
    vertical,
    domain: isRegulated ? 'AIAgentAngel.com' : 'AgentAngel.io',
    locale: isSpanish ? 'es-US' : 'en-US',
    voiceProfile: {
      model: 'gemini-2.5-flash-preview-tts',
      voiceName: isSpanish ? 'Aoede-ES-Warm' : (isRegulated ? 'Kore-Empathetic-Calm' : 'Puck-Direct-Dispatch'),
      speakingRate: isRegulated ? 0.96 : 1.02,
      pitchSemitones: 0.0,
      targetFirstAudioChunkMs: 320,
      bargeInInterruptible: true
    },
    digitByDigitReadback: {
      rawInput: sampleNumber,
      spokenTokens: formatDigitsForTtsReadback(sampleNumber),
      confirmationPrompt: isSpanish
        ? `Para confirmar que tengo su número correcto, escuché: ${formatDigitsForTtsReadback(sampleNumber)}. ¿Es correcto?`
        : `To make sure I have your number right, I heard: ${formatDigitsForTtsReadback(sampleNumber)}. Is that correct?`
    },
    empathyOpening: isSpanish
      ? 'Cada cliente merece ser escuchado. Estoy aquí para ayudarle paso a paso.'
      : 'Every client deserves to be heard. I am here to help you step by step.'
  };
}

/**
 * Builds the 5-Stage Car Accident Claims Customer Walkthrough ("How Car Accident Claims Works" — YTAPP-261101-843)
 * strictly enforcing Law T1.29c (Administrative Intake Conduit Only; Preliminary Record Type; TX Ins. Code § 4101.001(a)).
 */
function buildCarAccidentClaimsWalkthroughTrackerSpec(claimContext = {}) {
  const claimReferenceId = String(claimContext.claimReferenceId || 'PRELIM-FNOL-2026-001').trim();
  const callerState = String(claimContext.state || 'TX').trim().toUpperCase();
  const injuryReported = Boolean(claimContext.injuryReported);

  return {
    schemaVersion: '2026.11.CAR-ACCIDENT-CLAIMS-WALKTHROUGH.v1',
    domain: 'AIAgentAngel.com',
    claimReferenceId,
    recordType: 'Preliminary',
    regulatoryClassification: 'ADMINISTRATIVE_INTAKE_CONDUIT_ONLY',
    statutoryDisclaimer: 'Record Type: Preliminary. AgentAngel is strictly an administrative communications and intake conduit. Formal adjustment, liability, fault, and coverage decisions belong exclusively to licensed carrier adjusters per Texas Insurance Code § 4101.001(a).',
    prohibitedActions: [
      'no_fault_or_liability_determination',
      'no_coverage_or_policy_interpretation',
      'no_claim_valuation_or_settlement_advice',
      'no_diy_claimant_dispute_templates'
    ],
    texasPiJurisdictionEligible: callerState === 'TX' && injuryReported,
    palette: {
      navyCore: '#172554',
      royalSapphire: '#3B82F6',
      lightSurface: '#EEF0F4'
    },
    stages: [
      {
        stageNumber: 1,
        stageId: '60s_fnol_voice_and_sms_intake',
        title: 'Stage 1: 60-Second Voice & SMS First Notice of Loss (FNOL)',
        customerAction: 'Call +14699166767 or reply via SMS in English or Spanish to log who, where, and whether everyone is safe.',
        systemOutput: 'Instant SMS confirmation link within 5 seconds.'
      },
      {
        stageNumber: 2,
        stageId: 'scene_safety_and_photo_evidence_capture',
        title: 'Stage 2: Guided Photo, VIN & Location Capture',
        customerAction: 'Upload vehicle angles, odometer/VIN photo, and exchange info via mobile browser link (zero app download).',
        systemOutput: 'SHA-256 timestamped media attachments linked to intake record.'
      },
      {
        stageNumber: 3,
        stageId: 'preliminary_acord_fact_packet_assembly',
        title: 'Stage 3: Preliminary ACORD Fact Packet Assembly',
        customerAction: 'Review captured facts and digit-by-digit policy/phone confirmation.',
        systemOutput: 'Preliminary ACORD-mapped JSON/PDF fact summary stamped Record Type: Preliminary.'
      },
      {
        stageNumber: 4,
        stageId: 'licensed_adjuster_or_texas_counsel_handoff',
        title: 'Stage 4: Licensed Desk Adjuster / Texas Triage Handoff',
        customerAction: 'Immediate routing of the structured fact packet to the assigned licensed adjuster.',
        systemOutput: 'Sub-60-second webhook delivery with full AxiRate™ 12-rule call quality transcript.'
      },
      {
        stageNumber: 5,
        stageId: 'status_transparency_and_sms_updates',
        title: 'Stage 5: Proactive Two-Way SMS Status Updates',
        customerAction: 'Receive automated scheduling and inspection updates with one-word STOP opt-out protection.',
        systemOutput: 'Zero hold-time status visibility.'
      }
    ]
  };
}

/**
 * Builds the GoHighLevel AI Studio Offer Breakdown, 7 Core AI Features,
 * and 15-Minute SaaS Template Clone Specification (YTAPP-261101-839..842).
 */
function buildGhlAiStudioOfferAndTemplateCloneSpec(offerOpts = {}) {
  const vertical = String(offerOpts.vertical || 'plumbing').trim().toLowerCase();
  const isRegulated = REGULATED_SURFACES.has(vertical);
  const domain = isRegulated ? 'AIAgentAngel.com' : 'AgentAngel.io';

  return {
    schemaVersion: '2026.11.GHL-OFFER-AND-15MIN-CLONE.v1',
    vertical,
    domain,
    palette: {
      navyCore: '#172554',
      royalSapphire: '#3B82F6',
      lightSurface: '#EEF0F4'
    },
    pricingLadder: {
      foundingDesignPartner: {
        monthlyUsd: 100,
        maxSeats: 3,
        displayLabel: '\x24100/mo Founding Design Partner (first 3 SMBs)',
        includesDedicatedDid: true
      },
      standardAiReceptionist: {
        monthlyUsd: 199,
        displayLabel: '\x24199/mo 24/7 AI Voice + 60s Missed-Call SMS Recovery',
        includesDedicatedDid: true
      },
      callCenterProAxiRate: {
        monthlyUsd: 499,
        displayLabel: '\x24499/mo Call Center Pro + AxiRate™ 100% Call Auditing & CSR Coaching',
        includesDedicatedDid: true
      }
    },
    sevenGhlAiCoreFeatures: [
      '1_voice_ai_24x7_inbound_receptionist_with_sub500ms_turn_router',
      '2_conversation_ai_60s_missed_call_sms_textback_recovery',
      '3_reviews_ai_post_service_5star_google_ask_maps_booster',
      '4_workflow_ai_emergency_vs_routine_dispatch_branching',
      '5_content_and_funnel_ai_brand_isolated_landing_page_cloner',
      '6_email_ai_context_aware_preliminary_intake_responder',
      '7_axirate_100pct_qa_call_scoring_and_furious_caller_halt'
    ],
    fifteenMinuteSaasCloneBlueprint: {
      targetProvisioningMinutes: 15,
      steps: [
        { minuteMark: 3, step: 'Clone vertical snapshot (prompts, custom fields, TCPA STOP workflow, and A2P opt-in form).' },
        { minuteMark: 7, step: 'Bind dedicated local Twilio DID and verify sub-500ms /twiml/voice-turn + /sms/incoming webhooks.' },
        { minuteMark: 11, step: 'Inject Two-Domain Brand DNA (#172554 Navy, #3B82F6 Sapphire, #EEF0F4 Light Surface) and Google Ask-Maps JSON-LD.' },
        { minuteMark: 15, step: 'Run automated live test call + SMS opt-out verification and activate Founding Partner billing link.' }
      ]
    }
  };
}

module.exports = {
  formatDigitsForTtsReadback,
  buildGeminiTtsVoiceProfileAndProsodyConfig,
  buildCarAccidentClaimsWalkthroughTrackerSpec,
  buildGhlAiStudioOfferAndTemplateCloneSpec
};
