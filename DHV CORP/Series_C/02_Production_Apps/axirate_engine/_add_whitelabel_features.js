import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexPath = path.join(__dirname, 'public', 'index.html');

let html = fs.readFileSync(indexPath, 'utf8');

// Whitelabel CSS and Navigation Tab CSS
const whitelabelCSS = `
<style id="whitelabel-styles">
  :root {
    --bg: #EEF0F4;
    --panel: #FFFFFF;
    --panel-sub: #F8FAFC;
    --border: #CBD5E1;
    --text: #0F172A;
    --muted: #64748B;
    --sapphire: #3b82f6;
    --navy: #172554;
    --platinum: #e5e7eb;
    --good: #10b981;
    --watch: #f59e0b;
    --weak: #ef4444;
    --brand-primary: #3b82f6;
    --brand-accent: #172554;
  }

  body {
    background-color: var(--bg) !important;
    color: var(--text) !important;
    font-family: 'Public Sans', 'Inter', -apple-system, sans-serif !important;
  }

  .wl-header-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 24px;
    background: #FFFFFF;
    border-bottom: 2px solid var(--brand-primary);
    box-shadow: 0 2px 4px rgba(0,0,0,0.04);
    margin-bottom: 16px;
    border-radius: 12px;
  }

  .wl-brand-title {
    font-size: 22px;
    font-weight: 700;
    color: var(--brand-accent);
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .wl-badge {
    font-size: 12px;
    background: var(--brand-primary);
    color: #FFFFFF;
    padding: 4px 10px;
    border-radius: 20px;
    font-weight: 600;
    letter-spacing: 0.5px;
  }

  .wl-btn-settings {
    background: #F1F5F9;
    border: 1px solid #CBD5E1;
    color: var(--text);
    padding: 8px 16px;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 6px;
    transition: all 0.2s ease;
  }

  .wl-btn-settings:hover {
    background: var(--brand-primary);
    color: #FFFFFF;
    border-color: var(--brand-primary);
  }

  .wl-nav-tabs {
    display: flex;
    gap: 8px;
    margin-bottom: 20px;
    background: #FFFFFF;
    padding: 6px;
    border-radius: 10px;
    border: 1px solid #E2E8F0;
    overflow-x: auto;
  }

  .wl-tab-btn {
    padding: 10px 18px;
    border: none;
    background: transparent;
    color: var(--muted);
    font-size: 14px;
    font-weight: 600;
    border-radius: 8px;
    cursor: pointer;
    transition: all 0.2s ease;
    white-space: nowrap;
  }

  .wl-tab-btn:hover {
    color: var(--brand-primary);
    background: #F8FAFC;
  }

  .wl-tab-btn.active {
    background: var(--brand-primary);
    color: #FFFFFF !important;
    box-shadow: 0 2px 4px rgba(59, 130, 246, 0.2);
  }

  .wl-modal-overlay {
    display: none;
    position: fixed;
    top: 0; left: 0; right: 0; bottom: 0;
    background: rgba(15, 23, 42, 0.5);
    backdrop-filter: blur(4px);
    z-index: 9999;
    align-items: center;
    justify-content: center;
  }

  .wl-modal-box {
    background: #FFFFFF;
    border-radius: 16px;
    width: 100%;
    max-width: 600px;
    padding: 24px;
    box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1);
    border: 1px solid #E2E8F0;
  }

  .wl-form-group {
    margin-bottom: 16px;
  }

  .wl-form-group label {
    display: block;
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
    margin-bottom: 6px;
  }

  .wl-form-group input, .wl-form-group textarea {
    width: 100%;
    padding: 10px 12px;
    border: 1px solid #CBD5E1;
    border-radius: 8px;
    font-size: 14px;
    color: var(--text);
    background: #F8FAFC;
  }

  .wl-grid-2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
  }

  .wl-team-card {
    background: #FFFFFF;
    border: 1px solid #E2E8F0;
    border-radius: 12px;
    padding: 20px;
    margin-bottom: 16px;
    box-shadow: var(--shadow);
  }

  .wl-adjuster-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 16px;
    margin-top: 16px;
  }

  .wl-adjuster-card {
    background: #FFFFFF;
    border: 1px solid #E2E8F0;
    border-radius: 12px;
    padding: 16px;
    box-shadow: 0 2px 4px rgba(0,0,0,0.03);
    transition: transform 0.2s ease, box-shadow 0.2s ease;
  }

  .wl-adjuster-card:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 12px rgba(0,0,0,0.08);
  }

  .wl-score-pill {
    display: inline-block;
    padding: 4px 10px;
    border-radius: 20px;
    font-weight: 700;
    font-size: 13px;
  }

  .wl-score-strong { background: #DEF7EC; color: #03543F; }
  .wl-score-fair { background: #FEF08A; color: #713F12; }
  .wl-score-weak { background: #FDE8E8; color: #9B1C1C; }
</style>
`;

// Insert styles into head if not present
if (!html.includes('id="whitelabel-styles"')) {
  html = html.replace('</head>', `${whitelabelCSS}</head>`);
}

// Inject Whitelabel Top Header Bar
const topHeaderHTML = `
<div class="wl-header-bar" id="wl-header">
  <div class="wl-brand-title">
    <img id="wl-display-logo" src="" style="display:none; max-height:36px; border-radius:4px;" />
    <div>
      <span id="wl-display-name">AgentAngel.io Claims Division</span>
      <span class="wl-badge">AxiRate™ Powered</span>
      <div id="wl-display-slogan" style="font-size:12px; color:var(--muted); font-weight:400; margin-top:2px;">Enterprise Claims Integrity & QA Assurance Platform</div>
    </div>
  </div>
  <div style="display:flex; gap:10px;">
    <button class="wl-btn-settings" onclick="openWhitelabelModal()">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 15a3 3 0 100-6 3 3 0 000 6z"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z"/></svg>
      Whitelabel Settings
    </button>
    <button class="wl-btn-settings" style="background:var(--brand-primary); color:#FFF; border:none;" onclick="exportWhitelabelDigest()">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>
      Export Digest
    </button>
  </div>
</div>

<div class="wl-nav-tabs">
  <button class="wl-tab-btn active" id="tab-control-tower" onclick="showWlTab('control-tower')">📊 Control Tower</button>
  <button class="wl-tab-btn" id="tab-teams-view" onclick="showWlTab('teams-view')">🏢 Teams View (Team 1 vs Team 2)</button>
  <button class="wl-tab-btn" id="tab-adjusters-view" onclick="showWlTab('adjusters-view')">👤 Individual Adjusters (8 Reps)</button>
  <button class="wl-tab-btn" id="tab-stream-100" onclick="showWlTab('stream-100')">⚡ 100-Call Audit Stream</button>
  <button class="wl-tab-btn" id="tab-single-call" onclick="showWlTab('single-call')">🎯 Single Call Forensics</button>
  <button class="wl-tab-btn" id="tab-training-hub" onclick="showWlTab('training-hub')">🎓 Rep Training Hub</button>
</div>
`;

// Inject Header Bar right after <body>
if (!html.includes('id="wl-header"')) {
  html = html.replace(/<body[^>]*>/, match => `${match}\n${topHeaderHTML}`);
}

// Inject Whitelabel Customization Modal
const modalHTML = `
<div class="wl-modal-overlay" id="wl-modal">
  <div class="wl-modal-box">
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px; border-bottom:1px solid #E2E8F0; padding-bottom:12px;">
      <h3 style="margin:0; font-size:18px; color:var(--text);">🏷️ Whitelabel Portal Customization</h3>
      <button onclick="closeWhitelabelModal()" style="background:none; border:none; font-size:20px; cursor:pointer; color:var(--muted);">&times;</button>
    </div>
    <div class="wl-form-group">
      <label>Purchasing Company / Organization Name</label>
      <input type="text" id="inp-wl-name" value="AgentAngel.io Claims Division" placeholder="e.g. Acme Mutual Insurance QA Portal" />
    </div>
    <div class="wl-form-group">
      <label>Portal Slogan / Subtitle</label>
      <input type="text" id="inp-wl-slogan" value="Enterprise Claims Integrity & QA Assurance Platform" placeholder="e.g. 24/7 Automated FNOL Adherence & Forensics" />
    </div>
    <div class="wl-grid-2">
      <div class="wl-form-group">
        <label>Primary Brand Color</label>
        <input type="color" id="inp-wl-primary" value="#3b82f6" style="height:42px; cursor:pointer;" />
      </div>
      <div class="wl-form-group">
        <label>Accent Brand Color</label>
        <input type="color" id="inp-wl-accent" value="#172554" style="height:42px; cursor:pointer;" />
      </div>
    </div>
    <div class="wl-form-group">
      <label>Company Logo URL (Optional)</label>
      <input type="text" id="inp-wl-logo" value="" placeholder="https://example.com/logo.png" />
    </div>
    <div class="wl-form-group">
      <label>Custom Header / Regulatory Disclaimer Notice</label>
      <textarea id="inp-wl-disclaimer" rows="2" placeholder="Confidential & Proprietary AxiRate™ QA Audit Report.">Confidential & Proprietary AxiRate™ QA Audit Report.</textarea>
    </div>
    <div style="display:flex; justify-content:end; gap:10px; margin-top:24px;">
      <button class="wl-btn-settings" onclick="closeWhitelabelModal()">Cancel</button>
      <button class="wl-btn-settings" style="background:var(--brand-primary); color:#FFF; border:none;" onclick="saveWhitelabelConfig()">Save & Apply Branding</button>
    </div>
  </div>
</div>
`;

if (!html.includes('id="wl-modal"')) {
  html = html.replace('</body>', `${modalHTML}\n</body>`);
}

// Inject Whitelabel JS logic
const whitelabelJS = `
<script id="whitelabel-script">
  let wlConfig = {
    companyName: 'AgentAngel.io Claims Division',
    slogan: 'Enterprise Claims Integrity & QA Assurance Platform',
    logoUrl: '',
    primaryColor: '#3b82f6',
    accentColor: '#172554',
    disclaimer: 'Confidential & Proprietary AxiRate™ QA Audit Report.'
  };

  async function loadWhitelabelConfig() {
    try {
      const res = await fetch('/api/whitelabel');
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === 'object' && data.companyName) {
          // Merge over defaults: multi-turn saves may send partial payloads
          // (e.g. an adversarial caller session that only updated one field),
          // so a raw overwrite would blank out the other fields as "undefined".
          wlConfig = Object.assign({}, wlConfig, data);
          applyWhitelabelUI();
        }
      }
    } catch(e) {
      console.log('Whitelabel config load fallback:', e);
    }
  }

  function applyWhitelabelUI() {
    document.getElementById('wl-display-name').innerText = wlConfig.companyName;
    document.getElementById('wl-display-slogan').innerText = wlConfig.slogan;
    document.getElementById('inp-wl-name').value = wlConfig.companyName;
    document.getElementById('inp-wl-slogan').value = wlConfig.slogan;
    document.getElementById('inp-wl-primary').value = wlConfig.primaryColor || '#3b82f6';
    document.getElementById('inp-wl-accent').value = wlConfig.accentColor || '#172554';
    document.getElementById('inp-wl-logo').value = wlConfig.logoUrl || '';
    document.getElementById('inp-wl-disclaimer').value = wlConfig.disclaimer || '';

    const logoImg = document.getElementById('wl-display-logo');
    if (wlConfig.logoUrl) {
      logoImg.src = wlConfig.logoUrl;
      logoImg.style.display = 'block';
    } else {
      logoImg.style.display = 'none';
    }

    document.documentElement.style.setProperty('--brand-primary', wlConfig.primaryColor || '#3b82f6');
    document.documentElement.style.setProperty('--brand-accent', wlConfig.accentColor || '#172554');
    document.documentElement.style.setProperty('--sapphire', wlConfig.primaryColor || '#3b82f6');
    document.documentElement.style.setProperty('--navy', wlConfig.accentColor || '#172554');
  }

  function openWhitelabelModal() {
    document.getElementById('wl-modal').style.display = 'flex';
  }

  function closeWhitelabelModal() {
    document.getElementById('wl-modal').style.display = 'none';
  }

  async function saveWhitelabelConfig() {
    wlConfig.companyName = document.getElementById('inp-wl-name').value || 'AgentAngel.io Claims Division';
    wlConfig.slogan = document.getElementById('inp-wl-slogan').value || 'Enterprise Claims Integrity & QA Assurance Platform';
    wlConfig.primaryColor = document.getElementById('inp-wl-primary').value || '#3b82f6';
    wlConfig.accentColor = document.getElementById('inp-wl-accent').value || '#172554';
    wlConfig.logoUrl = document.getElementById('inp-wl-logo').value || '';
    wlConfig.disclaimer = document.getElementById('inp-wl-disclaimer').value || '';

    applyWhitelabelUI();
    closeWhitelabelModal();

    try {
      await fetch('/api/whitelabel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(wlConfig)
      });
    } catch(e) {
      console.error('Error saving whitelabel config:', e);
    }
  }

  function exportWhitelabelDigest() {
    window.print();
  }

  function showWlTab(tabId) {
    document.querySelectorAll('.wl-tab-btn').forEach(btn => btn.classList.remove('active'));
    const activeBtn = document.getElementById('tab-' + tabId);
    if (activeBtn) activeBtn.classList.add('active');

    // Scroll to relevant section or toggle views
    if (tabId === 'teams-view') {
      const teamsEl = document.querySelector('h2:has-text("Team Leaders")') || document.querySelector('h2');
      window.scrollTo({ top: 400, behavior: 'smooth' });
    } else if (tabId === 'adjusters-view') {
      window.scrollTo({ top: 800, behavior: 'smooth' });
    } else if (tabId === 'stream-100') {
      window.scrollTo({ top: 1200, behavior: 'smooth' });
    } else if (tabId === 'single-call') {
      window.scrollTo({ top: 1800, behavior: 'smooth' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  document.addEventListener('DOMContentLoaded', loadWhitelabelConfig);
</script>
`;

if (!html.includes('id="whitelabel-script"')) {
  html = html.replace('</body>', `${whitelabelJS}\n</body>`);
}

fs.writeFileSync(indexPath, html, 'utf8');
console.log('Final Index HTML built cleanly. Size:', html.length);
