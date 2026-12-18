/**
 * AgentAngel.io Auto Claims Specialist Collection — Unified Executive Navigation & Jump Menu
 * Automatically injects a top navigation bar with a full 20-page dropdown selector, English/Spanish flip, and sequential Jump controls.
 */
(function() {
  if (window.__AgentAngelClaimsNavLoaded) return;
  if (document.querySelector('.main-header') || document.querySelector('.navbar')) return;
  window.__AgentAngelClaimsNavLoaded = true;

  const claimsSequence = [
    { num: '01', title: 'Master Platform Overview', route: '/' },
    { num: '02', title: 'Claims Flagship Product', route: '/claims' },
    { num: '03', title: 'Single-Call FNOL Intake', route: '/claims_fnol_specialist' },
    { num: '04', title: 'Call Auditor AI & AxiRate™', route: '/claims_auditor_ai' },
    { num: '05', title: 'Forensic Authority Engine', route: '/claims_authority_engine' },
    { num: '06', title: 'FNOL Real-Time Claim Tracker', route: '/claimtrack' },
    { num: '07', title: 'Call Operations Dashboard', route: '/claims_dashboard' },
    { num: '08', title: 'Technical Architecture Deck', route: '/auto_claims_technical_presentation' },
    { num: '09', title: 'Carrier & TPA Solutions', route: '/claims_tpa_carriers' },
    { num: '10', title: 'Advisory & Deployment Sprints', route: '/claims_advisory_sprints' },
    { num: '11', title: 'Interactive Claims Demo', route: '/claims_demo' },
    { num: '12', title: 'UAT Human Reviewed Calls', route: '/uat_human_reviewed_calls' },
    { num: '13', title: 'UAT Bot-to-Human & OSINT', route: '/uat_bot_to_human_calls' },
    { num: '14', title: 'Privacy Policy', route: '/privacy' },
    { num: '15', title: 'Contact & Inquiries', route: '/contact' },
    { num: '16', title: 'Operations Audit Booking', route: '/consultations' },
    { num: '17', title: 'SMS Opt-In', route: '/sms-opt-in' },
    { num: '18', title: 'SMS Terms of Service', route: '/sms-terms' },
    { num: '19', title: 'Provisioning Success', route: '/success' },
    { num: '20', title: 'Provisioning Cancelled', route: '/cancel' }
  ];

  // Determine current page index
  let currentPath = window.location.pathname.replace(/\.html$/, '');
  if (currentPath.endsWith('/')) currentPath = currentPath.slice(0, -1);
  if (currentPath === '') currentPath = '/';

  let currentIndex = claimsSequence.findIndex(item => item.route === currentPath);
  if (currentIndex === -1) {
    const fileBase = window.location.pathname.split('/').pop().replace(/\.html$/, '');
    currentIndex = claimsSequence.findIndex(item => item.route.replace('/', '') === fileBase);
  }
  if (currentIndex === -1) currentIndex = 0;

  const prevItem = claimsSequence[(currentIndex - 1 + claimsSequence.length) % claimsSequence.length];
  const nextItem = claimsSequence[(currentIndex + 1) % claimsSequence.length];

  // Inject Styles
  const style = document.createElement('style');
  style.id = 'aa-claims-nav-styles';
  style.textContent = `
    .aa-claims-header-bar {
      position: sticky;
      top: 0;
      z-index: 99999;
      background: rgba(10, 15, 29, 0.95);
      backdrop-filter: blur(16px);
      border-bottom: 1px solid rgba(59, 130, 246, 0.3);
      padding: 10px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
    }
    .aa-claims-nav-left {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .aa-claims-logo {
      display: flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      color: #FFFFFF;
      font-weight: 800;
      font-size: 17px;
    }
    .aa-claims-logo-img {
      height: 34px;
      width: auto;
      border-radius: 6px;
    }
    .aa-claims-badge {
      background: rgba(59, 130, 246, 0.2);
      color: #60a5fa;
      border: 1px solid rgba(59, 130, 246, 0.4);
      padding: 3px 10px;
      border-radius: 20px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .aa-claims-jump-container {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .aa-claims-select {
      background: #0f172a;
      color: #ffffff;
      border: 1px solid #3b82f6;
      border-radius: 8px;
      padding: 6px 14px;
      font-size: 13px;
      font-weight: 600;
      outline: none;
      cursor: pointer;
      box-shadow: 0 2px 8px rgba(0,0,0,0.3);
    }
    .aa-claims-select option {
      background: #090e1a;
      color: #ffffff;
    }
    .aa-claims-btn {
      background: rgba(255, 255, 255, 0.1);
      color: #ffffff;
      border: 1px solid rgba(255, 255, 255, 0.2);
      padding: 6px 14px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 700;
      text-decoration: none;
      transition: all 0.2s ease;
      white-space: nowrap;
      cursor: pointer;
    }
    .aa-claims-btn:hover {
      background: #3b82f6;
      border-color: #3b82f6;
      transform: translateY(-1px);
    }
    .aa-claims-btn-primary {
      background: linear-gradient(135deg, #3b82f6, #1d4ed8);
      border-color: #3b82f6;
    }
    .aa-lang-toggle-btn {
      background: rgba(59, 130, 246, 0.2);
      border: 1px solid #3b82f6;
      color: #ffffff;
      padding: 6px 12px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 6px;
      transition: all 0.2s ease;
    }
    .aa-lang-toggle-btn:hover {
      background: #3b82f6;
    }
    @media (max-width: 768px) {
      .aa-claims-header-bar {
        flex-direction: column;
        align-items: stretch;
      }
      .aa-claims-jump-container {
        justify-content: space-between;
        flex-wrap: wrap;
      }
    }
  `;
  document.head.appendChild(style);

  // Create Header Container
  const header = document.createElement('div');
  header.className = 'aa-claims-header-bar';

  let optionsHTML = '';
  claimsSequence.forEach((item, idx) => {
    const selected = idx === currentIndex ? 'selected' : '';
    optionsHTML += `<option value="${item.route}" ${selected}>${item.num}. ${item.title}</option>`;
  });

  const savedLang = localStorage.getItem('aa_preferred_lang') || 'EN';

  header.innerHTML = `
    <div class="aa-claims-nav-left">
      <a href="/" class="aa-claims-logo">
        <div style="width:28px;height:28px;background:linear-gradient(135deg,#3b82f6,#172554);border-radius:6px;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:14px;border:1px solid rgba(255,255,255,0.2);flex-shrink:0;">⚡</div>
        <span>AgentAngel.io</span>
      </a>
    </div>

    <div class="aa-claims-jump-container">
      <button class="aa-lang-toggle-btn" id="aaLangFlipNavBtn" onclick="window.flipLanguageGlobal()">
        🌐 <span id="aaLangNavLabel">${savedLang === 'ES' ? '🇪🇸 Español (ES)' : '🇺🇸 English (EN)'}</span>
      </button>

      <a href="${prevItem.route}" class="aa-claims-btn">← ${prevItem.num}. Prev</a>
      
      <select class="aa-claims-select" id="aa-claims-page-jump-select">
        ${optionsHTML}
      </select>

      <a href="${nextItem.route}" class="aa-claims-btn aa-claims-btn-primary">Next: ${nextItem.num} →</a>
    </div>
  `;

  document.body.insertBefore(header, document.body.firstChild);

  // Jump Event Listener
  document.getElementById('aa-claims-page-jump-select').addEventListener('change', function(e) {
    window.location.href = e.target.value;
  });

  // Global Language Flip Dispatcher
  window.flipLanguageGlobal = function() {
    const current = localStorage.getItem('aa_preferred_lang') || 'EN';
    const next = current === 'EN' ? 'ES' : 'EN';
    localStorage.setItem('aa_preferred_lang', next);
    
    const label = document.getElementById('aaLangNavLabel');
    if (label) label.textContent = next === 'ES' ? '🇪🇸 Español (ES)' : '🇺🇸 English (EN)';

    if (window.onLanguageFlipped) {
      window.onLanguageFlipped(next);
    } else {
      // Reload or trigger custom dispatch
      window.dispatchEvent(new CustomEvent('aa_lang_changed', { detail: { lang: next } }));
    }
  };
})();
