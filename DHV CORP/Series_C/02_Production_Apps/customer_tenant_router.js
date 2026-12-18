/**
 * PLUMBER-GTM-DID-PER-CUSTOMER-01
 * ================================
 * Every trial signup today gets handed the same shared demo number
 * (registry assigned_via_account: "default"). This module gives the voice
 * webhook server a real per-customer forwarding path: look up the Twilio
 * `To` number against each trial's own `assigned_did` row in
 * trial_signups/registry.json and resolve straight to that customer's
 * tenant config (business, trade, contact). A number with no matching,
 * active registry row falls through to the shared demo/trade default
 * untouched — this module never claims a match it doesn't have.
 */
const fs = require('fs');
const path = require('path');

const DEFAULT_REGISTRY_PATH = path.join(__dirname, '..', '..', '..', 'data', 'trial_signups', 'registry.json');

function normalizeDid(num) {
  if (!num) return '';
  let digits = String(num).replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.length === 11 && digits[0] === '1') digits = digits.slice(1);
  if (digits.length !== 10) return '+' + digits;
  return '+1' + digits;
}

const ACTIVE_STATUSES = { active_trial: 1, active: 1, paid: 1 };

function registryPath() {
  return process.env.TRIAL_SIGNUP_REGISTRY_PATH
    ? path.resolve(process.env.TRIAL_SIGNUP_REGISTRY_PATH)
    : DEFAULT_REGISTRY_PATH;
}

function loadRegistry() {
  const p = registryPath();
  try {
    const raw = fs.readFileSync(p, 'utf8');
    const data = JSON.parse(raw);
    return Array.isArray(data.assignments) ? data.assignments : [];
  } catch (e) {
    return [];
  }
}

// Builds normalizedDid -> tenant config, skipping rows with no assigned_did
// (not yet ported/purchased — PLUMBER-GTM-DID-PURCHASE-01) and skipping
// inactive/expired rows so a churned customer's old number can't hijack a
// future caller.
function buildTenantMap(assignments) {
  const map = {};
  assignments.forEach(row => {
    if (!row || !row.assigned_did) return;
    if (row.status && !ACTIVE_STATUSES[row.status]) return;
    const key = normalizeDid(row.assigned_did);
    if (!key) return;
    map[key] = {
      customerId: row.id,
      business: row.business,
      trade: row.trade,
      contact: row.contact,
      email: row.email,
      language: row.language || 'en',
      assignedDid: row.assigned_did,
      status: row.status,
    };
  });
  return map;
}

function resolveTenantForDid(toNumber) {
  const normalizedTo = normalizeDid(toNumber);
  if (!normalizedTo) return null;
  const map = buildTenantMap(loadRegistry());
  return map[normalizedTo] || null;
}

module.exports = {
  normalizeDid,
  loadRegistry,
  buildTenantMap,
  resolveTenantForDid,
  registryPath,
};
