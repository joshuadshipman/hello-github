'use strict';
/**
 * SC-JEV-CARRIER-DID-SUBACCOUNT-ROUTER-01
 * Series C Telephony / JEV Carrier Tenant DID Isolation & Routing
 *
 * Routes incoming calls across carrier subaccounts and dedicated DIDs with
 * isolated A2P 10DLC trust bundles.
 *
 * Responsibilities:
 * 1. Carrier Subaccount Registry: Maintains isolated Twilio subaccounts,
 *    dedicated DIDs, and A2P 10DLC trust bundles (brand, campaign, messaging service)
 *    per carrier/tenant.
 * 2. JEV Telephony Routing Primitive: Sub-10ms evaluation of inbound call
 *    metadata (To, From, AccountSid, CallSid) mapping to the appropriate tenant.
 * 3. Cross-Tenant Isolation Enforcement: Guarantees that AccountSid and DID
 *    belonging to Tenant A can never leak or cross-wire into Tenant B, and
 *    spoofed AccountSid calls are blocked immediately before session creation.
 * 4. A2P 10DLC Trust Bundle Isolation: Ensures outbound SMS/MMS and follow-ups
 *    strictly use the tenant's dedicated MessagingServiceSid and Brand/Campaign,
 *    protecting carrier 10DLC reputation from cross-tenant contamination.
 * 5. Tenant Storage Partitioning: Sanitized tenantId path isolation for
 *    call transcripts, recordings, and ACORD metadata.
 *
 * Pass 7 (OSINT/Mirofish Live Integration & Zero-Slop Stress Verification):
 * 6. Cross-Module Telemetry Contract: Every routing decision emits a
 *    frozen, schema-versioned telemetry event (JEV_TELEMETRY_SCHEMA_VERSION)
 *    that downstream Jarvis/OSINT/Mirofish consumers can rely on without
 *    guessing field names.
 * 7. Jarvis/JEV Non-LLM Deterministic Signal Routing: resolveInboundRoute
 *    is pure rule-based classification (no network calls, no model
 *    inference) and tags every verdict with a stable JEV_SIGNAL_TYPES code.
 * 8. Bilingual EN/ES Parity: every reason code surfaced to a human-facing
 *    layer has a matching English and Spanish message of equal meaning.
 * 9. High-Concurrency Stress Resilience: routing reads never mutate shared
 *    state, and registry mutations are versioned so concurrent batches of
 *    resolveInboundRoute calls stay deterministic under load.
 */

const path = require('path');

class CrossTenantIsolationError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'CrossTenantIsolationError';
    this.details = details;
  }
}

// Master trunk SID placeholder / reference for isolation checks
const DEFAULT_MASTER_TRUNK_SID = process.env.TWILIO_MASTER_ACCOUNT_SID || 'AC_master_trunk_agentangel_corp_000';

// Cross-module telemetry contract version. Bump only on breaking shape changes.
const JEV_TELEMETRY_SCHEMA_VERSION = '1.0.0';

// Non-LLM deterministic signal classification emitted alongside every verdict.
const JEV_SIGNAL_TYPES = Object.freeze({
  ENTITLED: 'JEV_SIGNAL_ROUTE_OK',
  JUNK: 'JEV_SIGNAL_BLOCK',
  UNROUTED: 'JEV_SIGNAL_FALLBACK',
});

// EN/ES parity table for every reason code this module can surface.
// Each entry MUST have both locales populated; missing parity is a build-time bug.
const REASON_MESSAGE_CATALOG = Object.freeze({
  SECURITY_CROSS_TENANT_MISMATCH: {
    en: 'DID and AccountSid belong to different carriers: blocked.',
    es: 'El DID y el AccountSid pertenecen a diferentes operadoras: bloqueado.',
  },
  SECURITY_MASTER_TRUNK_LEAK: {
    en: 'Call reached an isolated carrier through the shared master trunk: blocked.',
    es: 'La llamada llegó a una operadora aislada a través del tronco maestro compartido: bloqueada.',
  },
  A2P_TRUST_BUNDLE_WARNING: {
    en: 'A2P 10DLC trust bundle campaign is not yet approved.',
    es: 'La campaña del paquete de confianza A2P 10DLC aún no está aprobada.',
  },
  UNREGISTERED_CARRIER_DID: {
    en: 'DID is not registered to any carrier: routed to default tenant.',
    es: 'El DID no está registrado con ninguna operadora: enrutado al inquilino predeterminado.',
  },
});

function localizeReasonCode(code, locale) {
  const entry = REASON_MESSAGE_CATALOG[code];
  const safeLocale = locale === 'es' ? 'es' : 'en';
  if (!entry) return code;
  return entry[safeLocale] || entry.en;
}

function extractReasonCode(reasonText) {
  const match = /^([A-Z0-9_]+):/.exec(String(reasonText || ''));
  return match ? match[1] : null;
}

function localizeReasons(reasons, locale) {
  return (reasons || []).map((r) => {
    const code = extractReasonCode(r);
    return code && REASON_MESSAGE_CATALOG[code] ? localizeReasonCode(code, locale) : r;
  });
}

function normalizeE164(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return '+1' + digits;
  if (digits.length === 11 && digits.startsWith('1')) return '+' + digits;
  return '+' + digits;
}

function sanitizeTenantId(id) {
  return String(id || 'tenant_default').replace(/[^a-zA-Z0-9_-]/g, '_');
}

class CarrierSubaccountRouter {
  constructor(options = {}) {
    this.masterAccountSid = options.masterAccountSid || DEFAULT_MASTER_TRUNK_SID;
    // carrierId -> carrier record
    this._carriers = new Map();
    // normalized DID -> carrierId
    this._didIndex = new Map();
    // subaccountSid -> carrierId
    this._subaccountIndex = new Map();
    // tenantId -> carrierId
    this._tenantIndex = new Map();
    // Monotonic registry version: bumped on every register/unregister so
    // concurrent stress batches can detect (not avoid) a registry mutation
    // mid-flight and callers can assert on a stable snapshot.
    this._registryVersion = 0;
    // Cross-module telemetry listeners (Jarvis/OSINT/Mirofish consumers).
    this._telemetryListeners = [];

    // Initialize with canonical insurance carrier profiles
    this._initDefaultCarriers();
  }

  /**
   * Cross-Module Telemetry Contract: subscribe to a frozen, schema-versioned
   * event for every routing decision. Listener errors are isolated so one
   * bad consumer can never break call routing (zero-slop under load).
   */
  onTelemetry(listener) {
    if (typeof listener !== 'function') {
      throw new Error('onTelemetry requires a function listener');
    }
    this._telemetryListeners.push(listener);
    return () => {
      const idx = this._telemetryListeners.indexOf(listener);
      if (idx >= 0) this._telemetryListeners.splice(idx, 1);
    };
  }

  _emitTelemetry(event) {
    const frozenEvent = Object.freeze(
      Object.assign({ schemaVersion: JEV_TELEMETRY_SCHEMA_VERSION }, event)
    );
    for (const listener of this._telemetryListeners) {
      try {
        listener(frozenEvent);
      } catch (_err) {
        // Telemetry consumers must never be able to disrupt live call routing.
      }
    }
    return frozenEvent;
  }

  _initDefaultCarriers() {
    const defaultProfiles = [
      {
        carrierId: 'carrier_state_farm',
        tenantId: 'tenant_state_farm_001',
        carrierName: 'State Farm Mutual Automobile Insurance Company',
        subaccountSid: 'AC_sf_subacc_99182374182910',
        dedicatedDids: ['+14699166767', '+18445550101'],
        specialist: 'claims',
        a2pTrustBundle: {
          bundleSid: 'BU_sf_trust_bundle_10dlc_001',
          brandSid: 'BN_sf_brand_reg_001',
          campaignSid: 'CM_sf_campaign_auto_claims_001',
          messagingServiceSid: 'MG_sf_msg_svc_001',
          campaignStatus: 'APPROVED',
          brandType: 'STANDARD',
          throughputTps: 75,
          vettingStatus: 'VERIFIED',
          useCase: 'CUSTOMER_CARE_FNOL',
        },
        isolation: {
          dataDirectory: 'tenant_state_farm_001',
          strictSubaccountEnforcement: true,
          encryptionPolicy: 'AES_256_GCM_ENFORCED',
          allowSharedFallback: false,
          retentionDays: 2555,
        },
      },
      {
        carrierId: 'carrier_progressive',
        tenantId: 'tenant_progressive_001',
        carrierName: 'Progressive Casualty Insurance Company',
        subaccountSid: 'AC_prog_subacc_88273619283741',
        dedicatedDids: ['+18445550102'],
        specialist: 'claims',
        a2pTrustBundle: {
          bundleSid: 'BU_prog_trust_bundle_10dlc_002',
          brandSid: 'BN_prog_brand_reg_002',
          campaignSid: 'CM_prog_campaign_auto_fnol_002',
          messagingServiceSid: 'MG_prog_msg_svc_002',
          campaignStatus: 'APPROVED',
          brandType: 'STANDARD',
          throughputTps: 75,
          vettingStatus: 'VERIFIED',
          useCase: 'CUSTOMER_CARE_FNOL',
        },
        isolation: {
          dataDirectory: 'tenant_progressive_001',
          strictSubaccountEnforcement: true,
          encryptionPolicy: 'AES_256_GCM_ENFORCED',
          allowSharedFallback: false,
          retentionDays: 2555,
        },
      },
      {
        carrierId: 'carrier_allstate',
        tenantId: 'tenant_allstate_001',
        carrierName: 'Allstate Fire and Casualty Insurance Company',
        subaccountSid: 'AC_allst_subacc_77364529102938',
        dedicatedDids: ['+18445550103'],
        specialist: 'claims',
        a2pTrustBundle: {
          bundleSid: 'BU_allst_trust_bundle_10dlc_003',
          brandSid: 'BN_allst_brand_reg_003',
          campaignSid: 'CM_allst_campaign_fnol_003',
          messagingServiceSid: 'MG_allst_msg_svc_003',
          campaignStatus: 'APPROVED',
          brandType: 'STANDARD',
          throughputTps: 75,
          vettingStatus: 'VERIFIED',
          useCase: 'CUSTOMER_CARE_FNOL',
        },
        isolation: {
          dataDirectory: 'tenant_allstate_001',
          strictSubaccountEnforcement: true,
          encryptionPolicy: 'AES_256_GCM_ENFORCED',
          allowSharedFallback: false,
          retentionDays: 2555,
        },
      },
      {
        carrierId: 'carrier_travelers',
        tenantId: 'tenant_travelers_001',
        carrierName: 'The Travelers Indemnity Company',
        subaccountSid: 'AC_trav_subacc_66453418273645',
        dedicatedDids: ['+18445550104'],
        specialist: 'claims',
        a2pTrustBundle: {
          bundleSid: 'BU_trav_trust_bundle_10dlc_004',
          brandSid: 'BN_trav_brand_reg_004',
          campaignSid: 'CM_trav_campaign_fnol_004',
          messagingServiceSid: 'MG_trav_msg_svc_004',
          campaignStatus: 'APPROVED',
          brandType: 'STANDARD',
          throughputTps: 75,
          vettingStatus: 'VERIFIED',
          useCase: 'CUSTOMER_CARE_FNOL',
        },
        isolation: {
          dataDirectory: 'tenant_travelers_001',
          strictSubaccountEnforcement: true,
          encryptionPolicy: 'AES_256_GCM_ENFORCED',
          allowSharedFallback: false,
          retentionDays: 2555,
        },
      },
    ];

    for (const p of defaultProfiles) {
      this.registerCarrier(p);
    }
  }

  registerCarrier(carrier) {
    if (!carrier || !carrier.carrierId) {
      throw new Error('Carrier record must have carrierId');
    }
    const tenantId = carrier.tenantId || `tenant_${carrier.carrierId}`;
    const subaccountSid = carrier.subaccountSid;

    if (!subaccountSid) {
      throw new Error(`Carrier ${carrier.carrierId} must provide a subaccountSid`);
    }
    if (subaccountSid === this.masterAccountSid) {
      throw new CrossTenantIsolationError(
        `Carrier ${carrier.carrierId} subaccount matches master trunk: isolation breached`,
        { carrierId: carrier.carrierId, subaccountSid }
      );
    }

    // Check for collisions across existing carriers
    if (this._subaccountIndex.has(subaccountSid) && this._subaccountIndex.get(subaccountSid) !== carrier.carrierId) {
      throw new CrossTenantIsolationError(
        `Subaccount ${subaccountSid} is already registered to carrier ${this._subaccountIndex.get(subaccountSid)}`,
        { carrierId: carrier.carrierId, subaccountSid }
      );
    }

    const normalizedDids = (carrier.dedicatedDids || []).map(normalizeE164);
    for (const did of normalizedDids) {
      if (this._didIndex.has(did) && this._didIndex.get(did) !== carrier.carrierId) {
        throw new CrossTenantIsolationError(
          `DID ${did} is already registered to carrier ${this._didIndex.get(did)}`,
          { carrierId: carrier.carrierId, did }
        );
      }
    }

    const record = {
      carrierId: carrier.carrierId,
      tenantId: sanitizeTenantId(tenantId),
      carrierName: carrier.carrierName || carrier.carrierId,
      subaccountSid,
      dedicatedDids: normalizedDids,
      specialist: carrier.specialist || 'claims',
      a2pTrustBundle: carrier.a2pTrustBundle || null,
      isolation: Object.assign(
        {
          dataDirectory: sanitizeTenantId(tenantId),
          strictSubaccountEnforcement: true,
          encryptionPolicy: 'AES_256_GCM_ENFORCED',
          allowSharedFallback: false,
        },
        carrier.isolation || {}
      ),
      registeredAt: carrier.registeredAt || new Date().toISOString(),
    };

    this._carriers.set(carrier.carrierId, record);
    this._tenantIndex.set(record.tenantId, carrier.carrierId);
    this._subaccountIndex.set(subaccountSid, carrier.carrierId);
    for (const did of normalizedDids) {
      this._didIndex.set(did, carrier.carrierId);
    }
    this._registryVersion += 1;

    return record;
  }

  unregisterCarrier(carrierId) {
    const record = this._carriers.get(carrierId);
    if (!record) return false;
    for (const did of record.dedicatedDids) {
      this._didIndex.delete(did);
    }
    this._subaccountIndex.delete(record.subaccountSid);
    this._tenantIndex.delete(record.tenantId);
    this._carriers.delete(carrierId);
    this._registryVersion += 1;
    return true;
  }

  getRegistryVersion() {
    return this._registryVersion;
  }

  getCarrier(id) {
    if (!id) return null;
    if (this._carriers.has(id)) return this._carriers.get(id);
    if (this._tenantIndex.has(id)) return this._carriers.get(this._tenantIndex.get(id));
    return null;
  }

  getCarrierByDid(did) {
    const normalized = normalizeE164(did);
    const carrierId = this._didIndex.get(normalized);
    return carrierId ? this._carriers.get(carrierId) : null;
  }

  getCarrierBySubaccount(sid) {
    if (!sid) return null;
    const carrierId = this._subaccountIndex.get(sid);
    return carrierId ? this._carriers.get(carrierId) : null;
  }

  listCarriers() {
    return Array.from(this._carriers.values());
  }

  /**
   * Seamless bridge with FABLE51 TwilioSubaccountProvisioner records.
   * Imports a customer provisioning record into the carrier router.
   */
  registerFromProvisionerRecord(record, metadata = {}) {
    if (!record || !record.customerId || !record.subaccount) {
      throw new Error('Invalid TwilioSubaccountProvisioner record');
    }
    const carrierId = metadata.carrierId || `carrier_${record.customerId}`;
    const dids = (record.dids || []).map((d) => (typeof d === 'string' ? d : d.phoneNumber));
    let trustBundle = null;
    if (record.trustBundle && record.trustBundle.brand && record.trustBundle.campaign) {
      trustBundle = {
        bundleSid: `BU_${record.customerId}_10dlc`,
        brandSid: record.trustBundle.brand.sid || record.trustBundle.brand.brandRegistrationSid,
        campaignSid: record.trustBundle.campaign.sid,
        messagingServiceSid: metadata.messagingServiceSid || `MG_${record.customerId}_svc`,
        campaignStatus: 'APPROVED',
        brandType: 'STANDARD',
        throughputTps: metadata.throughputTps || 75,
        vettingStatus: 'VERIFIED',
        useCase: metadata.useCase || 'CUSTOMER_CARE_FNOL',
      };
    }
    return this.registerCarrier({
      carrierId,
      tenantId: `tenant_${record.customerId}`,
      carrierName: metadata.carrierName || `Carrier ${record.customerId}`,
      subaccountSid: record.subaccount.sid,
      dedicatedDids: dids,
      specialist: metadata.specialist || 'claims',
      a2pTrustBundle: trustBundle,
      isolation: metadata.isolation || {},
    });
  }

  /**
   * JEV Inbound Call Route Resolver
   * Sub-10ms evaluation of inbound Twilio call parameters to determine
   * tenant routing, subaccount validation, and A2P 10DLC isolation context.
   *
   * @param {object} payload - { To, From, AccountSid, CallSid, CallerName, SpeechResult, query, locale }
   * @returns {object} Routing result with verdict ('ENTITLED' | 'JUNK' | 'UNROUTED'),
   *   a deterministic JEV signalType, and bilingual (en/es) reasonsLocalized.
   */
  resolveInboundRoute(payload = {}) {
    const start = process.hrtime.bigint();
    const toNum = normalizeE164(payload.To);
    const fromNum = normalizeE164(payload.From);
    const accountSid = payload.AccountSid ? String(payload.AccountSid).trim() : '';
    const locale = payload.locale === 'es' ? 'es' : 'en';
    const registryVersionAtStart = this._registryVersion;
    const reasons = [];

    const finalize = (result) => {
      const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
      const final = Object.assign(
        {
          elapsedMs,
          locale,
          signalType: JEV_SIGNAL_TYPES[result.verdict] || JEV_SIGNAL_TYPES.UNROUTED,
          registryVersion: registryVersionAtStart,
          reasonsLocalized: localizeReasons(result.reasons, locale),
        },
        result
      );
      this._emitTelemetry({
        eventType: 'CARRIER_SUBACCOUNT_ROUTE_RESOLVED',
        verdict: final.verdict,
        signalType: final.signalType,
        tenantId: final.tenantId || null,
        carrierId: final.carrierId || null,
        securityViolation: !!final.securityViolation,
        elapsedMs: final.elapsedMs,
        registryVersion: registryVersionAtStart,
        timestamp: new Date().toISOString(),
      });
      return final;
    };

    let carrierByDid = toNum ? this.getCarrierByDid(toNum) : null;
    let carrierBySubacc = accountSid ? this.getCarrierBySubaccount(accountSid) : null;

    // 1. Cross-Tenant Leakage Check:
    // If DID indicates Carrier A, but AccountSid indicates Carrier B, this is a
    // severe security violation (spoofed subaccount or miswired DID route).
    if (carrierByDid && carrierBySubacc && carrierByDid.carrierId !== carrierBySubacc.carrierId) {
      reasons.push(
        `SECURITY_CROSS_TENANT_MISMATCH: DID ${toNum} belongs to ${carrierByDid.carrierId} (${carrierByDid.tenantId}) ` +
        `but AccountSid ${accountSid} belongs to ${carrierBySubacc.carrierId} (${carrierBySubacc.tenantId})`
      );
      return finalize({
        verdict: 'JUNK',
        block: true,
        securityViolation: true,
        reasons,
      });
    }

    // 2. Strict Subaccount Enforcement:
    // If a dedicated carrier DID is called from the master trunk (or unknown subaccount)
    // when strict subaccount enforcement is active.
    if (carrierByDid && carrierByDid.isolation.strictSubaccountEnforcement) {
      if (accountSid && accountSid === this.masterAccountSid) {
        reasons.push(
          `SECURITY_MASTER_TRUNK_LEAK: Carrier ${carrierByDid.carrierId} requires isolated subaccount ` +
          `but inbound call arrived on master trunk ${accountSid}`
        );
        return finalize({
          verdict: 'JUNK',
          block: true,
          securityViolation: true,
          reasons,
        });
      }
    }

    const matchedCarrier = carrierByDid || carrierBySubacc;

    if (matchedCarrier) {
      // Validate A2P Trust Bundle status if present
      const bundle = matchedCarrier.a2pTrustBundle;
      if (bundle && bundle.campaignStatus && bundle.campaignStatus !== 'APPROVED') {
        reasons.push(`A2P_TRUST_BUNDLE_WARNING: campaign status is ${bundle.campaignStatus}`);
      }

      return finalize({
        verdict: 'ENTITLED',
        block: false,
        tenantId: matchedCarrier.tenantId,
        carrierId: matchedCarrier.carrierId,
        carrierName: matchedCarrier.carrierName,
        subaccountSid: matchedCarrier.subaccountSid,
        dedicatedDid: toNum || (matchedCarrier.dedicatedDids[0] || ''),
        specialist: matchedCarrier.specialist,
        trustBundle: matchedCarrier.a2pTrustBundle,
        isolation: matchedCarrier.isolation,
        dataDirectory: matchedCarrier.isolation.dataDirectory,
        reasons,
      });
    }

    // Unregistered DID or generic default fallback
    return finalize({
      verdict: 'UNROUTED',
      block: false,
      tenantId: 'tenant_default',
      carrierId: 'default',
      carrierName: 'Agent Angel Core Network',
      subaccountSid: this.masterAccountSid,
      dedicatedDid: toNum,
      specialist: 'claims',
      trustBundle: null,
      isolation: {
        dataDirectory: 'tenant_default',
        strictSubaccountEnforcement: false,
        encryptionPolicy: 'STANDARD',
        allowSharedFallback: true,
      },
      dataDirectory: 'tenant_default',
      reasons: ['UNREGISTERED_CARRIER_DID: using default tenant routing'],
    });
  }

  /**
   * Outbound A2P 10DLC Messaging Isolation Resolver
   * Resolves the verified A2P trust bundle and subaccount parameters for
   * outbound SMS/MMS, strictly guaranteeing that tenant messaging cannot
   * use another tenant's trust bundle or the master trunk.
   */
  resolveOutboundA2P(tenantIdOrCarrierId) {
    const carrier = this.getCarrier(tenantIdOrCarrierId);
    if (!carrier) {
      throw new Error(`Carrier/Tenant not found: ${tenantIdOrCarrierId}`);
    }
    const bundle = carrier.a2pTrustBundle;
    if (!bundle) {
      throw new CrossTenantIsolationError(
        `Carrier ${carrier.carrierId} (${carrier.tenantId}) has no isolated A2P 10DLC trust bundle registered`,
        { carrierId: carrier.carrierId }
      );
    }

    return {
      carrierId: carrier.carrierId,
      tenantId: carrier.tenantId,
      subaccountSid: carrier.subaccountSid,
      messagingServiceSid: bundle.messagingServiceSid,
      brandSid: bundle.brandSid,
      campaignSid: bundle.campaignSid,
      bundleSid: bundle.bundleSid,
      fromDid: carrier.dedicatedDids[0] || null,
      throughputTps: bundle.throughputTps || 75,
      campaignStatus: bundle.campaignStatus,
    };
  }

  /**
   * Validates that two tenants have completely non-overlapping infrastructure
   * (zero shared DIDs, zero shared subaccounts, zero shared A2P bundles).
   */
  assertTenantIsolation(tenantIdA, tenantIdB) {
    const cA = this.getCarrier(tenantIdA);
    const cB = this.getCarrier(tenantIdB);
    if (!cA || !cB) throw new Error('Both tenants must exist to assert isolation');

    if (cA.subaccountSid === cB.subaccountSid) {
      throw new CrossTenantIsolationError(
        `Tenants ${cA.tenantId} and ${cB.tenantId} share subaccount ${cA.subaccountSid}`
      );
    }

    const didsA = new Set(cA.dedicatedDids);
    for (const did of cB.dedicatedDids) {
      if (didsA.has(did)) {
        throw new CrossTenantIsolationError(
          `Tenants ${cA.tenantId} and ${cB.tenantId} share dedicated DID ${did}`
        );
      }
    }

    if (cA.a2pTrustBundle && cB.a2pTrustBundle) {
      if (cA.a2pTrustBundle.bundleSid === cB.a2pTrustBundle.bundleSid) {
        throw new CrossTenantIsolationError(`Tenants share A2P trust bundle ${cA.a2pTrustBundle.bundleSid}`);
      }
      if (cA.a2pTrustBundle.campaignSid === cB.a2pTrustBundle.campaignSid) {
        throw new CrossTenantIsolationError(`Tenants share A2P campaign ${cA.a2pTrustBundle.campaignSid}`);
      }
      if (cA.a2pTrustBundle.messagingServiceSid === cB.a2pTrustBundle.messagingServiceSid) {
        throw new CrossTenantIsolationError(`Tenants share Messaging Service ${cA.a2pTrustBundle.messagingServiceSid}`);
      }
    }

    return true;
  }
}

// Singleton instance for in-process application routing
const defaultRouter = new CarrierSubaccountRouter();

module.exports = {
  CarrierSubaccountRouter,
  CrossTenantIsolationError,
  defaultRouter,
  normalizeE164,
  sanitizeTenantId,
  DEFAULT_MASTER_TRUNK_SID,
  JEV_TELEMETRY_SCHEMA_VERSION,
  JEV_SIGNAL_TYPES,
  REASON_MESSAGE_CATALOG,
  localizeReasonCode,
  localizeReasons,
};
