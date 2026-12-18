'use strict';

/**
 * Series C & Series D — 5-Minute Async Audit Video Script Builder (YTAPP-261101-874),
 * Self-Selling Live Voice Demo & Instant SMS ROI Summary Agent (YTAPP-261101-876),
 * and AEO/GEO High-Trust Landing Page & Multi-Tenant Isolation Spec (YTAPP-261101-877..879)
 */

const REGULATED_VERTICALS = new Set(['claims', 'auto_fnol', 'tpa', 'insurance', 'texas_pi_legal']);

/**
 * Builds a deterministic 5-Minute Async Audit Video & Mystery-Caller Teardown Script (YTAPP-261101-874)
 * compliant with Law T1.25d (DRAFT_ONLY_GATE_3), Law T1.25g (MX-verified, non-555), and Law T1.25h (<5 employees, <250k metro).
 */
function buildFiveMinuteAsyncAuditScript(prospect = {}) {
  const businessName = String(prospect.businessName || 'Texarkana Drain & Rooter').trim();
  const vertical = String(prospect.vertical || 'plumbing').trim().toLowerCase();
  const city = String(prospect.city || 'Texarkana').trim();
  const state = String(prospect.state || 'TX').trim().toUpperCase();
  const employeeCount = Number(prospect.employeeCount ?? 3);
  const metroPopulation = Number(prospect.metroPopulation ?? 68000);
  const phone = String(prospect.phone || '+19037921100').trim();
  const mxVerified = prospect.mxVerified !== false;

  const isRegulated = REGULATED_VERTICALS.has(vertical);
  const domain = isRegulated ? 'AIAgentAngel.com' : 'AgentAngel.io';
  const demoPhone = isRegulated ? '+14699166767' : '+17543342877';
  const lawT125gValid = mxVerified && !/\b555\b/.test(phone);
  const lawT125hValid = employeeCount > 0 && employeeCount < 5 && metroPopulation > 0 && metroPopulation < 250000;

  return {
    schemaVersion: '2026.11.ASYNC-5MIN-AUDIT-LOOM.v1',
    businessName,
    vertical,
    city,
    state,
    domain,
    demoPhone,
    outboundGate: 'DRAFT_ONLY_GATE_3',
    lawT125gValid,
    lawT125hValid,
    maxDurationSeconds: 300,
    timelineBeats: [
      {
        secondRange: '00:00-00:45',
        beat: 'Google Ask-Maps & Missed-Call Audit',
        talkingPoint: `Show ${businessName} in ${city}, ${state} on Google Maps and highlight what happens when an after-hours caller hits voicemail.`
      },
      {
        secondRange: '00:45-02:00',
        beat: 'Live 60-Second Voice + Mid-Call SMS Photo Demo',
        talkingPoint: `Dial ${demoPhone} on speaker: demonstrate sub-500ms bilingual (EN/ES) greeting ("Every client deserves to be heard") and <5s SMS photo upload link.`
      },
      {
        secondRange: '02:00-03:30',
        beat: 'Preliminary Intake Packet & AxiRate™ 100% Call QA',
        talkingPoint: `Show the structured Preliminary Intake Summary (Record Type: Preliminary) and 12-rule AxiRate™ scorecard delivered to the owner's phone.`
      },
      {
        secondRange: '03:30-05:00',
        beat: 'Zero-Sales-Call Founding Partner Activation',
        talkingPoint: `Invite ${businessName} to test ${demoPhone} directly from their own phone and claim the \x24100/mo Founding Design Partner rate (or \x24199/mo Standard / \x24499/mo Call Center Pro).`
      }
    ]
  };
}

/**
 * Builds the Self-Selling AI Demo Agent post-call SMS ROI & activation payload (YTAPP-261101-876).
 */
function buildSelfSellingDemoAgentFollowup(demoSession = {}) {
  const callerPhone = String(demoSession.callerPhone || '+19403221100').trim();
  const vertical = String(demoSession.vertical || 'plumbing').trim().toLowerCase();
  const locale = String(demoSession.locale || 'en-US').trim();
  const isSpanish = /^es/i.test(locale);
  const tcpaOptedOut = Boolean(demoSession.tcpaOptedOut);

  if (tcpaOptedOut) {
    return {
      allowed: false,
      blockedReason: 'TCPA_GLOBAL_STOP_ACTIVE',
      suppressedChannels: ['voice', 'sms', 'email', 'webchat']
    };
  }

  const isRegulated = REGULATED_VERTICALS.has(vertical);
  const domain = isRegulated ? 'AIAgentAngel.com' : 'AgentAngel.io';
  const checkoutUrl = isRegulated
    ? 'https://aiagentangel.com/pilot-intake'
    : 'https://agentangel.io/founding-partner';

  return {
    schemaVersion: '2026.11.SELF-SELLING-DEMO-AGENT.v1',
    allowed: true,
    callerPhone,
    vertical,
    domain,
    locale: isSpanish ? 'es-US' : 'en-US',
    recordType: 'Preliminary',
    checkoutUrl,
    instantSmsSummary: isSpanish
      ? `[${domain} — Record Type: Preliminary] Gracias por probar nuestra línea en vivo. Cada cliente merece ser escuchado en <60s. Active su número local dedicado desde \x24100/mes (Socio Fundador): ${checkoutUrl} (Responda STOP para cancelar).`
      : `[${domain} — Record Type: Preliminary] Thanks for testing our live line! Every client deserves to be heard in <60s. Activate your dedicated local DID starting at \x24100/mo Founding Design Partner: ${checkoutUrl} (Reply STOP to opt out).`
  };
}

/**
 * Validates Series C Landing Page & Private Multi-Agent Tenant Isolation (YTAPP-261101-877..879).
 */
function validateLandingPageAndMultiAgentIsolation(config = {}) {
  const vertical = String(config.vertical || 'plumbing').trim().toLowerCase();
  const isRegulated = REGULATED_VERTICALS.has(vertical);
  const domain = isRegulated ? 'AIAgentAngel.com' : 'AgentAngel.io';
  const tenantId = String(config.tenantId || 'tenant_wfalls_01').trim();
  const dedicatedDid = String(config.dedicatedDid || (isRegulated ? '+14699166767' : '+17543342877')).trim();

  const crossBrandContamination = Boolean(config.mixBothBrandsOnSamePage);
  const sharesMutableGlobalStateAcrossTenants = Boolean(config.sharesMutableGlobalStateAcrossTenants);

  const violations = [];
  if (crossBrandContamination) violations.push('LAW_T4_2_TWO_DOMAIN_SPLIT_VIOLATION');
  if (sharesMutableGlobalStateAcrossTenants) violations.push('MULTI_TENANT_MEMORY_ISOLATION_VIOLATION');
  if (!isRegulated && dedicatedDid === '+14699166767') {
    violations.push('LAW_T1_32_469_FROZEN_FOR_AUTO_CLAIMS_ONLY');
  }

  return {
    schemaVersion: '2026.11.LANDING-PAGE-MULTI-AGENT-ISOLATION.v1',
    tenantId,
    vertical,
    domain,
    dedicatedDid,
    palette: {
      navyCore: '#172554',
      royalSapphire: '#3B82F6',
      lightSurface: '#EEF0F4'
    },
    passed: violations.length === 0,
    violations
  };
}

module.exports = {
  buildFiveMinuteAsyncAuditScript,
  buildSelfSellingDemoAgentFollowup,
  validateLandingPageAndMultiAgentIsolation
};
