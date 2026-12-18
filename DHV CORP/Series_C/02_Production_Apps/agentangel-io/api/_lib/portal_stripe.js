'use strict';
/**
 * api/_lib/portal_stripe.js
 * =========================
 * Minimal Stripe REST client for the portal billing action route. Uses the global fetch
 * (Node 18+) and accepts an injected fetch implementation so tests never touch the network.
 */

const STRIPE_KEY_RE = /^sk_(live|test)_[0-9a-zA-Z]{24,}$/;

function stripeError(message, status) {
  const err = new Error(message);
  err.code = 'stripe_failed';
  err.status = status || 0;
  return err;
}

async function stripeRequest(secretKey, method, pathname, params, fetchImpl) {
  if (!STRIPE_KEY_RE.test(String(secretKey || ''))) {
    throw stripeError('stripe_key_not_configured', 0);
  }
  const doFetch = fetchImpl || fetch;
  const query = params && method === 'GET' ? `?${new URLSearchParams(params).toString()}` : '';
  const init = {
    method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    signal: AbortSignal.timeout(12000)
  };
  if (params && method !== 'GET') init.body = new URLSearchParams(params).toString();

  let res;
  try {
    res = await doFetch(`https://api.stripe.com/v1/${pathname}${query}`, init);
  } catch (err) {
    throw stripeError(`stripe_network_error: ${err && err.message ? err.message : 'unknown'}`, 0);
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = (json && json.error && json.error.message) || `stripe_http_${res.status}`;
    throw stripeError(msg, res.status);
  }
  if (!json || typeof json !== 'object') throw stripeError('stripe_bad_response', res.status);
  return json;
}

module.exports = { stripeRequest, STRIPE_KEY_RE };
