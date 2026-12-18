/**
 * DHV CORP — Series C Canonical SOT
 * Tenant Manager (Multi-Tenant Workspace & DID Resolver)
 * Authority: Law T0.1, Law T1.25g, Law T4.10, Law T3.1
 */

'use strict';
const fs = require('fs');
const path = require('path');

const CANONICAL_ROOT = path.resolve(__dirname, '..');
const TENANTS_DIR = path.join(CANONICAL_ROOT, 'tenants');
const SPECIALISTS_DIR = path.join(CANONICAL_ROOT, 'specialists');

// Tenant and client ids become directory names; restrict charset so a tenant can never escape its container.
const TENANT_ID_RE = /^(tenant|client)_[a-zA-Z0-9_]{1,64}$/i;

function resolveClientsDir(customRoot) {
  if (process.env.DHV_CLIENTS_DIR && fs.existsSync(process.env.DHV_CLIENTS_DIR)) {
    return process.env.DHV_CLIENTS_DIR;
  }
  // If customRoot is provided and is a custom/sandbox path, do NOT pollute with root production clients
  if (customRoot && path.resolve(customRoot) !== path.resolve(TENANTS_DIR)) {
    const localClients = path.resolve(customRoot, '..', 'data', 'second_brain', 'CLIENTS');
    if (fs.existsSync(localClients)) return localClients;
    return null;
  }
  const candidates = [
    path.resolve(CANONICAL_ROOT, '..', '..', 'data', 'second_brain', 'CLIENTS'),
    path.resolve(CANONICAL_ROOT, '..', 'data', 'second_brain', 'CLIENTS'),
    'C:\\Users\\17549\\antigravity\\DHV CORP\\data\\second_brain\\CLIENTS'
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

class TenantManager {
  /**
   * @param {string} [tenantsDir] Root directory for tenant storage
   * @param {string|null} [clientsDir] Optional secondary client config directory
   * @param {string|null} [specialistsDir] Optional specialist SOT directory override
   */
  constructor(tenantsDir = TENANTS_DIR, clientsDir = null, specialistsDir = null) {
    this.tenantsDir = tenantsDir;
    this.clientsDir = clientsDir !== null ? clientsDir : resolveClientsDir(tenantsDir);
    this.specialistsDir = specialistsDir || null;

    if (!fs.existsSync(this.tenantsDir)) {
      fs.mkdirSync(this.tenantsDir, { recursive: true });
    }
    this.didIndex = new Map();
    this.reloadIndex();
  }

  /**
   * Normalize telephone number to clean numeric string with optional leading +.
   * Returns empty string if invalid or null/undefined.
   * @param {string|number} phone
   * @returns {string}
   */
  normalizePhone(phone) {
    if (phone === null || phone === undefined) return '';
    const clean = String(phone).replace(/[^0-9+]/g, '');
    if (clean === '+' || clean.length < 7) return '';
    return clean;
  }

  /**
   * Register DID and common national/E.164 aliases into routing index.
   * @param {string} rawPhone
   * @param {string} tenantId
   */
  _indexDid(rawPhone, tenantId) {
    const clean = this.normalizePhone(rawPhone);
    if (!clean) return;

    this.didIndex.set(clean, tenantId);

    // If clean has leading +1 (US E.164), also map 11-digit and 10-digit without +
    if (clean.startsWith('+1') && clean.length === 12) {
      const elevenDigit = clean.slice(1);
      const tenDigit = clean.slice(2);
      if (!this.didIndex.has(elevenDigit)) this.didIndex.set(elevenDigit, tenantId);
      if (!this.didIndex.has(tenDigit)) this.didIndex.set(tenDigit, tenantId);
    } else if (clean.length === 10 && !clean.startsWith('+')) {
      const e164 = '+1' + clean;
      const elevenDigit = '1' + clean;
      if (!this.didIndex.has(e164)) this.didIndex.set(e164, tenantId);
      if (!this.didIndex.has(elevenDigit)) this.didIndex.set(elevenDigit, tenantId);
    } else if (clean.length === 11 && clean.startsWith('1')) {
      const e164 = '+' + clean;
      const tenDigit = clean.slice(1);
      if (!this.didIndex.has(e164)) this.didIndex.set(e164, tenantId);
      if (!this.didIndex.has(tenDigit)) this.didIndex.set(tenDigit, tenantId);
    }
  }

  /**
   * Rebuild in-memory DID routing index from disk.
   */
  reloadIndex() {
    this.didIndex.clear();

    // 1. Load from tenantsDir
    if (fs.existsSync(this.tenantsDir)) {
      try {
        const entries = fs.readdirSync(this.tenantsDir, { withFileTypes: true });
        for (const ent of entries) {
          if (ent.isDirectory() && !ent.name.startsWith('_') && !ent.name.startsWith('.')) {
            const profilePath = path.join(this.tenantsDir, ent.name, 'tenant_profile.json');
            if (fs.existsSync(profilePath)) {
              try {
                const profile = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
                // Skip inactive/deactivated tenants
                if (profile.status === 'inactive' || profile.status === 'deactivated') {
                  continue;
                }
                const tid = profile.tenant_id || profile.client_id || ent.name;
                if (profile.telephony && profile.telephony.dedicated_did) {
                  this._indexDid(profile.telephony.dedicated_did, tid);
                }
                if (profile.did_phone_number) {
                  this._indexDid(profile.did_phone_number, tid);
                }
                if (profile.forwarding_did) {
                  this._indexDid(profile.forwarding_did, tid);
                }
              } catch (e) {
                console.error(`[TenantManager] Error loading ${profilePath}:`, e.message);
              }
            }
          }
        }
      } catch (err) {
        console.error(`[TenantManager] Error scanning tenantsDir ${this.tenantsDir}:`, err.message);
      }
    }

    // 2. Load from clientsDir (second_brain/CLIENTS)
    if (this.clientsDir && fs.existsSync(this.clientsDir)) {
      try {
        const clientEntries = fs.readdirSync(this.clientsDir, { withFileTypes: true });
        for (const ent of clientEntries) {
          if (ent.isDirectory() && !ent.name.startsWith('_') && !ent.name.startsWith('.')) {
            const configPath = path.join(this.clientsDir, ent.name, 'tenant_config.json');
            if (fs.existsSync(configPath)) {
              try {
                const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
                if (cfg.status === 'inactive' || cfg.status === 'deactivated' || cfg.status === 'template_unprovisioned') {
                  continue;
                }
                const cid = cfg.client_id || cfg.tenant_id || ent.name;
                if (cfg.did_phone_number) {
                  this._indexDid(cfg.did_phone_number, cid);
                }
                if (cfg.forwarding_did) {
                  this._indexDid(cfg.forwarding_did, cid);
                }
                if (cfg.telephony && cfg.telephony.dedicated_did) {
                  this._indexDid(cfg.telephony.dedicated_did, cid);
                }
              } catch (e) {
                console.error(`[TenantManager] Error loading ${configPath}:`, e.message);
              }
            }
          }
        }
      } catch (e) {
        // clientsDir reading error tolerated
      }
    }
  }

  /**
   * Enforce tenant ID format and container boundary security.
   * Prevents path traversal and prototype pollution.
   * @param {string} tenantId
   */
  assertValidTenantId(tenantId) {
    if (typeof tenantId !== 'string') {
      throw new Error(`Invalid tenant_id: ${tenantId}`);
    }
    if (tenantId === '__proto__' || tenantId === 'constructor' || tenantId === 'prototype') {
      throw new Error(`Invalid tenant_id: ${tenantId}`);
    }
    if (tenantId.includes('..') || tenantId.includes('/') || tenantId.includes('\\') || tenantId.includes('\0')) {
      throw new Error(`Invalid tenant_id: ${tenantId}`);
    }
    if (!TENANT_ID_RE.test(tenantId)) {
      throw new Error(`Invalid tenant_id: ${tenantId}`);
    }
  }

  /**
   * Retrieve tenant configuration by tenant_id.
   * Safe parsing with fallbacks.
   * @param {string} tenantId
   * @returns {object|null}
   */
  getTenantById(tenantId) {
    this.assertValidTenantId(tenantId);
    const tenantDir = path.join(this.tenantsDir, tenantId);
    const profilePath = path.join(tenantDir, 'tenant_profile.json');

    if (fs.existsSync(profilePath)) {
      try {
        const profile = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
        const addonsPath = path.join(tenantDir, 'active_addons.json');
        const crmPath = path.join(tenantDir, 'crm_connector.json');

        let activeAddons = [];
        if (fs.existsSync(addonsPath)) {
          try {
            activeAddons = JSON.parse(fs.readFileSync(addonsPath, 'utf8'));
          } catch (_) {
            activeAddons = [];
          }
        }

        let crmConnector = {};
        if (fs.existsSync(crmPath)) {
          try {
            crmConnector = JSON.parse(fs.readFileSync(crmPath, 'utf8'));
          } catch (_) {
            crmConnector = {};
          }
        }

        const specialistSot = this.loadSpecialistSot(profile.specialist_domain);

        return {
          ...profile,
          client_id: profile.client_id || profile.tenant_id || tenantId,
          tenant_id: profile.tenant_id || profile.client_id || tenantId,
          active_addons: activeAddons,
          crm_connector: crmConnector,
          specialist_sot: specialistSot,
          workspace_path: tenantDir
        };
      } catch (err) {
        console.error(`[TenantManager] Corrupt profile at ${profilePath}:`, err.message);
        return null;
      }
    }

    // Fallback: check clientsDir (second_brain/CLIENTS)
    if (this.clientsDir) {
      const clientDir = path.join(this.clientsDir, tenantId);
      const configPath = path.join(clientDir, 'tenant_config.json');
      if (fs.existsSync(configPath)) {
        try {
          const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
          const specialistSot = this.loadSpecialistSot(cfg.specialist_domain || cfg.service_vertical);
          return {
            ...cfg,
            client_id: cfg.client_id || cfg.tenant_id || tenantId,
            tenant_id: cfg.tenant_id || cfg.client_id || tenantId,
            business_name: cfg.business_name || tenantId,
            workspace_path: clientDir,
            specialist_sot: specialistSot,
            telephony: {
              dedicated_did: this.normalizePhone(cfg.did_phone_number || ''),
              forwarding_did: this.normalizePhone(cfg.forwarding_did || ''),
              provider: 'twilio',
              recording_enabled: true
            }
          };
        } catch (e) {
          console.error(`[TenantManager] Corrupt config at ${configPath}:`, e.message);
          return null;
        }
      }
    }

    return null;
  }

  /**
   * Resolve tenant by dialed / incoming DID phone number.
   * @param {string} incomingDid
   * @returns {object|null}
   */
  getTenantByDid(incomingDid) {
    if (!incomingDid) return null;
    const cleanDid = this.normalizePhone(incomingDid);
    if (!cleanDid) return null;

    let tenantId = this.didIndex.get(cleanDid);

    // If not found, try common alias variants
    if (!tenantId) {
      if (cleanDid.startsWith('+1') && cleanDid.length === 12) {
        tenantId = this.didIndex.get(cleanDid.slice(1)) || this.didIndex.get(cleanDid.slice(2));
      } else if (cleanDid.length === 10) {
        tenantId = this.didIndex.get('+1' + cleanDid) || this.didIndex.get('1' + cleanDid);
      } else if (cleanDid.length === 11 && cleanStarted(cleanDid)) {
        tenantId = this.didIndex.get('+' + cleanDid) || this.didIndex.get(cleanDid.slice(1));
      }
    }

    if (!tenantId) return null;
    return this.getTenantById(tenantId);
  }

  /**
   * Check whether a tenant exists.
   * @param {string} tenantId
   * @returns {boolean}
   */
  hasTenant(tenantId) {
    try {
      this.assertValidTenantId(tenantId);
      const tenantDir = path.join(this.tenantsDir, tenantId);
      if (fs.existsSync(path.join(tenantDir, 'tenant_profile.json'))) return true;
      if (this.clientsDir && fs.existsSync(path.join(this.clientsDir, tenantId, 'tenant_config.json'))) return true;
      return false;
    } catch (_) {
      return false;
    }
  }

  /**
   * Load Specialist SOT configuration by vertical / domain identifier.
   * Supports common domain aliases and multi-path directory resolution.
   * @param {string} domain
   * @returns {object|null}
   */
  loadSpecialistSot(domain) {
    if (!domain) return null;
    const domainMap = {
      'trades': 'trades/trades_sot.json',
      'commercial_trades': 'trades/trades_sot.json',
      'plumbing': 'trades/trades_sot.json',
      'hvac': 'trades/trades_sot.json',
      'roofing': 'trades/trades_sot.json',
      'electrical': 'trades/trades_sot.json',
      'claims': 'claims/claims_sot.json',
      'insurance_claims': 'claims/claims_sot.json',
      'auto_claims': 'claims/claims_sot.json',
      'fnol': 'claims/claims_sot.json',
      'legal_pi': 'legal_pi/legal_pi_sot.json',
      'legal_pi_intake': 'legal_pi/legal_pi_sot.json',
      'personal_injury': 'legal_pi/legal_pi_sot.json',
      'legal': 'legal_pi/legal_pi_sot.json'
    };

    const subpath = domainMap[String(domain).toLowerCase().trim()];
    if (!subpath) return null;

    const rootFileMap = {
      'trades/trades_sot.json': 'trades_sot.json',
      'claims/claims_sot.json': 'claims_sot.json',
      'legal_pi/legal_pi_sot.json': 'legal_pi_sot.json'
    };
    const rootFilename = rootFileMap[subpath];
    const rootCandidates = [
      path.join(this.tenantsDir, '..'),
      CANONICAL_ROOT,
      path.resolve(__dirname, '..'),
      'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\01_Strategy_Docs\\Canonical_SOT'
    ];
    for (const rc of rootCandidates) {
      const rp = path.join(rc, rootFilename);
      if (fs.existsSync(rp)) {
        try { return JSON.parse(fs.readFileSync(rp, 'utf8')); } catch (_) {}
      }
    }
    const candidateDirs = [
      this.specialistsDir,
      path.join(this.tenantsDir, '..', 'specialists'),
      SPECIALISTS_DIR,
      path.resolve(__dirname, '..', 'specialists'),
      'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\01_Strategy_Docs\\Canonical_SOT\\specialists',
      'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\04_Canonical_SOT\\specialists'
    ].filter(Boolean);

    for (const dir of candidateDirs) {
      const sotPath = path.join(dir, subpath);
      if (fs.existsSync(sotPath)) {
        try {
          return JSON.parse(fs.readFileSync(sotPath, 'utf8'));
        } catch (e) {
          console.error(`[TenantManager] Corrupt SOT at ${sotPath}:`, e.message);
        }
      }
    }

    return null;
  }

  /**
   * Provision a new tenant container with workspace files and DID routing.
   * @param {object} params
   * @param {string} params.tenant_id
   * @param {string} params.business_name
   * @param {string} params.specialist_domain
   * @param {string} params.dedicated_did
   * @param {string} [params.crm_type='jobber']
   * @param {string} [params.status='active']
   * @returns {object} Provisioned tenant object
   */
  provisionTenant({
    tenant_id,
    client_id,
    business_name,
    specialist_domain,
    dedicated_did,
    crm_type = 'jobber',
    status = 'active',
    plan_tier = '14_Day_Risk_Free_Pilot_100_Mo_Founding',
    signed_mrr_usd = 100,
    addon_entitlements = []
  }) {
    this.assertValidTenantId(tenant_id);

    if (typeof business_name !== 'string' || business_name.trim().length === 0) {
      throw new Error(`Invalid business_name: ${business_name}`);
    }

    const sot = this.loadSpecialistSot(specialist_domain);
    if (!sot) {
      throw new Error(`Unknown specialist_domain: ${specialist_domain}`);
    }

    const cleanDid = this.normalizePhone(dedicated_did);
    if (!/^\+?\d{10,15}$/.test(cleanDid)) {
      throw new Error(`Invalid dedicated_did: ${dedicated_did}`);
    }

    const didOwner = this.didIndex.get(cleanDid);
    if (didOwner && didOwner !== tenant_id) {
      throw new Error(`DID ${cleanDid} already routed to ${didOwner}`);
    }

    const tenantDir = path.join(this.tenantsDir, tenant_id);
    if (!fs.existsSync(tenantDir)) fs.mkdirSync(tenantDir, { recursive: true });

    const telemetryDir = path.join(tenantDir, 'telemetry');
    if (!fs.existsSync(telemetryDir)) fs.mkdirSync(telemetryDir, { recursive: true });

    const profile = {
      tenant_id,
      client_id: tenant_id,
      business_name: business_name.trim(),
      specialist_domain,
      created_at: new Date().toISOString(),
      status: status || 'active',
      telephony: {
        dedicated_did: cleanDid,
        provider: 'twilio',
        recording_enabled: true
      },
      crm: {
        type: crm_type,
        sync_status: 'connected'
      }
    };

    fs.writeFileSync(path.join(tenantDir, 'tenant_profile.json'), JSON.stringify(profile, null, 2), 'utf8');
    fs.writeFileSync(path.join(tenantDir, 'active_addons.json'), JSON.stringify(addon_entitlements, null, 2), 'utf8');
    fs.writeFileSync(path.join(tenantDir, 'crm_connector.json'), JSON.stringify({ type: crm_type, api_status: 'ready' }, null, 2), 'utf8');

    // Also create unified single client folder under this.clientsDir (or tenantDir) with all 5 mandatory components:
    // tenant_config.json, CLIENT_SOT.md, QUICK_RESPONSE_CARDS.json, notes/, live_outputs/
    const effectiveClientId = client_id || tenant_id;
    const targetClientDir = this.clientsDir ? path.join(this.clientsDir, effectiveClientId) : tenantDir;
    fs.mkdirSync(targetClientDir, { recursive: true });
    fs.mkdirSync(path.join(targetClientDir, 'notes'), { recursive: true });
    fs.mkdirSync(path.join(targetClientDir, 'live_outputs'), { recursive: true });

    const tenantConfig = {
      client_id: effectiveClientId,
      tenant_id,
      business_name: business_name.trim(),
      specialist_domain,
      did_phone_number: cleanDid,
      status: status || 'active',
      subscription_offer: {
        plan_tier,
        signed_mrr_usd,
        addon_entitlements
      },
      crm_config: { provider: crm_type, webhook_active: true },
      created_at: profile.created_at
    };
    fs.writeFileSync(path.join(targetClientDir, 'tenant_config.json'), JSON.stringify(tenantConfig, null, 2), 'utf8');

    try {
      const compiler = require('../../../../../scripts/compile_client_notebooklm_sot.js');
      const cProfile = {
        clientId: effectiveClientId,
        tenantId: tenant_id,
        clientName: business_name.trim(),
        specialist: specialist_domain,
        specialist_domain,
        contact: { phone: cleanDid, forwardingDid: cleanDid },
        subscription_offer: { plan_tier, signed_mrr_usd },
        addon_entitlements
      };
      const md = compiler.compileToMarkdownSOT(cProfile);
      const cards = compiler.extractQuickResponseCards(cProfile);
      fs.writeFileSync(path.join(targetClientDir, 'CLIENT_SOT.md'), md, 'utf8');
      fs.writeFileSync(path.join(targetClientDir, 'QUICK_RESPONSE_CARDS.json'), JSON.stringify(cards, null, 2), 'utf8');
      if (targetClientDir !== tenantDir) {
        fs.writeFileSync(path.join(tenantDir, 'tenant_config.json'), JSON.stringify(tenantConfig, null, 2), 'utf8');
        fs.writeFileSync(path.join(tenantDir, 'CLIENT_SOT.md'), md, 'utf8');
        fs.writeFileSync(path.join(tenantDir, 'QUICK_RESPONSE_CARDS.json'), JSON.stringify(cards, null, 2), 'utf8');
      }
    } catch (_) {
      const fallbackSot = '# ' + business_name.trim() + ' — CLIENT SOT\n\nProvisioned for ' + effectiveClientId + ' (' + specialist_domain + ').\n';
      fs.writeFileSync(path.join(targetClientDir, 'CLIENT_SOT.md'), fallbackSot, 'utf8');
      fs.writeFileSync(path.join(targetClientDir, 'QUICK_RESPONSE_CARDS.json'), JSON.stringify([], null, 2), 'utf8');
      if (targetClientDir !== tenantDir) {
        fs.writeFileSync(path.join(tenantDir, 'tenant_config.json'), JSON.stringify(tenantConfig, null, 2), 'utf8');
        fs.writeFileSync(path.join(tenantDir, 'CLIENT_SOT.md'), fallbackSot, 'utf8');
        fs.writeFileSync(path.join(tenantDir, 'QUICK_RESPONSE_CARDS.json'), JSON.stringify([], null, 2), 'utf8');
      }
    }

    this.reloadIndex();
    return this.getTenantById(tenant_id);
  }

  /**
   * Archive a churned tenant: unbinds DID from live routing, freezes NotebookLM/2nd Listener cards,
   * and writes an immutable Churn Archive Bundle (FINAL_TENANT_SNAPSHOT.json, CLIENT_SOT_FINAL.md,
   * CALL_AND_CONSENT_COMPLIANCE_EXPORT.json, CHURN_EXIT_DOSSIER.json).
   */
  archiveChurnedTenant(tenantId, churnDetails = {}) {
    this.assertValidTenantId(tenantId);
    const tenant = this.getTenantById(tenantId);
    if (!tenant) {
      throw new Error('Cannot archive non-existent tenant: ' + tenantId);
    }
    this.deactivateTenant(tenantId);

    const defaultArchiveRoot = fs.existsSync(path.resolve(CANONICAL_ROOT, '..', '..', '07_Client_Operations'))
      ? path.resolve(CANONICAL_ROOT, '..', '..', '07_Client_Operations', 'Accounts', 'CHURNED_ARCHIVE')
      : path.resolve(CANONICAL_ROOT, '..', '..', '..', '07_Client_Operations', 'Accounts', 'CHURNED_ARCHIVE');
    const archiveRoot = churnDetails.archiveRoot || defaultArchiveRoot;
    const dateStamp = new Date().toISOString().split('T')[0];
    const bundleDir = path.join(archiveRoot, tenantId + '_' + dateStamp);
    fs.mkdirSync(bundleDir, { recursive: true });

    const telemetry = this.getTenantTelemetry(tenantId, 500);
    const snapshot = {
      archived_at: new Date().toISOString(),
      tenant_id: tenantId,
      client_id: tenant.client_id || tenantId,
      business_name: tenant.business_name,
      specialist_domain: tenant.specialist_domain,
      former_did: (tenant.telephony && tenant.telephony.dedicated_did) || tenant.did_phone_number || null,
      did_disposition: churnDetails.did_disposition || 'UNBOUND_AND_QUARANTINED_90_DAYS',
      subscription_offer: tenant.subscription_offer || {},
      active_addons_at_churn: tenant.active_addons || [],
      lifetime_calls_logged: telemetry.length,
      notebooklm_status: 'ARCHIVED_CHURNED_REMOVED_FROM_LIVE_RAG'
    };

    const exitDossier = {
      tenant_id: tenantId,
      business_name: tenant.business_name,
      churned_at: snapshot.archived_at,
      churn_reason_code: churnDetails.reason_code || 'VOLUNTARY_CANCELLATION',
      churn_feedback_notes: churnDetails.feedback_notes || 'Logged for Stage 7 Sovereign Churn Win-Back review.',
      winback_offer_eligible: churnDetails.winback_offer_eligible !== false,
      winback_schedule_days: [30, 60, 90],
      linked_ai_fix_queue_id: churnDetails.linked_ai_fix_queue_id || null
    };

    const complianceExport = {
      tenant_id: tenantId,
      retention_policy_days: 90,
      exported_at: snapshot.archived_at,
      call_and_consent_records: telemetry
    };

    fs.writeFileSync(path.join(bundleDir, 'FINAL_TENANT_SNAPSHOT.json'), JSON.stringify(snapshot, null, 2), 'utf8');
    fs.writeFileSync(path.join(bundleDir, 'CHURN_EXIT_DOSSIER.json'), JSON.stringify(exitDossier, null, 2), 'utf8');
    fs.writeFileSync(path.join(bundleDir, 'CALL_AND_CONSENT_COMPLIANCE_EXPORT.json'), JSON.stringify(complianceExport, null, 2), 'utf8');

    const srcSot = path.join(tenant.workspace_path, 'CLIENT_SOT.md');
    if (fs.existsSync(srcSot)) {
      const rawSot = fs.readFileSync(srcSot, 'utf8');
      fs.writeFileSync(path.join(bundleDir, 'CLIENT_SOT_FINAL.md'), '> **[ARCHIVED — CHURNED CLIENT — DO NOT SERVE IN LIVE 2ND LISTENER]**\n\n' + rawSot, 'utf8');
    }

    return {
      archived: true,
      tenant_id: tenantId,
      bundle_dir: bundleDir,
      did_unbound: !this.didIndex.has(this.normalizePhone(snapshot.former_did || '')),
      snapshot,
      exitDossier
    };
  }

  /**
   * Log an operational or call telemetry event to the tenant's ledger.
   * @param {string} tenantId
   * @param {object} eventData
   * @returns {object} Created event record
   */
  logTelemetryEvent(tenantId, eventData = {}) {
    this.assertValidTenantId(tenantId);
    let targetDir = path.join(this.tenantsDir, tenantId);
    if (!fs.existsSync(targetDir) && this.clientsDir) {
      const clientCandidate = path.join(this.clientsDir, tenantId);
      if (fs.existsSync(clientCandidate)) {
        targetDir = clientCandidate;
      }
    }
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    const telemetryDir = path.join(targetDir, 'telemetry');
    if (!fs.existsSync(telemetryDir)) fs.mkdirSync(telemetryDir, { recursive: true });

    const ledgerPath = path.join(telemetryDir, 'call_ledger.jsonl');
    const safeData = (eventData && typeof eventData === 'object') ? eventData : {};
    const entry = {
      event_id: 'evt_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 10),
      timestamp: new Date().toISOString(),
      tenant_id: tenantId,
      client_id: tenantId,
      ...safeData
    };

    fs.appendFileSync(ledgerPath, JSON.stringify(entry) + '\n', 'utf8');
    return entry;
  }

  /**
   * Read recent telemetry entries for a tenant.
   * @param {string} tenantId
   * @param {number} [limit=50]
   * @returns {Array<object>}
   */
  getTenantTelemetry(tenantId, limit = 50) {
    this.assertValidTenantId(tenantId);
    const tenantDir = path.join(this.tenantsDir, tenantId);
    const ledgerPath = path.join(tenantDir, 'telemetry', 'call_ledger.jsonl');
    if (!fs.existsSync(ledgerPath)) return [];

    try {
      const lines = fs.readFileSync(ledgerPath, 'utf8')
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean);
      const slice = lines.slice(-limit);
      return slice.map(line => {
        try {
          return JSON.parse(line);
        } catch (_) {
          return null;
        }
      }).filter(Boolean);
    } catch (_) {
      return [];
    }
  }

  /**
   * List all registered tenants with profile summaries.
   * @returns {Array<object>}
   */
  listTenants() {
    const list = [];
    if (!fs.existsSync(this.tenantsDir)) return list;

    try {
      const entries = fs.readdirSync(this.tenantsDir, { withFileTypes: true });
      for (const ent of entries) {
        if (ent.isDirectory() && !ent.name.startsWith('_') && !ent.name.startsWith('.')) {
          const profilePath = path.join(this.tenantsDir, ent.name, 'tenant_profile.json');
          if (fs.existsSync(profilePath)) {
            try {
              const p = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
              list.push({
                tenant_id: p.tenant_id || ent.name,
                business_name: p.business_name || ent.name,
                specialist_domain: p.specialist_domain || 'unknown',
                status: p.status || 'active',
                dedicated_did: (p.telephony && p.telephony.dedicated_did) || p.did_phone_number || null,
                created_at: p.created_at || null
              });
            } catch (_) {}
          }
        }
      }
    } catch (_) {}

    return list;
  }

  /**
   * Update tenant profile fields and refresh index.
   * @param {string} tenantId
   * @param {object} updates
   * @returns {object} Updated tenant object
   */
  updateTenantProfile(tenantId, updates = {}) {
    this.assertValidTenantId(tenantId);
    const tenantDir = path.join(this.tenantsDir, tenantId);
    const profilePath = path.join(tenantDir, 'tenant_profile.json');

    if (!fs.existsSync(profilePath)) {
      throw new Error(`Tenant not found: ${tenantId}`);
    }

    const current = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
    const updated = {
      ...current,
      ...updates,
      tenant_id: current.tenant_id, // Immutable
      client_id: current.client_id, // Immutable
      updated_at: new Date().toISOString()
    };

    if (updates.telephony && updates.telephony.dedicated_did) {
      const cleanDid = this.normalizePhone(updates.telephony.dedicated_did);
      const didOwner = this.didIndex.get(cleanDid);
      if (didOwner && didOwner !== tenantId) {
        throw new Error(`DID ${cleanDid} already routed to ${didOwner}`);
      }
      updated.telephony.dedicated_did = cleanDid;
    }

    fs.writeFileSync(profilePath, JSON.stringify(updated, null, 2), 'utf8');
    this.reloadIndex();
    return this.getTenantById(tenantId);
  }

  /**
   * Deactivate a tenant and unbind DID from active routing index.
   * @param {string} tenantId
   * @returns {boolean}
   */
  deactivateTenant(tenantId) {
    this.assertValidTenantId(tenantId);
    const tenantDir = path.join(this.tenantsDir, tenantId);
    const profilePath = path.join(tenantDir, 'tenant_profile.json');
    if (!fs.existsSync(profilePath)) return false;

    try {
      const current = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
      current.status = 'inactive';
      current.deactivated_at = new Date().toISOString();
      fs.writeFileSync(profilePath, JSON.stringify(current, null, 2), 'utf8');
      if (this.clientsDir) {
        const clientCfgPath = path.join(this.clientsDir, current.client_id || tenantId, 'tenant_config.json');
        if (fs.existsSync(clientCfgPath)) {
          try {
            const cCfg = JSON.parse(fs.readFileSync(clientCfgPath, 'utf8'));
            cCfg.status = 'inactive';
            cCfg.deactivated_at = current.deactivated_at;
            fs.writeFileSync(clientCfgPath, JSON.stringify(cCfg, null, 2), 'utf8');
          } catch (_) {}
        }
      }
      this.reloadIndex();
      return true;
    } catch (_) {
      return false;
    }
  }
}

function cleanStarted(str) {
  return str.startsWith('1');
}

function generateCollisionFreeTenantId(name, suffix) {
  const slug = String(name || 'tenant').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32);
  const sfx = String(suffix || Date.now().toString(36)).toLowerCase().replace(/[^a-z0-9]/g, '').slice(-8);
  return `tenant_${slug}_${sfx}`;
}

module.exports = {
  TenantManager,
  TENANT_ID_RE,
  resolveClientsDir,
  generateCollisionFreeTenantId
};
