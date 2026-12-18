'use strict';
/**
 * Series C — Ask-Maps Local SEO & Talking Website Voice/CRM Bridge
 * ================================================================
 * Implements YTAPP-261101-814, YTAPP-261101-815, YTAPP-261101-816,
 * YTAPP-261101-817, and YTAPP-261101-818:
 *  1. Gemini "Ask Maps" & Local AI Overviews JSON-LD + Conversational FAQ generator
 *     for lean SMB trade contractors (<5 employees, <250k population per Law T1.25h).
 *  2. Talking Website Voice/Webchat -> CRM / GoHighLevel / ServiceTitan webhook
 *     payload builder with bilingual (EN/ES) "Every Client Deserves to Be Heard"
 *     instant empathetic acknowledgment and Law T1.29c Preliminary record stamping.
 */

const APPROVED_LEAN_SMB_MARKETS = Object.freeze({
  'wichita falls': { city: 'Wichita Falls', state: 'TX', population: 102988, region: 'North Texas' },
  'broken bow': { city: 'Broken Bow', state: 'OK', population: 4228, region: 'McCurtain County' },
  'texarkana': { city: 'Texarkana', state: 'TX', population: 36193, region: 'Ark-La-Tex' },
  'conway': { city: 'Conway', state: 'AR', population: 67610, region: 'Central Arkansas' },
  'tyler': { city: 'Tyler', state: 'TX', population: 110327, region: 'East Texas' },
  'waco': { city: 'Waco', state: 'TX', population: 143984, region: 'Heart of Texas' }
});

const TRADE_SCHEMA_TYPES = Object.freeze({
  plumbing: 'Plumber',
  hvac: 'HVACBusiness',
  roofing: 'RoofingContractor',
  electrical: 'Electrician',
  dental: 'Dentist',
  legal_pi: 'LegalService',
  claims: 'InsuranceAgency'
});

function buildAskMapsLocalSeoProfile(business = {}) {
  business = (business && typeof business === 'object') ? business : {};
  const vertical = String(business.vertical || 'plumbing').toLowerCase();
  const cityKey = String(business.city || 'Wichita Falls').toLowerCase().trim();
  const market = APPROVED_LEAN_SMB_MARKETS[cityKey] || {
    city: business.city || 'Wichita Falls',
    state: business.state || 'TX',
    population: Number(business.population || 100000),
    region: business.region || 'Regional Market'
  };
  const employeeCount = Number(business.employeeCount ?? 3);
  const leanSmbCompliant = employeeCount > 0 && employeeCount < 5 && market.population < 250000;
  const schemaType = TRADE_SCHEMA_TYPES[vertical] || 'HomeAndConstructionBusiness';
  const businessName = business.name || `${market.city} 24/7 ${vertical.toUpperCase()} Specialist`;
  const phone = business.phone || '+17543342877';
  const surfaceDomain = (vertical === 'claims' || vertical === 'legal_pi')
    ? 'https://aiagentangel.com'
    : 'https://agentangel.io';

  const askMapsQuestions = [
    {
      question: `Who answers 24/7 emergency ${vertical} calls in ${market.city}, ${market.state} on the first ring?`,
      answer: `${businessName} answers 24/7 on the first ring at ${phone}, providing immediate emergency shut-off guidance, photo triage via SMS, and priority dispatch in ${market.city}, ${market.state}.`
    },
    {
      question: `Can I text photos of my ${vertical} issue in ${market.city} for an accurate quote before the truck arrives?`,
      answer: `Yes. During your call or webchat with ${businessName}, an instant SMS upload link is sent so our technician sees photos and the full call transcript before arriving.`
    }
  ];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': schemaType,
    name: businessName,
    telephone: phone,
    url: surfaceDomain,
    areaServed: {
      '@type': 'City',
      name: market.city,
      containedInPlace: { '@type': 'State', name: market.state }
    },
    openingHoursSpecification: {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      opens: '00:00',
      closes: '23:59'
    },
    availableLanguage: ['en', 'es']
  };

  return {
    ok: true,
    vertical,
    surfaceDomain,
    market,
    employeeCount,
    leanSmbCompliant,
    schemaType,
    jsonLd,
    askMapsQuestions
  };
}

function buildTalkingWebsiteLeadPayload(input = {}) {
  input = (input && typeof input === 'object') ? input : {};
  const vertical = String(input.vertical || 'plumbing').toLowerCase();
  const lang = String(input.language || 'en').toLowerCase() === 'es' ? 'es' : 'en';
  const callerName = String(input.callerName || 'Valued Caller').trim();
  const phone = String(input.phone || '').trim();
  const issue = String(input.issue || 'Service inquiry').trim();
  const isEmergency = Boolean(input.isEmergency) || /\b(burst|leak|flood|gas|emergency|hospital|ambulance|urgente|emergencia|fuga)\b/i.test(issue);

  const clientHeardAck = lang === 'es'
    ? `Hola ${callerName}, cada cliente merece ser escuchado de inmediato. Hemos registrado su solicitud (${issue}) y nuestro equipo ya tiene el resumen completo.`
    : `Hello ${callerName}, every client deserves to be heard on the first ring. We have logged your request (${issue}) and routed the full preliminary summary to our team.`;

  return {
    recordType: 'Preliminary',
    source: 'TALKING_WEBSITE_VOICE_WEBCHAT_BRIDGE',
    vertical,
    language: lang,
    callerName,
    phone,
    issue,
    isEmergency,
    priorityTag: isEmergency ? 'PRIORITY_1_IMMEDIATE_DISPATCH' : 'STANDARD_INTAKE',
    clientHeardAck,
    crmWebhookTargets: ['gohighlevel', 'servicetitan', 'jobber', 'housecall_pro', 'axirate_dashboard'],
    fullTranscriptForwarded: true,
    createdAt: new Date().toISOString()
  };
}

module.exports = {
  APPROVED_LEAN_SMB_MARKETS,
  TRADE_SCHEMA_TYPES,
  buildAskMapsLocalSeoProfile,
  buildTalkingWebsiteLeadPayload
};
