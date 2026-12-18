'use strict';
/**
 * webhook-stripe.js
 * =================
 * Series C | AgentAngel.io | Onboarding Pipeline — Priority 1
 *
 * PURPOSE: Vercel serverless function entry point for Stripe checkout webhooks.
 * Validates Stripe signature and forwards verified events to sms_intake_trigger.js.
 *
 * relative path to sms_intake_trigger: ../../config/sms_intake_trigger.js
 *
 * COS-FILE-AUDIT-SERIES-C-AGENTANGEL-IO-API-WEBHOOK-STRIPE-F-03 (Pass 3: cross-system
 * workflows & handoff seams) hardening on top of REDTEAM-STRIPE-WEBHOOK-ENV-01:
 *   SEAM-1: config/sms_intake_trigger.js throws at require-time if TWILIO_* env vars
 *           are missing. Loading it eagerly at module scope meant a downstream config
 *           problem crashed signature verification itself (and every other event type)
 *           instead of only the processing step. Fixed by lazy-requiring it inside the
 *           handler's try/catch, so load failures surface as a normal 500 response.
 *   SEAM-2: Stripe retries webhook delivery on timeout/non-2xx with the SAME event.id.
 *           Without dedupe, a retry re-fires the client SMS, the GMB/provisioning
 *           pre-seed, and the Groq/AxiRate flywheel + Second Brain sync triggered by
 *           handleStripeWebhook. Added a bounded in-memory idempotency guard keyed by
 *           event.id so repeat deliveries within the same warm instance short-circuit
 *           to a 200 "duplicate" response instead of re-running the handoff.
 *   SEAM-3: A verified-but-malformed event (missing .type) previously reached
 *           handleStripeWebhook and threw an opaque TypeError caught as a generic 500.
 *           Now validated explicitly with a clear 400 "malformed event payload" error.
 */

const { constructEvent } = require('../../config/stripe_signature');
const stripe = (() => {
  try {
    return require('stripe')(process.env.STRIPE_SECRET_KEY || 'mock_key');
  } catch (_) {
    return { webhooks: { constructEvent } };
  }
})();

// Disable Vercel's automatic body parser so we can get the raw body for signature verification
const config = {
  api: {
    bodyParser: false,
  },
};

// SEAM-2: bounded idempotency ledger (per warm instance). Not a durable store —
// a cold start or multi-instance fan-out will reset/miss it — but it closes the
// common single-instance Stripe-retry duplicate-handoff window at zero cost.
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

/**
 * Helper to read raw body buffer from the request stream.
 */
function getRawBody(req) {
  return new Promise((resolve, reject) => {
    let chunks = [];
    req.on('data', (chunk) => {
      try {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      } catch (err) {
        reject(err);
      }
    });
    req.on('end', () => {
      try {
        resolve(Buffer.concat(chunks));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', (err) => reject(err));
  });
}

async function handler(req, res) {
  if (!req || typeof req !== 'object') {
    return res.status(400).send('Webhook Error: invalid request object.');
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end('Method Not Allowed');
  }

  const sig = req.headers && typeof req.headers === 'object' ? req.headers['stripe-signature'] : undefined;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  let stripeEvent;

  try {
    const rawBody = await getRawBody(req);

    // Fail-closed environment check (REDTEAM-STRIPE-WEBHOOK-ENV-01):
    // Only explicitly allowed non-production environments may bypass signature verification.
    // If NODE_ENV or VERCEL_ENV is unset, empty, or unrecognized, verification is strictly REQUIRED (fails closed).
    const ALLOWED_NON_PROD_ENVS = ['development', 'test', 'local'];
    const currentEnv = (process.env.NODE_ENV || process.env.VERCEL_ENV || '').trim().toLowerCase();
    const isExplicitNonProd = Boolean(currentEnv && ALLOWED_NON_PROD_ENVS.includes(currentEnv));

    if (webhookSecret && sig) {
      // Production Hardened Signature Verification
      stripeEvent = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);
      console.log(`[webhook-stripe] Event signature verified: ${stripeEvent && stripeEvent.id}`);
    } else if (isExplicitNonProd) {
      // Sandbox / Local Testing Fallback (Strictly prohibited when env is unset or production)
      console.warn(`[webhook-stripe] WARNING: STRIPE_WEBHOOK_SECRET or signature missing. Processing raw payload directly in explicit non-production mode (${currentEnv}).`);
      stripeEvent = JSON.parse(rawBody.toString('utf8'));
    } else {
      // Prevent payload spoofing: Fail closed whenever env is production, unset, or unknown
      throw new Error(`STRIPE_WEBHOOK_SECRET or stripe-signature header is missing in environment '${currentEnv || 'unset'}'. Verification required (failing closed).`);
    }
  } catch (err) {
    console.error(`[webhook-stripe] Error parsing webhook payload: ${err.message}`);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // SEAM-3: reject a verified-but-malformed payload contract before handoff.
  if (!stripeEvent || typeof stripeEvent !== 'object' || Array.isArray(stripeEvent)) {
    console.error('[webhook-stripe] Malformed event payload: not a JSON object.');
    return res.status(400).send('Webhook Error: malformed event payload (expected a JSON object).');
  }
  if (typeof stripeEvent.type !== 'string' || !stripeEvent.type) {
    console.error('[webhook-stripe] Malformed event payload: missing "type".');
    return res.status(400).send("Webhook Error: malformed event payload (missing or invalid 'type' field).");
  }

  // SEAM-2: short-circuit duplicate deliveries of the same Stripe event id
  // (Stripe retries on timeout/non-2xx) before re-running the downstream handoff.
  if (markAndCheckDuplicate(stripeEvent.id)) {
    console.log(`[webhook-stripe] Duplicate delivery of event ${stripeEvent.id} ignored (idempotent).`);
    return res.status(200).json({ success: true, duplicate: true, eventId: stripeEvent.id });
  }

  // Process the webhook event
  try {
    // SEAM-1: lazy-load so a downstream config/env problem (e.g. missing TWILIO_*)
    // surfaces as a scoped 500 here, instead of crashing signature verification
    // for every event type at module load time.
    const { handleStripeWebhook } = require('../../config/sms_intake_trigger');
    const result = await handleStripeWebhook(stripeEvent);
    console.log('[webhook-stripe] SMS intake trigger result:', JSON.stringify(result));
    return res.status(200).json({ success: true, result });
  } catch (err) {
    console.error(`[webhook-stripe] Processing error: ${err.message}`);
    return res.status(500).json({ success: false, error: err.message });
  }
}

module.exports = handler;
module.exports.default = handler;
module.exports.config = config;
module.exports.handler = handler;
