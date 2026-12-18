'use strict';
/**
 * create-checkout-session.js
 * ==========================
 * Series C & Series D | AgentAngel.io /dev Backside Storefront & Trades Subscriptions
 * Hardened for LC-CHECKOUT-CONSENT-WEBHOOK-SAGA-02:
 *   1. Strict server-side SKU isolation: Series C recurring Stripe Price IDs
 *      ($99/$249/$449 + 14d trial per PRICING_SOT.json) isolated from Series D one-time ZIP links.
 *   2. Blocks client `priceCents` / `priceUsd` overrides (`400 CLIENT_PRICE_OVERRIDE_FORBIDDEN`).
 *   3. Eliminates `#stripe-checkout-ready` HTTP 200 error masking (fails closed HTTP 503).
 *   4. Canonical `saas_starter` Stripe link (`dRmdRb0BZgu030I8xd8IW3w`, zero typo).
 *   5. Pre-checkout statutory consent capture & SHA-256 consent hash logging
 *      (TOS, B2B MSA, ROSCA auto-renew, and two-party call recording disclosures).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');
const querystring = require('querystring');

const LIVE_STRIPE_LINKS = Object.freeze({
  'SERIESD-LIVE-01': 'https://buy.stripe.com/dRmdRb0BZgu030I8xd8IW3w',
  'saas_starter': 'https://buy.stripe.com/dRmdRb0BZgu030I8xd8IW3w',
  'SERIESD-LIVE-02': 'https://buy.stripe.com/00w14pfwT91y58QfZF8IW3z',
  'rate_limiter': 'https://buy.stripe.com/00w14pfwT91y58QfZF8IW3z',
  'SERIESD-LIVE-04': 'https://buy.stripe.com/14AdRb1G37Xuata6p58IW3x',
  'prompt_mastery': 'https://buy.stripe.com/14AdRb1G37Xuata6p58IW3x'
});

function loadPricingSotDefaults() {
  const candidates = [
    path.resolve(__dirname, '..', '..', '..', 'Trades_And_Services', 'Plumbing', '04_Sales_Pipelines', 'PRICING_SOT.json'),
    path.resolve(process.cwd(), 'DHV CORP', 'Series_C', 'Trades_And_Services', 'Plumbing', '04_Sales_Pipelines', 'PRICING_SOT.json')
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const sot = JSON.parse(fs.readFileSync(p, 'utf8'));
        const byId = {};
        for (const t of sot.tiers || []) {
          if (t && t.id && typeof t.monthlyUsd === 'number') byId[t.id] = Math.round(t.monthlyUsd * 100);
        }
        return {
          foundingCents: byId.intro_first_30_days || 9900,
          standardCents: byId.single_smb_plumber_no_axirate || 24900,
          teamCents: byId.plumber_plus_office_axirate || 44900,
          trialDays: (sot.terms && typeof sot.terms.trial_days === 'number') ? sot.terms.trial_days : 14
        };
      }
    } catch (_) { /* fall through to PRICING_SOT fallback */ }
  }
  return { foundingCents: 9900, standardCents: 24900, teamCents: 44900, trialDays: 14 };
}

const SOT_DEFAULTS = loadPricingSotDefaults();

const LEGACY_TIER_ALIASES = Object.freeze({
  solo_199: 'standard_249',
  pro_24_7_fsm: 'standard_249',
  growth_299: 'standard_249',
  founding_contractor_pilot: 'founding_99',
  starter_after_hours: 'founding_99',
  call_center_pro_axirate: 'team_axirate_449'
});

const SERIES_C_TRADES_TIERS = Object.freeze({
  founding_99: Object.freeze({
    tierId: 'founding_99',
    sotTierId: 'intro_first_30_days',
    stripePriceId: process.env.STRIPE_PRICE_SERIES_C_FOUNDING_99 || 'price_series_c_founding_99_monthly',
    amountCents: SOT_DEFAULTS.foundingCents,
    recurring: true,
    trialDays: SOT_DEFAULTS.trialDays,
    label: 'AgentAngel.io Founding Plumber Plan ($99/mo Promo · Add-Ons Included on Call #1)'
  }),
  standard_249: Object.freeze({
    tierId: 'standard_249',
    sotTierId: 'single_smb_plumber_no_axirate',
    stripePriceId: process.env.STRIPE_PRICE_SERIES_C_STANDARD_249 || 'price_series_c_standard_249_monthly',
    amountCents: SOT_DEFAULTS.standardCents,
    recurring: true,
    trialDays: SOT_DEFAULTS.trialDays,
    label: 'AgentAngel.io Plumbing Standard Plan ($249/mo · Single Plumber · No AxiRate)'
  }),
  team_axirate_449: Object.freeze({
    tierId: 'team_axirate_449',
    sotTierId: 'plumber_plus_office_axirate',
    stripePriceId: process.env.STRIPE_PRICE_SERIES_C_TEAM_AXIRATE_449 || 'price_series_c_team_axirate_449_monthly',
    amountCents: SOT_DEFAULTS.teamCents,
    recurring: true,
    trialDays: SOT_DEFAULTS.trialDays,
    label: 'AgentAngel.io Team + AxiRate Plan ($449/mo · Plumber + Office CSR QA)'
  }),
  plumbing_missed_call_kit: Object.freeze({
    tierId: 'plumbing_missed_call_kit',
    stripePriceId: process.env.STRIPE_PRICE_SERIES_C_PLUMB_KIT_49 || 'price_series_c_plumbing_kit_49',
    amountCents: 4900,
    recurring: false,
    trialDays: 0,
    label: 'Plumbing Missed-Call & Margin Diagnostic Kit ($49 One-Time)'
  })
});

const SERIES_D_ONE_TIME_CATALOG = Object.freeze({
  saas_starter: Object.freeze({ skuId: 'saas_starter', amountCents: 4900, title: 'Zero-Dependency Micro-SaaS Production Starter for Node.js', paymentLink: LIVE_STRIPE_LINKS.saas_starter }),
  'SERIESD-LIVE-01': Object.freeze({ skuId: 'saas_starter', amountCents: 4900, title: 'Zero-Dependency Micro-SaaS Production Starter for Node.js', paymentLink: LIVE_STRIPE_LINKS.saas_starter }),
  rate_limiter: Object.freeze({ skuId: 'rate_limiter', amountCents: 2900, title: 'Zero-Dependency API Rate Limiter for Node.js', paymentLink: LIVE_STRIPE_LINKS.rate_limiter }),
  'SERIESD-LIVE-02': Object.freeze({ skuId: 'rate_limiter', amountCents: 2900, title: 'Zero-Dependency API Rate Limiter for Node.js', paymentLink: LIVE_STRIPE_LINKS.rate_limiter }),
  prompt_mastery: Object.freeze({ skuId: 'prompt_mastery', amountCents: 4900, title: '50 Production-Grade AI Prompts for Software Engineers', paymentLink: LIVE_STRIPE_LINKS.prompt_mastery }),
  'SERIESD-LIVE-04': Object.freeze({ skuId: 'prompt_mastery', amountCents: 4900, title: '50 Production-Grade AI Prompts for Software Engineers', paymentLink: LIVE_STRIPE_LINKS.prompt_mastery })
});

const PURCHASE_MODE_PRICING = Object.freeze({
  standalone: null,
  bogo_trial: null,
  pick3_bundle: 9700,
  consulting_147: 14700,
  consulting_297: 29700,
  consulting_497: 49700
});

function sanitizeStr(v, maxLen = 256) {
  // eslint-disable-next-line no-control-regex
  return String(v || '').replace(/[\x00-\x1F\x7F\u001b]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function makeHttpError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

/**
 * Validates and hashes pre-checkout statutory consent (TOS, B2B MSA, ROSCA
 * auto-renewal, and two-party call recording notice).
 */
function captureStatutoryConsent(body = {}, { series = 'Series_C', recurring = true, ip = '', userAgent = '', consentLogPath = null } = {}) {
  const c = (body && body.consent && typeof body.consent === 'object') ? body.consent : body;
  const tosAccepted = c.tosAccepted === true;
  const b2bMsaAccepted = c.b2bMsaAccepted === true;
  const roscaAutoRenewAccepted = c.roscaAutoRenewAccepted === true;
  const twoPartyRecordingAccepted = c.twoPartyRecordingAccepted === true;

  const missing = [];
  if (!tosAccepted) missing.push('tosAccepted');
  if (!b2bMsaAccepted) missing.push('b2bMsaAccepted');
  if (series === 'Series_C' && recurring && !roscaAutoRenewAccepted) missing.push('roscaAutoRenewAccepted');
  if (series === 'Series_C' && recurring && !twoPartyRecordingAccepted) missing.push('twoPartyRecordingAccepted');

  if (missing.length > 0) {
    throw makeHttpError(400, 'STATUTORY_CONSENT_REQUIRED', `Missing required pre-checkout statutory consents: ${missing.join(', ')}`);
  }

  const capturedAt = new Date().toISOString();
  const payload = {
    schemaVersion: '1.0.0-STATUTORY-CONSENT',
    series,
    recurring: Boolean(recurring),
    buyerEmail: sanitizeStr(body.buyerEmail || body.email || '', 320).toLowerCase(),
    tosAccepted,
    b2bMsaAccepted,
    roscaAutoRenewAccepted,
    twoPartyRecordingAccepted,
    tosVersion: sanitizeStr(c.tosVersion || '2026-11-v1', 32),
    msaVersion: sanitizeStr(c.msaVersion || '2026-11-v1', 32),
    ip: sanitizeStr(ip || c.ip || '', 64),
    userAgent: sanitizeStr(userAgent || c.userAgent || '', 256),
    capturedAt
  };
  const consentHash = crypto.createHash('sha256')
    .update(JSON.stringify(payload, Object.keys(payload).sort()), 'utf8')
    .digest('hex');

  const record = { ...payload, consentHash };
  const targetLog = consentLogPath || process.env.DHV_CONSENT_LOG_PATH || null;
  if (targetLog) {
    fs.mkdirSync(path.dirname(targetLog), { recursive: true });
    fs.appendFileSync(targetLog, JSON.stringify(record) + '\n', 'utf8');
  }
  return record;
}

function resolveCheckoutConfig(body = {}, opts = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw makeHttpError(400, 'INVALID_BODY', 'Invalid request body: expected JSON object');
  }

  // Hard-block client-supplied price overrides on EVERY checkout path!
  if (body.priceCents !== undefined || body.priceUsd !== undefined || body.unitAmount !== undefined || body.amountCents !== undefined) {
    throw makeHttpError(400, 'CLIENT_PRICE_OVERRIDE_FORBIDDEN', 'Client-supplied price fields (priceCents/priceUsd/amountCents) are strictly forbidden; pricing is resolved strictly server-side.');
  }

  const requestedSeries = sanitizeStr(body.series || '', 32);
  const rawRequestedTier = sanitizeStr(body.tier || '', 64).toLowerCase();
  const requestedTier = LEGACY_TIER_ALIASES[rawRequestedTier] || rawRequestedTier;
  const rawSkuId = sanitizeStr(body.skuId || body.sku || '', 80);
  const normalizedSkuTier = LEGACY_TIER_ALIASES[rawSkuId.toLowerCase()] || rawSkuId;
  const tierKey = Object.prototype.hasOwnProperty.call(SERIES_C_TRADES_TIERS, requestedTier)
    ? requestedTier
    : (Object.prototype.hasOwnProperty.call(SERIES_C_TRADES_TIERS, normalizedSkuTier) ? normalizedSkuTier : null);

  if (requestedSeries === 'Series_C' || tierKey) {
    // Reject cross-wiring Series D SKUs onto Series C checkout!
    if (requestedSeries === 'Series_C' && rawSkuId && Object.prototype.hasOwnProperty.call(SERIES_D_ONE_TIME_CATALOG, rawSkuId)) {
      throw makeHttpError(400, 'CROSS_SERIES_SKU_MISMATCH', `Series D SKU "${rawSkuId}" cannot be checked out on a Series C subscription path.`);
    }
    const chosenKey = tierKey || 'standard_249';
    const tierCfg = SERIES_C_TRADES_TIERS[chosenKey];
    const consentRecord = captureStatutoryConsent(body, {
      series: 'Series_C',
      recurring: tierCfg.recurring,
      ip: opts.ip,
      userAgent: opts.userAgent,
      consentLogPath: opts.consentLogPath
    });

    const trade = sanitizeStr(body.trade || 'plumbing', 40).toLowerCase() || 'plumbing';
    const businessName = sanitizeStr(body.businessName || body.business || '', 160);
    const buyerEmail = body.buyerEmail || body.email ? sanitizeStr(body.buyerEmail || body.email, 320).toLowerCase() : undefined;
    const escalationPhone = sanitizeStr(body.escalationPhone || body.phone || '', 40);
    const rawZips = Array.isArray(body.serviceZips) ? body.serviceZips.join(',') : sanitizeStr(body.serviceZips || '', 200);
    const serviceZips = rawZips.split(',').map((z) => z.trim()).filter(Boolean).slice(0, 25).join(',');
    const trialDays = tierCfg.trialDays; // Strictly server-side trial policy (no client override)
    const mode = tierCfg.recurring ? 'subscription' : 'payment';
    const signupId = sanitizeStr(body.signupId || '', 80);

    const metadata = {
      series: 'Series_C',
      trade,
      tier: chosenKey,
      stripe_price_id: tierCfg.stripePriceId,
      businessName: businessName || 'Pending Onboarding',
      escalationPhone,
      serviceZips,
      signupId,
      trial_days: String(trialDays),
      consent_hash: consentRecord.consentHash,
      consent_captured_at: consentRecord.capturedAt,
      credit_voucher_code: chosenKey === 'plumbing_missed_call_kit' ? 'CREDIT100-PLUMBINGKIT49' : ''
    };

    return {
      series: 'Series_C',
      mode,
      skuId: chosenKey,
      tier: chosenKey,
      stripePriceId: tierCfg.stripePriceId,
      trade,
      businessName,
      escalationPhone,
      serviceZips,
      trialDays,
      title: tierCfg.label,
      purchaseMode: mode,
      buyerEmail,
      companionDomain: 'AgentAngel.io',
      amountCents: tierCfg.amountCents,
      currency: 'usd',
      discountApplied: false,
      consentHash: consentRecord.consentHash,
      consentRecord,
      creditVoucher: metadata.credit_voucher_code || `TRIAL14-${chosenKey.toUpperCase()}`,
      bogoVoucher: '',
      directStripeUrl: null,
      metadata
    };
  }

  const skuId = rawSkuId;
  if (!skuId) {
    throw makeHttpError(400, 'MISSING_SKU_ID', 'Missing required field: skuId');
  }
  if (!Object.prototype.hasOwnProperty.call(SERIES_D_ONE_TIME_CATALOG, skuId)) {
    throw makeHttpError(400, 'UNKNOWN_SERIES_D_SKU', `Unknown or unpriced Series D SKU: ${skuId}`);
  }

  const catalogEntry = SERIES_D_ONE_TIME_CATALOG[skuId];
  const consentRecord = captureStatutoryConsent(body, {
    series: 'Series_D',
    recurring: false,
    ip: opts.ip,
    userAgent: opts.userAgent,
    consentLogPath: opts.consentLogPath
  });

  const title = catalogEntry.title;
  const purchaseMode = sanitizeStr(body.purchaseMode || 'standalone', 40).toLowerCase();
  const buyerEmail = body.buyerEmail ? sanitizeStr(body.buyerEmail, 320).toLowerCase() : undefined;
  const companionDomain = sanitizeStr(body.companionDomain || 'AgentAngel.io', 64);
  const customNotes = sanitizeStr(body.customNotes || '', 500);

  const overrideCents = PURCHASE_MODE_PRICING[purchaseMode];
  const finalAmountCents = typeof overrideCents === 'number' ? overrideCents : catalogEntry.amountCents;

  const coupon = sanitizeStr(body.coupon || '', 40).toUpperCase();
  const discountApplied = coupon === 'SMBACCEL15';
  const chargedCents = discountApplied ? Math.round(finalAmountCents * 0.85) : finalAmountCents;

  const cleanCode = catalogEntry.skuId.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const creditVoucher = `CREDIT100-${cleanCode}`;
  const bogoVoucher = `BOGO14-${cleanCode}`;

  const directStripeUrl = (purchaseMode === 'standalone' && !discountApplied && catalogEntry.paymentLink)
    ? catalogEntry.paymentLink
    : null;

  const metadata = {
    series: 'Series_D',
    sku_id: catalogEntry.skuId,
    product_title: title.slice(0, 120),
    purchase_mode: purchaseMode,
    credit_voucher_code: creditVoucher,
    bogo_voucher_code: bogoVoucher,
    companion_surface: companionDomain,
    consent_hash: consentRecord.consentHash,
    consent_captured_at: consentRecord.capturedAt,
    upgrade_credit_usd: String((chargedCents / 100).toFixed(2)),
    credit_redemption_terms: '100% credit toward Custom Consulting ($147-$497) or Month 2 of AgentAngel.io / AIAgentAngel.com',
    custom_scope_notes: customNotes
  };

  return {
    series: 'Series_D',
    mode: 'payment',
    skuId: catalogEntry.skuId,
    title,
    purchaseMode,
    buyerEmail,
    companionDomain,
    amountCents: chargedCents,
    currency: 'usd',
    discountApplied,
    consentHash: consentRecord.consentHash,
    consentRecord,
    creditVoucher,
    bogoVoucher,
    directStripeUrl,
    metadata
  };
}

function callStripeCreateSession(secretKey, cfg, originUrl) {
  return new Promise((resolve, reject) => {
    const baseOrigin = String(originUrl || 'https://aaio-trades-uat-deploy.vercel.app').replace(/\/+$/, '');
    const isSeriesC = cfg.series === 'Series_C';
    const isSub = isSeriesC && cfg.mode === 'subscription';

    const successUrl = isSeriesC
      ? `${baseOrigin}/onboarding?checkout=success&session_id={CHECKOUT_SESSION_ID}&trade=${encodeURIComponent(cfg.trade || 'plumbing')}&tier=${encodeURIComponent(cfg.tier || cfg.skuId)}`
      : `${baseOrigin}/dev/?checkout=success&sku=${encodeURIComponent(cfg.skuId)}&voucher=${encodeURIComponent(cfg.creditVoucher)}`;
    const cancelUrl = isSeriesC
      ? `${baseOrigin}/onboarding?checkout=cancelled&trade=${encodeURIComponent(cfg.trade || 'plumbing')}&tier=${encodeURIComponent(cfg.tier || cfg.skuId)}`
      : `${baseOrigin}/dev/?checkout=cancelled&sku=${encodeURIComponent(cfg.skuId)}`;

    const formParams = {
      'mode': isSub ? 'subscription' : 'payment',
      'payment_method_types[0]': 'card',
      'success_url': successUrl,
      'cancel_url': cancelUrl,
      'line_items[0][quantity]': '1'
    };

    if (isSeriesC && cfg.stripePriceId && /^price_/.test(cfg.stripePriceId) && process.env.STRIPE_USE_PRICE_IDS === '1') {
      formParams['line_items[0][price]'] = cfg.stripePriceId;
    } else {
      formParams['line_items[0][price_data][currency]'] = cfg.currency;
      formParams['line_items[0][price_data][unit_amount]'] = String(cfg.amountCents);
      formParams['line_items[0][price_data][product_data][name]'] = isSeriesC
        ? cfg.title
        : `${cfg.title} (${cfg.purchaseMode.toUpperCase()})`;
      formParams['line_items[0][price_data][product_data][description]'] = isSeriesC
        ? `24/7 First-Ring Bilingual Trade Dispatch (*72), Instant SMS Photo Capture & AxiRate QA for ${cfg.businessName || 'your shop'}.`
        : `Includes instant digital ZIP delivery + 100% Upgrade Credit Voucher (${cfg.creditVoucher}).`;
      if (isSub) {
        formParams['line_items[0][price_data][recurring][interval]'] = 'month';
      }
    }

    if (isSub) {
      if (cfg.trialDays > 0) {
        formParams['subscription_data[trial_period_days]'] = String(cfg.trialDays);
      }
      for (const [k, v] of Object.entries(cfg.metadata)) {
        if (v) formParams[`subscription_data[metadata][${k}]`] = String(v);
      }
    }

    if (cfg.buyerEmail) {
      formParams['customer_email'] = cfg.buyerEmail;
    }
    for (const [k, v] of Object.entries(cfg.metadata)) {
      if (v) formParams[`metadata[${k}]`] = String(v);
    }

    const postData = querystring.stringify(formParams);
    const req = https.request(
      'https://api.stripe.com/v1/checkout/sessions',
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(postData)
        },
        timeout: 12000
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => { raw += chunk; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(raw);
            if (res.statusCode >= 200 && res.statusCode < 300 && parsed.url) {
              resolve({ sessionId: parsed.id, checkoutUrl: parsed.url, mode: isSub ? 'stripe_live_subscription' : 'stripe_live_session' });
            } else {
              reject(new Error((parsed.error && parsed.error.message) || `Stripe HTTP ${res.statusCode}`));
            }
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  let body = req.body;
  if (!body || typeof body === 'string') {
    try {
      body = JSON.parse(body || '{}');
    } catch (_) {
      return res.status(400).json({ ok: false, error: 'Invalid JSON payload' });
    }
  }

  let cfg;
  try {
    cfg = resolveCheckoutConfig(body, {
      ip: req.headers && req.headers['x-forwarded-for'],
      userAgent: req.headers && req.headers['user-agent']
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      ok: false,
      code: err.code || 'INVALID_CHECKOUT_REQUEST',
      error: err.message
    });
  }

  if (cfg.directStripeUrl) {
    return res.status(200).json({
      ok: true,
      mode: 'stripe_payment_link',
      checkoutUrl: cfg.directStripeUrl,
      series: cfg.series,
      skuId: cfg.skuId,
      amountCents: cfg.amountCents,
      consentHash: cfg.consentHash,
      creditVoucher: cfg.creditVoucher,
      bogoVoucher: cfg.bogoVoucher,
      metadata: cfg.metadata
    });
  }

  const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!/^sk_(live|test)_[0-9a-zA-Z]{24,}$/.test(stripeKey)) {
    // Fail closed with HTTP 503 — NEVER return HTTP 200 with a fake hash anchor!
    return res.status(503).json({
      ok: false,
      code: 'CHECKOUT_PROVIDER_UNAVAILABLE',
      error: 'Stripe checkout provider is not configured for dynamic session creation.',
      series: cfg.series,
      skuId: cfg.skuId,
      consentHash: cfg.consentHash
    });
  }

  try {
    const session = await callStripeCreateSession(stripeKey, cfg, body.originUrl);
    return res.status(200).json({
      ok: true,
      mode: session.mode,
      sessionId: session.sessionId,
      checkoutUrl: session.checkoutUrl,
      series: cfg.series,
      skuId: cfg.skuId,
      stripePriceId: cfg.stripePriceId || null,
      amountCents: cfg.amountCents,
      consentHash: cfg.consentHash,
      creditVoucher: cfg.creditVoucher,
      bogoVoucher: cfg.bogoVoucher,
      metadata: cfg.metadata
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      code: 'STRIPE_UPSTREAM_ERROR',
      error: err.message || 'Stripe checkout session creation failed',
      series: cfg.series,
      skuId: cfg.skuId
    });
  }
}

module.exports = handler;
module.exports.handler = handler;
module.exports.resolveCheckoutConfig = resolveCheckoutConfig;
module.exports.captureStatutoryConsent = captureStatutoryConsent;
module.exports.callStripeCreateSession = callStripeCreateSession;
module.exports.LIVE_STRIPE_LINKS = LIVE_STRIPE_LINKS;
module.exports.SERIES_C_TRADES_TIERS = SERIES_C_TRADES_TIERS;
module.exports.SERIES_D_ONE_TIME_CATALOG = SERIES_D_ONE_TIME_CATALOG;
