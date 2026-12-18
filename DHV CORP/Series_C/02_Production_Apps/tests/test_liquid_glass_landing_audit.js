/**
 * test_liquid_glass_landing_audit.js
 *
 * Deterministic audit and verification suite for:
 * Work Order: YT-SERIES-C-D5A3479B
 * Task: Audit landing page against 'liquid glass' aesthetic standards and implement
 *       responsive dark/light surface token switching for mobile breakpoints.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT_DIR = path.resolve(__dirname, '../..');
const WEBCHAT_DIR = path.join(ROOT_DIR, 'Series_C', '04_Webpages_And_Webchat');
const SMB_INDEX = path.join(WEBCHAT_DIR, 'index.html');
const ENT_INDEX = path.join(WEBCHAT_DIR, 'enterprise', 'index.html');
const TOKENS_CSS = path.join(WEBCHAT_DIR, 'css', 'liquid_glass_tokens.css');

const results = [];

function test(name, fn) {
  try {
    fn();
    results.push({ name, pass: true });
    console.log(`PASS: ${name}`);
  } catch (err) {
    results.push({ name, pass: false, error: err.message });
    console.error(`FAIL: ${name} -> ${err.message}`);
  }
}

console.log('=== RUNNING LIQUID GLASS & RESPONSIVE TOKEN AUDIT SUITE ===\n');

// -----------------------------------------------------------------------------
// 1. Audit Design Tokens Architecture & Palette Standards
// -----------------------------------------------------------------------------
test('DoD 1.1: liquid_glass_tokens.css exists and defines complete surface token schema', () => {
  assert.ok(fs.existsSync(TOKENS_CSS), `Tokens CSS must exist at ${TOKENS_CSS}`);
  const css = fs.readFileSync(TOKENS_CSS, 'utf8');

  // Surface tokens
  assert.ok(css.includes('--bg-surface'), 'Must define --bg-surface');
  assert.ok(css.includes('--bg-surface-elevated'), 'Must define --bg-surface-elevated');
  assert.ok(css.includes('--panel-bg'), 'Must define --panel-bg');
  assert.ok(css.includes('--panel-border'), 'Must define --panel-border');
  assert.ok(css.includes('--panel-specular'), 'Must define --panel-specular');
  assert.ok(css.includes('--panel-shadow'), 'Must define --panel-shadow');
  assert.ok(css.includes('--panel-blur'), 'Must define --panel-blur');

  // DHV Brand Palette
  assert.ok(css.includes('--navy'), 'Must define --navy');
  assert.ok(css.includes('--navy-deep'), 'Must define --navy-deep');
  assert.ok(css.includes('--sapphire-blue'), 'Must define --sapphire-blue');
  assert.ok(css.includes('--sapphire-dark'), 'Must define --sapphire-dark');
  assert.ok(css.includes('--chrome-stroke'), 'Must define --chrome-stroke');
});

test('DoD 1.2: Liquid glass aesthetic tokens enforce frosted glass refraction and specular highlights', () => {
  const css = fs.readFileSync(TOKENS_CSS, 'utf8');
  assert.ok(/backdrop-filter|--panel-blur:\s*blur\(/.test(css), 'Must specify frosted glass blur');
  assert.ok(css.includes('saturate('), 'Must specify saturation boost for liquid vibrancy');
  assert.ok(css.includes('inset 0 1px 1px'), 'Must specify specular highlight inner reflection');
  assert.ok(css.includes('rgba(255, 255, 255'), 'Must use translucent glass fills');
});

// -----------------------------------------------------------------------------
// 2. Audit Responsive Dark/Light Surface Token Switching
// -----------------------------------------------------------------------------
test('DoD 2.1: Surface tokens support OS prefers-color-scheme automatic switching', () => {
  const smbHtml = fs.readFileSync(SMB_INDEX, 'utf8');
  assert.ok(smbHtml.includes('@media (prefers-color-scheme: dark)'), 'SMB index.html must include prefers-color-scheme query');
  assert.ok(smbHtml.includes('--bg-surface: #0B0F19'), 'Dark mode must switch surface to obsidian slate #0B0F19');
  assert.ok(smbHtml.includes('--text-main: #F8FAFC'), 'Dark mode must switch text to high-contrast white #F8FAFC');

  const entHtml = fs.readFileSync(ENT_INDEX, 'utf8');
  assert.ok(entHtml.includes('@media (prefers-color-scheme: dark)'), 'Enterprise index.html must include prefers-color-scheme query');
});

test('DoD 2.2: Explicit data-theme attributes implemented for deterministic switching', () => {
  const smbHtml = fs.readFileSync(SMB_INDEX, 'utf8');
  assert.ok(smbHtml.includes('[data-theme="dark"]'), 'SMB index.html must support [data-theme="dark"]');
  assert.ok(smbHtml.includes('[data-theme="light"]'), 'SMB index.html must support [data-theme="light"]');

  const entHtml = fs.readFileSync(ENT_INDEX, 'utf8');
  assert.ok(entHtml.includes('[data-theme="dark"]'), 'Enterprise index.html must support [data-theme="dark"]');
  assert.ok(entHtml.includes('[data-theme="light"]'), 'Enterprise index.html must support [data-theme="light"]');
});

test('DoD 2.3: Accessible theme toggle UI control and state persistence', () => {
  const smbHtml = fs.readFileSync(SMB_INDEX, 'utf8');
  assert.ok(smbHtml.includes('id="theme-toggle"'), 'SMB index.html must have #theme-toggle button');
  assert.ok(smbHtml.includes('aria-label='), 'Theme toggle must have aria-label');
  assert.ok(smbHtml.includes('aria-pressed='), 'Theme toggle must track aria-pressed state');
  assert.ok(smbHtml.includes("localStorage.getItem('dhv-theme')"), 'Script must read theme from localStorage');
  assert.ok(smbHtml.includes("localStorage.setItem('dhv-theme'"), 'Script must write theme to localStorage');
  assert.ok(smbHtml.includes("addEventListener('change'"), 'Script must listen to OS theme changes');
});

// -----------------------------------------------------------------------------
// 3. Audit Mobile Breakpoints & Responsive Hardening
// -----------------------------------------------------------------------------
test('DoD 3.1: Mobile breakpoint tokens optimize for OLED power and outdoor contractor readability', () => {
  const smbHtml = fs.readFileSync(SMB_INDEX, 'utf8');
  assert.ok(smbHtml.includes('@media (max-width: 480px)'), 'SMB index.html must have 480px mobile breakpoint');
  assert.ok(smbHtml.includes('--panel-blur: blur(8px) saturate(150%)'), 'Mobile breakpoint must reduce blur to 8px to preserve mobile GPU/battery');
  assert.ok(smbHtml.includes('--bg-surface: #060911'), 'Mobile dark surface must optimize to deep OLED #060911');
});

test('DoD 3.2: Mobile interactive targets meet >= 44px touch ergonomics', () => {
  const smbHtml = fs.readFileSync(SMB_INDEX, 'utf8');
  assert.ok(smbHtml.includes('min-height:44px') || smbHtml.includes('min-height: 44px'), 'Buttons and theme toggle must enforce min-height 44px on mobile');
  assert.ok(smbHtml.includes('overflow-x:hidden') || smbHtml.includes('overflow-x: hidden'), 'Must prevent horizontal bleed on mobile');
  assert.ok(smbHtml.includes('max-width:100vw') || smbHtml.includes('max-width: 100vw'), 'Must clamp width to 100vw');
});

test('DoD 3.3: Small device breakpoint (<= 390px) clamps typography and padding', () => {
  const smbHtml = fs.readFileSync(SMB_INDEX, 'utf8');
  assert.ok(smbHtml.includes('@media (max-width: 390px)'), 'SMB index.html must have 390px breakpoint');
  assert.ok(smbHtml.includes('clamp('), 'SMB index.html must clamp headline type');
});

// -----------------------------------------------------------------------------
// 4. Dual-Motion Brand Architecture & Enterprise Governance Preservation
// -----------------------------------------------------------------------------
test('DoD 4.1: SMB storefront preserves trade doors, enterprise link, and phone line', () => {
  const smbHtml = fs.readFileSync(SMB_INDEX, 'utf8');
  assert.ok(smbHtml.includes('Plumbing Specialist'), 'Must preserve Plumbing Specialist door');
  assert.ok(smbHtml.includes('HVAC Specialist'), 'Must preserve HVAC Specialist door');
  assert.ok(smbHtml.includes('Roofing Specialist'), 'Must preserve Roofing Specialist door');
  assert.ok(smbHtml.includes('Electrical Specialist'), 'Must preserve Electrical Specialist door');
  assert.ok(smbHtml.includes('Access Enterprise Portal'), 'Must preserve Enterprise Portal CTA');
  assert.ok(smbHtml.includes('tel:+14699166767'), 'Must preserve 469 test phone line link');
});

test('DoD 4.2: Enterprise claims portal preserves statutory compliance notices', () => {
  const entHtml = fs.readFileSync(ENT_INDEX, 'utf8');
  assert.ok(entHtml.includes('Auditable FNOL Intake Orchestration'), 'Must preserve auditable FNOL messaging');
  assert.ok(entHtml.includes('QA Evidence Layer'), 'Must preserve QA evidence layer title');
  assert.ok(entHtml.includes('100%'), 'Must preserve 100% audit metrics');
  assert.ok(entHtml.includes('AxiRate'), 'Must preserve AxiRate reference');
});

// -----------------------------------------------------------------------------
// 5. HTML Well-Formedness & Integrity Check
// -----------------------------------------------------------------------------
test('DoD 5.1: HTML document tags close cleanly without truncation or syntax corruption', () => {
  [SMB_INDEX, ENT_INDEX].forEach((filePath) => {
    const html = fs.readFileSync(filePath, 'utf8');
    assert.ok(html.startsWith('<!DOCTYPE html>'), `${path.basename(filePath)} must start with DOCTYPE`);
    assert.ok(html.includes('<html lang="en">'), `${path.basename(filePath)} must have html tag`);
    assert.ok(html.includes('</html>'), `${path.basename(filePath)} must close html tag`);
    assert.ok(html.includes('</body>'), `${path.basename(filePath)} must close body tag`);
    assert.ok(html.includes('</header>'), `${path.basename(filePath)} must close header tag`);
    assert.ok(html.includes('</main>'), `${path.basename(filePath)} must close main tag`);
    assert.ok(html.includes('</footer>'), `${path.basename(filePath)} must close footer tag`);
  });
});

console.log('\n=== TEST RESULTS SUMMARY ===');
const passed = results.filter((r) => r.pass).length;
const failed = results.filter((r) => !r.pass).length;
console.log(`Total tests: ${results.length}`);
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);

if (failed > 0) {
  process.exit(1);
} else {
  console.log('\nAll tests PASSED successfully! Liquid glass audit verified 100% clean.');
  process.exit(0);
}
