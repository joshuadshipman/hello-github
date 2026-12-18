/**
 * PLUMBER-GTM-DID-PER-CUSTOMER-01 + LC-SUPPORT-OTP-INJECTION-PII-HARDENING-04
 * Per-customer DID -> tenant resolver for the trade voice server with live
 * tenant container config patch reloading (`lastLiveConfigPatch`).
 */
'use strict';

const fs = require('fs');
const path = require('path');

function normalizeE164(p) {
  if (!p) return '';
  const digits = String(p).replace(/\D/g, '');
  if (digits.length === 10) return '+1' + digits;
  if (digits.length === 11 && digits.startsWith('1')) return '+' + digits;
  if (String(p).startsWith('+')) return '+' + digits;
  return digits ? '+' + digits : '';
}

const WORKSPACE_ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const DEFAULT_REGISTRY_PATH = path.join(__dirname, '..', '..', '..', 'data', 'trial_signups', 'registry.json');
const ACTIVE_STATUSES = { active_trial: 1, active: 1, ACTIVE: 1 };

const liveConfigCache = new Map();

function loadRegistry(registryPath) {
  const p = registryPath || DEFAULT_REGISTRY_PATH;
  try {
    const raw = fs.readFileSync(p, 'utf8');
    const json = JSON.parse(raw);
    return Array.isArray(json.assignments) ? json.assignments : [];
  } catch (_) {
    return [];
  }
}

function readTenantContainerConfig(tenantId, opts = {}) {
  if (!tenantId) return null;
  const safeId = String(tenantId).replace(/[^A-Za-z0-9_.-]/g, '');
  const root = opts.workspaceRoot || WORKSPACE_ROOT;
  const candidates = [
    path.join(root, 'DHV CORP', 'Series_C', 'Client_Containers', safeId, 'tenant_config.json'),
    path.join(root, 'DHV CORP', 'Series_C', '05_Customer_Containers', safeId, 'container.json')
  ];
  for (const fp of candidates) {
    try {
      if (fs.existsSync(fp)) {
        return { path: fp, data: JSON.parse(fs.readFileSync(fp, 'utf8')) };
      }
    } catch (_) {}
  }
  return null;
}

/**
 * Forces immediate reload of a tenant's on-disk container config & lastLiveConfigPatch
 * into the live router cache so voice/SMS support updates take effect instantly.
 */
function reloadTenantConfig(tenantId, opts = {}) {
  if (!tenantId) return { ok: false, reason: 'missing_tenant_id' };
  const loaded = readTenantContainerConfig(tenantId, opts);
  if (!loaded) {
    liveConfigCache.delete(tenantId);
    return { ok: false, tenantId, reloaded: false, reason: 'container_not_found' };
  }
  const entry = {
    tenantId,
    sourcePath: loaded.path,
    lastLiveConfigPatch: loaded.data.lastLiveConfigPatch || null,
    businessHours: loaded.data.businessHours || null,
    greeting: loaded.data.greeting || null,
    reloadedAt: new Date().toISOString()
  };
  liveConfigCache.set(tenantId, entry);
  return { ok: true, tenantId, reloaded: true, ...entry };
}

function getCachedLiveTenantConfig(tenantId, opts = {}) {
  if (!tenantId) return null;
  if (opts.forceReload || !liveConfigCache.has(tenantId)) {
    const res = reloadTenantConfig(tenantId, opts);
    return res.reloaded ? liveConfigCache.get(tenantId) : null;
  }
  return liveConfigCache.get(tenantId) || null;
}

function resolveTenantByCalledNumber(calledNumber, registryPathOrRows, opts = {}) {
  const normTo = normalizeE164(calledNumber);
  if (!normTo) return { matched: false, fallback: true, reason: 'no_called_number' };
  const rows = Array.isArray(registryPathOrRows) ? registryPathOrRows : loadRegistry(registryPathOrRows);
  for (const row of rows) {
    if (!ACTIVE_STATUSES[row.status]) continue;
    const rowDid = normalizeE164(row.assigned_did || row.assignedDid);
    if (rowDid && rowDid === normTo) {
      const tenantId = row.id || row.tenantId;
      const liveCfg = getCachedLiveTenantConfig(tenantId, opts);
      return {
        matched: true,
        fallback: false,
        tenantId,
        business: row.business || row.businessName,
        trade: row.trade || row.vertical || 'plumbing',
        email: row.email || null,
        language: row.language || 'en',
        routeDid: normTo,
        lastLiveConfigPatch: liveCfg ? liveCfg.lastLiveConfigPatch : null,
        businessHours: (liveCfg && liveCfg.businessHours) || row.businessHours || null,
        configReloadedAt: liveCfg ? liveCfg.reloadedAt : null
      };
    }
  }
  return { matched: false, fallback: true, reason: 'unassigned_did', routeDid: normTo };
}

module.exports = {
  normalizeE164,
  loadRegistry,
  reloadTenantConfig,
  getCachedLiveTenantConfig,
  resolveTenantByCalledNumber,
  DEFAULT_REGISTRY_PATH
};
