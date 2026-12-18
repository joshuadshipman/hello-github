'use strict';
/**
 * api/billing-portal.js — Stripe Customer Billing Portal Session Generator
 * Enables Series C Trades customers to self-serve download PDF invoices,
 * update expired cards during dunning, or adjust billing while JD is away.
 */

const https = require('https');
const querystring = require('querystring');

function createStripeBillingPortalSession(secretKey, customerId, returnUrl) {
  return new Promise((resolve, reject) => {
    const postData = querystring.stringify({
      customer: customerId,
      return_url: returnUrl
    });

    const req = https.request(
      'https://api.stripe.com/v1/billing_portal/sessions',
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
        res.on('data', (c) => { raw += c; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(raw);
            if (res.statusCode >= 200 && res.statusCode < 300 && parsed.url) {
              resolve({ ok: true, id: parsed.id, url: parsed.url });
            } else {
              reject(new Error((parsed.error && parsed.error.message) || `Stripe HTTP ${res.statusCode}`));
            }
          } catch (err) {
            reject(err);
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
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.statusCode = 405;
    return res.end(JSON.stringify({ ok: false, error: 'method_not_allowed' }));
  }

  let body = req.body;
  if (body == null) {
    try {
      const raw = await new Promise((resolve, reject) => {
        let buf = '';
        req.on('data', (chunk) => { buf += chunk; });
        req.on('end', () => resolve(buf));
        req.on('error', reject);
      });
      body = JSON.parse(raw || '{}');
    } catch (_) {
      body = null;
    }
  } else if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (_) { body = null; }
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_json' }));
  }

  const customerId = String(body.customerId || '').trim();
  if (!/^cus_[A-Za-z0-9]{6,}$/.test(customerId)) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_customer_id' }));
  }

  const rawReturnUrl = String(body.returnUrl || 'https://aaio-trades-uat-deploy.vercel.app/onboarding').trim();
  let safeReturnUrl = 'https://aaio-trades-uat-deploy.vercel.app/onboarding';
  try {
    const parsedUrl = new URL(rawReturnUrl);
    if (parsedUrl.protocol === 'https:' || parsedUrl.hostname === 'localhost' || parsedUrl.hostname === '127.0.0.1') {
      safeReturnUrl = parsedUrl.toString();
    }
  } catch (_) {}

  const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!/^sk_(live|test)_[0-9a-zA-Z]{24,}$/.test(stripeKey)) {
    res.statusCode = 503;
    return res.end(JSON.stringify({ ok: false, error: 'stripe_key_not_configured' }));
  }

  try {
    const portalFn = req.__testPortalFactory || createStripeBillingPortalSession;
    const session = await portalFn(stripeKey, customerId, safeReturnUrl);
    res.statusCode = 200;
    return res.end(JSON.stringify({ ok: true, portalSessionId: session.id, url: session.url }));
  } catch (err) {
    res.statusCode = 502;
    return res.end(JSON.stringify({ ok: false, error: err && err.message ? err.message : 'portal_create_failed' }));
  }
}

module.exports = handler;
module.exports.handler = handler;
module.exports.createStripeBillingPortalSession = createStripeBillingPortalSession;
