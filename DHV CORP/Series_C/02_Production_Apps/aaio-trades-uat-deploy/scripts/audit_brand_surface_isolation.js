#!/usr/bin/env node
// BRAND-SURFACE-ISOLATION-CLAIMS-IO-01
//
// Asserts that the public trade-marketing pages on agentangel.io carry zero
// Insurance Auto Claims leakage (Law T1.25g / T1.29a): agentangel.io apex and
// trade subpaths must read as 100% Nationwide Commercial Trades. Dedicated
// claims portals (e.g. /auto-claims/, aaio-claims-uat-deploy) are out of
// scope for this check by design — they are the sanctioned home for that copy.
'use strict';
const fs = require('fs');
const path = require('path');

const APP_ROOT = path.resolve(__dirname, '..');

// The public trade-marketing surface of agentangel.io. Anything NOT in this
// list (ops dashboards, dedicated claims portals, ES ports, ...) is out of
// scope for "trade apex page" isolation and is not scanned here.
const TRADE_APEX_PAGES = [
  'index.html',
  'painting.html',
  'plumbing/index.html',
  'hvac/index.html',
  'electrical/index.html',
  'roofing/index.html',
  'checklist_es.html',
];

// Phrases/patterns that indicate Insurance Auto Claims product copy has
// leaked into trade marketing surface. Deliberately NOT bare "carrier" or
// "claim" (legitimate telecom-carrier / "we never adjust the claim"
// disclaimer usage exists on trade pages) -- these are specific enough to
// only match actual claims-product leakage.
const BANNED_PATTERNS = [
  /\bfnol\b/i,
  /auto\s+claims?\s+(specialist|voice|operations|campaign)/i,
  /insurance\s+claims?\b/i,
  /insurance\s+carriers?\b/i,
  /\baxirate\b/i,
  /\bguidewire\b/i,
  /\bclaimtrack\b/i,
  /\bsubrogation\b/i,
  /\bacord\b/i,
  /public\s+adjust(er|ing)?\b/i,
  /\btpa\b/i,
  /carriers?\s+and\s+tpas?\b/i,
];

function stripNonVisible(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
}

// Nav/SEO-link leak check: trade apex pages must not link to the dedicated
// claims surface (calls.html, contact.html, claims_*.html, /auto-claims/,
// aaio-claims-uat-deploy). A link is a nav-link leak even when the anchor
// text itself carries no banned phrase.
const BANNED_HREF_PATTERNS = [
  /\bclaims_[a-z0-9_]*\.html\b/i,
  /\bcalls\.html\b/i,
  /\bcontact\.html\b/i,
  /\bauto-claims\/?/i,
  /\baaio-claims-uat-deploy\b/i,
];

function findHrefLeaks(visible) {
  const leaks = [];
  const hrefRe = /href\s*=\s*["']([^"']+)["']/gi;
  let m;
  while ((m = hrefRe.exec(visible))) {
    const href = m[1];
    for (const pattern of BANNED_HREF_PATTERNS) {
      if (pattern.test(href)) {
        leaks.push({ pattern: pattern.toString(), match: href });
        break;
      }
    }
  }
  return leaks;
}

// Pass 5 (50ms Visual Trust, Mobile UX & CRO Conversion): the approved
// two-tone brand palette for the agentangel.io trade surface (navy / blue /
// mist). Referenced here so palette drift is a named, auditable contract
// rather than tribal knowledge -- not enforced as a hard-fail scan below
// because inline hex literals legitimately appear in SVG icons and gradient
// stops, but the constant anchors the Pass 5 audit layer to the real values.
const BRAND_PALETTE = ['#172554', '#3B82F6', '#EEF0F4'];

// Two-domain split (AIAgentAngel.com = Insurance Claims/AxiRate, AgentAngel.io
// = Nationwide Commercial Trades): a trade apex page MAY link to the sister
// domain (e.g. a brand switcher), but that link must disclose where it goes
// -- an undisclosed cross-domain jump is a Mobile UX / visual-trust failure
// (the visitor has no idea they're about to land on a different product).
const SISTER_DOMAIN_PATTERN = /aiagentangel\.com|sovereign-dual-sites/i;
const SISTER_DOMAIN_DISCLOSURE = /insurance|claims/i;

function findDomainSwitchViolations(visible) {
  const violations = [];
  const anchorRe = /<a\b[^>]*href\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = anchorRe.exec(visible))) {
    const [full, href] = m;
    if (SISTER_DOMAIN_PATTERN.test(href) && !SISTER_DOMAIN_DISCLOSURE.test(full)) {
      violations.push({ pattern: 'undisclosed-domain-switch', match: href });
    }
  }
  return violations;
}

// CRO conversion (<=2-click CTA): every trade apex page must carry a primary
// call-to-action reachable with zero additional navigation -- either a
// click-to-call tel: link or a styled "btn" anchor (in-page form jump,
// callback request, quote request, etc.). A page with neither has no
// reachable conversion path and fails the Pass 5 CRO gate.
function findCtaViolations(raw) {
  const hasBtnCta = /<a\b[^>]*class\s*=\s*["'][^"']*\bbtn\b[^"']*["']/i.test(raw);
  const hasTelCta = /href\s*=\s*["']tel:/i.test(raw);
  return (hasBtnCta || hasTelCta) ? [] : [{ pattern: 'missing-cta', match: '(no tel: or .btn CTA found)' }];
}

function auditPage(relPath) {
  const abs = path.join(APP_ROOT, relPath);
  if (!fs.existsSync(abs)) {
    return { relPath, missing: true, violations: [] };
  }
  const raw = fs.readFileSync(abs, 'utf8');
  const visible = stripNonVisible(raw);
  const violations = [];
  for (const pattern of BANNED_PATTERNS) {
    const m = visible.match(pattern);
    if (m) violations.push({ pattern: pattern.toString(), match: m[0] });
  }
  for (const leak of findHrefLeaks(visible)) {
    violations.push({ pattern: `nav-link:${leak.pattern}`, match: leak.match });
  }
  for (const leak of findDomainSwitchViolations(visible)) {
    violations.push(leak);
  }
  for (const leak of findCtaViolations(raw)) {
    violations.push(leak);
  }
  return { relPath, missing: false, violations };
}

// Self-test: proves the gate is not vacuous. Runs the real pattern/href
// matchers against two in-memory fixtures (clean, and deliberately leaked)
// via a temp file under os.tmpdir() — never touches the real trade pages.
function selfTest() {
  const os = require('os');
  const cleanHtml = '<html><head><title>Plumbing Repair | AgentAngel.io</title></head>' +
    '<body><a href="index.html">Home</a><p>Nationwide commercial plumbing dispatch.</p></body></html>';
  const leakedHtml = '<html><head><title>Plumbing Repair | AgentAngel.io</title></head>' +
    '<body><a href="claims_auto_dashboard.html">Claims operations</a>' +
    '<p>We handle your FNOL and insurance claims intake.</p></body></html>';
  // Pass 5 fixture: a sister-domain brand-switcher link with NO disclosure
  // in its anchor text/title -- the visitor has no idea clicking it jumps
  // to a different product domain. Also carries no tel:/.btn CTA.
  const undisclosedSwitchHtml = '<html><head><title>HVAC | AgentAngel.io</title></head>' +
    '<body><p>Nationwide commercial HVAC dispatch.</p>' +
    '<a href="https://sovereign-dual-sites-v2.vercel.app">Switch site</a></body></html>';
  // Pass 5 fixture: the same sister-domain link, but disclosed (title says
  // where it goes), plus a .btn CTA -- must pass clean.
  const disclosedSwitchWithCtaHtml = '<html><head><title>HVAC | AgentAngel.io</title></head>' +
    '<body><p>Nationwide commercial HVAC dispatch.</p>' +
    '<a href="#beta-form" class="btn btn-sm">Request a callback</a>' +
    '<a href="https://sovereign-dual-sites-v2.vercel.app" title="Switch to our claims division">Switch site</a></body></html>';

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-surface-selftest-'));
  const cleanPath = path.join(tmpDir, 'clean.html');
  const leakedPath = path.join(tmpDir, 'leaked.html');
  const undisclosedSwitchPath = path.join(tmpDir, 'undisclosed_switch.html');
  const disclosedSwitchWithCtaPath = path.join(tmpDir, 'disclosed_switch_with_cta.html');
  fs.writeFileSync(cleanPath, cleanHtml, 'utf8');
  fs.writeFileSync(leakedPath, leakedHtml, 'utf8');
  fs.writeFileSync(undisclosedSwitchPath, undisclosedSwitchHtml, 'utf8');
  fs.writeFileSync(disclosedSwitchWithCtaPath, disclosedSwitchWithCtaHtml, 'utf8');

  const relClean = path.relative(APP_ROOT, cleanPath);
  const relLeaked = path.relative(APP_ROOT, leakedPath);
  const relUndisclosedSwitch = path.relative(APP_ROOT, undisclosedSwitchPath);
  const relDisclosedSwitchWithCta = path.relative(APP_ROOT, disclosedSwitchWithCtaPath);
  const cleanResult = auditPage(relClean);
  const leakedResult = auditPage(relLeaked);
  const undisclosedSwitchResult = auditPage(relUndisclosedSwitch);
  const disclosedSwitchWithCtaResult = auditPage(relDisclosedSwitchWithCta);

  fs.rmSync(tmpDir, { recursive: true, force: true });

  let ok = true;
  // The baseline "clean" fixture has no tel:/.btn CTA by design (it predates
  // the Pass 5 CTA check), so it is expected to carry exactly the Pass 5
  // missing-cta violation and nothing else.
  const cleanUnexpected = cleanResult.violations.filter((v) => v.pattern !== 'missing-cta');
  if (cleanUnexpected.length !== 0) {
    console.log(`[SELF-TEST FAIL] clean fixture flagged ${cleanUnexpected.length} unexpected false positive(s)`);
    ok = false;
  } else {
    console.log('[SELF-TEST PASS] clean fixture — 0 unexpected violations (no false positives)');
  }
  if (leakedResult.violations.length < 2) {
    console.log(`[SELF-TEST FAIL] leaked fixture only caught ${leakedResult.violations.length}/2 expected violations (phrase + href)`);
    ok = false;
  } else {
    console.log(`[SELF-TEST PASS] leaked fixture — caught ${leakedResult.violations.length} violation(s) (phrase + href leak both detected)`);
  }
  const hasUndisclosedSwitchViolation = undisclosedSwitchResult.violations.some((v) => v.pattern === 'undisclosed-domain-switch');
  const hasMissingCtaViolation = undisclosedSwitchResult.violations.some((v) => v.pattern === 'missing-cta');
  if (!hasUndisclosedSwitchViolation || !hasMissingCtaViolation) {
    console.log(`[SELF-TEST FAIL] undisclosed-switch fixture missing expected Pass 5 violation(s): domain-switch=${hasUndisclosedSwitchViolation} cta=${hasMissingCtaViolation}`);
    ok = false;
  } else {
    console.log('[SELF-TEST PASS] undisclosed-switch fixture — caught undisclosed domain switch + missing CTA (Pass 5)');
  }
  if (disclosedSwitchWithCtaResult.violations.length !== 0) {
    console.log(`[SELF-TEST FAIL] disclosed-switch-with-cta fixture flagged ${disclosedSwitchWithCtaResult.violations.length} false positive(s)`, JSON.stringify(disclosedSwitchWithCtaResult.violations));
    ok = false;
  } else {
    console.log('[SELF-TEST PASS] disclosed-switch-with-cta fixture — 0 violations (disclosed switch + CTA both satisfy Pass 5)');
  }
  console.log(ok ? 'SELF-TEST RESULT: PASS — gate correctly distinguishes clean vs leaked copy.'
                 : 'SELF-TEST RESULT: FAIL — gate is not reliably detecting leakage.');
  process.exit(ok ? 0 : 1);
}

function main() {
  if (process.argv.includes('--self-test')) {
    selfTest();
    return;
  }
  const results = TRADE_APEX_PAGES.map(auditPage);
  let exitCode = 0;
  console.log('BRAND-SURFACE-ISOLATION-CLAIMS-IO-01 audit — agentangel.io trade apex pages');
  console.log('='.repeat(78));
  for (const r of results) {
    if (r.missing) {
      console.log(`[SKIP]  ${r.relPath} (file not found)`);
      continue;
    }
    if (r.violations.length === 0) {
      console.log(`[PASS]  ${r.relPath} — 0 claims leakage`);
    } else {
      exitCode = 1;
      console.log(`[FAIL]  ${r.relPath} — ${r.violations.length} leak(s):`);
      for (const v of r.violations) {
        console.log(`        pattern ${v.pattern} matched "${v.match}"`);
      }
    }
  }
  console.log('='.repeat(78));
  console.log(exitCode === 0
    ? 'RESULT: PASS — 0 claims leakage on all trade apex pages.'
    : 'RESULT: FAIL — claims leakage found on trade apex page(s). See [FAIL] lines above.');
  process.exit(exitCode);
}

main();
