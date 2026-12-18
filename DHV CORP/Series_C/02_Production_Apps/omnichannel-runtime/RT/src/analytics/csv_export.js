'use strict';

/**
 * Conversation Analytics CSV Export (OMNI-ANL-002)
 * ==================================================
 * Authority: Law T0.1 / T3.1 / T3.2 / OWASP CWE-1236 / DoD OMNI-ANL-002
 *
 * Implements:
 * 1. Streaming CSV generation for conversation analytics.
 * 2. Formula-injection safety (OWASP):
 *    Any cell starting with '=', '+', '-', '@' MUST be prefixed with an apostrophe (').
 * 3. PII masking:
 *    Caller must hold 'data.export' permission to receive unmasked PII;
 *    otherwise customer phone, email, and name are masked (e.g. +1555****1234).
 * 4. Proper CSV quoting and RFC 4180 compliance.
 */

const CSV_HEADER_COLUMNS = Object.freeze([
  'conversation_id',
  'opened_at',
  'closed_at',
  'channel',
  'status',
  'disposition',
  'turn_count',
  'customer_id',
  'customer_name',
  'customer_phone',
  'customer_email'
]);

/**
 * Formula triggers per OWASP formula injection guidelines.
 */
const FORMULA_TRIGGERS = Object.freeze(['=', '+', '-', '@']);

/**
 * Sanitizes a single cell value for CSV output:
 * 1. Replaces null/undefined with empty string.
 * 2. Prefixes with an apostrophe (') if string starts with formula trigger (=, +, -, @).
 * 3. Escapes quotes and wraps in double quotes if contains comma, quote, newline, or formula trigger.
 */
function sanitizeCsvCell(value) {
  if (value === null || value === undefined) {
    return '';
  }

  let str = String(value);
  const trimmed = str.trimStart();
  const startsWithTrigger = trimmed.length > 0 && FORMULA_TRIGGERS.includes(trimmed[0]);

  if (startsWithTrigger) {
    str = "'" + str;
  }

  const needsQuotes = startsWithTrigger ||
    str.includes(',') ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r');

  if (needsQuotes) {
    return '"' + str.replace(/"/g, '""') + '"';
  }

  return str;
}

/**
 * Masks a phone number: preserves prefix/country code and last 4 digits, masks middle with ****.
 * Example: +15551234567 -> +1555****4567, +15550101234 -> +1555****1234
 */
function maskPhone(phone) {
  if (!phone || typeof phone !== 'string') return '';
  const clean = phone.trim();
  if (clean.length <= 5) return '****';
  const prefix = clean.slice(0, 5);
  const suffix = clean.slice(-4);
  return `${prefix}****${suffix}`;
}

/**
 * Masks an email address: preserves first character of username, masks rest before @, preserves domain.
 * Example: john.doe@example.com -> j****e@example.com
 */
function maskEmail(email) {
  if (!email || typeof email !== 'string') return '';
  const clean = email.trim();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return '****@****';
  const user = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (user.length <= 2) {
    return `${user[0]}****@${domain}`;
  }
  return `${user[0]}****${user[user.length - 1]}@${domain}`;
}

/**
 * Masks a person's full name: preserves first letter of each part, masks remainder with ***.
 * Example: John Doe -> J*** D***
 */
function maskName(name) {
  if (!name || typeof name !== 'string') return '';
  const clean = name.trim();
  const parts = clean.split(/\s+/);
  return parts.map((part) => {
    if (part.length <= 1) return part;
    return `${part[0]}***`;
  }).join(' ');
}

/**
 * Checks if principal holds data.export permission to receive unmasked PII.
 */
function hasDataExportPermission(principal, tenantId) {
  if (!principal || typeof principal !== 'object') return false;

  // 1. If explicit permissions array is present, check it directly
  if (Array.isArray(principal.permissions)) {
    return principal.permissions.includes('data.export');
  }

  // 2. Roles from principal
  const roles = Array.isArray(principal.roles)
    ? principal.roles
    : (typeof principal.role === 'string' ? [principal.role] : []);

  // 3. RBAC helper check if available
  try {
    const { can } = require('../security/rbac');
    if (typeof can === 'function') {
      const p = {
        tenant_id: principal.tenant_id || tenantId,
        roles,
      };
      if (can(p, 'data.export', { tenantId })) {
        return true;
      }
    }
  } catch (_) {
    try {
      const { can } = require('../../src/security/rbac');
      if (typeof can === 'function') {
        const p = {
          tenant_id: principal.tenant_id || tenantId,
          roles,
        };
        if (can(p, 'data.export', { tenantId })) {
          return true;
        }
      }
    } catch (_) {}
  }

  // 4. Role check for roles that include data.export (OWNER, ADMIN)
  const exportRoles = ['OWNER', 'ADMIN'];
  return roles.some((r) => typeof r === 'string' && exportRoles.includes(r.toUpperCase()));
}

/**
 * Normalizes conversation row for CSV export.
 */
function buildCsvRowData(conv, customers = {}, hasExportPermission = false) {
  const cid = conv.conversation_id || conv.id || '';
  const channel = (conv.channel || (conv.metadata && conv.metadata.channel) || 'chat').toLowerCase();
  const disposition = typeof conv.disposition === 'string' ? conv.disposition.trim().toUpperCase() : 'RESOLVED';
  const status = typeof conv.status === 'string' ? conv.status.trim().toUpperCase() : 'CLOSED';
  const openedAt = conv.opened_at || conv.created_at || conv.createdAt || '';
  const closedAt = conv.closed_at || conv.ended_at || '';

  const custId = conv.customer_id || (conv.customer && conv.customer.id) || '';
  const cust = customers[custId] || conv.customer || (conv.metadata && conv.metadata.customer) || {};

  let name = cust.name || conv.customer_name || '';
  let phone = cust.phone || cust.phone_number || conv.customer_phone || '';
  let email = cust.email || conv.customer_email || '';

  if (!hasExportPermission) {
    name = maskName(name);
    phone = maskPhone(phone);
    email = maskEmail(email);
  }

  let turns = 0;
  if (typeof conv.turn_count === 'number') {
    turns = conv.turn_count;
  } else if (typeof conv.message_count === 'number') {
    turns = conv.message_count;
  } else if (Array.isArray(conv.messages)) {
    turns = conv.messages.length;
  }

  return [
    cid,
    openedAt,
    closedAt,
    channel,
    status,
    disposition,
    turns,
    custId,
    name,
    phone,
    email
  ];
}

/**
 * Streams conversations as CSV lines to an output stream (e.g. Express res).
 *
 * @param {Object} opts
 * @param {Array<Object>} opts.conversations Array of conversation records
 * @param {Object} [opts.customers] Map of customer_id -> customer record
 * @param {boolean} [opts.hasExportPermission] Whether caller has data.export permission
 * @param {stream.Writable} opts.outputStream Destination stream
 */
function streamConversationsCsv(opts = {}) {
  const {
    conversations = [],
    customers = {},
    hasExportPermission = false,
    outputStream
  } = opts;

  if (!outputStream || typeof outputStream.write !== 'function') {
    throw new Error('streamConversationsCsv requires a writable outputStream');
  }

  // Write header row
  outputStream.write(CSV_HEADER_COLUMNS.map(sanitizeCsvCell).join(',') + '\r\n');

  // Write each row
  for (const conv of conversations) {
    const row = buildCsvRowData(conv, customers, hasExportPermission);
    const line = row.map(sanitizeCsvCell).join(',') + '\r\n';
    outputStream.write(line);
  }

  if (typeof outputStream.end === 'function') {
    outputStream.end();
  }
}

/**
 * Formats conversations into a complete CSV string (convenience for non-streaming callers and tests).
 */
function formatConversationsCsv(opts = {}) {
  const chunks = [];
  const fakeStream = {
    write: (chunk) => chunks.push(chunk),
    end: () => {}
  };
  streamConversationsCsv({ ...opts, outputStream: fakeStream });
  return chunks.join('');
}

module.exports = {
  CSV_HEADER_COLUMNS,
  FORMULA_TRIGGERS,
  sanitizeCsvCell,
  maskPhone,
  maskEmail,
  maskName,
  hasDataExportPermission,
  buildCsvRowData,
  streamConversationsCsv,
  formatConversationsCsv
};
