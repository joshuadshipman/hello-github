'use strict';

/**
 * Omnichannel Operator Console Engine (OMNI-ADM-005)
 * ===================================================
 * Minimal operator console page engine for managing active handoffs,
 * inspecting call/chat context, replying across channels, and releasing sessions.
 *
 * Security & Brand Invariants:
 * - API keys are stored strictly IN-MEMORY only (never in localStorage/sessionStorage/cookies).
 * - Zero CDNs: 100% self-hosted/system fonts and vanilla JS.
 * - DHV Light Surface Brand tokens:
 *     Background: #EEF0F4, Panel: #FFFFFF, Primary: #3B82F6, Navy: #172554, Border: #E5E7EB.
 * - ACORD preliminary record stamp mandatory under Texas Insurance Code §4101 (Law T1.29c).
 */

(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.OperatorConsole = factory();
  }
}(typeof self !== 'undefined' ? self : this, function() {

  const BRAND_THEME = Object.freeze({
    background: '#EEF0F4',
    panel: '#FFFFFF',
    primary: '#3B82F6',
    navy: '#172554',
    border: '#E5E7EB',
    slate: '#64748B',
    success: '#10B981',
    warning: '#F59E0B',
    danger: '#EF4444',
  });

  const HANDOFF_STATUS = Object.freeze({
    QUEUED: 'queued',
    ACCEPTED: 'accepted',
    RELEASED: 'released',
  });

  const CHANNELS = Object.freeze({
    VOICE: 'voice',
    SMS: 'sms',
    CHAT: 'chat',
    EMAIL: 'email',
  });

  /**
   * Pass 3: Cross-System Workflows & Handoff Seams (COS-FILE-AUDIT-SERIES-C-CONSOLE-03).
   * Threshold for the post-call Groq/AxiRate defect-flywheel escalation trigger.
   */
  const FLYWHEEL_DEFECT_THRESHOLD = 12;

  /**
   * Factory for creating initial runtime state.
   * Security Invariant: apiKey is kept in memory ONLY.
   */
  function createInitialState(options) {
    const opts = options || {};
    return {
      apiKey: typeof opts.apiKey === 'string' ? opts.apiKey.trim() : '',
      apiBase: typeof opts.apiBase === 'string' ? opts.apiBase.replace(/\/+$/, '') : '',
      connected: false,
      queue: [],
      selectedHandoffId: null,
      selectedPackage: null,
      loading: false,
      error: null,
      activeChannel: CHANNELS.CHAT,
      replyText: '',
      autoRefresh: false,
      lastRefreshedAt: null,
    };
  }

  /**
   * Set API key in memory only.
   * Asserts no storage leakage.
   */
  function setApiKey(state, key) {
    if (!state || typeof state !== 'object') {
      throw new TypeError('state must be a valid object');
    }
    const trimmed = typeof key === 'string' ? key.trim() : '';
    state.apiKey = trimmed;
    state.connected = trimmed.length > 0;
    return state;
  }

  /**
   * Clear API key from memory.
   */
  function clearApiKey(state) {
    if (!state || typeof state !== 'object') {
      throw new TypeError('state must be a valid object');
    }
    state.apiKey = '';
    state.connected = false;
    return state;
  }

  /**
   * Check if state has an active in-memory API key.
   */
  function hasValidApiKey(state) {
    return Boolean(state && typeof state.apiKey === 'string' && state.apiKey.length > 0);
  }

  /**
   * Sanitize text for safe HTML rendering (XSS prevention).
   */
  function sanitizeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Format elapsed wait time from a timestamp or ISO string.
   */
  function formatWaitTime(queuedAt, now) {
    if (!queuedAt) return '0s';
    const start = typeof queuedAt === 'number' ? queuedAt : Date.parse(queuedAt);
    if (!Number.isFinite(start)) return '0s';
    const current = typeof now === 'number'
      ? now
      : (now instanceof Date ? now.getTime() : Date.now());
    const diffSec = Math.max(0, Math.floor((current - start) / 1000));
    if (diffSec < 60) return `${diffSec}s`;
    const minutes = Math.floor(diffSec / 60);
    const seconds = diffSec % 60;
    if (minutes < 60) {
      return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
    }
    const hours = Math.floor(minutes / 60);
    const remMins = minutes % 60;
    return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
  }

  /**
   * Normalize and format priority levels.
   */
  function formatPriority(priority) {
    const raw = typeof priority === 'string' ? priority.trim().toLowerCase() : 'normal';
    switch (raw) {
      case 'critical':
      case 'urgent':
      case 'p0':
        return {
          level: 'critical',
          label: 'CRITICAL',
          color: BRAND_THEME.danger,
          badgeClass: 'badge-priority-critical',
        };
      case 'high':
      case 'p1':
        return {
          level: 'high',
          label: 'HIGH',
          color: BRAND_THEME.warning,
          badgeClass: 'badge-priority-high',
        };
      case 'low':
      case 'p3':
        return {
          level: 'low',
          label: 'LOW',
          color: BRAND_THEME.slate,
          badgeClass: 'badge-priority-low',
        };
      case 'normal':
      case 'p2':
      default:
        return {
          level: 'normal',
          label: 'NORMAL',
          color: BRAND_THEME.primary,
          badgeClass: 'badge-priority-normal',
        };
    }
  }

  /**
   * Channel badge details and iconography.
   */
  function getChannelBadge(channel) {
    const raw = typeof channel === 'string' ? channel.trim().toLowerCase() : 'chat';
    switch (raw) {
      case 'voice':
      case 'phone':
      case 'telephony':
        return { channel: 'voice', label: 'Voice', icon: '📞', badgeClass: 'badge-channel-voice' };
      case 'sms':
      case 'text':
        return { channel: 'sms', label: 'SMS', icon: '💬', badgeClass: 'badge-channel-sms' };
      case 'chat':
      case 'web':
      case 'widget':
        return { channel: 'chat', label: 'Chat', icon: '🌐', badgeClass: 'badge-channel-chat' };
      case 'email':
        return { channel: 'email', label: 'Email', icon: '✉️', badgeClass: 'badge-channel-email' };
      default:
        return { channel: raw, label: raw.toUpperCase(), icon: '📋', badgeClass: 'badge-channel-default' };
    }
  }

  /**
   * Standard ACORD Preliminary Record Stamp under Texas Insurance Code §4101 (Law T1.29c).
   */
  function getAcordPreliminaryStamp(pkg) {
    const createdAt = pkg && (pkg.created_at || pkg.createdAt || (pkg.handoff && (pkg.handoff.createdAt || pkg.handoff.created_at)));
    let isoTimestamp;
    if (createdAt) {
      const d = new Date(createdAt);
      isoTimestamp = Number.isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString();
    } else {
      isoTimestamp = new Date().toISOString();
    }
    return {
      recordType: 'Preliminary - Non-Adjudicated Intake',
      statute: 'Texas Insurance Code §4101',
      classification: 'Administrative Communications Conduit Only',
      disclaimer: 'Preliminary administrative transcript and intake record of claimant observations. Does not constitute formal claims adjustment, coverage determination, or liability apportionment under Texas Insurance Code §4101.',
      timestamp: isoTimestamp,
    };
  }

  /**
   * Plain text representation matching handoff package render.toText specification.
   */
  function toText(pkg, options) {
    const safePkg = pkg && typeof pkg === 'object' ? pkg : {};
    const opts = options && typeof options === 'object' ? options : {};
    const canViewProtected = opts.canViewProtected === true;
    const lines = [];

    const innerHandoff = safePkg.handoff || safePkg;
    const name = innerHandoff.name ||
      (safePkg.customer && safePkg.customer.name) ||
      (innerHandoff.customer && innerHandoff.customer.name) ||
      'Unknown subject';
    lines.push(`Handoff: ${String(name).trim()}`);

    const reason = innerHandoff.reason ||
      innerHandoff.escalation_reason ||
      innerHandoff.escalationReason ||
      'No reason provided.';
    lines.push(`Reason: ${String(reason).trim()}`);

    const verified = innerHandoff.verified === true ||
      (safePkg.customer && safePkg.customer.verified === true) ||
      (innerHandoff.customer && innerHandoff.customer.verified === true);
    lines.push(`Verified: ${verified ? 'yes' : 'no'}`);

    // Facts extraction
    let facts = [];
    if (Array.isArray(innerHandoff.facts)) {
      facts = innerHandoff.facts;
    } else if (innerHandoff.collected_information && typeof innerHandoff.collected_information === 'object') {
      facts = Object.entries(innerHandoff.collected_information).map(([k, v]) => ({
        label: k,
        value: typeof v === 'object' ? JSON.stringify(v) : String(v),
      }));
    } else if (safePkg.collected_information && typeof safePkg.collected_information === 'object') {
      facts = Object.entries(safePkg.collected_information).map(([k, v]) => ({
        label: k,
        value: typeof v === 'object' ? JSON.stringify(v) : String(v),
      }));
    }

    if (facts.length > 0) {
      lines.push('Facts:');
      for (const fact of facts) {
        if (!fact || !fact.label) continue;
        const rawVal = (fact.value !== undefined && fact.value !== null)
          ? (typeof fact.value === 'object' ? JSON.stringify(fact.value) : String(fact.value).trim())
          : 'unknown';
        const val = fact.protected === true && !canViewProtected ? '[protected]' : rawVal;
        lines.push(`- ${String(fact.label).trim()}: ${val}`);
      }
    } else {
      lines.push('Facts: none');
    }

    const openAction = innerHandoff.openAction || safePkg.openAction;
    if (openAction && typeof openAction === 'object') {
      const label = openAction.label ? String(openAction.label).trim() : 'open action';
      const status = openAction.status ? String(openAction.status).trim() : 'unknown';
      lines.push(`Open action: ${label} (${status})`);
      if (openAction.error) {
        lines.push(`Open action error: ${String(openAction.error).trim()}`);
      }
    } else {
      lines.push('Open action: none');
    }

    return lines.join('\n');
  }

  /**
   * Render single queue row item for list view.
   */
  function renderQueueItem(handoff, isSelected, now) {
    if (!handoff || typeof handoff !== 'object') return '';
    const id = handoff.id || handoff.handoff_id || handoff.conversation_id || 'unknown';
    const conversationId = handoff.conversation_id || handoff.conversationId || id;
    const channel = handoff.channel || handoff.caller_channel || handoff.callerChannel || 'chat';
    const queuedAt = handoff.queued_at || handoff.queuedAt || handoff.created_at || handoff.createdAt;
    const priority = handoff.priority || handoff.escalation_priority || 'normal';
    const status = handoff.status || HANDOFF_STATUS.QUEUED;

    const channelInfo = getChannelBadge(channel);
    const priorityInfo = formatPriority(priority);
    const waitTime = formatWaitTime(queuedAt, now);
    const activeClass = isSelected ? 'queue-item-selected' : '';

    return `
      <div class="queue-item ${activeClass}" data-handoff-id="${sanitizeHtml(id)}" data-conversation-id="${sanitizeHtml(conversationId)}">
        <div class="queue-item-header">
          <span class="badge ${channelInfo.badgeClass}">${channelInfo.icon} ${sanitizeHtml(channelInfo.label)}</span>
          <span class="badge ${priorityInfo.badgeClass}">${sanitizeHtml(priorityInfo.label)}</span>
          <span class="queue-item-wait">${sanitizeHtml(waitTime)}</span>
        </div>
        <div class="queue-item-body">
          <div class="queue-item-cid">CID: ${sanitizeHtml(conversationId)}</div>
          <div class="queue-item-status">Status: <strong>${sanitizeHtml(status)}</strong></div>
        </div>
      </div>
    `.trim();
  }

  /**
   * Render complete handoff package details panel.
   */
  function renderHandoffPackage(pkgData, options) {
    if (!pkgData || typeof pkgData !== 'object') {
      return '<div class="empty-state">Select a handoff from the queue to inspect details.</div>';
    }

    const opts = options || {};
    const pkg = pkgData.handoff || pkgData;
    const conversation = pkgData.conversation || null;
    const messages = Array.isArray(pkgData.messages) ? pkgData.messages : (pkg.transcript || []);

    const id = pkg.id || pkg.handoff_id || 'unknown';
    const conversationId = pkg.conversation_id || pkg.conversationId || id;
    const name = pkg.name || (pkg.customer && pkg.customer.name) || 'Unknown caller';
    const reason = pkg.reason || pkg.escalation_reason || 'General Operator Assistance';
    const channel = pkg.channel || (conversation && conversation.channel) || 'chat';
    const status = pkg.status || HANDOFF_STATUS.QUEUED;
    const priority = pkg.priority || 'normal';

    const stamp = getAcordPreliminaryStamp(pkgData);
    const channelInfo = getChannelBadge(channel);
    const priorityInfo = formatPriority(priority);
    const plainTextBlock = toText(pkgData, opts);

    let messagesHtml = '';
    if (messages && messages.length > 0) {
      messagesHtml = messages.map((m) => {
        const role = m.role || m.authorType || m.speaker || 'unknown';
        const text = m.text || m.content || '';
        const ts = m.timestamp || m.createdAt || m.created_at || '';
        const roleClass = role === 'operator' ? 'msg-operator' : (role === 'customer' || role === 'user' ? 'msg-customer' : 'msg-agent');
        let timeStr = '';
        if (ts) {
          const d = new Date(ts);
          timeStr = Number.isFinite(d.getTime()) ? d.toLocaleTimeString() : String(ts);
        }
        return `
          <div class="msg-bubble ${roleClass}">
            <div class="msg-meta">
              <span class="msg-role">${sanitizeHtml(role.toUpperCase())}</span>
              <span class="msg-time">${sanitizeHtml(timeStr)}</span>
            </div>
            <div class="msg-text">${sanitizeHtml(text)}</div>
          </div>
        `;
      }).join('');
    } else {
      messagesHtml = '<div class="text-muted">No transcript entries recorded yet.</div>';
    }

    return `
      <div class="package-view" data-handoff-id="${sanitizeHtml(id)}" data-conversation-id="${sanitizeHtml(conversationId)}">
        <!-- ACORD Preliminary Record Stamp (Law T1.29c) -->
        <div class="acord-stamp-banner">
          <div class="stamp-header">
            <span class="stamp-tag">RECORD TYPE: ${sanitizeHtml(stamp.recordType)}</span>
            <span class="stamp-statute">${sanitizeHtml(stamp.statute)}</span>
          </div>
          <div class="stamp-disclaimer">${sanitizeHtml(stamp.disclaimer)}</div>
        </div>

        <div class="package-header">
          <div>
            <h2 class="caller-name">${sanitizeHtml(name)}</h2>
            <div class="caller-reason">Reason: <strong>${sanitizeHtml(reason)}</strong></div>
            <div class="caller-meta">
              <span class="badge ${channelInfo.badgeClass}">${channelInfo.icon} ${sanitizeHtml(channelInfo.label)}</span>
              <span class="badge ${priorityInfo.badgeClass}">${sanitizeHtml(priorityInfo.label)}</span>
              <span class="badge badge-status">Status: ${sanitizeHtml(status)}</span>
              <span class="cid-label">Conversation ID: <code>${sanitizeHtml(conversationId)}</code></span>
            </div>
          </div>
          <div class="package-controls">
            ${status === HANDOFF_STATUS.QUEUED ? `
              <button id="btn-accept-handoff" class="btn btn-primary" data-handoff-id="${sanitizeHtml(id)}">
                Accept Handoff
              </button>
            ` : ''}
            <button id="btn-release-handoff" class="btn btn-danger" data-conversation-id="${sanitizeHtml(conversationId)}">
              Release Session
            </button>
          </div>
        </div>

        <div class="package-sections">
          <!-- Plain Text / Extracted Summary -->
          <div class="panel-section">
            <h3>Extracted Intent & Package Summary</h3>
            <pre class="to-text-block">${sanitizeHtml(plainTextBlock)}</pre>
          </div>

          <!-- Live Transcript -->
          <div class="panel-section">
            <h3>Conversation Transcript</h3>
            <div class="transcript-container">${messagesHtml}</div>
          </div>

          <!-- Channel Reply Control -->
          <div class="panel-section reply-section">
            <h3>Reply via ${sanitizeHtml(channelInfo.label)}</h3>
            <div class="reply-control-box">
              <textarea id="operator-reply-input" class="reply-textarea" placeholder="Type operator reply to caller via ${sanitizeHtml(channelInfo.label)}..."></textarea>
              <div class="reply-action-row">
                <span class="text-muted small">Transmitting as Operator via ${sanitizeHtml(channelInfo.label)} channel.</span>
                <button id="btn-send-reply" class="btn btn-primary" data-conversation-id="${sanitizeHtml(conversationId)}">
                  Send Reply
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `.trim();
  }

  /**
   * Format human-readable error string.
   */
  function formatErrorMessage(err) {
    if (!err) return 'Unknown error occurred.';
    if (typeof err === 'string') return err;
    if (err.message) return err.message;
    if (err.error) return typeof err.error === 'string' ? err.error : JSON.stringify(err.error);
    return String(err);
  }

  /**
   * Build authorization headers for API calls.
   */
  function buildApiHeaders(apiKey) {
    const key = typeof apiKey === 'string' ? apiKey.trim() : '';
    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
    if (key) {
      headers['Authorization'] = `Bearer ${key}`;
      headers['x-api-key'] = key;
    }
    return headers;
  }

  /**
   * Webhook/API payload contract validation (Pass 3 cross-system seam).
   * Rejects malformed/foreign queue items and handoff packages before they
   * reach rendering/sanitization or in-memory state.
   */
  function isValidHandoffPayload(payload) {
    if (!payload || typeof payload !== 'object') return false;
    const handoff = payload.handoff || payload;
    if (!handoff || typeof handoff !== 'object') return false;
    const id = handoff.id || handoff.handoff_id || handoff.conversation_id || handoff.conversationId;
    return typeof id === 'string' && id.length > 0;
  }

  /**
   * Post-call 12-defect Groq/AxiRate flywheel trigger. Fires exactly once per
   * conversation once the defect count reaches FLYWHEEL_DEFECT_THRESHOLD;
   * never fires on negative, NaN, or non-numeric defect counts.
   */
  function triggerPostCallFlywheel(conversationId, defectCount, deps) {
    const d = deps || {};
    const fired = d.fired || new Set();
    const flywheel = d.flywheel || { trigger: function () {} };

    if (typeof conversationId !== 'string' || conversationId.length === 0) {
      return { ok: false, fired: false, reason: 'invalid_conversation_id' };
    }
    if (!Number.isFinite(defectCount) || defectCount < 0) {
      return { ok: false, fired: false, reason: 'invalid_defect_count' };
    }
    if (defectCount < FLYWHEEL_DEFECT_THRESHOLD) {
      return { ok: true, fired: false, reason: 'below_threshold' };
    }
    if (fired.has(conversationId)) {
      return { ok: true, fired: false, reason: 'already_fired' };
    }
    flywheel.trigger({ conversationId, defectCount, threshold: FLYWHEEL_DEFECT_THRESHOLD });
    fired.add(conversationId);
    return { ok: true, fired: true };
  }

  /**
   * verify_prospect_gate handoff before release-to-automated. Fail-closed:
   * a missing gate function, a thrown error, or any non-strict-true result
   * blocks the release. Only an explicit `{ pass: true }` opens it.
   */
  function verifyProspectGateForRelease(pkg, deps) {
    const d = deps || {};
    const gate = d.verifyProspectGate;

    if (typeof gate !== 'function') {
      return { ok: false, blocked: true, reason: 'gate_unavailable' };
    }
    let result;
    try {
      result = gate(pkg);
    } catch (err) {
      return { ok: false, blocked: true, reason: 'gate_threw', error: err && err.message };
    }
    if (!result || result.pass !== true) {
      return { ok: false, blocked: true, reason: (result && result.reason) || 'gate_denied' };
    }
    return { ok: true, blocked: false };
  }

  /**
   * Second Brain sync of a resolved handoff record. Best-effort: a Second
   * Brain outage must never throw into the caller or block the UI, but the
   * outcome is always reported explicitly rather than swallowed.
   */
  function syncHandoffToSecondBrain(record, deps) {
    const d = deps || {};
    const secondBrain = d.secondBrain;

    if (!record || typeof record !== 'object') {
      return { ok: false, synced: false, reason: 'invalid_record' };
    }
    if (!secondBrain || typeof secondBrain.sync !== 'function') {
      return { ok: false, synced: false, reason: 'second_brain_unavailable' };
    }
    try {
      secondBrain.sync(record);
      return { ok: true, synced: true };
    } catch (err) {
      return { ok: false, synced: false, reason: 'sync_failed', error: err && err.message };
    }
  }

  /**
   * State mutators for action transitions.
   */
  function acceptHandoffInState(state, handoffId) {
    if (!state || !state.queue) return state;
    const matchId = (obj) => {
      if (!obj || typeof obj !== 'object') return false;
      return obj.id === handoffId ||
        obj.handoff_id === handoffId ||
        obj.conversation_id === handoffId ||
        obj.conversationId === handoffId;
    };
    const item = state.queue.find(matchId);
    if (item) {
      item.status = HANDOFF_STATUS.ACCEPTED;
    }
    if (state.selectedPackage) {
      const pkg = state.selectedPackage.handoff || state.selectedPackage;
      if (matchId(pkg)) {
        pkg.status = HANDOFF_STATUS.ACCEPTED;
      }
    }
    return state;
  }

  function releaseHandoffInState(state, conversationId) {
    if (!state || !state.queue) return state;
    state.queue = state.queue.filter((q) => {
      const cid = q.conversation_id || q.conversationId || q.id || q.handoff_id;
      return cid !== conversationId;
    });
    if (state.selectedPackage) {
      const pkg = state.selectedPackage.handoff || state.selectedPackage;
      const cid = (pkg && (pkg.conversation_id || pkg.conversationId || pkg.id || pkg.handoff_id)) || state.selectedPackage.conversationId;
      if (cid === conversationId) {
        state.selectedPackage = null;
        state.selectedHandoffId = null;
      }
    }
    return state;
  }

  function appendMessageInState(state, conversationId, message) {
    if (!state || !message) return state;
    if (state.selectedPackage) {
      if (!Array.isArray(state.selectedPackage.messages)) {
        const pkg = state.selectedPackage.handoff || state.selectedPackage;
        const existing = Array.isArray(pkg.transcript)
          ? pkg.transcript
          : (Array.isArray(state.selectedPackage.transcript) ? state.selectedPackage.transcript : []);
        state.selectedPackage.messages = [...existing];
      }
      state.selectedPackage.messages.push(message);
    }
    return state;
  }

  /**
   * Browser DOM Controller Initialization.
   */
  function initBrowser(containerElement, options) {
    if (typeof document === 'undefined' || !containerElement) return null;

    const state = createInitialState();
    const crossSystemDeps = (options && options.crossSystemDeps) || {};

    const dom = {
      apiKeyInput: containerElement.querySelector('#api-key-input'),
      btnConnect: containerElement.querySelector('#btn-connect'),
      connectionStatus: containerElement.querySelector('#connection-status'),
      queueList: containerElement.querySelector('#queue-list'),
      queueCount: containerElement.querySelector('#queue-count'),
      btnRefresh: containerElement.querySelector('#btn-refresh-queue'),
      packageWorkspace: containerElement.querySelector('#package-workspace'),
      autoRefreshCheckbox: containerElement.querySelector('#auto-refresh-toggle'),
    };

    let timer = null;

    function updateConnectionUi() {
      if (!dom.connectionStatus) return;
      if (state.connected) {
        dom.connectionStatus.textContent = 'Connected (In-Memory Key)';
        dom.connectionStatus.className = 'status-indicator status-online';
        if (dom.btnConnect) dom.btnConnect.textContent = 'Disconnect';
        if (dom.apiKeyInput) dom.apiKeyInput.disabled = true;
      } else {
        dom.connectionStatus.textContent = 'Disconnected';
        dom.connectionStatus.className = 'status-indicator status-offline';
        if (dom.btnConnect) dom.btnConnect.textContent = 'Connect';
        if (dom.apiKeyInput) {
          dom.apiKeyInput.disabled = false;
          dom.apiKeyInput.value = '';
        }
      }
    }

    function renderQueue() {
      if (!dom.queueList) return;
      if (state.queue.length === 0) {
        dom.queueList.innerHTML = '<div class="empty-state">No pending handoffs in queue.</div>';
      } else {
        const now = Date.now();
        dom.queueList.innerHTML = state.queue.map((item) => {
          const id = item.id || item.handoff_id;
          return renderQueueItem(item, state.selectedHandoffId === id, now);
        }).join('');
      }
      if (dom.queueCount) {
        dom.queueCount.textContent = `(${state.queue.length})`;
      }
    }

    function renderPackage() {
      if (!dom.packageWorkspace) return;
      dom.packageWorkspace.innerHTML = renderHandoffPackage(state.selectedPackage);
      wirePackageEvents();
    }

    async function loadQueue() {
      if (!hasValidApiKey(state)) {
        state.queue = [];
        renderQueue();
        return;
      }
      try {
        const res = await fetch(`${state.apiBase}/operator/queue`, {
          method: 'GET',
          headers: buildApiHeaders(state.apiKey),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
        const data = await res.json();
        const rawItems = Array.isArray(data.items) ? data.items : (Array.isArray(data) ? data : []);
        state.queue = rawItems.filter(isValidHandoffPayload);
        renderQueue();
      } catch (err) {
        console.error('Failed to load queue:', err);
      }
    }

    async function selectHandoff(handoffId) {
      state.selectedHandoffId = handoffId;
      renderQueue();
      if (!hasValidApiKey(state)) return;
      try {
        const res = await fetch(`${state.apiBase}/operator/handoffs/${encodeURIComponent(handoffId)}`, {
          method: 'GET',
          headers: buildApiHeaders(state.apiKey),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
        const payload = await res.json();
        if (!isValidHandoffPayload(payload)) {
          throw new Error('Malformed or foreign handoff payload received from server.');
        }
        state.selectedPackage = payload;
        renderPackage();
      } catch (err) {
        alert(`Error loading handoff: ${formatErrorMessage(err)}`);
      }
    }

    function wirePackageEvents() {
      const btnAccept = dom.packageWorkspace.querySelector('#btn-accept-handoff');
      if (btnAccept) {
        btnAccept.addEventListener('click', async () => {
          const id = btnAccept.getAttribute('data-handoff-id');
          try {
            const res = await fetch(`${state.apiBase}/operator/handoffs/${encodeURIComponent(id)}/accept`, {
              method: 'POST',
              headers: buildApiHeaders(state.apiKey),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            acceptHandoffInState(state, id);
            renderQueue();
            renderPackage();
          } catch (err) {
            alert(`Accept failed: ${formatErrorMessage(err)}`);
          }
        });
      }

      const btnRelease = dom.packageWorkspace.querySelector('#btn-release-handoff');
      if (btnRelease) {
        btnRelease.addEventListener('click', async () => {
          const cid = btnRelease.getAttribute('data-conversation-id');
          if (!confirm('Release this conversation back to automated / resolved state?')) return;

          const pkg = state.selectedPackage;
          const gateResult = verifyProspectGateForRelease(pkg, crossSystemDeps);
          if (gateResult.blocked) {
            alert(`Release blocked by verify_prospect_gate: ${gateResult.reason}`);
            return;
          }

          try {
            const res = await fetch(`${state.apiBase}/operator/conversations/${encodeURIComponent(cid)}/release`, {
              method: 'POST',
              headers: buildApiHeaders(state.apiKey),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);

            const innerHandoff = (pkg && (pkg.handoff || pkg)) || {};
            const defectCount = innerHandoff.defectCount || innerHandoff.defect_count;
            if (defectCount !== undefined) {
              triggerPostCallFlywheel(cid, Number(defectCount), crossSystemDeps);
            }
            syncHandoffToSecondBrain({ conversationId: cid, handoff: innerHandoff }, crossSystemDeps);

            releaseHandoffInState(state, cid);
            renderQueue();
            renderPackage();
          } catch (err) {
            alert(`Release failed: ${formatErrorMessage(err)}`);
          }
        });
      }

      const btnReply = dom.packageWorkspace.querySelector('#btn-send-reply');
      const inputReply = dom.packageWorkspace.querySelector('#operator-reply-input');
      if (btnReply && inputReply) {
        btnReply.addEventListener('click', async () => {
          const cid = btnReply.getAttribute('data-conversation-id');
          const text = inputReply.value.trim();
          if (!text) return;
          try {
            const res = await fetch(`${state.apiBase}/operator/conversations/${encodeURIComponent(cid)}/messages`, {
              method: 'POST',
              headers: buildApiHeaders(state.apiKey),
              body: JSON.stringify({ text }),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            appendMessageInState(state, cid, data.message || {
              authorType: 'operator',
              text,
              createdAt: new Date().toISOString(),
            });
            renderPackage();
          } catch (err) {
            alert(`Reply failed: ${formatErrorMessage(err)}`);
          }
        });
      }
    }

    if (dom.btnConnect) {
      dom.btnConnect.addEventListener('click', () => {
        if (state.connected) {
          clearApiKey(state);
          updateConnectionUi();
          state.queue = [];
          state.selectedPackage = null;
          renderQueue();
          renderPackage();
        } else {
          const raw = dom.apiKeyInput ? dom.apiKeyInput.value : '';
          setApiKey(state, raw);
          updateConnectionUi();
          if (state.connected) {
            loadQueue();
          }
        }
      });
    }

    if (dom.btnRefresh) {
      dom.btnRefresh.addEventListener('click', () => loadQueue());
    }

    if (dom.queueList) {
      dom.queueList.addEventListener('click', (e) => {
        const item = e.target.closest('.queue-item');
        if (item) {
          const id = item.getAttribute('data-handoff-id');
          if (id) selectHandoff(id);
        }
      });
    }

    if (dom.autoRefreshCheckbox) {
      dom.autoRefreshCheckbox.addEventListener('change', (e) => {
        state.autoRefresh = e.target.checked;
        if (state.autoRefresh) {
          timer = setInterval(() => {
            if (state.connected) loadQueue();
          }, 5000);
        } else if (timer) {
          clearInterval(timer);
          timer = null;
        }
      });
    }

    updateConnectionUi();
    renderQueue();
    renderPackage();

    return { state, loadQueue, selectHandoff };
  }

  return {
    BRAND_THEME,
    HANDOFF_STATUS,
    CHANNELS,
    FLYWHEEL_DEFECT_THRESHOLD,
    isValidHandoffPayload,
    triggerPostCallFlywheel,
    verifyProspectGateForRelease,
    syncHandoffToSecondBrain,
    createInitialState,
    setApiKey,
    clearApiKey,
    hasValidApiKey,
    sanitizeHtml,
    formatWaitTime,
    formatPriority,
    getChannelBadge,
    getAcordPreliminaryStamp,
    toText,
    renderQueueItem,
    renderHandoffPackage,
    formatErrorMessage,
    buildApiHeaders,
    acceptHandoffInState,
    releaseHandoffInState,
    appendMessageInState,
    initBrowser,
  };
}));
