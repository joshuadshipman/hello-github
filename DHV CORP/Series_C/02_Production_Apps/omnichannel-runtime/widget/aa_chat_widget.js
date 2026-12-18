/**
 * AgentAngel Production Chat Widget Core (OMNI-CHAT-020 & OMNI-CHAT-021)
 * ======================================================================
 * Authority: Law T4.2 (Brand Law & aa.io Light Surface Law)
 *            DoD OMNI-CHAT-020 (Vanilla JS, Shadow DOM, single-file IIFE, zero dependencies)
 *            DoD OMNI-CHAT-021 (Streaming render, ReadableStream client, Last-Event-ID resume,
 *                               exponential backoff, jitter, offline notice, deduplication by event_id,
 *                               transcript restore via GET /chat/transcript)
 *
 * Requirements:
 * 1. Single-file IIFE, zero external dependencies, 0 CDN loads, 0 remote fonts.
 * 2. Shadow DOM encapsulation for 100% host page isolation.
 * 3. Script attributes: data-tenant, data-api-base.
 * 4. UI Components:
 *    - Floating launcher button in lower right.
 *    - Expandable panel with header ("AI assistant" label), message list, input area, send button.
 *    - Offline/reconnection notification banner.
 *    - Typing indicator and system handoff notices.
 *    - Strictly textContent for all user/server messages (zero innerHTML with message data).
 * 5. Colour Tokens:
 *    - Background: #EEF0F4
 *    - Panel: #FFFFFF
 *    - Ink: #0F172A
 *    - Primary: #3b82f6
 *    - Navy: #172554
 * 6. Streaming Client & Backend Integration:
 *    - GET /chat/config?tenant=<tenantId>
 *    - POST /chat/sessions -> session_id, token, greeting
 *    - GET /chat/transcript -> restores previous messages
 *    - GET /chat/stream -> fetch + ReadableStream with Last-Event-ID and Bearer token
 *    - POST /chat/messages -> sends customer messages
 */

(function () {
  'use strict';

  // Prevent multiple initializations on the same document
  if (typeof window !== 'undefined' && window.__AgentAngelChatWidgetLoaded) return;
  if (typeof window !== 'undefined') {
    window.__AgentAngelChatWidgetLoaded = true;
  }

  // Canonical Brand Colour Tokens
  const THEME = Object.freeze({
    background: '#EEF0F4',
    panel: '#FFFFFF',
    ink: '#0F172A',
    primary: '#3b82f6',
    navy: '#172554',
    muted: '#64748B',
    border: '#E2E8F0',
    assistantBubble: '#F1F5F9',
    userBubble: '#3b82f6'
  });

  // Extract script configuration attributes
  const currentScript = (typeof document !== 'undefined')
    ? (document.currentScript || document.querySelector('script[data-tenant]'))
    : null;
  const tenantId = (currentScript && currentScript.getAttribute('data-tenant')) || 'default';
  const apiBase = ((currentScript && currentScript.getAttribute('data-api-base')) || '').replace(/\/+$/, '');

  // Session state
  let sessionToken = null;
  let conversationId = null;
  let isPanelOpen = false;
  let isSending = false;
  let messageCounter = 0;
  let activeStreamAbort = null;
  let typingTimeout = null;

  function mintMessageId() {
    messageCounter += 1;
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `msg_${Date.now()}_${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
    }
    return `msg_${Date.now()}_${messageCounter}`;
  }

  function formatTime(date) {
    const d = date ? new Date(date) : new Date();
    const h = String(d.getHours()).padStart(2, '0');
    const m = String(d.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  }

  // Tenant Branding & Hex Color Security Module (OMNI-CHAT-024)
  const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

  function validateHexColor(color) {
    if (typeof color !== 'string') return false;
    return HEX_COLOR_REGEX.test(color.trim());
  }

  function sanitizeHexColor(color, fallback) {
    if (validateHexColor(color)) {
      return color.trim().toLowerCase();
    }
    return fallback;
  }

  function resolveBrandingTheme(config) {
    if (!config || typeof config !== 'object') {
      return Object.freeze(Object.assign({}, THEME));
    }
    if (
      config.signature_valid === false ||
      config.signatureValid === false ||
      config.verified === false ||
      config.bad_signature === true ||
      config.invalid_signature === true
    ) {
      return Object.freeze(Object.assign({}, THEME));
    }
    const rawColors = (config.branding && config.branding.colors) ||
                      (config.config && config.config.theme) ||
                      config.theme ||
                      config.colors ||
                      {};
    if (typeof rawColors !== 'object' || rawColors === null) {
      return Object.freeze(Object.assign({}, THEME));
    }
    return Object.freeze({
      background: sanitizeHexColor(rawColors.background, THEME.background),
      panel: sanitizeHexColor(rawColors.panel, THEME.panel),
      ink: sanitizeHexColor(rawColors.ink, THEME.ink),
      primary: sanitizeHexColor(rawColors.primary, THEME.primary),
      navy: sanitizeHexColor(rawColors.navy, THEME.navy)
    });
  }

  // Pure Reconnection & Deduplication Engine (Clean-room, zero Math random)
  function cryptoRandomSource() {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0] / 4294967296;
    }
    return 0.5;
  }

  function computeBackoffDelay(attempt, baseDelayMs, maxDelayMs) {
    const exponent = Math.min(attempt - 1, 52);
    const raw = baseDelayMs * Math.pow(2, exponent);
    return Math.min(raw, maxDelayMs);
  }

  function applyJitter(delay, maxDelayMs, jitterRatio, randFn) {
    const sample = randFn();
    const spread = delay * jitterRatio;
    const offset = (sample * 2 - 1) * spread;
    return Math.max(0, Math.min(delay + offset, maxDelayMs));
  }

  function createEventDeduplicator(maxSize) {
    const cap = maxSize || 1000;
    const seen = new Set();
    const ring = [];
    return {
      has(id) {
        if (!id || typeof id !== 'string') return false;
        return seen.has(id);
      },
      track(id) {
        if (!id || typeof id !== 'string') return false;
        if (seen.has(id)) return false;
        seen.add(id);
        ring.push(id);
        if (ring.length > cap) {
          const evicted = ring.shift();
          seen.delete(evicted);
        }
        return true;
      },
      clear() {
        seen.clear();
        ring.length = 0;
      },
      size() {
        return seen.size;
      }
    };
  }

  function createReconnectMachine(config) {
    const cfg = config || {};
    const baseDelayMs = (cfg.options && cfg.options.baseDelayMs) || 1000;
    const maxDelayMs = (cfg.options && cfg.options.maxDelayMs) || 30000;
    const jitterRatio = (cfg.options && cfg.options.jitterRatio) || 0.2;
    const randFn = typeof cfg.random === 'function' ? cfg.random : cryptoRandomSource;
    const schedule = typeof cfg.schedule === 'function' ? cfg.schedule : ((fn, d) => setTimeout(fn, d));
    const cancel = typeof cfg.cancel === 'function' ? cfg.cancel : ((id) => clearTimeout(id));
    const onStateChange = typeof cfg.onStateChange === 'function' ? cfg.onStateChange : null;

    const deduplicator = createEventDeduplicator(1000);
    let state = 'idle';
    let attempt = 0;
    let timerId = null;
    let lastEventId = cfg.initialLastEventId || null;
    let closed = false;

    function transition(next, meta) {
      if (state === next) return;
      const previous = state;
      state = next;
      if (onStateChange) {
        onStateChange({
          previous,
          state: next,
          attempt,
          lastEventId,
          meta: meta || null,
          isOffline: next === 'offline',
          isReconnecting: next === 'reconnecting'
        });
      }
    }

    function clearTimer() {
      if (timerId !== null) {
        cancel(timerId);
        timerId = null;
      }
    }

    function scheduleReconnect() {
      if (closed) return;
      attempt += 1;
      const base = computeBackoffDelay(attempt, baseDelayMs, maxDelayMs);
      const delay = applyJitter(base, maxDelayMs, jitterRatio, randFn);
      transition('reconnecting', { delay, attempt });
      clearTimer();
      timerId = schedule(() => {
        timerId = null;
        dispatch('timer_fired');
      }, delay);
    }

    function dispatch(event, payload) {
      switch (event) {
        case 'connect':
          if (closed || state === 'connecting' || state === 'open') return { state, lastEventId };
          clearTimer();
          attempt = 0;
          transition('connecting');
          return { state, lastEventId };

        case 'opened':
          if (closed) return { state, lastEventId };
          clearTimer();
          attempt = 0;
          transition('open', payload);
          return { state, lastEventId };

        case 'message': {
          let isDup = false;
          if (payload && typeof payload.id === 'string' && payload.id.length > 0) {
            const fresh = deduplicator.track(payload.id);
            if (fresh) {
              lastEventId = payload.id;
            } else {
              isDup = true;
            }
          }
          return { state, lastEventId, isDuplicate: isDup };
        }

        case 'drop':
          if (closed || state === 'offline') return { state, lastEventId };
          clearTimer();
          scheduleReconnect();
          return { state, lastEventId };

        case 'offline':
          if (closed) return { state, lastEventId };
          clearTimer();
          transition('offline', payload);
          return { state, lastEventId };

        case 'online':
          if (closed || state !== 'offline') return { state, lastEventId };
          attempt = 0;
          transition('connecting');
          return { state, lastEventId };

        case 'timer_fired':
          if (closed || state !== 'reconnecting') return { state, lastEventId };
          transition('connecting', { attempt });
          return { state, lastEventId };

        case 'close':
          clearTimer();
          closed = true;
          transition('closed', payload);
          return { state, lastEventId, closed: true };

        default:
          return { state, lastEventId };
      }
    }

    return {
      dispatch,
      getState: () => state,
      getAttempt: () => attempt,
      getLastEventId: () => lastEventId,
      setLastEventId: (id) => { if (id) lastEventId = id; },
      isDuplicate: (id) => deduplicator.has(id),
      trackEvent: (id) => deduplicator.track(id)
    };
  }

  // Stylesheet template for Shadow DOM
  const STYLES = `
    :host {
      --aa-bg: ${THEME.background};
      --aa-panel: ${THEME.panel};
      --aa-ink: ${THEME.ink};
      --aa-primary: ${THEME.primary};
      --aa-navy: ${THEME.navy};
      --aa-muted: ${THEME.muted};
      --aa-border: ${THEME.border};
      font-family: inherit;
      box-sizing: border-box;
      -webkit-font-smoothing: antialiased;
    }

    *, *::before, *::after {
      box-sizing: inherit;
    }

    .aa-launcher {
      position: fixed;
      bottom: calc(24px + env(safe-area-inset-bottom, 0px));
      right: calc(24px + env(safe-area-inset-right, 0px));
      width: 60px;
      height: 60px;
      border-radius: 50%;
      background: var(--aa-primary);
      color: #FFFFFF;
      border: none;
      box-shadow: 0 4px 14px rgba(23, 37, 84, 0.25);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 2147483647;
      transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), background-color 0.15s ease;
    }

    .aa-launcher:hover {
      transform: scale(1.05);
      background: var(--aa-navy);
    }

    .aa-launcher:focus-visible {
      outline: 3px solid var(--aa-primary);
      outline-offset: 3px;
    }

    .aa-launcher-icon {
      width: 28px;
      height: 28px;
      fill: currentColor;
    }

    .aa-panel {
      position: fixed;
      bottom: calc(96px + env(safe-area-inset-bottom, 0px));
      right: calc(24px + env(safe-area-inset-right, 0px));
      width: 400px;
      max-width: 400px;
      height: 640px;
      max-height: 640px;
      background: var(--aa-panel);
      border-radius: 16px;
      box-shadow: 0 12px 36px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.08);
      border: 1px solid var(--aa-border);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      z-index: 2147483646;
      opacity: 0;
      transform: translateY(16px) scale(0.96);
      pointer-events: none;
      transition: opacity 0.22s cubic-bezier(0.16, 1, 0.3, 1), transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .aa-panel.aa-open {
      opacity: 1;
      transform: translateY(0) scale(1);
      pointer-events: auto;
    }

    @media (max-width: 480px) {
      .aa-panel {
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        width: 100vw;
        height: 100vh;
        max-width: 100vw;
        max-height: 100vh;
        border-radius: 0;
        border: none;
        box-shadow: none;
      }

      .aa-panel.aa-open {
        transform: translateY(0);
      }

      .aa-header {
        border-radius: 0;
        padding-top: calc(16px + env(safe-area-inset-top, 0px));
        padding-left: calc(16px + env(safe-area-inset-left, 0px));
        padding-right: calc(16px + env(safe-area-inset-right, 0px));
      }

      .aa-messages {
        padding-left: calc(16px + env(safe-area-inset-left, 0px));
        padding-right: calc(16px + env(safe-area-inset-right, 0px));
      }

      .aa-input-area {
        padding-bottom: calc(12px + env(safe-area-inset-bottom, 0px));
        padding-left: calc(16px + env(safe-area-inset-left, 0px));
        padding-right: calc(16px + env(safe-area-inset-right, 0px));
      }

      .aa-launcher {
        bottom: calc(16px + env(safe-area-inset-bottom, 0px));
        right: calc(16px + env(safe-area-inset-right, 0px));
      }
    }

    .aa-header {
      background: var(--aa-navy);
      color: #FFFFFF;
      padding: 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-top-left-radius: 16px;
      border-top-right-radius: 16px;
    }

    .aa-header-title-wrap {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .aa-header-avatar {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: var(--aa-primary);
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 16px;
      color: #FFFFFF;
      box-shadow: 0 2px 4px rgba(0, 0, 0, 0.15);
    }

    .aa-header-text h3 {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
      line-height: 1.2;
      color: #FFFFFF;
    }

    .aa-header-status {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: #E2E8F0;
      margin-top: 2px;
    }

    .aa-status-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #10B981;
      transition: background-color 0.2s ease;
    }

    .aa-status-dot.aa-status-offline {
      background: #F59E0B;
    }

    .aa-status-dot.aa-status-live {
      background: #10B981;
    }

    .aa-close-btn {
      background: transparent;
      border: none;
      color: #FFFFFF;
      cursor: pointer;
      padding: 6px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      opacity: 0.85;
      font-size: 16px;
    }

    .aa-close-btn:hover {
      opacity: 1;
      background: rgba(255, 255, 255, 0.12);
    }

    .aa-connection-banner {
      display: none;
      background: #FEF3C7;
      color: #92400E;
      font-size: 12px;
      font-weight: 500;
      padding: 6px 12px;
      text-align: center;
      border-bottom: 1px solid #FCD34D;
      animation: aa-banner-fade 0.2s ease-in-out;
    }

    .aa-connection-banner.aa-visible {
      display: block;
    }

    @keyframes aa-banner-fade {
      from { opacity: 0; transform: translateY(-4px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .aa-messages {
      flex: 1;
      overflow-y: auto;
      padding: 16px;
      background: var(--aa-bg);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .aa-msg-row {
      display: flex;
      flex-direction: column;
      max-width: 82%;
    }

    .aa-msg-row.aa-customer {
      align-self: flex-end;
      align-items: flex-end;
    }

    .aa-msg-row.aa-assistant {
      align-self: flex-start;
      align-items: flex-start;
    }

    .aa-msg-row.aa-system-row {
      align-self: center;
      align-items: center;
      width: 100%;
      margin: 4px 0;
    }

    .aa-system-bubble {
      display: inline-block;
      padding: 4px 12px;
      font-size: 11px;
      font-weight: 500;
      color: var(--aa-muted);
      background: #F8FAFC;
      border: 1px solid var(--aa-border);
      border-radius: 12px;
      text-align: center;
    }

    .aa-msg-bubble {
      padding: 10px 14px;
      border-radius: 14px;
      font-size: 14px;
      line-height: 1.45;
      word-break: break-word;
      white-space: pre-wrap;
    }

    .aa-customer .aa-msg-bubble {
      background: var(--aa-primary);
      color: #FFFFFF;
      border-bottom-right-radius: 3px;
    }

    .aa-assistant .aa-msg-bubble {
      background: #FFFFFF;
      color: var(--aa-ink);
      border: 1px solid var(--aa-border);
      border-bottom-left-radius: 3px;
    }

    .aa-msg-time {
      font-size: 10px;
      color: var(--aa-muted);
      margin-top: 4px;
      padding: 0 4px;
    }

    .aa-typing-row {
      align-self: flex-start;
    }

    .aa-typing-bubble {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 8px 12px;
      background: #FFFFFF;
      border: 1px solid var(--aa-border);
      border-radius: 12px 12px 12px 2px;
    }

    .aa-typing-dot {
      width: 6px;
      height: 6px;
      background: #94A3B8;
      border-radius: 50%;
      opacity: 0.6;
      animation: aa-blink 1.4s infinite both;
    }

    .aa-typing-dot:nth-child(1) { animation-delay: 0s; }
    .aa-typing-dot:nth-child(2) { animation-delay: 0.2s; }
    .aa-typing-dot:nth-child(3) { animation-delay: 0.4s; }

    @keyframes aa-blink {
      0%, 80%, 100% { opacity: 0.3; transform: scale(0.8); }
      40% { opacity: 1; transform: scale(1.1); }
    }

    .aa-input-area {
      padding: 12px 16px;
      background: #FFFFFF;
      border-top: 1px solid var(--aa-border);
      display: flex;
      align-items: flex-end;
      gap: 8px;
    }

    .aa-textarea-wrap {
      flex: 1;
      position: relative;
    }

    .aa-textarea {
      width: 100%;
      min-height: 44px;
      max-height: 120px;
      padding: 10px 14px;
      border: 1px solid var(--aa-border);
      border-radius: 10px;
      font-size: 14px;
      font-family: inherit;
      color: var(--aa-ink);
      background: #FFFFFF;
      resize: none;
      outline: none;
      box-sizing: border-box;
      line-height: 1.4;
    }

    .aa-textarea:focus {
      border-color: var(--aa-primary);
      box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.15);
    }

    .aa-input-hint {
      position: absolute;
      top: 12px;
      left: 14px;
      font-size: 14px;
      color: #94A3B8;
      pointer-events: none;
      transition: opacity 0.1s ease;
    }

    .aa-send-btn {
      width: 44px;
      height: 44px;
      background: var(--aa-primary);
      color: #FFFFFF;
      border: none;
      border-radius: 10px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: background-color 0.15s ease, opacity 0.15s ease;
    }

    .aa-send-btn:hover:not(:disabled) {
      background: var(--aa-navy);
    }

    .aa-send-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .aa-send-icon {
      width: 18px;
      height: 18px;
      fill: currentColor;
    }
  `;

  // Construct Shadow DOM element tree if document is available
  if (typeof document === 'undefined') {
    // Environment without document (e.g. static node require), export primitives
    if (typeof module !== 'undefined' && module.exports) {
      module.exports = {
        THEME,
        createReconnectMachine,
        createEventDeduplicator,
        computeBackoffDelay,
        applyJitter,
        validateHexColor,
        resolveBrandingTheme,
        classifyHandoffNotice
      };
    }
    return;
  }

  const hostElement = document.createElement('div');
  hostElement.id = 'agentangel-chat-widget-root';
  const shadow = hostElement.attachShadow({ mode: 'open' });

  const styleTag = document.createElement('style');
  styleTag.textContent = STYLES;
  shadow.appendChild(styleTag);

  // Widget Panel
  const panel = document.createElement('div');
  panel.className = 'aa-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', 'AI assistant chat');

  // Header
  const header = document.createElement('div');
  header.className = 'aa-header';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'aa-header-title-wrap';

  const avatar = document.createElement('div');
  avatar.className = 'aa-header-avatar';
  avatar.textContent = '🤖';

  const textWrap = document.createElement('div');
  textWrap.className = 'aa-header-text';

  const titleHeading = document.createElement('h3');
  titleHeading.textContent = 'Agent Angel';

  const statusSub = document.createElement('div');
  statusSub.className = 'aa-header-status';

  const statusDot = document.createElement('span');
  statusDot.className = 'aa-status-dot';

  const statusText = document.createElement('span');
  // MANDATORY: Prominent "AI assistant" role label
  statusText.textContent = 'AI assistant';

  statusSub.appendChild(statusDot);
  statusSub.appendChild(statusText);
  textWrap.appendChild(titleHeading);
  textWrap.appendChild(statusSub);
  titleWrap.appendChild(avatar);
  titleWrap.appendChild(textWrap);

  const closeBtn = document.createElement('button');
  closeBtn.className = 'aa-close-btn';
  closeBtn.setAttribute('aria-label', 'Close chat');
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', togglePanel);

  header.appendChild(titleWrap);
  header.appendChild(closeBtn);
  panel.appendChild(header);

  // Connection Notification Banner
  const connectionBanner = document.createElement('div');
  connectionBanner.className = 'aa-connection-banner';
  connectionBanner.setAttribute('role', 'status');
  connectionBanner.setAttribute('aria-live', 'polite');
  panel.appendChild(connectionBanner);

  // Messages Area
  const messagesList = document.createElement('div');
  messagesList.className = 'aa-messages';
  messagesList.setAttribute('role', 'log');
  messagesList.setAttribute('aria-live', 'polite');
  panel.appendChild(messagesList);

  // Input Area
  const inputArea = document.createElement('div');
  inputArea.className = 'aa-input-area';

  const textareaWrap = document.createElement('div');
  textareaWrap.className = 'aa-textarea-wrap';

  const textarea = document.createElement('textarea');
  textarea.className = 'aa-textarea';
  textarea.setAttribute('aria-label', 'Message text');
  textarea.setAttribute('rows', '1');

  const inputHint = document.createElement('span');
  inputHint.className = 'aa-input-hint';
  inputHint.textContent = 'Type a message...';

  textarea.addEventListener('input', () => {
    if (textarea.value.length > 0) {
      inputHint.style.opacity = '0';
      inputHint.style.display = 'none';
    } else {
      inputHint.style.display = 'block';
      inputHint.style.opacity = '1';
    }
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`;
  });

  textarea.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  });

  textareaWrap.appendChild(textarea);
  textareaWrap.appendChild(inputHint);

  const sendBtn = document.createElement('button');
  sendBtn.className = 'aa-send-btn';
  sendBtn.setAttribute('aria-label', 'Send message');
  sendBtn.innerHTML = `
    <svg class="aa-send-icon" viewBox="0 0 24 24">
      <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>
    </svg>
  `;
  sendBtn.addEventListener('click', handleSend);

  inputArea.appendChild(textareaWrap);
  inputArea.appendChild(sendBtn);
  panel.appendChild(inputArea);

  // Launcher Button
  const launcher = document.createElement('button');
  launcher.className = 'aa-launcher';
  launcher.setAttribute('aria-label', 'Open AI chat assistant');
  launcher.setAttribute('aria-haspopup', 'dialog');
  launcher.setAttribute('aria-expanded', 'false');
  launcher.innerHTML = `
    <svg class="aa-launcher-icon" viewBox="0 0 24 24">
      <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/>
    </svg>
  `;
  launcher.addEventListener('click', togglePanel);

  shadow.appendChild(panel);
  shadow.appendChild(launcher);

  // Initialize Reconnection State Machine
  const reconnectMachine = createReconnectMachine({
    options: { baseDelayMs: 1000, maxDelayMs: 30000, jitterRatio: 0.2 },
    schedule: (fn, delay) => setTimeout(fn, delay),
    cancel: (id) => clearTimeout(id),
    onStateChange: handleStateChange
  });

  function handleStateChange(change) {
    if (change.state === 'offline') {
      connectionBanner.textContent = 'You are offline. Reconnecting when connection is restored...';
      connectionBanner.classList.add('aa-visible');
      statusDot.classList.add('aa-status-offline');
      statusDot.classList.remove('aa-status-live');
    } else if (change.state === 'reconnecting') {
      const attemptNum = change.attempt || 1;
      connectionBanner.textContent = `Connection lost. Reconnecting (attempt ${attemptNum})...`;
      connectionBanner.classList.add('aa-visible');
      statusDot.classList.add('aa-status-offline');
      statusDot.classList.remove('aa-status-live');
    } else if (change.state === 'open') {
      connectionBanner.classList.remove('aa-visible');
      statusDot.classList.remove('aa-status-offline');
      statusDot.classList.add('aa-status-live');
    } else if (change.state === 'connecting') {
      if (change.attempt > 0) {
        connectionBanner.textContent = `Attempting reconnection...`;
        connectionBanner.classList.add('aa-visible');
      }
    } else if (change.state === 'closed') {
      connectionBanner.textContent = 'Chat session ended.';
      connectionBanner.classList.add('aa-visible');
    }
  }

  // Network offline / online lifecycle bindings
  if (typeof window !== 'undefined') {
    window.addEventListener('offline', () => {
      reconnectMachine.dispatch('offline');
      if (activeStreamAbort) {
        try { activeStreamAbort.abort(); } catch (_) {}
        activeStreamAbort = null;
      }
    });

    window.addEventListener('online', () => {
      reconnectMachine.dispatch('online');
      if (sessionToken && apiBase) {
        startStream();
      }
    });
  }

  // Append root to host DOM once document is ready
  function mount() {
    if (!document.body) {
      window.addEventListener('DOMContentLoaded', mount);
      return;
    }
    document.body.appendChild(hostElement);
    initSession();
  }
  mount();

  function togglePanel() {
    isPanelOpen = !isPanelOpen;
    if (isPanelOpen) {
      panel.classList.add('aa-open');
      launcher.setAttribute('aria-expanded', 'true');
      setTimeout(() => textarea.focus(), 150);
    } else {
      panel.classList.remove('aa-open');
      launcher.setAttribute('aria-expanded', 'false');
    }
  }

  // Appends a message bubble strictly using textContent to prevent XSS
  function appendMessage(role, text) {
    const row = document.createElement('div');
    row.className = `aa-msg-row ${role === 'customer' ? 'aa-customer' : 'aa-assistant'}`;

    const bubble = document.createElement('div');
    bubble.className = 'aa-msg-bubble';
    // STRICT: Set message text via textContent only
    bubble.textContent = text;

    const time = document.createElement('div');
    time.className = 'aa-msg-time';
    time.textContent = formatTime();

    row.appendChild(bubble);
    row.appendChild(time);
    messagesList.appendChild(row);
    messagesList.scrollTop = messagesList.scrollHeight;
  }

  function appendSystemNotice(text) {
    const row = document.createElement('div');
    row.className = 'aa-msg-row aa-system-row';

    const bubble = document.createElement('div');
    bubble.className = 'aa-system-bubble';
    bubble.textContent = text;

    row.appendChild(bubble);
    messagesList.appendChild(row);
    messagesList.scrollTop = messagesList.scrollHeight;
  }

  function showTypingIndicator() {
    hideTypingIndicator();
    const row = document.createElement('div');
    row.className = 'aa-msg-row aa-assistant aa-typing-row';
    row.id = 'aa-active-typing';

    const bubble = document.createElement('div');
    bubble.className = 'aa-typing-bubble';

    const d1 = document.createElement('span'); d1.className = 'aa-typing-dot';
    const d2 = document.createElement('span'); d2.className = 'aa-typing-dot';
    const d3 = document.createElement('span'); d3.className = 'aa-typing-dot';

    bubble.appendChild(d1);
    bubble.appendChild(d2);
    bubble.appendChild(d3);
    row.appendChild(bubble);

    messagesList.appendChild(row);
    messagesList.scrollTop = messagesList.scrollHeight;

    if (typingTimeout) clearTimeout(typingTimeout);
    typingTimeout = setTimeout(hideTypingIndicator, 6000);
  }

  function hideTypingIndicator() {
    if (typingTimeout) {
      clearTimeout(typingTimeout);
      typingTimeout = null;
    }
    const existing = messagesList.querySelector('#aa-active-typing');
    if (existing) {
      existing.remove();
    }
  }

  /**
   * Cross-system handoff/escalation notice classifier (Pass 3 seam).
   * Maps the canonical escalation contract (schemas/escalation.schema.json:
   * status OPEN|ACKNOWLEDGED|RESOLVED) to a widget-safe notice. Must never
   * claim a transfer is complete unless the backend reports status
   * RESOLVED -- an OPEN/ACKNOWLEDGED/missing/unrecognized status is still
   * pending and must not be announced to the customer as already handed off.
   */
  function classifyHandoffNotice(payload) {
    const status = payload && payload.status;
    const explicitSummary = payload && payload.summary;
    if (status === 'RESOLVED') {
      return explicitSummary || 'Conversation transferred to specialist';
    }
    if (status === 'ACKNOWLEDGED') {
      return explicitSummary || 'A specialist has been notified and will join shortly';
    }
    return explicitSummary || 'Connecting you with a specialist now';
  }

  function handleStreamEvent(eventName, payload) {
    if (eventName === 'typing') {
      if (payload && payload.isTyping === false) {
        hideTypingIndicator();
      } else {
        showTypingIndicator();
      }
    } else if (eventName === 'message.sent' || eventName === 'message') {
      hideTypingIndicator();
      const msgText = (payload && (payload.text || payload.content || payload.message)) || (typeof payload === 'string' ? payload : '');
      const role = (payload && payload.role) || 'assistant';
      if (msgText) {
        appendMessage(role, msgText);
      }
    } else if (eventName === 'delivery') {
      // Message delivery notification acknowledged
    } else if (eventName === 'handoff' || eventName === 'escalation') {
      hideTypingIndicator();
      appendSystemNotice(classifyHandoffNotice(payload));
    }
  }

  function parseAndDispatchSSEFrame(block) {
    const lines = block.split('\n');
    let eventName = 'message';
    let eventId = null;
    let dataStr = '';

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('id:')) {
        eventId = line.slice(3).trim();
      } else if (line.startsWith('data:')) {
        dataStr += (dataStr ? '\n' : '') + line.slice(5).trim();
      }
    }

    let payload = dataStr;
    try {
      payload = JSON.parse(dataStr);
    } catch (_) {}

    const snap = reconnectMachine.dispatch('message', { id: eventId, data: payload, type: eventName });
    if (snap.isDuplicate) {
      return; // De-duplicated, ignore frame
    }

    handleStreamEvent(eventName, payload);
  }

  // ReadableStream widget stream client with Last-Event-ID resume
  async function startStream() {
    if (!apiBase || !sessionToken) return;

    if (activeStreamAbort) {
      try { activeStreamAbort.abort(); } catch (_) {}
      activeStreamAbort = null;
    }

    reconnectMachine.dispatch('connect');
    const controller = new AbortController();
    activeStreamAbort = controller;

    const streamHeaders = {
      'Authorization': `Bearer ${sessionToken}`,
      'Accept': 'text/event-stream'
    };

    const lastId = reconnectMachine.getLastEventId();
    if (lastId) {
      streamHeaders['Last-Event-ID'] = lastId;
    }

    try {
      const res = await fetch(`${apiBase}/chat/stream`, {
        method: 'GET',
        headers: streamHeaders,
        signal: controller.signal
      });

      if (!res.ok) {
        reconnectMachine.dispatch('drop', { status: res.status });
        return;
      }

      reconnectMachine.dispatch('opened');

      if (!res.body || typeof res.body.getReader !== 'function') {
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop();

        for (const block of parts) {
          if (!block.trim() || block.startsWith(':')) continue;
          parseAndDispatchSSEFrame(block);
        }
      }

      reconnectMachine.dispatch('drop', { reason: 'stream_ended' });
    } catch (err) {
      if (err.name === 'AbortError') return;
      reconnectMachine.dispatch('drop', { error: err.message });
    }
  }

  // Restore transcript on initial load via GET /chat/transcript
  async function restoreTranscript() {
    if (!apiBase || !sessionToken) return;

    try {
      const res = await fetch(`${apiBase}/chat/transcript`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${sessionToken}`
        }
      });

      if (res.ok) {
        const data = await res.json();
        const items = data.messages || data.events || data.transcript || [];
        if (Array.isArray(items) && items.length > 0) {
          messagesList.textContent = ''; // Clear default if historical messages exist

          for (const item of items) {
            const role = item.role || (item.type === 'message.received' ? 'customer' : 'assistant');
            const text = item.text || item.content || (item.data && item.data.text);
            const id = item.id || item.event_id || item.eventId;

            if (id) {
              reconnectMachine.trackEvent(id);
              reconnectMachine.setLastEventId(id);
            }

            if (text) {
              appendMessage(role, text);
            }
          }
        }
      }
    } catch (_) {}
  }

  // Initialize session via backend endpoints if apiBase is configured
  async function initSession() {
    if (!apiBase) {
      appendMessage('assistant', 'Hello! I am your AI assistant. How can I help you today?');
      return;
    }

    try {
      // 1. Fetch tenant config if available
      try {
        const configRes = await fetch(`${apiBase}/chat/config?tenant=${encodeURIComponent(tenantId)}`);
        if (configRes.ok) {
          const configData = await configRes.json();
          const brandingTheme = resolveBrandingTheme(configData);
          hostElement.style.setProperty('--aa-primary', brandingTheme.primary);
          hostElement.style.setProperty('--aa-navy', brandingTheme.navy);
          hostElement.style.setProperty('--aa-bg', brandingTheme.background);
          hostElement.style.setProperty('--aa-panel', brandingTheme.panel);
          hostElement.style.setProperty('--aa-ink', brandingTheme.ink);
        }
      } catch (_) {}

      // 2. Open or create session
      const sessionRes = await fetch(`${apiBase}/chat/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenant_id: tenantId })
      });

      if (sessionRes.ok) {
        const sessionData = await sessionRes.json();
        sessionToken = sessionData.token;
        conversationId = sessionData.conversation_id;

        // 3. Restore transcript on initial load
        await restoreTranscript();

        // 4. Greeting fallback if transcript was empty
        if (messagesList.children.length === 0) {
          const greeting = sessionData.greeting || 'Hello! I am your AI assistant. How can I assist you today?';
          appendMessage('assistant', greeting);
        }

        // 5. Connect streaming client
        startStream();
      } else {
        appendMessage('assistant', 'Hello! I am your AI assistant. How can I help you today?');
      }
    } catch (_) {
      appendMessage('assistant', 'Hello! I am your AI assistant. How can I help you today?');
    }
  }

  // Send message via POST /chat/messages
  async function handleSend() {
    const text = textarea.value.trim();
    if (!text || isSending) return;

    appendMessage('customer', text);
    textarea.value = '';
    inputHint.style.display = 'block';
    inputHint.style.opacity = '1';
    textarea.style.height = '44px';

    if (!apiBase || !sessionToken) {
      isSending = true;
      sendBtn.disabled = true;
      setTimeout(() => {
        appendMessage('assistant', 'Thank you for your message. An intake representative will follow up with you shortly.');
        isSending = false;
        sendBtn.disabled = false;
      }, 500);
      return;
    }

    isSending = true;
    sendBtn.disabled = true;

    try {
      const res = await fetch(`${apiBase}/chat/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${sessionToken}`
        },
        body: JSON.stringify({
          text,
          client_message_id: mintMessageId()
        })
      });

      if (res.ok) {
        const data = await res.json();
        // If stream is active, message will arrive via stream. If non-streaming response returns replies:
        if (reconnectMachine.getState() !== 'open') {
          if (Array.isArray(data.messages)) {
            for (const msg of data.messages) {
              if (msg.text) {
                appendMessage('assistant', msg.text);
              }
            }
          } else if (data.reply) {
            appendMessage('assistant', data.reply);
          }
        }
      } else {
        appendMessage('assistant', 'I apologize, but I encountered an issue sending your message. Please try again or call our support line.');
      }
    } catch (_) {
      appendMessage('assistant', 'Unable to reach the assistant service. Please check your connection or try again.');
    } finally {
      isSending = false;
      sendBtn.disabled = false;
    }
  }

  // Export primitives for test environments
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      THEME,
      createReconnectMachine,
      createEventDeduplicator,
      computeBackoffDelay,
      applyJitter,
      validateHexColor,
      resolveBrandingTheme
    };
  }
})();
