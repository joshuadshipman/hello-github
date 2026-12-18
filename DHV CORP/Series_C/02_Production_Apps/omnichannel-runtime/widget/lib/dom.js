'use strict';

/**
 * Pure DOM and styling helpers for AgentAngel Production Chat Widget (OMNI-CHAT-020).
 *
 * Designed to be testable under Node.js test runner and safe for browser Shadow DOM.
 */

const COLOR_TOKENS = Object.freeze({
  background: '#EEF0F4',
  panel: '#FFFFFF',
  ink: '#0F172A',
  primary: '#3b82f6',
  navy: '#172554'
});

const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

/**
 * Validates that a string is a valid 6-character hex color (#RRGGBB).
 *
 * @param {string} color
 * @returns {boolean}
 */
function validateHexColor(color) {
  if (typeof color !== 'string') return false;
  return HEX_COLOR_REGEX.test(color.trim());
}

/**
 * Parses widget configuration attributes from a script element or key-value dictionary.
 *
 * @param {HTMLScriptElement|Record<string, string>} source
 * @returns {{ tenantId: string, apiBase: string }}
 */
function parseScriptAttributes(source) {
  if (!source) {
    return { tenantId: 'default', apiBase: '' };
  }

  let tenantId = '';
  let apiBase = '';

  if (typeof source.getAttribute === 'function') {
    tenantId = source.getAttribute('data-tenant') || source.getAttribute('data-tenant-id') || '';
    apiBase = source.getAttribute('data-api-base') || '';
  } else if (typeof source === 'object') {
    tenantId = source['data-tenant'] || source.tenant || source.tenantId || '';
    apiBase = source['data-api-base'] || source.apiBase || '';
  }

  return {
    tenantId: (tenantId || 'default').trim(),
    apiBase: (apiBase || '').trim().replace(/\/+$/, '')
  };
}

/**
 * Formats a timestamp into a clean HH:MM string for message bubbles.
 *
 * @param {Date|number|string} [date]
 * @returns {string}
 */
function formatMessageTime(date) {
  const d = date ? new Date(date) : new Date();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Creates a message record with pure text sanitization guarantee.
 *
 * @param {'customer'|'assistant'|'system'} role
 * @param {string} text
 * @param {Date|string} [timestamp]
 * @returns {{ role: string, text: string, time: string, isAssistant: boolean }}
 */
function createMessageRecord(role, text, timestamp) {
  const safeText = typeof text === 'string' ? text : String(text || '');
  const cleanRole = role === 'customer' || role === 'user' ? 'customer' : 'assistant';
  return {
    role: cleanRole,
    text: safeText,
    time: formatMessageTime(timestamp),
    isAssistant: cleanRole === 'assistant'
  };
}

/**
 * Appends a message bubble safely into a container element using strictly textContent.
 *
 * @param {HTMLElement} container
 * @param {Object} message - Record from createMessageRecord
 * @param {Document} [doc=document]
 * @returns {HTMLElement} The created message element
 */
function appendMessageToContainer(container, message, doc = (typeof document !== 'undefined' ? document : null)) {
  if (!container || !doc) return null;

  const bubble = doc.createElement('div');
  bubble.className = `aa-message-row aa-message-${message.role}`;

  const contentDiv = doc.createElement('div');
  contentDiv.className = 'aa-message-bubble';
  // STRICT: Set message text via textContent only to prevent XSS
  contentDiv.textContent = message.text;

  const timeDiv = doc.createElement('div');
  timeDiv.className = 'aa-message-time';
  timeDiv.textContent = message.time;

  bubble.appendChild(contentDiv);
  bubble.appendChild(timeDiv);
  container.appendChild(bubble);

  return bubble;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    COLOR_TOKENS,
    HEX_COLOR_REGEX,
    validateHexColor,
    parseScriptAttributes,
    formatMessageTime,
    createMessageRecord,
    appendMessageToContainer
  };
}
