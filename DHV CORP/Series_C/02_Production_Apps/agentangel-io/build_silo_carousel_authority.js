const fs = require('fs');
const path = require('path');

const DEFAULT_TARGET_FILE = path.join(__dirname, 'claims_authority_engine.html');

// Define 20 Forensic Modules for the dual-scrolling carousel
const row1Modules = [
  { num: "01", title: "Emergency Medical & Triage", desc: "Protocol for injury screening, entrapment & EMS dispatch", cat: "TRIAGE" },
  { num: "02", title: "Collision Physics & Speed", desc: "Pre-impact velocity calculation & braking distance audit", cat: "PHYSICS" },
  { num: "03", title: "Traffic Signal Mechanics", desc: "Phase sequencing, yellow-light timing & signal audit", cat: "SIGNALS" },
  { num: "04", title: "Auto Glass & ADAS Calibration", desc: "Chip vs replacement triage & camera sensor alignment", cat: "ADAS" },
  { num: "05", title: "Comparative Negligence (DOI)", desc: "50%/51% bar state rules & joint/several liability", cat: "LEGAL" },
  { num: "06", title: "Airbag Deployment Forensics", desc: "Front, side & curtain deployment thresholds", cat: "SAFETY" },
  { num: "07", title: "Subrogation Recovery Logic", desc: "3rd-party carrier demand packages & liability recovery", cat: "SUBRO" },
  { num: "08", title: "Weather & Road Micro-Telemetry", desc: "Wet asphalt friction coefficients & visibility factors", cat: "TELEMETRY" },
  { num: "09", title: "Pedestrian & Cyclist Impact", desc: "Right-of-way, crosswalk rules & vulnerability audit", cat: "BIKE/PED" },
  { num: "10", title: "Tow Yard & Storage Triage", desc: "Daily storage cap enforcement & lien release protocols", cat: "TOWING" }
];

const row2Modules = [
  { num: "11", title: "Recorded Statement Science", desc: "40-question mandatory sequence for policyholder audits", cat: "STATEMENT" },
  { num: "12", title: "Multi-Car Chain Impact", desc: "Rear-end impact order & push-through momentum audit", cat: "CHAIN ACCIDENT" },
  { num: "13", title: "Commercial Fleet Liability", desc: "DOT logbooks, ELD telemetry & driver qualification", cat: "FLEET" },
  { num: "14", title: "Uninsured Motorist (UM/UIM)", desc: "Coverage triggers, phantom vehicle & hit-and-run verification", cat: "UM/UIM" },
  { num: "15", title: "Distracted Driving & Telematics", desc: "Mobile phone usage logs, Bluetooth pairing & infotainment data", cat: "DISTRACTION" },
  { num: "16", title: "Total Loss Structural Audit", desc: "Frame rail deformation, firewall stress & ACV calculation", cat: "TOTAL LOSS" },
  { num: "17", title: "Rental Car Reimbursement", desc: "Loss of use duration caps & like-kind vehicle entitlement", cat: "RENTAL" },
  { num: "18", title: "Fraud & Staged Accident Detection", desc: "Swoop-and-squat patterns & paper trip identification", cat: "SIU FRAUD" },
  { num: "19", title: "Diminished Value Evaluation", desc: "17c Formula calculation & inherent market loss audit", cat: "DIM VALUE" },
  { num: "20", title: "Guidewire / Duck Creek Injection", desc: "Automated XML note formatting & structured loss coding", cat: "CRM SYNC" }
];

const CAROUSEL_SECTION_RE = /<section\b[^>]*\bclass=["'][^"']*\bcarousel-section\b[^"']*["'][^>]*>[\s\S]*?<\/section>/gi;

function escapeHtml(value) {
  if (value === null || value === undefined) {
    return '';
  }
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
  const cardsHtml = modules.map(m => `
    <div class="silo-card">
      <div class="silo-card-top">
        <span class="silo-num">${escapeHtml(m.num)}</span>
        <span class="silo-tag">${escapeHtml(m.cat)}</span>
        <button class="silo-btn">DETAILS</button>
      </div>
      <div class="silo-card-body">
        <h4 class="silo-title">${escapeHtml(m.title)}</h4>
        <p class="silo-desc">${escapeHtml(m.desc)}</p>
      </div>
    </div>
  `).join('');
  // Repeat twice for seamless infinite marquee scroll
  return cardsHtml + cardsHtml;
}

const siloCss = `
<style>
/* Silo Dallas Dual-Row Opposite-Scrolling Carousel */
.silo-section {
  background: #090E17;
  border: 1px solid #1E293B;
  border-radius: 20px;
  padding: 40px 24px;
  margin-bottom: 48px;
  box-shadow: 0 20px 50px rgba(0,0,0,0.6);
  overflow: hidden;
}

.silo-header {
  text-align: center;
  margin-bottom: 32px;
}
.silo-header h2 {
  font-family: 'Outfit', sans-serif;
  font-size: 32px;
  font-weight: 900;
  color: #FFFFFF;
  letter-spacing: -0.5px;
}
.silo-header p {
  color: #94A3B8;
  font-size: 14px;
  margin-top: 6px;
}

.silo-marquee-wrap {
  display: flex;
  flex-direction: column;
  gap: 20px;
  overflow: hidden;
  position: relative;
}
.silo-marquee-wrap::before, .silo-marquee-wrap::after {
  content: '';
  position: absolute;
  top: 0; bottom: 0; width: 80px;
  z-index: 10;
  pointer-events: none;
}
.silo-marquee-wrap::before { left: 0; background: linear-gradient(90deg, #090E17 0%, transparent 100%); }
.silo-marquee-wrap::after { right: 0; background: linear-gradient(-90deg, #090E17 0%, transparent 100%); }

.silo-row {
  display: flex;
  gap: 20px;
  width: max-content;
}
.silo-row-left {
  animation: scrollLeft 35s linear infinite;
}
.silo-row-right {
  animation: scrollRight 35s linear infinite;
}
.silo-row:hover {
  animation-play-state: paused;
}

@keyframes scrollLeft {
  0% { transform: translateX(0); }
  100% { transform: translateX(-50%); }
}
@keyframes scrollRight {
  0% { transform: translateX(-50%); }
  100% { transform: translateX(0); }
}

.silo-card {
  width: 320px;
  background: #0F172A;
  border: 1px solid #334155;
  border-radius: 14px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  transition: all 0.3s ease;
  position: relative;
}
.silo-card:hover {
  border-color: #3B82F6;
  box-shadow: 0 0 20px rgba(59, 130, 246, 0.4);
  transform: translateY(-4px);
}

.silo-card-top {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
}
.silo-num {
  font-family: 'Outfit', sans-serif;
  font-size: 20px;
  font-weight: 900;
  color: #10B981;
}
.silo-tag {
  background: rgba(16, 185, 129, 0.15);
  color: #34D399;
  border: 1px solid rgba(16, 185, 129, 0.3);
  font-size: 10px;
  font-weight: 800;
  padding: 2px 8px;
  border-radius: 12px;
  text-transform: uppercase;
}
.silo-btn {
  margin-left: auto;
  background: #1E293B;
  border: 1px solid #475569;
  color: #84CC16;
  font-size: 11px;
  font-weight: 800;
  padding: 4px 12px;
  border-radius: 8px;
  cursor: pointer;
  letter-spacing: 0.5px;
  transition: all 0.2s;
}
.silo-btn:hover {
  background: #84CC16;
  color: #0F172A;
}

.silo-card-body {
  margin-top: 8px;
}
.silo-title {
  font-family: 'Outfit', sans-serif;
  font-size: 16px;
  font-weight: 800;
  color: #FFFFFF;
  margin-bottom: 6px;
  line-height: 1.3;
}
.silo-desc {
  font-size: 12px;
  color: #94A3B8;
  line-height: 1.5;
}
</style>
`;

function buildSiloHtml() {
  return `
${siloCss}
<section class="silo-section">
  <div class="silo-header">
    <h2>TOP 20 FORENSIC MODULES</h2>
    <p>Interactive Dual-Direction Rolling Authority Modules (Opposite Scroll)</p>
  </div>
  <div class="silo-marquee-wrap">
    <!-- Row 1: Left Scroll -->
    <div class="silo-row silo-row-left">
      ${buildRow(row1Modules)}
    </div>
    <!-- Row 2: Right Scroll -->
    <div class="silo-row silo-row-right">
      ${buildRow(row2Modules)}
    </div>
  </div>
</section>
`;
}

// Replaces the <section class="carousel-section">...</section> block in `html`
// with the Silo Dallas carousel markup. Throws if no such section is found,
// rather than silently writing the file back unchanged.
function injectSiloCarousel(html) {
  if (typeof html !== 'string') {
    throw new TypeError('injectSiloCarousel requires an HTML string');
  }
  CAROUSEL_SECTION_RE.lastIndex = 0;
  if (!CAROUSEL_SECTION_RE.test(html)) {
    throw new Error('No <section class="carousel-section"> block found in input HTML; nothing to replace');
  }
  CAROUSEL_SECTION_RE.lastIndex = 0;
  // Use replacer function to avoid interpreting $ in replacement content
  const result = html.replace(CAROUSEL_SECTION_RE, () => buildSiloHtml());
  CAROUSEL_SECTION_RE.lastIndex = 0;
  return result;
}

function run(targetFile) {
  if (targetFile !== undefined && typeof targetFile !== 'string') {
    throw new TypeError('targetFile must be a string path when provided');
  }
  const resolvedTarget = targetFile || DEFAULT_TARGET_FILE;
  let html;
  try {
    html = fs.readFileSync(resolvedTarget, 'utf8');
  } catch (err) {
    throw new Error(`Failed to read target file "${resolvedTarget}": ${err.message}`);
  }

  const updatedHtml = injectSiloCarousel(html);

  try {
    fs.writeFileSync(resolvedTarget, updatedHtml, 'utf8');
  } catch (err) {
    throw new Error(`Failed to write target file "${resolvedTarget}": ${err.message}`);
  }
  return resolvedTarget;
}

if (require.main === module) {
  try {
    const target = run(process.argv[2]);
    console.log(`Successfully injected Silo Dallas Dual-Row Opposite-Scrolling Carousel into ${target}!`);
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
  run
};
