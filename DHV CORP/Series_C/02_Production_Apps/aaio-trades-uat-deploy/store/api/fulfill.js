'use strict';
/*
 * GET /api/fulfill?session_id=cs_...
 *
 * Asks Stripe whether this checkout session was really paid, and if so hands back a short-lived
 * download token. This is the only place a token is ever minted.
 *
 * 200 {sku, name, download_url, expires_at}
 * 402 not paid          403 held / unmapped        400 bad session id
 * 404 no such session   500 misconfigured          502 Stripe unreachable
 *
 * Pass 5 (50ms Visual Trust, Mobile UX & CRO Conversion): the storefront is deliberately split
 * across two domains (AIAgentAngel.com marketing, AgentAngel.io checkout/success/downloads). The
 * one-click CTA on success.html trusts download_url verbatim, so this file is the only place that
 * seam could be broken into an off-domain or malformed link — buildDownloadUrl() below makes that
 * impossible instead of relying on every caller to get it right.
 */

const https = require('https');
const F = require('../lib/fulfillment');

/*
 * The success page's CTA click depth (checkout -> success.html -> "Download your files") only
 * stays at a single click if this always resolves relative to the page's own origin. A token can
 * never legally contain '://' (see mintToken's payload shape), so this is a defensive assertion,
 * not a sanitizer: if it ever fires, the seam itself is broken and failing loud beats shipping a
 * link that silently hops the payer to the wrong domain.
 */
function buildDownloadUrl(token) {
  if (typeof token !== 'string' || !token || /[:/]{2}|^\/\//.test(token)) {
    throw new Error('refusing to build download_url from an unsafe token');
  }
  return '/api/download?t=' + encodeURIComponent(token);
}

function fetchJson(url, headers) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method: 'GET', headers }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        let body = null;
        try { body = JSON.parse(data); } catch { /* leave null; caller treats as error */ }
        resolve({ status: res.statusCode, body });
      });
    });
    req.on('error', reject);
    req.setTimeout(10000, () => req.destroy(new Error('stripe timeout')));
    req.end();
  });
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  // Visual-trust hardening: this response is consumed by a buyer-facing success page, never
  // rendered, so there is no reason a browser should ever MIME-sniff it into anything else.
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const apiKey = process.env.STRIPE_SECRET_KEY;
  const secret = process.env.FULFILLMENT_SECRET;
  if (!apiKey || !secret) {
    // Fail loud and honest rather than pretending the purchase did not happen.
    res.statusCode = 500;
    return res.end(JSON.stringify({
      error: 'fulfillment_unconfigured',
      message: 'Delivery is not configured on this deployment. Your payment is safe; contact support and quote your Stripe receipt.',
    }));
  }

  const url = new URL(req.url, 'https://placeholder.local');
  const sessionId = url.searchParams.get('session_id');

  let sess;
  try {
    sess = await F.fetchSession(sessionId, { apiKey, fetchJson });
  } catch {
    res.statusCode = 502;
    return res.end(JSON.stringify({ error: 'stripe_unreachable' }));
  }

  if (!sess.ok) {
    const map = { bad_session_id: 400, no_such_session: 404, stripe_error: 502 };
    res.statusCode = map[sess.reason] || 502;
    return res.end(JSON.stringify({ error: sess.reason }));
  }

  const manifest = F.loadManifest();
  const ent = F.entitlementFromSession(sess.session, manifest);
  if (!ent.ok) {
    const map = { not_paid: 402, no_line_items: 422, unmapped_price: 403, held: 403 };
    res.statusCode = map[ent.reason] || 403;
    return res.end(JSON.stringify({ error: ent.reason }));
  }

  const now = Math.floor(Date.now() / 1000);
  const token = F.mintToken({ sku: ent.sku, sessionId, secret, nowSeconds: now });

  res.statusCode = 200;
  return res.end(JSON.stringify({
    sku: ent.sku,
    name: ent.name,
    download_url: buildDownloadUrl(token),
    expires_at: new Date((now + F.TOKEN_TTL_SECONDS) * 1000).toISOString(),
  }));
}

module.exports = handler;
module.exports.buildDownloadUrl = buildDownloadUrl;
