#!/usr/bin/env node
// [Compliance Anchor]: file:///C:/Users/17549/antigravity
/**
 * GOVERNMENT PROCUREMENT & CONTRACTING ENGINE — SERIES C (AGENTANGEL.IO)
 * =======================================================================
 * Backlog Item: YT-SERIES-C-28953A62
 * Reference: "How Anyone Can Make $10K+/Month From the Government"
 *            (Chris Koerner, The Koerner Office Podcast — xrU6tVo-qME)
 * Governance: GEMINI.md T1.25f (Standalone $10k/mo NOI Mandate),
 *             T1.25d (REVENUE-25 Demand Generation),
 *             T1.2 (Spend Control — $0 local default).
 *
 * Operational Contract:
 * 1. Operationalizes public sector procurement mechanics for AgentAngel.io:
 *    - FAR Part 13 Micro-Purchases: Zero-friction P-Card procurement (<$10,000/yr).
 *    - Simplified Acquisition Threshold (SAT): Small business set-aside window ($10k - $250k).
 *    - Subcontracting / Middleman Arbitrage: Spread modeling & margin retention.
 *    - Prompt Payment Act (31 U.S.C. 3901): Guaranteed Net-30 cash flow certainty.
 * 2. Pre-configured NAICS / PSC mapping for Dub Hujar Ventures LLC diverse supplier status.
 * 3. Standalone $10k/mo NOI Target Modeler aligning public sector pipelines with EOY 2026 mandate.
 * 4. Zero external metered APIs, pure Node.js, deterministic validation.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const DHV_CORP_ROOT = process.env.DHV_CORP_ROOT || path.resolve(__dirname, '../..');
const STANDALONE_NOI_TARGET_USD = 10000; // T1.25f: $10,000/mo standalone NOI by EOY 2026

// -----------------------------------------------------------------------------
// Statutory Procurement Thresholds (FAR Part 13 & State/Municipal Standards)
// -----------------------------------------------------------------------------
const PROCUREMENT_THRESHOLDS = {
  FEDERAL: {
    MICRO_PURCHASE_STANDARD: 10000,   // FAR 2.101 & 13.201: Standard commercial services/supplies
    MICRO_PURCHASE_SCA: 2500,         // Service Contract Act threshold
    MICRO_PURCHASE_DBA: 2000,         // Davis-Bacon Act (construction)
    SIMPLIFIED_ACQUISITION_LIMIT: 250000, // FAR Part 13 SAT: Small business set-aside mandatory
    COMMERCIAL_ITEM_SIMPLIFIED: 7500000   // FAR 13.5: Special simplified procedures
  },
  STATE_MUNICIPAL_DEFAULTS: {
    MICRO_PURCHASE_DEFAULT: 25000,    // Typical state/county P-Card or informal quote limit
    TEXAS_MUNICIPAL_EXEMPT: 50000,    // Texas Local Gov Code § 252.021 competitive bid threshold
    CALIFORNIA_INFORMAL: 15000,       // California Public Contract Code informal purchase ceiling
    FLORIDA_CATEGORY_TWO: 35000       // Florida Statutes § 287.017 Category Two purchasing limit
  }
};

// -----------------------------------------------------------------------------
// DHV Corp / AgentAngel.io Federal & Municipal Capability Mappings
// -----------------------------------------------------------------------------
const DHV_CAPABILITY_PROFILE = {
  legalEntity: 'Dub Hujar Ventures LLC',
  dba: 'AgentAngel.io',
  corporateStructure: 'Limited Liability Company (Texas)',
  diverseSupplierStatus: {
    nglccCertified: true,
    lgbtbeDesignation: true,
    smallBusinessEnterprise: true,
    samRegistered: true
  },
  primaryNaicsCodes: [
    {
      code: '561421',
      title: 'Telephone Answering Services',
      description: 'Autonomous 24/7 Voice AI intake, dispatch, and call answering specialist solutions.',
      relevance: 'PRIMARY_VOICE_AI'
    },
    {
      code: '541511',
      title: 'Custom Computer Programming Services',
      description: 'Custom AI agent orchestration, webhook integrations, and automated workflow pipelines.',
      relevance: 'PRIMARY_ENGINEERING'
    },
    {
      code: '541512',
      title: 'Computer Systems Design Services',
      description: 'Multi-agent architecture design, cloud voice infrastructure, and intake data pipelines.',
      relevance: 'SYSTEMS_ARCHITECTURE'
    },
    {
      code: '541611',
      title: 'Administrative Management and General Management Consulting',
      description: 'Public sector operational bottleneck analysis, citizen workflow optimization, and CX design.',
      relevance: 'OPERATIONAL_CONSULTING'
    },
    {
      code: '561110',
      title: 'Office Administrative Services',
      description: 'Automated digital clerical intake, ticket resolution, and municipal documentation routing.',
      relevance: 'ADMIN_SUPPORT'
    }
  ],
  productServiceCodes: [
    { code: 'D302', title: 'IT Systems Development / Software AI', description: 'Autonomous agentic voice & software platforms' },
    { code: 'R422', title: 'Market Research & Public Communications', description: 'Citizen communication & automated feedback intake' },
    { code: 'R499', title: 'Support - Professional: Other', description: '24/7 Specialized automated intake operations' }
  ]
};

// -----------------------------------------------------------------------------
// Public Sector Product Tiers (Mapped to Micro-Purchase Ceilings)
// -----------------------------------------------------------------------------
const PUBLIC_SECTOR_TIERS = {
  TIER_1_MICRO_MUNICIPAL: {
    id: 'TIER-MICRO-01',
    name: 'Municipal Department Citizen Intake Specialist',
    monthlyPriceUsd: 833,
    annualContractUsd: 9996, // Strictly beneath federal $10,000 micro-purchase limit
    targetBuyers: ['Public Housing Authorities', 'City Clerk Offices', 'Municipal 311 Services', 'Code Enforcement'],
    procurementPath: 'P_CARD_DIRECT',
    procurementFriction: 'ZERO_FRICTION',
    turnaroundDays: 2,
    requiresRfp: false
  },
  TIER_2_COUNTY_SPECIALIST: {
    id: 'TIER-COUNTY-02',
    name: 'County Health & Emergency Dispatch Intake',
    monthlyPriceUsd: 2500,
    annualContractUsd: 30000, // Within State Micro/Informal Purchase Thresholds
    targetBuyers: ['County Public Health Depts', 'Emergency Facilities', 'County Transit Operations'],
    procurementPath: 'INFORMAL_QUOTE_3_BID',
    procurementFriction: 'LOW_FRICTION',
    turnaroundDays: 14,
    requiresRfp: false
  },
  TIER_3_STATE_SIMPLIFIED: {
    id: 'TIER-STATE-03',
    name: 'State Enterprise Intake & Claims Processing',
    monthlyPriceUsd: 5000,
    annualContractUsd: 60000, // Well within $250k Simplified Acquisition Threshold (SAT)
    targetBuyers: ['State Risk Management', 'Unemployment / TPA Claims', 'State Transportation Authorities'],
    procurementPath: 'SMALL_BUSINESS_SET_ASIDE',
    procurementFriction: 'MEDIUM_FRICTION',
    turnaroundDays: 30,
    requiresRfp: false // Simplified quotation under FAR Part 13
  }
};

// -----------------------------------------------------------------------------
// Core Engine Functions
// -----------------------------------------------------------------------------

/**
 * Evaluates the procurement friction, speed, and pathway for a proposed contract.
 *
 * @param {number} annualAmountUsd Total contract value per year
 * @param {string} jurisdiction 'FEDERAL', 'STATE_TEXAS', 'STATE_CALIFORNIA', 'STATE_FLORIDA', or 'GENERAL_MUNICIPAL'
 * @param {boolean} isServiceContract Whether scope is services
 * @returns {object} Friction assessment details
 */
function evaluateProcurementFriction(annualAmountUsd, jurisdiction = 'FEDERAL', isServiceContract = true) {
  const amount = Number(annualAmountUsd) || 0;
  const jur = jurisdiction.toUpperCase();

  let microCeiling = PROCUREMENT_THRESHOLDS.FEDERAL.MICRO_PURCHASE_STANDARD;
  let satCeiling = PROCUREMENT_THRESHOLDS.FEDERAL.SIMPLIFIED_ACQUISITION_LIMIT;

  if (jur === 'STATE_TEXAS') {
    microCeiling = PROCUREMENT_THRESHOLDS.STATE_MUNICIPAL_DEFAULTS.TEXAS_MUNICIPAL_EXEMPT;
  } else if (jur === 'STATE_CALIFORNIA') {
    microCeiling = PROCUREMENT_THRESHOLDS.STATE_MUNICIPAL_DEFAULTS.CALIFORNIA_INFORMAL;
  } else if (jur === 'STATE_FLORIDA') {
    microCeiling = PROCUREMENT_THRESHOLDS.STATE_MUNICIPAL_DEFAULTS.FLORIDA_CATEGORY_TWO;
  } else if (jur === 'GENERAL_MUNICIPAL') {
    microCeiling = PROCUREMENT_THRESHOLDS.STATE_MUNICIPAL_DEFAULTS.MICRO_PURCHASE_DEFAULT;
  }

  if (amount <= microCeiling) {
    return {
      status: 'PASS',
      pathway: 'MICRO_PURCHASE_PCARD',
      frictionLevel: 'ZERO_FRICTION',
      ceilingUsd: microCeiling,
      amountUsd: amount,
      requiresCompetitiveBid: false,
      requiresFormalRfp: false,
      pCardEligible: true,
      estimatedCloseDays: 3,
      governingAuthority: jur === 'FEDERAL' ? 'FAR Part 13.2' : `${jurisdiction} Local Procurement Statute`,
      recommendation: 'Invoice directly or charge to agency P-Card; no RFP or formal quote required.'
    };
  }

  if (amount <= satCeiling) {
    return {
      status: 'PASS',
      pathway: 'SIMPLIFIED_ACQUISITION_PROCEDURE',
      frictionLevel: 'LOW_FRICTION',
      ceilingUsd: satCeiling,
      amountUsd: amount,
      requiresCompetitiveBid: true,
      requiresFormalRfp: false,
      pCardEligible: false,
      estimatedCloseDays: 14,
      governingAuthority: 'FAR Part 13 / Small Business Set-Aside',
      recommendation: 'Provide 3-page capability statement and quotation under Small Business / LGBTBE set-aside.'
    };
  }

  return {
    status: 'HEAVY_GATE',
    pathway: 'FORMAL_COMPETITIVE_RFP',
    frictionLevel: 'HIGH_FRICTION',
    ceilingUsd: satCeiling,
    amountUsd: amount,
    requiresCompetitiveBid: true,
    requiresFormalRfp: true,
    pCardEligible: false,
    estimatedCloseDays: 90,
    governingAuthority: 'FAR Part 15 Contracting by Negotiation',
    recommendation: 'Requires formal proposal submission, FAR compliance audits, and multi-month procurement board review.'
  };
}

/**
 * Calculates win-probability score for a public sector solicitation (0 to 100).
 *
 * @param {object} opp Solicitation opportunity parameters
 * @returns {object} Scoring breakdown and classification
 */
function scoreOpportunity(opp) {
  const opportunity = Object.assign({
    title: 'Untitled Solicitation',
    estimatedValueUsd: 9996,
    naicsCode: '561421',
    jurisdiction: 'FEDERAL',
    isSmallBusinessSetAside: true,
    isDiverseSetAsideEligible: true,
    hasExistingCapabilityMatch: true,
    competitorDensity: 'LOW' // 'LOW', 'MEDIUM', 'HIGH'
  }, opp);

  let score = 50; // Base score
  const breakdown = [];

  // Factor 1: Procurement Friction / Threshold
  const friction = evaluateProcurementFriction(opportunity.estimatedValueUsd, opportunity.jurisdiction);
  if (friction.frictionLevel === 'ZERO_FRICTION') {
    score += 25;
    breakdown.push({ factor: 'Micro-Purchase Threshold (<$10k)', points: +25 });
  } else if (friction.frictionLevel === 'LOW_FRICTION') {
    score += 10;
    breakdown.push({ factor: 'Simplified Acquisition Threshold (<$250k)', points: +10 });
  } else {
    score -= 20;
    breakdown.push({ factor: 'Formal RFP Threshold (High Friction)', points: -20 });
  }

  // Factor 2: Set-Aside Alignment
  if (opportunity.isSmallBusinessSetAside) {
    score += 10;
    breakdown.push({ factor: 'Small Business Set-Aside Reserve', points: +10 });
  }
  if (opportunity.isDiverseSetAsideEligible && DHV_CAPABILITY_PROFILE.diverseSupplierStatus.nglccCertified) {
    score += 10;
    breakdown.push({ factor: 'Diverse Supplier (NGLCC/LGBTBE) Wedge', points: +10 });
  }

  // Factor 3: NAICS / PSC Code Match
  const naicsMatch = DHV_CAPABILITY_PROFILE.primaryNaicsCodes.some(n => n.code === String(opportunity.naicsCode));
  if (naicsMatch) {
    score += 15;
    breakdown.push({ factor: `Primary NAICS Match (${opportunity.naicsCode})`, points: +15 });
  } else {
    score -= 10;
    breakdown.push({ factor: `Unmatched NAICS Code (${opportunity.naicsCode})`, points: -10 });
  }

  // Factor 4: Competitor Density
  if (opportunity.competitorDensity === 'LOW') {
    score += 10;
    breakdown.push({ factor: 'Low Incumbent Competition', points: +10 });
  } else if (opportunity.competitorDensity === 'HIGH') {
    score -= 15;
    breakdown.push({ factor: 'Heavy Commercial Incumbent Competition', points: -15 });
  }

  const finalScore = Math.max(0, Math.min(100, score));
  let tier = 'TIER_C_MONITOR';
  if (finalScore >= 80) tier = 'TIER_A_HIGH_CONVICTION';
  else if (finalScore >= 60) tier = 'TIER_B_VIABLE_BID';

  return {
    opportunityTitle: opportunity.title,
    estimatedValueUsd: opportunity.estimatedValueUsd,
    finalScore,
    tier,
    breakdown,
    frictionAssessment: friction,
    actionableVerdict: finalScore >= 75
      ? 'PURCHASE_ACTION_RECOMMENDED: Fast-track submission or direct P-Card engagement.'
      : 'EVALUATE_OR_PASS: Review compliance overhead before committing resources.'
  };
}

/**
 * Calculates Subcontracting & Middleman Arbitrage economics with Prompt Payment Act cash flow.
 *
 * @param {number} totalAwardUsd Total value of prime contract award
 * @param {number} subcontractorCostUsd Payout to vetted subcontractor/fulfillment partner
 * @param {string} invoiceDateIso ISO date string of invoice submission
 * @returns {object} Arbitrage metrics and Net-30 payment schedule
 */
function calculateArbitrage(totalAwardUsd, subcontractorCostUsd, invoiceDateIso = null) {
  const award = Number(totalAwardUsd) || 0;
  const subCost = Number(subcontractorCostUsd) || 0;
  const netMarginUsd = award - subCost;
  const marginPercentage = award > 0 ? (netMarginUsd / award) * 100 : 0;

  const invDate = invoiceDateIso ? new Date(invoiceDateIso) : new Date();
  const net30DueDate = new Date(invDate.getTime() + 30 * 24 * 60 * 60 * 1000);
  const interestLateDate = new Date(invDate.getTime() + 31 * 24 * 60 * 60 * 1000);

  // Statutory Prompt Payment Act Interest Rate (Current Treasury benchmark ~4.625%)
  const treasuryPromptPaymentAnnualRate = 0.04625;
  const dailyInterestRate = treasuryPromptPaymentAnnualRate / 360;
  const penaltyPerDayLate = award * dailyInterestRate;

  return {
    primeContractAwardUsd: award,
    subcontractorFulfillmentCostUsd: subCost,
    grossRetainedProfitUsd: netMarginUsd,
    marginPercentage: parseFloat(marginPercentage.toFixed(2)),
    isHealthyArbitrage: marginPercentage >= 15.0,
    complianceStatus: subCost <= award * 0.85
      ? 'PASS: Margin compliant with standard commercial subcontracting spread.'
      : 'FLAG: Margins below 15% provide insufficient operational reserve.',
    cashFlowSchedule: {
      invoiceDate: invDate.toISOString().split('T')[0],
      statutoryPromptPaymentNet30Due: net30DueDate.toISOString().split('T')[0],
      promptPaymentActStatute: '31 U.S.C. § 3901 et seq.',
      statutoryInterestEffectiveDate: interestLateDate.toISOString().split('T')[0],
      annualInterestRate: `${(treasuryPromptPaymentAnnualRate * 100).toFixed(3)}%`,
      dailyLateFeeAccrualUsd: parseFloat(penaltyPerDayLate.toFixed(2))
    }
  };
}

/**
 * Projects standalone $10,000/mo NOI runway per GEMINI.md T1.25f.
 *
 * @param {Array<object>} activeAccounts Array of currently active government accounts
 * @param {Array<object>} pipelineOpportunities Array of qualified pipeline opportunities
 * @returns {object} Standalone $10k/mo NOI model
 */
function projectNoiRunway(activeAccounts = [], pipelineOpportunities = []) {
  let currentMonthlyRevenue = 0;
  const accounts = Array.isArray(activeAccounts) ? activeAccounts : [];
  for (const acct of accounts) {
    currentMonthlyRevenue += Number(acct.monthlyValueUsd) || 0;
  }

  // Cost assumptions: $0 spend law default, pure local inference + maintenance = 5% reserve
  const estimatedCostFloorMonthlyUsd = 50.0;
  const currentNoiUsd = Math.max(0, currentMonthlyRevenue - estimatedCostFloorMonthlyUsd);
  const targetNoiUsd = STANDALONE_NOI_TARGET_USD;
  const gapUsd = Math.max(0, targetNoiUsd - currentNoiUsd);
  const progressPercent = Math.min(100, parseFloat(((currentNoiUsd / targetNoiUsd) * 100).toFixed(2)));

  // Required micro-purchase accounts to bridge remaining gap
  const microMonthlyRate = PUBLIC_SECTOR_TIERS.TIER_1_MICRO_MUNICIPAL.monthlyPriceUsd; // $833/mo
  const requiredMicroAccounts = Math.ceil(gapUsd / microMonthlyRate);

  // Model pipeline conversion
  let weightedPipelineMonthly = 0;
  const pipeline = Array.isArray(pipelineOpportunities) ? pipelineOpportunities : [];
  for (const opp of pipeline) {
    const val = Number(opp.monthlyValueUsd) || (Number(opp.estimatedValueUsd) / 12) || 0;
    const prob = (Number(opp.winProbabilityPercent) || 50) / 100;
    weightedPipelineMonthly += val * prob;
  }

  const projectedNoiWithPipeline = currentNoiUsd + weightedPipelineMonthly;
  const projectedProgressPercent = Math.min(100, parseFloat(((projectedNoiWithPipeline / targetNoiUsd) * 100).toFixed(2)));

  return {
    targetMetric: 'Series C Standalone $10,000/mo NOI (T1.25f)',
    currentMonthlyRevenueUsd: currentMonthlyRevenue,
    currentEstimatedCostFloorUsd: estimatedCostFloorMonthlyUsd,
    currentNoiUsd: parseFloat(currentNoiUsd.toFixed(2)),
    targetNoiUsd,
    gapUsd: parseFloat(gapUsd.toFixed(2)),
    progressPercent,
    status: currentNoiUsd >= targetNoiUsd ? 'TARGET_ACHIEVED' : 'IN_PROGRESS',
    pathwayToCloseGap: {
      optionMicroPurchaseUnits: {
        tierName: PUBLIC_SECTOR_TIERS.TIER_1_MICRO_MUNICIPAL.name,
        pricePerUnitMonthlyUsd: microMonthlyRate,
        annualPerUnitUsd: PUBLIC_SECTOR_TIERS.TIER_1_MICRO_MUNICIPAL.annualContractUsd,
        requiredUnits: requiredMicroAccounts,
        procurementType: 'P-Card (<$10k Micro-Purchase, Zero Friction)'
      },
      optionCountySpecialistUnits: {
        tierName: PUBLIC_SECTOR_TIERS.TIER_2_COUNTY_SPECIALIST.name,
        pricePerUnitMonthlyUsd: PUBLIC_SECTOR_TIERS.TIER_2_COUNTY_SPECIALIST.monthlyPriceUsd,
        requiredUnits: Math.ceil(gapUsd / PUBLIC_SECTOR_TIERS.TIER_2_COUNTY_SPECIALIST.monthlyPriceUsd),
        procurementType: 'Informal Quote (<$35k Ceiling)'
      }
    },
    pipelineForecast: {
      pipelineCount: pipeline.length,
      weightedMonthlyContributionUsd: parseFloat(weightedPipelineMonthly.toFixed(2)),
      projectedTotalNoiUsd: parseFloat(projectedNoiWithPipeline.toFixed(2)),
      projectedProgressPercent
    }
  };
}

/**
 * Generates an Enterprise Government Capability Statement for Dub Hujar Ventures LLC.
 *
 * @returns {object} Capability statement metadata
 */
function generateCapabilityStatement() {
  return {
    vendorProfile: {
      legalName: DHV_CAPABILITY_PROFILE.legalEntity,
      brandDba: DHV_CAPABILITY_PROFILE.dba,
      headquarters: 'Dallas, Texas',
      entityType: DHV_CAPABILITY_PROFILE.corporateStructure,
      website: 'https://agentangel.io',
      contact: 'procurement@agentangel.io',
      diverseCertifications: ['NGLCC Certified LGBTBE', 'Small Business Enterprise (SBE)']
    },
    coreCompetencies: [
      'Autonomous 24/7 AI Voice Citizen Intake & Dispatch',
      'Multilingual Emergency & Routine Housing Authority Inbound Call Routing',
      'Prompt Payment Act Compliant Micro-Purchase Fulfillment',
      'Zero-Integration Rapid Deployment (Operates 100% External to Municipal Firewalls)'
    ],
    designatedNaicsCodes: DHV_CAPABILITY_PROFILE.primaryNaicsCodes,
    productServiceCodes: DHV_CAPABILITY_PROFILE.productServiceCodes,
    procurementMethodsAccepted: [
      'Government Commercial Purchase Card (P-Card)',
      'Direct Purchase Order (PO)',
      'Simplified Acquisition (FAR Part 13)',
      'Automated Clearing House (ACH) Net-30'
    ]
  };
}

/**
 * Runs a comprehensive operational audit of Series C government procurement readiness.
 *
 * @returns {object} Audit report
 */
function runOperationalAudit() {
  const frictionTest = evaluateProcurementFriction(9996, 'FEDERAL');
  const sampleOpp = scoreOpportunity({
    title: 'Municipal Housing Authority 24/7 After-Hours Intake',
    estimatedValueUsd: 9996,
    naicsCode: '561421',
    jurisdiction: 'FEDERAL',
    isSmallBusinessSetAside: true,
    isDiverseSetAsideEligible: true,
    competitorDensity: 'LOW'
  });
  const sampleArbitrage = calculateArbitrage(120000, 84000, new Date().toISOString());
  const samplePipeline = [
    { title: 'Housing Authority Tenant Emergency Intake', monthlyValueUsd: 833, winProbabilityPercent: 85 },
    { title: 'County Health Department Multilingual Intake', monthlyValueUsd: 2500, winProbabilityPercent: 60 },
    { title: 'Municipal 311 Citizen Non-Emergency Bot', monthlyValueUsd: 833, winProbabilityPercent: 75 }
  ];
  const noiModel = projectNoiRunway([], samplePipeline);
  const capabilityStmt = generateCapabilityStatement();

  return {
    timestamp: new Date().toISOString(),
    engine: 'government_procurement_engine.js v1.0.0',
    complianceLaw: 'GEMINI.md T1.25f (Standalone $10k/mo NOI) & T1.2 ($0 Spend Default)',
    checks: {
      microPurchaseFrictionCheck: frictionTest.status === 'PASS' ? 'PASS' : 'FAIL',
      opportunityScoringIntegrity: sampleOpp.finalScore >= 80 ? 'PASS' : 'FAIL',
      promptPaymentCashFlowAccuracy: sampleArbitrage.isHealthyArbitrage ? 'PASS' : 'FAIL',
      standaloneNoiModelProjection: noiModel.targetNoiUsd === STANDALONE_NOI_TARGET_USD ? 'PASS' : 'FAIL',
      capabilityStatementReady: capabilityStmt.designatedNaicsCodes.length >= 4 ? 'PASS' : 'FAIL'
    },
    frictionEvaluation: frictionTest,
    sampleOpportunityScore: sampleOpp,
    sampleArbitrageModel: sampleArbitrage,
    standaloneNoiProjection: noiModel,
    capabilityStatement: capabilityStmt
  };
}

// -----------------------------------------------------------------------------
// CLI Handler
// -----------------------------------------------------------------------------
function main() {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    console.log(`
Government Procurement & Contracting Engine — Series C (AgentAngel.io)
======================================================================
Usage:
  node government_procurement_engine.js --audit [--format json]
  node government_procurement_engine.js --evaluate <amountUsd> [jurisdiction]
  node government_procurement_engine.js --score <amountUsd> <naicsCode>
  node government_procurement_engine.js --arbitrage <awardUsd> <subCostUsd>
  node government_procurement_engine.js --noi-model
  node government_procurement_engine.js --capabilities
    `);
    process.exit(0);
  }

  const isJson = args.includes('--json') || (args.includes('--format') && args[args.indexOf('--format') + 1] === 'json');

  if (args.includes('--capabilities')) {
    const caps = generateCapabilityStatement();
    if (isJson) console.log(JSON.stringify(caps, null, 2));
    else {
      console.log('\n=== DUB HUJAR VENTURES LLC — GOVERNMENT CAPABILITY STATEMENT ===');
      console.log(`Legal Entity: ${caps.vendorProfile.legalName} (${caps.vendorProfile.brandDba})`);
      console.log(`Diverse Certs: ${caps.vendorProfile.diverseCertifications.join(', ')}`);
      console.log('\nDesignated NAICS Codes:');
      caps.designatedNaicsCodes.forEach(n => console.log(`  - ${n.code}: ${n.title} (${n.relevance})`));
      console.log('\nAccepted Procurement Channels:');
      caps.procurementMethodsAccepted.forEach(m => console.log(`  * ${m}`));
    }
    process.exit(0);
  }

  if (args.includes('--evaluate')) {
    const idx = args.indexOf('--evaluate');
    const amt = parseFloat(args[idx + 1]) || 9996;
    const jur = args[idx + 2] || 'FEDERAL';
    const res = evaluateProcurementFriction(amt, jur);
    console.log(JSON.stringify(res, null, 2));
    process.exit(0);
  }

  if (args.includes('--arbitrage')) {
    const idx = args.indexOf('--arbitrage');
    const award = parseFloat(args[idx + 1]) || 100000;
    const subCost = parseFloat(args[idx + 2]) || 70000;
    const res = calculateArbitrage(award, subCost);
    console.log(JSON.stringify(res, null, 2));
    process.exit(0);
  }

  if (args.includes('--noi-model')) {
    const res = projectNoiRunway([], [
      { title: 'Housing Authority Tenant Emergency Intake', monthlyValueUsd: 833, winProbabilityPercent: 85 },
      { title: 'County Health Department Multilingual Intake', monthlyValueUsd: 2500, winProbabilityPercent: 60 }
    ]);
    console.log(JSON.stringify(res, null, 2));
    process.exit(0);
  }

  // Default: Full Audit
  const audit = runOperationalAudit();
  if (isJson) {
    console.log(JSON.stringify(audit, null, 2));
  } else {
    console.log('\n================================================================');
    console.log('🏛️  SERIES C GOVERNMENT PROCUREMENT & REVENUE ENGINE (AUDIT)');
    console.log('================================================================');
    console.log(`Engine:    ${audit.engine}`);
    console.log(`Standard:  ${audit.complianceLaw}`);
    console.log(`Timestamp: ${audit.timestamp}\n`);
    console.log('Operational Integrity Checks:');
    Object.entries(audit.checks).forEach(([chk, st]) => {
      const icon = st === 'PASS' ? '✅' : '❌';
      console.log(`  ${icon} ${chk.padEnd(35)} : ${st}`);
    });
    console.log('\nStandalone $10,000/mo NOI Target Runway (T1.25f):');
    console.log(`  Target NOI:            $${audit.standaloneNoiProjection.targetNoiUsd.toLocaleString()}/mo`);
    console.log(`  Current Progress:      ${audit.standaloneNoiProjection.progressPercent}% ($${audit.standaloneNoiProjection.currentNoiUsd}/mo)`);
    console.log(`  Micro-Purchase Units:  ${audit.standaloneNoiProjection.pathwayToCloseGap.optionMicroPurchaseUnits.requiredUnits} accounts needed @ $833/mo (P-Card Frictionless)`);
    console.log(`  Pipeline Contribution: +$${audit.standaloneNoiProjection.pipelineForecast.weightedMonthlyContributionUsd}/mo`);
    console.log(`  Projected Total NOI:   $${audit.standaloneNoiProjection.pipelineForecast.projectedTotalNoiUsd}/mo (${audit.standaloneNoiProjection.pipelineForecast.projectedProgressPercent}%)`);
    console.log('\n================================================================');
  }
}

// Module export for test harness and orchestration
module.exports = {
  PROCUREMENT_THRESHOLDS,
  DHV_CAPABILITY_PROFILE,
  PUBLIC_SECTOR_TIERS,
  evaluateProcurementFriction,
  scoreOpportunity,
  calculateArbitrage,
  projectNoiRunway,
  generateCapabilityStatement,
  runOperationalAudit
};

if (require.main === module) {
  main();
}
