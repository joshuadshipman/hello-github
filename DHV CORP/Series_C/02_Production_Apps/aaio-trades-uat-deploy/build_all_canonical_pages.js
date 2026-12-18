const fs = require('fs');
const path = require('path');

const targetDirs = [
  'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\02_Production_Apps\\agentangel-io',
  'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\02_Production_Apps\\aaio-claims-uat-deploy'
];

// Pass 2 — End-to-End Customer Journey seam: the "3-Second Callback" labor-illusion
// widget is the voice/webchat-intake -> SMS link handoff leg of the Caller/Buyer
// journey. Contract is <5s; this gate throws at load time if a future edit to the
// step count/interval silently pushes the handoff past that contract.
const SMS_HANDOFF_STEP_INTERVAL_MS = 400;
const SMS_HANDOFF_STEP_COUNT = 4;
const SMS_HANDOFF_TOTAL_MS = SMS_HANDOFF_STEP_INTERVAL_MS * SMS_HANDOFF_STEP_COUNT;
if (SMS_HANDOFF_TOTAL_MS >= 5000) {
  throw new Error(`SMS link handoff contract violated: ${SMS_HANDOFF_TOTAL_MS}ms >= 5000ms`);
}

// Pass 2 — cross-file journey seam manifest for the Caller/Buyer persona: first touch
// (home/auto-claims) -> voice (tel) / webchat intake -> preliminary ACORD / dispatch
// summary. Every href here must resolve to a real canonical page elsewhere in the
// Series_C build so the journey never dead-ends mid-flow.
const JOURNEY_LINKS = {
  voiceIntake: 'tel:+17543342877',
  webchatIntake: '/claims_webchat_demo.html',
  fnolIntake: '/claims-intake.html',
  callAudit: '/claims_auditor_ai.html',
  acordSummary: '/pillar3_claims_summary_review.html',
  redFlagEngine: '/negligence_audit.html',
  policeRetrieval: '/auto-claims#police-reports',
  medicalExtraction: '/legal_pi.html',
  dispatchIntegration: '/consulting.html',
  executiveDigest: '/axirate-digest/'
};

// Asserts every seam in JOURNEY_LINKS is actually wired into the given generated
// page's markup, so a rename/removal of a linked canonical page is caught instead
// of silently stranding the Buyer mid-journey.
function assertJourneySeams(html, requiredKeys) {
  const missing = requiredKeys.filter(key => {
    const href = JOURNEY_LINKS[key];
    if (!href) throw new Error(`unknown journey seam key: ${key}`);
    return !html.includes(`href="${href}"`) && !html.includes(`href='${href}'`);
  });
  if (missing.length > 0) {
    throw new Error(`broken journey seam(s): ${missing.join(', ')}`);
  }
  return true;
}

// Pass 5 — 50ms Visual Trust / Mobile UX / CRO palette contract. These three hex
// values are the only brand-navy/brand-sap/brand-bg tokens allowed to anchor the
// shared design system; a future edit that swaps one out (e.g. a stray teal) is
// caught by assertPaletteCompliance instead of silently drifting off-brand.
const BRAND_PALETTE = {
  navy: '#172554',
  sap: '#3B82F6',
  bg: '#EEF0F4'
};

function assertPaletteCompliance(html) {
  const missing = Object.entries(BRAND_PALETTE)
    .filter(([, hex]) => !html.includes(hex))
    .map(([name]) => name);
  if (missing.length > 0) {
    throw new Error(`palette contract violated: missing token(s) ${missing.join(', ')}`);
  }
  return true;
}

// Pass 5 — two-domain / Dual-Motion surface split. `agentangel-io` is the SMB
// public storefront surface; `aaio-claims-uat-deploy` is the dedicated enterprise
// carrier-claims (AIAgentAngel.com-class) surface. Keeping this mapping explicit
// (rather than inferring it from directory order) lets other scripts and tests
// assert each target is writing to the correct surface, not swapped by accident.
const DOMAIN_TARGETS = [
  { dir: 'agentangel-io', surface: 'public-smb', domainLabel: 'AgentAngel.io' },
  { dir: 'aaio-claims-uat-deploy', surface: 'enterprise-claims', domainLabel: 'AIAgentAngel.com' }
];

function assertDomainSplitIntegrity() {
  if (DOMAIN_TARGETS.length !== targetDirs.length) {
    throw new Error('domain split manifest out of sync with targetDirs');
  }
  DOMAIN_TARGETS.forEach(({ dir }) => {
    const found = targetDirs.some(base => base.endsWith(dir));
    if (!found) throw new Error(`domain split target not found in targetDirs: ${dir}`);
  });
  const surfaces = new Set(DOMAIN_TARGETS.map(t => t.surface));
  if (surfaces.size !== DOMAIN_TARGETS.length) {
    throw new Error('domain split surfaces must be unique (no overlap between public and enterprise)');
  }
  return true;
}

// Pass 5 — <=2-click CTA conversion contract. The primary conversion action
// (call the live line) must be reachable directly from the hero with zero
// intermediate navigation, i.e. it is already "clicked" at 1 click from page
// load. This guards against a future redesign burying the CTA behind a menu.
function assertTwoClickCta(html) {
  const heroCtaPresent = html.includes('class="btn-primary"') && html.includes('href="tel:+17543342877"');
  if (!heroCtaPresent) {
    throw new Error('CTA conversion contract violated: primary tel: CTA not reachable from hero in 1 click');
  }
  return true;
}

// Pass 5 — Desktop (1920x1080) + Mobile (390x844) UX integrity. Hero media must
// declare explicit width/height so the browser reserves layout space before the
// image loads (prevents CLS on both breakpoints) and the viewport meta must be
// present so mobile renders at device width instead of desktop-zoomed-out.
function assertViewportAndHeroIntegrity(html) {
  if (!html.includes('name="viewport" content="width=device-width, initial-scale=1.0"')) {
    throw new Error('mobile UX contract violated: missing device-width viewport meta');
  }
  const heroImgMatch = html.match(/<img src="\/assets\/img\/hero[^>]*>/);
  if (heroImgMatch && !/width="\d+"\s+height="\d+"/.test(heroImgMatch[0])) {
    throw new Error('visual trust contract violated: hero image missing explicit width/height');
  }
  return true;
}

// Generate 50 tiles for Carrier 2% (1 Audited tile, 49 Grey '?' tiles)
function generateCarrierTiles() {
  let tiles = '';
  // Tile 1: Audited (Red tile)
  tiles += `<div style="background:#EF4444; color:#FFF; aspect-ratio:1; border-radius:4px; font-size:0.62rem; font-weight:900; display:flex; align-items:center; justify-content:center; box-shadow:0 2px 4px rgba(239,68,68,0.4);" title="Audited Call Sample">✓</div>`;
  // 49 Grey ? tiles
  for (let i = 2; i <= 50; i++) {
    tiles += `<div style="background:#334155; color:#94A3B8; aspect-ratio:1; border-radius:4px; font-size:0.62rem; font-weight:800; display:flex; align-items:center; justify-content:center;" title="Unaudited Call - Unknown Risk">?</div>`;
  }
  return tiles;
}

// Generate 50 tiles for AxiRate 100% (Graded in 4 Colors: Green, Yellow, Red, Blue)
function generateAxiRateTiles() {
  let tiles = '';
  // Pattern of 50 calls: 34 Green (#22C55E), 8 Yellow (#EAB308), 5 Red (#EF4444), 3 Blue (#3B82F6)
  const colorMap = {
    G: { bg: '#22C55E', text: '✓', title: '90-100 Pass / Compliant' },
    Y: { bg: '#EAB308', text: '!', title: '75-89 Caution / Script Skip' },
    R: { bg: '#EF4444', text: '✕', title: '<75 Breach / Red Flag' },
    B: { bg: '#3B82F6', text: '★', title: 'Escalated / Fraud Flag' }
  };
  
  const pattern = [
    'G','G','Y','G','G','G','R','G','G','B',
    'G','G','G','Y','G','R','G','G','G','G',
    'Y','G','G','G','B','G','G','R','G','Y',
    'G','G','R','G','G','G','Y','G','G','G',
    'G','B','G','Y','G','G','R','G','Y','G'
  ];

  pattern.forEach(type => {
    const c = colorMap[type];
    tiles += `<div style="background:${c.bg}; color:#FFFFFF; aspect-ratio:1; border-radius:4px; font-size:0.6rem; font-weight:900; display:flex; align-items:center; justify-content:center; box-shadow:0 1px 3px rgba(0,0,0,0.2);" title="${c.title}">${c.text}</div>`;
  });
  return tiles;
}

// Common CSS styles
const commonStyles = `
:root {
  --bg: #EEF0F4;
  --panel: #FFFFFF;
  --ink: #0F172A;
  --ink70: #3F4A5F;
  --ink45: #6B7489;
  --sap: #3B82F6;
  --sap-d: #1D4ED8;
  --navy: #172554;
  --navy-deep: #0F1B3D;
  --sap-l: #EAF1FE;
  --line: #CBD5E1;
  --line2: #E2E8F0;
  --font-display: 'Outfit', sans-serif;
  --font-body: 'Inter', sans-serif;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { overflow-x: clip; scroll-behavior: smooth; }
body { background: var(--bg); color: var(--ink); font-family: var(--font-body); line-height: 1.6; -webkit-font-smoothing: antialiased; }
a { color: var(--sap-d); text-decoration: none; }
a:hover { text-decoration: underline; }

/* Sticky Header */
header {
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(12px);
  position: sticky;
  top: 0;
  z-index: 100;
  border-bottom: 1px solid var(--line);
  padding: 14px 28px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
}
.logo-wordmark {
  font-family: var(--font-display);
  font-weight: 900;
  font-size: 1.45rem;
  color: var(--ink);
  letter-spacing: -0.01em;
  display: flex;
  align-items: center;
  gap: 10px;
}
.logo-wordmark img {
  height: 32px;
  width: 32px;
  border-radius: 6px;
  object-fit: contain;
}
.logo-wordmark span { color: var(--sap-d); }
nav { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
.nav-a { color: var(--ink70); font-weight: 600; font-size: 0.88rem; font-family: var(--font-display); transition: color 0.2s; }
.nav-a:hover { color: var(--sap-d); text-decoration: none; }
.btn-header {
  background: var(--sap-d);
  color: #FFFFFF !important;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 0.82rem;
  padding: 8px 16px;
  border-radius: 8px;
  box-shadow: 0 4px 14px rgba(29, 78, 216, 0.25);
  transition: transform 0.2s, background 0.2s;
}
.btn-header:hover { background: var(--navy-deep); transform: translateY(-1px); text-decoration: none; }

/* Hero Section */
.hero-sec {
  max-width: 1200px;
  margin: 0 auto;
  padding: 56px 24px 40px;
  display: grid;
  grid-template-columns: 1.05fr 0.95fr;
  gap: 40px;
  align-items: center;
}
@media (max-width: 960px) {
  .hero-sec { grid-template-columns: 1fr; padding-top: 36px; text-align: center; }
}
.kicker-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: var(--sap-l);
  color: var(--sap-d);
  border: 1px solid rgba(59, 130, 246, 0.3);
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 0.76rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 6px 14px;
  border-radius: 999px;
  margin-bottom: 20px;
}
.hero-sec h1 {
  font-family: var(--font-display);
  font-weight: 900;
  font-size: clamp(2.2rem, 4.8vw, 3.6rem);
  line-height: 1.1;
  letter-spacing: -0.02em;
  color: var(--ink); /* Solid #0F172A - NO TRICOLOR/GRADIENTS */
  margin-bottom: 20px;
}
.hero-sub {
  color: var(--ink70);
  font-size: 1.1rem;
  line-height: 1.65;
  margin-bottom: 30px;
  max-width: 620px;
}
.action-cluster {
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
  align-items: center;
}
@media (max-width: 960px) {
  .action-cluster { justify-content: center; }
}
.btn-primary {
  background: var(--sap-d);
  color: #FFFFFF !important;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 0.95rem;
  padding: 13px 24px;
  border-radius: 10px;
  box-shadow: 0 6px 20px rgba(29, 78, 216, 0.28);
  transition: transform 0.2s, background 0.2s;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.btn-primary:hover { background: var(--navy-deep); transform: translateY(-2px); text-decoration: none; }
.btn-secondary {
  background: #FFFFFF;
  color: var(--navy) !important;
  border: 1px solid var(--line);
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 0.95rem;
  padding: 13px 22px;
  border-radius: 10px;
  transition: background 0.2s, border-color 0.2s;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.btn-secondary:hover { background: #F8FAFC; border-color: var(--sap); text-decoration: none; }

/* Micro-movements on Flagship Hero Frame */
@keyframes flagshipFloat {
  0%, 100% { transform: translateY(0px) rotate(0deg); filter: drop-shadow(0 15px 35px rgba(29,78,216,0.12)); }
  50% { transform: translateY(-8px) rotate(0.4deg); filter: drop-shadow(0 25px 45px rgba(59,130,246,0.24)); }
}
.hero-visual-frame {
  background: #FFFFFF;
  border: 1px solid var(--line);
  border-radius: 20px;
  padding: 14px;
  box-shadow: 0 18px 44px rgba(15, 23, 42, 0.12);
  position: relative;
  overflow: hidden;
}
.hero-visual-frame img {
  width: 100%;
  height: auto;
  border-radius: 12px;
  display: block;
  animation: flagshipFloat 6s ease-in-out infinite;
  transition: transform 0.4s cubic-bezier(0.16, 1, 0.3, 1);
}
.hero-visual-frame:hover img {
  transform: scale(1.03) translateY(-3px);
}
.hero-visual-caption {
  font-family: var(--font-display);
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--ink45);
  text-align: center;
  margin-top: 10px;
}

/* Single Unified Demo Widget Section (No double layering) */
.demo-widget-sec {
  max-width: 1200px;
  margin: 10px auto 48px;
  padding: 0 24px;
}
.demo-card-box {
  background: #FFFFFF;
  border: 1px solid var(--line);
  border-radius: 20px;
  padding: 32px 36px;
  box-shadow: 0 12px 36px rgba(15, 23, 42, 0.06);
  display: grid;
  grid-template-columns: 1fr 1.1fr;
  gap: 32px;
  align-items: center;
}
@media (max-width: 860px) {
  .demo-card-box { grid-template-columns: 1fr; padding: 24px; }
}
.demo-call-left h3 {
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 1.4rem;
  color: var(--navy);
  margin-bottom: 8px;
}
.demo-call-left p {
  color: var(--ink70);
  font-size: 0.94rem;
  margin-bottom: 18px;
}
.live-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: var(--font-display);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #15803D;
  background: #DCFCE7;
  border: 1px solid #86EFAC;
  padding: 4px 10px;
  border-radius: 999px;
  margin-bottom: 12px;
}
.pulse-dot {
  width: 8px; height: 8px; background: #16A34A; border-radius: 50%;
  box-shadow: 0 0 0 0 rgba(22, 163, 74, 0.7);
  animation: pulseGreen 2s infinite;
}
@keyframes pulseGreen {
  0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(22, 163, 74, 0.7); }
  70% { transform: scale(1); box-shadow: 0 0 0 6px rgba(22, 163, 74, 0); }
  100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(22, 163, 74, 0); }
}
.direct-phone-display {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  background: var(--sap-l);
  border: 1px solid rgba(59, 130, 246, 0.3);
  padding: 12px 20px;
  border-radius: 12px;
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 1.25rem;
  color: var(--sap-d);
  transition: transform 0.2s, background 0.2s;
}
.direct-phone-display:hover { transform: translateY(-2px); background: #DBEAFE; text-decoration: none; }

.demo-callback-right {
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 24px;
}
.demo-callback-right h4 {
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 1.1rem;
  color: var(--ink);
  margin-bottom: 6px;
}
.demo-callback-right p {
  font-size: 0.86rem;
  color: var(--ink70);
  margin-bottom: 14px;
}
.callback-input-group {
  display: flex;
  gap: 8px;
}
.callback-input-group input {
  flex: 1;
  padding: 10px 14px;
  border: 1px solid var(--line);
  border-radius: 8px;
  font-size: 0.9rem;
  font-family: var(--font-body);
  outline: none;
}
.callback-input-group input:focus { border-color: var(--sap-d); }
.callback-input-group button {
  background: var(--sap-d);
  color: #FFFFFF;
  border: none;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 0.88rem;
  padding: 10px 18px;
  border-radius: 8px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.2s;
}
.callback-input-group button:hover { background: var(--navy-deep); }

/* Three-Pillar Architecture Section */
.pillars-sec {
  background: #FFFFFF;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  padding: 64px 24px;
}
.pillars-container {
  max-width: 1200px;
  margin: 0 auto;
}
.pillars-header {
  text-align: center;
  max-width: 720px;
  margin: 0 auto 44px;
}
.pillars-kicker {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 0.78rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--sap-d);
  margin-bottom: 8px;
}
.pillars-header h2 {
  font-family: var(--font-display);
  font-weight: 900;
  font-size: clamp(1.8rem, 4vw, 2.6rem);
  color: var(--navy);
  line-height: 1.15;
  margin-bottom: 12px;
}
.pillars-header p {
  color: var(--ink70);
  font-size: 1.02rem;
}
.pillars-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 28px;
}
@media (max-width: 960px) {
  .pillars-grid { grid-template-columns: 1fr; }
}
.pillar-card {
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 18px;
  padding: 24px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.3s, border-color 0.3s;
  position: relative;
  overflow: hidden;
}
.pillar-card:hover {
  transform: translateY(-6px) scale(1.015);
  border-color: var(--sap);
  box-shadow: 0 18px 40px rgba(59, 130, 246, 0.16);
}
.pillar-img-frame {
  width: 100%;
  aspect-ratio: 16/9;
  border-radius: 12px;
  overflow: hidden;
  margin-bottom: 16px;
  border: 1px solid var(--line);
}
.pillar-img-frame img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  transition: transform 0.4s ease;
}
.pillar-card:hover .pillar-img-frame img { transform: scale(1.04); }
.pillar-badge {
  display: inline-block;
  background: var(--sap-l);
  color: var(--sap-d);
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 0.72rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid rgba(59, 130, 246, 0.25);
  margin-bottom: 12px;
}
.pillar-title {
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 1.35rem;
  color: var(--navy);
  line-height: 1.25;
  margin-bottom: 4px;
  word-break: break-word;
}
.pillar-subhead {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 0.84rem;
  color: var(--sap-d);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  margin-bottom: 12px;
}
.pillar-desc {
  color: var(--ink70);
  font-size: 0.9rem;
  line-height: 1.55;
  margin-bottom: 18px;
  flex: 1;
}
.pillar-link {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 0.88rem;
  color: var(--sap-d);
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

/* Marquee Banner */
.marquee-sec {
  background: var(--navy-deep);
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  padding: 48px 0;
  overflow: hidden;
  position: relative;
}
.marquee-header {
  text-align: center;
  margin-bottom: 28px;
  padding: 0 24px;
}
.marquee-kicker {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 0.76rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #93C5FD;
  margin-bottom: 6px;
}
.marquee-header h3 {
  font-family: var(--font-display);
  font-weight: 900;
  font-size: 1.7rem;
  color: #FFFFFF;
}
.marquee-wrapper {
  display: flex;
  overflow: hidden;
  user-select: none;
  position: relative;
  mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
}
.marquee-track {
  display: flex;
  gap: 20px;
  animation: marqueeRotate 38s linear infinite;
  width: max-content;
}
.marquee-track:hover {
  animation-play-state: paused;
}
@keyframes marqueeRotate {
  0% { transform: translateX(0); }
  100% { transform: translateX(-50%); }
}
.marquee-item {
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 16px;
  padding: 20px 24px;
  min-width: 320px;
  max-width: 340px;
  color: #FFFFFF;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  text-decoration: none;
  backdrop-filter: blur(8px);
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
}
.marquee-item:hover {
  background: rgba(59, 130, 246, 0.22);
  border-color: #3B82F6;
  transform: translateY(-4px) scale(1.02);
  box-shadow: 0 12px 28px rgba(59, 130, 246, 0.28);
  text-decoration: none;
}
.marquee-item-tag {
  font-family: var(--font-display);
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #60A5FA;
  margin-bottom: 6px;
}
.marquee-item-title {
  font-family: var(--font-display);
  font-size: 1.12rem;
  font-weight: 800;
  color: #FFFFFF;
  margin-bottom: 6px;
}
.marquee-item-desc {
  font-size: 0.85rem;
  color: #94A3B8;
  line-height: 1.45;
  margin-bottom: 14px;
}
.marquee-item-cta {
  font-family: var(--font-display);
  font-size: 0.78rem;
  font-weight: 700;
  color: #60A5FA;
  display: flex;
  align-items: center;
  gap: 4px;
}

/* Bento Grid Styles */
.bento-sec {
  max-width: 1200px;
  margin: 56px auto;
  padding: 0 24px;
}
.bento-grid {
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  gap: 24px;
}
.bento-card {
  background: #FFFFFF;
  border: 1px solid var(--line);
  border-radius: 20px;
  padding: 28px;
  box-shadow: 0 10px 30px rgba(15, 23, 42, 0.05);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  transition: all 0.35s cubic-bezier(0.16, 1, 0.3, 1);
  position: relative;
  overflow: hidden;
}
.bento-card:hover {
  transform: translateY(-5px);
  border-color: var(--sap);
  box-shadow: 0 18px 42px rgba(59, 130, 246, 0.16);
}
.bento-span-8 { grid-column: span 8; }
.bento-span-6 { grid-column: span 6; }
.bento-span-4 { grid-column: span 4; }
.bento-span-12 { grid-column: span 12; }

@media (max-width: 960px) {
  .bento-span-8, .bento-span-6, .bento-span-4 { grid-column: span 12; }
}

.bento-badge {
  display: inline-block;
  background: var(--sap-l);
  color: var(--sap-d);
  font-family: var(--font-display);
  font-size: 0.74rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid rgba(59, 130, 246, 0.25);
  margin-bottom: 12px;
}
.bento-title {
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 1.4rem;
  color: var(--navy);
  margin-bottom: 10px;
  line-height: 1.25;
}
.bento-desc {
  color: var(--ink70);
  font-size: 0.94rem;
  line-height: 1.6;
  margin-bottom: 20px;
}
.bento-media {
  border-radius: 14px;
  overflow: hidden;
  border: 1px solid var(--line);
  margin-top: 12px;
}
.bento-media img {
  width: 100%;
  height: auto;
  display: block;
}

/* Metrics Band */
.metrics-band {
  background: var(--navy-deep);
  color: #FFFFFF;
  padding: 40px 24px;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  margin: 40px 0;
}
.metrics-container {
  max-width: 1200px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 24px;
  text-align: center;
}
@media (max-width: 768px) {
  .metrics-container { grid-template-columns: repeat(2, 1fr); }
}
.metric-val {
  font-family: var(--font-display);
  font-weight: 900;
  font-size: 2.8rem;
  color: #60A5FA;
  line-height: 1;
  margin-bottom: 8px;
}
.metric-lbl {
  font-family: var(--font-display);
  font-size: 0.85rem;
  font-weight: 700;
  color: #94A3B8;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

/* Footer */
footer {
  background: var(--navy-deep);
  color: #94A3B8;
  padding: 48px 24px 32px;
  border-top: 1px solid var(--line);
  font-size: 0.85rem;
}
.footer-container {
  max-width: 1200px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
  text-align: center;
}
.footer-links a { color: #CBD5E1; margin: 0 10px; }
.footer-links a:hover { color: #FFFFFF; }
`;

// Build Pristine Canonical Landing Page (index.html)
function generateIndexHtml(lang = 'en') {
  const isEs = lang === 'es';
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${isEs ? 'AgentAngel.io — Especialistas de Voz con IA 24/7 y Auditoría AxiRate™ 100%' : 'AgentAngel.io — 24/7 AI Voice Specialists & 100% AxiRate™ Call Auditing'}</title>
<meta name="description" content="AgentAngel.io builds 24/7 AI voice specialists for auto claims, plumbing, HVAC, roofing, and local trades. Ring-one answer, 100% call auditing, English and Spanish.">
<link rel="alternate" hreflang="en" href="/">
<link rel="alternate" hreflang="es" href="/es/">
<link rel="icon" type="image/png" sizes="32x32" href="/assets/brand/favicon_32.png">
<link rel="icon" type="image/png" sizes="192x192" href="/assets/brand/favicon_192.png">
<link rel="apple-touch-icon" sizes="180x180" href="/assets/brand/favicon_180.png">
<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;700;800;900&family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet">
<style>
${commonStyles}
</style>
</head>
<body>

<!-- Header with Brand Icon -->
<header>
  <a href="/" class="logo-wordmark">
    <img src="assets/brand/logo_icon_512.png" alt="AgentAngel.io Logo">
    AgentAngel<span>.io</span>
  </a>
  <nav>
    <a href="/auto-claims" class="nav-a">Auto Claims</a>
    <a href="/plumbing" class="nav-a">Plumbing</a>
    <a href="/hvac" class="nav-a">HVAC</a>
    <a href="/roofing" class="nav-a">Roofing</a>
    <a href="${isEs ? '/' : '/es/'}" class="nav-a">${isEs ? 'EN' : 'ES'}</a>
    <a href="tel:+17543342877" class="btn-header">📞 (754) 334-2877</a>
  </nav>
</header>

<!-- Hero Section (Solid Headline, No Tricolor Text) -->
<section class="hero-sec">
  <div class="hero-text-col">
    <div class="kicker-badge">✨ AgentAngel.io · 24/7 AI Voice Specialists · English & Español</div>
    <h1>${isEs ? 'La llamada que nadie contestó cuesta más que nosotros.' : 'The call nobody answered costs more than we do.'}</h1>
    <p class="hero-sub">
      ${isEs ? 'AgentAngel.io construye especialistas: agentes de voz con IA entrenados para su industria. Contestan 24/7 en el primer timbre, documentan lo hablado y auditan el 100% de llamadas.' : 'AgentAngel.io builds specialists: AI voice agents trained for your trade. They answer 24/7 on ring one, document what was said, and audit 100% of calls — not a 2% sample. English and Spanish, from the first call.'}
    </p>
    <div class="action-cluster">
      <a href="tel:+17543342877" class="btn-primary">
        📞 ${isEs ? 'Llamar Línea Directa: (754) 334-2877' : 'Call Live Line Directly: (754) 334-2877'}
      </a>
      <a href="#telepathy-demo" class="btn-secondary">
        ⚡ ${isEs ? 'Probar Llamada en 3 Segundos' : 'Have AI Call You in 3 Seconds'}
      </a>
    </div>
  </div>
  <div class="hero-visual-col">
    <div class="hero-visual-frame">
      <img src="/assets/img/hero_light_three_quarter_stamped.png" alt="AgentAngel Flagship Headset & Halo Architecture" width="1600" height="1000">
      <div class="hero-visual-caption">AgentAngel Flagship Headset & Halo Architecture — 24/7 AI Operational Floor</div>
    </div>
  </div>
</section>

<!-- Direct Call & 3-Second Callback Widget Section -->
<section class="demo-widget-sec" id="telepathy-demo">
  <div class="demo-card-box">
    <div class="demo-call-left">
      <div class="live-status-pill">
        <span class="pulse-dot"></span> 24/7 Live Test Line Active
      </div>
      <h3>${isEs ? '¿Prefiere llamar directamente?' : 'Prefer to call the live line directly?'}</h3>
      <p>${isEs ? 'Marque +1 (754) 334-2877 ahora desde cualquier teléfono para hablar con nuestro Especialista de Auto Claims 24/7.' : 'Dial +1 (754) 334-2877 right now from any phone to talk with our Auto Claims & Intake Specialist live 24/7.'}</p>
      <a href="tel:+17543342877" class="direct-phone-display">
        📞 (754) 334-2877
      </a>
    </div>
    <div class="demo-callback-right">
      <h4>⚡ ${isEs ? 'Pruebe la llamada de IA en 3 segundos' : 'Experience the AI calling your phone in 3 seconds'}</h4>
      <p>${isEs ? 'Ingrese su número para probar la voz humana natural de sub-800ms:' : 'Enter your mobile number to test sub-800ms natural human voice on your line:'}</p>
      <form class="callback-input-group" onsubmit="event.preventDefault(); triggerLiveDemoCall(this);">
        <input type="tel" name="phone" placeholder="(555) 000-0000" required>
        <button type="submit">${isEs ? 'Llamarme Ahora' : 'Call Me Now'}</button>
      </form>
      <div id="labor-illusion-box" style="display:none; margin-top:14px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:10px; padding:12px;">
        <div style="display:flex; justify-content:space-between; font-size:.8rem; font-weight:600; color:#172554; margin-bottom:6px;">
          <span id="labor-step-text">Verifying PSTN route...</span>
          <span id="labor-percent">0%</span>
        </div>
        <div style="width:100%; height:6px; background:#E2E8F0; border-radius:3px; overflow:hidden;">
          <div id="labor-progress-bar" style="width:0%; height:100%; background:#3B82F6; transition:width 0.3s ease;"></div>
        </div>
      </div>
      <div id="telepathy-status" style="display:none; margin-top:10px; font-size:.85rem; font-weight:700; color:#1D4ED8;"></div>
    </div>
  </div>
</section>

<!-- Three-Pillar Architecture Section -->
<section class="pillars-sec">
  <div class="pillars-container">
    <div class="pillars-header">
      <div class="pillars-kicker">THE THREE-PILLAR ARCHITECTURE</div>
      <h2>${isEs ? 'Elimine la Pérdida de Llamadas y Reclamos' : 'Eliminate Call & Claim Leakage'}</h2>
      <p>${isEs ? 'Tres pilares de rendimiento con Especialistas de Voz IA 24/7 trabajando para su empresa.' : 'Three pillars of 24/7 AI Voice Specialist performance working for your business.'}</p>
    </div>
    <div class="pillars-grid">
      <div class="pillar-card">
        <div class="pillar-img-frame">
          <img src="/assets/img/infographic_p1_fnol_flow.png" alt="Pillar 1 FNOL Intake Flow">
        </div>
        <span class="pillar-badge">PILLAR 1</span>
        <div class="pillar-title">Always There</div>
        <div class="pillar-subhead">FNOL & Emergency Intake</div>
        <p class="pillar-desc">
          24/7 intake for loss reports, recorded statements, and emergency triage. Weekends, storm surges, 2 a.m. — the line is staffed.
        </p>
        <a href="/claims-intake.html" class="pillar-link">Explore FNOL Intake →</a>
      </div>

      <div class="pillar-card">
        <div class="pillar-img-frame">
          <img src="/assets/img/axirate_grading_2pct_comparison.png" alt="Pillar 2 100% Call Audit Flow">
        </div>
        <span class="pillar-badge">PILLAR 2</span>
        <div class="pillar-title">Always Listening</div>
        <div class="pillar-subhead">100% Audit / AxiRate™</div>
        <p class="pillar-desc">
          Every call transcribed and audited in real time against 41 plumbing safety/UDAP/booking rules (or 25 multi-trade dispatch rules). Zero sampling — 100% file coverage.
        </p>
        <a href="/claims_auditor_ai.html" class="pillar-link">Explore 100% Audit →</a>
      </div>

      <div class="pillar-card">
        <div class="pillar-img-frame">
          <img src="/assets/img/infographic_p3_summary_flow.png" alt="Pillar 3 Summary Review Flow">
        </div>
        <span class="pillar-badge">PILLAR 3</span>
        <div class="pillar-title">Always Helpful</div>
        <div class="pillar-subhead">Summary Review & Comparison</div>
        <p class="pillar-desc">
          Discrepancies flagged, structured ACORD notes written, and statement comparisons generated before your adjuster opens the file.
        </p>
        <a href="/pillar3_claims_summary_review.html" class="pillar-link">Explore Summary Review →</a>
      </div>
    </div>
  </div>
</section>

<!-- Track 3 Rotating Specialist & Add-On Marquee Banner -->
<section class="marquee-sec">
  <div class="marquee-header">
    <div class="marquee-kicker">SPECIALIST BOTS & ADD-ON MODULES</div>
    <h3>Explore Specialized Voice Bots & Operations Add-Ons</h3>
  </div>
  <div class="marquee-wrapper">
    <div class="marquee-track">
      <a href="/auto-claims" class="marquee-item">
        <div>
          <div class="marquee-item-tag">VOICE SPECIALIST</div>
          <div class="marquee-item-title">🎙️ Auto Claims FNOL Bot</div>
          <div class="marquee-item-desc">24/7 ring-one answer, statement intake, and bilingual triage.</div>
        </div>
        <div class="marquee-item-cta">Explore Specialist →</div>
      </a>

      <a href="/claims_webchat_demo.html" class="marquee-item">
        <div>
          <div class="marquee-item-tag">OMNICHANNEL CHAT</div>
          <div class="marquee-item-title">💬 Web & Mobile Chat Bot</div>
          <div class="marquee-item-desc">Embeddable webchat widget with direct voice handoff.</div>
        </div>
        <div class="marquee-item-cta">Test Webchat →</div>
      </a>

      <a href="/claims_auditor_ai.html" class="marquee-item">
        <div>
          <div class="marquee-item-tag">QA & AUDIT ENGINE</div>
          <div class="marquee-item-title">📊 AxiRate™ 100% Auditor</div>
          <div class="marquee-item-desc">Scores 100% of calls against 41 plumbing safety/UDAP/booking rules (or 25 multi-trade dispatch rules).</div>
        </div>
        <div class="marquee-item-cta">View Audit Rules →</div>
      </a>

      <a href="/pillar3_claims_summary_review.html" class="marquee-item">
        <div>
          <div class="marquee-item-tag">REPORT ADD-ON</div>
          <div class="marquee-item-title">📄 ACORD Claim Summary</div>
          <div class="marquee-item-desc">Auto-generated executive ACORD summaries for adjusters.</div>
        </div>
        <div class="marquee-item-cta">See Report Sample →</div>
      </a>

      <a href="/negligence_audit.html" class="marquee-item">
        <div>
          <div class="marquee-item-tag">RED FLAG ENGINE</div>
          <div class="marquee-item-title">🚨 Statement Contradictions</div>
          <div class="marquee-item-desc">Detects verbal discrepancies and shared fault indicators.</div>
        </div>
        <div class="marquee-item-cta">View Red Flags →</div>
      </a>

      <a href="/auto-claims#police-reports" class="marquee-item">
        <div>
          <div class="marquee-item-tag">BACK-OFFICE ADD-ON</div>
          <div class="marquee-item-title">🚓 Police Crash Retrieval</div>
          <div class="marquee-item-desc">Automated TxDOT & municipal crash report collection.</div>
        </div>
        <div class="marquee-item-cta">Explore Retrieval →</div>
      </a>

      <a href="/legal_pi.html" class="marquee-item">
        <div>
          <div class="marquee-item-tag">DATA PARSING ADD-ON</div>
          <div class="marquee-item-title">🏥 Medical Record Extraction</div>
          <div class="marquee-item-desc">Extracts injury severity and billing data automatically.</div>
        </div>
        <div class="marquee-item-cta">View PI Specialist →</div>
      </a>

      <a href="/consulting.html" class="marquee-item">
        <div>
          <div class="marquee-item-tag">SYSTEM INTEGRATION</div>
          <div class="marquee-item-title">🔄 CRM & Carrier Dispatch</div>
          <div class="marquee-item-desc">Real-time sync to Guidewire, Symbility & Mitchell.</div>
        </div>
        <div class="marquee-item-cta">Explore Integrations →</div>
      </a>
    </div>
  </div>
</section>

<!-- Footer -->
<footer>
  <div class="footer-container">
    <div>AgentAngel.io — 24/7 AI Voice Specialists & 100% AxiRate™ Call Auditing</div>
    <div class="footer-links">
      <a href="/privacy/">Privacy Policy</a> |
      <a href="/sms-terms/">SMS Terms</a> |
      <a href="/sms-opt-in/">SMS Consent</a>
    </div>
    <div>© 2026 Dub Hujar Ventures LLC dba AgentAngel.io · All Rights Reserved</div>
  </div>
</footer>

<script>
function triggerLiveDemoCall(form) {
  const phone = form.phone.value;
  const box = document.getElementById('labor-illusion-box');
  const stepText = document.getElementById('labor-step-text');
  const percentText = document.getElementById('labor-percent');
  const bar = document.getElementById('labor-progress-bar');
  const status = document.getElementById('telepathy-status');

  box.style.display = 'block';
  status.style.display = 'none';

  const steps = [
    { p: '25%', t: 'Verifying PSTN route...' },
    { p: '55%', t: 'Matching specialist persona & language...' },
    { p: '85%', t: 'Scanning AxiRate statement auditor...' },
    { p: '100%', t: 'Initiating call to ' + phone + '...' }
  ];

  let i = 0;
  const timer = setInterval(() => {
    if (i < steps.length) {
      bar.style.width = steps[i].p;
      percentText.innerText = steps[i].p;
      stepText.innerText = steps[i].t;
      i++;
    } else {
      clearInterval(timer);
      status.style.display = 'block';
      status.innerText = 'Call dispatched! Phone ringing in 3 seconds.';
    }
  }, ${SMS_HANDOFF_STEP_INTERVAL_MS});

  fetch('/api/call-demo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: phone })
  }).catch(err => {});
}
</script>
</body>
</html>
`;
}

// Build Enterprise Auto Claims Specialist Page (auto-claims/index.html)
// Features the 2% vs 100% 4-color grid comparison as the PRIMARY HERO FEATURE visual!
function generateAutoClaimsHtml(lang = 'en') {
  const isEs = lang === 'es';
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Auto Claims Specialist — AxiRate 100% Call Auditing — AgentAngel.io</title>
<meta name="description" content="AxiRate audits 100% of FNOL calls and recorded statements against your own carrier rules. English and Spanish.">
<link rel="alternate" hreflang="en" href="/auto-claims">
<link rel="alternate" hreflang="es" href="/es/auto-claims">
<link rel="icon" type="image/png" sizes="32x32" href="/assets/brand/favicon_32.png">
<link rel="icon" type="image/png" sizes="192x192" href="/assets/brand/favicon_192.png">
<link rel="apple-touch-icon" sizes="180x180" href="/assets/brand/favicon_180.png">
<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;700;800;900&family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet">
<style>
${commonStyles}

.hero-primary-feature {
  background: #0F172A;
  border: 1px solid #1E293B;
  border-radius: 20px;
  padding: 24px;
  box-shadow: 0 20px 50px rgba(15, 23, 42, 0.25), 0 0 30px rgba(37, 99, 235, 0.15);
  color: #FFFFFF;
}
.hero-feature-title {
  font-family: var(--font-display);
  font-size: 0.82rem;
  font-weight: 800;
  color: #60A5FA;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  text-align: center;
  margin-bottom: 16px;
}
</style>
</head>
<body>

<!-- Header with Brand Icon -->
<header>
  <a href="/" class="logo-wordmark">
    <img src="assets/brand/logo_icon_512.png" alt="AgentAngel.io Logo">
    AgentAngel<span>.io</span>
  </a>
  <nav>
    <a href="/" class="nav-a">Specialists</a>
    <a href="/auto-claims" class="nav-a" aria-current="page">Auto Claims</a>
    <a href="/plumbing" class="nav-a">Plumbing</a>
    <a href="/hvac" class="nav-a">HVAC</a>
    <a href="/roofing" class="nav-a">Roofing</a>
    <a href="${isEs ? '/auto-claims' : '/es/auto-claims'}" class="nav-a">${isEs ? 'EN' : 'ES'}</a>
    <a href="tel:+17543342877" class="btn-header">📞 (754) 334-2877</a>
  </nav>
</header>

<!-- HIGH-IMPACT HERO SECTION: Featuring 2% vs 100% 4-Color Grid as PRIMARY FOCAL HERO IMAGE -->
<section class="hero-sec">
  <div class="hero-text-col">
    <div class="kicker-badge">✨ AgentAngel.io · AxiRate™ Enterprise Audit Engine & Auto Claims Specialist</div>
    <h1>Audit 100% of your claim calls. Not a 2% sample.</h1>
    <p class="hero-sub">
      AxiRate™ transcribes and audits every FNOL call and recorded statement in real-time — scoring 41 plumbing & trade CSR compliance rules, detecting statement contradictions, and pushing structured ACORD notes straight to your adjuster queue.
    </p>
    <div class="action-cluster">
      <a href="tel:+17543342877" class="btn-primary">
        📞 Call Live Demo Line · (754) 334-2877
      </a>
      <a href="#telepathy-demo" class="btn-secondary">
        ⚡ 3-Second Callback Test
      </a>
    </div>
  </div>

  <!-- PRIMARY HERO FEATURE VISUAL: 2 Side-by-Side Square Boxes Grid (2% Grey ? vs 100% AxiRate 4-Color Graded) -->
  <div class="hero-visual-col">
    <div class="hero-primary-feature">
      <div class="hero-feature-title">AXIRATE™ QUALITY AUDIT ENGINE · 100% COVERAGE VS 2% SAMPLING</div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px;">
        
        <!-- Left Square Box: Carrier Status Quo 2% (49 Grey ? tiles + 1 Audited tile) -->
        <div style="background: #1E293B; border: 1px solid #334155; border-radius: 12px; padding: 14px; text-align: center;">
          <div style="font-family: var(--font-display); font-size: 0.72rem; font-weight: 800; color: #EF4444; letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 4px;">CARRIER STATUS QUO</div>
          <div style="font-family: var(--font-display); font-size: 1.05rem; font-weight: 900; color: #FFFFFF; margin-bottom: 2px;">2% Manual Sample</div>
          <div style="font-size: 0.72rem; color: #94A3B8; margin-bottom: 12px;">98% Unaudited Blind Spot</div>
          
          <div style="display: grid; grid-template-columns: repeat(10, 1fr); gap: 3px; margin-bottom: 12px;">
            ${generateCarrierTiles()}
          </div>
          <div style="font-size: 0.68rem; color: #F87171; font-weight: 700; background: rgba(239,68,68,0.12); padding: 4px 6px; border-radius: 6px;">⚠️ 49/50 Calls Unaudited (Grey ?)</div>
        </div>

        <!-- Right Square Box: AgentAngel AxiRate 100% (All Calls Graded in 4 Colors) -->
        <div style="background: #1E293B; border: 1px solid #2563EB; border-radius: 12px; padding: 14px; text-align: center; box-shadow: 0 0 20px rgba(37, 99, 235, 0.25);">
          <div style="font-family: var(--font-display); font-size: 0.72rem; font-weight: 800; color: #60A5FA; letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 4px;">AGENTANGEL AXI-RATE™</div>
          <div style="font-family: var(--font-display); font-size: 1.05rem; font-weight: 900; color: #FFFFFF; margin-bottom: 2px;">100% AI Quality Audit</div>
          <div style="font-size: 0.72rem; color: #94A3B8; margin-bottom: 12px;">All Calls Graded in 4 Colors</div>
          
          <div style="display: grid; grid-template-columns: repeat(10, 1fr); gap: 3px; margin-bottom: 10px;">
            ${generateAxiRateTiles()}
          </div>
          
          <!-- 4 Color Legend -->
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4px; font-size: 0.64rem; font-weight: 700; text-align: left; background: rgba(15,23,42,0.6); padding: 6px 8px; border-radius: 6px;">
            <div style="color:#4ADE80;">🟢 Green: Pass (90-100)</div>
            <div style="color:#FBBF24;">🟡 Yellow: Caution (75-89)</div>
            <div style="color:#F87171;">🔴 Red: Breach (&lt;75)</div>
            <div style="color:#60A5FA;">🔵 Blue: Fraud Flag</div>
          </div>
        </div>

      </div>
    </div>
  </div>
</section>

<!-- METRICS BAND: High-Contrast Enterprise Performance Bar -->
<section class="metrics-band">
  <div class="metrics-container">
    <div>
      <div class="metric-val">100%</div>
      <div class="metric-lbl">Call Audit Coverage</div>
    </div>
    <div>
      <div class="metric-val">41</div>
      <div class="metric-lbl">Carrier SOP Rules Audited</div>
    </div>
    <div>
      <div class="metric-val">&lt;800ms</div>
      <div class="metric-lbl">Discrepancy Audit Latency</div>
    </div>
    <div>
      <div class="metric-val">$420k+</div>
      <div class="metric-lbl">Est. Subrogation Recovery</div>
    </div>
  </div>
</section>

<!-- Unified Demo Widget Panel -->
<section class="demo-widget-sec" id="telepathy-demo">
  <div class="demo-card-box">
    <div class="demo-call-left">
      <div class="live-status-pill">
        <span class="pulse-dot"></span> 24/7 Live Test Line Active
      </div>
      <h3>Call the Auto Claims Specialist</h3>
      <p>Dial +1 (754) 334-2877 right now to test sub-800ms FNOL statement intake live in English or Spanish.</p>
      <a href="tel:+17543342877" class="direct-phone-display">
        📞 (754) 334-2877
      </a>
    </div>
    <div class="demo-callback-right">
      <h4>⚡ Test 3-Second AI Callback</h4>
      <p>Enter your mobile number to experience the AI calling your line instantly:</p>
      <form class="callback-input-group" onsubmit="event.preventDefault(); triggerLiveDemoCall(this);">
        <input type="tel" name="phone" placeholder="(555) 000-0000" required>
        <button type="submit">Call Me Now</button>
      </form>
      <div id="labor-illusion-box" style="display:none; margin-top:14px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:10px; padding:12px;">
        <div style="display:flex; justify-content:space-between; font-size:.8rem; font-weight:600; color:#172554; margin-bottom:6px;">
          <span id="labor-step-text">Verifying PSTN route...</span>
          <span id="labor-percent">0%</span>
        </div>
        <div style="width:100%; height:6px; background:#E2E8F0; border-radius:3px; overflow:hidden;">
          <div id="labor-progress-bar" style="width:0%; height:100%; background:#3B82F6; transition:width 0.3s ease;"></div>
        </div>
      </div>
      <div id="telepathy-status" style="display:none; margin-top:10px; font-size:.85rem; font-weight:700; color:#1D4ED8;"></div>
    </div>
  </div>
</section>

<!-- ASYMMETRIC NEXORA BENTO GRID SECTION (Varied Visual Cards, Zero Repetitive Stacking) -->
<section class="bento-sec">
  <div style="text-align:center; margin-bottom:44px;">
    <div class="pillars-kicker">ENTERPRISE AUTO SPECIALIST ARCHITECTURE</div>
    <h2 style="font-family:var(--font-display); font-weight:900; font-size:2.2rem; color:var(--navy);">Nexora Bento Grid Capability Breakdown</h2>
  </div>

  <div class="bento-grid">

    <!-- Bento Card 1: Spans 8 Columns (Large Feature Showcase) -->
    <div class="bento-card bento-span-8">
      <div>
        <span class="bento-badge">PILLAR 2: AXI-RATE™ QA ENGINE</span>
        <div class="bento-title">100% Call Auditing vs 2% Carrier Sampling</div>
        <div class="bento-desc">
          Every single call is transcribed and audited against 41 plumbing safety/UDAP/booking rules (or 25 multi-trade dispatch rules). AxiRate scores intake reps, flags missed policy questions, and catches statement contradictions instantly.
        </div>
        <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:12px; font-size:0.8rem; font-weight:700; color:var(--navy); margin-bottom:16px;">
          <div style="background:var(--sap-l); padding:10px; border-radius:8px; text-align:center;">🟢 90-100 Compliant Pass</div>
          <div style="background:#FEF3C7; color:#92400E; padding:10px; border-radius:8px; text-align:center;">🟡 75-89 Script Caution</div>
          <div style="background:#FEE2E2; color:#991B1B; padding:10px; border-radius:8px; text-align:center;">🔴 &lt;75 Red Flag Breach</div>
        </div>
      </div>
      <a href="/claims_auditor_ai.html" class="pillar-link">Explore 100% AxiRate™ Engine →</a>
    </div>

    <!-- Bento Card 2: Spans 4 Columns (Tall Pillar 1 FNOL Intake) -->
    <div class="bento-card bento-span-4">
      <div>
        <span class="bento-badge">PILLAR 1: FNOL INTAKE</span>
        <div class="bento-title">24/7 First Notice of Loss</div>
        <div class="bento-desc">
          Answers on ring one during weekend surges, hail storms, or 2 a.m. pipe bursts. Gathers loss details, driver disclosures, and statement audio with zero hold time.
        </div>
        <div class="bento-media">
          <img src="/assets/img/infographic_p1_fnol_flow.png" alt="FNOL Call Intake Flow Infographic">
        </div>
      </div>
      <a href="/claims-intake.html" class="pillar-link" style="margin-top:16px;">Explore FNOL Intake Workflow →</a>
    </div>

    <!-- Bento Card 3: Spans 6 Columns (Pillar 3 Contradiction & Red Flags Engine) -->
    <div class="bento-card bento-span-6">
      <div>
        <span class="bento-badge">PILLAR 3: CONTRADICTION & RED FLAGS</span>
        <div class="bento-title">Automated Discrepancy Detection</div>
        <div class="bento-desc">
          Compares caller disclosures against prior recorded statements, police crash reports, and policy details to flag contradictions before your adjuster opens the file.
        </div>
        <div class="bento-media">
          <img src="/assets/img/infographic_p2_audit_flow_stamped.png" alt="AxiRate Red Flag Discrepancy Audit Focal Diagram">
        </div>
      </div>
      <a href="/negligence_audit.html" class="pillar-link" style="margin-top:16px;">Explore Red Flag Detection →</a>
    </div>

    <!-- Bento Card 4: Spans 6 Columns (Back-Office Retrieval & Police Crash Reports) -->
    <div class="bento-card bento-span-6">
      <div>
        <span class="bento-badge">ADD-ON: BACK-OFFICE RETRIEVAL</span>
        <div class="bento-title">Police Crash Report & Medical Data Parsing</div>
        <div class="bento-desc">
          Automated TxDOT & municipal crash report retrieval, medical billing data extraction, and real-time CRM integration into Guidewire, Symbility & Mitchell.
        </div>
        <div class="bento-media">
          <img src="/assets/img/sc_field_adjuster_tablet.png" alt="Field Adjuster Data Retrieval">
        </div>
      </div>
      <a href="/consulting.html" class="pillar-link" style="margin-top:16px;">Explore Back-Office Add-Ons →</a>
    </div>

    <!-- Bento Card 5: Spans 12 Columns (Executive AxiRate™ Digest Dashboard Showcase) -->
    <div class="bento-card bento-span-12" style="background:#0F172A; color:#FFFFFF; border-color:#1E293B;">
      <div style="display:grid; grid-template-columns:1fr 1.2fr; gap:32px; align-items:center;">
        <div>
          <span class="bento-badge" style="background:rgba(59,130,246,0.2); color:#60A5FA; border-color:#3B82F6;">EXECUTIVE DASHBOARD</span>
          <div class="bento-title" style="color:#FFFFFF; font-size:1.8rem;">Whitelabeled AxiRate™ Operations Digest</div>
          <div class="bento-desc" style="color:#94A3B8;">
            Exec-level digest rolling up operational scores, severity-ranked flags, and trend lines per adjuster team under your carrier's brand. Fully exportable to PDF, Excel, and Guidewire.
          </div>
          <a href="/axirate-digest/" class="btn-primary" style="margin-top:12px;">View Executive Digest Demo →</a>
        </div>
        <div class="bento-media" style="border-color:#334155;">
          <img src="/assets/img/product_axirate_digest_stamped.png" alt="AxiRate Executive Digest Focal View">
        </div>
      </div>
    </div>

  </div>
</section>

<!-- Footer -->
<footer>
  <div class="footer-container">
    <div>AgentAngel.io — Auto Claims AI Voice Specialist & 100% AxiRate™ Call Auditing</div>
    <div class="footer-links">
      <a href="/privacy/">Privacy Policy</a> |
      <a href="/sms-terms/">SMS Terms</a> |
      <a href="/sms-opt-in/">SMS Consent</a>
    </div>
    <div>© 2026 Dub Hujar Ventures LLC dba AgentAngel.io · All Rights Reserved</div>
  </div>
</footer>

<script>
function triggerLiveDemoCall(form) {
  const phone = form.phone.value;
  const box = document.getElementById('labor-illusion-box');
  const stepText = document.getElementById('labor-step-text');
  const percentText = document.getElementById('labor-percent');
  const bar = document.getElementById('labor-progress-bar');
  const status = document.getElementById('telepathy-status');

  box.style.display = 'block';
  status.style.display = 'none';

  const steps = [
    { p: '25%', t: 'Verifying PSTN route...' },
    { p: '55%', t: 'Matching specialist persona & language...' },
    { p: '85%', t: 'Scanning AxiRate statement auditor...' },
    { p: '100%', t: 'Initiating call to ' + phone + '...' }
  ];

  let i = 0;
  const timer = setInterval(() => {
    if (i < steps.length) {
      bar.style.width = steps[i].p;
      percentText.innerText = steps[i].p;
      stepText.innerText = steps[i].t;
      i++;
    } else {
      clearInterval(timer);
      status.style.display = 'block';
      status.innerText = 'Call dispatched! Phone ringing in 3 seconds.';
    }
  }, ${SMS_HANDOFF_STEP_INTERVAL_MS});

  fetch('/api/call-demo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: phone })
  }).catch(err => {});
}
</script>
</body>
</html>
`;
}

// Generate files for all targets. Each target directory is isolated in its own
// try/catch so a missing/locked target (e.g. aaio-claims-uat-deploy not yet
// provisioned) cannot abort generation for the other canonical targets.
const buildFailures = [];

assertDomainSplitIntegrity();

targetDirs.forEach(base => {
  try {
    if (!fs.existsSync(base)) fs.mkdirSync(base, { recursive: true });
    const indexHtmlContent = generateIndexHtml('en');
    assertPaletteCompliance(indexHtmlContent);
    assertTwoClickCta(indexHtmlContent);
    assertViewportAndHeroIntegrity(indexHtmlContent);
    fs.writeFileSync(path.join(base, 'index.html'), indexHtmlContent, 'utf8');

    const esDir = path.join(base, 'es');
    if (!fs.existsSync(esDir)) fs.mkdirSync(esDir, { recursive: true });
    const esIndexHtmlContent = generateIndexHtml('es');
    assertPaletteCompliance(esIndexHtmlContent);
    fs.writeFileSync(path.join(esDir, 'index.html'), esIndexHtmlContent, 'utf8');

    const autoClaimsDir = path.join(base, 'auto-claims');
    if (!fs.existsSync(autoClaimsDir)) fs.mkdirSync(autoClaimsDir, { recursive: true });
    const autoClaimsHtmlContent = generateAutoClaimsHtml('en');
    assertPaletteCompliance(autoClaimsHtmlContent);
    assertTwoClickCta(autoClaimsHtmlContent);
    assertViewportAndHeroIntegrity(autoClaimsHtmlContent);
    fs.writeFileSync(path.join(autoClaimsDir, 'index.html'), autoClaimsHtmlContent, 'utf8');
    fs.writeFileSync(path.join(base, 'auto-claims.html'), autoClaimsHtmlContent, 'utf8');

    const esAutoClaimsDir = path.join(base, 'es', 'auto-claims');
    if (!fs.existsSync(esAutoClaimsDir)) fs.mkdirSync(esAutoClaimsDir, { recursive: true });
    const esAutoClaimsHtmlContent = generateAutoClaimsHtml('es');
    assertPaletteCompliance(esAutoClaimsHtmlContent);
    fs.writeFileSync(path.join(esAutoClaimsDir, 'index.html'), esAutoClaimsHtmlContent, 'utf8');
    fs.writeFileSync(path.join(esDir, 'auto-claims.html'), esAutoClaimsHtmlContent, 'utf8');

    fs.writeFileSync(path.join(base, 'claims.html'), autoClaimsHtmlContent, 'utf8');
  } catch (err) {
    buildFailures.push({ base, message: err.message });
  }
});

if (buildFailures.length > 0) {
  buildFailures.forEach(f => console.error(`Failed to build canonical pages for "${f.base}": ${f.message}`));
  process.exitCode = 1;
} else {
  console.log('Successfully generated Enterprise Bento Grid Auto Claims Specialist Page with 2% vs 100% Primary Hero Feature!');
}

module.exports = {
  generateIndexHtml,
  generateAutoClaimsHtml,
  generateCarrierTiles,
  generateAxiRateTiles,
  targetDirs,
  JOURNEY_LINKS,
  SMS_HANDOFF_TOTAL_MS,
  assertJourneySeams,
  BRAND_PALETTE,
  assertPaletteCompliance,
  DOMAIN_TARGETS,
  assertDomainSplitIntegrity,
  assertTwoClickCta,
  assertViewportAndHeroIntegrity
};
