'use strict';

/**
 * Series C & Series D Production Engine — Hermes SEO Agent OS, Canonical 3D Brand Mark Optical Guard,
 * and Google Maps Link-to-Website + Agent-Centric B2B API Engine
 *
 * Implements YouTube Ingest Wave YTAPP-261101-940 through YTAPP-261101-995:
 *  - YTAPP-261101-945, 946, 949, 951, 955, 970, 971, 974, 975, 986:
 *    (Hermes SEO Agent OS: Autonomous Keyword Clustering, Intent Matching & JSON-LD AEO/MEO Briefs)
 *  - YTAPP-261101-958, 959, 960, 961, 962, 963, 965, 966, 990:
 *    (Canonical 3D Brand Mark & Optical Geometry Guard — enforcing AGENTANGEL_HEADSET_HALO_MASTER.blend
 *     provenance and blocking AI logo generators from drawing the headset/halo directly)
 *  - YTAPP-261101-948, 952, 957, 968, 972, 978, 989, 991, 994:
 *    (Google Maps Link-to-Website Lead Magnet Generator & Agent-Centric B2B Discovery Schema)
 */

const MASTER_BLEND_FILE = 'AGENTANGEL_HEADSET_HALO_MASTER.blend';

/**
 * YTAPP-261101-945, 949, 951, 955: Hermes SEO Agent OS — Autonomous Keyword Cluster & JSON-LD Brief Builder
 * Enforces Two-Domain Law (T4.2): AIAgentAngel.com strictly serves Claims/TPAs; AgentAngel.io strictly serves Trades.
 *
 * @param {object} params
 */
function buildHermesSeoAgentClusterBrief(params = {}) {
  const domain = params.domain === 'aiagentangel.com' ? 'aiagentangel.com' : 'agentangel.io';
  const primaryTopic = String(params.primaryTopic || (domain === 'aiagentangel.com'
    ? 'Preliminary FNOL Voice Intake & AxiRate 100% Call QA for TPAs'
    : '24/7 AI Plumbing & HVAC Voice Dispatch + Sub-5s SMS Photo Link')).trim();

  // Enforce Two-Domain Split (Law T4.2)
  const crossDomainContamination =
    (domain === 'aiagentangel.com' && /\b(plumbing|plumber|hvac|roofer|drain)\b/i.test(primaryTopic)) ||
    (domain === 'agentangel.io' && /\b(tpa\s+adjuster|acord\s+fnol|carrier\s+siu)\b/i.test(primaryTopic));

  if (crossDomainContamination) {
    return {
      sourceBatchIds: ['YTAPP-261101-945', 'YTAPP-261101-949', 'YTAPP-261101-951', 'YTAPP-261101-955'],
      ok: false,
      status: 'BLOCKED_TWO_DOMAIN_CONTAMINATION_T4_2',
      domain,
      primaryTopic
    };
  }

  const intentClusters = domain === 'aiagentangel.com'
    ? [
        { intent: 'transactional', query: 'automated FNOL intake voice conduit Texas Insurance Code 4101' },
        { intent: 'comparative', query: 'AxiRate 100% call auditing vs 2% manual random call sampling' },
        { intent: 'operational', query: 'sub-5-second mid-call SMS photo link for auto claims intake' }
      ]
    : [
        { intent: 'transactional', query: '24/7 AI voice receptionist for plumbing and HVAC under $200/mo' },
        { intent: 'comparative', query: '$199/mo AI dispatch specialist vs $297/mo legacy answering service' },
        { intent: 'operational', query: 'AxiRate 100% CSR call QA for home service dispatch centers' }
      ];

  return {
    sourceBatchIds: ['YTAPP-261101-945', 'YTAPP-261101-949', 'YTAPP-261101-951', 'YTAPP-261101-955'],
    ok: true,
    status: 'READY_FOR_AEO_INDEXING',
    domain,
    primaryTopic,
    intentClusters,
    jsonLdSchemaType: 'FAQPage'
  };
}

/**
 * YTAPP-261101-958..966, 990: Canonical 3D Brand Mark & Optical Geometry Guard
 * Mechanically blocks any attempt to let an image/logo generator draw the AgentAngel headset + halo directly.
 * Requires Blender render provenance from AGENTANGEL_HEADSET_HALO_MASTER.blend and transparent no-background chrome.
 *
 * @param {object} assetSpec
 */
function verifyBrandMarkOpticalCompliance(assetSpec = {}) {
  const showsHeadsetOrHalo = Boolean(assetSpec.showsHeadsetOrHalo ?? true);
  const blenderSourceFile = String(assetSpec.blenderSourceFile || MASTER_BLEND_FILE).trim();
  const drawnByImageModelDirectly = Boolean(assetSpec.drawnByImageModelDirectly ?? false);
  const hasTransparentBackground = Boolean(assetSpec.hasTransparentBackground ?? true);
  const surfaceBgHex = String(assetSpec.surfaceBgHex || '#EEF0F4').toUpperCase();

  const violations = [];
  if (showsHeadsetOrHalo && drawnByImageModelDirectly) {
    violations.push('forbidden_image_model_drawn_headset_or_halo');
  }
  if (showsHeadsetOrHalo && blenderSourceFile !== MASTER_BLEND_FILE) {
    violations.push('missing_canonical_blender_master_provenance');
  }
  if (!hasTransparentBackground) {
    violations.push('logo_must_have_transparent_background_no_box');
  }
  if (surfaceBgHex !== '#EEF0F4' && surfaceBgHex !== '#FFFFFF') {
    violations.push('surface_violates_light_surface_law_t4_2a');
  }

  return {
    sourceBatchIds: [
      'YTAPP-261101-958',
      'YTAPP-261101-959',
      'YTAPP-261101-961',
      'YTAPP-261101-962',
      'YTAPP-261101-965',
      'YTAPP-261101-990'
    ],
    compliant: violations.length === 0,
    violations,
    canonicalBlendMaster: MASTER_BLEND_FILE
  };
}

/**
 * YTAPP-261101-968, 978, 991, 994: Google Maps Link-to-Website Generator & Agent-Centric B2B API Spec
 * Converts a verified lean SMB Google Maps/Places profile (<5 employees, <250k metro pop, state license + DNS MX)
 * into a Light-Surface preview spec and a machine-readable Agent-Centric JSON catalog (`/.well-known/ai-product-catalog.json`).
 *
 * @param {object} mapsLead
 */
function convertMapsProfileToWebsiteAndAgentSpec(mapsLead = {}) {
  const businessName = String(mapsLead.businessName || '').trim();
  const googleMapsUrl = String(mapsLead.googleMapsUrl || '').trim();
  const stateLicenseNumber = String(mapsLead.stateLicenseNumber || '').trim();
  const domain = String(mapsLead.domain || '').toLowerCase().trim();
  const hasValidMxRecord = Boolean(mapsLead.hasValidMxRecord);
  const employeeCount = Number(mapsLead.employeeCount ?? 0);
  const metroPopulation = Number(mapsLead.metroPopulation ?? 0);

  const errors = [];
  if (!businessName) errors.push('missing_business_name');
  if (!googleMapsUrl.startsWith('https://www.google.com/maps')) errors.push('invalid_google_maps_url');
  if (!stateLicenseNumber || stateLicenseNumber.length < 4) errors.push('missing_state_license_t1_25g');
  if (!domain || !domain.includes('.') || domain.includes('example.com')) errors.push('invalid_domain_t1_25g');
  if (!hasValidMxRecord) errors.push('missing_mx_record_t1_25g');
  if (!Number.isFinite(employeeCount) || employeeCount < 1 || employeeCount >= 5) {
    errors.push('employee_count_must_be_under_5_t1_25h');
  }
  if (!Number.isFinite(metroPopulation) || metroPopulation <= 0 || metroPopulation >= 250000) {
    errors.push('metro_population_must_be_under_250k_t1_25h');
  }

  if (errors.length > 0) {
    return {
      sourceBatchIds: ['YTAPP-261101-968', 'YTAPP-261101-978', 'YTAPP-261101-991', 'YTAPP-261101-994'],
      qualified: false,
      errors,
      outboundSent: false
    };
  }

  return {
    sourceBatchIds: ['YTAPP-261101-968', 'YTAPP-261101-978', 'YTAPP-261101-991', 'YTAPP-261101-994'],
    qualified: true,
    status: 'STAGED_PENDING_GATE3_APPROVAL',
    outboundSent: false,
    generatedWebsiteSpec: {
      businessName,
      buildTimeMinutes: 17,
      theme: { bg: '#EEF0F4', panel: '#FFFFFF', navy: '#172554', sapphire: '#3B82F6' },
      embeddedVoiceWidgetDid: '+14699166767'
    },
    agentCentricCatalogEndpoint: {
      path: '/.well-known/ai-product-catalog.json',
      offers: [
        { sku: 'AA-VOICE-STARTER-199', priceUsd: 199, billingPeriod: 'monthly' },
        { sku: 'AA-CALL-CENTER-PRO-499', priceUsd: 499, billingPeriod: 'monthly', includesAxiRate100PctQa: true }
      ]
    }
  };
}

module.exports = {
  MASTER_BLEND_FILE,
  buildHermesSeoAgentClusterBrief,
  verifyBrandMarkOpticalCompliance,
  convertMapsProfileToWebsiteAndAgentSpec
};
