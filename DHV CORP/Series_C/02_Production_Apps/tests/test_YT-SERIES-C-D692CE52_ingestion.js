/**
 * Verification Suite: YT-SERIES-C-D692CE52
 * =========================================================
 * Validates end-to-end ingestion, strategy briefs, and engine implementation of:
 * "Our Student Closed 50 Accounts Sending This AI Demo ($500/mo Each)" [uFErHZPcRmU]
 * (The GST Program / GHL AI Agency System)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const WORKTREE_ROOT = path.resolve(__dirname, '../..');
console.log(`[TEST SUITE] Worktree root: ${WORKTREE_ROOT}`);

let passCount = 0;
let failCount = 0;

function assert(condition, testName, details = '') {
  if (condition) {
    console.log(`  [PASS] ${testName}`);
    passCount++;
  } else {
    console.error(`  [FAIL] ${testName} ${details ? '-> ' + details : ''}`);
    failCount++;
  }
}

async function runTests() {
  console.log('\n=== RUNNING VERIFICATION SUITE: YT-SERIES-C-D692CE52 ===\n');

  // ── SECTION 1: Python Transcript Extractor Verification ──
  console.log('--- Section 1: Python Transcript Extractor ---');
  const transcriptScript = path.join(WORKTREE_ROOT, 'Series_C/02_Production_Apps/Agents/03_Ingestion_Daemons/get_youtube_transcript.py');
  assert(fs.existsSync(transcriptScript), 'get_youtube_transcript.py exists in worktree');

  try {
    const pyOutput = execSync(`python "${transcriptScript}" "uFErHZPcRmU"`, { encoding: 'utf8', timeout: 35000 });
    const parsed = JSON.parse(pyOutput.trim());
    assert(parsed.status === 'success' && parsed.video_id === 'uFErHZPcRmU', 'get_youtube_transcript.py extracts transcript cleanly', `status=${parsed.status}`);
    assert(parsed.transcript.length > 20000, `Transcript length is substantive (${parsed.transcript.length} chars > 20,000)`);
    assert(
      parsed.transcript.includes('HighLevel') || parsed.transcript.includes('GHL'),
      'Transcript contains GHL / HighLevel references'
    );
    assert(
      parsed.transcript.includes('foot in the door') &&
      parsed.transcript.includes('rookie contract') &&
      parsed.transcript.includes('500'),
      'Transcript contains core 3-tier offer principles (foot in the door, rookie contract, $500/mo)'
    );
    assert(
      parsed.transcript.includes('overlay') &&
      parsed.transcript.includes('widget'),
      'Transcript contains website overlay and web widget technical architecture'
    );
  } catch (e) {
    assert(false, 'get_youtube_transcript.py execution failed', e.message);
  }

  // ── SECTION 2: Production Engine Unit & Functional Verification ──
  console.log('\n--- Section 2: Personalized Demo Outreach Engine ---');
  const enginePath = path.join(WORKTREE_ROOT, 'Series_C/02_Production_Apps/Agents/personalized_demo_outreach_engine.js');
  assert(fs.existsSync(enginePath), 'personalized_demo_outreach_engine.js exists');

  const { PersonalizedDemoOutreachEngine, VERTICAL_BENCHMARKS } = require(enginePath);
  assert(typeof PersonalizedDemoOutreachEngine === 'function', 'PersonalizedDemoOutreachEngine is exported as a class');
  assert(typeof VERTICAL_BENCHMARKS === 'object', 'VERTICAL_BENCHMARKS table is exported');
  assert(VERTICAL_BENCHMARKS.roofing && VERTICAL_BENCHMARKS.roofing.averageJobValue === 18500, 'Roofing vertical benchmark configured accurately');
  assert(VERTICAL_BENCHMARKS.plumbing && VERTICAL_BENCHMARKS.plumbing.missedCallLossRate === 0.85, 'Plumbing benchmark reflects high-urgency loss rate');

  const engine = new PersonalizedDemoOutreachEngine({
    defaultMonthlyRetainer: 500,
    defaultSetupFee: 1500,
    defaultRookieDays: 30
  });

  // Test 2.1: Brand Intelligence Extraction
  const sampleProspect = {
    companyName: 'Apex Roofing & Restoration',
    vertical: 'roofing',
    websiteUrl: 'https://www.apexroofingpros.com',
    primaryColor: '#0F172A',
    accentColor: '#E11D48',
    serviceAreas: ['Dallas County', 'Collin County', 'Denton County'],
    coreServices: ['Storm Damage Replacement', 'Emergency Tarping', 'Commercial Flat Roofs'],
    warrantyYears: 15,
    averageJobValue: 20000,
    estimatedMissedCallsPerMonth: 20
  };

  const profile = engine.extractBrandIntelligence(sampleProspect);
  assert(profile.companyName === 'Apex Roofing & Restoration', 'extractBrandIntelligence parses company name');
  assert(profile.brandColors.primary === '#0F172A' && profile.brandColors.accent === '#E11D48', 'extractBrandIntelligence normalizes valid hex colors');
  assert(profile.estimatedMonthlyRevenueLoss > 0, `extractBrandIntelligence calculates estimated monthly loss ($${profile.estimatedMonthlyRevenueLoss})`);
  assert(profile.serviceAreas.length === 3, 'extractBrandIntelligence retains service territories');

  // Test 2.2: Invalid Color Sanitization Fallback
  const badColorProspect = { companyName: 'Quick Fix Plumbing', primaryColor: 'invalid-color' };
  const sanitizedProfile = engine.extractBrandIntelligence(badColorProspect);
  assert(sanitizedProfile.brandColors.primary === '#1E3A8A', 'extractBrandIntelligence safely sanitizes invalid hex codes to default navy');

  // Test 2.3: Offer Matrix Generation
  const offerMatrix = engine.generateOfferMatrix(profile);
  assert(offerMatrix.footInTheDoor.durationDays === 30, 'Foot-in-the-door offer duration is 30 days');
  assert(offerMatrix.footInTheDoor.upfrontCost === 0, 'Foot-in-the-door has $0 upfront cost');
  assert(offerMatrix.rookieContract.kpiThresholds.minimumJobsClosed >= 2, 'Rookie contract specifies at least 2 closed jobs milestone');
  assert(offerMatrix.rookieContract.transitionTerms.ongoingMonthlyRetainer === 500, 'Rookie contract specifies $500/mo ongoing retainer');
  assert(offerMatrix.highTicketRetainer.setupFee === 2500, 'High-ticket enterprise package specifies $2,500 setup');
  assert(offerMatrix.projectedClientROI.annualizedClientNetGain > 0, 'Projected client ROI indicates positive annual net gain');

  // Test 2.4: 3-Level Demo Script Generation & Persuasion Compliance
  const scripts = engine.generateDemoScript(profile, offerMatrix);
  assert(scripts.loomVideoScript.durationSeconds === 120, 'Loom script configured for exactly 120 seconds (2 minutes)');
  assert(scripts.loomVideoScript.act1_hook.includes('Apex Roofing & Restoration'), 'Loom script Act 1 hook mentions company name');
  assert(scripts.loomVideoScript.act3_interactiveDemoAudio.length === 2, 'Loom script Act 3 simulates interactive audio dialogue');
  assert(scripts.loomVideoScript.act4_copilotDemonstration.includes('co-pilot'), 'Loom script Act 4 features co-pilot customization demonstration');
  assert(scripts.loomVideoScript.act5_rookieContractCallToAction.includes('Rookie Contract') || scripts.loomVideoScript.act5_rookieContractCallToAction.includes('free'), 'Loom script Act 5 closes with Foot-in-the-Door / Rookie Contract');
  assert(scripts.emailTemplate.subject.includes('Apex Roofing & Restoration'), 'Cold email template includes company personalization');
  assert(scripts.directMessageScript.length > 50, 'Short DM script generated');
  assert(scripts.complianceAudit.passed === true, 'Persuasion boundary audit PASSES (GEMINI.md T1.29)');
  assert(scripts.complianceAudit.certifiedCompliantWithT129 === true, 'Outbound copy is certified compliant with T1.29 laws');

  // Test 2.5: Cloned Demo Configuration
  const demoConfig = engine.generateClonedDemoConfig(profile, { mode: 'overlay' });
  assert(demoConfig.mode === 'overlay', 'Cloned demo mode set to overlay');
  assert(demoConfig.position === 'bottom-right', 'Cloned demo widget position defaults to bottom-right');
  assert(demoConfig.embedSnippet.includes('https://cdn.agentangel.io/v1/voice-widget.min.js'), 'Embed snippet includes AgentAngel CDN script');
  assert(demoConfig.embedSnippet.includes(profile.brandColors.primary), 'Embed snippet injects brand primary color');

  // Test 2.6: Pipeline Unit Economics & Estate Target Alignment
  const pipelineEconomics = engine.calculatePipelineUnitEconomics({
    demosSent: 50,
    responseRate: 0.35,
    trialTakeUpRate: 0.60,
    trialToPaidConversionRate: 0.66,
    setupFee: 1500,
    monthlyRetainer: 500,
    averageClientLifespanMonths: 18
  });
  assert(pipelineEconomics.demosSent === 50, 'Pipeline models 50-prospect batch');
  assert(pipelineEconomics.trialsStarted >= 10, 'Trials started is at least 10 from 50 demos sent');
  assert(pipelineEconomics.closedPaidAccounts >= 7, 'Closed paid accounts is 7 or higher (~14%-20% conversion)');
  assert(pipelineEconomics.recurringMonthlyRevenue >= 3500, `Recurring MRR is $${pipelineEconomics.recurringMonthlyRevenue}/mo`);
  assert(pipelineEconomics.customerLifetimeValue === 10500, 'Customer LTV calculated accurately ($1,500 setup + $500*18mo = $10,500)');
  assert(pipelineEconomics.estateTargetBenchmark.seriesCTargetMRR === 10000, 'Target benchmark aligns with T1.25f $10k/mo standalone NOI mandate');
  assert(pipelineEconomics.estateTargetBenchmark.batchesOf50DemosNeededFor10kMRR <= 3, 'Requires 2-3 batches of 50 demos to achieve $10k/mo standalone target');

  // Test 2.7: Telemetry Event Tracking
  const tracked = engine.trackDemoEvent({
    prospectName: 'Apex Roofing',
    demoType: 'overlay_cloned',
    contactEmail: 'owner@apexroofingpros.com'
  });
  assert(tracked.status === 'created' && tracked.timestamp, 'trackDemoEvent returns timestamped event record');

  // ── SECTION 3: Strategy Vault Documents & Infrastructure Verification ──
  console.log('\n--- Section 3: Second Brain & Infrastructure Logs ---');

  // Test 3.1: Series C Strategy Vault Note
  const seriesCPath = path.join(WORKTREE_ROOT, 'Series_C/01_Strategy_Docs/brain/YT_SERIES_C_uFErHZPcRmU.md');
  assert(fs.existsSync(seriesCPath), 'Series C Strategy Vault note exists');
  const seriesCContent = fs.readFileSync(seriesCPath, 'utf8');
  assert(seriesCContent.includes('status: active'), 'Series C note contains status: active frontmatter');
  assert(seriesCContent.length > 5000, `Series C note has substantive depth (${seriesCContent.length} chars > 5000)`);
  assert(seriesCContent.includes('Roofing & Exterior Restoration'), 'Series C note covers 25 target verticals (Roofing)');
  assert(seriesCContent.includes('Plumbing & Drain Services'), 'Series C note covers 25 target verticals (Plumbing)');
  assert(seriesCContent.includes('Rookie Contract'), 'Series C note details Rookie Contract mechanics');
  assert(seriesCContent.includes('```json') && seriesCContent.includes('"disposition": "enhancement"'), 'Series C note contains structured JSON metadata footer');

  // Test 3.2: Series B Strategy Vault Note
  const seriesBPath = path.join(WORKTREE_ROOT, 'Series_B/01_Strategy_Docs/brain/YT_SERIES_B_uFErHZPcRmU.md');
  assert(fs.existsSync(seriesBPath), 'Series B Strategy Vault note exists');
  const seriesBContent = fs.readFileSync(seriesBPath, 'utf8');
  assert(seriesBContent.includes('status: "active"') || seriesBContent.includes('status: active'), 'Series B note contains active frontmatter');
  assert(seriesBContent.length > 4000, `Series B note has substantive depth (${seriesBContent.length} chars > 4000)`);
  assert(seriesBContent.includes('PMAction'), 'Series B note maps principles to PMAction');
  assert(seriesBContent.includes('Foot-in-the-Door'), 'Series B note covers Foot-in-the-Door habit onramps');
  assert(seriesBContent.includes('```json') && seriesBContent.includes('"disposition": "enhancement"'), 'Series B note contains structured JSON metadata footer');

  // Test 3.3: Implementation Brief
  const briefPath = path.join(WORKTREE_ROOT, 'Governance/OVERNIGHT_2026-07-17/briefs/orch/YT-SERIES-C-D692CE52_brief.md');
  assert(fs.existsSync(briefPath), 'Implementation brief exists in Governance/OVERNIGHT_2026-07-17/briefs/orch/');
  const briefContent = fs.readFileSync(briefPath, 'utf8');
  assert(briefContent.includes('YT-SERIES-C-D692CE52'), 'Brief references work order ID');
  assert(briefContent.includes('uFErHZPcRmU'), 'Brief references YouTube video ID');

  // Test 3.4: YOUTUBE_INGESTIONS.json Entry
  const ingestionsPath = path.join(WORKTREE_ROOT, 'Series_C/04_Infrastructure_Logs/Logs/YOUTUBE_INGESTIONS.json');
  assert(fs.existsSync(ingestionsPath), 'YOUTUBE_INGESTIONS.json exists');
  const ingestionsData = JSON.parse(fs.readFileSync(ingestionsPath, 'utf8'));
  const foundIngestion = ingestionsData.find(item => item.video_id === 'uFErHZPcRmU');
  assert(foundIngestion !== undefined, 'YOUTUBE_INGESTIONS.json contains entry for uFErHZPcRmU');
  assert(foundIngestion.status === 'ok' && foundIngestion.actionability === 'highly-actionable', 'Ingestion record marked status: ok and highly-actionable');

  // Test 3.5: ACTION_ITEMS.jsonl Entry
  const actionItemsPath = path.join(WORKTREE_ROOT, 'Series_C/04_Infrastructure_Logs/Logs/ACTION_ITEMS.jsonl');
  assert(fs.existsSync(actionItemsPath), 'ACTION_ITEMS.jsonl exists');
  const actionItemsContent = fs.readFileSync(actionItemsPath, 'utf8');
  assert(actionItemsContent.includes('uFErHZPcRmU'), 'ACTION_ITEMS.jsonl contains record for uFErHZPcRmU');

  // Test 3.6: Second Brain Manifest Updated
  const manifestPath = path.join(WORKTREE_ROOT, 'Series_C/01_Strategy_Docs/brain/SECOND_BRAIN_MANIFEST.md');
  assert(fs.existsSync(manifestPath), 'SECOND_BRAIN_MANIFEST.md exists in Series C brain vault');

  // ── FINAL SUMMARY ──
  console.log(`\n======================================================`);
  console.log(`VERIFICATION SUMMARY: ${passCount} PASSED, ${failCount} FAILED`);
  console.log(`======================================================\n`);

  if (failCount > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch(err => {
  console.error('Fatal test execution error:', err);
  process.exit(1);
});
