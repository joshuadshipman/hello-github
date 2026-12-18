// api/confirm.js — Fail-closed post-checkout confirmation for Series C Trades
// Verifies Stripe checkout session via STRIPE_SECRET_KEY and registers deterministic tenant provisioning
// without violating Law T1.7/T1.32 dedicated DID isolation.
'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');

const REPO = 'joshuadshipman/dhv-leads';
const DEMO_REFERENCE_LINE = '+1 (754) 334-2877';

function isExplicitLocalMockAllowed() {
  const env = (process.env.NODE_ENV || process.env.VERCEL_ENV || '').trim().toLowerCase();
  return (env === 'test' || env === 'local') && process.env.ALLOW_MOCK_CONFIRM === 'true';
}

function verifyStripeSession(sessionId, key) {
  return new Promise((resolve) => {
    if (!key) {
      if (isExplicitLocalMockAllowed()) {
        return resolve({ ok: true, mock: true, paid: true });
      }
      return resolve({ ok: false, status: 503, error: 'stripe_key_not_configured' });
    }
    const req = https.get({
      host: 'api.stripe.com',
      path: '/v1/checkout/sessions/' + encodeURIComponent(sessionId),
      headers: { Authorization: 'Bearer ' + key },
      timeout: 10000
    }, res => {
      let b = '';
      res.on('data', d => b += d);
      res.on('end', () => {
        try {
          const session = JSON.parse(b);
          if (session.error) {
            resolve({ ok: false, status: 402, error: session.error.message });
          } else {
            resolve({
              ok: true,
              paid: session.payment_status === 'paid' || session.status === 'complete' || session.payment_status === 'no_payment_required',
              customerId: session.customer || null,
              subscriptionId: session.subscription || null,
              metadata: session.metadata || {}
            });
          }
        } catch (e) {
          resolve({ ok: false, status: 502, error: e.message });
        }
      });
    });
    req.on('error', e => resolve({ ok: false, status: 502, error: e.message }));
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, status: 504, error: 'stripe_timeout' }); });
  });
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET');
    return res.end(JSON.stringify({ ok: false, error: 'method_not_allowed' }));
  }

  const url = new URL(req.url, 'http://localhost');
  const sid = String(url.searchParams.get('sid') || 'plumbing').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'plumbing';
  const sessionId = url.searchParams.get('session_id');

  if (!sessionId || !/^cs_(test|live)_[a-zA-Z0-9_]+$/.test(sessionId)) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_session_id' }));
  }

  const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  const stripeCheck = await verifyStripeSession(sessionId, stripeKey);

  if (!stripeCheck.ok) {
    res.statusCode = stripeCheck.status || 503;
    return res.end(JSON.stringify({ ok: false, error: stripeCheck.error || 'verification_unavailable' }));
  }

  if (!stripeCheck.paid) {
    res.statusCode = 402;
    return res.end(JSON.stringify({ ok: false, error: 'unpaid_session' }));
  }

  const tenantHash = crypto.createHash('sha256').update(`${sessionId}:${sid}`).digest('hex').slice(0, 8);
  const tenantId = `tnt_${sid.toLowerCase()}_${tenantHash}`;

  const record = {
    ts: new Date().toISOString(),
    event: 'trades-checkout-confirmed',
    sid,
    tenant_id: tenantId,
    session_id: sessionId,
    customer_id: stripeCheck.customerId || null,
    subscription_id: stripeCheck.subscriptionId || null,
    provisioning_status: 'DEDICATED_DID_PENDING_PROVISIONING',
    demo_line_reference: DEMO_REFERENCE_LINE,
    ip: String(req.headers['x-forwarded-for'] || '').split(',')[0].trim(),
    ua: String(req.headers['user-agent'] || '').slice(0, 256)
  };

  const fileName = record.ts.replace(/[:.]/g, '-') + '-' + Math.random().toString(36).slice(2, 8) + '.json';

  const localDir = process.env.LEADS_LOCAL_DIR;
  if (localDir) {
    try {
      fs.mkdirSync(localDir, { recursive: true });
      fs.writeFileSync(path.join(localDir, 'confirm_' + fileName), JSON.stringify(record, null, 2));
    } catch (e) {
      console.log('[CONFIRM-SALVAGE] local store failed ' + (e && e.message));
    }
    res.statusCode = 200;
    return res.end(JSON.stringify({
      ok: true,
      session_id: sessionId,
      tenant_id: tenantId,
      status: 'confirmed',
      provisioning_status: record.provisioning_status,
      demo_line_reference: DEMO_REFERENCE_LINE
    }));
  }

  const token = process.env.LEADS_GITHUB_TOKEN;
  if (token) {
    const ghPath = 'confirmations/trades/' + fileName;
    try {
      await fetch('https://api.github.com/repos/' + REPO + '/contents/' + ghPath, {
        method: 'PUT',
        headers: {
          'Authorization': 'Bearer ' + token,
          'Accept': 'application/vnd.github+json',
          'User-Agent': 'aaio-trades-uat-confirm',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          message: 'confirm: ' + tenantId + ' ' + sessionId,
          content: Buffer.from(JSON.stringify(record, null, 2), 'utf8').toString('base64')
        })
      });
    } catch (_e) {
      // non-fatal salvage
    }
  }

  res.statusCode = 200;
  return res.end(JSON.stringify({
    ok: true,
    session_id: sessionId,
    tenant_id: tenantId,
    status: 'confirmed',
    provisioning_status: record.provisioning_status,
    demo_line_reference: DEMO_REFERENCE_LINE
  }));
};
