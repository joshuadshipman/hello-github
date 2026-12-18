/**
 * google_maps_gbp_optimizer.test.js
 * =============================================================================
 * Unit & Integration Test Suite for Series C Google Maps GBP Optimizer
 * -----------------------------------------------------------------------------
 * Verifies Local SEO audit calculation, Service Area optimization, Review
 * management SLAs, and CLI execution.
 * =============================================================================
 */

'use strict';

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const APP_PATH = path.join(__dirname, '..', '02_Production_Apps', 'google_maps_gbp_optimizer.js');
const engine = require(APP_PATH);

console.log('=== Running google_maps_gbp_optimizer test suite ===');

// Test 1: DHV Baseline Profile Audit
console.log('Test 1: DHV Baseline Profile Audit');
const dhvAudit = engine.getDhvAudit();
assert.strictEqual(dhvAudit.businessName, 'Dub Hajar Ventures LLC');
assert(dhvAudit.overallScore >= 80, `Expected score >= 80, got ${dhvAudit.overallScore}`);
assert(['A', 'A+'].includes(dhvAudit.letterGrade), `Expected grade A or A+, got ${dhvAudit.letterGrade}`);
assert.strictEqual(dhvAudit.summary.isReadyForFirstClient, true);
console.log('  [PASS] DHV baseline profile achieves Grade A/A+ readiness');

// Test 2: Service Area Optimizer Google Guidelines Enforcement
console.log('Test 2: Service Area Optimizer Google Guidelines Enforcement');
const optResult = engine.optimizeServiceArea({
    businessName: 'Dub Hajar Ventures LLC',
    baseCity: 'Frisco',
    baseState: 'TX',
    baseZip: '75034',
    isServiceAreaBusiness: true,
    addressHidden: true,
    maxRadiusMiles: 45
});
assert.strictEqual(optResult.complianceChecks.withinGoogle20Limit, true);
assert.strictEqual(optResult.complianceChecks.addressSuppressionCompliant, true);
assert.strictEqual(optResult.complianceChecks.within2HourDriveRadius, true);
assert(optResult.recommendedSettings.selectedGoogleServiceAreas.length <= 20);
assert(optResult.schemaMarkupJson.includes('ServiceAreaBusiness'));
console.log('  [PASS] Service area optimizer enforces SAB address suppression and 20-cap');

// Test 3: Review Response Protocols and SLAs
console.log('Test 3: Review Response Protocols and SLAs');
const fiveStar = engine.generateReviewResponse({
    rating: 5,
    author: 'Michael B.',
    service: 'claims automation'
});
assert.strictEqual(fiveStar.slaHours, 24);
assert.strictEqual(fiveStar.isCriticalEscalation, false);
assert(fiveStar.draftResponse.includes('Michael B.'));

const oneStar = engine.generateReviewResponse({
    rating: 1,
    author: 'Disgruntled User',
    content: 'Terrible scam company, dishonest staff!',
    service: 'intake triage'
});
assert.strictEqual(oneStar.slaHours, 4);
assert.strictEqual(oneStar.isCriticalEscalation, true);
assert.strictEqual(oneStar.policyViolationAnalysis.eligibleForDispute, true);
console.log('  [PASS] Review responses adhere to SLA matrix and dispute detection');

// Test 4: CLI Execution Mode (--audit-dhv)
console.log('Test 4: CLI Execution Mode (--audit-dhv)');
const cliOutput = execFileSync(process.execPath, [APP_PATH, '--audit-dhv'], { encoding: 'utf8' });
assert(cliOutput.includes('DUB HAJAR VENTURES GBP AUDIT REPORT'));
assert(cliOutput.includes('Overall Health Score:'));
assert(cliOutput.includes('Ready for First Client: YES'));
console.log('  [PASS] CLI execution returns structured audit report');

// Test 5: Acquisition Playbook Contract
console.log('Test 5: Acquisition Playbook Contract');
const playbook = engine.getAcquisitionPlaybook();
assert.strictEqual(playbook.referenceVideo, 'https://www.youtube.com/watch?v=pDxohfbtGeY');
assert.strictEqual(playbook.stages.length, 5);
assert(playbook.stages[0].steps.length >= 3);
console.log('  [PASS] 5-phase acquisition playbook loaded with valid YouTube reference');

console.log('=== All google_maps_gbp_optimizer tests passed successfully ===');
process.exit(0);
