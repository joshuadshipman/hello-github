// api/signup.js — Series C Trades Contractor Sign-Up & Recurring Subscription Checkout Bridge
// Hardened for LC-CHECKOUT-CONSENT-WEBHOOK-SAGA-02:
//   - Strict Series C recurring Price ID isolation (never Series D payment links)
//   - Rejects client priceCents/priceUsd overrides
//   - Captures & hashes pre-checkout TOS/B2B MSA/ROSCA/two-party recording consent
//   - Fails closed (no fake #stripe-checkout-ready HTTP 200 error masking)
'use strict';

const fs = require('fs');
const path = require('path');
const { resolveCheckoutConfig, callStripeCreateSession, SERIES_C_TRADES_TIERS } = require('./create-checkout-session');

const REPO = 'joshuadshipman/dhv-leads';
const ALLOWED_TRADES = new Set(['plumbing', 'hvac', 'roofing', 'electrical']);

function sanitizeText(value, maxLen = 256) {
  // eslint-disable-next-line no-control-regex
  return String(value || '').replace(/[\x00-\x1F\x7F\u001b]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Allow', 'POST');
    return res.end(JSON.stringify({ ok: false, error: 'method_not_allowed' }));
  }

  let body = req.body;
  if (body == null) {
    let raw = '';
    try {
      for await (const chunk of req) raw += chunk;
      body = JSON.parse(raw);
    } catch (_) { body = null; }
  } else if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (_) { body = null; }
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_json' }));
  }

  if (body.priceCents !== undefined || body.priceUsd !== undefined || body.amountCents !== undefined) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, code: 'CLIENT_PRICE_OVERRIDE_FORBIDDEN', error: 'client_price_override_forbidden' }));
  }

  const business = sanitizeText(body.business || body.businessName, 256);
  if (!business) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'missing_business' }));
  }

  const trade = sanitizeText(body.trade, 40).toLowerCase();
  if (!trade || !ALLOWED_TRADES.has(trade)) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_trade' }));
  }

  const email = sanitizeText(body.email, 320).toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_email' }));
  }

  const rawTier = sanitizeText(body.tier || 'standard_249', 64).toLowerCase();
  const tier = Object.prototype.hasOwnProperty.call(SERIES_C_TRADES_TIERS, rawTier) ? rawTier : 'standard_249';
  const rawZips = Array.isArray(body.serviceZips) ? body.serviceZips : sanitizeText(body.serviceZips || '', 200).split(',');
  const serviceZips = rawZips.map((z) => sanitizeText(z, 16)).filter(Boolean).slice(0, 25);
  const escalationPhone = sanitizeText(body.escalationPhone || body.phone || '', 64);
  const allowedWebchatModes = new Set(['concierge_install', 'signon_bonus_website', 'self_embed']);
  const rawWebchatMode = sanitizeText(body.webchatMode || (body.signOnBonusWebsite ? 'signon_bonus_website' : 'concierge_install'), 48).toLowerCase();
  const webchatMode = allowedWebchatModes.has(rawWebchatMode) ? rawWebchatMode : 'concierge_install';
  const websiteUrl = sanitizeText(body.websiteUrl || body.website || '', 256);
  const signOnBonusWebsite = Boolean(body.signOnBonusWebsite || webchatMode === 'signon_bonus_website' || !websiteUrl);
  const rawDiagFee = Number(body.diagnosticFeeUsd !== undefined ? body.diagnosticFeeUsd : 0);
  const diagnosticFeeUsd = Number.isFinite(rawDiagFee) ? Math.min(500, Math.max(0, Math.round(rawDiagFee))) : 0;
  const precallDossierId = sanitizeText(body.precallDossierId || '', 64);

  const fileName = new Date().toISOString().replace(/[:.]/g, '-') + '-' + Math.random().toString(36).slice(2, 8) + '.json';

  let checkoutCfg;
  try {
    checkoutCfg = resolveCheckoutConfig({
      series: 'Series_C',
      tier,
      trade,
      businessName: business,
      buyerEmail: email,
      escalationPhone,
      serviceZips,
      signupId: fileName,
      consent: body.consent || {
        tosAccepted: body.tosAccepted,
        b2bMsaAccepted: body.b2bMsaAccepted,
        roscaAutoRenewAccepted: body.roscaAutoRenewAccepted,
        twoPartyRecordingAccepted: body.twoPartyRecordingAccepted
      }
    }, {
      ip: String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0],
      userAgent: String((req.headers && req.headers['user-agent']) || '')
    });
  } catch (err) {
    res.statusCode = err.statusCode || 400;
    return res.end(JSON.stringify({ ok: false, code: err.code || 'INVALID_SIGNUP', error: err.message }));
  }

  const signup = {
    ts: new Date().toISOString(),
    series: 'Series_C',
    form: 'trades-signup',
    business,
    trade,
    tier,
    stripePriceId: checkoutCfg.stripePriceId,
    amountCents: checkoutCfg.amountCents,
    trialDays: checkoutCfg.trialDays,
    consentHash: checkoutCfg.consentHash,
    consentCapturedAt: checkoutCfg.consentRecord.capturedAt,
    contact: sanitizeText(body.contact, 128),
    email,
    phone: escalationPhone,
    escalationPhone,
    serviceZips,
    webchatMode,
    websiteUrl,
    signOnBonusWebsite,
    diagnosticFeeUsd,
    precallDossierId,
    language: sanitizeText(body.language || 'en', 16) || 'en',
    page: sanitizeText(body.page || '/onboarding', 256),
    ip: sanitizeText(String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0], 64),
    ua: sanitizeText((req.headers && req.headers['user-agent']) || '', 256)
  };

  let checkout_url = null;
  let checkout_mode = 'stripe_checkout_required';
  const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (/^sk_(live|test)_[0-9a-zA-Z]{24,}$/.test(stripeKey)) {
    try {
      const origin = body.originUrl || (req.headers && req.headers.host ? `https://${req.headers.host}` : 'https://aaio-trades-uat-deploy.vercel.app');
      const stripeSession = await callStripeCreateSession(stripeKey, checkoutCfg, origin);
      if (stripeSession && stripeSession.checkoutUrl) {
        checkout_url = stripeSession.checkoutUrl;
        checkout_mode = stripeSession.mode;
      }
    } catch (err) {
      res.statusCode = 502;
      return res.end(JSON.stringify({ ok: false, code: 'STRIPE_UPSTREAM_ERROR', error: err && err.message }));
    }
  } else {
    checkout_url = `/onboarding?signup_id=${encodeURIComponent(fileName)}&trade=${encodeURIComponent(trade)}&tier=${encodeURIComponent(tier)}&consent_hash=${encodeURIComponent(checkoutCfg.consentHash)}`;
    checkout_mode = 'staged_series_c_subscription';
  }

  let persistence = 'salvage_log';
  const localDir = process.env.LEADS_LOCAL_DIR;
  if (localDir) {
    try {
      fs.mkdirSync(localDir, { recursive: true });
      fs.writeFileSync(path.join(localDir, 'signup_' + fileName), JSON.stringify(signup, null, 2));
      persistence = 'local_disk';
    } catch (_) {
      res.statusCode = 502;
      return res.end(JSON.stringify({ ok: false, error: 'store_failed' }));
    }
    res.statusCode = 200;
    return res.end(JSON.stringify({
      ok: true,
      id: fileName,
      series: 'Series_C',
      trade,
      tier,
      stripePriceId: checkoutCfg.stripePriceId,
      amountCents: checkoutCfg.amountCents,
      trialDays: checkoutCfg.trialDays,
      consentHash: checkoutCfg.consentHash,
      webchatMode,
      signOnBonusWebsite,
      diagnosticFeeUsd,
      checkout_mode,
      checkout_url,
      persistence
    }));
  }

  const token = process.env.LEADS_GITHUB_TOKEN;
  if (!token) {
    res.statusCode = 200;
    return res.end(JSON.stringify({
      ok: true,
      id: fileName,
      series: 'Series_C',
      trade,
      tier,
      stripePriceId: checkoutCfg.stripePriceId,
      amountCents: checkoutCfg.amountCents,
      trialDays: checkoutCfg.trialDays,
      consentHash: checkoutCfg.consentHash,
      webchatMode,
      signOnBonusWebsite,
      diagnosticFeeUsd,
      checkout_mode,
      checkout_url,
      persistence
    }));
  }

  const ghPath = 'signups/trades/' + fileName;
  try {
    const gh = await fetch('https://api.github.com/repos/' + REPO + '/contents/' + ghPath, {
      method: 'PUT',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'aaio-trades-uat-signup',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: 'signup: ' + signup.trade + ' ' + signup.tier + ' ' + signup.business + ' ' + signup.email,
        content: Buffer.from(JSON.stringify(signup, null, 2), 'utf8').toString('base64')
      })
    });
    if (gh.status !== 201) {
      res.statusCode = 502;
      return res.end(JSON.stringify({ ok: false, error: 'store_failed' }));
    }
    persistence = 'github_leads';
  } catch (_) {
    res.statusCode = 502;
    return res.end(JSON.stringify({ ok: false, error: 'store_failed' }));
  }

  res.statusCode = 200;
  return res.end(JSON.stringify({
    ok: true,
    id: fileName,
    series: 'Series_C',
    trade,
    tier,
    stripePriceId: checkoutCfg.stripePriceId,
    amountCents: checkoutCfg.amountCents,
    trialDays: checkoutCfg.trialDays,
    consentHash: checkoutCfg.consentHash,
    checkout_mode,
    checkout_url,
    persistence
  }));
};
