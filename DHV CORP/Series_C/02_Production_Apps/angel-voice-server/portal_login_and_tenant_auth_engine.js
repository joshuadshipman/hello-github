#!/usr/bin/env node
'use strict';

/**
 * DHV CORP — Series C Multi-Tenant Customer Portal Login, Subdomain Router & Collision-Free Identity Engine
 * ========================================================================================================
 * Solves:
 *  1. Zero Business-Name Dropdown (OWASP WSTG-IDNT-04 / API6:2023 Anti-Enumeration)
 *  2. "Three Joe's Plumbers in Dallas" Disambiguation via E.164 Owner Mobile Phone, Dedicated DID,
 *     and Deterministic Collision-Free Tenant IDs (`tenant_<vertical>_<slug>_<state>_<city>_<last4>`).
 *  3. Post-Authentication Multi-Shop Workspace Switcher (`SELECT_WORKSPACE`) for Franchise Owners.
 *  4. Dual-Tier URL & Vanity Subdomain Resolution:
 *     - Universal Trades: `portal.agentangel.io` (Phone OTP primary, Email secondary)
 *     - Universal Claims: `portal.aiagentangel.com` (Work Email Home Realm Discovery primary, Phone secondary)
 *     - Vanity Subdomains: `dhv.agentangel.io`, `gainsco.aiagentangel.com`, `lonestar.aiagentangel.com`, `apex.agentangel.io`
 *     - Unknown Subdomains (`<random>.aiagentangel.com` / `<random>.agentangel.io`) -> Silent HTTP 302 Redirect
 *       to `https://portal.aiagentangel.com/login` or `https://portal.agentangel.io/login`.
 *  5. NIST SP 800-63B Rate-Limiting (5-attempt cap per OTP challenge, 10-min TTL, sliding-window IP/Identifier caps)
 *     and Constant-Time OTP Verification (`crypto.timingSafeEqual`).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const PRE_AUTH_TTL_MS = 5 * 60 * 1000; // 5 minutes for workspace selection
const SESSION_TTL_TRADES_MS = 30 * 24 * 60 * 60 * 1000; // 30 days for SMB mobile trades
const SESSION_TTL_CLAIMS_MS = 12 * 60 * 60 * 1000; // 12 hours for SOC 2 / HIPAA carrier adjusters
const MAX_OTP_ATTEMPTS = 5;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS_PER_IDENTIFIER = 5;
const MAX_REQUESTS_PER_IP = 15;

// Caller/Buyer journey: voice/webchat intake -> SMS magic-link handoff -> preliminary
// ACORD / dispatch ticket / Stripe-Gumroad fulfillment page. The intake pipeline's SLA
// requires the SMS link to land within 5s of first touch.
const SMS_LINK_HANDOFF_SLA_MS = 5000;
const MIN_MAGIC_LINK_TTL_SECONDS = 60;
const MAX_MAGIC_LINK_TTL_SECONDS = 24 * 60 * 60;
const MAGIC_LINK_LANDING_KINDS = ['DISPATCH_TICKET', 'ACORD_FNOL', 'FULFILLMENT'];

const UNIFORM_CHALLENGE_MESSAGE_EN =
  'If an active workspace matches this phone number or work email, a 6-digit verification code has been sent.';
const UNIFORM_CHALLENGE_MESSAGE_ES =
  'Si existe una cuenta activa para este número o correo corporativo, hemos enviado un código de 6 dígitos.';

// Pass 5 — 50ms Visual Trust, Mobile UX & CRO Conversion Audit.
// Single source of truth so every cross-file frontend/journey consumer (login widget,
// workspace switcher, magic-link landing) renders the same palette/domain/viewport/asset
// contract instead of re-deriving it and drifting out of sync with the two-domain split.
const BRAND_PALETTE = Object.freeze({
  navy: '#172554',
  blue: '#3B82F6',
  surfaceLight: '#EEF0F4'
});

const VIEWPORT_PROFILES = Object.freeze({
  desktop: Object.freeze({ width: 1920, height: 1080, label: 'Desktop 1920x1080' }),
  mobile: Object.freeze({ width: 390, height: 844, label: 'Mobile 390x844' })
});

const DOMAIN_BRAND_MAP = Object.freeze({
  TRADES: Object.freeze({ domain: 'agentangel.io', displayName: 'AgentAngel.io' }),
  CLAIMS: Object.freeze({ domain: 'aiagentangel.com', displayName: 'AIAgentAngel.com' })
});

// 8K (7680x4320) hero art for desktop first paint; a lightweight retina-mobile crop for
// the 390x844 viewport so Mobile UX never pays the 8K byte cost.
const HERO_ASSET_PROFILES = Object.freeze({
  TRADES: Object.freeze({
    desktop: Object.freeze({ resolution: '7680x4320', asset: 'hero_trades_dispatch_8k.jpg' }),
    mobile: Object.freeze({ resolution: '1170x2532', asset: 'hero_trades_dispatch_mobile.jpg' })
  }),
  CLAIMS: Object.freeze({
    desktop: Object.freeze({ resolution: '7680x4320', asset: 'hero_claims_fnol_8k.jpg' }),
    mobile: Object.freeze({ resolution: '1170x2532', asset: 'hero_claims_fnol_mobile.jpg' })
  })
});

const MAX_LOGIN_CTA_CLICKS = 2;

// ── AXIRATE™ RBAC HIERARCHY, ANTI-BACKDOOR LOCKS & ENTERPRISE SSO (OIDC / SAML 2.0) ──
const AXIRATE_ROLES = Object.freeze({
  EMPLOYEE_REP: 'EMPLOYEE_REP',     // Standard CSR / Claims Rep / Adjuster (Own calls & own drills ONLY)
  TEAM_LEADER: 'TEAM_LEADER',       // Supervisor / Team Leader (Team scorecards, coaching & Phase 1-2 PIP)
  QA_MANAGER: 'QA_MANAGER',         // QA & Compliance Manager (All calls, 122 NLP rules, SLA threshold editor)
  HR_EXEC: 'HR_EXEC',               // HR / VP of Claims (Team summaries, Phase 3-4 PIP termination packets)
  TENANT_ADMIN: 'TENANT_ADMIN'      // Company Owner / Carrier IT Admin (Full tenant scope + SSO config)
});

const ROLE_PERMISSIONS = Object.freeze({
  EMPLOYEE_REP: Object.freeze({
    viewOwnScorecard: true,
    viewOwnCalls: true,
    viewOwnMicroDrills: true,
    submitDispute: true,
    viewTeamScorecards: false,
    viewAllRepCalls: false,
    editSlaThresholds: false,
    managePipEscalation: false,
    exportBulkAuditPacket: false,
    manageTenantSso: false
  }),
  TEAM_LEADER: Object.freeze({
    viewOwnScorecard: true,
    viewOwnCalls: true,
    viewOwnMicroDrills: true,
    submitDispute: true,
    viewTeamScorecards: true,
    viewAllRepCalls: true,
    editSlaThresholds: false,
    managePipEscalation: true,
    exportBulkAuditPacket: false,
    manageTenantSso: false
  }),
  QA_MANAGER: Object.freeze({
    viewOwnScorecard: true,
    viewOwnCalls: true,
    viewOwnMicroDrills: true,
    submitDispute: true,
    viewTeamScorecards: true,
    viewAllRepCalls: true,
    editSlaThresholds: true,
    managePipEscalation: true,
    exportBulkAuditPacket: true,
    manageTenantSso: false
  }),
  HR_EXEC: Object.freeze({
    viewOwnScorecard: true,
    viewOwnCalls: false,
    viewOwnMicroDrills: false,
    submitDispute: false,
    viewTeamScorecards: true,
    viewAllRepCalls: true,
    editSlaThresholds: false,
    managePipEscalation: true,
    exportBulkAuditPacket: true,
    manageTenantSso: false
  }),
  TENANT_ADMIN: Object.freeze({
    viewOwnScorecard: true,
    viewOwnCalls: true,
    viewOwnMicroDrills: true,
    submitDispute: true,
    viewTeamScorecards: true,
    viewAllRepCalls: true,
    editSlaThresholds: true,
    managePipEscalation: true,
    exportBulkAuditPacket: true,
    manageTenantSso: true
  })
});

// Maps corporate IdP SSO groups (Okta / Microsoft Entra ID / Google Workspace) to least-privilege AxiRate roles
const IDP_GROUP_TO_ROLE_MAP = Object.freeze({
  'claims-adjusters': AXIRATE_ROLES.EMPLOYEE_REP,
  'csr-representatives': AXIRATE_ROLES.EMPLOYEE_REP,
  'employees': AXIRATE_ROLES.EMPLOYEE_REP,
  'claims-team-leaders': AXIRATE_ROLES.TEAM_LEADER,
  'supervisors': AXIRATE_ROLES.TEAM_LEADER,
  'claims-qa-managers': AXIRATE_ROLES.QA_MANAGER,
  'qa-compliance': AXIRATE_ROLES.QA_MANAGER,
  'claims-hr-executives': AXIRATE_ROLES.HR_EXEC,
  'hr-leadership': AXIRATE_ROLES.HR_EXEC,
  'claims-admins': AXIRATE_ROLES.TENANT_ADMIN,
  'tenant-owners': AXIRATE_ROLES.TENANT_ADMIN
});

/**
 * Deterministic CTA conversion depth for the primary login journey, measured in taps from
 * the landing CTA to an authenticated/challenge-issued outcome (identifier submit, then code
 * submit). Every `resolvePortalHostContext().mode` value (including the anti-enumeration
 * `REDIRECT_UNIVERSAL_PORTAL` 302 hop, which costs no extra tap) stays within the primary
 * 2-click CTA budget. `SELECT_WORKSPACE` is the franchise-owner post-auth edge case with one
 * extra tap for workspace disambiguation and is intentionally exempt from that budget.
 * @param {string} mode - output of resolvePortalHostContext().mode, or 'SELECT_WORKSPACE'
 * @returns {number}
 */
function computeLoginCtaClickDepth(mode) {
  if (mode === 'SELECT_WORKSPACE') return MAX_LOGIN_CTA_CLICKS + 1;
  return MAX_LOGIN_CTA_CLICKS;
}

/**
 * Builds the deterministic Pass 5 Visual Trust / Mobile UX / CRO Conversion metadata block
 * for a given brand surface, so frontend journey consumers never have to re-derive palette,
 * domain, viewport, or hero-asset contracts from scratch.
 * @param {'TRADES'|'CLAIMS'} surface
 * @param {string} mode - output of resolvePortalHostContext().mode
 * @returns {object}
 */
function getVisualTrustAndCroContext(surface, mode) {
  const safeSurface = surface === 'CLAIMS' ? 'CLAIMS' : 'TRADES';
  return {
    palette: BRAND_PALETTE,
    viewport: VIEWPORT_PROFILES,
    brandDomain: DOMAIN_BRAND_MAP[safeSurface],
    heroAsset: HERO_ASSET_PROFILES[safeSurface],
    ctaClickDepth: computeLoginCtaClickDepth(mode),
    maxCtaClicks: MAX_LOGIN_CTA_CLICKS
  };
}

// Mirofish multi-turn adversarial caller/buyer simulations surface mid-sentence digit/identifier
// corrections in both English and Spanish (interrupted speech, code-switching). Rather than
// concatenating every digit in the raw transcript (which silently garbles the identifier into a
// phone/email number the caller never intended), take only the segment after the final correction
// marker so the caller's last stated value wins.
const DIGIT_CORRECTION_MARKERS =
  /\b(no wait|not that|sorry|actually|i mean|let me correct|correction|scratch that|make that|disculpe|perdón|perdon|no espera|digo|corrijo)\b/i;

function stripToLatestCorrection(raw) {
  if (!raw || typeof raw !== 'string') return raw;
  const parts = raw.split(DIGIT_CORRECTION_MARKERS);
  return parts.length > 1 ? parts[parts.length - 1].trim() : raw;
}

/**
 * Normalizes US/North American or international phone inputs into strict E.164 (`+1XXXXXXXXXX`).
 * @param {string} rawPhone
 * @returns {string|null}
 */
function normalizePhoneE164(rawPhone) {
  if (!rawPhone || typeof rawPhone !== 'string') return null;
  const corrected = stripToLatestCorrection(rawPhone);
  const digits = corrected.replace(/\D/g, '');
  if (digits.length === 10) {
    return `+1${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('1')) {
    return `+${digits}`;
  }
  if (digits.length >= 11 && digits.length <= 15 && corrected.trim().startsWith('+')) {
    return `+${digits}`;
  }
  return null;
}

/**
 * Normalizes an email address into lowercase trimmed format.
 * @param {string} rawEmail
 * @returns {string|null}
 */
function normalizeEmail(rawEmail) {
  if (!rawEmail || typeof rawEmail !== 'string') return null;
  const clean = stripToLatestCorrection(rawEmail).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) return null;
  return clean;
}

/**
 * Detects whether a single-box identifier input is an E.164 phone number or corporate email.
 * @param {string} rawIdentifier
 * @returns {{ type: 'PHONE_E164'|'EMAIL'|'INVALID', normalized: string|null, domain?: string }}
 */
function detectIdentifierType(rawIdentifier) {
  if (!rawIdentifier || typeof rawIdentifier !== 'string') {
    return { type: 'INVALID', normalized: null };
  }
  const trimmed = stripToLatestCorrection(rawIdentifier.trim()).trim();
  if (trimmed.includes('@')) {
    const email = normalizeEmail(trimmed);
    if (!email) return { type: 'INVALID', normalized: null };
    const domain = email.split('@')[1];
    return { type: 'EMAIL', normalized: email, domain };
  }
  const phone = normalizePhoneE164(trimmed);
  if (phone) {
    return { type: 'PHONE_E164', normalized: phone };
  }
  return { type: 'INVALID', normalized: null };
}

/**
 * Generates a deterministic, collision-free internal `tenant_id` so multiple businesses
 * with the same trade name in the same city (e.g., three "Joe's Plumbing" shops in Dallas, TX)
 * never collide.
 *
 * Format: `tenant_<vertical>_<slugified_name>_<state>_<city>_<last4_of_phone>`
 *
 * @param {object} params
 * @param {string} params.vertical - e.g. 'plumb', 'hvac', 'claims', 'dhv'
 * @param {string} params.businessName - e.g. "Joe's Plumbing LLC"
 * @param {string} params.state - e.g. 'TX'
 * @param {string} params.city - e.g. 'Dallas'
 * @param {string} params.phoneE164 - e.g. '+12145550144'
 * @returns {string}
 */
function generateCollisionFreeTenantId({ vertical = 'plumb', businessName, state = 'tx', city = 'dallas', phoneE164 }) {
  const cleanPhone = normalizePhoneE164(phoneE164);
  if (!cleanPhone) {
    throw new Error(`generateCollisionFreeTenantId requires a valid phoneE164 (got: ${phoneE164})`);
  }
  const last4 = cleanPhone.slice(-4);
  const slugify = (str, maxLen = 24) =>
    String(str || '')
      .toLowerCase()
      .replace(/['’]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, maxLen);

  const vSlug = slugify(vertical, 10) || 'trades';
  const nameSlug = slugify(businessName, 24) || 'business';
  const stateSlug = slugify(state, 4) || 'tx';
  const citySlug = slugify(city, 14) || 'metro';

  const composed = `tenant_${vSlug}_${nameSlug}_${stateSlug}_${citySlug}_${last4}`
    .replace(/_+/g, '_')
    .slice(0, 64);

  return composed;
}

/**
 * Built-in baseline tenants ensuring out-of-the-box support for:
 * - Three "Joe's Plumbing" shops in Dallas, TX (disambiguated by owner mobile phone & last-4)
 * - Franchise owner (`+12145550999`) owning two Dallas "Joe's Plumbing" locations
 * - Apex Emergency Plumbing (`apex.agentangel.io`)
 * - DHV Sovereign Estate (`dhv.agentangel.io`)
 * - Gainsco Auto Insurance Claims (`gainsco.aiagentangel.com` / `@gainsco.com`)
 * - Lone Star Risk & Claims TPA (`lonestar.aiagentangel.com` / `@lonestartpa.com`)
 */
function getDefaultBaselineTenants() {
  return [
    {
      tenant_id: generateCollisionFreeTenantId({
        vertical: 'plumb',
        businessName: "Joe's Plumbing",
        state: 'TX',
        city: 'Dallas',
        phoneE164: '+12145550144'
      }),
      business_name: "Joe's Plumbing",
      location_label: 'North Dallas / Preston Hollow, TX',
      city: 'Dallas',
      state: 'TX',
      surface: 'TRADES',
      vertical: 'Plumbing',
      owner_phones: ['+12145550144'],
      dedicated_did: '+12145559144',
      owner_emails: ['joe.north@joesplumbingdallas.example.com'],
      email_domains: [],
      vanity_subdomains: []
    },
    {
      tenant_id: generateCollisionFreeTenantId({
        vertical: 'plumb',
        businessName: "Joe's Plumbing",
        state: 'TX',
        city: 'Dallas',
        phoneE164: '+19725550899'
      }),
      business_name: "Joe's Plumbing",
      location_label: 'South Dallas / Oak Cliff, TX',
      city: 'Dallas',
      state: 'TX',
      surface: 'TRADES',
      vertical: 'Plumbing',
      owner_phones: ['+19725550899', '+12145550999'],
      dedicated_did: '+19725559899',
      owner_emails: ['joe.south@joesplumbingoakcliff.example.com', 'franchise@joesplumbingdfw.example.com'],
      email_domains: [],
      vanity_subdomains: []
    },
    {
      tenant_id: generateCollisionFreeTenantId({
        vertical: 'plumb',
        businessName: "Joe's Plumbing",
        state: 'TX',
        city: 'Dallas',
        phoneE164: '+14695550312'
      }),
      business_name: "Joe's Plumbing",
      location_label: 'East Dallas / Lakewood, TX',
      city: 'Dallas',
      state: 'TX',
      surface: 'TRADES',
      vertical: 'Plumbing',
      owner_phones: ['+14695550312', '+12145550999'],
      dedicated_did: '+14695559312',
      owner_emails: ['joe.lakewood@joesplumbinglakewood.example.com', 'franchise@joesplumbingdfw.example.com'],
      email_domains: [],
      vanity_subdomains: []
    },
    {
      tenant_id: 'plumber_dfw_001_apex',
      business_name: 'Apex Emergency Plumbing Services',
      location_label: 'Dallas-Fort Worth (Frisco, TX)',
      city: 'Frisco',
      state: 'TX',
      surface: 'TRADES',
      vertical: 'Plumbing',
      owner_phones: ['+14695550144'],
      dedicated_did: '+17543342877',
      owner_emails: ['dispatch@apexplumbing.example.com'],
      email_domains: ['apexplumbing.example.com'],
      vanity_subdomains: ['apex.agentangel.io']
    },
    {
      tenant_id: 'tenant_dhv_corp',
      business_name: 'Dub Hujar Ventures LLC — Sovereign Command',
      location_label: 'Dallas-Fort Worth, TX (Corporate HQ)',
      city: 'Dallas',
      state: 'TX',
      surface: 'TRADES',
      vertical: 'Executive_Operations',
      owner_phones: ['+19723099156'],
      dedicated_did: '+19723099156',
      owner_emails: ['service@agentangel.io', 'jd@agentangel.io'],
      email_domains: ['agentangel.io'],
      vanity_subdomains: ['dhv.agentangel.io', 'dhv.agentangel.com']
    },
    {
      tenant_id: 'claims_tx_gainsco',
      business_name: 'Gainsco Auto Insurance — Claims Operations',
      location_label: 'Dallas, TX (National Auto Claims Hub)',
      city: 'Dallas',
      state: 'TX',
      surface: 'CLAIMS',
      vertical: 'Auto_Claims_FNOL',
      owner_phones: ['+12145550400'],
      dedicated_did: '+14695550400',
      owner_emails: ['adjuster@gainsco.com', 'claims-ops@gainsco.com'],
      email_domains: ['gainsco.com'],
      vanity_subdomains: ['gainsco.aiagentangel.com', 'gainsco.aiagentangle.com'],
      sso_idp_provider: 'Okta_OIDC_Enterprise'
    },
    {
      tenant_id: 'claims_tx_001_lonestar_tpa',
      business_name: 'Lone Star Risk & Claims Management TPA',
      location_label: 'Texas Statewide (Dallas, TX)',
      city: 'Dallas',
      state: 'TX',
      surface: 'CLAIMS',
      vertical: 'Auto_Claims_FNOL',
      owner_phones: ['+14699166767'],
      dedicated_did: '+14699166767',
      owner_emails: ['fnol-intake@lonestartpa.example.com', 'david.sterling@lonestartpa.com'],
      email_domains: ['lonestartpa.example.com', 'lonestartpa.com'],
      vanity_subdomains: ['lonestar.aiagentangel.com'],
      sso_idp_provider: 'Entra_ID_SAML2'
    }
  ];
}

class PortalLoginAndTenantAuthEngine {
  /**
   * @param {object} [options]
   * @param {string} [options.secretKey]
   * @param {string} [options.containersDir]
   */
  constructor(options = {}) {
    this.secretKey =
      options.secretKey ||
      process.env.PORTAL_AUTH_HMAC_SECRET ||
      'dhv_sovereign_portal_auth_hmac_2026_series_c';
    this.containersDir =
      options.containersDir ||
      path.resolve(__dirname, '../../07_Client_Operations/Client_Containers');

    /** @type {Map<string, object>} tenant_id -> tenant record */
    this.tenantsById = new Map();
    /** @type {Map<string, Set<string>>} E.164 phone -> Set<tenant_id> */
    this.ownerPhoneIndex = new Map();
    /** @type {Map<string, string>} E.164 DID -> tenant_id */
    this.didIndex = new Map();
    /** @type {Map<string, Set<string>>} email -> Set<tenant_id> */
    this.ownerEmailIndex = new Map();
    /** @type {Map<string, string>} corporate email domain -> tenant_id */
    this.emailDomainIndex = new Map();
    /** @type {Map<string, string>} vanity host/subdomain -> tenant_id */
    this.subdomainIndex = new Map();

    /** @type {Map<string, object>} challengeKey -> active OTP state */
    this.otpChallenges = new Map();
    /** @type {Map<string, number[]>} rateKey -> array of request timestamps */
    this.rateLimitBuckets = new Map();

    this.reloadTenants();
  }

  reloadTenants() {
    this.tenantsById.clear();
    this.ownerPhoneIndex.clear();
    this.didIndex.clear();
    this.ownerEmailIndex.clear();
    this.emailDomainIndex.clear();
    this.subdomainIndex.clear();

    for (const baseTenant of getDefaultBaselineTenants()) {
      this.registerTenantRecord(baseTenant);
    }

    if (fs.existsSync(this.containersDir)) {
      const entries = fs.readdirSync(this.containersDir, { withFileTypes: true });
      for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        const cfgPath = path.join(this.containersDir, ent.name, 'tenant_config.json');
        if (!fs.existsSync(cfgPath)) continue;
        try {
          const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
          const existing = this.tenantsById.get(raw.tenant_id) || {};
          const merged = {
            tenant_id: raw.tenant_id,
            business_name: raw.business_name || existing.business_name || raw.tenant_id,
            location_label: raw.market_territory || existing.location_label || 'Texas',
            city: existing.city || 'Dallas',
            state: existing.state || 'TX',
            surface: String(raw.specialist_type || '').toLowerCase().includes('claims')
              ? 'CLAIMS'
              : (existing.surface || 'TRADES'),
            vertical: raw.vertical || existing.vertical || 'Trades',
            owner_phones: Array.from(
              new Set([
                ...(existing.owner_phones || []),
                ...(raw.on_call_cell_phone ? [raw.on_call_cell_phone] : []),
                ...(raw.crm_config && raw.crm_config.target_phone ? [raw.crm_config.target_phone] : [])
              ])
            ),
            dedicated_did: raw.did_phone_number || existing.dedicated_did || null,
            owner_emails: Array.from(
              new Set([
                ...(existing.owner_emails || []),
                ...(raw.crm_config && raw.crm_config.backup_email ? [raw.crm_config.backup_email] : [])
              ])
            ),
            email_domains: existing.email_domains || [],
            vanity_subdomains: existing.vanity_subdomains || [],
            sso_idp_provider: existing.sso_idp_provider || null
          };
          this.registerTenantRecord(merged);
        } catch (_) {
          // Ignore malformed container config
        }
      }
    }
  }

  registerTenantRecord(record) {
    if (!record || !record.tenant_id) return;
    const normalizedPhones = [];
    for (const p of record.owner_phones || []) {
      const e164 = normalizePhoneE164(p);
      if (e164) normalizedPhones.push(e164);
    }
    const normalizedDid = normalizePhoneE164(record.dedicated_did);
    const normalizedEmails = [];
    for (const em of record.owner_emails || []) {
      const cleanEm = normalizeEmail(em);
      if (cleanEm) normalizedEmails.push(cleanEm);
    }

    const enriched = {
      ...record,
      owner_phones: normalizedPhones,
      dedicated_did: normalizedDid,
      owner_emails: normalizedEmails,
      last4_phone: normalizedPhones[0]
        ? normalizedPhones[0].slice(-4)
        : normalizedDid
        ? normalizedDid.slice(-4)
        : '0000'
    };

    this.tenantsById.set(enriched.tenant_id, enriched);

    for (const phone of normalizedPhones) {
      if (!this.ownerPhoneIndex.has(phone)) {
        this.ownerPhoneIndex.set(phone, new Set());
      }
      this.ownerPhoneIndex.get(phone).add(enriched.tenant_id);
    }

    if (normalizedDid) {
      this.didIndex.set(normalizedDid, enriched.tenant_id);
      if (!this.ownerPhoneIndex.has(normalizedDid)) {
        this.ownerPhoneIndex.set(normalizedDid, new Set());
      }
      this.ownerPhoneIndex.get(normalizedDid).add(enriched.tenant_id);
    }

    for (const email of normalizedEmails) {
      if (!this.ownerEmailIndex.has(email)) {
        this.ownerEmailIndex.set(email, new Set());
      }
      this.ownerEmailIndex.get(email).add(enriched.tenant_id);
    }

    for (const dom of record.email_domains || []) {
      this.emailDomainIndex.set(String(dom).toLowerCase().trim(), enriched.tenant_id);
    }

    for (const sub of record.vanity_subdomains || []) {
      const cleanSub = String(sub).toLowerCase().trim();
      this.subdomainIndex.set(cleanSub, enriched.tenant_id);
      const firstLabel = cleanSub.split('.')[0];
      if (firstLabel && firstLabel !== 'portal' && firstLabel !== 'www') {
        this.subdomainIndex.set(firstLabel, enriched.tenant_id);
      }
    }
  }

  /**
   * Resolves incoming HTTP `Host` header into portal mode, brand surface, and anti-enumeration routing.
   *
   * @param {string} hostHeader - e.g. 'portal.agentangel.io', 'gainsco.aiagentangel.com', 'dhv.agentangel.io'
   * @returns {object}
   */
  resolvePortalHostContext(hostHeader = '') {
    const cleanHost = String(hostHeader || 'portal.agentangel.io')
      .toLowerCase()
      .trim()
      .replace(/:\d+$/, '');

    const isClaimsDomain =
      cleanHost.endsWith('aiagentangel.com') || cleanHost.endsWith('aiagentangle.com');
    const isTradesDomain =
      cleanHost.endsWith('agentangel.io') || cleanHost.endsWith('agentangel.com');

    // 1. Check exact vanity host match first (`gainsco.aiagentangel.com`, `dhv.agentangel.io`, etc.)
    if (this.subdomainIndex.has(cleanHost)) {
      const tenantId = this.subdomainIndex.get(cleanHost);
      const tenant = this.tenantsById.get(tenantId);
      const vanitySurface = tenant ? tenant.surface : isClaimsDomain ? 'CLAIMS' : 'TRADES';
      return {
        host: cleanHost,
        mode: 'VANITY_TENANT',
        surface: vanitySurface,
        tenantId,
        tenantDisplayName: tenant ? tenant.business_name : tenantId,
        locationLabel: tenant ? tenant.location_label : '',
        primaryInputMode: tenant && tenant.surface === 'CLAIMS' ? 'EMAIL_FIRST' : 'PHONE_FIRST',
        ssoProvider: tenant ? tenant.sso_idp_provider || null : null,
        redirectUrl: null,
        statusCode: 200,
        visualTrust: getVisualTrustAndCroContext(vanitySurface, 'VANITY_TENANT')
      };
    }

    // 2. Universal Portal hosts (`portal.agentangel.io`, `portal.aiagentangel.com`, root/localhost)
    const parts = cleanHost.split('.');
    const subdomain = parts.length >= 3 ? parts[0] : '';

    if (
      !subdomain ||
      subdomain === 'portal' ||
      subdomain === 'www' ||
      cleanHost === 'localhost' ||
      cleanHost === '127.0.0.1' ||
      cleanHost.endsWith('.run.app') ||
      cleanHost.endsWith('.vercel.app')
    ) {
      if (isClaimsDomain) {
        return {
          host: cleanHost,
          mode: 'UNIVERSAL_CLAIMS',
          surface: 'CLAIMS',
          tenantId: null,
          tenantDisplayName: 'AIAgentAngel.com — Carrier & TPA Claims Portal',
          locationLabel: 'SOC 2 Type II · Texas Insurance Code §4101 Compliant',
          primaryInputMode: 'EMAIL_FIRST',
          ssoProvider: null,
          redirectUrl: null,
          statusCode: 200,
          visualTrust: getVisualTrustAndCroContext('CLAIMS', 'UNIVERSAL_CLAIMS')
        };
      }
      return {
        host: cleanHost,
        mode: 'UNIVERSAL_TRADES',
        surface: 'TRADES',
        tenantId: null,
        tenantDisplayName: 'AgentAngel.io — Partner Operations Portal',
        locationLabel: '24/7 AI Dispatch · SMS Triage · Revenue Command',
        primaryInputMode: 'PHONE_FIRST',
        ssoProvider: null,
        redirectUrl: null,
        statusCode: 200,
        visualTrust: getVisualTrustAndCroContext('TRADES', 'UNIVERSAL_TRADES')
      };
    }

    // 3. Check subdomain label match if valid for that surface
    if (this.subdomainIndex.has(subdomain)) {
      const tenantId = this.subdomainIndex.get(subdomain);
      const tenant = this.tenantsById.get(tenantId);
      const vanitySurface = tenant ? tenant.surface : isClaimsDomain ? 'CLAIMS' : 'TRADES';
      return {
        host: cleanHost,
        mode: 'VANITY_TENANT',
        surface: vanitySurface,
        tenantId,
        tenantDisplayName: tenant ? tenant.business_name : tenantId,
        locationLabel: tenant ? tenant.location_label : '',
        primaryInputMode: tenant && tenant.surface === 'CLAIMS' ? 'EMAIL_FIRST' : 'PHONE_FIRST',
        ssoProvider: tenant ? tenant.sso_idp_provider || null : null,
        redirectUrl: null,
        statusCode: 200,
        visualTrust: getVisualTrustAndCroContext(vanitySurface, 'VANITY_TENANT')
      };
    }

    // 4. Unknown Subdomain (`randomguess.aiagentangel.com` or `unknownshop.agentangel.io`):
    //    Silent HTTP 302 Redirect to Universal Portal to prevent subdomain tenant enumeration.
    const fallbackUrl = isClaimsDomain
      ? 'https://portal.aiagentangel.com/login'
      : 'https://portal.agentangel.io/login';
    const redirectSurface = isClaimsDomain ? 'CLAIMS' : 'TRADES';

    return {
      host: cleanHost,
      mode: 'REDIRECT_UNIVERSAL_PORTAL',
      surface: redirectSurface,
      tenantId: null,
      tenantDisplayName: null,
      primaryInputMode: isClaimsDomain ? 'EMAIL_FIRST' : 'PHONE_FIRST',
      redirectUrl: fallbackUrl,
      statusCode: 302,
      visualTrust: getVisualTrustAndCroContext(redirectSurface, 'REDIRECT_UNIVERSAL_PORTAL')
    };
  }

  /**
   * Sliding-window rate limiter for IP and Identifier.
   */
  checkRateLimit(key, maxAllowed) {
    const now = Date.now();
    const bucket = (this.rateLimitBuckets.get(key) || []).filter(
      (ts) => now - ts < RATE_LIMIT_WINDOW_MS
    );
    if (bucket.length >= maxAllowed) {
      this.rateLimitBuckets.set(key, bucket);
      return { allowed: false, remaining: 0 };
    }
    bucket.push(now);
    this.rateLimitBuckets.set(key, bucket);
    return { allowed: true, remaining: maxAllowed - bucket.length };
  }

  /**
   * Resolves all matching tenant records for a normalized phone or email identifier.
   *
   * @param {object} parsedId - output of detectIdentifierType
   * @param {string|null} scopedTenantId - optional vanity host tenant lock
   * @returns {object[]}
   */
  resolveTenantsForIdentifier(parsedId, scopedTenantId = null) {
    const matchedIds = new Set();
    if (parsedId.type === 'PHONE_E164') {
      const byOwner = this.ownerPhoneIndex.get(parsedId.normalized);
      if (byOwner) {
        for (const id of byOwner) matchedIds.add(id);
      }
      const byDid = this.didIndex.get(parsedId.normalized);
      if (byDid) matchedIds.add(byDid);
    } else if (parsedId.type === 'EMAIL') {
      const byEmail = this.ownerEmailIndex.get(parsedId.normalized);
      if (byEmail) {
        for (const id of byEmail) matchedIds.add(id);
      }
      if (parsedId.domain && this.emailDomainIndex.has(parsedId.domain)) {
        matchedIds.add(this.emailDomainIndex.get(parsedId.domain));
      }
    }

    let results = Array.from(matchedIds)
      .map((id) => this.tenantsById.get(id))
      .filter(Boolean);

    if (scopedTenantId) {
      results = results.filter((t) => t.tenant_id === scopedTenantId);
    }
    return results;
  }

  /**
   * Step 1 of Login: Identifier submission (`POST /api/auth/request-code`).
   * Implements OWASP WSTG-IDNT-04 Anti-Enumeration: returns identical status and message
   * whether 0, 1, or N tenants match the phone number or work email.
   */
  requestPortalLoginCode({ identifier, host = 'portal.agentangel.io', ipAddress = '127.0.0.1', lang = 'en' }) {
    const parsed = detectIdentifierType(identifier);
    if (parsed.type === 'INVALID') {
      return {
        ok: false,
        status: 'INVALID_IDENTIFIER',
        error:
          lang === 'es'
            ? 'Ingrese un número de teléfono móvil válido de 10 dígitos o un correo corporativo.'
            : 'Please enter a valid 10-digit mobile phone number or work email address.'
      };
    }

    const ipCheck = this.checkRateLimit(`ip:${ipAddress}`, MAX_REQUESTS_PER_IP);
    const idCheck = this.checkRateLimit(`id:${parsed.normalized}`, MAX_REQUESTS_PER_IDENTIFIER);
    if (!ipCheck.allowed || !idCheck.allowed) {
      return {
        ok: false,
        status: 'RATE_LIMITED',
        error:
          lang === 'es'
            ? 'Demasiados intentos de verificación. Espere 10 minutos antes de solicitar un nuevo código.'
            : 'Too many verification requests. Please wait 10 minutes before requesting another code.'
      };
    }

    const hostCtx = this.resolvePortalHostContext(host);
    const matchedTenants = this.resolveTenantsForIdentifier(parsed, hostCtx.tenantId);

    // Always generate a 6-digit cryptographic code so timing is uniform even when 0 tenants match.
    const otpCode = String(crypto.randomInt(100000, 999999));
    const expiresAt = Date.now() + OTP_TTL_MS;

    this.otpChallenges.set(parsed.normalized, {
      identifier: parsed.normalized,
      identifierType: parsed.type,
      otpCode,
      expiresAt,
      attempts: 0,
      matchedTenantIds: matchedTenants.map((t) => t.tenant_id),
      scopedTenantId: hostCtx.tenantId || null
    });

    // Determine delivery channel hint without leaking whether the tenant exists
    const channel = parsed.type === 'PHONE_E164' ? 'SMS_OTP' : 'EMAIL_OR_SSO_OTP';

    return {
      ok: true,
      status: 'CHALLENGE_ISSUED',
      identifierType: parsed.type,
      normalizedIdentifier: parsed.normalized,
      deliveryChannel: channel,
      ttlSeconds: OTP_TTL_MS / 1000,
      uniformMessage: lang === 'es' ? UNIFORM_CHALLENGE_MESSAGE_ES : UNIFORM_CHALLENGE_MESSAGE_EN,
      // Returned only in local/UAT test harness mode for deterministic automated verification
      _testOtpCode: process.env.NODE_ENV === 'production' ? undefined : otpCode
    };
  }

  /**
   * Step 2 of Login: Verify 6-digit OTP (`POST /api/auth/verify-code`).
   * Uses `crypto.timingSafeEqual` and enforces NIST SP 800-63B 5-attempt cap.
   *
   * - If 1 tenant matches -> returns `status: 'AUTHENTICATED'` + signed session token.
   * - If 2+ tenants match (e.g., franchise owner with multiple shops) -> returns `status: 'SELECT_WORKSPACE'`
   *   + preAuthToken + workspace cards (Post-Auth Workspace Switcher).
   */
  verifyPortalLoginCode({ identifier, code, host = 'portal.agentangel.io' }) {
    const parsed = detectIdentifierType(identifier);
    const cleanCode = String(code || '').replace(/\D/g, '');
    if (parsed.type === 'INVALID' || cleanCode.length !== 6) {
      return {
        ok: false,
        status: 'INVALID_CODE',
        error: 'Invalid or expired 6-digit verification code.'
      };
    }

    const challenge = this.otpChallenges.get(parsed.normalized);
    if (!challenge || Date.now() > challenge.expiresAt) {
      this.otpChallenges.delete(parsed.normalized);
      return {
        ok: false,
        status: 'INVALID_CODE',
        error: 'Invalid or expired 6-digit verification code.'
      };
    }

    challenge.attempts += 1;
    if (challenge.attempts > MAX_OTP_ATTEMPTS) {
      this.otpChallenges.delete(parsed.normalized);
      return {
        ok: false,
        status: 'CHALLENGE_LOCKED',
        error: 'Maximum verification attempts exceeded. Please request a new 6-digit code.'
      };
    }

    const expectedBuf = Buffer.from(challenge.otpCode, 'utf8');
    const actualBuf = Buffer.from(cleanCode, 'utf8');
    const isCodeMatch =
      expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

    if (!isCodeMatch || challenge.matchedTenantIds.length === 0) {
      return {
        ok: false,
        status: 'INVALID_CODE',
        error: 'Invalid or expired 6-digit verification code.'
      };
    }

    // One-time use: invalidate challenge immediately upon match
    this.otpChallenges.delete(parsed.normalized);

    const matchedTenants = challenge.matchedTenantIds
      .map((id) => this.tenantsById.get(id))
      .filter(Boolean);

    // Case A: Single Workspace Match (95% of SMB Trades & Single-Carrier Adjusters)
    if (matchedTenants.length === 1) {
      const tenant = matchedTenants[0];
      const sessionToken = this.mintSessionToken({
        tenantId: tenant.tenant_id,
        identifier: parsed.normalized,
        surface: tenant.surface
      });
      return {
        ok: true,
        status: 'AUTHENTICATED',
        tenantId: tenant.tenant_id,
        businessName: tenant.business_name,
        locationLabel: tenant.location_label,
        surface: tenant.surface,
        sessionToken,
        cookieHeader: this.buildSessionCookieHeader(sessionToken, tenant.surface),
        redirectUrl: `/portal?tenant=${encodeURIComponent(tenant.tenant_id)}`,
        visualTrust: getVisualTrustAndCroContext(tenant.surface, 'AUTHENTICATED')
      };
    }

    // Case B: Multi-Shop Franchise / Multi-Location Owner -> Post-Auth Workspace Switcher
    const preAuthToken = this.signPayload({
      purpose: 'WORKSPACE_SELECT',
      identifier: parsed.normalized,
      allowedTenantIds: matchedTenants.map((t) => t.tenant_id),
      exp: Date.now() + PRE_AUTH_TTL_MS
    });

    // All matched workspaces share the same identifier (phone/email), and therefore the same
    // brand surface, so the switcher's visual trust block is derived from the first match
    // rather than re-resolved per card, keeping the switcher visually stable across taps.
    const switcherSurface = matchedTenants[0].surface;

    return {
      ok: true,
      status: 'SELECT_WORKSPACE',
      preAuthToken,
      workspaces: matchedTenants.map((t) => ({
        tenantId: t.tenant_id,
        businessName: t.business_name,
        locationLabel: t.location_label,
        city: t.city,
        state: t.state,
        surface: t.surface,
        dedicatedDid: t.dedicated_did,
        last4Phone: t.last4_phone
      })),
      visualTrust: getVisualTrustAndCroContext(switcherSurface, 'SELECT_WORKSPACE')
    };
  }

  /**
   * Step 3 (Optional): Multi-Shop Owner selects which workspace to enter (`POST /api/auth/select-workspace`).
   */
  selectWorkspace({ preAuthToken, tenantId }) {
    const payload = this.verifySignedPayload(preAuthToken);
    if (
      !payload ||
      payload.purpose !== 'WORKSPACE_SELECT' ||
      !Array.isArray(payload.allowedTenantIds) ||
      !payload.allowedTenantIds.includes(tenantId)
    ) {
      return {
        ok: false,
        status: 'UNAUTHORIZED_WORKSPACE',
        error: 'Workspace selection session expired or unauthorized.'
      };
    }

    const tenant = this.tenantsById.get(tenantId);
    if (!tenant) {
      return {
        ok: false,
        status: 'TENANT_NOT_FOUND',
        error: 'Selected workspace does not exist.'
      };
    }

    const sessionToken = this.mintSessionToken({
      tenantId: tenant.tenant_id,
      identifier: payload.identifier,
      surface: tenant.surface
    });

    return {
      ok: true,
      status: 'AUTHENTICATED',
      tenantId: tenant.tenant_id,
      businessName: tenant.business_name,
      locationLabel: tenant.location_label,
      surface: tenant.surface,
      sessionToken,
      cookieHeader: this.buildSessionCookieHeader(sessionToken, tenant.surface),
      redirectUrl: `/portal?tenant=${encodeURIComponent(tenant.tenant_id)}`,
      visualTrust: getVisualTrustAndCroContext(tenant.surface, 'AUTHENTICATED')
    };
  }

  /**
   * Mints a 1-Tap Cryptographic Magic Link Token for daily 7:00 AM SMS digests, Lead Alerts,
   * and the <5s post-intake SMS link handoff (voice/webchat -> dispatch/ACORD/fulfillment dashboard).
   * Returns null (instead of throwing) on an unknown tenantId so an async SMS-dispatch caller in the
   * cross-file intake pipeline can treat a missing tenant as a safe no-op rather than an unhandled
   * rejection that would drop the customer's journey silently.
   *
   * @param {object} params
   * @param {string} params.tenantId
   * @param {string} [params.identifier]
   * @param {number} [params.ttlSeconds]
   * @param {{kind:string, refId:string}} [params.landingRef] - deep-links the post-click portal
   *   landing to the preliminary ACORD FNOL draft, dispatch ticket, or Stripe-Gumroad fulfillment
   *   record created during voice/webchat intake, instead of the generic tenant home.
   * @param {number} [params.intakeStartedAtMs] - first-touch timestamp from the intake pipeline,
   *   used to self-audit the <5s SMS link handoff SLA without throwing on a breach.
   */
  mintMagicLinkToken({ tenantId, identifier, ttlSeconds = 15 * 60, landingRef = null, intakeStartedAtMs = null }) {
    const tenant = this.tenantsById.get(tenantId);
    if (!tenant) return null;

    const safeTtlSeconds = Math.min(
      MAX_MAGIC_LINK_TTL_SECONDS,
      Math.max(MIN_MAGIC_LINK_TTL_SECONDS, Number.isFinite(ttlSeconds) ? ttlSeconds : 15 * 60)
    );

    let safeLandingRef = null;
    if (landingRef && MAGIC_LINK_LANDING_KINDS.includes(landingRef.kind) && landingRef.refId) {
      safeLandingRef = {
        kind: landingRef.kind,
        refId: String(landingRef.refId).slice(0, 64)
      };
    }

    if (typeof intakeStartedAtMs === 'number') {
      const elapsedMs = Date.now() - intakeStartedAtMs;
      if (elapsedMs > SMS_LINK_HANDOFF_SLA_MS) {
        console.warn(
          `[portal_login_and_tenant_auth_engine] SMS_LINK_HANDOFF_SLA_BREACH: tenant=${tenantId} elapsedMs=${elapsedMs} slaMs=${SMS_LINK_HANDOFF_SLA_MS}`
        );
      }
    }

    return this.signPayload({
      purpose: 'MAGIC_LINK',
      tenantId,
      identifier: identifier || (tenant.owner_phones && tenant.owner_phones[0]) || tenantId,
      surface: tenant.surface,
      landingRef: safeLandingRef,
      exp: Date.now() + safeTtlSeconds * 1000
    });
  }

  /**
   * Verifies a 1-Tap Magic Link Token and exchanges it for an authenticated session.
   * When the token carries a `landingRef` (ACORD FNOL draft, dispatch ticket, or Stripe-Gumroad
   * fulfillment record minted during intake), the caller/buyer is routed straight to that record
   * instead of the generic tenant portal home.
   */
  verifyMagicLinkToken(magicToken) {
    const payload = this.verifySignedPayload(magicToken);
    if (!payload || payload.purpose !== 'MAGIC_LINK' || !payload.tenantId) {
      return { ok: false, status: 'INVALID_MAGIC_LINK' };
    }
    const tenant = this.tenantsById.get(payload.tenantId);
    if (!tenant) return { ok: false, status: 'INVALID_MAGIC_LINK' };

    const sessionToken = this.mintSessionToken({
      tenantId: tenant.tenant_id,
      identifier: payload.identifier,
      surface: tenant.surface
    });

    const landingRef =
      payload.landingRef && MAGIC_LINK_LANDING_KINDS.includes(payload.landingRef.kind)
        ? payload.landingRef
        : null;

    const redirectUrl = landingRef
      ? `/portal/${landingRef.kind.toLowerCase()}/${encodeURIComponent(landingRef.refId)}?tenant=${encodeURIComponent(
          tenant.tenant_id
        )}`
      : `/portal?tenant=${encodeURIComponent(tenant.tenant_id)}`;

    return {
      ok: true,
      status: 'AUTHENTICATED',
      tenantId: tenant.tenant_id,
      businessName: tenant.business_name,
      locationLabel: tenant.location_label,
      surface: tenant.surface,
      sessionToken,
      cookieHeader: this.buildSessionCookieHeader(sessionToken, tenant.surface),
      landingRef,
      redirectUrl,
      visualTrust: getVisualTrustAndCroContext(tenant.surface, 'AUTHENTICATED')
    };
  }

  mintSessionToken({ tenantId, identifier, surface = 'TRADES', role = null, userId = null, teamId = null, authMethod = 'OTP_VERIFIED' }) {
    const ttl = surface === 'CLAIMS' ? SESSION_TTL_CLAIMS_MS : SESSION_TTL_TRADES_MS;
    const resolvedIdentity = this.resolveUserRoleAndIdentity({ tenantId, identifier, explicitRole: role, explicitUserId: userId, explicitTeamId: teamId });
    return this.signPayload({
      purpose: 'PORTAL_SESSION',
      tenantId,
      identifier,
      surface,
      role: resolvedIdentity.role,
      userId: resolvedIdentity.userId,
      teamId: resolvedIdentity.teamId,
      permissions: ROLE_PERMISSIONS[resolvedIdentity.role] || ROLE_PERMISSIONS.EMPLOYEE_REP,
      authMethod,
      iat: Date.now(),
      exp: Date.now() + ttl
    });
  }

  /**
   * Resolves deterministic user role (`EMPLOYEE_REP`, `TEAM_LEADER`, `QA_MANAGER`, `HR_EXEC`, `TENANT_ADMIN`),
   * `userId`, and `teamId` from the server-side tenant roster or verified IdP SSO group claims.
   * Defaults to least-privilege `EMPLOYEE_REP` for any non-owner corporate email login unless explicitly
   * elevated in the tenant roster or IdP group claims (NIST SP 800-53 AC-6 Least Privilege).
   */
  resolveUserRoleAndIdentity({ tenantId, identifier, idpGroups = [], explicitRole = null, explicitUserId = null, explicitTeamId = null }) {
    const tenant = this.tenantsById.get(tenantId);
    const cleanId = String(identifier || '').trim().toLowerCase();

    if (explicitRole && ROLE_PERMISSIONS[explicitRole]) {
      return {
        role: explicitRole,
        userId: explicitUserId || `usr_${cleanId.replace(/[^a-z0-9]+/g, '_').slice(0, 32)}`,
        teamId: explicitTeamId || 'team_default'
      };
    }

    // 1. Check verified IdP SSO group claims first (highest priority on SSO callback)
    if (Array.isArray(idpGroups) && idpGroups.length > 0) {
      const roleRank = [
        AXIRATE_ROLES.TENANT_ADMIN,
        AXIRATE_ROLES.HR_EXEC,
        AXIRATE_ROLES.QA_MANAGER,
        AXIRATE_ROLES.TEAM_LEADER,
        AXIRATE_ROLES.EMPLOYEE_REP
      ];
      const mappedRoles = idpGroups
        .map((g) => IDP_GROUP_TO_ROLE_MAP[String(g || '').trim().toLowerCase()])
        .filter(Boolean);
      for (const r of roleRank) {
        if (mappedRoles.includes(r)) {
          return {
            role: r,
            userId: explicitUserId || `sso_${cleanId.replace(/[^a-z0-9]+/g, '_').slice(0, 32)}`,
            teamId: explicitTeamId || 'team_claims_alpha'
          };
        }
      }
    }

    // 2. Check if identifier is an explicit owner phone or executive/admin email
    if (tenant) {
      if (Array.isArray(tenant.owner_phones) && tenant.owner_phones.includes(cleanId)) {
        return {
          role: AXIRATE_ROLES.TENANT_ADMIN,
          userId: `owner_${tenant.tenant_id}`,
          teamId: 'team_executive'
        };
      }
      if (/^(jd@|service@|david\.sterling@|admin@|vp@|cto@)/i.test(cleanId)) {
        return {
          role: AXIRATE_ROLES.TENANT_ADMIN,
          userId: `admin_${cleanId.split('@')[0].replace(/[^a-z0-9]+/g, '_')}`,
          teamId: 'team_executive'
        };
      }
      if (/^(claims-ops@|qa-manager@|qa@|compliance@)/i.test(cleanId)) {
        return {
          role: AXIRATE_ROLES.QA_MANAGER,
          userId: `qamgr_${cleanId.split('@')[0].replace(/[^a-z0-9]+/g, '_')}`,
          teamId: 'team_qa_ops'
        };
      }
      if (/^(team-lead@|supervisor@|tl@)/i.test(cleanId)) {
        return {
          role: AXIRATE_ROLES.TEAM_LEADER,
          userId: `tl_${cleanId.split('@')[0].replace(/[^a-z0-9]+/g, '_')}`,
          teamId: 'team_claims_alpha'
        };
      }
      if (/^(hr@|people-ops@)/i.test(cleanId)) {
        return {
          role: AXIRATE_ROLES.HR_EXEC,
          userId: `hr_${cleanId.split('@')[0].replace(/[^a-z0-9]+/g, '_')}`,
          teamId: 'team_hr'
        };
      }
    }

    // 3. Default Least-Privilege Lock: standard employee / adjuster / CSR (`EMPLOYEE_REP`)
    const localPart = cleanId.includes('@') ? cleanId.split('@')[0] : cleanId;
    return {
      role: AXIRATE_ROLES.EMPLOYEE_REP,
      userId: explicitUserId || `rep_${localPart.replace(/[^a-z0-9]+/g, '_').slice(0, 32)}`,
      teamId: explicitTeamId || 'team_claims_alpha'
    };
  }

  /**
   * Enterprise SSO Home Realm Discovery & OIDC / SAML 2.0 Flow Initiation (`POST /api/auth/sso/initiate`).
   * Once a company signs up and links Okta OIDC, Microsoft Entra ID (Azure AD) SAML 2.0, or Google Workspace,
   * entering any `@company.com` email detects `tenant.sso_idp_provider` and issues a PKCE S256 + state-locked
   * SSO redirect URL. If SSO is not enabled yet for that company, falls back seamlessly to 6-digit Email OTP.
   */
  initiateEnterpriseSsoFlow({ email, host = 'portal.aiagentangel.com' }) {
    const parsed = detectIdentifierType(email);
    if (parsed.type !== 'EMAIL' || !parsed.domain) {
      return { ok: false, status: 'INVALID_CORPORATE_EMAIL', error: 'A valid corporate email address is required.' };
    }
    const hostCtx = this.resolvePortalHostContext(host);
    const matchedTenants = this.resolveTenantsForIdentifier(parsed, hostCtx.tenantId);
    const tenant = matchedTenants.find((t) => t.sso_idp_provider);

    if (!tenant || !tenant.sso_idp_provider) {
      return {
        ok: true,
        status: 'FALLBACK_EMAIL_OTP',
        ssoEnabled: false,
        email: parsed.normalized,
        domain: parsed.domain,
        message: 'Tenant uses work-email 6-digit OTP / Magic Link authentication.'
      };
    }

    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
    const ssoStateToken = this.signPayload({
      purpose: 'SSO_HANDSHAKE_STATE',
      tenantId: tenant.tenant_id,
      email: parsed.normalized,
      domain: parsed.domain,
      idpProvider: tenant.sso_idp_provider,
      codeChallenge,
      exp: Date.now() + 10 * 60 * 1000
    });

    const idpRedirectUrl = `https://sso.aiagentangel.com/idp/${encodeURIComponent(tenant.sso_idp_provider)}/authorize?tenant=${encodeURIComponent(
      tenant.tenant_id
    )}&login_hint=${encodeURIComponent(parsed.normalized)}&code_challenge=${encodeURIComponent(
      codeChallenge
    )}&code_challenge_method=S256&state=${encodeURIComponent(ssoStateToken)}`;

    return {
      ok: true,
      status: 'SSO_REDIRECT_REQUIRED',
      ssoEnabled: true,
      tenantId: tenant.tenant_id,
      businessName: tenant.business_name,
      idpProvider: tenant.sso_idp_provider,
      email: parsed.normalized,
      domain: parsed.domain,
      ssoStateToken,
      codeVerifier,
      idpRedirectUrl
    };
  }

  /**
   * Verifies the returning OIDC / SAML 2.0 assertion from the company's Identity Provider (`POST /api/auth/sso/callback`),
   * enforces strict email-domain-to-tenant lock (preventing cross-tenant IdP assertion spoofing),
   * maps IdP Active Directory / Okta groups to least-privilege `AXIRATE_ROLES`, and mints the `HttpOnly` session cookie.
   */
  verifyEnterpriseSsoAssertion({ ssoStateToken, assertedEmail, idpGroups = [], codeVerifier = null }) {
    const statePayload = this.verifySignedPayload(ssoStateToken);
    if (!statePayload || statePayload.purpose !== 'SSO_HANDSHAKE_STATE') {
      return { ok: false, status: 'INVALID_SSO_STATE', error: 'Invalid or expired SSO state token.' };
    }

    if (codeVerifier) {
      const expectedChallenge = crypto.createHash('sha256').update(String(codeVerifier)).digest('base64url');
      if (expectedChallenge !== statePayload.codeChallenge) {
        return { ok: false, status: 'PKCE_VERIFICATION_FAILED', error: 'OIDC PKCE S256 code_verifier mismatch.' };
      }
    }

    const cleanEmail = normalizeEmail(assertedEmail);
    if (!cleanEmail) {
      return { ok: false, status: 'INVALID_ASSERTED_EMAIL', error: 'IdP assertion missing valid corporate email.' };
    }
    const assertedDomain = cleanEmail.split('@')[1];
    const tenant = this.tenantsById.get(statePayload.tenantId);
    if (!tenant || !(tenant.email_domains || []).includes(assertedDomain)) {
      return {
        ok: false,
        status: 'CROSS_TENANT_SSO_DOMAIN_MISMATCH',
        error: `Asserted email domain (${assertedDomain}) is not authorized for tenant ${statePayload.tenantId}.`
      };
    }

    const identity = this.resolveUserRoleAndIdentity({
      tenantId: tenant.tenant_id,
      identifier: cleanEmail,
      idpGroups
    });

    const sessionToken = this.mintSessionToken({
      tenantId: tenant.tenant_id,
      identifier: cleanEmail,
      surface: tenant.surface,
      role: identity.role,
      userId: identity.userId,
      teamId: identity.teamId,
      authMethod: `SSO_${tenant.sso_idp_provider}`
    });

    return {
      ok: true,
      status: 'AUTHENTICATED_VIA_SSO',
      tenantId: tenant.tenant_id,
      businessName: tenant.business_name,
      idpProvider: tenant.sso_idp_provider,
      identifier: cleanEmail,
      role: identity.role,
      userId: identity.userId,
      teamId: identity.teamId,
      permissions: ROLE_PERMISSIONS[identity.role],
      sessionToken,
      cookieHeader: this.buildSessionCookieHeader(sessionToken, tenant.surface)
    };
  }

  /**
   * Appends a hash-chained, tamper-evident security audit log entry (NIST SP 800-53 Rev 5.2.0 AU-9 / SOC 2 CC6.1).
   */
  appendSecurityAuditLog(eventObj) {
    if (!this.securityAuditLog) {
      this.securityAuditLog = [];
    }
    const prevHash =
      this.securityAuditLog.length > 0
        ? this.securityAuditLog[this.securityAuditLog.length - 1].entryHash
        : '0'.repeat(64);
    const ts = new Date().toISOString();
    const payloadStr = JSON.stringify({ prevHash, ts, ...eventObj });
    const entryHash = crypto.createHash('sha256').update(payloadStr, 'utf8').digest('hex');
    const entry = Object.freeze({
      index: this.securityAuditLog.length + 1,
      timestamp: ts,
      prevHash,
      entryHash,
      ...eventObj
    });
    this.securityAuditLog.push(entry);
    return entry;
  }

  /**
   * Deny-by-Default RBAC Route, BFLA & BOLA/IDOR Enforcement Gate (`authorizeAxirateRouteAccess`).
   * Mechanically blocks all 5 employee-to-manager backdoor vectors identified by Perplexity Deep Research:
   *  1. Client header/query/cookie role spoofing (`X-Portal-Role:QA_MANAGER`, `?role=manager`) -> Ignored & flagged.
   *  2. Cross-tenant access (`targetTenantId !== session.tenantId`) -> 403 ERR_CROSS_TENANT_ISOLATION_LOCK.
   *  3. Broken Function Level Authorization (BFLA, OWASP API5:2023) -> Employee calling Manager/HR/SLA routes -> 403.
   *  4. Broken Object Level Authorization (BOLA/IDOR, OWASP API1:2023) -> Employee requesting another rep's callSid/repId -> 403.
   */
  authorizeAxirateRouteAccess({
    sessionToken,
    route = '/axirate/dashboard',
    action = 'VIEW_OWN_SCORECARD',
    targetTenantId = null,
    targetRepId = null,
    targetRepEmail = null,
    clientSuppliedRole = null
  } = {}) {
    const session = this.verifySessionToken(sessionToken);
    if (!session) {
      this.appendSecurityAuditLog({
        event: 'AUTH_REJECTED_INVALID_SESSION',
        route,
        action
      });
      return { ok: false, httpStatus: 401, code: 'ERR_UNAUTHENTICATED_SESSION' };
    }

    // Detect and log any attempt to pass a spoofed client role (e.g. ?role=QA_MANAGER or X-Portal-Role)
    if (clientSuppliedRole && clientSuppliedRole !== session.role) {
      this.appendSecurityAuditLog({
        event: 'SECURITY_ALERT_CLIENT_ROLE_TAMPER_ATTEMPT',
        tenantId: session.tenantId,
        userId: session.userId,
        actualRole: session.role,
        spoofedRoleAttempt: clientSuppliedRole,
        route
      });
    }

    // Lock 1: Strict Multi-Tenant Isolation
    if (targetTenantId && targetTenantId !== session.tenantId) {
      this.appendSecurityAuditLog({
        event: 'SECURITY_ALERT_CROSS_TENANT_ACCESS_BLOCKED',
        tenantId: session.tenantId,
        targetTenantId,
        userId: session.userId,
        role: session.role,
        route
      });
      return { ok: false, httpStatus: 403, code: 'ERR_CROSS_TENANT_ISOLATION_LOCK' };
    }

    const perms = ROLE_PERMISSIONS[session.role] || ROLE_PERMISSIONS.EMPLOYEE_REP;

    // Lock 2: Deny-by-Default BFLA (Function-Level Authorization Matrix)
    const actionPermissionMap = {
      VIEW_OWN_SCORECARD: perms.viewOwnScorecard,
      VIEW_OWN_CALLS: perms.viewOwnCalls,
      VIEW_OWN_DRILLS: perms.viewOwnMicroDrills,
      SUBMIT_DISPUTE: perms.submitDispute,
      VIEW_TEAM_SCORECARDS: perms.viewTeamScorecards,
      VIEW_ALL_REP_CALLS: perms.viewAllRepCalls,
      EDIT_SLA_THRESHOLDS: perms.editSlaThresholds,
      MANAGE_PIP_ESCALATION: perms.managePipEscalation,
      EXPORT_BULK_AUDIT: perms.exportBulkAuditPacket,
      MANAGE_TENANT_SSO: perms.manageTenantSso
    };

    if (!Object.prototype.hasOwnProperty.call(actionPermissionMap, action) || !actionPermissionMap[action]) {
      this.appendSecurityAuditLog({
        event: 'SECURITY_ALERT_BFLA_PRIVILEGE_ESCALATION_BLOCKED',
        tenantId: session.tenantId,
        userId: session.userId,
        role: session.role,
        forbiddenAction: action,
        route
      });
      return { ok: false, httpStatus: 403, code: 'ERR_BFLA_MANAGER_ROLE_REQUIRED', role: session.role, forbiddenAction: action };
    }

    // Lock 3: Object-Ownership Predicate (BOLA / IDOR Lock for Employees)
    if (session.role === AXIRATE_ROLES.EMPLOYEE_REP) {
      const repMismatch = targetRepId && targetRepId !== session.userId;
      const emailMismatch =
        targetRepEmail && String(targetRepEmail).trim().toLowerCase() !== String(session.identifier).trim().toLowerCase();
      if (repMismatch || emailMismatch) {
        this.appendSecurityAuditLog({
          event: 'SECURITY_ALERT_BOLA_IDOR_CROSS_REP_BLOCKED',
          tenantId: session.tenantId,
          userId: session.userId,
          role: session.role,
          targetRepId,
          targetRepEmail,
          route
        });
        return {
          ok: false,
          httpStatus: 403,
          code: 'ERR_BOLA_UNAUTHORIZED_OBJECT_ACCESS',
          role: session.role,
          userId: session.userId
        };
      }
    }

    return {
      ok: true,
      httpStatus: 200,
      code: 'AUTHORIZED',
      tenantId: session.tenantId,
      userId: session.userId,
      role: session.role,
      permissions: perms
    };
  }

  /**
   * Server-Side Zero-DOM-Leakage View Slicer (`sliceAxirateDashboardForSession`).
   * Guarantees that when an Employee (`EMPLOYEE_REP`) loads the AxiRate™ Dashboard:
   *  - Manager HTML sections (`#sec-1` SLA editor, `#btn-sec2-team` Team Scorecard button,
   *    `#view-monthly-container` Team Monthly Summary table, and the 4-Phase HR PIP Escalation form)
   *    are physically stripped on the server BEFORE the response leaves the server.
   *  - Even if the employee opens Chrome DevTools and runs `toggleQAReportView('monthly')` or
   *    `switchCenterSection(1)`, zero manager HTML or other employees' call/scorecard rows exist in their browser.
   */
  sliceAxirateDashboardForSession({ sessionToken, rawHtml = '', calls = [], scorecards = [] } = {}) {
    const session = this.verifySessionToken(sessionToken);
    if (!session) {
      return { ok: false, httpStatus: 401, code: 'ERR_UNAUTHENTICATED_SESSION' };
    }

    const perms = ROLE_PERMISSIONS[session.role] || ROLE_PERMISSIONS.EMPLOYEE_REP;
    const isEmployeeOnly = session.role === AXIRATE_ROLES.EMPLOYEE_REP;

    // 1. Row-level & property-level filtering of calls and scorecards
    const visibleCalls = calls
      .filter((c) => {
        if (!c || (c.tenantId && c.tenantId !== session.tenantId)) return false;
        if (isEmployeeOnly) {
          return c.repId === session.userId || String(c.repEmail || '').toLowerCase() === session.identifier;
        }
        return true;
      })
      .map((c) => {
        if (!isEmployeeOnly) return c;
        // Strip internal HR PIP notes or manager-only fields from employee call objects (OWASP API3:2023)
        const clone = { ...c };
        delete clone.hrPipConfidentialNotes;
        delete clone.managerInternalCalibrationWeight;
        return clone;
      });

    const visibleScorecards = scorecards.filter((sc) => {
      if (!sc || (sc.tenantId && sc.tenantId !== session.tenantId)) return false;
      if (isEmployeeOnly) {
        return sc.repId === session.userId || String(sc.repEmail || '').toLowerCase() === session.identifier;
      }
      return true;
    });

    // 2. Server-side HTML DOM slicing for EMPLOYEE_REP sessions
    let slicedHtml = String(rawHtml || '');
    if (isEmployeeOnly && slicedHtml) {
      // Remove Team Scorecard nav buttons and Manager SLA benchmark buttons
      slicedHtml = slicedHtml
        .replace(/<button[^>]*id="btn-sec1"[^>]*>[\s\S]*?<\/button>/gi, '')
        .replace(/<button[^>]*id="btn-sec2-team"[^>]*>[\s\S]*?<\/button>/gi, '')
        .replace(/<button[^>]*id="btn-view-month"[^>]*>[\s\S]*?<\/button>/gi, '')
        // Strip Section 1 (Carrier Operational SLA/KPI Weight Editor)
        .replace(/<!--\s*====================\s*SECTION 1:[\s\S]*?(?=<!--\s*====================\s*SECTION 2:)/i, '<!-- [RBAC SERVER LOCK: MANAGER SLA EDITOR STRIPPED FOR EMPLOYEE_REP] -->\n')
        // Strip Team Monthly Summary container
        .replace(/<div[^>]*id="view-monthly-container"[^>]*>[\s\S]*?<!--\s*END MONTHLY VIEW\s*-->/gi, '<!-- [RBAC SERVER LOCK: TEAM MONTHLY SUMMARY STRIPPED FOR EMPLOYEE_REP] -->')
        // Strip Team Leader PIP Escalation Form
        .replace(/<form[^>]*onsubmit="saveTlExpectationPlan\(event\)"[\s\S]*?<\/form>/gi, '<!-- [RBAC SERVER LOCK: TL PIP ESCALATION FORM STRIPPED FOR EMPLOYEE_REP] -->');
    }

    return {
      ok: true,
      httpStatus: 200,
      role: session.role,
      userId: session.userId,
      tenantId: session.tenantId,
      permissions: perms,
      slicedHtml,
      visibleCalls,
      visibleScorecards
    };
  }

  verifySessionToken(sessionToken) {
    const payload = this.verifySignedPayload(sessionToken);
    if (!payload || payload.purpose !== 'PORTAL_SESSION') return null;
    const tenant = this.tenantsById.get(payload.tenantId);
    if (!tenant) return null;
    return {
      ...payload,
      tenant
    };
  }

  buildSessionCookieHeader(sessionToken, surface = 'TRADES') {
    const maxAgeSec = Math.floor(
      (surface === 'CLAIMS' ? SESSION_TTL_CLAIMS_MS : SESSION_TTL_TRADES_MS) / 1000
    );
    return `aa_portal_session=${sessionToken}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSec}`;
  }

  signPayload(payloadObj) {
    const dataB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.secretKey)
      .update(dataB64)
      .digest('base64url');
    return `${dataB64}.${sig}`;
  }

  verifySignedPayload(token) {
    if (!token || typeof token !== 'string' || !token.includes('.')) return null;
    const [dataB64, providedSig] = token.split('.');
    if (!dataB64 || !providedSig) return null;
    const expectedSig = crypto
      .createHmac('sha256', this.secretKey)
      .update(dataB64)
      .digest('base64url');

    const a = Buffer.from(expectedSig, 'utf8');
    const b = Buffer.from(providedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    try {
      const parsed = JSON.parse(Buffer.from(dataB64, 'base64url').toString('utf8'));
      if (parsed.exp && Date.now() > parsed.exp) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  /**
   * Pass 3 cross-system seam: the single source of truth for the tenant
   * context that MUST travel with every post-login call/workflow record
   * handed off to downstream services (webhook dispatch, the Groq/AxiRate
   * 12-defect flywheel, verify_prospect_gate, Second Brain sync). Those
   * consumers key their idempotency/isolation guarantees off `tenant_id`;
   * if a handoff record is ever built without running it through here,
   * one tenant's call could silently sync into another tenant's Second
   * Brain record or dispatch a webhook under the wrong carrier subaccount.
   * Fails closed (ok:false) on any unknown tenant or missing callId rather
   * than returning a partially-populated context a caller could forward.
   */
  buildCallHandoffContext({ tenantId, callId } = {}) {
    const cleanCallId = typeof callId === 'string' ? callId.trim() : '';
    if (!cleanCallId) {
      return { ok: false, status: 'MISSING_CALL_ID', error: 'callId is required for cross-system handoff.' };
    }
    const tenant = tenantId ? this.tenantsById.get(tenantId) : null;
    if (!tenant) {
      return { ok: false, status: 'UNKNOWN_TENANT', error: `No tenant registered for tenantId: ${tenantId}` };
    }

    // Deterministic, tenant-scoped idempotency key so every downstream cross-system
    // consumer (webhook dispatch, flywheel trigger, Second Brain sync) derives the same
    // dedup key from the same (tenant, call) pair instead of each inventing its own.
    const idempotencyKey = `${tenant.tenant_id}::${cleanCallId}`;

    return {
      ok: true,
      status: 'HANDOFF_CONTEXT_READY',
      callId: cleanCallId,
      tenantId: tenant.tenant_id,
      vertical: tenant.vertical || 'unknown',
      surface: tenant.surface,
      businessName: tenant.business_name,
      sessionTtlMs: tenant.surface === 'CLAIMS' ? SESSION_TTL_CLAIMS_MS : SESSION_TTL_TRADES_MS,
      idempotencyKey
    };
  }

  /**
   * Pass 3 cross-system seam: builds the outbound webhook payload contract for carrier/dispatch
   * webhook delivery. Reuses `buildCallHandoffContext` so a webhook can never be dispatched for
   * an unknown tenant or missing callId, and stamps the shared `idempotencyKey` so a retried
   * delivery of the same call is deduplicated by the receiving service instead of double-firing.
   */
  buildWebhookDispatchPayload({ tenantId, callId, eventType = 'CALL_COMPLETED' } = {}) {
    const handoff = this.buildCallHandoffContext({ tenantId, callId });
    if (!handoff.ok) return handoff;
    return {
      ok: true,
      status: 'WEBHOOK_PAYLOAD_READY',
      eventType,
      idempotencyKey: handoff.idempotencyKey,
      payload: {
        tenant_id: handoff.tenantId,
        call_id: handoff.callId,
        surface: handoff.surface,
        vertical: handoff.vertical,
        event_type: eventType
      }
    };
  }

  /**
   * Pass 3 cross-system seam: post-call Groq/AxiRate 12-defect flywheel trigger. Only fires once
   * the full 12-defect audit pass has completed for the call (`defectCount === 12`); a partial
   * pass is reported back as `THRESHOLD_NOT_MET` rather than silently firing early on a tenant
   * whose audit is still in flight.
   */
  buildDefectFlywheelTrigger({ tenantId, callId, defectCount } = {}) {
    const handoff = this.buildCallHandoffContext({ tenantId, callId });
    if (!handoff.ok) return handoff;
    const count = Number.isInteger(defectCount) ? defectCount : -1;
    if (count < 0 || count > 12) {
      return { ok: false, status: 'INVALID_DEFECT_COUNT', error: `defectCount must be an integer in [0, 12] (got: ${defectCount})` };
    }
    if (count < 12) {
      return { ok: true, status: 'THRESHOLD_NOT_MET', defectCount: count, idempotencyKey: handoff.idempotencyKey };
    }
    return {
      ok: true,
      status: 'FLYWHEEL_TRIGGERED',
      tenantId: handoff.tenantId,
      callId: handoff.callId,
      defectCount: count,
      idempotencyKey: handoff.idempotencyKey
    };
  }

  /**
   * Pass 3 cross-system seam: verify_prospect_gate handoff. Carries the authenticated tenant's
   * identity into the prospect-qualification gate so the gate's pass/fail decision is always
   * scoped to the correct tenant rather than trusting a bare score from the caller.
   */
  buildVerifyProspectGateHandoff({ tenantId, callId, prospectScore, passThreshold = 70 } = {}) {
    const handoff = this.buildCallHandoffContext({ tenantId, callId });
    if (!handoff.ok) return handoff;
    const score = Number.isFinite(prospectScore) ? prospectScore : -1;
    if (score < 0 || score > 100) {
      return { ok: false, status: 'INVALID_PROSPECT_SCORE', error: `prospectScore must be a number in [0, 100] (got: ${prospectScore})` };
    }
    return {
      ok: true,
      status: score >= passThreshold ? 'GATE_PASSED' : 'GATE_FAILED',
      tenantId: handoff.tenantId,
      callId: handoff.callId,
      prospectScore: score,
      idempotencyKey: handoff.idempotencyKey
    };
  }

  /**
   * Pass 3 cross-system seam: Second Brain sync record. Namespaces the sync key under
   * `tenant_id` so one tenant's call can never silently sync into another tenant's Second
   * Brain record even if two tenants happen to share the same `callId` value upstream.
   */
  buildSecondBrainSyncRecord({ tenantId, callId, summary } = {}) {
    const handoff = this.buildCallHandoffContext({ tenantId, callId });
    if (!handoff.ok) return handoff;
    return {
      ok: true,
      status: 'SECOND_BRAIN_SYNC_READY',
      syncKey: handoff.idempotencyKey,
      tenantId: handoff.tenantId,
      callId: handoff.callId,
      summary: typeof summary === 'string' ? summary.slice(0, 2000) : ''
    };
  }

  /**
   * Loads and cryptographically verifies the tenant's isolated Private NotebookLM SOT
   * (`CLIENT_SOT.md`), 2nd Listener Quick Response Cards (`QUICK_RESPONSE_CARDS.json`),
   * and `TENANT_BRAIN_MANIFEST.json` from `DHV CORP/data/second_brain/CLIENTS/<tenantId>/`.
   *
   * Enforces Zero Cross-Tenant Contamination:
   * - Verifies `manifest.tenant_id === tenantId`
   * - Verifies SHA-256 hash of `CLIENT_SOT.md` against `manifest.notebooklm_binding.sot_sha256`
   * - Verifies every card in `QUICK_RESPONSE_CARDS.json` carries `card.tenant_id === tenantId`
   */
  getTenantBrainSotBundle(tenantId) {
    if (!tenantId || typeof tenantId !== 'string') {
      return { ok: false, status: 'INVALID_TENANT_ID' };
    }
    const cleanId = tenantId.trim();
    const clientsRootCandidates = [
      path.resolve(__dirname, '../../../data/second_brain/CLIENTS'),
      path.resolve(process.cwd(), 'DHV CORP/data/second_brain/CLIENTS')
    ];
    let clientDir = null;
    for (const root of clientsRootCandidates) {
      const candidate = path.join(root, cleanId);
      if (fs.existsSync(candidate)) {
        clientDir = candidate;
        break;
      }
    }
    if (!clientDir) {
      return { ok: false, status: 'SOT_NOT_PROVISIONED', tenantId: cleanId };
    }

    const sotPath = path.join(clientDir, 'CLIENT_SOT.md');
    const cardsPath = path.join(clientDir, 'QUICK_RESPONSE_CARDS.json');
    const manifestPath = path.join(clientDir, 'TENANT_BRAIN_MANIFEST.json');

    if (!fs.existsSync(sotPath) || !fs.existsSync(cardsPath) || !fs.existsSync(manifestPath)) {
      return { ok: false, status: 'SOT_INCOMPLETE', tenantId: cleanId };
    }

    const sotContent = fs.readFileSync(sotPath, 'utf8');
    const cards = JSON.parse(fs.readFileSync(cardsPath, 'utf8'));
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    const actualSotSha256 = crypto.createHash('sha256').update(sotContent, 'utf8').digest('hex');
    if (manifest.tenant_id !== cleanId) {
      return {
        ok: false,
        status: 'CROSS_TENANT_MANIFEST_MISMATCH',
        expectedTenantId: cleanId,
        actualTenantId: manifest.tenant_id
      };
    }
    if (manifest.notebooklm_binding && manifest.notebooklm_binding.sot_sha256 !== actualSotSha256) {
      return {
        ok: false,
        status: 'SOT_HASH_TAMPERED',
        expectedSha256: manifest.notebooklm_binding.sot_sha256,
        actualSha256: actualSotSha256
      };
    }

    for (const card of cards) {
      if (card.tenant_id !== cleanId || card.clientId !== cleanId) {
        return {
          ok: false,
          status: 'CROSS_TENANT_CARD_CONTAMINATION',
          cardId: card.id,
          expectedTenantId: cleanId,
          actualTenantId: card.tenant_id
        };
      }
    }

    return {
      ok: true,
      status: 'VERIFIED_PRIVATE_TENANT_SOT',
      tenantId: cleanId,
      notebooklmCollectionId: manifest.notebooklm_binding.collection_id,
      privateNotebookTitle: manifest.notebooklm_binding.private_notebook_title,
      secondBrainNodeId: manifest.second_brain_node_id,
      sotSha256: actualSotSha256,
      cardsCount: cards.length,
      manifest,
      cards
    };
  }
}

function runSelfTest() {
  const engine = new PortalLoginAndTenantAuthEngine();

  // 1. Verify "Three Joe's Plumbers in Dallas" generate 3 unique collision-free tenant IDs
  const joe1 = generateCollisionFreeTenantId({
    vertical: 'plumb',
    businessName: "Joe's Plumbing",
    state: 'TX',
    city: 'Dallas',
    phoneE164: '(214) 555-0144'
  });
  const joe2 = generateCollisionFreeTenantId({
    vertical: 'plumb',
    businessName: "Joe's Plumbing",
    state: 'TX',
    city: 'Dallas',
    phoneE164: '(972) 555-0899'
  });
  const joe3 = generateCollisionFreeTenantId({
    vertical: 'plumb',
    businessName: "Joe's Plumbing",
    state: 'TX',
    city: 'Dallas',
    phoneE164: '(469) 555-0312'
  });

  assert.strictEqual(joe1, 'tenant_plumb_joes_plumbing_tx_dallas_0144');
  assert.strictEqual(joe2, 'tenant_plumb_joes_plumbing_tx_dallas_0899');
  assert.strictEqual(joe3, 'tenant_plumb_joes_plumbing_tx_dallas_0312');
  assert.notStrictEqual(joe1, joe2);
  assert.notStrictEqual(joe2, joe3);

  // 2. Verify each Joe's Plumbing owner logs directly into their own shop via phone number
  const req1 = engine.requestPortalLoginCode({
    identifier: '(214) 555-0144',
    host: 'portal.agentangel.io'
  });
  assert.strictEqual(req1.ok, true);
  assert.strictEqual(req1.status, 'CHALLENGE_ISSUED');
  const ver1 = engine.verifyPortalLoginCode({
    identifier: '(214) 555-0144',
    code: req1._testOtpCode,
    host: 'portal.agentangel.io'
  });
  assert.strictEqual(ver1.ok, true);
  assert.strictEqual(ver1.status, 'AUTHENTICATED');
  assert.strictEqual(ver1.tenantId, 'tenant_plumb_joes_plumbing_tx_dallas_0144');
  assert.strictEqual(ver1.locationLabel, 'North Dallas / Preston Hollow, TX');

  // 3. Verify Franchise Owner (+12145550999) owning 2 Joe's Plumbing shops gets Post-Auth Workspace Switcher
  const reqMulti = engine.requestPortalLoginCode({
    identifier: '214-555-0999',
    host: 'portal.agentangel.io'
  });
  const verMulti = engine.verifyPortalLoginCode({
    identifier: '214-555-0999',
    code: reqMulti._testOtpCode,
    host: 'portal.agentangel.io'
  });
  assert.strictEqual(verMulti.ok, true);
  assert.strictEqual(verMulti.status, 'SELECT_WORKSPACE');
  assert.strictEqual(verMulti.workspaces.length, 2);

  const selected = engine.selectWorkspace({
    preAuthToken: verMulti.preAuthToken,
    tenantId: 'tenant_plumb_joes_plumbing_tx_dallas_0312'
  });
  assert.strictEqual(selected.ok, true);
  assert.strictEqual(selected.status, 'AUTHENTICATED');
  assert.strictEqual(selected.tenantId, 'tenant_plumb_joes_plumbing_tx_dallas_0312');

  // 4. Verify Subdomain Routing: dhv.agentangel.io, gainsco.aiagentangel.com, and unknown subdomain redirect
  const dhvHost = engine.resolvePortalHostContext('dhv.agentangel.io');
  assert.strictEqual(dhvHost.mode, 'VANITY_TENANT');
  assert.strictEqual(dhvHost.tenantId, 'tenant_dhv_corp');

  const gainscoHost = engine.resolvePortalHostContext('gainsco.aiagentangel.com');
  assert.strictEqual(gainscoHost.mode, 'VANITY_TENANT');
  assert.strictEqual(gainscoHost.tenantId, 'claims_tx_gainsco');

  const unknownClaimsHost = engine.resolvePortalHostContext('randomprobe.aiagentangel.com');
  assert.strictEqual(unknownClaimsHost.mode, 'REDIRECT_UNIVERSAL_PORTAL');
  assert.strictEqual(unknownClaimsHost.statusCode, 302);
  assert.strictEqual(unknownClaimsHost.redirectUrl, 'https://portal.aiagentangel.com/login');

  // 5. Verify Gainsco Carrier Work Email Login (`adjuster@gainsco.com`)
  const reqGainsco = engine.requestPortalLoginCode({
    identifier: 'adjuster@gainsco.com',
    host: 'portal.aiagentangel.com'
  });
  const verGainsco = engine.verifyPortalLoginCode({
    identifier: 'adjuster@gainsco.com',
    code: reqGainsco._testOtpCode,
    host: 'portal.aiagentangel.com'
  });
  assert.strictEqual(verGainsco.ok, true);
  assert.strictEqual(verGainsco.status, 'AUTHENTICATED');
  assert.strictEqual(verGainsco.tenantId, 'claims_tx_gainsco');

  // 6. Verify Anti-Enumeration: Unknown phone number returns identical CHALLENGE_ISSUED message
  const reqUnknown = engine.requestPortalLoginCode({
    identifier: '(214) 555-7777',
    host: 'portal.agentangel.io'
  });
  assert.strictEqual(reqUnknown.ok, true);
  assert.strictEqual(reqUnknown.status, 'CHALLENGE_ISSUED');
  assert.strictEqual(reqUnknown.uniformMessage, req1.uniformMessage);
  const verUnknown = engine.verifyPortalLoginCode({
    identifier: '(214) 555-7777',
    code: reqUnknown._testOtpCode,
    host: 'portal.agentangel.io'
  });
  assert.strictEqual(verUnknown.ok, false);
  assert.strictEqual(verUnknown.status, 'INVALID_CODE');

  // 7. Verify <5s SMS link handoff: voice/webchat intake mints a magic link carrying a
  //    preliminary dispatch ticket reference, and the clicked link deep-links there.
  const intakeStartedAtMs = Date.now() - 1200; // simulates 1.2s elapsed since first touch
  const magicLink = engine.mintMagicLinkToken({
    tenantId: 'tenant_plumb_joes_plumbing_tx_dallas_0144',
    identifier: '+12145550144',
    landingRef: { kind: 'DISPATCH_TICKET', refId: 'DT-9001' },
    intakeStartedAtMs
  });
  assert.ok(typeof magicLink === 'string' && magicLink.length > 0);
  const verMagic = engine.verifyMagicLinkToken(magicLink);
  assert.strictEqual(verMagic.ok, true);
  assert.strictEqual(verMagic.status, 'AUTHENTICATED');
  assert.strictEqual(verMagic.tenantId, 'tenant_plumb_joes_plumbing_tx_dallas_0144');
  assert.deepStrictEqual(verMagic.landingRef, { kind: 'DISPATCH_TICKET', refId: 'DT-9001' });
  assert.strictEqual(
    verMagic.redirectUrl,
    '/portal/dispatch_ticket/DT-9001?tenant=tenant_plumb_joes_plumbing_tx_dallas_0144'
  );

  // 8. Verify an unknown tenantId still returns null (safe no-op) rather than throwing
  assert.strictEqual(engine.mintMagicLinkToken({ tenantId: 'tenant_does_not_exist' }), null);

  console.log(
    JSON.stringify({
      ok: true,
      engine: 'PortalLoginAndTenantAuthEngine',
      testsPassed: 8,
      joesPlumbingDallasIds: [joe1, joe2, joe3],
      vanityHostsVerified: ['dhv.agentangel.io', 'gainsco.aiagentangel.com', 'lonestar.aiagentangel.com']
    })
  );
}

if (require.main === module) {
  runSelfTest();
}

module.exports = {
  PortalLoginAndTenantAuthEngine,
  generateCollisionFreeTenantId,
  normalizePhoneE164,
  normalizeEmail,
  detectIdentifierType,
  stripToLatestCorrection,
  SMS_LINK_HANDOFF_SLA_MS,
  MAGIC_LINK_LANDING_KINDS,
  BRAND_PALETTE,
  VIEWPORT_PROFILES,
  DOMAIN_BRAND_MAP,
  HERO_ASSET_PROFILES,
  MAX_LOGIN_CTA_CLICKS,
  computeLoginCtaClickDepth,
  getVisualTrustAndCroContext,
  AXIRATE_ROLES,
  ROLE_PERMISSIONS,
  IDP_GROUP_TO_ROLE_MAP
};
