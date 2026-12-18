'use strict';
/**
 * Series C & D — Pomelli SMB Website Scanner & GHL Workflow AI Agent Engine
 * =========================================================================
 * Implements YTAPP-261101-820, YTAPP-261101-821, YTAPP-261101-822,
 * YTAPP-261101-823, YTAPP-261101-824, and YTAPP-261101-825:
 *  1. Pomelli-style SMB Website Revenue-Leak Scanner for lean trade businesses
 *     (<5 employees, <250k population per Law T1.25h) with strict Two-Domain
 *     Brand DNA isolation (AgentAngel.io vs AIAgentAngel.com, Law T4.2).
 *  2. GoHighLevel (GHL) In-Workflow AI Agent Node Specification builder with
 *     multi-channel TCPA STOP opt-out enforcement and sub-5s SMS text-back.
 */

const BRAND_DNA_PROFILES = Object.freeze({
  trades: {
    domain: 'https://agentangel.io',
    brandSyntax: 'AgentAngel.io',
    palette: { navy: '#172554', sapphire: '#3B82F6', surface: '#EEF0F4', panel: '#FFFFFF' },
    foundingOffer: '$100/mo Founding Design Partner (30-Day Risk-Free Pilot)'
  },
  claims: {
    domain: 'https://aiagentangel.com',
    brandSyntax: 'AI Agent Angel',
    palette: { navy: '#172554', sapphire: '#3B82F6', surface: '#EEF0F4', panel: '#FFFFFF' },
    foundingOffer: '30-Day Zero-Cost Carrier / TPA Pilot'
  }
});

function auditSMBWebsiteWithPomelliScanner(prospect = {}) {
  const vertical = String(prospect.vertical || 'plumbing').toLowerCase();
  const isRegulatedClaimsOrLegal = vertical === 'claims' || vertical === 'legal_pi';
  const brandDna = isRegulatedClaimsOrLegal ? BRAND_DNA_PROFILES.claims : BRAND_DNA_PROFILES.trades;
  const html = String(prospect.htmlSnippet || '').toLowerCase();
  const employeeCount = Number(prospect.employeeCount ?? 3);
  const population = Number(prospect.population ?? 102988);
  const leanSmbCompliant = employeeCount > 0 && employeeCount < 5 && population < 250000;

  const gaps = [];
  if (!/24\/7|after-hours|first ring|voice agent/i.test(html)) {
    gaps.push({ id: 'GAP_NO_24X7_VOICE', label: 'No 24/7 First-Ring Voice Intake', estMissedCallsPerMonth: 12 });
  }
  if (!/text-back|sms link|upload photo|photo triage/i.test(html)) {
    gaps.push({ id: 'GAP_NO_SMS_PHOTO_TRIAGE', label: 'No Instant Missed-Call SMS & Photo Triage Link', estMissedCallsPerMonth: 8 });
  }
  if (!/application\/ld\+json|schema\.org/i.test(html)) {
    gaps.push({ id: 'GAP_NO_ASK_MAPS_JSONLD', label: 'Missing Gemini Ask-Maps & Local AI Overviews JSON-LD', estMissedCallsPerMonth: 5 });
  }
  if (!/español|bilingual|habla español/i.test(html)) {
    gaps.push({ id: 'GAP_NO_BILINGUAL_PARITY', label: 'Missing Bilingual (EN/ES) Intake Parity', estMissedCallsPerMonth: 4 });
  }

  const avgTicketUsd = Number(prospect.avgTicketUsd || 450);
  const closeRate = 0.35;
  const totalMissedCalls = gaps.reduce((acc, g) => acc + g.estMissedCallsPerMonth, 0);
  const missedMonthlyRevenueEstimateUsd = Math.round(totalMissedCalls * closeRate * avgTicketUsd);

  return {
    ok: true,
    businessName: prospect.name || 'Local SMB Prospect',
    city: prospect.city || 'Wichita Falls',
    state: prospect.state || 'TX',
    vertical,
    leanSmbCompliant,
    brandDna,
    gapsDetectedCount: gaps.length,
    gaps,
    missedMonthlyRevenueEstimateUsd,
    recommendedPlan: brandDna.foundingOffer,
    outboundMode: 'DRAFT_ONLY_GATE_3',
    scannedAt: new Date().toISOString()
  };
}

function buildGhlWorkflowAgentNodeSpec(config = {}) {
  const vertical = String(config.vertical || 'plumbing').toLowerCase();
  const triggerType = String(config.triggerType || 'missed_call').toLowerCase();
  const dedicatedDid = config.dedicatedDid || (vertical === 'claims' ? '+14699166767' : '+17543342877');

  return {
    nodeType: 'GHL_IN_WORKFLOW_AI_AGENT_V2',
    vertical,
    dedicatedDid,
    triggerType,
    slaResponseCeilingMs: 450,
    tcpaCompliance: {
      enforceGlobalStop: true,
      channels: ['voice', 'sms', 'email', 'webchat'],
      haltAiOnFuriousSentiment: true
    },
    workflowSteps: [
      { step: 1, action: 'VERIFY_CONSENT_AND_DND', maxLatencyMs: 50 },
      { step: 2, action: 'CLASSIFY_INTENT_SYSTEM_ONE', maxLatencyMs: 200 },
      { step: 3, action: 'DISPATCH_SMS_PHOTO_LINK_OR_ESCALATE', maxLatencyMs: 200 },
      { step: 4, action: 'SYNC_FULL_TRANSCRIPT_TO_AXIRATE', maxLatencyMs: 100 }
    ],
    recordType: 'Preliminary'
  };
}

module.exports = {
  BRAND_DNA_PROFILES,
  auditSMBWebsiteWithPomelliScanner,
  buildGhlWorkflowAgentNodeSpec
};
