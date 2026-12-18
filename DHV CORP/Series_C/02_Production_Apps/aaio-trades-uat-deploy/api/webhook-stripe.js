'use strict';
/**
 * webhook-stripe.js
 * =================
 * Series C & Series D | AgentAngel.io | Vercel Serverless Stripe Webhook Endpoint
 *
 * Self-contained inside api/_lib/ (zero fragile ../../config relative escapes).
 * Handles:
 *   - checkout.session.completed (Series C tenant onboarding vs Series D fulfillment)
 *   - invoice.paid / invoice.payment_succeeded
 *   - invoice.payment_failed (Gate-3 dunning staging aligned with dunning_schedule_spec.json)
 *   - customer.subscription.updated / customer.subscription.deleted
 */

const { constructEvent } = require('./_lib/stripe_signature');
const { routeStripeEvent } = require('./_lib/series_c_webhook_router');

const config = {
  api: {
    bodyParser: false
  }
};

const SEEN_EVENT_IDS = new Map();
const SEEN_EVENT_CAP = 500;

function markAndCheckDuplicate(eventId) {
  if (!eventId) return false;
  if (SEEN_EVENT_IDS.has(eventId)) return true;
  SEEN_EVENT_IDS.set(eventId, Date.now());
  if (SEEN_EVENT_IDS.size > SEEN_EVENT_CAP) {
    const oldestKey = SEEN_EVENT_IDS.keys().next().value;
    SEEN_EVENT_IDS.delete(oldestKey);
  }
  return false;
}

function getRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', (err) => reject(err));
  });
}

async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end('Method Not Allowed');
  }

  const sig = req.headers['stripe-signature'];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  let stripeEvent;
  try {
    const rawBody = await getRawBody(req);
    const ALLOWED_NON_PROD_ENVS = ['development', 'test', 'local'];
    const currentEnv = (process.env.NODE_ENV || process.env.VERCEL_ENV || '').trim().toLowerCase();
    const isExplicitNonProd = Boolean(currentEnv && ALLOWED_NON_PROD_ENVS.includes(currentEnv));

    if (webhookSecret && sig) {
      stripeEvent = constructEvent(rawBody, sig, webhookSecret);
    } else if (isExplicitNonProd) {
      stripeEvent = JSON.parse(rawBody.toString('utf8'));
    } else {
      throw new Error(`STRIPE_WEBHOOK_SECRET or stripe-signature header is missing in environment '${currentEnv || 'unset'}'. Verification required (failing closed).`);
    }
  } catch (err) {
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (!stripeEvent || typeof stripeEvent !== 'object' || Array.isArray(stripeEvent)) {
    return res.status(400).send('Webhook Error: malformed event payload (expected a JSON object).');
  }
  if (typeof stripeEvent.type !== 'string' || !stripeEvent.type) {
    return res.status(400).send("Webhook Error: malformed event payload (missing or invalid 'type' field).");
  }

  if (markAndCheckDuplicate(stripeEvent.id)) {
    return res.status(200).json({ success: true, duplicate: true, eventId: stripeEvent.id });
  }

  try {
    const result = await routeStripeEvent(stripeEvent, {
      onSmsIntake: async (evt, onboarding) => {
        if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN) {
          return { skipped: true, reason: 'twilio_env_not_configured' };
        }
        try {
          const { handleStripeWebhook } = require('../../config/sms_intake_trigger');
          return await handleStripeWebhook(evt);
        } catch (err) {
          return { skipped: true, reason: err.message, tenantId: onboarding.tenantId };
        }
      }
    });
    return res.status(200).json({ success: true, result });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

module.exports = handler;
module.exports.default = handler;
module.exports.config = config;
module.exports.handler = handler;
