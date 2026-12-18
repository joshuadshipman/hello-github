'use strict';
/**
 * api/portal-billing-action.js — authenticated Series C portal billing actions.
 * Requires 'Authorization: Bearer <session token>' issued by /api/portal-otp (401 otherwise).
 *   {action:'cancel_at_period_end'}  -> looks up the customer's active Stripe subscription and sets
 *                                       cancel_at_period_end=true. 200 {ok, subscriptionId, cancelAtPeriodEnd:true}
 *   {action:'guarantee_30d_refund'}  -> records a refund REQUEST ticket only. Stripe is never called
 *                                       for refunds and no money moves. 200 {ok, ticketId, status:'refund_request_received'}
 * Stripe missing or failing -> 502 with an error code; no success is reported.
 */

const crypto = require('crypto');
const A = require('./_lib/portal_auth');
const { stripeRequest } = require('./_lib/portal_stripe');
const { saveRecord } = require('./_lib/portal_store');

const SUB_ID_RE = /^sub_[A-Za-z0-9]{6,}$/;

function createPortalBillingActionHandler(deps = {}) {
  const now = deps.now || (() => Date.now());
  const stripe = deps.stripeRequest || stripeRequest;
  const store = deps.saveRecord || saveRecord;

  return async function portalBillingActionHandler(req, res) {
    const env = deps.env || process.env;

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return A.sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
    }

    const secret = env.PORTAL_OTP_SECRET || '';
    if (!secret) return A.sendJson(res, 503, { ok: false, error: 'portal_secret_unconfigured' });
    const session = A.verifySessionToken(secret, A.getBearerToken(req), now());
    if (!session) return A.sendJson(res, 401, { ok: false, error: 'unauthorized' });
    const customerId = session.sub;

    const body = await A.readJsonBody(req);
    if (!body) return A.sendJson(res, 400, { ok: false, error: 'invalid_json' });

    if (body.action === 'cancel_at_period_end') {
      const key = (env.STRIPE_SECRET_KEY || '').trim();
      if (!key) return A.sendJson(res, 502, { ok: false, error: 'stripe_unconfigured' });
      try {
        const list = await stripe(key, 'GET', 'subscriptions', { customer: customerId, status: 'active', limit: '1' });
        const sub = list && Array.isArray(list.data) ? list.data[0] : null;
        if (!sub || !SUB_ID_RE.test(String(sub.id || ''))) {
          return A.sendJson(res, 404, { ok: false, error: 'no_active_subscription' });
        }
        const updated = await stripe(key, 'POST', `subscriptions/${sub.id}`, { cancel_at_period_end: 'true' });
        if (!updated || updated.cancel_at_period_end !== true || updated.id !== sub.id) {
          return A.sendJson(res, 502, { ok: false, error: 'stripe_cancel_not_confirmed' });
        }
        return A.sendJson(res, 200, { ok: true, subscriptionId: updated.id, cancelAtPeriodEnd: true });
      } catch (err) {
        return A.sendJson(res, 502, { ok: false, error: 'stripe_request_failed', detail: err && err.code ? err.code : 'unknown' });
      }
    }

    if (body.action === 'guarantee_30d_refund') {
      const ticketId = `RRQ-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
      try {
        await store(`refund_requests/${ticketId}`, {
          ticketId,
          customerId,
          type: 'guarantee_30d_refund',
          status: 'refund_request_received',
          moneyMoved: false,
          createdAt: new Date(now()).toISOString()
        }, { env });
      } catch (_) {
        return A.sendJson(res, 502, { ok: false, error: 'ticket_store_failed' });
      }
      return A.sendJson(res, 200, { ok: true, ticketId, status: 'refund_request_received' });
    }

    return A.sendJson(res, 400, { ok: false, error: 'unknown_action' });
  };
}

const handler = createPortalBillingActionHandler();
module.exports = handler;
module.exports.handler = handler;
module.exports.createPortalBillingActionHandler = createPortalBillingActionHandler;
