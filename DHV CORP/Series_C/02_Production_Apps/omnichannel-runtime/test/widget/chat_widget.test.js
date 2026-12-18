'use strict';

/**
 * Unit Test Suite for Production Chat Widget Core (OMNI-CHAT-020)
 * ===============================================================
 * Authority: Law T3.1 / T4.2 / DoD OMNI-CHAT-020
 *
 * Requirements:
 * 1. Tests pure helpers in widget/lib/dom.js (color validator, attribute parser, message builder).
 * 2. Asserts static invariants on widget/aa_chat_widget.js:
 *    - IIFE execution and Shadow DOM open mode.
 *    - Script attributes data-tenant, data-api-base.
 *    - Prominent "AI assistant" label in header.
 *    - Zero process.env and zero console.*.
 *    - Zero remote fonts or CDN URLs.
 *    - Strictly textContent for message rendering (no innerHTML with message data).
 *    - Colour tokens: #EEF0F4, #FFFFFF, #0F172A, #3b82f6, #172554.
 * 3. Asserts manual check page widget/index.html exists and mounts the widget script.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  COLOR_TOKENS,
  validateHexColor,
  parseScriptAttributes,
  formatMessageTime,
  createMessageRecord,
  appendMessageToContainer
} = require('../../widget/lib/dom');

const WIDGET_PATH = path.resolve(__dirname, '../../widget/aa_chat_widget.js');
const INDEX_PATH = path.resolve(__dirname, '../../widget/index.html');

describe('Production Chat Widget Core (OMNI-CHAT-020)', () => {
  describe('widget/lib/dom.js Pure Helpers', () => {
    it('validates canonical brand color tokens against #RRGGBB format', () => {
      assert.equal(COLOR_TOKENS.background, '#EEF0F4');
      assert.equal(COLOR_TOKENS.panel, '#FFFFFF');
      assert.equal(COLOR_TOKENS.ink, '#0F172A');
      assert.equal(COLOR_TOKENS.primary, '#3b82f6');
      assert.equal(COLOR_TOKENS.navy, '#172554');

      for (const [name, color] of Object.entries(COLOR_TOKENS)) {
        assert.ok(
          validateHexColor(color),
          `Token "${name}" value "${color}" must be a valid #RRGGBB hex color`
        );
      }

      assert.equal(validateHexColor('not-a-color'), false);
      assert.equal(validateHexColor('#FFF'), false); // Must be 6-char hex
      assert.equal(validateHexColor('#1234567'), false);
      assert.equal(validateHexColor(null), false);
    });

    it('parses script attributes data-tenant and data-api-base correctly', () => {
      // Mock script element with getAttribute
      const mockScript = {
        getAttribute(attr) {
          if (attr === 'data-tenant') return 'tenant_alpha_99';
          if (attr === 'data-api-base') return 'https://api.agentangel.io/runtime/';
          return null;
        }
      };

      const parsed = parseScriptAttributes(mockScript);
      assert.equal(parsed.tenantId, 'tenant_alpha_99');
      assert.equal(parsed.apiBase, 'https://api.agentangel.io/runtime'); // Trailing slash stripped

      // Dictionary source fallback
      const dictParsed = parseScriptAttributes({
        'data-tenant': 'tenant_beta',
        'data-api-base': 'http://localhost:8080'
      });
      assert.equal(dictParsed.tenantId, 'tenant_beta');
      assert.equal(dictParsed.apiBase, 'http://localhost:8080');

      // Null source default
      const defaultParsed = parseScriptAttributes(null);
      assert.equal(defaultParsed.tenantId, 'default');
      assert.equal(defaultParsed.apiBase, '');
    });

    it('creates message records with proper role normalization and time formatting', () => {
      const fixedDate = new Date('2026-10-05T14:30:00Z');
      const msgUser = createMessageRecord('user', 'Hello Agent Angel!', fixedDate);
      assert.equal(msgUser.role, 'customer');
      assert.equal(msgUser.text, 'Hello Agent Angel!');
      assert.equal(msgUser.isAssistant, false);
      assert.ok(typeof msgUser.time === 'string');

      const msgAssistant = createMessageRecord('assistant', 'Welcome! How can I assist?');
      assert.equal(msgAssistant.role, 'assistant');
      assert.equal(msgAssistant.isAssistant, true);
    });

    it('appends message using strictly textContent into mock DOM container', () => {
      const createdElements = [];
      const mockDoc = {
        createElement(tag) {
          const el = {
            tagName: tag,
            className: '',
            children: [],
            appendChild(child) {
              this.children.push(child);
              return child;
            }
          };
          createdElements.push(el);
          return el;
        }
      };

      const container = {
        children: [],
        appendChild(child) {
          this.children.push(child);
          return child;
        }
      };

      const msg = createMessageRecord('assistant', '<script>alert(1)</script>');
      const bubbleEl = appendMessageToContainer(container, msg, mockDoc);

      assert.ok(bubbleEl !== null);
      assert.equal(container.children.length, 1);

      // Verify textContent was used and no innerHTML property was set on bubble
      const textBubble = bubbleEl.children[0];
      assert.equal(textBubble.textContent, '<script>alert(1)</script>');
      assert.equal(textBubble.innerHTML, undefined, 'Must not assign innerHTML with message text');
    });
  });

  describe('widget/aa_chat_widget.js Production Core Invariants', () => {
    it('verifies script file existence and IIFE structure', () => {
      assert.ok(fs.existsSync(WIDGET_PATH), `Widget file missing: ${WIDGET_PATH}`);
      const content = fs.readFileSync(WIDGET_PATH, 'utf8');

      assert.ok(content.startsWith('/**') || content.startsWith('(function'));
      assert.ok(content.includes('(function () {') || content.includes('(function() {'));
      assert.ok(content.includes('})();'));
    });

    it('verifies Shadow DOM encapsulation and script attributes', () => {
      const content = fs.readFileSync(WIDGET_PATH, 'utf8');
      assert.ok(
        content.includes("attachShadow({ mode: 'open' })") ||
        content.includes('attachShadow({ mode: "open" })'),
        'Widget must encapsulate UI in open Shadow DOM'
      );
      assert.ok(content.includes('data-tenant'), 'Widget must extract data-tenant');
      assert.ok(content.includes('data-api-base'), 'Widget must extract data-api-base');
    });

    it('verifies header contains prominent "AI assistant" label', () => {
      const content = fs.readFileSync(WIDGET_PATH, 'utf8');
      assert.ok(
        content.includes('AI assistant'),
        'Widget header must contain "AI assistant" label per DoD'
      );
    });

    it('verifies all Brand Law T4.2 colour tokens are embedded', () => {
      const content = fs.readFileSync(WIDGET_PATH, 'utf8');
      assert.ok(content.includes('#EEF0F4'), 'Missing background token #EEF0F4');
      assert.ok(content.includes('#FFFFFF'), 'Missing panel token #FFFFFF');
      assert.ok(content.includes('#0F172A'), 'Missing ink token #0F172A');
      assert.ok(content.includes('#3b82f6'), 'Missing primary sapphire token #3b82f6');
      assert.ok(content.includes('#172554'), 'Missing navy token #172554');
    });

    it('verifies clean-room invariants: zero process.env, zero console.*, zero remote CDN loads', () => {
      const content = fs.readFileSync(WIDGET_PATH, 'utf8');
      assert.equal((content.match(/process\.env/g) || []).length, 0, 'Must have zero process.env');
      assert.equal((content.match(/console\./g) || []).length, 0, 'Must have zero console.*');
      assert.equal((content.match(/fonts\.googleapis\.com/g) || []).length, 0, 'Zero Google Fonts');
      assert.equal((content.match(/cdnjs\.cloudflare\.com/g) || []).length, 0, 'Zero CDN scripts');
      assert.equal((content.match(/cdn\.jsdelivr\.net/g) || []).length, 0, 'Zero jsdelivr loads');
      assert.equal((content.match(/Math\.random/g) || []).length, 0, 'Zero Math.random');
    });

    it('verifies XSS prevention: message content assigned via textContent only', () => {
      const content = fs.readFileSync(WIDGET_PATH, 'utf8');
      assert.ok(
        content.includes('bubble.textContent = text'),
        'Widget must strictly set bubble text via textContent'
      );
    });
  });

  describe('widget/index.html Preview Page', () => {
    it('verifies preview page structure and widget script integration', () => {
      assert.ok(fs.existsSync(INDEX_PATH), `Preview page missing: ${INDEX_PATH}`);
      const content = fs.readFileSync(INDEX_PATH, 'utf8');

      assert.ok(content.includes('<!DOCTYPE html>'));
      assert.ok(content.includes('aa_chat_widget.js'));
      assert.ok(content.includes('data-tenant='));
      assert.ok(content.includes('data-api-base='));
    });
  });
});
