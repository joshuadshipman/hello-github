#!/usr/bin/env node
'use strict';
/**
 * create-checkout-session.selftest.js
 * ===================================
 * Unit & integration self-test for AgentAngel.io /dev & Series C Trades Stripe Checkout Session endpoint.
 */

const assert = require('assert');
const handler = require('./create-checkout-session');
const { resolveCheckoutConfig, LIVE_STRIPE_LINKS, SERIES_C_TRADES_TIERS } = handler;

function makeMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; }
  };
}

async function runTests() {
  // 1. Live Stripe Payment Link fast-path + saas_starter typo fix check
  assert.strictEqual(LIVE_STRIPE_LINKS['saas_starter'], 'https://buy.stripe.com/dRmdRb0BZgu030I8xd8IW3w');
  const cfgLive = resolveCheckoutConfig({ skuId: 'SERIESD-LIVE-01', title: 'Micro-SaaS Production Starter', priceUsd: 49 });
  assert.strictEqual(cfgLive.directStripeUrl, 'https://buy.stripe.com/dRmdRb0BZgu030I8xd8IW3w');
  assert.strictEqual(cfgLive.amountCents, 4900);
  assert.strictEqual(cfgLive.creditVoucher, 'CREDIT100-SERIESDLIVE01');

  // 2. Pick-3 Bundle ($97) pricing + SMBACCEL15 15% promo code
  const cfgBundle = resolveCheckoutConfig({
    skuId: 'OPP-SD-033',
    title: 'AI-Powered Micro-SaaS Lead Generation',
    purchaseMode: 'pick3_bundle',
    coupon: 'SMBACCEL15'
  });
  assert.strictEqual(cfgBundle.discountApplied, true);
  assert.strictEqual(cfgBundle.amountCents, Math.round(9700 * 0.85));

  // 3. Consulting Custom Build ($297) mode
  const cfgConsult = resolveCheckoutConfig({
    skuId: 'CAND-EPROD-08',
    title: 'n8n Agency Blueprint Library',
    purchaseMode: 'consulting_297',
    customNotes: 'Need HubSpot + Jobber webhook integration'
  });
  assert.strictEqual(cfgConsult.amountCents, 29700);
  assert.strictEqual(cfgConsult.metadata.purchase_mode, 'consulting_297');

  // 4. Series C Trades Subscription Config ($249/mo + 14-day trial, zero Series D link leak)
  assert.ok(SERIES_C_TRADES_TIERS.standard_249);
  const cfgTrades = resolveCheckoutConfig({
    series: 'Series_C',
    tier: 'standard_249',
    trade: 'plumbing',
    businessName: 'Texoma Pro Plumbing LLC',
    buyerEmail: 'owner@texomaplumbing.com',
    escalationPhone: '+19403221100',
    serviceZips: ['76301', '76302'],
    consent: { tosAccepted: true, b2bMsaAccepted: true, roscaAutoRenewAccepted: true, twoPartyRecordingAccepted: true }
  });
  assert.strictEqual(cfgTrades.series, 'Series_C');
  assert.strictEqual(cfgTrades.mode, 'subscription');
  assert.strictEqual(cfgTrades.amountCents, 24900);
  assert.strictEqual(cfgTrades.trialDays, 14);
  assert.strictEqual(cfgTrades.directStripeUrl, null);
  assert.strictEqual(cfgTrades.metadata.serviceZips, '76301,76302');

  // 5. HTTP Handler POST (Series D & Series C) and 405 Method Guard
  const res405 = makeMockRes();
  await handler({ method: 'GET' }, res405);
  assert.strictEqual(res405.statusCode, 405);

  const res200 = makeMockRes();
  await handler({
    method: 'POST',
    body: { skuId: 'OPP-SD-008', title: 'One-Click Background Remover API', priceUsd: 49, purchaseMode: 'standalone' }
  }, res200);
  assert.strictEqual(res200.statusCode, 200);
  assert.strictEqual(res200.body.ok, true);
  assert.strictEqual(res200.body.creditVoucher, 'CREDIT100-OPPSD008');

  const resTrades = makeMockRes();
  await handler({
    method: 'POST',
    body: { series: 'Series_C', tier: 'team_axirate_449', trade: 'hvac', businessName: 'Lone Star HVAC' }
  }, resTrades);
  assert.strictEqual(resTrades.statusCode, 200);
  assert.strictEqual(resTrades.body.ok, true);
  assert.strictEqual(resTrades.body.series, 'Series_C');
  assert.strictEqual(resTrades.body.amountCents, 29900);

  console.log('[PASS] create-checkout-session.selftest.js verified (Series D + Series C subscription assertions passed).');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
