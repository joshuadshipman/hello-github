/**
 * DHV CORP — Series C & D Canonical SOT
 * Enterprise Multi-Tenant & Specialist Architecture Verification Test Suite
 * Authority: Law T0.1, Law T1.25g, Law T3.1
 */

'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { TenantManager } = require('../tenants/tenant_manager');
const { AxiRateDualStreamEvaluator } = require('../axirate_engine/axirate_dual_stream_evaluator');
const { AddonRegistry } = require('../addon_marketplace/addon_registry');

const os = require('os');

const SOT_ROOT = path.resolve(__dirname, '..');
// Run against a throwaway sandbox so the suite never mutates real tenant containers or the revenue ledger.
const SANDBOX_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dhv_multitenant_'));
const TEST_TENANTS_DIR = path.join(SANDBOX_DIR, 'tenants');
const TEST_LEDGER_DIR = path.join(SANDBOX_DIR, 'revenue');

async function runTestSuite() {
  console.log('=== ENTERPRISE MULTI-TENANT SPECIALIST ARCHITECTURE TEST SUITE ===');

  let passedChecks = 0;

  // 1. Verify Specialist SOTs Exist & Validate Schema
  console.log('\n[TEST 1] Specialist SOT Definitions');
  const tradesSot = JSON.parse(fs.readFileSync(path.join(SOT_ROOT, 'specialists', 'trades', 'trades_sot.json'), 'utf8'));
  assert.strictEqual(tradesSot.specialist_id, 'commercial_trades');
  assert.strictEqual(tradesSot.jurisdiction.scope, 'NATIONWIDE_50_STATES');
  passedChecks++;
  console.log('  ✓ Commercial Trades SOT: 100% Nationwide verified');

  const claimsSot = JSON.parse(fs.readFileSync(path.join(SOT_ROOT, 'specialists', 'claims', 'claims_sot.json'), 'utf8'));
  assert.strictEqual(claimsSot.specialist_id, 'insurance_claims');
  assert.ok(claimsSot.jurisdiction.rule.includes('Texas Reciprocating'));
  passedChecks++;
  console.log('  ✓ Insurance Claims SOT: Texas Reciprocating & §4101 compliance verified');

  const legalPiSot = JSON.parse(fs.readFileSync(path.join(SOT_ROOT, 'specialists', 'legal_pi', 'legal_pi_sot.json'), 'utf8'));
  assert.strictEqual(legalPiSot.specialist_id, 'legal_pi_intake');
  assert.strictEqual(legalPiSot.jurisdiction.scope, 'STRICTLY_TEXAS_ONLY');
  passedChecks++;
  console.log('  ✓ Legal PI Intake SOT: Strictly Texas-Only barratry compliance verified');

  // 2. Test Multi-Tenant Manager & Dedicated DID Resolution
  console.log('\n[TEST 2] Tenant Provisioning & Dedicated DID Routing');
  const tenantMgr = new TenantManager(TEST_TENANTS_DIR);

  const testPlumber = tenantMgr.provisionTenant({
    tenant_id: 'tenant_dallas_premier_plumbing_001',
    business_name: 'Dallas Premier Plumbing LLC',
    specialist_domain: 'commercial_trades',
    dedicated_did: '+12145550199',
    crm_type: 'jobber'
  });

  assert.ok(testPlumber);
  assert.strictEqual(testPlumber.business_name, 'Dallas Premier Plumbing LLC');
  assert.strictEqual(testPlumber.specialist_domain, 'commercial_trades');
  passedChecks++;
  console.log('  ✓ Tenant provisioned with isolated workspace:', testPlumber.workspace_path);

  // DID Resolution check
  const resolved = tenantMgr.getTenantByDid('+1 (214) 555-0199');
  assert.ok(resolved);
  assert.strictEqual(resolved.tenant_id, 'tenant_dallas_premier_plumbing_001');
  assert.ok(resolved.specialist_sot);
  assert.strictEqual(resolved.specialist_sot.specialist_id, 'commercial_trades');
  passedChecks++;
  console.log('  ✓ Incoming call to +12145550199 routed cleanly to Dallas Premier Plumbing SOT');

  // Tenant container isolation: second tenant gets its own container + DID, no cross-routing
  const testFirm = tenantMgr.provisionTenant({
    tenant_id: 'tenant_houston_pi_law_002',
    business_name: 'Houston PI Law Group',
    specialist_domain: 'legal_pi_intake',
    dedicated_did: '+17135550142',
    crm_type: 'clio'
  });
  assert.notStrictEqual(testFirm.workspace_path, testPlumber.workspace_path);
  assert.strictEqual(tenantMgr.getTenantByDid('+17135550142').tenant_id, 'tenant_houston_pi_law_002');
  assert.strictEqual(tenantMgr.getTenantByDid('+17135550142').specialist_sot.specialist_id, 'legal_pi_intake');
  assert.strictEqual(tenantMgr.getTenantByDid('+12145550199').tenant_id, 'tenant_dallas_premier_plumbing_001');
  assert.strictEqual(tenantMgr.getTenantByDid('+19995550000'), null);
  assert.throws(() => tenantMgr.provisionTenant({
    tenant_id: 'tenant_hijacker_003', business_name: 'X', specialist_domain: 'trades', dedicated_did: '+12145550199'
  }), /already routed/);
  assert.throws(() => tenantMgr.getTenantById('../../etc'), /Invalid tenant_id/);
  assert.throws(() => tenantMgr.provisionTenant({
    tenant_id: 'tenant_bad_domain_004', business_name: 'X', specialist_domain: 'crypto', dedicated_did: '+12145550111'
  }), /Unknown specialist_domain/);
  passedChecks++;
  console.log('  ✓ Isolation: separate containers, DID collision rejected, path traversal rejected, unknown domain rejected');

  // 3. Test AxiRate Dual-Stream Parity
  console.log('\n[TEST 3] Unified AxiRate Dual-Stream Evaluator Parity');
  const axirate = new AxiRateDualStreamEvaluator();

  // Stream 1: AI Agent Angel Call
  const aiCallData = {
    call_id: 'call_ai_live_8832',
    transcript: 'Hello, thank you for calling Dallas Premier Plumbing. Calls are recorded. My name is Agent Angel. I understand you have a severe water leak under the kitchen sink. What is your address? 404 Elm Street. Please shut off the main water valve right now for safety. A technician can be there this morning between 9 and 11 AM. Your reference number is JOB-9402. An SMS with a photo upload link has been sent.',
    duration_seconds: 145,
    address: '404 Elm Street',
    caller_phone: '214-555-0199',
    caller_name: 'John Doe',
    issue_description: 'Severe water leak under kitchen sink',
    preferred_window: 'This morning 9-11 AM',
    confirmation_id: 'JOB-9402',
    sms_sent_seconds: 10,
    sms_sent: true,
    booked: true,
    interruptions_detected: 0
  };

  const aiEval = axirate.evaluateCall(aiCallData, 'STREAM_1_AI_AGENT');
  assert.ok(aiEval.overall_score >= 90, `Expected AI score >= 90, got ${aiEval.overall_score}`);
  assert.strictEqual(aiEval.rating, 'ELITE');
  assert.strictEqual(aiEval.stream_type, 'STREAM_1_AI_AGENT');
  passedChecks++;
  console.log(`  ✓ Stream 1 (AI Agent Angel): Evaluated score ${aiEval.overall_score}/100 [${aiEval.rating}]`);

  // Stream 2: Human Staff QA Call (with real-world defects: jargon, no shutoff triage)
  const humanCallData = {
    call_id: 'call_human_qa_1042',
    transcript: 'Yeah Dallas Premier Plumbing. Uh hold on. Ok what do you need? A leak? Well we charge standard rates plus dispatch fee. You gotta wait till tomorrow afternoon. Give me your phone. Alright bye.',
    duration_seconds: 220,
    caller_phone: '214-555-0199',
    interruptions_detected: 2,
    sms_sent: false,
    booked: false
  };

  const humanEval = axirate.evaluateCall(humanCallData, 'STREAM_2_HUMAN_EMPLOYEE');
  assert.ok(humanEval.overall_score < 70, `Expected Human QA score < 70, got ${humanEval.overall_score}`);
  assert.strictEqual(humanEval.rating, 'AT_RISK');
  assert.strictEqual(humanEval.stream_type, 'STREAM_2_HUMAN_EMPLOYEE');
  assert.ok(humanEval.defects_detected.length > 0);
  passedChecks++;
  // Parity: identical input scores identically regardless of stream
  const parityA = axirate.evaluateCall(aiCallData, 'STREAM_1_AI_AGENT');
  const parityB = axirate.evaluateCall(aiCallData, 'STREAM_2_HUMAN_EMPLOYEE');
  assert.deepStrictEqual(parityA.breakdown, parityB.breakdown);
  assert.throws(() => axirate.evaluateCall(aiCallData, 'STREAM_3'), /Invalid streamType/);
  // Word-boundary regression: "there"/"number" must not trigger emergency triage scoring
  const calm = axirate.evaluateCall({ transcript: 'Hello, calls are recorded. Is there a good number to reach you?' }, 'STREAM_2_HUMAN_EMPLOYEE');
  assert.strictEqual(calm.breakdown.R08_EMERGENCY_TRIAGE, 10);
  console.log(`  ✓ Stream 2 (Human Staff QA): Evaluated score ${humanEval.overall_score}/100 [${humanEval.rating}]. Defects caught: ${humanEval.defects_detected.join(', ')}`);

  // 4. Test Series D Add-On Marketplace & Flagship Plumber Sandbox
  console.log('\n[TEST 4] Series D Add-On Marketplace & Plumber Testing Sandbox');
  const addonReg = new AddonRegistry(undefined, TEST_LEDGER_DIR);

  const tradeCatalog = addonReg.getCatalogByVertical('trades');
  assert.strictEqual(tradeCatalog.length, 4, 'Expected 4 trade add-ons');
  passedChecks++;
  console.log(`  ✓ Catalog verified: ${tradeCatalog.length} active trade add-ons available`);

  // Provision Plumber Sandbox
  const sandboxResult = addonReg.provisionPlumberSandbox(testPlumber.tenant_id, tenantMgr);
  assert.strictEqual(sandboxResult.status, 'PROVISIONED_FULL_TRADE_SUITE');
  assert.strictEqual(sandboxResult.installed_count, 4);
  passedChecks++;
  console.log('  ✓ Flagship Plumber Sandbox activated: 4/4 Trade Add-Ons installed');

  // Verify tenant profile reflects active add-ons
  const reloadedPlumber = tenantMgr.getTenantById(testPlumber.tenant_id);
  assert.strictEqual(reloadedPlumber.active_addons.length, 4);
  passedChecks++;
  console.log('  ✓ Tenant workspace active_addons.json confirmed populated');

  // Record usage event for Stripe Metering
  const usageEvent = addonReg.recordUsageEvent(testPlumber.tenant_id, 'ADDON-TRD-01', 'sms_estimate_generated', { quote_amount_cents: 35000 });
  assert.ok(usageEvent.event_id.startsWith('evt_'));
  assert.strictEqual(usageEvent.tenant_id, testPlumber.tenant_id);
  passedChecks++;
  const ledgerLines = fs.readFileSync(path.join(TEST_LEDGER_DIR, 'telemetry_events.jsonl'), 'utf8').trim().split('\n');
  assert.strictEqual(JSON.parse(ledgerLines[ledgerLines.length - 1]).event_id, usageEvent.event_id);
  console.log('  ✓ Usage event recorded to local metering ledger:', usageEvent.event_id);

  console.log(`\n[PASS] All ${passedChecks} enterprise checks passed.`);
  return passedChecks;
}

runTestSuite()
  .catch(err => {
    console.error('\n[FATAL] Test suite failed:', err);
    process.exitCode = 1;
  })
  .finally(() => fs.rmSync(SANDBOX_DIR, { recursive: true, force: true }));
