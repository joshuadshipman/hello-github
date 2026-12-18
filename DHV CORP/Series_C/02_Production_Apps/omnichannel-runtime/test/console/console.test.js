'use strict';

/**
 * Unit Test Suite for Omnichannel Operator Console (OMNI-ADM-005)
 * ================================================================
 * Authority: Law T0.1 / T3.1 / T4.2 / DoD OMNI-ADM-005
 *
 * Verifies:
 * 1. Pure helpers in console/console.js:
 *    - In-memory state management (API key held in memory ONLY; zero localStorage/sessionStorage).
 *    - Wait time, priority, and channel badge formatters.
 *    - HTML sanitization and XSS prevention.
 *    - ACORD preliminary record stamp compliance under Texas Insurance Code §4101.
 *    - toText representation and protected facts masking.
 *    - Queue item and handoff package HTML renderers.
 *    - State transitions: accept, reply append, release.
 *    - Error message formatter and API headers builder.
 * 2. Static invariants on console/index.html and console/console.js:
 *    - Strictly zero external CDNs (fonts/scripts self-hosted or system fonts).
 *    - DHV Light Surface Brand tokens (#EEF0F4, #FFFFFF, #3B82F6, #172554, #E5E7EB).
 *    - Brand syntax ("Agent" in Navy, "Angel" in Royal Sapphire).
 *    - ACORD preliminary non-adjudication disclaimer present.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const OperatorConsole = require('../../console/console.js');

const CONSOLE_JS_PATH = path.resolve(__dirname, '../../console/console.js');
const INDEX_HTML_PATH = path.resolve(__dirname, '../../console/index.html');

describe('Omnichannel Operator Console (OMNI-ADM-005)', () => {
  describe('Brand Theme & Constant Invariants', () => {
    it('declares canonical DHV Light Surface brand tokens', () => {
      const theme = OperatorConsole.BRAND_THEME;
      assert.equal(theme.background, '#EEF0F4');
      assert.equal(theme.panel, '#FFFFFF');
      assert.equal(theme.primary, '#3B82F6');
      assert.equal(theme.navy, '#172554');
      assert.equal(theme.border, '#E5E7EB');
    });

    it('exports handoff statuses and channels', () => {
      assert.equal(OperatorConsole.HANDOFF_STATUS.QUEUED, 'queued');
      assert.equal(OperatorConsole.HANDOFF_STATUS.ACCEPTED, 'accepted');
      assert.equal(OperatorConsole.HANDOFF_STATUS.RELEASED, 'released');

      assert.equal(OperatorConsole.CHANNELS.VOICE, 'voice');
      assert.equal(OperatorConsole.CHANNELS.SMS, 'sms');
      assert.equal(OperatorConsole.CHANNELS.CHAT, 'chat');
    });
  });

  describe('In-Memory Authentication & State Management', () => {
    it('creates clean initial state with empty in-memory credentials', () => {
      const state = OperatorConsole.createInitialState();
      assert.equal(state.apiKey, '');
      assert.equal(state.connected, false);
      assert.equal(Array.isArray(state.queue), true);
      assert.equal(state.queue.length, 0);
      assert.equal(state.selectedHandoffId, null);
      assert.equal(state.selectedPackage, null);
    });

    it('sets and clears API key strictly in memory without storage persistence', () => {
      const state = OperatorConsole.createInitialState();
      assert.equal(OperatorConsole.hasValidApiKey(state), false);

      OperatorConsole.setApiKey(state, '  op_live_sec_12345  ');
      assert.equal(state.apiKey, 'op_live_sec_12345');
      assert.equal(state.connected, true);
      assert.equal(OperatorConsole.hasValidApiKey(state), true);

      // Verify no storage leakage in global scope
      if (typeof globalThis.localStorage !== 'undefined') {
        assert.equal(globalThis.localStorage.getItem('apiKey'), null);
      }
      if (typeof globalThis.sessionStorage !== 'undefined') {
        assert.equal(globalThis.sessionStorage.getItem('apiKey'), null);
      }

      OperatorConsole.clearApiKey(state);
      assert.equal(state.apiKey, '');
      assert.equal(state.connected, false);
      assert.equal(OperatorConsole.hasValidApiKey(state), false);
    });

    it('builds API authorization headers correctly', () => {
      const unauthHeaders = OperatorConsole.buildApiHeaders('');
      assert.equal(unauthHeaders['Content-Type'], 'application/json');
      assert.equal(unauthHeaders['Authorization'], undefined);

      const authHeaders = OperatorConsole.buildApiHeaders('test_key_999');
      assert.equal(authHeaders['Authorization'], 'Bearer test_key_999');
      assert.equal(authHeaders['x-api-key'], 'test_key_999');
    });
  });

  describe('Formatting & Sanitization Pure Helpers', () => {
    it('sanitizes dangerous characters to prevent XSS injection', () => {
      assert.equal(OperatorConsole.sanitizeHtml(null), '');
      assert.equal(OperatorConsole.sanitizeHtml('<script>alert("xss")</script>'), '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
      assert.equal(OperatorConsole.sanitizeHtml('foo & bar \'baz\''), 'foo &amp; bar &#39;baz&#39;');
    });

    it('formats wait time elapsed durations correctly', () => {
      const now = 1700000000000;
      assert.equal(OperatorConsole.formatWaitTime(null, now), '0s');
      assert.equal(OperatorConsole.formatWaitTime(now - 15000, now), '15s');
      assert.equal(OperatorConsole.formatWaitTime(now - 135000, now), '2m 15s');
      assert.equal(OperatorConsole.formatWaitTime(now - 3600000, now), '1h');
      assert.equal(OperatorConsole.formatWaitTime(now - 3900000, now), '1h 5m');
    });

    it('formats priorities and returns appropriate badges', () => {
      const crit = OperatorConsole.formatPriority('critical');
      assert.equal(crit.level, 'critical');
      assert.equal(crit.label, 'CRITICAL');
      assert.equal(crit.badgeClass, 'badge-priority-critical');

      const high = OperatorConsole.formatPriority('high');
      assert.equal(high.level, 'high');
      assert.equal(high.label, 'HIGH');

      const norm = OperatorConsole.formatPriority('normal');
      assert.equal(norm.level, 'normal');
      assert.equal(norm.label, 'NORMAL');

      const def = OperatorConsole.formatPriority(undefined);
      assert.equal(def.level, 'normal');
    });

    it('returns channel details and icons', () => {
      const voice = OperatorConsole.getChannelBadge('voice');
      assert.equal(voice.channel, 'voice');
      assert.equal(voice.label, 'Voice');
      assert.equal(voice.icon, '📞');

      const sms = OperatorConsole.getChannelBadge('sms');
      assert.equal(sms.channel, 'sms');
      assert.equal(sms.label, 'SMS');

      const chat = OperatorConsole.getChannelBadge('chat');
      assert.equal(chat.channel, 'chat');
      assert.equal(chat.label, 'Chat');
    });
  });

  describe('ACORD Preliminary Record Stamp & toText Representation', () => {
    it('generates compliant ACORD stamp under Texas Insurance Code §4101', () => {
      const stamp = OperatorConsole.getAcordPreliminaryStamp({
        created_at: '2026-10-05T12:00:00Z',
      });
      assert.equal(stamp.recordType, 'Preliminary - Non-Adjudicated Intake');
      assert.equal(stamp.statute, 'Texas Insurance Code §4101');
      assert.ok(stamp.disclaimer.includes('Preliminary administrative transcript and intake record'));
      assert.ok(stamp.disclaimer.includes('Texas Insurance Code §4101'));
      assert.equal(stamp.timestamp, '2026-10-05T12:00:00.000Z');
    });

    it('formats plain-text representation (toText) and masks protected facts', () => {
      const pkg = {
        name: 'Jane Doe',
        reason: 'Water pipe leak in kitchen',
        verified: true,
        facts: [
          { label: 'Policy Number', value: 'POL-987654', protected: true },
          { label: 'Property Address', value: '123 Elm St, Dallas TX', protected: false },
        ],
        openAction: {
          label: 'Dispatch Emergency Plumber',
          status: 'failed',
          error: 'No active technician available',
        },
      };

      // Masked output (canViewProtected: false)
      const maskedText = OperatorConsole.toText(pkg, { canViewProtected: false });
      assert.ok(maskedText.includes('Handoff: Jane Doe'));
      assert.ok(maskedText.includes('Reason: Water pipe leak in kitchen'));
      assert.ok(maskedText.includes('Verified: yes'));
      assert.ok(maskedText.includes('- Policy Number: [protected]'));
      assert.ok(maskedText.includes('- Property Address: 123 Elm St, Dallas TX'));
      assert.ok(maskedText.includes('Open action: Dispatch Emergency Plumber (failed)'));
      assert.ok(maskedText.includes('Open action error: No active technician available'));

      // Unmasked output (canViewProtected: true)
      const unmaskedText = OperatorConsole.toText(pkg, { canViewProtected: true });
      assert.ok(unmaskedText.includes('- Policy Number: POL-987654'));
    });
  });

  describe('HTML Rendering Helpers', () => {
    it('renders queue row item with required attributes and badges', () => {
      const item = {
        id: 'hnd_abc123',
        conversation_id: 'conv_xyz789',
        channel: 'voice',
        queued_at: new Date().toISOString(),
        priority: 'high',
        status: 'queued',
      };

      const html = OperatorConsole.renderQueueItem(item, true);
      assert.ok(html.includes('data-handoff-id="hnd_abc123"'));
      assert.ok(html.includes('data-conversation-id="conv_xyz789"'));
      assert.ok(html.includes('queue-item-selected'));
      assert.ok(html.includes('badge-channel-voice'));
      assert.ok(html.includes('badge-priority-high'));
      assert.ok(html.includes('Status: <strong>queued</strong>'));
    });

    it('renders full handoff package workspace with ACORD banner and transcript', () => {
      const pkgData = {
        handoff: {
          id: 'hnd_test_01',
          conversation_id: 'conv_live_42',
          name: 'Robert Smith',
          reason: 'Severe roof storm damage',
          channel: 'chat',
          priority: 'critical',
          status: 'queued',
        },
        messages: [
          { role: 'customer', text: 'Hail penetrated the skylight.', timestamp: '2026-10-05T12:01:00Z' },
          { role: 'agent', text: 'I have logged this damage. Connecting to a specialist.', timestamp: '2026-10-05T12:01:15Z' },
        ],
      };

      const html = OperatorConsole.renderHandoffPackage(pkgData);
      assert.ok(html.includes('RECORD TYPE: Preliminary - Non-Adjudicated Intake'));
      assert.ok(html.includes('Texas Insurance Code §4101'));
      assert.ok(html.includes('Robert Smith'));
      assert.ok(html.includes('Severe roof storm damage'));
      assert.ok(html.includes('CRITICAL'));
      assert.ok(html.includes('btn-accept-handoff'));
      assert.ok(html.includes('btn-release-handoff'));
      assert.ok(html.includes('Hail penetrated the skylight.'));
      assert.ok(html.includes('operator-reply-input'));
      assert.ok(html.includes('btn-send-reply'));
    });

    it('renders empty state placeholder when no handoff is selected', () => {
      const html = OperatorConsole.renderHandoffPackage(null);
      assert.ok(html.includes('Select a handoff from the queue'));
    });
  });

  describe('State Transitions & Actions', () => {
    it('accepts handoff in state', () => {
      const state = OperatorConsole.createInitialState();
      state.queue = [
        { id: 'hnd_1', status: 'queued' },
        { id: 'hnd_2', status: 'queued' },
      ];
      state.selectedPackage = { handoff: { id: 'hnd_1', status: 'queued' } };

      OperatorConsole.acceptHandoffInState(state, 'hnd_1');
      assert.equal(state.queue[0].status, 'accepted');
      assert.equal(state.queue[1].status, 'queued');
      assert.equal(state.selectedPackage.handoff.status, 'accepted');
    });

    it('releases conversation in state and clears selection', () => {
      const state = OperatorConsole.createInitialState();
      state.queue = [
        { id: 'hnd_1', conversation_id: 'conv_1', status: 'accepted' },
        { id: 'hnd_2', conversation_id: 'conv_2', status: 'queued' },
      ];
      state.selectedHandoffId = 'hnd_1';
      state.selectedPackage = { handoff: { id: 'hnd_1', conversation_id: 'conv_1' } };

      OperatorConsole.releaseHandoffInState(state, 'conv_1');
      assert.equal(state.queue.length, 1);
      assert.equal(state.queue[0].id, 'hnd_2');
      assert.equal(state.selectedPackage, null);
      assert.equal(state.selectedHandoffId, null);
    });

    it('appends reply message in state', () => {
      const state = OperatorConsole.createInitialState();
      state.selectedPackage = {
        handoff: { id: 'hnd_1', conversation_id: 'conv_1' },
        messages: [],
      };

      OperatorConsole.appendMessageInState(state, 'conv_1', {
        authorType: 'operator',
        text: 'Hello, I am reviewing your claim.',
        createdAt: '2026-10-05T12:05:00Z',
      });

      assert.equal(state.selectedPackage.messages.length, 1);
      assert.equal(state.selectedPackage.messages[0].text, 'Hello, I am reviewing your claim.');
    });

    it('formats error messages cleanly', () => {
      assert.equal(OperatorConsole.formatErrorMessage('Network timeout'), 'Network timeout');
      assert.equal(OperatorConsole.formatErrorMessage(new Error('Connection refused')), 'Connection refused');
      assert.equal(OperatorConsole.formatErrorMessage({ error: 'invalid_credentials' }), 'invalid_credentials');
      assert.equal(OperatorConsole.formatErrorMessage(null), 'Unknown error occurred.');
    });
  });

  describe('Static Invariants & Brand Law Compliance', () => {
    it('verifies console/index.html enforces zero CDNs and DHV light theme', () => {
      assert.ok(fs.existsSync(INDEX_HTML_PATH), 'index.html must physically exist on disk');
      const htmlContent = fs.readFileSync(INDEX_HTML_PATH, 'utf8');

      // Zero external CDN links
      assert.equal(/https?:\/\/[^\s"'>]+\.css/i.test(htmlContent), false, 'Must not reference external CSS CDNs');
      assert.equal(/https?:\/\/[^\s"'>]+\.js/i.test(htmlContent), false, 'Must not reference external script CDNs');
      assert.equal(/fonts\.googleapis\.com/i.test(htmlContent), false, 'Must not reference Google Fonts CDN');

      // DHV Brand color tokens present
      assert.ok(htmlContent.includes('#EEF0F4'), 'Must declare background color #EEF0F4');
      assert.ok(htmlContent.includes('#FFFFFF'), 'Must declare panel color #FFFFFF');
      assert.ok(htmlContent.includes('#3B82F6'), 'Must declare primary color #3B82F6');
      assert.ok(htmlContent.includes('#172554'), 'Must declare navy color #172554');
      assert.ok(htmlContent.includes('#E5E7EB'), 'Must declare border color #E5E7EB');

      // Brand Syntax Law T4.2g
      assert.ok(htmlContent.includes('brand-agent'), 'Must style "Agent" separately');
      assert.ok(htmlContent.includes('brand-angel'), 'Must style "Angel" separately');

      // Memory-only key entry field
      assert.ok(htmlContent.includes('type="password"'), 'API key input must use type="password"');
      assert.ok(htmlContent.includes('id="api-key-input"'), 'Must have #api-key-input element');

      // ACORD preliminary record stamp
      assert.ok(htmlContent.includes('Operator Console'), 'Header must label Operator Console');
    });

    it('verifies console/console.js enforces in-memory key storage only', () => {
      assert.ok(fs.existsSync(CONSOLE_JS_PATH), 'console.js must physically exist on disk');
      const jsContent = fs.readFileSync(CONSOLE_JS_PATH, 'utf8');

      // Strictly zero localStorage or sessionStorage usage for credentials
      assert.equal(/localStorage\.(setItem|getItem)/i.test(jsContent), false, 'Must not persist credentials to localStorage');
      assert.equal(/sessionStorage\.(setItem|getItem)/i.test(jsContent), false, 'Must not persist credentials to sessionStorage');

      // Statutory disclaimer included in code
      assert.ok(jsContent.includes('Texas Insurance Code §4101'), 'Must reference Texas Insurance Code §4101');
      assert.ok(jsContent.includes('Preliminary - Non-Adjudicated Intake'), 'Must declare preliminary intake stamp');
    });
  });
});
