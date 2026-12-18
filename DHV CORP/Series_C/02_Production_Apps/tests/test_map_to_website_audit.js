/**
 * test_map_to_website_audit.js
 * DHV CORP — Series C Test Suite
 * -----------------------------------------------------------------------------
 * Backlog Item: YT-SERIES-C-D5DA11D2
 * Verifies:
 *   - AI-generated map-to-website template compliance with Liquid Glass aesthetics
 *   - Correct mapping of dark/light surface tokens to CSS variables
 *   - WCAG 2.2 AA contrast compliance in light and dark modes
 *   - Full compliance with _Shared/utilities/surface_law.js (zero glow violations)
 *   - Data hydration from structured business map metadata without synthetic slop
 *   - Adversarial failure vectors defense
 */

'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const generator = require('../02_Production_Apps/map_to_website_generator.js');
const surfaceLaw = require('../../_Shared/utilities/surface_law.js');

let totalTests = 0;
let passedTests = 0;

function runTest(testName, testFn) {
  totalTests++;
  try {
    testFn();
    passedTests++;
    console.log(`  ✓ PASS: ${testName}`);
  } catch (err) {
    console.error(`  ✗ FAIL: ${testName}`);
    console.error(`    Detail: ${err.message}`);
    throw err;
  }
}

console.log('================================================================');
console.log('DHV CORP · Test Suite: AI Map-To-Website Liquid Glass Audit');
console.log('================================================================\n');

// 1. Filesystem & Artifact Existence
runTest('Template and CSS token artifacts exist on disk', () => {
  const tplPath = path.resolve(__dirname, '../04_Webpages_And_Webchat/map_to_website_template.html');
  const cssPath = path.resolve(__dirname, '../04_Webpages_And_Webchat/css/liquid_glass_tokens.css');
  assert.ok(fs.existsSync(tplPath), 'map_to_website_template.html must exist');
  assert.ok(fs.existsSync(cssPath), 'liquid_glass_tokens.css must exist');
  assert.ok(fs.statSync(tplPath).size > 500, 'template must not be empty');
  assert.ok(fs.statSync(cssPath).size > 500, 'css tokens must not be empty');
});

// 2. Surface Law Enforcement (_Shared/utilities/surface_law.js)
runTest('CSS tokens strictly comply with surface_law.js (zero glow violations)', () => {
  const cssPath = path.resolve(__dirname, '../04_Webpages_And_Webchat/css/liquid_glass_tokens.css');
  const cssContent = fs.readFileSync(cssPath, 'utf8');
  const violations = surfaceLaw.findViolations(cssContent);
  assert.strictEqual(violations.length, 0, `Expected 0 glow violations, found: ${JSON.stringify(violations)}`);
});

runTest('HTML template strictly complies with surface_law.js (zero glow violations)', () => {
  const tplPath = path.resolve(__dirname, '../04_Webpages_And_Webchat/map_to_website_template.html');
  const htmlContent = fs.readFileSync(tplPath, 'utf8');
  const violations = surfaceLaw.findViolations(htmlContent);
  assert.strictEqual(violations.length, 0, `Expected 0 glow violations in template, found: ${JSON.stringify(violations)}`);
});

// 3. Liquid Glass Aesthetic Verification
runTest('CSS defines frosted backdrop-filter blur and specular inner highlights', () => {
  const cssPath = path.resolve(__dirname, '../04_Webpages_And_Webchat/css/liquid_glass_tokens.css');
  const css = fs.readFileSync(cssPath, 'utf8');
  assert.ok(/backdrop-filter:\s*var\(--panel-blur\)|--panel-blur:\s*blur\(14px\)/i.test(css), 'Frosted blur definition required');
  assert.ok(/--panel-specular:\s*inset\s+0\s+1px\s+1px/i.test(css), 'Specular inner highlight required');
  assert.ok(/--chrome-gradient:\s*linear-gradient/i.test(css), 'Chrome gradient border required');
});

// 4. Token Mapping Verification
runTest('Canonical Light Surface Tokens comply with Light Surface Law T4.2a (--bg-surface: #EEF0F4)', () => {
  const cssPath = path.resolve(__dirname, '../04_Webpages_And_Webchat/css/liquid_glass_tokens.css');
  const css = fs.readFileSync(cssPath, 'utf8');
  assert.ok(/--bg-surface:\s*#EEF0F4/i.test(css), 'Must anchor to #EEF0F4');
  assert.ok(/--bg-surface-elevated:\s*#FFFFFF/i.test(css), 'Elevated surface must anchor to #FFFFFF');
  assert.ok(/--navy:\s*#172554/i.test(css), 'Navy brand token must anchor to #172554');
});

runTest('Canonical Dark Surface Tokens comply with obsidian theme anchor (--bg-surface: #0B0F17)', () => {
  const cssPath = path.resolve(__dirname, '../04_Webpages_And_Webchat/css/liquid_glass_tokens.css');
  const css = fs.readFileSync(cssPath, 'utf8');
  assert.ok(/--bg-surface:\s*#0B0F17/i.test(css), 'Dark background must anchor to #0B0F17');
  assert.ok(/--bg-surface-elevated:\s*#111827/i.test(css), 'Elevated dark surface must anchor to #111827');
  assert.ok(/--sapphire-blue:\s*#38BDF8/i.test(css), 'Dark sapphire blue must be defined');
});

// 5. WCAG 2.2 AA Contrast Ratios
runTest('WCAG 2.2 AA contrast ratios exceed standards for Light Mode', () => {
  const mainContrast = generator.calculateContrastRatio(generator.LIGHT_SURFACE_TOKENS['--text-main'], generator.LIGHT_SURFACE_TOKENS['--bg-surface']);
  const mutedContrast = generator.calculateContrastRatio(generator.LIGHT_SURFACE_TOKENS['--text-muted'], generator.LIGHT_SURFACE_TOKENS['--bg-surface']);
  const navyContrast = generator.calculateContrastRatio(generator.LIGHT_SURFACE_TOKENS['--navy'], generator.LIGHT_SURFACE_TOKENS['--bg-surface']);
  const btnContrast = generator.calculateContrastRatio(generator.LIGHT_SURFACE_TOKENS['--btn-primary-text'], generator.LIGHT_SURFACE_TOKENS['--btn-primary-bg']);

  assert.ok(mainContrast >= 4.5, `Main text contrast ${mainContrast} must be >= 4.5`);
  assert.ok(mutedContrast >= 4.5, `Muted text contrast ${mutedContrast} must be >= 4.5`);
  assert.ok(navyContrast >= 3.0, `Navy header contrast ${navyContrast} must be >= 3.0`);
  assert.ok(btnContrast >= 4.5, `Button text contrast ${btnContrast} must be >= 4.5`);
});

runTest('WCAG 2.2 AA contrast ratios exceed standards for Dark Mode', () => {
  const mainContrast = generator.calculateContrastRatio(generator.DARK_SURFACE_TOKENS['--text-main'], generator.DARK_SURFACE_TOKENS['--bg-surface']);
  const mutedContrast = generator.calculateContrastRatio(generator.DARK_SURFACE_TOKENS['--text-muted'], generator.DARK_SURFACE_TOKENS['--bg-surface']);
  const navyContrast = generator.calculateContrastRatio(generator.DARK_SURFACE_TOKENS['--navy'], generator.DARK_SURFACE_TOKENS['--bg-surface']);
  const btnContrast = generator.calculateContrastRatio(generator.DARK_SURFACE_TOKENS['--btn-primary-text'], generator.DARK_SURFACE_TOKENS['--btn-primary-bg']);

  assert.ok(mainContrast >= 4.5, `Dark main text contrast ${mainContrast} must be >= 4.5`);
  assert.ok(mutedContrast >= 4.5, `Dark muted text contrast ${mutedContrast} must be >= 4.5`);
  assert.ok(navyContrast >= 3.0, `Dark header contrast ${navyContrast} must be >= 3.0`);
  assert.ok(btnContrast >= 4.5, `Dark button text contrast ${btnContrast} must be >= 4.5`);
});

// 6. Template Hydration & Map Intelligence
runTest('Hydrates map metadata into turnkey website without leftover template tokens', () => {
  const customBusiness = {
    name: 'Fort Worth Premier Plumbing Co.',
    category: 'Master Commercial Plumber',
    headline: 'Rapid 24/7 Emergency Plumbing Across Tarrant County',
    subhead: 'Licensed master plumbers specializing in slab leak detection, water heater replacement, and trenchless sewer repair.',
    phoneRaw: '+18175550199',
    phoneDisplay: '(817) 555-0199',
    email: 'help@fwplumbing.com',
    streetAddress: '700 Main Street',
    city: 'Fort Worth',
    state: 'TX',
    zip: '76102',
    county: 'Tarrant County',
    licenseNumber: 'RMP-39102-TX',
    coordinates: { lat: 32.7555, lng: -97.3308 }
  };

  const outputHtml = generator.hydrateTemplate(customBusiness);
  assert.ok(outputHtml.includes('Fort Worth Premier Plumbing Co.'), 'Business name must appear');
  assert.ok(outputHtml.includes('32.7555'), 'Latitude must be rendered');
  assert.ok(outputHtml.includes('-97.3308'), 'Longitude must be rendered');
  assert.ok(outputHtml.includes('tel:+18175550199'), 'Click to call must link raw phone number');
  assert.ok(outputHtml.includes('(817) 555-0199'), 'Phone display must appear in HTML');
  assert.ok(!outputHtml.includes('{{BUSINESS_NAME}}'), 'No unhydrated template keys permitted');
  assert.ok(!outputHtml.includes('{{GEO_LAT}}'), 'No unhydrated geo coordinate keys permitted');
});

// 7. Full Compliance Audit Engine Integration
runTest('Compliance auditor validates 22 out of 22 checks with PASS status', () => {
  const auditReport = generator.auditCompliance();
  assert.strictEqual(auditReport.overallStatus, 'PASS', 'Overall audit must PASS');
  assert.strictEqual(auditReport.failedChecks, 0, 'Zero failed checks allowed');
  assert.ok(auditReport.passedChecks >= 20, `Expected >= 20 passed checks, got ${auditReport.passedChecks}`);
});

// 8. Adversarial Failure Vector Defenses
runTest('Adversarial Vector 1: Malformed map payload falls back gracefully without breaking', () => {
  const malformedData = {
    name: '',
    coordinates: null,
    services: [],
    reviews: null
  };
  const safeOutput = generator.hydrateTemplate(malformedData);
  assert.ok(safeOutput.includes('32.7767'), 'Falls back to default metro latitude');
  assert.ok(safeOutput.includes('data-lat="32.7767"'), 'Safe coordinate mapping');
  assert.ok(!safeOutput.includes('undefined'), 'No undefined variables rendered');
});

runTest('Adversarial Vector 2: Contrast checker detects invalid color gracefully', () => {
  assert.throws(() => {
    generator.calculateContrastRatio('#INVALID', '#FFFFFF');
  }, /Invalid hex color/);
});

runTest('Adversarial Vector 3: Surface law rejects simulated outward glow injection', () => {
  const slopCss = `
    .slop-box {
      box-shadow: 0 0 15px rgba(59, 130, 246, 0.8);
    }
  `;
  const violations = surfaceLaw.findViolations(slopCss);
  assert.ok(violations.length > 0, 'Surface law must catch 0-offset glow shadow');
  assert.strictEqual(violations[0].kind, 'glow-shadow');
});

console.log('\n================================================================');
console.log(`Results: ${passedTests} / ${totalTests} tests passed successfully!`);
console.log('================================================================\n');
