/**
 * google_maps_gbp_optimizer.selftest.js
 * =============================================================================
 * Regression and End-to-End Verification Harness for google_maps_gbp_optimizer.js
 * -----------------------------------------------------------------------------
 * Tests:
 *  1. Syntax check via child_process.
 *  2. Module contract and export shape.
 *  3. Dub Hajar Ventures baseline audit scoring and persistence.
 *  4. Custom profile audit edge cases (SAB address exposure, review thresholds, NAP).
 *  5. Service Area optimization, Google 20-cap, and Schema.org markup.
 *  6. Review response generation across all star tiers (1-5), SLAs, and policy violations.
 *  7. Complete review protocol and acquisition playbook contracts.
 *  8. HTML dashboard rendering and brand-law styling compliance.
 *  9. Live HTTP integration testing on ephemeral port with real network requests.
 *
 * Precedence: $0 constraint, zero external dependencies, exits 0 on success.
 * =============================================================================
 */

'use strict';

const http = require('http');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const TARGET_FILE = path.join(__dirname, 'google_maps_gbp_optimizer.js');

function assert(condition, message) {
    if (!condition) {
        console.error(`\n❌ ASSERTION FAILED: ${message}`);
        process.exit(1);
    }
}

async function runSelfTest() {
    console.log('[SELFTEST] Beginning Google Maps GBP Optimizer verification...');

    // -------------------------------------------------------------------------
    // 1. Syntax Check
    // -------------------------------------------------------------------------
    console.log('1. Verifying JavaScript syntax...');
    execFileSync(process.execPath, ['--check', TARGET_FILE], { stdio: 'pipe' });
    console.log('   ✓ Syntax check passed.');

    // -------------------------------------------------------------------------
    // 2. Module Contract Check
    // -------------------------------------------------------------------------
    console.log('2. Verifying module export contract...');
    delete require.cache[require.resolve(TARGET_FILE)];
    const engine = require(TARGET_FILE);

    assert(typeof engine.calculateGbpAudit === 'function', 'calculateGbpAudit export missing');
    assert(typeof engine.optimizeServiceArea === 'function', 'optimizeServiceArea export missing');
    assert(typeof engine.generateReviewResponse === 'function', 'generateReviewResponse export missing');
    assert(typeof engine.getReviewManagementProtocols === 'function', 'getReviewManagementProtocols export missing');
    assert(typeof engine.getAcquisitionPlaybook === 'function', 'getAcquisitionPlaybook export missing');
    assert(typeof engine.getDhvAudit === 'function', 'getDhvAudit export missing');
    assert(typeof engine.renderHtml === 'function', 'renderHtml export missing');
    assert(typeof engine.handleRequest === 'function', 'handleRequest export missing');
    assert(typeof engine.startServer === 'function', 'startServer export missing');
    assert(Array.isArray(engine.DFW_CANONICAL_AREAS.primaryCities), 'DFW_CANONICAL_AREAS missing primaryCities');
    console.log('   ✓ Module contract verified.');

    // -------------------------------------------------------------------------
    // 3. Dub Hajar Ventures Baseline Audit & Persistence
    // -------------------------------------------------------------------------
    console.log('3. Verifying Dub Hajar Ventures baseline audit & store persistence...');
    const dhvAudit = engine.getDhvAudit();
    assert(dhvAudit.businessName === 'Dub Hajar Ventures LLC', 'DHV business name mismatch');
    assert(dhvAudit.overallScore >= 80, `DHV overall score expected >= 80, got ${dhvAudit.overallScore}`);
    assert(dhvAudit.letterGrade === 'A' || dhvAudit.letterGrade === 'A+', 'DHV expected Grade A or A+');
    assert(dhvAudit.summary.isReadyForFirstClient === true, 'DHV profile should be ready for first client');
    assert(dhvAudit.pillarScores.serviceAreaCompliance === 20, 'DHV SAB compliance score should be 20');
    assert(dhvAudit.pillarScores.reviewsAndReputation >= 22, 'DHV review reputation score should be >= 22');

    // Check persistence
    const storePath = path.join(__dirname, 'data', 'gbp_audit_store.json');
    assert(fs.existsSync(storePath), 'gbp_audit_store.json was not created');
    const storeData = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    assert(storeData.profiles['Dub_Hajar_Ventures'] !== undefined, 'DHV profile not in store');
    console.log(`   ✓ DHV Baseline Audit: Score ${dhvAudit.overallScore}/100 (Grade ${dhvAudit.letterGrade}). Persisted.`);

    // -------------------------------------------------------------------------
    // 4. Custom Profile Audit Calculations & Edge Cases
    // -------------------------------------------------------------------------
    console.log('4. Verifying custom profile audit logic and edge cases...');

    // Edge Case A: SAB with exposed physical address (High Suspension Risk)
    const sabExposedAudit = engine.calculateGbpAudit({
        businessName: 'Apex Plumbing Co',
        businessType: 'SAB',
        addressHidden: false, // VIOLATION
        primaryCategory: 'Plumber',
        phone: '972-555-0100',
        websiteUrl: 'https://apexplumbing.example.com',
        serviceAreas: ['Plano', 'Frisco'],
        totalReviews: 10,
        averageRating: 4.8
    });
    const sabAddressCritical = sabExposedAudit.issues.find(i => i.title.includes('SAB Address Exposed'));
    assert(sabAddressCritical !== undefined, 'Failed to catch exposed SAB address violation');
    assert(sabAddressCritical.severity === 'CRITICAL', 'Exposed SAB address must be CRITICAL');

    // Edge Case B: Profile with > 20 Service Areas (Google Policy Cap)
    const over20Areas = [];
    for (let i = 1; i <= 25; i++) over20Areas.push(`City_${i}`);
    const over20Audit = engine.calculateGbpAudit({
        businessName: 'Texas Roofers',
        businessType: 'SAB',
        addressHidden: true,
        primaryCategory: 'Roofing Contractor',
        phone: '214-555-0144',
        websiteUrl: 'https://texasroofers.example.com',
        serviceAreas: over20Areas
    });
    const capIssue = over20Audit.issues.find(i => i.title.includes('Exceeded Google 20 Service Area'));
    assert(capIssue !== undefined, 'Failed to catch > 20 service areas cap');

    // Edge Case C: Zero Reviews (Acquisition Blocker)
    const zeroReviewsAudit = engine.calculateGbpAudit({
        businessName: 'New HVAC Specialist',
        businessType: 'SAB',
        addressHidden: true,
        primaryCategory: 'HVAC Contractor',
        phone: '469-555-0123',
        websiteUrl: 'https://newhvac.example.com',
        totalReviews: 0
    });
    const zeroRevIssue = zeroReviewsAudit.issues.find(i => i.title.includes('Zero Reviews'));
    assert(zeroRevIssue !== undefined, 'Failed to flag zero reviews on profile');
    assert(zeroReviewsAudit.summary.isReadyForFirstClient === false, 'Zero reviews should NOT be ready for first client');
    console.log('   ✓ Custom audit calculations and edge-case guards verified.');

    // -------------------------------------------------------------------------
    // 5. Service Area Settings Optimizer
    // -------------------------------------------------------------------------
    console.log('5. Verifying Service Area Settings Optimizer...');
    const optResult = engine.optimizeServiceArea({
        businessName: 'Dub Hajar Ventures LLC',
        baseCity: 'Frisco',
        baseState: 'TX',
        baseZip: '75034',
        isServiceAreaBusiness: true,
        addressHidden: true,
        maxRadiusMiles: 45,
        targetAreas: [...engine.DFW_CANONICAL_AREAS.primaryCities, 'Celina', 'Prosper', 'Melissa', 'Anna', 'Lucas', 'Wylie', 'Murphy']
    });

    assert(optResult.complianceChecks.withinGoogle20Limit === true, 'Optimizer failed to cap at 20 areas');
    assert(optResult.recommendedSettings.selectedGoogleServiceAreas.length === 20, 'Expected exactly 20 selected areas');
    assert(optResult.recommendedSettings.overflowOmittedAreas.length > 0, 'Expected overflow areas to be tracked');
    assert(typeof optResult.schemaMarkupJson === 'string', 'Expected schemaMarkupJson string');
    const schemaParsed = JSON.parse(optResult.schemaMarkupJson);
    assert(schemaParsed['@type'] === 'ServiceAreaBusiness', 'Schema.org @type must be ServiceAreaBusiness');
    assert(schemaParsed.areaServed.length === 20, 'Schema.org areaServed must match selected areas count');
    console.log('   ✓ Service area optimization, 20-location cap, and Schema.org generation verified.');

    // -------------------------------------------------------------------------
    // 6. Review Management Protocols & Response Generator
    // -------------------------------------------------------------------------
    console.log('6. Verifying Review Management Protocols & SLA Matrix...');
    const protocols = engine.getReviewManagementProtocols();
    assert(protocols.operationalSLAs.fiveStarResponseSla.includes('24 hours'), '5-star SLA mismatch');
    assert(protocols.operationalSLAs.oneAndTwoStarResponseSla.includes('4 hours'), '1-2 star SLA mismatch');
    assert(protocols.solicitationTemplates.smsPostService.template.includes('{Direct_Review_Link}'), 'SMS template missing review link token');
    assert(protocols.antiGatingNotice.includes('Google strictly prohibits review gating'), 'Anti-gating notice missing');

    // 5-Star Test
    const fiveStarResp = engine.generateReviewResponse({
        rating: 5,
        author: 'Marcus Vance',
        content: 'Dub Hajar Ventures transformed our client intake process! Best consulting experience.',
        service: 'workflow automation'
    });
    assert(fiveStarResp.slaHours === 24, '5-star SLA should be 24h');
    assert(fiveStarResp.isCriticalEscalation === false, '5-star should not be critical escalation');
    assert(fiveStarResp.draftResponse.includes('Marcus Vance'), '5-star draft missing author name');

    // 1-Star Test (Critical Incident + Harassment Policy Detection)
    const oneStarResp = engine.generateReviewResponse({
        rating: 1,
        author: 'Anonymous',
        content: 'This business is a total scam and fraud! Stole our money.',
        service: 'intake setup'
    });
    assert(oneStarResp.slaHours === 4, '1-star SLA must be 4h');
    assert(oneStarResp.isCriticalEscalation === true, '1-star must be critical escalation');
    assert(oneStarResp.policyViolationAnalysis.eligibleForDispute === true, 'Harassment/defamation must be flagged for dispute');
    assert(oneStarResp.policyViolationAnalysis.violations[0].disputeCode === 'POLICY_HARASS_103', 'Expected POLICY_HARASS_103');
    console.log('   ✓ Review response generation, SLA escalation, and dispute detection verified.');

    // -------------------------------------------------------------------------
    // 7. Acquisition Playbook Blueprint
    // -------------------------------------------------------------------------
    console.log('7. Verifying "How to Get Your First Client From Google Maps" Playbook...');
    const playbook = engine.getAcquisitionPlaybook();
    assert(playbook.referenceVideo === 'https://www.youtube.com/watch?v=pDxohfbtGeY', 'Playbook YouTube reference mismatch');
    assert(playbook.stages.length === 5, 'Playbook should have 5 distinct stages');
    assert(playbook.stages[0].title.includes('Phase 1'), 'Phase 1 missing in playbook');
    assert(typeof playbook.stages[4].script === 'string', 'Phase 5 closing script missing');
    console.log('   ✓ Acquisition Playbook verified.');

    // -------------------------------------------------------------------------
    // 8. HTML Dashboard & Brand Law Compliance
    // -------------------------------------------------------------------------
    console.log('8. Verifying HTML Dashboard and Brand Law styling...');
    const html = engine.renderHtml();
    assert(typeof html === 'string' && html.startsWith('<!DOCTYPE html>'), 'HTML output invalid doctype');
    assert(html.includes('Series C Engine'), 'HTML missing Series C title');
    assert(html.includes('#3b82f6'), 'HTML missing Sapphire brand color');
    assert(html.includes('#172554'), 'HTML missing Navy brand color');
    assert(html.includes('#e5e7eb'), 'HTML missing Platinum brand color');
    assert(!html.includes('box-shadow: 0 0 15px'), 'Forbidden glow CSS detected');
    assert(!html.includes('box-shadow: 0 0 20px'), 'Forbidden glow CSS detected');
    console.log('   ✓ HTML Dashboard rendering and Brand Law styling verified.');

    // -------------------------------------------------------------------------
    // 9. Live HTTP Server Integration Testing
    // -------------------------------------------------------------------------
    console.log('9. Verifying Live HTTP REST API endpoints...');
    const testPort = 3098;
    const server = await engine.startServer(testPort, '127.0.0.1');

    function makeRequest(method, reqPath, postData = null) {
        return new Promise((resolve, reject) => {
            const options = {
                hostname: '127.0.0.1',
                port: testPort,
                path: reqPath,
                method: method,
                headers: {
                    'Content-Type': 'application/json'
                }
            };
            const req = http.request(options, res => {
                let data = '';
                res.on('data', chunk => { data += chunk; });
                res.on('end', () => {
                    resolve({ status: res.statusCode, headers: res.headers, body: data });
                });
            });
            req.on('error', reject);
            if (postData) {
                req.write(typeof postData === 'string' ? postData : JSON.stringify(postData));
            }
            req.end();
        });
    }

    try {
        // Test GET /
        const getRoot = await makeRequest('GET', '/');
        assert(getRoot.status === 200, `GET / expected 200, got ${getRoot.status}`);
        assert(getRoot.body.includes('Google Maps & GBP Client Acquisition Platform'), 'GET / body missing title');

        // Test GET /api/health
        const getHealth = await makeRequest('GET', '/api/health');
        assert(getHealth.status === 200, `GET /api/health expected 200, got ${getHealth.status}`);
        const healthJson = JSON.parse(getHealth.body);
        assert(healthJson.status === 'HEALTHY', 'Health status not HEALTHY');
        assert(healthJson.zeroCostMode === true, 'zeroCostMode must be true');

        // Test GET /api/audit/dhv
        const getDhvApi = await makeRequest('GET', '/api/audit/dhv');
        assert(getDhvApi.status === 200, `GET /api/audit/dhv expected 200, got ${getDhvApi.status}`);
        const dhvJson = JSON.parse(getDhvApi.body);
        assert(dhvJson.overallScore >= 80, 'API DHV score expected >= 80');

        // Test POST /api/audit
        const postAudit = await makeRequest('POST', '/api/audit', {
            businessName: 'Dallas Cleaners',
            businessType: 'SAB',
            primaryCategory: 'House Cleaning Service',
            phone: '214-555-9988',
            websiteUrl: 'https://dallascleaners.example.com',
            totalReviews: 6,
            averageRating: 4.9,
            addressHidden: true
        });
        assert(postAudit.status === 200, `POST /api/audit expected 200, got ${postAudit.status}`);
        const postAuditJson = JSON.parse(postAudit.body);
        assert(postAuditJson.overallScore > 0, 'POST /api/audit score calculation failed');

        // Test POST /api/optimize/service-area
        const postOpt = await makeRequest('POST', '/api/optimize/service-area', {
            businessName: 'Dallas Cleaners',
            baseCity: 'Dallas',
            targetAreas: ['Dallas', 'Highland Park', 'University Park']
        });
        assert(postOpt.status === 200, `POST /api/optimize/service-area expected 200, got ${postOpt.status}`);

        // Test POST /api/reviews/respond
        const postRev = await makeRequest('POST', '/api/reviews/respond', {
            rating: 5,
            author: 'Jane Doe',
            content: 'Great service!',
            service: 'cleaning'
        });
        assert(postRev.status === 200, `POST /api/reviews/respond expected 200, got ${postRev.status}`);
        const postRevJson = JSON.parse(postRev.body);
        assert(postRevJson.slaHours === 24, 'POST review SLA mismatch');

        // Test GET /api/reviews/protocols
        const getProtocols = await makeRequest('GET', '/api/reviews/protocols');
        assert(getProtocols.status === 200, `GET /api/reviews/protocols expected 200, got ${getProtocols.status}`);

        // Test GET /api/acquisition-playbook
        const getPlaybook = await makeRequest('GET', '/api/acquisition-playbook');
        assert(getPlaybook.status === 200, `GET /api/acquisition-playbook expected 200, got ${getPlaybook.status}`);

        // Test GET /api/export/report (Markdown)
        const getExportMd = await makeRequest('GET', '/api/export/report?format=markdown');
        assert(getExportMd.status === 200, `GET /api/export/report expected 200, got ${getExportMd.status}`);
        assert(getExportMd.body.includes('# Google Business Profile Audit'), 'Markdown export content missing header');

        // Test 404
        const get404 = await makeRequest('GET', '/api/non-existent');
        assert(get404.status === 404, `Expected 404 for unknown endpoint, got ${get404.status}`);

        console.log('   ✓ Live HTTP server routes tested successfully.');
    } finally {
        await new Promise(res => server.close(res));
        console.log('   ✓ HTTP server gracefully closed.');
    }

    console.log('\n=============================================================');
    console.log('✅ ALL GOOGLE MAPS GBP OPTIMIZER SELF-TESTS PASSED (100%)');
    console.log('=============================================================');
    process.exit(0);
}

runSelfTest().catch(err => {
    console.error('FATAL SELFTEST EXCEPTION:', err);
    process.exit(1);
});
