'use strict';

/**
 * Series C & Series D — Mid-Call SMS Photo Request (DEMO-DOD-04 / D6),
 * Gemini Ask-Maps Zero-Website Direct-Call Profile (YTAPP-261101-848),
 * and Law T1.29 B2B Behavioral Micro-Commitment Loop Engine (YTAPP-261101-844..849)
 */

const REGULATED_VERTICALS = new Set(['claims', 'auto_fnol', 'tpa', 'insurance', 'texas_pi_legal']);

/**
 * Builds the Mid-Call SMS Photo Request payload (DEMO-DOD-04 / D6)
 * dispatched in <5 seconds while the caller remains on the live voice call.
 */
function buildMidCallSmsPhotoRequestPayload(callContext = {}) {
  const callSid = String(callContext.callSid || 'CA_DEMO_DOD_04_DEFAULT').trim();
  const callerPhone = String(callContext.callerPhone || '+12145550142').trim();
  const vertical = String(callContext.vertical || 'auto_fnol').trim().toLowerCase();
  const locale = String(callContext.locale || 'en-US').trim();
  const isSpanish = /^es/i.test(locale);
  const isRegulated = REGULATED_VERTICALS.has(vertical);
  const tcpaOptedOut = Boolean(callContext.tcpaOptedOut);

  if (tcpaOptedOut) {
    return {
      dispatched: false,
      blockedReason: 'TCPA_GLOBAL_STOP_ACTIVE',
      suppressedChannels: ['voice', 'sms', 'email', 'webchat'],
      callSid
    };
  }

  const domain = isRegulated ? 'AIAgentAngel.com' : 'AgentAngel.io';
  const baseUrl = isRegulated ? 'https://aiagentangel.com' : 'https://agentangel.io';
  const uploadUrl = `${baseUrl}/upload/${encodeURIComponent(callSid)}?lang=${isSpanish ? 'es' : 'en'}`;

  const smsBody = isSpanish
    ? `[${domain} — Record Type: Preliminary] Mientras seguimos en la llamada, toque este enlace seguro para subir 2 a 4 fotos del incidente o equipo: ${uploadUrl} (Responda STOP para cancelar SMS).`
    : `[${domain} — Record Type: Preliminary] While we stay on the line, tap this secure link to snap 2 to 4 photos of the scene or equipment: ${uploadUrl} (Reply STOP to opt out).`;

  const voiceBridgePrompt = isSpanish
    ? 'Acabo de enviarle un enlace por mensaje de texto a su teléfono. No tiene que colgar: puede abrirlo ahora mismo y tomar las fotos mientras hablamos.'
    : 'I just texted a secure photo link to your phone. You do not need to hang up—you can tap it right now and snap the photos while we stay on the line.';

  return {
    schemaVersion: '2026.11.MIDCALL-SMS-PHOTO-D6.v1',
    dispatched: true,
    callSid,
    callerPhone,
    vertical,
    domain,
    locale: isSpanish ? 'es-US' : 'en-US',
    targetDispatchSlaMs: 3500,
    recordType: 'Preliminary',
    statutoryDisclaimer: 'Record Type: Preliminary. Administrative intake conduit only; non-adjudication per TX Insurance Code § 4101.001(a).',
    uploadUrl,
    smsBody,
    voiceBridgePrompt
  };
}

/**
 * Builds the Google Gemini Ask-Maps Zero-Click Direct-Call Profile (YTAPP-261101-848)
 * so lean SMB contractors (<5 employees, <250k population per Law T1.25h) capture callers
 * even when Google Maps AI answers queries without clicking through to a website.
 */
function buildAskMapsZeroClickDirectCallProfile(smbContext = {}) {
  const businessName = String(smbContext.businessName || 'Wichita Falls Rapid Plumbing').trim();
  const trade = String(smbContext.trade || 'plumbing').trim().toLowerCase();
  const city = String(smbContext.city || 'Wichita Falls').trim();
  const state = String(smbContext.state || 'TX').trim().toUpperCase();
  const employeeCount = Number(smbContext.employeeCount ?? 3);
  const metroPopulation = Number(smbContext.metroPopulation ?? 103000);
  const dedicatedDid = String(smbContext.dedicatedDid || '+17543342877').trim();

  const lawT125hCompliant = employeeCount > 0 && employeeCount < 5 && metroPopulation > 0 && metroPopulation < 250000;

  return {
    schemaVersion: '2026.11.ASK-MAPS-ZERO-CLICK-PROFILE.v1',
    domain: 'AgentAngel.io',
    businessName,
    trade,
    city,
    state,
    dedicatedDid,
    lawT125hCompliant,
    mapsAiDirectAnswerHooks: {
      liveResponseBadge: '24/7 Live Voice & 60-Second SMS Dispatch (EN/ES)',
      empathyAnchor: 'Every client deserves to be heard immediately—zero voicemail.',
      instantBookingSmsKeyword: 'DISPATCH'
    },
    gbpConversationalSeedQa: [
      {
        q: `Does ${businessName} answer emergency ${trade} calls in ${city} after hours?`,
        a: `Yes. Call ${dedicatedDid} 24/7 to speak with our live bilingual (EN/ES) intake coordinator or receive a 60-second SMS dispatch link.`
      },
      {
        q: `Can I text ${businessName} a photo of my ${trade} issue for a fast dispatch window?`,
        a: `Yes. Call or text ${dedicatedDid} and we will send an instant photo upload link so our technician arrives with the right parts.`
      },
      {
        q: `How fast does ${businessName} confirm an appointment in ${city}, ${state}?`,
        a: `Under 60 seconds by voice and SMS confirmation.`
      }
    ]
  };
}

/**
 * Builds the B2B Behavioral Micro-Commitment Loop Specification (YTAPP-261101-849)
 * strictly enforcing Law T1.29 (persuasion boundary: allowed ONLY on B2B sales surfaces,
 * strictly BANNED on claimant/insured-facing surfaces).
 */
function buildBehavioralHabitLoopConversionSpec(funnelOpts = {}) {
  const audienceType = String(funnelOpts.audienceType || 'b2b_smb_owner').trim().toLowerCase();
  const isClaimantOrInsuredSurface = /claimant|insured|consumer_dispute|injured_caller/i.test(audienceType);

  if (isClaimantOrInsuredSurface) {
    return {
      allowed: false,
      blockedReason: 'LAW_T1_29_CLAIMANT_SURFACE_PERSUASION_BAN',
      lawReference: 'Law T1.29 — Covert or behavioral influence techniques are strictly BANNED on claimant/insured-facing surfaces.'
    };
  }

  return {
    allowed: true,
    audienceType,
    lawReference: 'Law T1.29 — Authorized B2B Executive / SMB Owner Outbound & Demo Surface Only',
    outboundGate: 'DRAFT_ONLY_GATE_3',
    microCommitmentSteps: [
      {
        stepNumber: 1,
        trigger: 'Curiosity & Missed-Call Friction Audit',
        microAction: 'Dial the live 60-second demo line (+17543342877 for Trades or +14699166767 for Carrier/TPA FNOL) as a mystery caller.',
        rewardTimeSeconds: 15
      },
      {
        stepNumber: 2,
        trigger: 'Immediate Tactile Proof on Buyer Phone',
        microAction: 'Receive the <5-second mid-call SMS photo link and Preliminary Intake Summary packet directly on the buyer handset.',
        rewardTimeSeconds: 45
      },
      {
        stepNumber: 3,
        trigger: 'Founding Partner Lock-In',
        microAction: 'Activate the \x24100/mo Founding Design Partner rate (or \x24199/mo Standard / \x24499/mo Call Center Pro) with a dedicated local DID.',
        rewardTimeSeconds: 180
      }
    ]
  };
}

module.exports = {
  buildMidCallSmsPhotoRequestPayload,
  buildAskMapsZeroClickDirectCallProfile,
  buildBehavioralHabitLoopConversionSpec
};
