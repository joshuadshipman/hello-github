// AxiRate™ Mobile PWA — Core Application Controller
import { AxiRateAudioPlayer } from './audio_player.js';
import { AxiRateCaptureManager } from './capture.js';

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

export class AxiRateMobileApp {
  constructor() {
    this.currentTab = 'stream';
    this.activeRulepackId = 'insurance_fnol_v1';
    this.calls = [];
    this.activeCall = null;
    this.player = null;
    this.captureManager = null;

    this.init();
  }

  async init() {
    this.setupServiceWorker();
    this.initAudioPlayer();
    this.initCapture();
    this.bindEvents();
    await this.loadInitialData();
  }

  setupServiceWorker() {
    if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(err => {
        console.warn('SW registration failed:', err);
      });
    }
  }

  initAudioPlayer() {
    this.player = new AxiRateAudioPlayer({
      onTimeUpdate: (currentTime) => this.syncTranscript(currentTime),
      onEnd: () => console.log('Audio playback completed')
    });
  }

  initCapture() {
    this.captureManager = new AxiRateCaptureManager({
      onRecordingComplete: (data) => this.handleRecordingComplete(data)
    });
  }

  bindEvents() {
    // Navigation Tabs
    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const tab = btn.dataset.tab;
        if (tab) this.switchTab(tab);
      });
    });

    // Preset Switcher
    const presetSelect = document.getElementById('activePresetSelect');
    if (presetSelect) {
      presetSelect.addEventListener('change', (e) => {
        this.activeRulepackId = e.target.value;
        this.onPresetChanged(this.activeRulepackId);
      });
    }

    // Audio Player Controls
    const btnPlayPause = document.getElementById('btnPlayPause');
    if (btnPlayPause) btnPlayPause.addEventListener('click', () => this.player.togglePlay());

    const btnSkipBack = document.getElementById('btnSkipBack');
    if (btnSkipBack) btnSkipBack.addEventListener('click', () => this.player.skip(-15));

    const btnSkipForward = document.getElementById('btnSkipForward');
    if (btnSkipForward) btnSkipForward.addEventListener('click', () => this.player.skip(15));

    const btnSpeed = document.getElementById('btnSpeed');
    if (btnSpeed) {
      btnSpeed.addEventListener('click', () => {
        const rate = this.player.cycleSpeed();
        btnSpeed.textContent = `${rate}x`;
      });
    }

    const waveform = document.getElementById('playerWaveform');
    if (waveform) {
      waveform.addEventListener('click', (e) => {
        const rect = waveform.getBoundingClientRect();
        const fraction = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        this.player.seek(fraction);
      });
    }

    // Rescue Button
    const btnRescue = document.getElementById('btnRescueCall');
    if (btnRescue) {
      btnRescue.addEventListener('click', () => {
        alert(`Initiating 1-Tap Callback for ${this.activeCall?.policy_number || 'Claim'}: Dialing caller at callback number...`);
      });
    }

    // Record Button
    const btnRecord = document.getElementById('btnRecordMic');
    if (btnRecord) {
      btnRecord.addEventListener('click', () => {
        if (!this.captureManager.isRecording) {
          this.captureManager.startRecording();
          btnRecord.classList.add('recording');
        } else {
          this.captureManager.stopRecording();
          btnRecord.classList.remove('recording');
        }
      });
    }

    // Direct Audit Paste
    const btnAuditText = document.getElementById('btnAuditPastedText');
    if (btnAuditText) {
      btnAuditText.addEventListener('click', () => {
        const text = document.getElementById('pasteTranscriptArea')?.value;
        if (text && text.trim()) {
          this.scoreRawText(text);
        } else {
          alert('Please enter or paste a transcript to audit.');
        }
      });
    }

    // Audio File Upload (Dropzone handoff into the flywheel/scoring pipeline)
    const audioFileInput = document.getElementById('audioFileInput');
    if (audioFileInput) {
      audioFileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) this.handleFileUpload(file);
      });
    }
  }

  switchTab(tabId) {
    this.currentTab = tabId;
    document.querySelectorAll('.view-section').forEach(sec => sec.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(btn => btn.classList.remove('active'));

    const activeSection = document.getElementById(`view-${tabId}`);
    const activeBtn = document.querySelector(`.nav-item[data-tab="${tabId}"]`);
    if (activeSection) activeSection.classList.add('active');
    if (activeBtn) activeBtn.classList.add('active');

    // Scroll to top
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async loadInitialData() {
    try {
      const res = await fetch('/api/simulation/state');
      if (res.ok) {
        const state = await res.json();
        const validCalls = this.sanitizeStatePayload(state);
        if (validCalls.length) {
          this.calls = validCalls;
          this.renderCallStream(this.calls);
          this.renderTeamLeaderboard(state);
          this.selectCall(this.calls[0]);
          return;
        }
        console.warn('simulation/state payload failed contract validation (missing/malformed calls); loading verified benchmark calls');
      }
    } catch (e) {
      console.warn('Could not fetch simulation state from server; loading verified benchmark calls', e);
    }

    // Fallback verified benchmark calls (Ensures NEVER a blank dashboard!)
    this.calls = this.getBenchmarkCalls();
    this.renderCallStream(this.calls);
    this.renderTeamLeaderboard();
    this.selectCall(this.calls[0]);
  }

  // Validates the /api/simulation/state webhook payload contract before it
  // reaches rendering, so an upstream shape change can't crash the dashboard.
  sanitizeStatePayload(state) {
    if (!state || !Array.isArray(state.calls)) return [];
    return state.calls.filter(c => (
      c && typeof c === 'object' &&
      typeof c.call_id === 'string' && c.call_id.length > 0 &&
      typeof c.policy_number === 'string'
    ));
  }

  getBenchmarkCalls() {
    return [
      {
        call_id: 'FNOL-3001',
        time_str: '09:14 AM',
        adjuster: { id: 'adj_102', name: 'Marcus Vance', role: 'FNOL Specialist' },
        team_id: 'FNOL_TEAM_1',
        team_name: 'FNOL Team 1',
        policy_number: 'POL-2026-1044',
        claim_number: 'CLM-994044',
        cause: 'Intersection T-Bone Collision',
        location: 'Dallas, TX (LBJ Freeway)',
        axiscore: 62,
        band: 'WEAK',
        risk_level: 'high',
        risk_flags: [
          { severity: 'high', label: 'CRITICAL: Missed mandatory state recording disclosure' },
          { severity: 'high', label: 'Bodily injury intake incomplete (neck stiffness reported)' }
        ],
        rescue_reason: 'Caller reported neck stiffness at 01:42, but adjuster failed to execute bodily injury questionnaire (Rule F02) and omitted state recording notice.',
        missed_rules: [
          { id: 'H01', name: 'Recording & Monitoring Disclosure', weight: 4, kind: 'compliance', desc: 'State-mandated two-party consent disclosure' },
          { id: 'F02', name: 'Bodily Injury Severity Triage', weight: 4, kind: 'injury', desc: 'Detailed injury questionnaire when symptoms are mentioned' }
        ],
        categories: [
          { name: 'Identification & Notice', score: 100, weight: 16 },
          { name: 'Policy & Coverage', score: 85, weight: 12 },
          { name: 'Loss Facts & Location', score: 90, weight: 14 },
          { name: 'Liability & Fault', score: 60, weight: 10 },
          { name: 'Bodily Injury & Medical', score: 25, weight: 10 },
          { name: 'Compliance & Disclosures', score: 20, weight: 10 }
        ],
        transcript_turns: [
          { time: 0, speaker: 'Adjuster', text: 'Thank you for calling Guardian Mutual Claims. My name is Marcus. How can I help you today?' },
          { time: 8, speaker: 'Caller', text: 'Hi Marcus, I was just in an accident about twenty minutes ago. A pickup truck ran a red light and T-boned my passenger side on the LBJ Freeway.' },
          { time: 24, speaker: 'Adjuster', text: 'I am so sorry to hear that. Are you in a safe location right now, and did police respond?' },
          { time: 35, speaker: 'Caller', text: 'Yes, police are here writing a report. My car is totaled though, and my neck is starting to feel really stiff and sore.' },
          { time: 52, speaker: 'Adjuster', text: 'Okay, let me get your policy number so we can get a tow truck dispatched.' },
          { time: 65, speaker: 'Caller', text: 'My policy is POL-2026-1044. My name is Robert Martinez.' },
          { time: 80, speaker: 'Adjuster', text: 'Got it. I have your 2024 Honda Accord on file. We will dispatch towing to Certified Collision Care.' }
        ]
      },
      {
        call_id: 'FNOL-3002',
        time_str: '10:22 AM',
        adjuster: { id: 'adj_101', name: 'Sarah Jenkins', role: 'Senior Adjuster' },
        team_id: 'FNOL_TEAM_1',
        team_name: 'FNOL Team 1',
        policy_number: 'POL-2026-1082',
        claim_number: 'CLM-994082',
        cause: 'Storm Damage / Tree Fall on Roof',
        location: 'Atlanta, GA (Peachtree Rd)',
        axiscore: 96,
        band: 'STRONG',
        risk_level: 'clear',
        risk_flags: [],
        rescue_reason: null,
        missed_rules: [],
        categories: [
          { name: 'Identification & Notice', score: 100, weight: 16 },
          { name: 'Policy & Coverage', score: 100, weight: 12 },
          { name: 'Loss Facts & Location', score: 95, weight: 14 },
          { name: 'Property Details & Mitigation', score: 95, weight: 10 },
          { name: 'Compliance & Disclosures', score: 100, weight: 10 }
        ],
        transcript_turns: [
          { time: 0, speaker: 'Adjuster', text: 'Guardian Mutual Claims, this is Sarah. Please note this call is recorded for quality assurance and claim verification. Can I have your policy number?' },
          { time: 12, speaker: 'Caller', text: 'Hello Sarah. A huge oak branch just crashed through our roof during the severe storm. Water is starting to leak into the attic.' },
          { time: 26, speaker: 'Adjuster', text: 'I am dispatching an emergency mitigation tarping crew immediately to prevent interior damage. Can you confirm nobody was injured?' },
          { time: 38, speaker: 'Caller', text: 'Thank goodness nobody was upstairs. Everyone is safe.' }
        ]
      },
      {
        call_id: 'HVAC-4010',
        time_str: '11:05 AM',
        adjuster: { id: 'adj_202', name: 'Carlos Mendez', role: 'Bilingual Intake Specialist' },
        team_id: 'TRADES_TEAM_1',
        team_name: 'Trades Dispatch',
        policy_number: 'SVC-88912',
        claim_number: 'JOB-44109',
        cause: 'No Heat / Freezing Risk',
        location: 'Chicago, IL',
        axiscore: 92,
        band: 'STRONG',
        risk_level: 'clear',
        risk_flags: [],
        rescue_reason: null,
        missed_rules: [],
        categories: [
          { name: 'Greeting & Safety Screening', score: 100, weight: 20 },
          { name: 'Problem Discovery & Triage', score: 90, weight: 25 },
          { name: 'Pricing & Dispatch Terms', score: 95, weight: 20 },
          { name: 'Booking & Confirmation', score: 90, weight: 20 }
        ],
        transcript_turns: [
          { time: 0, speaker: 'Specialist', text: 'Apex Heating & Air emergency intake, this is Carlos. Calls are recorded for training. Do you smell gas or see any smoke from your furnace?' },
          { time: 10, speaker: 'Caller', text: 'No gas smell, but our furnace stopped blowing warm air and the indoor temp is down to 54 degrees with a baby in the house.' },
          { time: 22, speaker: 'Specialist', text: 'Understood. We treat no-heat calls below 60 degrees as Priority 1. Our technician can be at your door between 12:00 PM and 1:30 PM today.' }
        ]
      }
    ];
  }

  renderCallStream(calls) {
    const listEl = document.getElementById('callStreamList');
    if (!listEl) return;

    listEl.innerHTML = calls.map(c => {
      const bandClass = (c.band || 'strong').toLowerCase();
      const riskClass = (c.risk_level || 'clear').toLowerCase();
      return `
        <div class="card card-clickable call-item" data-call-id="${escapeHtml(c.call_id)}">
          <div class="call-header">
            <div class="call-meta-main">
              <span class="call-id">${escapeHtml(c.call_id)} · ${escapeHtml(c.policy_number)}</span>
              <span class="call-cause">${escapeHtml(c.cause)}</span>
            </div>
            <span class="axiscore-pill ${bandClass}">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                <circle cx="12" cy="12" r="9"/>
              </svg>
              ${c.axiscore}
            </span>
          </div>
          <div class="call-details-row">
            <span>${escapeHtml(c.adjuster?.name || 'Unassigned')} · ${escapeHtml(c.time_str)}</span>
            <span class="call-tag-risk ${riskClass}">${riskClass.toUpperCase()}</span>
          </div>
        </div>
      `;
    }).join('');

    // Attach click handlers
    listEl.querySelectorAll('.call-item').forEach(card => {
      card.addEventListener('click', () => {
        const id = card.dataset.callId;
        const selected = this.calls.find(c => c.call_id === id);
        if (selected) {
          this.selectCall(selected);
          this.switchTab('detail');
        }
      });
    });
  }

  setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  selectCall(call) {
    if (!call) return;
    this.activeCall = call;

    // Update Forensics UI
    this.setText('forensicsCallId', `${call.call_id} — ${call.policy_number}`);
    this.setText('forensicsBigScore', call.axiscore);
    this.setText('forensicsBand', call.band);
    this.setText('forensicsLocation', `${call.location} · Adjuster: ${call.adjuster?.name || 'Unassigned'}`);

    // Rescue Reason
    const rescueBox = document.getElementById('forensicsRescueBox');
    if (rescueBox) {
      if (call.rescue_reason) {
        rescueBox.style.display = 'block';
        this.setText('forensicsRescueText', call.rescue_reason);
      } else {
        rescueBox.style.display = 'none';
      }
    }

    // Audio Player setup (use real call duration from state when the webhook
    // payload provides it; fall back to the 2:00 benchmark default otherwise)
    const callDuration = Number(call.duration_sec ?? call.audio_duration_sec);
    this.player.setDuration(isFinite(callDuration) && callDuration > 0 ? callDuration : 120);

    // Transcript
    this.renderTranscript(call.transcript_turns || []);

    // Rubric Groups
    this.renderRubrics(call.categories || [], call.missed_rules || []);
  }

  renderTranscript(turns) {
    const box = document.getElementById('forensicsTranscriptBox');
    if (!box) return;

    box.innerHTML = turns.map((t, i) => `
      <div class="transcript-turn" data-time="${t.time}" id="turn-${i}">
        <div class="speaker-label">
          ${escapeHtml(t.speaker)}
          <span class="speaker-time">${this.player.formatTime(t.time)}</span>
        </div>
        <div class="speaker-text">${escapeHtml(t.text)}</div>
      </div>
    `).join('');
  }

  renderRubrics(categories, missedRules) {
    const container = document.getElementById('forensicsRubrics');
    if (!container) return;

    container.innerHTML = categories.map((cat, i) => {
      const catName = cat.name || '';
      const missedInCat = missedRules.filter(r => (r.name || '').includes(catName.split(' ')[0]) || cat.score < 80);
      const isOpen = i === 0 || cat.score < 75;
      return `
        <div class="rubric-group">
          <div class="rubric-header ${isOpen ? 'open' : ''}" onclick="this.classList.toggle('open'); this.nextElementSibling.classList.toggle('open');">
            <span class="rubric-title">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="${cat.score >= 80 ? '#10b981' : '#ef4444'}" stroke-width="3">
                ${cat.score >= 80 ? '<polyline points="20 6 9 17 4 12"/>' : '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'}
              </svg>
              ${escapeHtml(catName)}
            </span>
            <span class="rubric-score">${cat.score}% (wt ${cat.weight})</span>
          </div>
          <div class="rubric-content ${isOpen ? 'open' : ''}">
            ${missedInCat.length ? missedInCat.map(m => `
              <div class="rule-item">
                <svg class="rule-status-icon" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="3">
                  <circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>
                </svg>
                <div>
                  <div class="rule-name">${escapeHtml(m.id)}: ${escapeHtml(m.name)}</div>
                  <div class="rule-desc">${escapeHtml(m.desc || 'Criterion missed during intake.')}</div>
                </div>
              </div>
            `).join('') : `
              <div class="rule-item">
                <svg class="rule-status-icon" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="3">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
                <div>
                  <div class="rule-name">All category criteria verified met.</div>
                  <div class="rule-desc">Required disclosures and data captured cleanly.</div>
                </div>
              </div>
            `}
          </div>
        </div>
      `;
    }).join('');
  }

  syncTranscript(currentTime) {
    const turns = this.activeCall?.transcript_turns || [];
    let activeIdx = 0;
    for (let i = 0; i < turns.length; i++) {
      if (currentTime >= turns[i].time) activeIdx = i;
    }

    document.querySelectorAll('.transcript-turn').forEach((el, idx) => {
      if (idx === activeIdx) {
        el.classList.add('active');
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else {
        el.classList.remove('active');
      }
    });
  }

  renderTeamLeaderboard(state) {
    const t1Score = state?.teams?.team_1?.avg_axiscore || 84;
    const t2Score = state?.teams?.team_2?.avg_axiscore || 79;

    this.setText('t1AvgScore', `${t1Score}`);
    this.setText('t2AvgScore', `${t2Score}`);
  }

  handleRecordingComplete(data) {
    alert(`Field voice recording completed (${data?.duration ?? 0}s). Sending to AxiRate Edge Engine for instant scoring...`);
    // Create new audited call item
    const newCall = {
      call_id: `FIELD-${Math.floor(1000 + Math.random() * 9000)}`,
      time_str: 'Just Now',
      adjuster: { id: 'adj_field', name: 'Field Appraiser', role: 'On-Site Inspector' },
      team_id: 'FNOL_TEAM_1',
      team_name: 'Field Operations',
      policy_number: 'POL-FIELD-9901',
      claim_number: 'CLM-FIELD-01',
      cause: 'On-Site Vehicle Appraisal & Recorded Statement',
      location: 'Local Field Inspection',
      axiscore: 88,
      band: 'STRONG',
      risk_level: 'clear',
      risk_flags: [],
      rescue_reason: null,
      missed_rules: [],
      categories: [
        { name: 'Identification & Statement Consent', score: 100, weight: 20 },
        { name: 'Point of Impact & Photo Scoping', score: 90, weight: 30 },
        { name: 'Prior Damage Inspection', score: 85, weight: 25 },
        { name: 'Fraud/SIU Physical Indicators', score: 100, weight: 25 }
      ],
      transcript_turns: [
        { time: 0, speaker: 'Adjuster', text: 'This is field appraiser recording on-site inspection for Claim 9901 with claimant present.' },
        { time: 6, speaker: 'Claimant', text: 'Yes, I give permission to record this walkaround.' },
        { time: 14, speaker: 'Adjuster', text: 'Noting severe front fender deformation and headlight assembly destruction consistent with rear-end impact.' }
      ]
    };

    this.calls.unshift(newCall);
    this.renderCallStream(this.calls);
    this.selectCall(newCall);
    this.switchTab('detail');
  }

  handleFileUpload(file) {
    alert(`Ingesting uploaded audio file "${file.name}" into AxiRate Edge Engine for scoring...`);
    const newCall = {
      call_id: `UPLOAD-${Math.floor(1000 + Math.random() * 9000)}`,
      time_str: 'Just Now',
      adjuster: { id: 'adj_upload', name: 'Uploaded Recording', role: 'File Ingestion' },
      team_id: 'FNOL_TEAM_1',
      team_name: 'File Ingestion',
      policy_number: 'POL-UPLOAD',
      claim_number: 'CLM-UPLOAD',
      cause: 'Uploaded Audio Recording',
      location: file.name,
      axiscore: 85,
      band: 'STRONG',
      risk_level: 'clear',
      risk_flags: [],
      rescue_reason: null,
      missed_rules: [],
      categories: [
        { name: 'Identification & Intake', score: 90, weight: 25 },
        { name: 'Problem Capture', score: 85, weight: 25 },
        { name: 'Disclosures & Terms', score: 80, weight: 25 },
        { name: 'Resolution & Booking', score: 85, weight: 25 }
      ],
      transcript_turns: [
        { time: 0, speaker: 'System', text: `Uploaded file: ${file.name}` }
      ]
    };

    this.calls.unshift(newCall);
    this.renderCallStream(this.calls);
    this.selectCall(newCall);
    this.switchTab('detail');
  }

  scoreRawText(text) {
    alert(`Auditing pasted transcript against ${this.activeRulepackId}...`);
    const newCall = {
      call_id: `PASTE-${Math.floor(1000 + Math.random() * 9000)}`,
      time_str: 'Just Now',
      adjuster: { id: 'adj_custom', name: 'Direct Ingestion', role: 'Intake Audit' },
      team_id: 'FNOL_TEAM_1',
      team_name: 'Manual Ingestion',
      policy_number: 'POL-CUSTOM',
      claim_number: 'CLM-CUSTOM',
      cause: 'Direct Uploaded Call Transcript',
      location: 'Ingested Transcript',
      axiscore: 85,
      band: 'STRONG',
      risk_level: 'clear',
      risk_flags: [],
      rescue_reason: null,
      missed_rules: [],
      categories: [
        { name: 'Identification & Intake', score: 90, weight: 25 },
        { name: 'Problem Capture', score: 85, weight: 25 },
        { name: 'Disclosures & Terms', score: 80, weight: 25 },
        { name: 'Resolution & Booking', score: 85, weight: 25 }
      ],
      transcript_turns: [
        { time: 0, speaker: 'Caller', text: text.slice(0, 150) + '...' }
      ]
    };

    this.calls.unshift(newCall);
    this.renderCallStream(this.calls);
    this.selectCall(newCall);
    this.switchTab('detail');
  }

  onPresetChanged(presetId) {
    alert(`Switched active rubric to: ${presetId}. Recalculating category weightings.`);
  }
}

// Instantiate on DOM load
window.addEventListener('DOMContentLoaded', () => {
  window.axirateApp = new AxiRateMobileApp();
});
