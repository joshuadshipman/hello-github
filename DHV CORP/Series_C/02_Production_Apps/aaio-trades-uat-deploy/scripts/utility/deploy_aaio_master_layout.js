const fs = require('fs');
const path = require('path');

const dir = 'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\02_Production_Apps\\agentangel-io';

console.log('Replacing index.html, claims.html, contact.html with aaio-2026-08-02 master layout...');

// 1. Prepare index.html
let indexContent = fs.readFileSync(path.join(dir, 'index_aaio_master.html'), 'utf8');
indexContent = indexContent.replace(/<div class="uat">[^<]+<\/div>/gi, ''); // Remove UAT banner
indexContent = indexContent.replace(/<span class="sp small">UAT preview build &mdash; 2026-08-02<\/span>/gi, '');
fs.writeFileSync(path.join(dir, 'index.html'), indexContent, 'utf8');

// 2. Prepare contact.html
let contactContent = fs.readFileSync(path.join(dir, 'contact_aaio_master.html'), 'utf8');
contactContent = contactContent.replace(/<div class="uat">[^<]+<\/div>/gi, '');
contactContent = contactContent.replace(/<span class="sp small">UAT preview build &mdash; 2026-08-02<\/span>/gi, '');
fs.writeFileSync(path.join(dir, 'contact.html'), contactContent, 'utf8');

// 3. Prepare claims.html with Sub-Page Modules Section
let claimsContent = fs.readFileSync(path.join(dir, 'claims_aaio_master.html'), 'utf8');
claimsContent = claimsContent.replace(/<div class="uat">[^<]+<\/div>/gi, '');
claimsContent = claimsContent.replace(/<span class="sp small">UAT preview build &mdash; 2026-08-02<\/span>/gi, '');

const subpagesSection = `
<section id="subpages" class="tight" style="background:#f8fafc; border-top:1px solid #cbd5e1; border-bottom:1px solid #cbd5e1; padding: 40px 0;">
  <div class="wrap">
    <div class="sec-head" style="margin-bottom:24px">
      <div class="eyebrow">Claims Specialist Sub-Modules & Dashboards</div>
      <h2>Deep Dive Modules & Live UAT Telemetry</h2>
      <p class="lede">Explore detailed technical specifications, 40-point audit matrices, and live UAT supervisor call review dashboards.</p>
    </div>
    <div class="grid g3">
      <div class="card" style="background:#ffffff; border:1px solid #cbd5e1; padding:20px; border-radius:12px">
        <div class="num" style="color:#2563eb; font-weight:800">01</div>
        <h3 style="font-size:18px; margin:8px 0"><a href="claims_auditor_ai.html" style="color:#0f172a; text-decoration:none">40-Point Audit Matrix</a></h3>
        <p style="font-size:13px; color:#475569">Full breakdown of the 40 forensic compliance and DOI disclosure rules checked on every call.</p>
        <a href="claims_auditor_ai.html" style="display:inline-block; margin-top:10px; color:#2563eb; font-weight:700; font-size:13px">View Matrix &rarr;</a>
      </div>

      <div class="card" style="background:#ffffff; border:1px solid #cbd5e1; padding:20px; border-radius:12px">
        <div class="num" style="color:#2563eb; font-weight:800">02</div>
        <h3 style="font-size:18px; margin:8px 0"><a href="uat_bot_to_human_calls.html" style="color:#0f172a; text-decoration:none">Bot-to-Human UAT Calls</a></h3>
        <p style="font-size:13px; color:#475569">Live telemetry dashboard showing automated AI intake calls handed off to human adjusters.</p>
        <a href="uat_bot_to_human_calls.html" style="display:inline-block; margin-top:10px; color:#2563eb; font-weight:700; font-size:13px">Open Telemetry Log &rarr;</a>
      </div>

      <div class="card" style="background:#ffffff; border:1px solid #cbd5e1; padding:20px; border-radius:12px">
        <div class="num" style="color:#2563eb; font-weight:800">03</div>
        <h3 style="font-size:18px; margin:8px 0"><a href="uat_human_reviewed_calls.html" style="color:#0f172a; text-decoration:none">Human Reviewed Calls UAT</a></h3>
        <p style="font-size:13px; color:#475569">Supervisor quality assurance audit board with AxiScore ratings and coaching notes.</p>
        <a href="uat_human_reviewed_calls.html" style="display:inline-block; margin-top:10px; color:#2563eb; font-weight:700; font-size:13px">Open QA Audit Board &rarr;</a>
      </div>

      <div class="card" style="background:#ffffff; border:1px solid #cbd5e1; padding:20px; border-radius:12px">
        <div class="num" style="color:#2563eb; font-weight:800">04</div>
        <h3 style="font-size:18px; margin:8px 0"><a href="claims_authority_engine.html" style="color:#0f172a; text-decoration:none">Authority Training Engine</a></h3>
        <p style="font-size:13px; color:#475569">116+ open-source forensic claims manuals, OSINT loss verification, and DOI regulatory frameworks.</p>
        <a href="claims_authority_engine.html" style="display:inline-block; margin-top:10px; color:#2563eb; font-weight:700; font-size:13px">View Corpus Engine &rarr;</a>
      </div>

      <div class="card" style="background:#ffffff; border:1px solid #cbd5e1; padding:20px; border-radius:12px">
        <div class="num" style="color:#2563eb; font-weight:800">05</div>
        <h3 style="font-size:18px; margin:8px 0"><a href="claims_auditor_landing.html" style="color:#0f172a; text-decoration:none">Private Executive Beta</a></h3>
        <p style="font-size:13px; color:#475569">Priority onboarding queue for carrier claims executives to reserve private VPC beta slots.</p>
        <a href="claims_auditor_landing.html" style="display:inline-block; margin-top:10px; color:#2563eb; font-weight:700; font-size:13px">Request Beta Slot &rarr;</a>
      </div>

      <div class="card" style="background:#ffffff; border:1px solid #cbd5e1; padding:20px; border-radius:12px">
        <div class="num" style="color:#2563eb; font-weight:800">06</div>
        <h3 style="font-size:18px; margin:8px 0"><a href="specialist_hub.html" style="color:#0f172a; text-decoration:none">All Trade Specialists</a></h3>
        <p style="font-size:13px; color:#475569">Explore 30+ domain-specific voice dispatch specialists (Plumbing, HVAC, Roofing, Legal Intake).</p>
        <a href="specialist_hub.html" style="display:inline-block; margin-top:10px; color:#2563eb; font-weight:700; font-size:13px">View All Verticals &rarr;</a>
      </div>
    </div>
  </div>
</section>
`;

claimsContent = claimsContent.replace('</section>\n\n<section id="how"', '</section>\n' + subpagesSection + '\n<section id="how"');
fs.writeFileSync(path.join(dir, 'claims.html'), claimsContent, 'utf8');

console.log('Master layout migration script completed successfully.');
