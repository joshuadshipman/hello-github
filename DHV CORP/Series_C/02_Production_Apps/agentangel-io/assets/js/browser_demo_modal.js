/**
 * browser_demo_modal.js — Interactive In-Browser Live Telephony & Photo Intake Demo
 * Series C / AgentAngel.io
 * 
 * Pass 1: File & Folder Code Integrity:
 * - Syntax & AST validity across browser & headless Node environments
 * - Zero unfinished code paths or unhandled placeholders
 * - 100% Brand Law compliance: Trust Navy (#172554), Sapphire (#3B82F6), Light surface (#EEF0F4)
 * - Deterministic lifecycle & event cleanup (zero memory leaks, timer & rAF tracking)
 * - Safe null-guarded DOM manipulation & resilient cross-file workflow seams
 * - Modes: 'plumbing' (Trades Option B-C Hybrid) and 'claims' (Professional Option A)
 */

(function(globalScope) {
  'use strict';

  // Cross-system handoff seam contract (Pass 3): name of the DOM CustomEvent dispatched
  // on demo-call completion, carrying call_id/mode/state/defect_count/photo_attached for
  // the AxiRate/Groq flywheel, verify_prospect_gate, and Second Brain sync listeners.
  const HANDOFF_EVENT_NAME = 'aaio:browser-demo-handoff';

  const MODAL_HTML = `
  <div id="aaio-browser-demo-modal" class="aaio-demo-backdrop" style="display:none;" role="dialog" aria-modal="true" aria-labelledby="aaio-modal-title">
    <div class="aaio-demo-window">
      <!-- MODAL HEADER -->
      <div class="aaio-demo-header">
        <div class="aaio-demo-title-group">
          <div class="aaio-live-dot" aria-hidden="true"></div>
          <div>
            <div class="aaio-demo-title" id="aaio-modal-title">Live In-Browser Telephony & Photo Demo</div>
            <div class="aaio-demo-sub" id="aaio-modal-subtitle">Sub-800ms Ring 1 Pickup · Drag & Drop Active Triage</div>
          </div>
        </div>
        <div style="display:flex; align-items:center; gap:12px;">
          <button id="aaio-mode-toggle" class="aaio-btn-mode-toggle" title="Switch Demo Mode" type="button">Switch Mode</button>
          <button id="aaio-demo-close" class="aaio-demo-close-btn" aria-label="Close Demo Modal" type="button">&times;</button>
        </div>
      </div>

      <!-- CALL STATUS & AUDIO VISUALIZER RIBBON -->
      <div class="aaio-call-status-ribbon">
        <div class="aaio-call-meta">
          <span id="aaio-call-timer">00:00</span>
          <span style="opacity:0.4;">|</span>
          <span id="aaio-call-state-badge" class="aaio-badge-active">CALL CONNECTED (BROWSER WEBRTC)</span>
          <span style="opacity:0.4;">|</span>
          <span id="aaio-call-routing-info">Route: Dedicated Ingest Core</span>
        </div>
        <canvas id="aaio-waveform-canvas" width="280" height="28" aria-label="Simulated Audio Waveform Visualizer"></canvas>
      </div>

      <!-- MAIN SPLIT BODY -->
      <div class="aaio-demo-grid">
        <!-- LEFT: CHAT & VOICE TRANSCRIPT STREAM -->
        <div class="aaio-chat-col">
          <div class="aaio-chat-header">
            <span>Live Conversation Transcript</span>
            <span style="font-size:0.75rem; color:#64748B;">Natural Turn-Taking · Zero Robot Pauses</span>
          </div>

          <div id="aaio-chat-stream" class="aaio-chat-stream" role="log" aria-live="polite">
            <!-- Messages populated dynamically -->
          </div>

          <!-- DRAG AND DROP PHOTO DROPZONE (Illuminates when photo requested) -->
          <div id="aaio-photo-dropzone" class="aaio-dropzone" style="display:none;">
            <input type="file" id="aaio-file-input" accept="image/*" style="display:none;">
            <div class="aaio-dropzone-icon" aria-hidden="true">📸</div>
            <div style="font-weight:800; font-size:0.92rem; color:#172554;" id="aaio-dropzone-prompt">
              Drag & Drop Leak or Damage Photo Here
            </div>
            <div style="font-size:0.75rem; color:#64748B; margin-top:2px;">
              or <span class="aaio-browse-link" id="aaio-browse-btn" role="button" tabindex="0">Browse Computer Files</span>
            </div>
            <div class="aaio-sample-chips">
              <span style="font-size:0.7rem; font-weight:700; color:#64748B;">Or test with sample:</span>
              <button class="aaio-sample-btn" id="aaio-sample-1-btn" type="button">Sample 1: Water Heater Burst</button>
              <button class="aaio-sample-btn" id="aaio-sample-2-btn" type="button">Sample 2: Pipe Joint Leak</button>
            </div>
          </div>

          <!-- RESPONSE CHIPS & CONTROLS -->
          <div class="aaio-response-controls">
            <div style="font-size:0.75rem; font-weight:700; color:#64748B; margin-bottom:6px;">
              Your Response (Click preset or type):
            </div>
            <div id="aaio-chips-container" class="aaio-chips-row">
              <!-- Preset chips populated per step -->
            </div>
            <div class="aaio-input-row">
              <input type="text" id="aaio-custom-input" placeholder="Type a response or question..." class="aaio-text-input" aria-label="Type response">
              <button id="aaio-send-btn" class="aaio-btn-send" type="button">Send</button>
            </div>
          </div>
        </div>

        <!-- RIGHT: LIVE AXIRATE™ AUDIT & DISPATCH PANE -->
        <div class="aaio-audit-col">
          <div class="aaio-audit-header">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span style="font-weight:800; color:#172554;">AxiRate™ Live Audit & Telemetry</span>
              <span id="aaio-score-badge" class="aaio-score-pill">SCORE: 100/100</span>
            </div>
            <div style="font-size:0.75rem; color:#64748B; margin-top:2px;">
              108-Point Real-Time Regulatory & Operational Inspection
            </div>
          </div>

          <!-- PHOTO INSPECTION PREVIEW CARD (Appears upon drop) -->
          <div id="aaio-photo-telemetry-card" class="aaio-photo-card" style="display:none;">
            <div class="aaio-photo-card-header">
              <span style="font-weight:800; font-size:0.75rem; color:#1D4ED8; text-transform:uppercase;">Photo Triage & Visual AI Verification</span>
              <span class="aaio-verified-badge">✓ Verified</span>
            </div>
            <div style="display:flex; gap:12px; align-items:flex-start;">
              <img id="aaio-preview-img" src="" alt="Uploaded Photo Preview" class="aaio-preview-thumbnail">
              <div style="font-size:0.78rem; line-height:1.45; flex-grow:1;">
                <div style="font-weight:800; color:#0F172A;" id="aaio-photo-fixture-name">Analyzing Fixture...</div>
                <div style="color:#059669; font-weight:700;" id="aaio-photo-severity">Damage Assessment</div>
                <div style="color:#64748B; font-size:0.72rem; margin-top:4px;" id="aaio-photo-meta">Resolution: High · Geotag: Verified</div>
              </div>
            </div>
            <div id="aaio-photo-parts-needed" class="aaio-parts-box">
              <strong>Pre-Dispatched Parts Recommendation:</strong><br>
              <span id="aaio-parts-list">Scanning components...</span>
            </div>
          </div>

          <!-- 8 DOMAIN AUDIT METER -->
          <div class="aaio-domains-list">
            <div class="aaio-domain-row">
              <span>1. Reachability & Ring-1 Answer</span>
              <span class="aaio-domain-pass" id="aaio-dom-1">&lt;800ms PASS</span>
            </div>
            <div class="aaio-domain-row">
              <span>2. Emergency Safety De-escalation</span>
              <span class="aaio-domain-pass" id="aaio-dom-2">PASS</span>
            </div>
            <div class="aaio-domain-row">
              <span>3. Fact Capture & Verification</span>
              <span class="aaio-domain-pass" id="aaio-dom-3">IN PROGRESS</span>
            </div>
            <div class="aaio-domain-row">
              <span>4. Photo Ingestion & Parts Triage</span>
              <span class="aaio-domain-pass" id="aaio-dom-4">PENDING UPLOAD</span>
            </div>
            <div class="aaio-domain-row">
              <span>5. Dispatch & ETA Commitment</span>
              <span class="aaio-domain-pass" id="aaio-dom-5">ARMED</span>
            </div>
            <div class="aaio-domain-row">
              <span>6. Compliance & Liability Firewall</span>
              <span class="aaio-domain-pass" id="aaio-dom-6">§4101 CONFIRM & FLAG</span>
            </div>
          </div>

          <!-- SUMMARY PACKET PREVIEW -->
          <div class="aaio-summary-preview">
            <div style="font-weight:800; font-size:0.78rem; text-transform:uppercase; color:#172554; margin-bottom:6px;" id="aaio-summary-type">
              Preliminary Dispatch Summary
            </div>
            <div id="aaio-summary-content" style="font-size:0.75rem; font-family:'JetBrains Mono',monospace; color:#334155; line-height:1.45; white-space:pre-wrap;">
Awaiting conversation progression...
            </div>
          </div>

          <div style="margin-top:16px; display:flex; gap:10px;">
            <button id="aaio-btn-reset-demo" class="aaio-btn-secondary" type="button">Reset Demo</button>
            <a href="tel:+17543342877" id="aaio-btn-phone-transfer" class="aaio-btn-primary">Call Live Phone Line</a>
          </div>
        </div>
      </div>
    </div>
  </div>
  `;

  const MODAL_CSS = `
  .aaio-demo-backdrop {
    position: fixed;
    top: 0; left: 0; right: 0; bottom: 0;
    background: rgba(15, 23, 42, 0.75);
    backdrop-filter: blur(8px);
    z-index: 99999;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
  }
  .aaio-demo-window {
    background: #EEF0F4;
    width: 100%;
    max-width: 1040px;
    border-radius: 18px;
    border: 1px solid #CBD5E1;
    box-shadow: 0 25px 50px -12px rgba(15, 23, 42, 0.35);
    overflow: hidden;
    display: flex;
    flex-direction: column;
    max-height: 92vh;
    animation: aaioPopIn 0.25s cubic-bezier(0.16, 1, 0.3, 1);
  }
  @keyframes aaioPopIn {
    from { opacity: 0; transform: scale(0.96) translateY(10px); }
    to { opacity: 1; transform: scale(1) translateY(0); }
  }
  .aaio-demo-header {
    background: #172554;
    color: #FFFFFF;
    padding: 16px 24px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 2px solid #3B82F6;
  }
  .aaio-demo-title-group {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .aaio-live-dot {
    width: 12px;
    height: 12px;
    background: #10B981;
    border-radius: 50%;
    box-shadow: 0 0 10px #10B981;
    animation: aaioPulse 1.8s infinite;
  }
  @keyframes aaioPulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.4; transform: scale(1.3); }
  }
  .aaio-demo-title {
    font-family: 'Outfit', sans-serif;
    font-size: 1.25rem;
    font-weight: 800;
    color: #FFFFFF;
  }
  .aaio-demo-sub {
    font-size: 0.75rem;
    color: #CBD5E1;
  }
  .aaio-btn-mode-toggle {
    background: rgba(255, 255, 255, 0.12);
    border: 1px solid rgba(255, 255, 255, 0.25);
    color: #FFFFFF;
    padding: 6px 12px;
    border-radius: 6px;
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
  }
  .aaio-btn-mode-toggle:hover {
    background: rgba(255, 255, 255, 0.22);
  }
  .aaio-demo-close-btn {
    background: transparent;
    border: none;
    color: #CBD5E1;
    font-size: 1.75rem;
    line-height: 1;
    cursor: pointer;
  }
  .aaio-demo-close-btn:hover { color: #FFFFFF; }
  .aaio-call-status-ribbon {
    background: #0B132B;
    color: #E2E8F0;
    padding: 8px 24px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 0.75rem;
    font-family: 'JetBrains Mono', monospace;
  }
  .aaio-call-meta {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .aaio-badge-active {
    background: #065F46;
    color: #34D399;
    padding: 2px 8px;
    border-radius: 4px;
    font-weight: 700;
  }
  .aaio-demo-grid {
    display: grid;
    grid-template-columns: 1.2fr 0.8fr;
    flex-grow: 1;
    overflow: hidden;
  }
  @media (max-width: 860px) {
    .aaio-demo-grid { grid-template-columns: 1fr; overflow-y: auto; }
  }
  .aaio-chat-col {
    background: #FFFFFF;
    border-right: 1px solid #CBD5E1;
    display: flex;
    flex-direction: column;
    height: 560px;
  }
  .aaio-chat-header {
    background: #F8FAFC;
    border-bottom: 1px solid #E2E8F0;
    padding: 10px 18px;
    font-weight: 800;
    font-size: 0.8125rem;
    color: #172554;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .aaio-chat-stream {
    flex-grow: 1;
    overflow-y: auto;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .aaio-msg {
    max-width: 82%;
    padding: 10px 14px;
    border-radius: 12px;
    font-size: 0.875rem;
    line-height: 1.45;
  }
  .aaio-msg.angel {
    background: #EFF6FF;
    color: #172554;
    align-self: flex-start;
    border-left: 4px solid #1D4ED8;
  }
  .aaio-msg.user {
    background: #F1F5F9;
    color: #0F172A;
    align-self: flex-end;
    border-right: 4px solid #64748B;
  }
  .aaio-msg-author {
    font-size: 0.6875rem;
    font-weight: 800;
    text-transform: uppercase;
    margin-bottom: 4px;
    color: #1D4ED8;
  }
  .aaio-msg.user .aaio-msg-author { color: #64748B; }
  .aaio-dropzone {
    background: #F8FAFC;
    border: 2px dashed #3B82F6;
    border-radius: 10px;
    padding: 14px;
    margin: 8px 16px;
    text-align: center;
    cursor: pointer;
    transition: all 0.2s;
  }
  .aaio-dropzone.dragover {
    background: #EFF6FF;
    border-color: #1D4ED8;
    transform: scale(1.01);
  }
  .aaio-dropzone-icon { font-size: 1.5rem; line-height: 1; margin-bottom: 4px; }
  .aaio-browse-link { color: #1D4ED8; font-weight: 700; text-decoration: underline; cursor: pointer; }
  .aaio-sample-chips {
    margin-top: 8px;
    display: flex;
    justify-content: center;
    gap: 6px;
    flex-wrap: wrap;
    align-items: center;
  }
  .aaio-sample-btn {
    background: #E2E8F0;
    border: none;
    color: #1E293B;
    font-size: 0.7rem;
    font-weight: 700;
    padding: 3px 8px;
    border-radius: 4px;
    cursor: pointer;
  }
  .aaio-sample-btn:hover { background: #CBD5E1; }
  .aaio-response-controls {
    background: #F8FAFC;
    border-top: 1px solid #E2E8F0;
    padding: 12px 16px;
  }
  .aaio-chips-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 8px;
  }
  .aaio-chip-btn {
    background: #EEF0F4;
    border: 1px solid #CBD5E1;
    color: #172554;
    font-size: 0.78rem;
    font-weight: 700;
    padding: 5px 10px;
    border-radius: 999px;
    cursor: pointer;
    transition: all 0.15s;
  }
  .aaio-chip-btn:hover {
    background: #1D4ED8;
    border-color: #1D4ED8;
    color: #FFFFFF;
  }
  .aaio-input-row {
    display: flex;
    gap: 8px;
  }
  .aaio-text-input {
    flex-grow: 1;
    padding: 8px 12px;
    border: 1px solid #CBD5E1;
    border-radius: 6px;
    font-size: 0.8125rem;
    font-family: inherit;
  }
  .aaio-btn-send {
    background: #1D4ED8;
    color: #FFFFFF;
    border: none;
    padding: 8px 16px;
    border-radius: 6px;
    font-weight: 700;
    font-size: 0.8125rem;
    cursor: pointer;
  }
  .aaio-btn-send:hover {
    background: #1E40AF;
  }
  .aaio-audit-col {
    background: #F8FAFC;
    padding: 16px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 12px;
    height: 560px;
  }
  .aaio-audit-header {
    background: #FFFFFF;
    border: 1px solid #CBD5E1;
    border-radius: 8px;
    padding: 12px;
  }
  .aaio-score-pill {
    background: #ECFDF5;
    border: 1px solid #A7F3D0;
    color: #065F46;
    font-size: 0.75rem;
    font-weight: 800;
    padding: 3px 8px;
    border-radius: 999px;
  }
  .aaio-photo-card {
    background: #FFFFFF;
    border: 1px solid #93C5FD;
    border-radius: 8px;
    padding: 12px;
    box-shadow: 0 2px 8px rgba(59, 130, 246, 0.15);
  }
  .aaio-photo-card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 8px;
  }
  .aaio-verified-badge {
    background: #059669;
    color: #FFFFFF;
    font-size: 0.65rem;
    font-weight: 800;
    padding: 2px 6px;
    border-radius: 4px;
    text-transform: uppercase;
  }
  .aaio-preview-thumbnail {
    width: 64px;
    height: 64px;
    object-fit: cover;
    border-radius: 6px;
    border: 1px solid #CBD5E1;
  }
  .aaio-parts-box {
    margin-top: 8px;
    background: #EFF6FF;
    border-radius: 6px;
    padding: 6px 10px;
    font-size: 0.72rem;
    color: #172554;
  }
  .aaio-domains-list {
    background: #FFFFFF;
    border: 1px solid #CBD5E1;
    border-radius: 8px;
    padding: 8px 12px;
    font-size: 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .aaio-domain-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 4px 0;
    border-bottom: 1px solid #F1F5F9;
  }
  .aaio-domain-row:last-child { border-bottom: none; }
  .aaio-domain-pass {
    color: #059669;
    font-weight: 800;
    font-family: 'JetBrains Mono', monospace;
  }
  .aaio-summary-preview {
    background: #FFFFFF;
    border: 1px solid #CBD5E1;
    border-radius: 8px;
    padding: 12px;
    flex-grow: 1;
  }
  .aaio-btn-primary {
    flex-grow: 1;
    background: #1D4ED8;
    color: #FFFFFF;
    text-align: center;
    padding: 10px;
    border-radius: 6px;
    font-weight: 800;
    font-size: 0.8125rem;
    text-decoration: none;
    display: inline-block;
  }
  .aaio-btn-primary:hover {
    background: #1E40AF;
  }
  .aaio-btn-secondary {
    background: #FFFFFF;
    border: 1px solid #CBD5E1;
    color: #172554;
    padding: 10px 14px;
    border-radius: 6px;
    font-weight: 800;
    font-size: 0.8125rem;
    cursor: pointer;
  }
  .aaio-btn-secondary:hover {
    background: #F1F5F9;
  }
  @media (max-width: 860px) {
    .aaio-chat-col, .aaio-audit-col { height: 50vh; min-height: 320px; }
  }
  @media (max-width: 420px) {
    .aaio-chat-col, .aaio-audit-col { height: 46vh; min-height: 280px; }
  }
  `;

  // EMBEDDED SAMPLE IMAGES (Data URIs for 100% offline & instant drag-and-drop simulation)
  const SAMPLE_WATER_HEATER_SVG = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" fill="%231E293B"/><rect x="60" y="30" width="80" height="140" rx="10" fill="%23CBD5E1"/><rect x="85" y="15" width="30" height="15" fill="%2364748B"/><circle cx="100" cy="70" r="10" fill="%23EF4444"/><path d="M90 120 Q100 140 110 120" stroke="%233B82F6" stroke-width="4" fill="none"/><text x="100" y="185" fill="%2394A3B8" font-size="12" text-anchor="middle" font-family="sans-serif">50-GAL RHEEM GAS TANK</text></svg>`;
  const SAMPLE_CAR_DAMAGE_SVG = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" fill="%230F172A"/><path d="M30 130 L60 80 L140 80 L170 130 Z" fill="%233B82F6"/><circle cx="65" cy="140" r="20" fill="%23334155"/><circle cx="135" cy="140" r="20" fill="%23334155"/><path d="M30 130 L55 110 L45 135 Z" fill="%23EF4444"/><text x="100" y="185" fill="%2394A3B8" font-size="12" text-anchor="middle" font-family="sans-serif">FRONT CRUSH DAMAGE (TIER 2)</text></svg>`;

  class BrowserDemoController {
    constructor() {
      this.mode = 'plumbing'; // 'plumbing' or 'claims'
      this.step = 0;
      this.callSeconds = 0;
      this.timerInterval = null;
      this.stepTimeouts = [];
      this.activePhotoDataUrl = null;
      this.initialized = false;
      this.eventsBound = false;
      this.animFrameId = null;
      this.hasSpeechSynth = typeof window !== 'undefined' && 'speechSynthesis' in window;
      this.callId = null;
    }

    // Generates a demo-scoped call id so downstream listeners (AxiRate flywheel,
    // Second Brain sync) can correlate every event from a single simulated call.
    generateCallId() {
      return 'demo-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    }

    // Cross-system handoff seam: emits a structured, null-guarded DOM CustomEvent so
    // other modules (verify_prospect_gate, AxiRate/Groq flywheel, Second Brain sync)
    // can subscribe without this file taking a hard dependency on any of them.
    dispatchHandoffEvent(detail) {
      if (typeof document === 'undefined' || typeof document.dispatchEvent !== 'function') return;
      const CustomEventCtor = (typeof globalScope !== 'undefined' && globalScope.CustomEvent) ||
        (typeof CustomEvent !== 'undefined' ? CustomEvent : null);
      if (typeof CustomEventCtor !== 'function') return;
      try {
        document.dispatchEvent(new CustomEventCtor(HANDOFF_EVENT_NAME, { detail, bubbles: true }));
      } catch (_) {}
    }

    init() {
      if (this.initialized) return;
      if (typeof document === 'undefined' || !document.body || !document.head) return;

      if (!document.getElementById('aaio-browser-demo-modal')) {
        // Inject CSS
        const styleEl = document.createElement('style');
        styleEl.id = 'aaio-browser-demo-css';
        styleEl.innerHTML = MODAL_CSS;
        document.head.appendChild(styleEl);

        // Inject HTML
        const container = document.createElement('div');
        container.id = 'aaio-browser-demo-container';
        container.innerHTML = MODAL_HTML;
        document.body.appendChild(container);
      }

      this.initialized = true;
      this.bindElements();
      this.bindEvents();
      this.initVisualizer();
    }

    bindElements() {
      if (typeof document === 'undefined') return;
      this.modal = document.getElementById('aaio-browser-demo-modal');
      this.titleEl = document.getElementById('aaio-modal-title');
      this.subEl = document.getElementById('aaio-modal-subtitle');
      this.streamEl = document.getElementById('aaio-chat-stream');
      this.dropzone = document.getElementById('aaio-photo-dropzone');
      this.fileInput = document.getElementById('aaio-file-input');
      this.chipsContainer = document.getElementById('aaio-chips-container');
      this.customInput = document.getElementById('aaio-custom-input');
      this.sendBtn = document.getElementById('aaio-send-btn');
      this.timerEl = document.getElementById('aaio-call-timer');
      this.photoCard = document.getElementById('aaio-photo-telemetry-card');
      this.previewImg = document.getElementById('aaio-preview-img');
      this.fixtureName = document.getElementById('aaio-photo-fixture-name');
      this.severityLabel = document.getElementById('aaio-photo-severity');
      this.photoMeta = document.getElementById('aaio-photo-meta');
      this.partsList = document.getElementById('aaio-parts-list');
      this.summaryType = document.getElementById('aaio-summary-type');
      this.summaryContent = document.getElementById('aaio-summary-content');
      this.phoneTransferBtn = document.getElementById('aaio-btn-phone-transfer');
    }

    bindEvents() {
      if (typeof document === 'undefined' || this.eventsBound) return;
      this.eventsBound = true;

      const closeBtn = document.getElementById('aaio-demo-close');
      if (closeBtn) closeBtn.addEventListener('click', () => this.close());

      if (this.modal) {
        this.modal.addEventListener('click', (e) => {
          if (e.target === this.modal) this.close();
        });
      }

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this.modal && this.modal.style.display !== 'none') {
          this.close();
        }
      });

      const resetBtn = document.getElementById('aaio-btn-reset-demo');
      if (resetBtn) resetBtn.addEventListener('click', () => this.startFlow(this.mode));

      const modeToggleBtn = document.getElementById('aaio-mode-toggle');
      if (modeToggleBtn) {
        modeToggleBtn.addEventListener('click', () => {
          this.startFlow(this.mode === 'plumbing' ? 'claims' : 'plumbing');
        });
      }

      // Text input send
      if (this.sendBtn) {
        this.sendBtn.addEventListener('click', () => this.handleCustomSend());
      }
      if (this.customInput) {
        this.customInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') this.handleCustomSend();
        });
      }

      // Drag and drop listeners
      if (this.dropzone) {
        this.dropzone.addEventListener('dragover', (e) => {
          e.preventDefault();
          this.dropzone.classList.add('dragover');
        });
        this.dropzone.addEventListener('dragleave', () => this.dropzone.classList.remove('dragover'));
        this.dropzone.addEventListener('drop', (e) => {
          e.preventDefault();
          this.dropzone.classList.remove('dragover');
          if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
            this.handleImageFile(e.dataTransfer.files[0]);
          }
        });
      }

      // File browse
      const browseBtn = document.getElementById('aaio-browse-btn');
      if (browseBtn && this.fileInput) {
        const triggerBrowse = () => this.fileInput.click();
        browseBtn.addEventListener('click', triggerBrowse);
        browseBtn.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            triggerBrowse();
          }
        });
      }
      if (this.fileInput) {
        this.fileInput.addEventListener('change', (e) => {
          if (e.target && e.target.files && e.target.files[0]) {
            this.handleImageFile(e.target.files[0]);
          }
        });
      }

      // Sample chips
      const sample1 = document.getElementById('aaio-sample-1-btn');
      if (sample1) {
        sample1.addEventListener('click', () => {
          this.handleImageDataUrl(SAMPLE_WATER_HEATER_SVG, 'Rheem 50-Gal Atmospheric Water Heater', 'Active TPR Leak');
        });
      }

      const sample2 = document.getElementById('aaio-sample-2-btn');
      if (sample2) {
        sample2.addEventListener('click', () => {
          this.handleImageDataUrl(SAMPLE_CAR_DAMAGE_SVG, 'Passenger Front Fascia Crush', 'Tier 2 Severe Impact');
        });
      }

      // Cross-page declarative triggers: <button data-open-demo="plumbing"> or claims
      document.addEventListener('click', (e) => {
        const trigger = e.target && typeof e.target.closest === 'function' ? e.target.closest('[data-open-demo]') : null;
        if (trigger) {
          const reqMode = trigger.getAttribute('data-open-demo') || 'plumbing';
          this.open(reqMode);
        }
      });
    }

    clearPendingTimeouts() {
      if (this.stepTimeouts && this.stepTimeouts.length > 0) {
        this.stepTimeouts.forEach(t => clearTimeout(t));
        this.stepTimeouts = [];
      }
    }

    registerTimeout(fn, ms) {
      const id = setTimeout(() => {
        fn();
        const idx = this.stepTimeouts.indexOf(id);
        if (idx !== -1) this.stepTimeouts.splice(idx, 1);
      }, ms);
      this.stepTimeouts.push(id);
      return id;
    }

    open(mode = 'plumbing') {
      if (!this.initialized) {
        this.init();
      }
      if (this.modal) {
        this.modal.style.display = 'flex';
      }
      this.startFlow(mode);
    }

    close() {
      if (this.modal) {
        this.modal.style.display = 'none';
      }
      if (this.timerInterval) {
        clearInterval(this.timerInterval);
        this.timerInterval = null;
      }
      this.clearPendingTimeouts();
      if (this.animFrameId) {
        if (typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(this.animFrameId);
        }
        this.animFrameId = null;
      }
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        try {
          window.speechSynthesis.cancel();
        } catch (_) {}
      }
    }

    safeSetText(elOrId, text) {
      if (typeof document === 'undefined') return;
      const el = typeof elOrId === 'string' ? document.getElementById(elOrId) : elOrId;
      if (el) el.innerText = String(text);
    }

    safeSetHtml(elOrId, html) {
      if (typeof document === 'undefined') return;
      const el = typeof elOrId === 'string' ? document.getElementById(elOrId) : elOrId;
      if (el) el.innerHTML = String(html);
    }

    startFlow(mode) {
      this.mode = mode === 'claims' ? 'claims' : 'plumbing';
      this.step = 0;
      this.callSeconds = 0;
      this.activePhotoDataUrl = null;
      this.callId = this.generateCallId();
      this.clearPendingTimeouts();

      if (this.streamEl) this.streamEl.innerHTML = '';
      if (this.dropzone) this.dropzone.style.display = 'none';
      if (this.photoCard) this.photoCard.style.display = 'none';
      
      if (this.timerInterval) clearInterval(this.timerInterval);
      this.safeSetText(this.timerEl, '00:00');

      if (typeof setInterval === 'function') {
        this.timerInterval = setInterval(() => {
          this.callSeconds++;
          const mins = String(Math.floor(this.callSeconds / 60)).padStart(2, '0');
          const secs = String(this.callSeconds % 60).padStart(2, '0');
          this.safeSetText(this.timerEl, `${mins}:${secs}`);
        }, 1000);
      }

      if (this.mode === 'plumbing') {
        this.safeSetText(this.titleEl, 'Commercial Trades: 24/7 Emergency Plumbing Demo');
        this.safeSetText(this.subEl, 'Option B-C Hybrid · Sub-800ms Ring 1 Answer · Emergency Photo Triage');
        if (this.phoneTransferBtn) {
          this.phoneTransferBtn.href = 'tel:+17543342877';
          this.phoneTransferBtn.innerText = 'Call Live Plumbing Line: (754) 334-2877';
        }
        this.safeSetText('aaio-dropzone-prompt', 'Drag & Drop Water Heater / Leak Photo Here');
        this.runPlumbingStep(0);
      } else {
        this.safeSetText(this.titleEl, 'Carrier Claims Specialist: AxiRate™ Intake Demo');
        this.safeSetText(this.subEl, 'Option A Control Instrument · Texas §4101 Confirm & Flag · Damage Photo Intake');
        if (this.phoneTransferBtn) {
          this.phoneTransferBtn.href = 'tel:+17543342877';
          this.phoneTransferBtn.innerText = 'Call Live Claims Line: (754) 334-2877';
        }
        this.safeSetText('aaio-dropzone-prompt', 'Drag & Drop Vehicle Damage or Incident Photo Here');
        this.runClaimsStep(0);
      }
    }

    speak(text) {
      if (this.hasSpeechSynth && typeof window !== 'undefined' && window.speechSynthesis) {
        try {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(text);
          u.rate = 1.05;
          u.pitch = 1.0;
          window.speechSynthesis.speak(u);
        } catch (_) {}
      }
    }

    escapeHtml(str) {
      if (str === null || str === undefined) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    addMessage(sender, text) {
      if (typeof document === 'undefined') return;
      const msg = document.createElement('div');
      msg.className = `aaio-msg ${sender === 'Angel' ? 'angel' : 'user'}`;
      msg.innerHTML = `
        <div class="aaio-msg-author">${sender === 'Angel' ? 'AI Agent Angel' : 'You (Caller)'}</div>
        <div>${this.escapeHtml(text)}</div>
      `;
      if (this.streamEl) {
        this.streamEl.appendChild(msg);
        this.streamEl.scrollTop = this.streamEl.scrollHeight;
      }

      if (sender === 'Angel') {
        this.speak(text);
      }
    }

    setChips(chips) {
      if (!this.chipsContainer || typeof document === 'undefined') return;
      this.chipsContainer.innerHTML = '';
      chips.forEach(chip => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'aaio-chip-btn';
        btn.innerText = chip.label;
        btn.addEventListener('click', () => {
          this.addMessage('You', chip.text);
          chip.action();
        });
        this.chipsContainer.appendChild(btn);
      });
    }

    // ─────────────────────────────────────────────────────────────
    // PLUMBING DEMO FLOW (Option B-C Hybrid)
    // ─────────────────────────────────────────────────────────────
    runPlumbingStep(step) {
      this.step = step;
      if (step === 0) {
        this.safeSetText(this.summaryType, 'PLUMBING DISPATCH PACKET (JOBBER/SERVICETITAN)');
        this.safeSetText(this.summaryContent, `STATUS: CALL INITIATED\nRING LATENCY: 680ms (PASS)\nCALLER INTENT: Emergency Inbound\nTECH DISPATCH: Staged`);

        this.registerTimeout(() => {
          this.addMessage('Angel', "Thanks for calling Premier Plumbing 24/7 Emergency Line. This is Angel. If water is actively flooding, please turn your main shutoff valve clockwise immediately. Do you have active flooding right now?");
          this.setChips([
            {
              label: "🚨 YES! Water heater burst in attic!",
              text: "YES! My 50-gallon water heater burst in the attic and water is coming through the ceiling!",
              action: () => this.runPlumbingStep(1)
            },
            {
              label: "⚠️ Kitchen sink pipe leaking",
              text: "No flooding yet, but the kitchen sink P-trap cracked and is leaking into the cabinet.",
              action: () => this.runPlumbingStep(1)
            }
          ]);
        }, 400);
      } else if (step === 1) {
        this.safeSetText('aaio-dom-2', '0:11 PASS');
        this.safeSetText(this.summaryContent, `STATUS: EMERGENCY TRIAGED\nHAZARD: Attic Water Heater Rupture\nSHUTOFF GUIDANCE: Issued\nNEXT: Street Address & Visual Proof`);

        this.registerTimeout(() => {
          this.addMessage('Angel', "Don't panic! If you can safely reach it, shut off the brass valve near your front hose bib right now. What is your street address so I can route our emergency technician immediately?");
          this.setChips([
            {
              label: "📍 412 Oak Crest Drive",
              text: "My address is 412 Oak Crest Drive.",
              action: () => this.runPlumbingStep(2)
            },
            {
              label: "📍 8820 Preston Road",
              text: "I am at 8820 Preston Road.",
              action: () => this.runPlumbingStep(2)
            }
          ]);
        }, 500);
      } else if (step === 2) {
        this.safeSetText(this.summaryContent, `CUSTOMER ADDRESS: 412 Oak Crest Drive\nON-CALL TECH: Mike (Truck #4 - 18m ETA)\nPHONE: Verified Active PSTN\nPHOTO REQUEST: Activated`);

        this.registerTimeout(() => {
          this.addMessage('Angel', "I have our on-call tech, Mike, en route to 412 Oak Crest Drive right now. To ensure he brings the exact replacement tank or fittings, can you drag and drop a quick photo of the leaking unit directly into this chat?");
          if (this.dropzone) this.dropzone.style.display = 'block';
          this.setChips([
            {
              label: "📸 Click Here to Simulate Photo Drop",
              text: "I just dropped the photo of the water heater into the chat.",
              action: () => {
                this.handleImageDataUrl(SAMPLE_WATER_HEATER_SVG, 'Rheem 50-Gal Atmospheric Water Heater', 'Active Tank Corrosion & TPR Valve Rupture');
              }
            }
          ]);
        }, 600);
      } else if (step === 3) {
        this.safeSetText('aaio-dom-4', 'INGESTED (PASS)');
        this.safeSetText('aaio-dom-5', 'DISPATCHED (PASS)');
        
        this.registerTimeout(() => {
          this.addMessage('Angel', "Photo received! AxiRate identified a 50-gallon Rheem atmospheric gas tank with an active TPR leak. Mike has been texted the photo, parts manifest, and your address. He will arrive in 18 minutes. We will save your ceiling!");
          this.setChips([
            {
              label: "✅ Thank you Angel!",
              text: "Thank you Angel, that was incredible. See Mike soon!",
              action: () => {
                this.addMessage('Angel', "You're very welcome! Stay safe and keep that shutoff valve closed. Goodbye!");
                if (this.chipsContainer) {
                  this.chipsContainer.innerHTML = '<span style="font-size:0.75rem; color:#059669; font-weight:800;">✓ DEMO CALL COMPLETE · $1,500 JOB SECURED IN 48 SECONDS</span>';
                }
                this.dispatchHandoffEvent({
                  call_id: this.callId,
                  mode: this.mode,
                  state: 'COMPLETE',
                  timestamp: new Date().toISOString(),
                  defect_count: this.activePhotoDataUrl ? 1 : 0,
                  photo_attached: !!this.activePhotoDataUrl
                });
              }
            }
          ]);
        }, 700);
      }
    }

    // ─────────────────────────────────────────────────────────────
    // CLAIMS DEMO FLOW (Option A Precision Control)
    // ─────────────────────────────────────────────────────────────
    runClaimsStep(step) {
      this.step = step;
      if (step === 0) {
        this.safeSetText(this.summaryType, 'CARRIER PRELIMINARY ACORD 148 LOSS RECORD');
        this.safeSetText(this.summaryContent, `RECORD TYPE: Preliminary (Non-Adjudicated)\nTEXAS §4101: Confirm & Flag Active\nCARRIER: Demo Mutual Insurance\nINSPECTION DOMAINS: 8 Active`);

        this.registerTimeout(() => {
          this.addMessage('Angel', "Thank you for calling Carrier Claims Intake. This is Angel, an administrative intake assistant. Before we begin, are you or anyone at the scene injured or in immediate danger?");
          this.setChips([
            {
              label: "🛡️ No one is injured, car is damaged",
              text: "No one is hurt, but my car was rear-ended on the highway and the front bumper is crushed.",
              action: () => this.runClaimsStep(1)
            },
            {
              label: "🚨 Minor neck pain reported",
              text: "No one is in danger, but I feel some minor neck stiffness after the impact.",
              action: () => this.runClaimsStep(1)
            }
          ]);
        }, 400);
      } else if (step === 1) {
        this.safeSetText('aaio-dom-2', 'DE-ESCALATED (PASS)');
        this.safeSetText(this.summaryContent, `POLICYHOLDER SAFETY: Confirmed Safe\nINJURY TRIAGE: No Emergency EMS Required\nSTATUTORY DISCLOSURE: Issued\nNEXT: Policy & Scene Verification`);

        this.registerTimeout(() => {
          this.addMessage('Angel', "I am so glad to hear you are safe. Take a slow breath. We will open your file and take care of everything. What is your policy number or the name on your insurance card?");
          this.setChips([
            {
              label: "📋 Sarah Jenkins (Policy 884-Delta)",
              text: "Policy number is 884-Delta, Sarah Jenkins.",
              action: () => this.runClaimsStep(2)
            }
          ]);
        }, 500);
      } else if (step === 2) {
        this.safeSetText(this.summaryContent, `INSURED: Sarah Jenkins\nPOLICY: 884-Delta (Verified Active)\nCOVERAGE: Comprehensive / Collision $500 Ded\nROADSIDE TOW: Standby`);

        this.registerTimeout(() => {
          this.addMessage('Angel', "Thank you, Sarah. Your policy is active with collision coverage. To help your adjuster estimate repairs and arrange a tow, please drag and drop a photo of the vehicle damage or the accident scene into this chat.");
          if (this.dropzone) this.dropzone.style.display = 'block';
          this.setChips([
            {
              label: "📸 Simulate Damage Photo Drop",
              text: "I just uploaded the photo of the front-end damage.",
              action: () => {
                this.handleImageDataUrl(SAMPLE_CAR_DAMAGE_SVG, 'Front Bumper Fascia & Radiator Support', 'Tier 2 Moderate Impact (No Frame Crush)');
              }
            }
          ]);
        }, 600);
      } else if (step === 3) {
        this.safeSetText('aaio-dom-4', 'ACORD PHOTO ATTACHED');
        this.safeSetText('aaio-dom-6', 'TEXAS §4101 COMPLIANT');
        
        this.registerTimeout(() => {
          this.addMessage('Angel', "Photo received and logged into your preliminary ACORD 148 notice. AxiRate flagged moderate front fascia damage without structural frame compromise. Claim reference #TX-2609-881 is now open for your assigned adjuster.");
          this.setChips([
            {
              label: "✅ Thank you Angel, file confirmed",
              text: "Thank you Angel, that was smooth and clear.",
              action: () => {
                this.addMessage('Angel', "You're very welcome, Sarah. Your adjuster will call you within two hours. Drive safely!");
                if (this.chipsContainer) {
                  this.chipsContainer.innerHTML = '<span style="font-size:0.75rem; color:#1D4ED8; font-weight:800;">✓ PRELIMINARY CLAIMS FILE ASSEMBLED IN 52 SECONDS · 0 ADJUDICATION BREACHES</span>';
                }
                this.dispatchHandoffEvent({
                  call_id: this.callId,
                  mode: this.mode,
                  state: 'COMPLETE',
                  timestamp: new Date().toISOString(),
                  defect_count: this.activePhotoDataUrl ? 1 : 0,
                  photo_attached: !!this.activePhotoDataUrl
                });
              }
            }
          ]);
        }, 700);
      }
    }

    handleImageFile(file) {
      if (typeof FileReader === 'undefined') return;
      const reader = new FileReader();
      reader.onload = (e) => {
        const name = this.mode === 'plumbing' ? 'Water Heater Tank & TPR Valve' : 'Front Bumper Crush (Right)';
        const severity = this.mode === 'plumbing' ? 'Active Pressurized Tank Leak' : 'Tier 2 Moderate Bodywork Impact';
        this.handleImageDataUrl(e.target.result, name, severity, file.name);
      };
      reader.readAsDataURL(file);
    }

    handleImageDataUrl(dataUrl, fixtureName, severity, filename = 'site_photo.jpg') {
      this.activePhotoDataUrl = dataUrl;
      if (this.dropzone) this.dropzone.style.display = 'none';

      // Render photo in chat bubble
      if (typeof document !== 'undefined') {
        const msg = document.createElement('div');
        msg.className = 'aaio-msg user';
        msg.innerHTML = `
          <div class="aaio-msg-author">You (Photo Upload)</div>
          <div style="margin-bottom:6px;">Uploaded: <strong>${this.escapeHtml(filename)}</strong></div>
          <img src="${dataUrl}" alt="${this.escapeHtml(fixtureName)}" style="max-width:180px; max-height:120px; border-radius:6px; border:1px solid #CBD5E1; display:block;">
        `;
        if (this.streamEl) {
          this.streamEl.appendChild(msg);
          this.streamEl.scrollTop = this.streamEl.scrollHeight;
        }
      }

      // Update right-hand AxiRate visual telemetry pane
      if (this.photoCard) this.photoCard.style.display = 'block';
      if (this.previewImg) this.previewImg.src = dataUrl;
      this.safeSetText(this.fixtureName, fixtureName);
      this.safeSetText(this.severityLabel, severity);
      this.safeSetText(this.photoMeta, `Verified Exif Timestamp: ${new Date().toLocaleTimeString()} · Geo: Customer Premise`);

      if (this.mode === 'plumbing') {
        this.safeSetHtml(this.partsList, `• 50-Gal Gas Atmospheric Tank (Rheem PROG50)<br>• 3/4" Brass Full-Port Ball Valve<br>• 3/4" Dielectric Unions (x2)<br>• Thermal Expansion Tank 2-Gal`);
        if (this.summaryContent) {
          this.summaryContent.innerText += `\n\n[AXIRATE PHOTO AUDIT]:\nFIXTURE: ${fixtureName}\nSEVERITY: ${severity}\nESTIMATED TICKET: $1,450 - $1,650\nPARTS PRE-LOADED: 4 Units Staged for Truck #4`;
        }
        this.runPlumbingStep(3);
      } else {
        this.safeSetHtml(this.partsList, `• OEM Front Fascia Bumper Cover<br>• Right Headlamp Assembly<br>• Radiator Core Support Bracket Alignment<br>• Estimated Labor: 4.5 hrs refinish`);
        if (this.summaryContent) {
          this.summaryContent.innerText += `\n\n[AXIRATE DAMAGE AUDIT]:\nZONE: Front Right Fascia\nSEVERITY: ${severity}\nAIRBAG DEPLOYMENT: None Detected\nRECORD STAMP: Preliminary ACORD 148 File`;
        }
        this.runClaimsStep(3);
      }
    }

    handleCustomSend() {
      if (!this.customInput) return;
      const val = this.customInput.value.trim();
      if (!val) return;
      this.addMessage('You', val);
      this.customInput.value = '';

      // Auto progression based on input
      this.registerTimeout(() => {
        if (this.mode === 'plumbing') {
          if (this.step < 3) this.runPlumbingStep(this.step + 1);
        } else {
          if (this.step < 3) this.runClaimsStep(this.step + 1);
        }
      }, 500);
    }

    initVisualizer() {
      if (typeof document === 'undefined') return;
      const canvas = document.getElementById('aaio-waveform-canvas');
      if (!canvas || typeof canvas.getContext !== 'function') return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      let angle = 0;

      const self = this;
      function draw() {
        if (!self.modal || self.modal.style.display === 'none') return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#0B132B';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.strokeStyle = '#3B82F6';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let x = 0; x < canvas.width; x += 4) {
          const y = canvas.height / 2 + Math.sin(x * 0.05 + angle) * 8 * Math.cos(angle * 0.5);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        angle += 0.08;
        if (typeof requestAnimationFrame === 'function') {
          self.animFrameId = requestAnimationFrame(draw);
        }
      }
      draw();
    }
  }

  // Create single instance
  const instance = new BrowserDemoController();

  // Expose globally to window or Node global
  if (typeof globalScope !== 'undefined') {
    globalScope.AgentAngelBrowserDemo = instance;
    globalScope.BrowserDemoController = BrowserDemoController;
  }

  // Automatic DOM initialization
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        instance.init();
      });
    } else {
      instance.init();
    }
  }

  // CommonJS export for Node testing
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      BrowserDemoController,
      AgentAngelBrowserDemo: instance,
      instance,
      MODAL_HTML,
      MODAL_CSS,
      SAMPLE_WATER_HEATER_SVG,
      SAMPLE_CAR_DAMAGE_SVG,
      HANDOFF_EVENT_NAME
    };
  }

})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
