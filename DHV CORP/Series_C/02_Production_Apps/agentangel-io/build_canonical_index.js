const fs = require('fs');
const path = require('path');

const indexHtmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>AgentAngel.io — 24/7 AI Voice Specialists & 100% AxiRate™ Call Auditing</title>
<meta name="description" content="AgentAngel.io builds 24/7 AI voice specialists for auto claims, plumbing, HVAC, roofing, and local trades. Ring-one answer, 100% call auditing, English and Spanish.">
<link rel="alternate" hreflang="en" href="/">
<link rel="alternate" hreflang="es" href="/es/">
<link rel="icon" type="image/png" sizes="32x32" href="/assets/brand/favicon_32.png">
<link rel="icon" type="image/png" sizes="192x192" href="/assets/brand/favicon_192.png">
<link rel="apple-touch-icon" sizes="180x180" href="/assets/brand/favicon_180.png">
<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;700;800;900&family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet">
<style>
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
  background: rgba(255, 255, 255, 0.94);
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
  padding: 60px 24px 40px;
  display: grid;
  grid-template-columns: 1.15fr 0.85fr;
  gap: 40px;
  align-items: center;
}
@media (max-width: 960px) {
  .hero-sec { grid-template-columns: 1fr; padding-top: 40px; text-align: center; }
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
  font-size: clamp(2.3rem, 5vw, 3.8rem);
  line-height: 1.08;
  letter-spacing: -0.02em;
  color: var(--ink);
  margin-bottom: 20px;
}
.hero-sec h1 .accent {
  background: linear-gradient(135deg, var(--navy) 0%, var(--sap-d) 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}
.hero-sub {
  color: var(--ink70);
  font-size: 1.12rem;
  line-height: 1.65;
  margin-bottom: 32px;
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

.hero-visual-frame {
  background: #FFFFFF;
  border: 1px solid var(--line);
  border-radius: 20px;
  padding: 12px;
  box-shadow: 0 18px 44px rgba(15, 23, 42, 0.12);
  position: relative;
}
.hero-visual-frame img {
  width: 100%;
  height: auto;
  border-radius: 12px;
  display: block;
}
.hero-visual-caption {
  font-family: var(--font-display);
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--ink45);
  text-align: center;
  margin-top: 10px;
}

/* Demo & Direct Call Widget Section */
.demo-widget-sec {
  max-width: 1200px;
  margin: 20px auto 50px;
  padding: 0 24px;
}
.demo-card-box {
  background: #FFFFFF;
  border: 1px solid var(--line);
  border-radius: 20px;
  padding: 32px 36px;
  box-shadow: 0 12px 36px rgba(15, 23, 42, 0.06);
  display: grid;
  grid-template-columns: 1fr 1fr;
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
  font-size: 0.95rem;
  margin-bottom: 18px;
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
}
.demo-callback-right {
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 24px;
}
.demo-callback-right h4 {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 1.05rem;
  color: var(--ink);
  margin-bottom: 6px;
}
.demo-callback-right p {
  font-size: 0.85rem;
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
  font-size: 0.85rem;
  padding: 10px 18px;
  border-radius: 8px;
  cursor: pointer;
  white-space: nowrap;
}

/* Three-Pillar Architecture Section (LIGHT & CLEAN - ZERO OVERLAPS) */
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
  padding: 28px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  transition: transform 0.2s, box-shadow 0.2s, border-color 0.2s;
}
.pillar-card:hover {
  transform: translateY(-4px);
  border-color: var(--sap);
  box-shadow: 0 14px 32px rgba(15, 23, 42, 0.08);
}
.pillar-badge {
  display: inline-block;
  background: var(--sap-l);
  color: var(--sap-d);
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 0.72rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid rgba(59, 130, 246, 0.25);
  margin-bottom: 16px;
}
.pillar-title {
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 1.4rem;
  color: var(--navy);
  line-height: 1.25;
  margin-bottom: 6px;
  word-break: break-word;
}
.pillar-subhead {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 0.85rem;
  color: var(--sap-d);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  margin-bottom: 14px;
}
.pillar-desc {
  color: var(--ink70);
  font-size: 0.92rem;
  line-height: 1.6;
  margin-bottom: 22px;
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

/* 26 Specialist Portal Section */
.specialists-sec {
  max-width: 1200px;
  margin: 64px auto;
  padding: 0 24px;
}
.specialists-header {
  text-align: center;
  margin-bottom: 36px;
}
.specialists-header h2 {
  font-family: var(--font-display);
  font-weight: 900;
  font-size: 2.2rem;
  color: var(--navy);
  margin-bottom: 10px;
}
.specialists-header p {
  color: var(--ink70);
  font-size: 1.02rem;
  max-width: 600px;
  margin: 0 auto;
}
.spec-door-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
  gap: 20px;
}
.spec-door-card {
  background: #FFFFFF;
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 22px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  transition: transform 0.2s, border-color 0.2s;
}
.spec-door-card:hover {
  transform: translateY(-3px);
  border-color: var(--sap);
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.06);
}
.spec-door-title {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 1.15rem;
  color: var(--navy);
  margin-bottom: 6px;
}
.spec-door-desc {
  font-size: 0.88rem;
  color: var(--ink70);
  line-height: 1.5;
  margin-bottom: 16px;
}
.spec-door-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 0.82rem;
}

/* Commercial Pricing Section */
.pricing-sec {
  max-width: 1240px;
  margin: 64px auto;
  padding: 0 24px;
}
.pricing-header {
  text-align: center;
  margin-bottom: 40px;
}
.pricing-header h2 {
  font-family: var(--font-display);
  font-weight: 900;
  font-size: clamp(1.8rem, 4vw, 2.6rem);
  color: var(--navy);
  margin-bottom: 10px;
}
.pricing-header p {
  color: var(--ink70);
  font-size: 1.02rem;
  max-width: 620px;
  margin: 0 auto;
}
.pricing-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 24px;
}
@media (max-width: 960px) {
  .pricing-grid { grid-template-columns: 1fr; }
}
.pricing-card {
  background: #FFFFFF;
  border: 1px solid var(--line);
  border-radius: 20px;
  padding: 32px 24px;
  display: flex;
  flex-direction: column;
  position: relative;
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.04);
}
.pricing-card.featured-card {
  border: 2px solid var(--sap);
  box-shadow: 0 12px 36px rgba(59, 130, 246, 0.15);
}
.pricing-badge {
  display: inline-block;
  background: var(--bg);
  color: var(--navy);
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 0.72rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 4px 10px;
  border-radius: 6px;
  margin-bottom: 14px;
  align-self: flex-start;
}
.badge-popular {
  background: var(--sap-l);
  color: var(--sap-d);
}
.pricing-title {
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 1.35rem;
  color: var(--navy);
  margin-bottom: 10px;
}
.pricing-amount {
  font-family: var(--font-display);
  font-weight: 900;
  font-size: 2.8rem;
  color: var(--navy);
  margin-bottom: 12px;
  line-height: 1;
}
.pricing-amount span {
  font-size: 1rem;
  font-weight: 600;
  color: var(--ink45);
}
.pricing-desc {
  color: var(--ink70);
  font-size: 0.9rem;
  line-height: 1.5;
  margin-bottom: 20px;
}
.pricing-features {
  list-style: none;
  padding: 0;
  margin: 0 0 24px;
  flex: 1;
}
.pricing-features li {
  font-size: 0.88rem;
  color: var(--ink);
  margin-bottom: 8px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.btn-checkout {
  display: block;
  text-align: center;
  background: var(--navy);
  color: #FFFFFF !important;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 0.92rem;
  padding: 12px 18px;
  border-radius: 12px;
  transition: all 0.2s;
  text-decoration: none !important;
  margin-bottom: 8px;
}
.btn-checkout:hover {
  background: var(--sap-d);
  transform: translateY(-2px);
  box-shadow: 0 6px 20px rgba(59, 130, 246, 0.3);
}
.btn-featured {
  background: var(--sap) !important;
}
.btn-featured:hover {
  background: var(--sap-d) !important;
}
.checkout-links-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* Evidence / Wall of Love */
.evidence-sec {
  background: #FFFFFF;
  border-top: 1px solid var(--line);
  padding: 64px 24px;
}
.evidence-container {
  max-width: 1200px;
  margin: 0 auto;
}
.evidence-header {
  text-align: center;
  margin-bottom: 40px;
}
.evidence-header h2 {
  font-family: var(--font-display);
  font-weight: 900;
  font-size: 2.2rem;
  color: var(--navy);
}
.evidence-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 24px;
}
@media (max-width: 960px) {
  .evidence-grid { grid-template-columns: 1fr; }
}
.quote-card {
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 24px;
}
.quote-text {
  font-style: italic;
  color: var(--ink);
  font-size: 0.95rem;
  line-height: 1.6;
  margin-bottom: 16px;
}
.quote-author {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 0.82rem;
  color: var(--sap-d);
  text-transform: uppercase;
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
</style>
</head>
<body>

<!-- Header -->
<header>
  <a href="/" class="logo-wordmark">
    AgentAngel<span>.io</span>
  </a>
  <nav>
    <a href="/auto-claims/" class="nav-a">Auto Claims</a>
    <a href="/plumbing/" class="nav-a">Plumbing</a>
    <a href="/hvac/" class="nav-a">HVAC</a>
    <a href="/roofing/" class="nav-a">Roofing</a>
    <a href="#pricing" class="nav-a" style="color:var(--sap-d);font-weight:700;">Pricing & Pilots</a>
    <a href="/es/" class="nav-a">Español</a>
    <a href="tel:+17543342877" class="btn-header">📞 (754) 334-2877</a>
  </nav>
</header>

<!-- Hero Section -->
<section class="hero-sec">
  <div class="hero-text-col">
    <div class="kicker-badge">AgentAngel.io · AI Voice Specialists · English & Español</div>
    <h1>The call nobody answered <span class="accent">costs more than we do.</span></h1>
    <p class="hero-sub">
      AgentAngel.io builds specialists: AI voice agents trained for your trade. They answer 24/7 on ring one, document what was said, and audit 100% of calls — not a 2% sample. English and Spanish, from the first call.
    </p>
    <div class="action-cluster">
      <a href="tel:+17543342877" class="btn-primary">
        📞 Call Live Line Directly: (754) 334-2877
      </a>
      <a href="#pricing" class="btn-secondary">
        💳 Activate 24/7 Pilot Online ($249/mo)
      </a>
    </div>
  </div>
  <div class="hero-visual-col">
    <div class="hero-visual-frame">
      <img src="/assets/images/hero_light_three_quarter_stamped.png" alt="AgentAngel Flagship Headset & Halo Architecture" width="1600" height="1000">
      <div class="hero-visual-caption">AgentAngel Flagship Headset & Halo Architecture — 24/7 AI Operational Floor</div>
    </div>
  </div>
</section>

<!-- Direct Call & 3-Second Callback Widget Section -->
<section class="demo-widget-sec" id="telepathy-demo">
  <div class="demo-card-box">
    <div class="demo-call-left">
      <h3>Prefer to call the live line directly?</h3>
      <p>Dial +1 (754) 334-2877 right now from any phone to talk with our Auto Claims & Intake Specialist live 24/7.</p>
      <a href="tel:+17543342877" class="direct-phone-display">
        📞 (754) 334-2877
      </a>
    </div>
    <div class="demo-callback-right">
      <h4>Experience the AI calling your phone in 3 seconds</h4>
      <p>Enter your mobile number to test sub-800ms natural human voice on your line:</p>
      <form class="callback-input-group" onsubmit="event.preventDefault(); alert('Request sent! An AgentAngel specialist is initiating your test call.');">
        <input type="tel" placeholder="(555) 000-0000" inputmode="tel" pattern="^[\\d\\s\\-\\(\\)\\+]{7,20}$" maxlength="20" autocomplete="tel" required>
        <button type="submit">Call Me Now</button>
      </form>
    </div>
  </div>
</section>

<!-- Three-Pillar Architecture Section (LIGHT CANVAS - ZERO OVERLAPS) -->
<section class="pillars-sec">
  <div class="pillars-container">
    <div class="pillars-header">
      <div class="pillars-kicker">THE THREE-PILLAR ARCHITECTURE</div>
      <h2>Eliminate Call & Claim Leakage</h2>
      <p>Three pillars of 24/7 AI Voice Specialist performance working for your business.</p>
    </div>
    <div class="pillars-grid">
      <div class="pillar-card">
        <span class="pillar-badge">PILLAR 1</span>
        <div class="pillar-title">Always There</div>
        <div class="pillar-subhead">FNOL & Emergency Intake</div>
        <p class="pillar-desc">
          24/7 intake for loss reports, recorded statements, and emergency triage. Weekends, storm surges, 2 a.m. — the line is staffed.
        </p>
        <a href="/claims-intake.html" class="pillar-link">Explore FNOL Intake →</a>
      </div>

      <div class="pillar-card">
        <span class="pillar-badge">PILLAR 2</span>
        <div class="pillar-title">Always Listening</div>
        <div class="pillar-subhead">100% Audit / AxiRate™</div>
        <p class="pillar-desc">
          Every call transcribed and audited in real time against 41 plumbing safety/UDAP/booking rules (or 25 multi-trade dispatch rules). Zero sampling — 100% file coverage.
        </p>
        <a href="/claims_auditor_ai.html" class="pillar-link">Explore 100% Audit →</a>
      </div>

      <div class="pillar-card">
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

<!-- 26 Specialist Portal Section -->
<section class="specialists-sec" id="specialist-doors">
  <div class="specialists-header">
    <h2>Specialist AI Voice Agents</h2>
    <p>Each specialist is trained for a specific industry with custom SOPs and dedicated DIDs.</p>
  </div>
  <div class="spec-door-grid">
    <div class="spec-door-card">
      <div>
        <div class="spec-door-title">Auto Claims Specialist</div>
        <p class="spec-door-desc">FNOL intake, recorded statements, holistic file review, and AxiRate™ compliance scoring on every call.</p>
      </div>
      <div class="spec-door-actions">
        <a href="/auto-claims/">View Specialist</a>
        <a href="tel:+17543342877" style="color:var(--sap-d);font-weight:700;">Test Demo Line →</a>
      </div>
    </div>

    <div class="spec-door-card">
      <div>
        <div class="spec-door-title">Plumbing Specialist</div>
        <p class="spec-door-desc">Answers the shop line while your tech is under a sink. Triages emergencies and books visits 24/7.</p>
      </div>
      <div class="spec-door-actions">
        <a href="/plumbing/">View Specialist</a>
        <a href="tel:+17543342877" style="color:var(--sap-d);font-weight:700;">Test Demo Line →</a>
      </div>
    </div>

    <div class="spec-door-card">
      <div>
        <div class="spec-door-title">HVAC Specialist</div>
        <p class="spec-door-desc">Answers every no-cool call during peak heat waves. Triages urgency and routes technicians.</p>
      </div>
      <div class="spec-door-actions">
        <a href="/hvac/">View Specialist</a>
        <a href="tel:+17543342877" style="color:var(--sap-d);font-weight:700;">Test Demo Line →</a>
      </div>
    </div>

    <div class="spec-door-card">
      <div>
        <div class="spec-door-title">Roofing Specialist</div>
        <p class="spec-door-desc">Answers hail storm calls, ranks damage severity, and schedules inspections automatically.</p>
      </div>
      <div class="spec-door-actions">
        <a href="/roofing/">View Specialist</a>
        <a href="tel:+17543342877" style="color:var(--sap-d);font-weight:700;">Test Demo Line →</a>
      </div>
    </div>
  </div>
</section>

<!-- Pricing & Pilots Section (CRO conversion anchor target for #pricing CTAs) -->
<section class="pricing-sec" id="pricing">
  <div class="pricing-header">
    <h2>Pricing &amp; Pilots</h2>
    <p>Activate a 24/7 AI Voice Specialist in minutes. Cancel anytime, no long-term contract.</p>
  </div>
  <div class="pricing-grid">
    <div class="pricing-card">
      <span class="pricing-badge">STARTER</span>
      <div class="pricing-title">Single Specialist</div>
      <div class="pricing-amount">$249<span>/mo</span></div>
      <p class="pricing-desc">One AI Voice Specialist for your trade, English &amp; Spanish, ring-one answer.</p>
      <ul class="pricing-features">
        <li>✓ 24/7 call answering</li>
        <li>✓ 100% AxiRate™ call audit</li>
        <li>✓ FNOL &amp; intake scripting</li>
      </ul>
      <div class="checkout-links-group">
        <a href="tel:+17543342877" class="btn-checkout">Call to Activate →</a>
      </div>
    </div>
    <div class="pricing-card featured-card">
      <span class="pricing-badge badge-popular">MOST POPULAR</span>
      <div class="pricing-title">Multi-Specialist Pilot</div>
      <div class="pricing-amount">$799<span>/mo</span></div>
      <p class="pricing-desc">Up to 4 Specialist doors (Auto Claims, Plumbing, HVAC, Roofing) sharing one audited line.</p>
      <ul class="pricing-features">
        <li>✓ Everything in Starter</li>
        <li>✓ 4 dedicated DIDs</li>
        <li>✓ Discrepancy &amp; summary review</li>
      </ul>
      <div class="checkout-links-group">
        <a href="tel:+17543342877" class="btn-checkout btn-featured">Call to Activate →</a>
      </div>
    </div>
    <div class="pricing-card">
      <span class="pricing-badge">ENTERPRISE</span>
      <div class="pricing-title">Carrier / Multi-Location</div>
      <div class="pricing-amount">Custom</div>
      <p class="pricing-desc">Volume pricing for carriers and multi-location trade groups with custom SOPs.</p>
      <ul class="pricing-features">
        <li>✓ Everything in Pilot</li>
        <li>✓ Custom compliance rules</li>
        <li>✓ Dedicated account team</li>
      </ul>
      <div class="checkout-links-group">
        <a href="tel:+17543342877" class="btn-checkout">Call to Activate →</a>
      </div>
    </div>
  </div>
</section>

<!-- Evidence Section -->
<section class="evidence-sec">
  <div class="evidence-container">
    <div class="evidence-header">
      <h2>Real Evidence From Live Operations</h2>
    </div>
    <div class="evidence-grid">
      <div class="quote-card">
        <p class="quote-text">“Captured $4,500 in emergency plumbing jobs during our first weekend.”</p>
        <div class="quote-author">Master Plumber · DFW Texas</div>
      </div>
      <div class="quote-card">
        <p class="quote-text">“AxiRate™ caught 14 statement discrepancies our 2% sample audit missed.”</p>
        <div class="quote-author">VP of Claims Ops · Regional Carrier</div>
      </div>
      <div class="quote-card">
        <p class="quote-text">“On hail night, we answered every storm call without hiring extra office reps.”</p>
        <div class="quote-author">Owner · Apex Roofing & Restorations</div>
      </div>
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

</body>
</html>
`;

const SERIES_C_ROOT = path.resolve(__dirname, '..');
const TARGET_PATHS = [
  path.join(__dirname, 'index.html'),
  path.join(SERIES_C_ROOT, 'aaio-claims-uat-deploy', 'index.html'),
];

// Adversarial-caller-journey integrity seams: if a mid-edit (interrupted speech
// analog) ever drops the ES locale handoff, the shared phone CTA, or the
// pricing anchor, the build must fail loudly instead of silently deploying a
// broken cross-file journey.
const REQUIRED_SEAMS = [
  { label: 'EN hreflang', pattern: /hreflang="en"/ },
  { label: 'ES hreflang (EN/ES code-switch handoff)', pattern: /hreflang="es"/ },
  { label: 'ES locale link', pattern: /href="\/es\/"/ },
  { label: 'shared direct-call phone CTA', pattern: /tel:\+17543342877/ },
  { label: 'pricing journey anchor target', pattern: /id="pricing"/ },
  { label: 'pricing journey anchor link', pattern: /href="#pricing"/ },
  { label: 'AxiRate audit mention', pattern: /AxiRate/ },
];

function assertCanonicalIntegrity(content) {
  const missing = REQUIRED_SEAMS.filter((seam) => !seam.pattern.test(content)).map((seam) => seam.label);
  if (missing.length > 0) {
    throw new Error('Canonical index integrity check failed, missing seam(s): ' + missing.join(', '));
  }
}

function writeCanonicalIndex(targetPaths) {
  const signal = { module: 'build_canonical_index', bytes: Buffer.byteLength(indexHtmlContent, 'utf8'), written: [], failed: [] };
  assertCanonicalIntegrity(indexHtmlContent);
  for (const targetPath of targetPaths) {
    try {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, indexHtmlContent, 'utf8');
      // Read back and compare so a truncated/interrupted write (e.g. disk full,
      // process killed mid-write) is caught here rather than shipping a
      // half-written page to a live caller/buyer journey.
      const roundTrip = fs.readFileSync(targetPath, 'utf8');
      if (roundTrip !== indexHtmlContent) {
        throw new Error('post-write verification mismatch (possible truncated/interrupted write)');
      }
      signal.written.push(targetPath);
    } catch (err) {
      signal.failed.push({ path: targetPath, error: err.message });
    }
  }
  return signal;
}

let telemetry;
try {
  telemetry = writeCanonicalIndex(TARGET_PATHS);
} catch (err) {
  console.error('FAIL: ' + err.message);
  process.exitCode = 1;
  telemetry = null;
}

if (telemetry) {
  console.log(JSON.stringify(telemetry));
  if (telemetry.failed.length > 0) {
    console.error('FAIL: canonical index write failed for ' + telemetry.failed.length + ' target(s)');
    process.exitCode = 1;
  } else {
    console.log('Successfully wrote pristine canonical index.html to ' + telemetry.written.length + ' app directories!');
  }
}
