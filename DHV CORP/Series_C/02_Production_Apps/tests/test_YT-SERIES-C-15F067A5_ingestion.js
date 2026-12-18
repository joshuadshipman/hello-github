/**
 * Verification Test Suite for YT-SERIES-C-15F067A5
 * ===============================================
 * Verifies the Autonomous McKinsey-Grade AI Consultant Engine,
 * Second Brain strategy notes, governance briefs, and infrastructure logging.
 * 
 * Video ID: ev2G0HBGH5c ("This AI Tool Works Like a $300,000 McKinsey Consultant")
 * Scope: Series C Engine & Estate-Wide Strategic Advisory
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { AutonomousConsultantEngine, VERTICAL_PROFILES } = require('../02_Production_Apps/autonomous_mckinsey_consultant_engine');

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failed++;
  }
}

async function runTests() {
  console.log('================================================================');
  console.log('RUNNING TEST SUITE: YT-SERIES-C-15F067A5 (Autonomous Consultant)');
  console.log('================================================================\n');

  const engine = new AutonomousConsultantEngine();

  // ---------------------------------------------------------------------------
  // SUITE 1: Telemetry Ingestion & Data Normalization
  // ---------------------------------------------------------------------------
  console.log('[SUITE 1] Telemetry Ingestion & Normalization:');
  
  // Test 1.1: Valid Ingestion
  const rawClient = {
    domain: 'eliteplumbingpro.com',
    monthlyVisits: 28500,
    bounceRate: 0.58,
    pagesPerVisit: 2.9,
    avgVisitDurationSeconds: 110,
    sources: {
      organicSearch: 0.35,
      paidSearch: 0.45,
      direct: 0.15,
      referral: 0.03,
      social: 0.02
    },
    topKeywords: ['emergency plumber dallas', 'water heater repair', 'slab leak detection'],
    estimatedMonthlyAdSpendUSD: 7500
  };

  const clientNormalized = engine.ingestMarketTelemetry(rawClient);
  assert(clientNormalized.domain === 'eliteplumbingpro.com', 'Domain normalized to lowercase string');
  assert(clientNormalized.monthlyVisits === 28500, 'Monthly visits parsed accurately');
  assert(clientNormalized.bounceRate === 0.58, 'Bounce rate bounded and preserved');
  assert(clientNormalized.pagesPerVisit === 2.9, 'Pages per visit preserved');
  assert(clientNormalized.avgVisitDurationSeconds === 110, 'Visit duration parsed');
  assert(clientNormalized.sources.organicSearch === 0.35, 'Organic search share matches');
  assert(clientNormalized.sources.paidSearch === 0.45, 'Paid search share matches');
  assert(clientNormalized.topKeywords.length === 3, 'Top keywords preserved');
  assert(clientNormalized.estimatedMonthlyAdSpendUSD === 7500, 'Estimated ad spend recorded');

  // Test 1.2: Normalization of Non-Summing Shares
  const rawUnnormalized = {
    domain: 'roughshare.com',
    visits: 10000,
    sources: {
      organic: 10,
      paid: 30
    }
  };
  const unnormNormalized = engine.ingestMarketTelemetry(rawUnnormalized);
  const totalShare = Object.values(unnormNormalized.sources).reduce((a, b) => a + b, 0);
  assert(Math.abs(totalShare - 1.0) < 0.001, `Traffic shares normalized to 1.0 (Sum: ${totalShare})`);

  // Test 1.3: Error Handling for Malformed Payloads
  let threwNull = false;
  try {
    engine.ingestMarketTelemetry(null);
  } catch (err) {
    threwNull = true;
  }
  assert(threwNull, 'Throws error when payload is null');

  let threwEmptyDomain = false;
  try {
    engine.ingestMarketTelemetry({ domain: '   ' });
  } catch (err) {
    threwEmptyDomain = true;
  }
  assert(threwEmptyDomain, 'Throws error when domain is empty whitespace');

  // ---------------------------------------------------------------------------
  // SUITE 2: Multi-Vector Competitive Matrix & Gap Diagnostics
  // ---------------------------------------------------------------------------
  console.log('\n[SUITE 2] Multi-Vector Competitive Matrix & Gap Diagnostics:');

  const rawCompetitors = [
    {
      domain: 'superiordfwplumbing.com',
      monthlyVisits: 65000,
      bounceRate: 0.38,
      pagesPerVisit: 4.5,
      avgVisitDurationSeconds: 190,
      sources: { organic: 0.60, paid: 0.15, direct: 0.20, referral: 0.03, social: 0.02 },
      estimatedMonthlyAdSpendUSD: 4500
    },
    {
      domain: 'fastplumbingservice.com',
      monthlyVisits: 14000,
      bounceRate: 0.65,
      pagesPerVisit: 1.8,
      avgVisitDurationSeconds: 70,
      sources: { organic: 0.20, paid: 0.65, direct: 0.10, referral: 0.03, social: 0.02 },
      estimatedMonthlyAdSpendUSD: 9000
    }
  ];

  const normalizedCompetitors = rawCompetitors.map(c => engine.ingestMarketTelemetry(c));
  const matrix = engine.generateCompetitiveMatrix(clientNormalized, normalizedCompetitors);

  assert(matrix.clientDomain === 'eliteplumbingpro.com', 'Matrix client domain matches');
  assert(matrix.entities.length === 3, 'Matrix includes client + 2 competitors');
  assert(matrix.marketLeaderDomain === 'superiordfwplumbing.com', 'Market leader correctly identified');
  assert(matrix.clientRank >= 1 && matrix.clientRank <= 3, `Client rank computed (#${matrix.clientRank})`);
  assert(matrix.clientCompositeScore > 0 && matrix.clientCompositeScore <= 100, `Composite health score valid (${matrix.clientCompositeScore}/100)`);
  assert(matrix.gapToLeader >= 0, `Gap to leader calculated (${matrix.gapToLeader} pts)`);

  const clientScored = matrix.entities.find(e => e.isClient);
  assert(clientScored.vulnerabilities.includes('High funnel leakage (Bounce rate > 55%)'), 'Detected high bounce rate vulnerability');

  // ---------------------------------------------------------------------------
  // SUITE 3: Contra-Seasonal Spend Arbitrage Detection
  // ---------------------------------------------------------------------------
  console.log('\n[SUITE 3] Contra-Seasonal Spend Arbitrage Detection:');

  const arbitrageQ1 = engine.detectContraSeasonalArbitrage(clientNormalized, 'home_services_trades', { quarter: 'q1', averageCpcUSD: 12.00 });
  assert(arbitrageQ1.verticalId === 'home_services_trades', 'Vertical correctly mapped');
  assert(arbitrageQ1.analyzedQuarter === 'Q1', 'Quarter parsed as Q1');
  assert(Array.isArray(arbitrageQ1.quarterlyTrajectory), 'Quarterly trajectory returned');
  assert(arbitrageQ1.quarterlyTrajectory.length === 4, 'Includes all 4 quarters');
  assert(arbitrageQ1.budgetRecommendation.recommendedMonthlyAdSpendUSD > 0, 'Recommended monthly ad spend computed');
  assert(arbitrageQ1.budgetRecommendation.projectedMonthlyCostEfficiencyGainUSD >= 0, 'Cost efficiency gain computed');

  const arbitrageQ4 = engine.detectContraSeasonalArbitrage(clientNormalized, 'home_services_trades', { quarter: 'q4', averageCpcUSD: 12.00 });
  assert(arbitrageQ4.analyzedQuarter === 'Q4', 'Quarter parsed as Q4');
  assert(arbitrageQ4.activeQuarterData.arbitrageYieldMultiplier > 0, `Arbitrage yield multiplier computed (${arbitrageQ4.activeQuarterData.arbitrageYieldMultiplier}x)`);

  // ---------------------------------------------------------------------------
  // SUITE 4: 90-Day Transformation Roadmap Synthesis
  // ---------------------------------------------------------------------------
  console.log('\n[SUITE 4] 90-Day Transformation Roadmap Synthesis:');

  const roadmap = engine.synthesize90DayRoadmap(matrix, arbitrageQ4, 'home_services_trades');
  assert(roadmap.phases.length === 3, 'Roadmap contains exactly 3 MECE phases');
  assert(roadmap.phases[0].phaseNumber === 1 && roadmap.phases[0].timeframe === 'Days 1 - 30', 'Phase 1 timeframe correct');
  assert(roadmap.phases[1].phaseNumber === 2 && roadmap.phases[1].timeframe === 'Days 31 - 60', 'Phase 2 timeframe correct');
  assert(roadmap.phases[2].phaseNumber === 3 && roadmap.phases[2].timeframe === 'Days 61 - 90', 'Phase 3 timeframe correct');
  assert(roadmap.phases.every(p => p.deliverables.length >= 3), 'Each phase has >= 3 specific deliverables');
  assert(roadmap.phases.every(p => p.kpis.length >= 2), 'Each phase has >= 2 target KPIs');
  assert(roadmap.totalProjectedEconomicValueUSD >= 100000, `Projected economic value calculated ($${roadmap.totalProjectedEconomicValueUSD.toLocaleString()})`);
  assert(roadmap.implementationConfidence > 0.85, 'Confidence score exceeds 0.85');

  // ---------------------------------------------------------------------------
  // SUITE 5: C-Suite Deliverable & HTML Slide Deck Generation
  // ---------------------------------------------------------------------------
  console.log('\n[SUITE 5] C-Suite Deliverable & Presentation Deck Generation:');

  const fullReport = engine.generateExecutiveReport({
    clientTelemetry: rawClient,
    competitorsTelemetry: rawCompetitors,
    verticalId: 'home_services_trades',
    marketContext: { quarter: 'q4', averageCpcUSD: 14.50 }
  });

  assert(fullReport.reportId.startsWith('CONSULT-REPORT-'), 'Report ID properly formatted');
  assert(fullReport.clientDomain === 'eliteplumbingpro.com', 'Report domain matches');
  assert(typeof fullReport.executiveSummary === 'string' && fullReport.executiveSummary.length > 50, 'Executive summary generated');
  
  // Markdown validation
  assert(typeof fullReport.markdownReport === 'string', 'Markdown report generated');
  assert(fullReport.markdownReport.includes('# 🏛️ Executive Strategic Advisory Brief'), 'Markdown contains top heading');
  assert(fullReport.markdownReport.includes('## 2. Competitive Benchmarking Matrix'), 'Markdown contains matrix table');
  assert(fullReport.markdownReport.includes('## 4. 90-Day Strategic Execution Roadmap'), 'Markdown contains roadmap section');

  // HTML Presentation Deck validation
  const html = fullReport.htmlPresentation;
  assert(typeof html === 'string', 'HTML presentation generated');
  assert(html.includes('<!DOCTYPE html>'), 'HTML contains valid DOCTYPE');
  assert(html.includes('<title>Strategic Briefing:'), 'HTML contains title tag');
  assert(html.includes('class="deck-container"'), 'HTML contains deck-container wrapper');
  assert(html.includes('class="slide"'), 'HTML contains slide elements');
  assert(html.includes('eliteplumbingpro.com'.toUpperCase()), 'HTML references client domain in uppercase');
  assert(html.includes('superiordfwplumbing.com'), 'HTML references competitor domain');
  assert(html.includes('Arbitrage Yield Multiplier'), 'HTML references arbitrage metrics');
  assert(html.includes('Phase 1:'), 'HTML renders roadmap Phase 1');
  assert(html.includes('Phase 2:'), 'HTML renders roadmap Phase 2');
  assert(html.includes('Phase 3:'), 'HTML renders roadmap Phase 3');

  // ---------------------------------------------------------------------------
  // SUITE 6: Vertical Specialization Profiles
  // ---------------------------------------------------------------------------
  console.log('\n[SUITE 6] Vertical Specialization Profiles:');

  const requiredProfiles = ['insurance_claims', 'home_services_trades', 'legal_personal_injury', 'b2b_saas', 'dental_health'];
  for (const profId of requiredProfiles) {
    const prof = VERTICAL_PROFILES[profId];
    assert(Boolean(prof), `Profile exists for ${profId}`);
    assert(Boolean(prof.name), `Profile ${profId} has name`);
    assert(Boolean(prof.targetPersona), `Profile ${profId} has targetPersona`);
    assert(Array.isArray(prof.keyMetrics) && prof.keyMetrics.length >= 3, `Profile ${profId} has >= 3 key metrics`);
    assert(Boolean(prof.seasonalityPattern && prof.seasonalityPattern.q1), `Profile ${profId} has seasonality curve`);
  }

  // ---------------------------------------------------------------------------
  // SUITE 7: Strategy Vault Notes, Ingestion Logs, & Governance
  // ---------------------------------------------------------------------------
  console.log('\n[SUITE 7] Strategy Vault Notes, Ingestion Logs, & Governance:');

  const seriesCBriefPath = path.join(__dirname, '..', '01_Strategy_Docs', 'brain', 'YT_SERIES_C_ev2G0HBGH5c.md');
  const seriesBBriefPath = path.join(__dirname, '..', '..', 'Series_B', '01_Strategy_Docs', 'brain', 'YT_SERIES_B_ev2G0HBGH5c.md');
  const orchBriefPath = path.join(__dirname, '..', '..', 'Governance', 'OVERNIGHT_2026-07-17', 'briefs', 'orch', 'YT-SERIES-C-15F067A5_brief.md');
  const ingestionsJsonPath = path.join(__dirname, '..', '04_Infrastructure_Logs', 'Logs', 'YOUTUBE_INGESTIONS.json');
  const actionItemsJsonlPath = path.join(__dirname, '..', '04_Infrastructure_Logs', 'Logs', 'ACTION_ITEMS.jsonl');
  const manifestPath = path.join(__dirname, '..', '01_Strategy_Docs', 'brain', 'SECOND_BRAIN_MANIFEST.md');

  // Series C Brief
  assert(fs.existsSync(seriesCBriefPath), 'Series C strategy note exists');
  const seriesCContent = fs.readFileSync(seriesCBriefPath, 'utf8');
  assert(seriesCContent.includes('status: active'), 'Series C brief has active status');
  assert(seriesCContent.length > 5000, `Series C brief is substantive (>5,000 chars, found: ${seriesCContent.length})`);
  assert(seriesCContent.includes('"video_id": "ev2G0HBGH5c"'), 'Series C brief contains video_id in JSON metadata');
  assert(seriesCContent.includes('Manus AI'), 'Series C brief covers Manus AI');
  assert(seriesCContent.includes('Similarweb'), 'Series C brief covers Similarweb telemetry');
  assert(seriesCContent.includes('Contra-Seasonal'), 'Series C brief covers contra-seasonal spend arbitrage');
  assert(seriesCContent.includes('T1.25f'), 'Series C brief references T1.25f $10k/mo revenue mandate');

  // Series B Brief
  assert(fs.existsSync(seriesBBriefPath), 'Series B strategy note exists');
  const seriesBContent = fs.readFileSync(seriesBBriefPath, 'utf8');
  assert(seriesBContent.includes('status: active'), 'Series B brief has active status');
  assert(seriesBContent.length > 1500, `Series B brief is substantive (>1,500 chars, found: ${seriesBContent.length})`);
  assert(seriesBContent.includes('PMAction'), 'Series B brief is tailored to PMAction');
  assert(seriesBContent.includes('Commercial Due Diligence'), 'Series B brief covers CDD');

  // Orchestrator Brief
  assert(fs.existsSync(orchBriefPath), 'Governance orchestrator brief exists');
  const orchContent = fs.readFileSync(orchBriefPath, 'utf8');
  assert(orchContent.includes('YT-SERIES-C-15F067A5'), 'Governance brief mentions task ID');
  assert(orchContent.includes('ev2G0HBGH5c'), 'Governance brief mentions video ID');

  // Ingestion Log
  assert(fs.existsSync(ingestionsJsonPath), 'YOUTUBE_INGESTIONS.json exists');
  const ingestions = JSON.parse(fs.readFileSync(ingestionsJsonPath, 'utf8'));
  const foundIngestion = ingestions.find(i => i.video_id === 'ev2G0HBGH5c');
  assert(Boolean(foundIngestion), 'YOUTUBE_INGESTIONS.json contains entry for ev2G0HBGH5c');
  assert(foundIngestion && foundIngestion.disposition === 'completed_brief', 'Ingestion disposition is completed_brief');

  // Action Items Log
  assert(fs.existsSync(actionItemsJsonlPath), 'ACTION_ITEMS.jsonl exists');
  const actionItemsContent = fs.readFileSync(actionItemsJsonlPath, 'utf8');
  assert(actionItemsContent.includes('ev2G0HBGH5c'), 'ACTION_ITEMS.jsonl contains record for ev2G0HBGH5c');

  // Second Brain Manifest
  assert(fs.existsSync(manifestPath), 'SECOND_BRAIN_MANIFEST.md exists');
  const manifestContent = fs.readFileSync(manifestPath, 'utf8');
  assert(manifestContent.includes('YT_SERIES_C_ev2G0HBGH5c.md'), 'Manifest indexes YT_SERIES_C_ev2G0HBGH5c.md');

  // ---------------------------------------------------------------------------
  // SUMMARY
  // ---------------------------------------------------------------------------
  console.log('\n================================================================');
  console.log(`TEST RESULTS: ${passed} PASSED, ${failed} FAILED (TOTAL: ${passed + failed})`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch(err => {
  console.error('Unhandled test runner error:', err);
  process.exit(1);
});
