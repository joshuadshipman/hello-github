/**
 * DHV CORP — Series C & Series D Unified Canonical SOT
 * Series D Add-On Marketplace Registry & Plumber Testing Sandbox
 * Authority: Law T0.1, Law T1.25b, Law T4.10
 */

'use strict';
const fs = require('fs');
const path = require('path');

// Local usage ledger only; nothing is sent to a billing provider from here.
const DEFAULT_LEDGER_DIR = path.resolve(__dirname, '..', '..', '..', 'data', 'revenue');

const ADDON_CATALOG = [
  {
    addon_id: 'ADDON-TRD-01',
    vertical: 'trades',
    trade_match: ['plumbing', 'hvac', 'roofing', 'electrical'],
    name: 'Trade Estimator & Instant Quoting Kit',
    description: 'Dynamic interactive quoting tool embedded in SMS dispatch.',
    monthly_price_cents: 4900,
    unit_price_cents: 200, // $2.00 per quote
    status: 'ACTIVE'
  },
  {
    addon_id: 'ADDON-TRD-02',
    vertical: 'trades',
    trade_match: ['plumbing', 'hvac', 'roofing'],
    name: 'Dormant Customer Reactivator Campaign',
    description: 'Automated SMS re-engagement engine for customers inactive >6 months.',
    monthly_price_cents: 9900,
    unit_price_cents: 1000, // $10 per booked reactivation
    status: 'ACTIVE'
  },
  {
    addon_id: 'ADDON-TRD-03',
    vertical: 'trades',
    trade_match: ['plumbing', 'roofing', 'water_restoration'],
    name: 'Instant SMS Photo Damage Triage',
    description: 'Computer-vision pipeline analyzing incoming customer photo uploads.',
    monthly_price_cents: 7900,
    unit_price_cents: 150, // $1.50 per image analyzed
    status: 'ACTIVE'
  },
  {
    addon_id: 'ADDON-TRD-04',
    vertical: 'trades',
    trade_match: ['plumbing'],
    name: 'Plumber Job Control & Dispatch Kit',
    description: 'Real-time technician territory zoning, parts inventory triage, and emergency dispatch SLA routing.',
    monthly_price_cents: 14900,
    unit_price_cents: 0,
    status: 'ACTIVE'
  },
  {
    addon_id: 'ADDON-CLM-01',
    vertical: 'claims',
    trade_match: ['auto_insurance', 'carrier', 'tpa'],
    name: 'ACORD Form Export Engine',
    description: 'Converts unstructured intake transcripts into ACORD-standard XML/JSON.',
    monthly_price_cents: 19900,
    unit_price_cents: 500, // $5.00 per ACORD file generated
    status: 'ACTIVE'
  },
  {
    addon_id: 'ADDON-CLM-02',
    vertical: 'claims',
    trade_match: ['auto_insurance', 'tpa', 'fleet'],
    name: 'DRP Body Shop Geolocation Bot',
    description: 'Matches claimant with nearest certified direct repair shop with bay availability.',
    monthly_price_cents: 9900,
    unit_price_cents: 250,
    status: 'ACTIVE'
  },
  {
    addon_id: 'ADDON-LEG-01',
    vertical: 'legal_pi',
    trade_match: ['personal_injury', 'mva_law_firms'],
    name: 'Texas Barratry & Adverse Carrier Conflict Checker',
    description: 'Automated conflict detection against Texas state bar records and adverse insurance panels.',
    monthly_price_cents: 19900,
    unit_price_cents: 500,
    status: 'ACTIVE'
  },
  {
    addon_id: 'ADDON-LEG-02',
    vertical: 'legal_pi',
    trade_match: ['personal_injury', 'catastrophic_injury'],
    name: 'Medical Treatment Timeline Synthesizer',
    description: 'Compiles medical bills, ER intake records, and therapy logs into court-ready exhibit timelines.',
    monthly_price_cents: 24900,
    unit_price_cents: 1500,
    status: 'ACTIVE'
  }
];

class AddonRegistry {
  constructor(catalog = ADDON_CATALOG, ledgerDir = DEFAULT_LEDGER_DIR) {
    this.catalog = catalog;
    this.ledgerDir = ledgerDir;
  }

  getCatalogByVertical(vertical) {
    return this.catalog.filter(a => a.vertical.toLowerCase() === vertical.toLowerCase());
  }

  getAddon(addonId) {
    return this.catalog.find(a => a.addon_id === addonId) || null;
  }

  /**
   * Flagship Plumber Testing Sandbox
   * Provisions ALL Trade Add-ons (TRD-01 through TRD-04) for plumbing pilot accounts.
   */
  provisionPlumberSandbox(tenantId, tenantManager) {
    const tenant = tenantManager.getTenantById(tenantId);
    if (!tenant) throw new Error(`Tenant not found: ${tenantId}`);

    const tradeAddons = this.getCatalogByVertical('trades');
    const installed = tradeAddons.map(addon => ({
      addon_id: addon.addon_id,
      name: addon.name,
      activated_at: new Date().toISOString(),
      tier: 'SANDBOX_FULL_PILOT',
      unit_price_cents: addon.unit_price_cents,
      monthly_price_cents: 0 // Sandbox waiver for pilot stress testing
    }));

    const addonsFilePath = path.join(tenant.workspace_path, 'active_addons.json');
    fs.writeFileSync(addonsFilePath, JSON.stringify(installed, null, 2), 'utf8');

    return {
      tenant_id: tenantId,
      status: 'PROVISIONED_FULL_TRADE_SUITE',
      installed_count: installed.length,
      addons: installed
    };
  }

  recordUsageEvent(tenantId, addonId, action, metadata = {}) {
    const addon = this.getAddon(addonId);
    if (!addon) throw new Error(`Unknown addon_id: ${addonId}`);

    const event = {
      event_id: 'evt_' + Math.random().toString(36).substring(2, 10),
      timestamp: new Date().toISOString(),
      tenant_id: tenantId,
      addon_id: addonId,
      action: action,
      unit_price_cents: addon.unit_price_cents,
      metadata: metadata
    };

    const outDir = this.ledgerDir;
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

    const eventLedgerPath = path.join(outDir, 'telemetry_events.jsonl');
    fs.appendFileSync(eventLedgerPath, JSON.stringify(event) + '\n', 'utf8');

    return event;
  }
}

module.exports = { AddonRegistry, ADDON_CATALOG };
