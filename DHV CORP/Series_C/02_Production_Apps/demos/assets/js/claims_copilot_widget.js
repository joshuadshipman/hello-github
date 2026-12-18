/**
 * AIAgentAngel.com — AxiRate™ Claims & Workspace Co-Pilot
 * Context-aware assistant for the Customer & Interactive Demo Claims Console.
 * Searches live claims on the page (DEMO_BOT_CALLS) AND answers carrier/TPA integration,
 * compliance (TX Ins. Code §4101), ACORD 125/901 export, and pilot onboarding questions.
 */
(function() {
  if (window.__AxiRateCopilotLoaded || document.getElementById('aa-chat-widget-wrapper')) return;
  window.__AxiRateCopilotLoaded = true;

  function initCopilot() {
    if (document.getElementById('aa-chat-widget-wrapper')) return;
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', initCopilot);
      return;
    }

    const style = document.createElement('style');
    style.id = 'aa-webchat-styles';
    style.textContent = `
      .aa-chat-widget-wrapper {
        position: fixed;
        bottom: 20px;
        right: 20px;
        z-index: 99999;
        font-family: var(--sans, 'Public Sans', -apple-system, sans-serif);
        display: flex;
        flex-direction: column;
        align-items: flex-end;
      }
      .aa-chat-bubble-popover {
        background: #FFFFFF;
        color: #0F172A;
        border-radius: 14px;
        padding: 10px 14px;
        box-shadow: 0 10px 28px rgba(23, 37, 84, 0.18);
        display: flex;
        align-items: center;
        gap: 10px;
        margin-bottom: 10px;
        cursor: pointer;
        border: 1px solid #BFDBFE;
        border-left: 4px solid #2563EB;
        max-width: 350px;
        transition: transform 0.15s ease, box-shadow 0.15s ease;
      }
      .aa-chat-bubble-popover:hover {
        transform: translateY(-2px);
        box-shadow: 0 14px 32px rgba(23, 37, 84, 0.24);
      }
      .aa-copilot-badge-icon {
        width: 36px;
        height: 36px;
        border-radius: 10px;
        background: #EFF6FF;
        border: 1px solid #93C5FD;
        color: #1D4ED8;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        font-weight: 800;
        font-size: 13px;
      }
      .aa-bubble-headline {
        font-weight: 700;
        font-size: 12.5px;
        color: #172554;
        line-height: 1.35;
      }
      .aa-bubble-subline {
        font-size: 11px;
        color: #64748B;
        margin-top: 2px;
      }
      .aa-bubble-close-btn {
        background: transparent;
        border: none;
        color: #94A3B8;
        font-size: 16px;
        line-height: 1;
        padding: 4px;
        cursor: pointer;
        align-self: flex-start;
      }
      .aa-bubble-close-btn:hover { color: #0F172A; }
      .aa-chat-trigger-btn {
        height: 46px;
        padding: 0 18px;
        border-radius: 999px;
        background: #172554;
        color: #FFFFFF;
        border: 1px solid #3B82F6;
        box-shadow: 0 8px 24px rgba(23, 37, 84, 0.32);
        display: inline-flex;
        align-items: center;
        gap: 8px;
        cursor: pointer;
        font-weight: 700;
        font-size: 13px;
        transition: all 0.15s ease;
      }
      .aa-chat-trigger-btn:hover {
        background: #1D4ED8;
        transform: translateY(-1px);
      }
      .aa-chat-modal {
        position: fixed;
        bottom: 78px;
        right: 20px;
        width: 410px;
        max-width: calc(100vw - 32px);
        height: 560px;
        max-height: calc(100vh - 110px);
        background: #FFFFFF;
        border: 1px solid #CBD5E1;
        border-radius: 16px;
        box-shadow: 0 24px 48px rgba(15, 23, 42, 0.26);
        display: none;
        flex-direction: column;
        overflow: hidden;
        z-index: 100000;
      }
      .aa-chat-modal.active { display: flex; }
      .aa-modal-header {
        background: #172554;
        color: #FFFFFF;
        padding: 14px 16px;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .aa-modal-body {
        flex: 1;
        padding: 14px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 10px;
        background: #F8FAFC;
      }
      .aa-msg {
        max-width: 90%;
        font-size: 12.5px;
        line-height: 1.5;
        padding: 10px 13px;
        border-radius: 12px;
      }
      .aa-msg.bot {
        background: #FFFFFF;
        color: #0F172A;
        border: 1px solid #E2E8F0;
        align-self: flex-start;
        box-shadow: 0 1px 2px rgba(0,0,0,0.03);
      }
      .aa-msg.user {
        background: #2563EB;
        color: #FFFFFF;
        align-self: flex-end;
        font-weight: 500;
      }
      .aa-quick-prompts {
        padding: 8px 12px;
        background: #EFF6FF;
        border-top: 1px solid #BFDBFE;
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
      }
      .aa-quick-btn {
        background: #FFFFFF;
        border: 1px solid #93C5FD;
        color: #1D4ED8;
        padding: 5px 10px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        transition: all 0.15s ease;
      }
      .aa-quick-btn:hover {
        background: #2563EB;
        color: #FFFFFF;
        border-color: #2563EB;
      }
      .aa-input-area {
        padding: 10px 12px;
        background: #FFFFFF;
        border-top: 1px solid #E2E8F0;
        display: flex;
        gap: 8px;
      }
      .aa-chat-input {
        flex: 1;
        background: #F8FAFC;
        border: 1px solid #CBD5E1;
        border-radius: 8px;
        padding: 8px 12px;
        color: #0F172A;
        font-size: 12.5px;
        outline: none;
      }
      .aa-chat-input:focus { border-color: #2563EB; background: #FFFFFF; }
      .aa-send-btn {
        background: #1D4ED8;
        color: #FFFFFF;
        border: none;
        border-radius: 8px;
        padding: 8px 14px;
        font-weight: 700;
        font-size: 12.5px;
        cursor: pointer;
      }
      .aa-send-btn:hover { background: #1E40AF; }
    `;
    document.head.appendChild(style);

    const wrapper = document.createElement('div');
    wrapper.id = 'aa-chat-widget-wrapper';
    wrapper.className = 'aa-chat-widget-wrapper';
    wrapper.innerHTML = `
      <div class="aa-chat-bubble-popover" id="aa-popover-bubble">
        <div class="aa-copilot-badge-icon" title="AxiRate™ Workspace Co-Pilot">AI</div>
        <div style="flex:1;">
          <div class="aa-bubble-headline" id="aa-bubble-headline">Need to query these 50 claims or inspect active flags?</div>
          <div class="aa-bubble-subline">AxiRate™ Claims Co-Pilot &bull; Searches Live Claims &amp; Carrier Specs</div>
        </div>
        <button class="aa-bubble-close-btn" id="aa-popover-close-btn" title="Dismiss">×</button>
      </div>

      <button class="aa-chat-trigger-btn" id="aa-chat-trigger-btn" type="button">
        <span style="width:8px;height:8px;border-radius:50%;background:#34D399;display:inline-block;"></span>
        <span>Ask AxiRate™ Claims Co-Pilot</span>
      </button>

      <div class="aa-chat-modal" id="aa-chat-modal">
        <div class="aa-modal-header">
          <div>
            <div style="font-size:13.5px;font-weight:800;color:#60A5FA;">AI Agent Angel<span style="color:#FFF;">.com™ Co-Pilot</span></div>
            <div style="font-size:11px;color:#CBD5E1;">Searches Active Claims Queue + Carrier Integration &amp; Pilot Specs</div>
          </div>
          <button type="button" id="aa-modal-close-btn" style="background:none;border:none;color:#CBD5E1;font-size:20px;cursor:pointer;">×</button>
        </div>

        <div class="aa-modal-body" id="aa-modal-body">
          <div class="aa-msg bot">
            <strong>AxiRate™ Workspace Co-Pilot:</strong> You are viewing the live Claims Intake &amp; Audit Console. Unlike a generic landing bot, I can search <strong>both</strong>:
            <ul style="margin:6px 0 6px 18px;padding:0;">
              <li><strong>Live Claim Files on This Screen:</strong> Ask why the selected claim was flagged, search by Claim # (e.g. <code>FNOL-3001</code>), caller name, or list all SIU / Bodily Injury flags.</li>
              <li><strong>Next Step in Your Evaluation:</strong> Inspect ACORD 125 / Guidewire JSON payloads, 108-rule compliance rubrics, or configure a 14-day Carrier/TPA Pilot.</li>
            </ul>
          </div>
        </div>

        <div class="aa-quick-prompts">
          <button type="button" class="aa-quick-btn" onclick="window.aaSendQuick('Explain flags on current selected claim')">🚩 Explain Current Claim Flag</button>
          <button type="button" class="aa-quick-btn" onclick="window.aaSendQuick('List all flagged claims in this queue')">🔍 List All Flagged Claims</button>
          <button type="button" class="aa-quick-btn" onclick="window.aaSendQuick('Show ACORD 125 & Guidewire JSON integration')">📄 ACORD 125 / Guidewire JSON</button>
          <button type="button" class="aa-quick-btn" onclick="window.aaSendQuick('How do we start a Carrier or TPA Pilot?')">🚀 Start Carrier Pilot</button>
        </div>

        <div class="aa-input-area">
          <input type="text" class="aa-chat-input" id="aa-chat-input" placeholder="Search claim # (FNOL-3001), flags, ACORD 125, or pilot..." onkeydown="if(event.key==='Enter') window.aaSendMessage();">
          <button type="button" class="aa-send-btn" onclick="window.aaSendMessage();">Ask</button>
        </div>
      </div>
    `;
    document.body.appendChild(wrapper);

    const popover = document.getElementById('aa-popover-bubble');
    const popoverClose = document.getElementById('aa-popover-close-btn');
    const trigger = document.getElementById('aa-chat-trigger-btn');
    const modal = document.getElementById('aa-chat-modal');
    const modalClose = document.getElementById('aa-modal-close-btn');
    const modalBody = document.getElementById('aa-modal-body');
    const chatInput = document.getElementById('aa-chat-input');

    function toggleModal() {
      modal.classList.toggle('active');
      if (modal.classList.contains('active')) {
        if (popover) popover.style.display = 'none';
        chatInput.focus();
      }
    }

    if (popover) {
      popover.addEventListener('click', function(e) {
        if (e.target !== popoverClose) toggleModal();
      });
    }
    if (popoverClose) {
      popoverClose.addEventListener('click', function(e) {
        e.stopPropagation();
        popover.style.display = 'none';
      });
    }
    if (trigger) trigger.addEventListener('click', toggleModal);
    if (modalClose) modalClose.addEventListener('click', toggleModal);

    window.openCopilotWithPrompt = function(promptText) {
      if (!modal.classList.contains('active')) toggleModal();
      if (promptText) {
        chatInput.value = promptText;
        window.aaSendMessage();
      }
    };

    window.aaSendQuick = function(promptText) {
      if (!modal.classList.contains('active')) toggleModal();
      chatInput.value = promptText;
      window.aaSendMessage();
    };

    window.aaSendMessage = function() {
      const text = (chatInput.value || '').trim();
      if (!text) return;

      const userDiv = document.createElement('div');
      userDiv.className = 'aa-msg user';
      userDiv.textContent = text;
      modalBody.appendChild(userDiv);
      chatInput.value = '';
      modalBody.scrollTop = modalBody.scrollHeight;

      const q = text.toLowerCase();
      const callsObj = window.DEMO_BOT_CALLS || {};
      const activeRef = window.currentCallRef || Object.keys(callsObj)[0] || 'FNOL-3001';
      const activeCall = callsObj[activeRef];

      let replyHtml = '';

      const matchedCallId = Object.keys(callsObj).find(id => {
        const c = callsObj[id];
        return q.includes(id.toLowerCase()) || (c.caller && q.includes(c.caller.toLowerCase().split(' ')[0].replace(/[^a-z]/g, '')));
      });

      if (q.includes('current') || q.includes('this claim') || q.includes('active claim') || q.includes('explain flag')) {
        if (activeCall) {
          const flagsHtml = (activeCall.flags && activeCall.flags.length > 0)
            ? activeCall.flags.map(f => `<div style="margin-top:6px;padding:6px 8px;background:#FEF2F2;border-left:3px solid #DC2626;border-radius:4px;"><strong>${f.rule}:</strong> ${f.q}<br><span style="color:#475569;font-size:11.5px;">${f.detail}</span></div>`).join('')
            : '<div style="margin-top:6px;color:#047857;font-weight:700;">✓ 100% Clean Intake — Zero discrepancy flags triggered.</div>';
          replyHtml = `<strong>Active Claim Analysis (${activeCall.ref} &bull; ${activeCall.caller}):</strong><br>
            &bull; <strong>Scenario:</strong> ${activeCall.type}<br>
            &bull; <strong>Intake Completeness:</strong> ${activeCall.completeness}%<br>
            &bull; <strong>Reported Damages / Injury:</strong> ${activeCall.damages || 'TBD'} / ${activeCall.injury || 'None'}
            ${flagsHtml}`;
        }
      } else if (matchedCallId && callsObj[matchedCallId]) {
        const c = callsObj[matchedCallId];
        const flagCount = (c.flags && c.flags.length) || 0;
        replyHtml = `<strong>Found Claim ${c.ref} (${c.caller}):</strong><br>
          &bull; <strong>Loss Type:</strong> ${c.type}<br>
          &bull; <strong>Status:</strong> ${c.chipText} (${flagCount} flag${flagCount === 1 ? '' : 's'}, ${c.completeness}% score)<br>
          ${flagCount > 0 ? '<div style="margin-top:4px;color:#DC2626;font-weight:600;">Flag: ' + c.flags[0].rule + ' — ' + c.flags[0].q + '</div>' : ''}
          <button type="button" onclick="renderCall('${c.ref}')" style="margin-top:8px;background:#1D4ED8;color:#FFF;border:none;padding:5px 10px;border-radius:6px;font-size:11.5px;font-weight:700;cursor:pointer;">Open ${c.ref} in Console →</button>`;
      } else if (q.includes('list all flagged') || q.includes('which claims') || q.includes('flagged claims') || q.includes('discrepanc')) {
        const flaggedList = Object.values(callsObj).filter(c => c.status === 'flagged').slice(0, 6);
        replyHtml = `<strong>Flagged Claims in Active Queue (${Object.values(callsObj).filter(c => c.status === 'flagged').length} total):</strong><br>` +
          flaggedList.map(c => `<div style="margin-top:5px;padding-bottom:4px;border-bottom:1px solid #E2E8F0;display:flex;justify-content:space-between;align-items:center;">
            <span><strong>${c.ref}</strong> (${c.caller}) — <span style="color:#DC2626;font-weight:600;">${c.chipText}</span></span>
            <button type="button" onclick="renderCall('${c.ref}')" style="background:#EFF6FF;color:#1D4ED8;border:1px solid #93C5FD;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:700;cursor:pointer;">Inspect</button>
          </div>`).join('');
      } else if (q.includes('acord') || q.includes('guidewire') || q.includes('duck creek') || q.includes('export') || q.includes('json')) {
        replyHtml = `<strong>ACORD 125 / 901 &amp; Guidewire ClaimCenter Integration:</strong><br>
          Every completed intake generates a preliminary <strong>ACORD 125/901 JSON &amp; PDF packet</strong> stamped <code>Record Type: Preliminary</code> (TX Ins. Code §4101).<br><br>
          <button type="button" onclick="exportAcordDemo()" style="background:#059669;color:#FFF;border:none;padding:6px 12px;border-radius:6px;font-size:11.5px;font-weight:700;cursor:pointer;">📄 Preview ACORD 125 Packet for ${activeRef}</button>`;
      } else if (q.includes('pilot') || q.includes('onboard') || q.includes('pricing') || q.includes('start') || q.includes('next step')) {
        replyHtml = `<strong>Next Step in Your Customer Journey — 14-Day Carrier / TPA Pilot:</strong><br>
          1. <strong>Rulebook Ingestion (Day 1):</strong> Upload your carrier's SOPs to configure custom AxiRate™ audit flags.<br>
          2. <strong>Dedicated DID / SIP Trunk (Day 2):</strong> Provision after-hours/CAT surge FNOL or shadow call auditing.<br>
          3. <strong>Live Dashboard &amp; Webhook Sync (Day 3):</strong> Push preliminary ACORD packets to your CMS.<br><br>
          <a href="01_Core_Home_Pages/pricing.html" style="display:inline-block;background:#1D4ED8;color:#FFF;text-decoration:none;padding:6px 12px;border-radius:6px;font-size:11.5px;font-weight:700;">Configure Carrier Pilot &amp; Pricing →</a>`;
      } else {
        replyHtml = `I searched the <strong>${Object.keys(callsObj).length} active claims</strong> on this dashboard and our Carrier/TPA integration specs.<br><br>
          Currently viewing <strong>${activeRef}</strong> (${activeCall ? activeCall.caller + ' — ' + activeCall.type : ''}). Try asking:<br>
          &bull; <em>"Explain flags on current selected claim"</em><br>
          &bull; <em>"List all flagged claims in this queue"</em><br>
          &bull; <em>"Show ACORD 125 &amp; Guidewire JSON integration"</em>`;
      }

      setTimeout(function() {
        const botDiv = document.createElement('div');
        botDiv.className = 'aa-msg bot';
        botDiv.innerHTML = replyHtml;
        modalBody.appendChild(botDiv);
        modalBody.scrollTop = modalBody.scrollHeight;
      }, 220);
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCopilot);
  } else {
    initCopilot();
  }
})();
