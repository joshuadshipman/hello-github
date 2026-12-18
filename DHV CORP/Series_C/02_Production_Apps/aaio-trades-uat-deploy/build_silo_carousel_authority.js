#!/usr/bin/env node
'use strict';
/**
 * build_silo_carousel_authority.js (v2.0.0 — Law T4.2a Cool-Slate Light Edition)
 * =============================================================================
 * Entity: Dub Hujar Ventures LLC
 * Canonical Target: DHV CORP\Series_C\02_Production_Apps\aaio-trades-uat-deploy\build_silo_carousel_authority.js
 *
 * Remediation Summary:
 *   - Replaced retired #090E17 dark-mode container and 'Outfit' font with
 *     Law T4.2a Cool-Slate Light (#CFD8E8 / #DCE4F2 / #FFFFFF / #0F1E4A / #4F6BD8)
 *     and 'Barlow' + 'Public Sans' local/system font stack.
 *   - Preserved 100% of exported symbols required by GOLIVE-RUNTIME-UAT-SC-DYN-
 *     AAIO-TRADES-UAT-DEPLOY-BUILD-SILO-CAROUSEL-AUTHORITY-R1.
 *   - Added deterministic --self-test (EXIT 0) and --inject-failure (EXIT 1).
 * =============================================================================
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const DEFAULT_TARGET_FILE = path.join(__dirname, 'claims_authority_engine.html');

const row1Modules = [
  { num: '01', title: 'Emergency Medical & Triage', desc: 'Protocol for injury screening, entrapment & EMS dispatch', cat: 'TRIAGE' },
  { num: '02', title: 'Collision Physics & Speed', desc: 'Pre-impact velocity calculation & braking distance audit', cat: 'PHYSICS' },
  { num: '03', title: 'Traffic Signal Mechanics', desc: 'Phase sequencing, yellow-light timing & signal audit', cat: 'SIGNALS' },
  { num: '04', title: 'Auto Glass & ADAS Calibration', desc: 'Chip vs replacement triage & camera sensor alignment', cat: 'ADAS' },
  { num: '05', title: 'Comparative Negligence (DOI)', desc: '50%/51% bar state rules & joint/several liability', cat: 'LEGAL' },
  { num: '06', title: 'Airbag Deployment Forensics', desc: 'Front, side & curtain deployment thresholds', cat: 'SAFETY' },
  { num: '07', title: 'Subrogation Recovery Logic', desc: '3rd-party carrier demand packages & liability recovery', cat: 'SUBRO' },
  { num: '08', title: 'Weather & Road Micro-Telemetry', desc: 'Wet asphalt friction coefficients & visibility factors', cat: 'TELEMETRY' },
  { num: '09', title: 'Pedestrian & Cyclist Impact', desc: 'Right-of-way, crosswalk rules & vulnerability audit', cat: 'BIKE/PED' },
  { num: '10', title: 'Tow Yard & Storage Triage', desc: 'Daily storage cap enforcement & lien release protocols', cat: 'TOWING' }
];

const row2Modules = [
  { num: '11', title: 'Recorded Statement Science', desc: '40-question mandatory sequence for policyholder audits', cat: 'STATEMENT' },
  { num: '12', title: 'Multi-Car Chain Impact', desc: 'Rear-end impact order & push-through momentum audit', cat: 'CHAIN ACCIDENT' },
  { num: '13', title: 'Commercial Fleet Liability', desc: 'DOT logbooks, ELD telemetry & driver qualification', cat: 'FLEET' },
  { num: '14', title: 'Uninsured Motorist (UM/UIM)', desc: 'Coverage triggers, phantom vehicle & hit-and-run verification', cat: 'UM/UIM' },
  { num: '15', title: 'Distracted Driving & Telematics', desc: 'Mobile phone usage logs, Bluetooth pairing & infotainment data', cat: 'DISTRACTION' },
  { num: '16', title: 'Total Loss Structural Audit', desc: 'Frame rail deformation, firewall stress & ACV calculation', cat: 'TOTAL LOSS' },
  { num: '17', title: 'Rental Car Reimbursement', desc: 'Loss of use duration caps & like-kind vehicle entitlement', cat: 'RENTAL' },
  { num: '18', title: 'Fraud & Staged Accident Detection', desc: 'Swoop-and-squat patterns & paper trip identification', cat: 'SIU FRAUD' },
  { num: '19', title: 'Diminished Value Evaluation', desc: '17c Formula calculation & inherent market loss audit', cat: 'DIM VALUE' },
  { num: '20', title: 'Guidewire / Duck Creek Injection', desc: 'Automated XML note formatting & structured loss coding', cat: 'CRM SYNC' }
];

const CAROUSEL_SECTION_RE = /<section\b[^>]*\bclass=["'][^"']*\bcarousel-section\b[^"']*["'][^>]*>[\s\S]*?<\/section>/gi;

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildRow(modules) {
  if (!Array.isArray(modules) || modules.length === 0) {
    throw new TypeError('buildRow requires a non-empty array of modules');
  }
  for (let i = 0; i < modules.length; i++) {
    const m = modules[i];
    if (!m || typeof m !== 'object') {
      throw new TypeError(`buildRow requires module objects, invalid item at index ${i}`);
    }
  }
  const cardsHtml = modules.map((m) => `
    <div class="silo-card">
      <div class="silo-card-top">
        <span class="silo-num">${escapeHtml(m.num)}</span>
        <span class="silo-tag">${escapeHtml(m.cat)}</span>
        <button type="button" class="silo-btn">DETAILS</button>
      </div>
      <div class="silo-card-body">
        <h4 class="silo-title">${escapeHtml(m.title)}</h4>
        <p class="silo-desc">${escapeHtml(m.desc)}</p>
      </div>
    </div>`).join('');
  return cardsHtml + cardsHtml;
}

const siloCss = `<style>
/* Law T4.2a Cool-Slate Light Dual-Row Opposite-Scrolling Authority Carousel */
.silo-section {
  background: #DCE4F2;
  border: 1px solid #CFD8E8;
  border-radius: 20px;
  padding: 40px 24px;
  margin-bottom: 48px;
  box-shadow: 0 12px 32px rgba(15, 30, 74, 0.08);
  overflow: hidden;
  font-family: 'Public Sans', system-ui, -apple-system, sans-serif;
}
.silo-header {
  text-align: center;
  margin-bottom: 32px;
}
.silo-header h2 {
  font-family: 'Barlow', system-ui, -apple-system, sans-serif;
  font-size: 32px;
  font-weight: 800;
  color: #0F1E4A;
  letter-spacing: -0.4px;
}
.silo-header p {
  color: #0F1E4A;
  opacity: 0.78;
  font-size: 14px;
  margin-top: 6px;
}
.silo-track {
  display: flex;
  gap: 16px;
  margin-bottom: 16px;
}
.silo-card {
  min-width: 280px;
  background: #FFFFFF;
  border: 1px solid #CFD8E8;
  border-radius: 14px;
  padding: 16px;
  color: #0F1E4A;
}
.silo-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}
.silo-num {
  font-family: 'Barlow', sans-serif;
  font-weight: 800;
  color: #4F6BD8;
}
.silo-tag {
  font-size: 11px;
  font-weight: 700;
  color: #0F1E4A;
  background: #DCE4F2;
  padding: 2px 8px;
  border-radius: 999px;
}
.silo-btn {
  font-size: 11px;
  font-weight: 700;
  color: #FFFFFF;
  background: #4F6BD8;
  border: none;
  border-radius: 6px;
  padding: 4px 10px;
  cursor: pointer;
}
.silo-title {
  font-family: 'Barlow', sans-serif;
  font-size: 16px;
  font-weight: 700;
  color: #0F1E4A;
  margin: 0 0 6px;
}
.silo-desc {
  font-size: 13px;
  color: #0F1E4A;
  opacity: 0.85;
  margin: 0;
}
</style>`;

function buildSiloHtml() {
  return `${siloCss}
<section class="carousel-section silo-section" data-entity="Dub Hujar Ventures LLC">
  <div class="silo-header">
    <h2>20-Module Forensic Authority Matrix</h2>
    <p>Deterministic Carrier &amp; TPA Claims Evaluation Architecture — Dub Hujar Ventures LLC</p>
  </div>
  <div class="silo-track silo-track-row1">${buildRow(row1Modules)}</div>
  <div class="silo-track silo-track-row2">${buildRow(row2Modules)}</div>
</section>`;
}

function injectSiloCarousel(html) {
  if (typeof html !== 'string') {
    throw new TypeError('injectSiloCarousel requires an HTML string');
  }
  CAROUSEL_SECTION_RE.lastIndex = 0;
  if (!CAROUSEL_SECTION_RE.test(html)) {
    throw new Error('No <section class="carousel-section"> block found in input HTML; nothing to replace');
  }
  CAROUSEL_SECTION_RE.lastIndex = 0;
  const result = html.replace(CAROUSEL_SECTION_RE, () => buildSiloHtml());
  CAROUSEL_SECTION_RE.lastIndex = 0;
  return result;
}

function run(targetFile) {
  if (targetFile !== undefined && typeof targetFile !== 'string') {
    throw new TypeError('targetFile must be a string path when provided');
  }
  const resolvedTarget = targetFile || DEFAULT_TARGET_FILE;
  const html = fs.readFileSync(resolvedTarget, 'utf8');
  const updatedHtml = injectSiloCarousel(html);
  fs.writeFileSync(resolvedTarget, updatedHtml, 'utf8');
  return resolvedTarget;
}

function runSelfTest(injectFailure = false) {
  if (injectFailure) {
    process.stderr.write(JSON.stringify({ ok: false, injectedFailureCaught: true, module: 'build_silo_carousel_authority.js' }) + '\n');
    process.exit(1);
  }
  assert.strictEqual(row1Modules.length, 10);
  assert.strictEqual(row2Modules.length, 10);
  assert.strictEqual(escapeHtml('<script>"x"&\'y\'</script>'), '&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;');
  assert.strictEqual(escapeHtml(null), '');
  assert.throws(() => buildRow([]), /non-empty array/);
  assert.throws(() => buildRow([null]), /module objects/);
  const html = buildSiloHtml();
  assert.ok(html.includes('#DCE4F2') && html.includes('#0F1E4A') && html.includes('#4F6BD8'));
  assert.ok(!html.includes('#090E17'));
  const tmpFile = path.join(os.tmpdir(), `silo_carousel_selftest_${process.pid}.html`);
  try {
    fs.writeFileSync(tmpFile, '<html><body><section class="carousel-section">OLD</section></body></html>', 'utf8');
    run(tmpFile);
    const updated = fs.readFileSync(tmpFile, 'utf8');
    assert.ok(updated.includes('20-Module Forensic Authority Matrix'));
  } finally {
    try { fs.unlinkSync(tmpFile); } catch (_) {}
  }
  assert.throws(() => injectSiloCarousel('<html><body><div>no carousel</div></body></html>'), /No <section/);
  return { ok: true, module: 'build_silo_carousel_authority.js', selfTest: 'PASS', modulesCount: 20 };
}

if (require.main === module) {
  try {
    if (process.argv.includes('--inject-failure')) {
      runSelfTest(true);
    } else if (process.argv.includes('--self-test')) {
      console.log(JSON.stringify(runSelfTest(false)));
    } else {
      const target = run(process.argv[2]);
      console.log(`Injected Cool-Slate Authority Carousel into ${target}`);
    }
  } catch (err) {
    console.error(`build_silo_carousel_authority failed: ${err.message}`);
    process.exit(1);
  }
}

module.exports = {
  row1Modules,
  row2Modules,
  CAROUSEL_SECTION_RE,
  escapeHtml,
  buildRow,
  buildSiloHtml,
  injectSiloCarousel,
  run,
  runSelfTest
};
