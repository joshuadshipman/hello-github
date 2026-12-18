/**
 * liquid_glass_surface_tokens.test.js
 * =============================================================================
 * Unit & Integration Test Suite for DHV Series C Liquid Glass & Responsive Surface Tokens
 *
 * Verifies:
 *   1. Light Surface Law (T4.2a) & Brand Law tokens compliance.
 *   2. Dark Surface tokens executive immersion compliance.
 *   3. WCAG 2.2 AA Contrast ratios (>=4.5:1 text, >=3.0:1 UI components).
 *   4. Surface Law (_Shared/utilities/surface_law.js) zero-glow enforcement.
 *   5. Seamless transition mechanics and zero-FOUC script generation.
 *   6. 2026 Responsive Breakpoint coverage for AI workflow dashboards.
 *   7. 3 Adversarial Failure Vector defenses.
 *   8. HTML rendering of AI Workflow Dashboards and Consolidated Operations Portal.
 *
 * Ref: YT-SERIES-C-1448E955 / https://www.youtube.com/watch?v=Y3PcRp5RFzk
 * =============================================================================
 */

'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const TOKENS_PATH = path.join(__dirname, '..', '02_Production_Apps', 'liquid_glass_surface_tokens.js');
const PORTAL_PATH = path.join(__dirname, '..', '02_Production_Apps', 'dashboard_consolidation_portal.js');
const SURFACE_LAW_PATH = path.join(__dirname, '..', '..', '_Shared', 'surface_law.js');

const {
  LIGHT_TOKENS,
  DARK_TOKENS,
  SHARED_TOKENS,
  RESPONSIVE_BREAKPOINTS,
  hexToRgb,
  relativeLuminance,
  calculateContrastRatio,
  validateTokensAccessibility,
  generateThemeCss,
  generateThemeToggleScript,
  renderThemeToggleHtml,
  renderWorkflowDashboardHtml
} = require(TOKENS_PATH);

const { findViolations } = require(SURFACE_LAW_PATH);
const { renderDashboardHtml } = require(PORTAL_PATH);

console.log('=== Running Tests for liquid_glass_surface_tokens.js ===\n');

let pass = 0;
let total = 0;

function it(desc, fn) {
  total++;
  try {
    fn();
    pass++;
    console.log(`  [PASS] ${desc}`);
  } catch (err) {
    console.error(`  [FAIL] ${desc}: ${err.message}`);
    throw err;
  }
}

// -----------------------------------------------------------------------------
// 1. Light Surface Law (T4.2a) & Brand Law Token Tests
// -----------------------------------------------------------------------------
it('LIGHT_TOKENS strictly satisfies Light Surface Law (T4.2a) anchors', () => {
  assert.strictEqual(LIGHT_TOKENS.bg, '#EEF0F4', 'Light background must be #EEF0F4');
  assert.strictEqual(LIGHT_TOKENS.panel, '#FFFFFF', 'Light panel must be #FFFFFF');
  assert.strictEqual(LIGHT_TOKENS.text, '#0F172A', 'Text ink must be #0F172A');
  assert.strictEqual(LIGHT_TOKENS.navy, '#172554', 'Navy core must be #172554');
  assert.strictEqual(LIGHT_TOKENS.sapphire, '#3B82F6', 'Sapphire accent must be #3B82F6');
  assert.strictEqual(LIGHT_TOKENS.platinum, '#E5E7EB', 'Platinum chrome must be #E5E7EB');
});

it('DARK_TOKENS provides valid executive immersion palette', () => {
  assert.strictEqual(DARK_TOKENS.bg, '#0B0F17', 'Dark bg must be #0B0F17');
  assert.strictEqual(DARK_TOKENS.panel, '#111827', 'Dark panel must be #111827');
  assert.strictEqual(DARK_TOKENS.text, '#F8FAFC', 'Dark text must be #F8FAFC');
  assert.strictEqual(DARK_TOKENS.sapphire, '#38BDF8', 'Dark sapphire accent must be #38BDF8');
});

// -----------------------------------------------------------------------------
// 2. WCAG 2.2 AA Contrast Validation Tests
// -----------------------------------------------------------------------------
it('hexToRgb correctly parses 3-digit and 6-digit hex codes', () => {
  const rgbWhite = hexToRgb('#fff');
  assert.deepStrictEqual(rgbWhite, { r: 255, g: 255, b: 255 });
  const rgbBlack = hexToRgb('#000000');
  assert.deepStrictEqual(rgbBlack, { r: 0, g: 0, b: 0 });
  const rgbSapphire = hexToRgb('#3B82F6');
  assert.deepStrictEqual(rgbSapphire, { r: 59, g: 130, b: 246 });
  assert.throws(() => hexToRgb('invalid-hex'), /Invalid hex colour/);
});

it('calculateContrastRatio calculates known WCAG reference ratios', () => {
  const blackWhite = calculateContrastRatio('#000000', '#FFFFFF');
  assert(blackWhite >= 21.0, `Black/white should be 21:1, got ${blackWhite}`);
  const sameColor = calculateContrastRatio('#3B82F6', '#3B82F6');
  assert.strictEqual(Number(sameColor.toFixed(1)), 1.0);
});

it('validateTokensAccessibility passes WCAG 2.2 AA for Light Tokens (>= 4.5:1 text, >= 3:1 accent)', () => {
  const res = validateTokensAccessibility(LIGHT_TOKENS);
  assert.strictEqual(res.allPass, true, 'Light tokens must pass all contrast checks');
  for (const r of res.results) {
    assert(r.ratio >= r.minRequired, `${r.pair} ratio ${r.ratio} < min required ${r.minRequired}`);
  }
});

it('validateTokensAccessibility passes WCAG 2.2 AA for Dark Tokens (>= 4.5:1 text, >= 3:1 accent)', () => {
  const res = validateTokensAccessibility(DARK_TOKENS);
  assert.strictEqual(res.allPass, true, 'Dark tokens must pass all contrast checks');
  for (const r of res.results) {
    assert(r.ratio >= r.minRequired, `${r.pair} ratio ${r.ratio} < min required ${r.minRequired}`);
  }
});

// -----------------------------------------------------------------------------
// 3. Surface Law (_Shared/utilities/surface_law.js) Zero-Glow Audit
// -----------------------------------------------------------------------------
it('liquid_glass_surface_tokens.js passes surface_law.js with zero violations', () => {
  const src = fs.readFileSync(TOKENS_PATH, 'utf8');
  const violations = findViolations(src);
  assert.strictEqual(violations.length, 0, `Expected 0 violations in tokens file, found: ${JSON.stringify(violations)}`);
});

it('dashboard_consolidation_portal.js passes surface_law.js with zero violations', () => {
  const src = fs.readFileSync(PORTAL_PATH, 'utf8');
  const violations = findViolations(src);
  assert.strictEqual(violations.length, 0, `Expected 0 violations in portal, found: ${JSON.stringify(violations)}`);
});

it('generateThemeCss() produces CSS passing surface_law.js with zero violations', () => {
  const css = generateThemeCss();
  const violations = findViolations(css);
  assert.strictEqual(violations.length, 0, `Generated CSS has violations: ${JSON.stringify(violations)}`);
});

// -----------------------------------------------------------------------------
// 4. Seamless Transitions & Component Primitives Tests
// -----------------------------------------------------------------------------
it('generateThemeCss outputs standard tokens, seamless transitions, and liquid glass components', () => {
  const css = generateThemeCss();
  assert(css.includes(':root'), 'CSS must include :root definition');
  assert(css.includes('[data-theme="light"]'), 'CSS must include [data-theme="light"]');
  assert(css.includes('[data-theme="dark"]'), 'CSS must include [data-theme="dark"]');
  assert(css.includes('--bg: #EEF0F4'), 'CSS must specify Light Surface Law bg');
  assert(css.includes('--panel: #FFFFFF'), 'CSS must specify Light Surface Law panel');
  assert(css.includes('--theme-transition:'), 'CSS must specify smooth theme transition');
  assert(css.includes('cubic-bezier(0.4, 0, 0.2, 1)'), 'CSS must use cubic-bezier transition easing');
  assert(css.includes('.liquid-glass-card'), 'CSS must style .liquid-glass-card');
  assert(css.includes('.liquid-glass-kpi'), 'CSS must style .liquid-glass-kpi');
  assert(css.includes('.liquid-glass-header'), 'CSS must style .liquid-glass-header');
  assert(css.includes('.liquid-glass-table'), 'CSS must style .liquid-glass-table');
  assert(css.includes('.liquid-glass-theme-btn'), 'CSS must style .liquid-glass-theme-btn');
});

it('generateThemeToggleScript provides zero-flicker client switcher and localStorage sync', () => {
  const script = generateThemeToggleScript();
  assert(script.includes('dhv-surface-theme'), 'Must use persistent storage key');
  assert(script.includes('setDashboardTheme'), 'Must expose window.setDashboardTheme');
  assert(script.includes('toggleDashboardTheme'), 'Must expose window.toggleDashboardTheme');
  assert(script.includes('prefers-color-scheme: dark'), 'Must check prefers-color-scheme fallback');
});

it('renderThemeToggleHtml outputs accessible button with SVG icons', () => {
  const html = renderThemeToggleHtml({ showLabel: true });
  assert(html.includes('data-action="toggle-theme"'), 'Button must declare data-action');
  assert(html.includes('aria-label='), 'Button must have aria-label for accessibility');
  assert(html.includes('theme-icon-light'), 'Must include light icon');
  assert(html.includes('theme-icon-dark'), 'Must include dark icon');
  assert(html.includes('id="liquid-glass-theme-label"'), 'Must include theme label');
});

// -----------------------------------------------------------------------------
// 5. 2026 Responsive Breakpoints for AI Workflow Dashboards Tests
// -----------------------------------------------------------------------------
it('RESPONSIVE_BREAKPOINTS defines four standard viewport tiers', () => {
  assert.strictEqual(RESPONSIVE_BREAKPOINTS.mobile.max, 640, 'Mobile tier max 640px');
  assert.strictEqual(RESPONSIVE_BREAKPOINTS.tablet.min, 641, 'Tablet tier min 641px');
  assert.strictEqual(RESPONSIVE_BREAKPOINTS.tablet.max, 1024, 'Tablet tier max 1024px');
  assert.strictEqual(RESPONSIVE_BREAKPOINTS.desktop.min, 1025, 'Desktop tier min 1025px');
  assert.strictEqual(RESPONSIVE_BREAKPOINTS.desktop.max, 1440, 'Desktop tier max 1440px');
  assert.strictEqual(RESPONSIVE_BREAKPOINTS.ultrawide.min, 1441, 'Ultra-wide tier min 1441px');
});

it('generateThemeCss emits responsive media queries for all 4 tiers and workflow classes', () => {
  const css = generateThemeCss();
  assert(css.includes('@media (max-width: 640px)'), 'Must include mobile media query');
  assert(css.includes('@media (min-width: 641px) and (max-width: 1024px)'), 'Must include tablet media query');
  assert(css.includes('@media (min-width: 1025px) and (max-width: 1440px)'), 'Must include desktop media query');
  assert(css.includes('@media (min-width: 1441px)'), 'Must include ultrawide media query');

  // AI Workflow dashboard layout classes
  assert(css.includes('.workflow-dashboard-container'), 'Must include .workflow-dashboard-container');
  assert(css.includes('.workflow-kpi-grid'), 'Must include .workflow-kpi-grid');
  assert(css.includes('.workflow-pipeline-stepper'), 'Must include .workflow-pipeline-stepper');
  assert(css.includes('.workflow-stage-step'), 'Must include .workflow-stage-step');
  assert(css.includes('.workflow-dashboard-grid'), 'Must include .workflow-dashboard-grid');
  assert(css.includes('.workflow-telemetry-feed'), 'Must include .workflow-telemetry-feed');
  assert(css.includes('.liquid-glass-table-responsive'), 'Must include .liquid-glass-table-responsive');
});

// -----------------------------------------------------------------------------
// 6. Adversarial Failure Vector Defenses
// -----------------------------------------------------------------------------
it('Failure Vector 1: Malformed theme options default safely to light mode (T4.2a)', () => {
  const cssInvalid = generateThemeCss({ defaultTheme: 'malicious_dark_exploit' });
  assert(cssInvalid.includes('--theme-mode: \'light\''), 'Must default to light mode');
  const cssNull = generateThemeCss({ defaultTheme: null });
  assert(cssNull.includes('--theme-mode: \'light\''), 'Null default must fall back to light');
});

it('Failure Vector 2: localStorage restriction handled defensively in toggle script', () => {
  const script = generateThemeToggleScript();
  assert(script.includes('try {'), 'Must guard localStorage access in try/catch');
  assert(script.includes('catch (_)'), 'Must catch storage access errors silently without crashing');
});

it('Failure Vector 3: Outward glow box-shadows / glow tokens strictly absent', () => {
  const css = generateThemeCss();
  const violations = findViolations(css);
  assert.strictEqual(violations.length, 0, `Generated CSS has violations: ${JSON.stringify(violations)}`);
});

// -----------------------------------------------------------------------------
// 7. Full Workflow Dashboard & Portal Integration Tests
// -----------------------------------------------------------------------------
it('renderWorkflowDashboardHtml renders complete 2026 AI workflow dashboard', () => {
  const html = renderWorkflowDashboardHtml();
  assert(html.includes('data-theme="light"'), 'HTML root must default to light theme');
  assert(html.includes('AgentAngel.io'), 'HTML must feature AgentAngel.io brand');
  assert(html.includes('Series C AI Workflow Engine'), 'HTML must declare Series C Engine');
  assert(html.includes('Inbound Intake'), 'HTML must include Workflow 1');
  assert(html.includes('Document Extraction'), 'HTML must include Workflow 2');
  assert(html.includes('Multi-Agent Swarm'), 'HTML must include Workflow 3');
  assert(html.includes('HITL Escalation'), 'HTML must include Workflow 4');
  assert(html.includes('Live Telemetry'), 'HTML must include Workflow 5');
  assert(html.includes('liquid-glass-table-responsive'), 'HTML must include responsive table');
  assert(html.includes('workflow-telemetry-feed'), 'HTML must include telemetry feed');
  assert(html.includes('toggle-theme'), 'HTML must include theme toggle button');
});

it('dashboard_consolidation_portal.js renders HTML with surface token switching and Light Surface Law compliance', () => {
  const html = renderDashboardHtml();
  assert(html.includes('data-theme="light"'), 'HTML root must default to light theme');
  assert(html.includes('--bg: #EEF0F4'), 'HTML must include Light Surface Law --bg');
  assert(html.includes('--panel: #FFFFFF'), 'HTML must include Light Surface Law --panel');
  assert(html.includes('toggle-theme'), 'HTML must include theme toggle button');
  assert(html.includes('setDashboardTheme'), 'HTML must include theme toggle script');
  assert(html.includes('DHV CORP'), 'HTML must contain company branding');
  assert(html.includes('Unified Operations Portal'), 'HTML must contain portal header');
});

console.log(`\n=== All ${pass} / ${total} Tests Passed Successfully! ===`);
