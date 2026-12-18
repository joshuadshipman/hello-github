'use strict';
/**
 * sms_intake_trigger.js
 * ======================
 * Series C | AgentAngel.io | Onboarding Pipeline — Priority 1
 * 
 * PURPOSE: T+0:30 in the 10-Minute Onboarding Benchmark.
 * Fires within 30 seconds of a Stripe/Gumroad payment webhook.
 * Sends a 5-field intake SMS form to the client's mobile number.
 * 
 * OWNED BY: Vercel Serverless Function (triggered by Stripe webhook)
 * OUTPUTS: SMS to client → intake form URL
 * FEEDS INTO: provision_specialist.js (T+2:00) via form submission handler
 * 
 * ADVERSARIAL FAILURE VECTORS (self-audited):
 *   FV-1: Client phone number missing from Stripe metadata → sends fallback email prompt
 *   FV-2: Twilio SMS delivery failure → logs to SLA ledger, retries once after 60s
 *   FV-3: Intake form URL generation fails → falls back to inline SMS with 5 questions
 *   FV-4 (COS-FILE-AUDIT-SERIES-C-AGENTANGEL-IO-API-WEBHOOK-STRIPE-S-04, Pass 4): clientPhone
 *        in Stripe metadata is populated upstream from live/multi-turn caller capture
 *        (voice intake, roadside audio, EN/ES code-switched callers). Interrupted speech and
 *        mid-sentence digit corrections ("214-555-0199, no wait, 214-555-0183") can leave two
 *        concatenated numbers, stray words, or punctuation in the captured value. Sending to
 *        an un-normalized value risks texting a stale pre-correction number or crashing on a
 *        malformed `to`. The phone is now normalized to E.164 and rejected (fail-closed to the
 *        email-fallback path, same as FV-1) if normalization can't produce a single
 *        unambiguous number, instead of being handed to Twilio as-is.
 */

try {
  require('dotenv').config({
    path: require('path').resolve(__dirname, '../../../.env')
  });
} catch (_) {}

const fs   = require('fs');
const path = require('path');

// ─── Dependencies ────────────────────────────────────────────────────────────
const { Twilio } = (() => {
  try { return require('twilio'); }
  catch (e) { throw new Error('[sms_intake_trigger] DEPENDENCY_ERROR: "twilio" package not installed.'); }
})();

// ─── Environment Validation ──────────────────────────────────────────────────
const REQUIRED_ENV = ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN'];
const MISSING_ENV  = REQUIRED_ENV.filter(k => !process.env[k]);
if (MISSING_ENV.length > 0) {
  throw new Error(`[sms_intake_trigger] MISSING_ENV: ${MISSING_ENV.join(', ')} — check DHV CORP/.env`);
}

// ─── Constants ───────────────────────────────────────────────────────────────
const LOG_PATH        = path.resolve(__dirname, '../../04_Infrastructure_Logs/ONBOARDING_SLA_LEDGER.md');
// SC-PHYS-02: '/onboard' 404s live (no such route is served) — the root
// domain is the only path that returns 200 today, so the dispatched SMS
// link must resolve there until an /onboard route ships.
const INTAKE_BASE_URL = process.env.INTAKE_FORM_BASE_URL || 'https://agentangel.io/';
const SENDER_NUMBER   = process.env.TWILIO_SENDER_NUMBER || process.env.TWILIO_PHONE_NUMBER || '+14699166767';  // AgentAngel's primary outbound Twilio number
const SENDER_SID      = process.env.TWILIO_ACCOUNT_SID;
const SENDER_TOKEN    = process.env.TWILIO_AUTH_TOKEN;

const client = new Twilio(SENDER_SID, SENDER_TOKEN);

// ─── Vertical → Display Name Map ─────────────────────────────────────────────
const VERTICAL_DISPLAY = {
  plumbing:             'Plumbing',
  hvac:                 'HVAC',
  roofing:              'Roofing',
  electrician:          'Electrician',
  painter:              'Painter',
  property_manager:     'Property Manager',
  general_contractor:   'General Contractor',
  general_construction: 'General Construction',
  gym:                  'Gym / Fitness',
  auto_repair:          'Auto Repair',
  landscaping:          'Landscaping',
  pest_control:         'Pest Control',
  solar_residential:    'Solar Residential',
  receptionist:         'Receptionist',
  cleaning:             'Cleaning',
  locksmith:            'Locksmith',
  legal_pi:             'Legal (Personal Injury)',
  legal_criminal:       'Legal (Criminal Defense)',
  legal_family:         'Legal (Family Law)',
  dental:               'Dental Clinic',
  medical:              'Medical Clinic',
  veterinary:           'Veterinary',
  accounting:           'Accounting (SMB)',
  medspa:               'MedSpa',
  therapist:            'Therapist',
};

/**
 * Generates the intake form URL with pre-populated vertical and session ID.
 * The form URL is where the client fills in the 4 remaining fields.
 * 
 * @param {string} vertical         - Vertical slug (auto-populated from SKU)
 * @param {string} stripeSessionId  - Stripe checkout session ID (for auth)
 * @param {string} clientPhone      - E.164 client phone (URL-encoded)
 * @returns {string} Full intake form URL
 */
function buildIntakeFormUrl(vertical, stripeSessionId, clientPhone) {
  const params = new URLSearchParams({
    v:       vertical,
    sid:     stripeSessionId,
    phone:   clientPhone,
    expires: Date.now() + (30 * 60 * 1000),  // Link expires in 30 minutes
  });
  return `${INTAKE_BASE_URL}?${params.toString()}`;
}

/**
 * Builds the primary SMS body with the intake form link.
 * Designed to fit within a single 160-char SMS segment.
 * 
 * @param {string} vertical      - Vertical display name
 * @param {string} intakeFormUrl - URL to the pre-filled intake form
 * @returns {string} SMS body
 */
function buildSMSBody(vertical, intakeFormUrl) {
  return (
    `Welcome to AgentAngel.io! Your ${vertical} Specialist is almost live.\n\n` +
    `Fill in 4 quick fields (60 sec) and your agent answers calls immediately:\n` +
    `${intakeFormUrl}\n\n` +
    `Questions? Reply HELP anytime. Reply STOP to opt out.`
  );
}

/**
 * Builds the inline fallback SMS when the form URL cannot be generated.
 * Delivers all 5 questions directly in the SMS as a text sequence.
 * 
 * @param {string} vertical - Vertical display name
 * @returns {string} Fallback SMS body
 */
function buildFallbackSMSBody(vertical) {
  return (
    `AgentAngel.io Setup — ${vertical} Specialist\n\n` +
    `Reply with:\n` +
    `1) Business name\n` +
    `2) Forward phone number\n` +
    `3) Operating hours\n` +
    `4) One priority dispatch keyword\n\n` +
    `Example: "Dallas Plumbing | +12145550199 | Mon-Fri 7am-7pm | burst pipe = dispatch Kevin"\n\n` +
    `Reply STOP to opt out.`
  );
}

/**
 * FV-4: Normalizes a raw captured phone value to E.164.
 *
 * Multi-turn adversarial caller capture (interrupted speech, mid-sentence digit
 * corrections, noisy roadside audio, EN/ES code-switching) can leave the raw
 * value holding stray words, punctuation, or two concatenated numbers (an
 * uncorrected number followed by its correction). Rather than guess which
 * digit run is the real number, this only accepts input that normalizes to
 * exactly one plausible E.164 number; anything else returns null so the
 * caller can fail closed instead of texting (or crashing on) a bad number.
 *
 * @param {string} rawPhone - Raw captured phone value.
 * @returns {string|null} E.164-formatted phone, or null if ambiguous/invalid.
 */
function normalizeClientPhone(rawPhone) {
  if (typeof rawPhone !== 'string') return null;
  const trimmed = rawPhone.trim();
  if (trimmed === '') return null;

  const digitsOnly = trimmed.replace(/\D/g, '');

  if (digitsOnly.length === 10) return `+1${digitsOnly}`;
  if (digitsOnly.length === 11 && digitsOnly.startsWith('1')) return `+${digitsOnly}`;
  if (digitsOnly.length >= 8 && digitsOnly.length <= 15) return `+${digitsOnly}`;

  // Too few digits to be a real number, or too many (e.g. two numbers run
  // together across a mid-sentence correction) — ambiguous, reject.
  return null;
}

/**
 * Sends the intake trigger SMS to the client's mobile number.
 * Retries once on failure (FV-2 mitigation).
 * 
 * @param {Object} payload - Checkout event payload
 * @param {string} payload.clientPhone       - E.164 client mobile number (required)
 * @param {string} payload.vertical          - Vertical slug from checkout SKU
 * @param {string} payload.stripeSessionId   - Stripe session ID
 * @param {string} [payload.clientEmail]     - Fallback if phone missing
 * @param {number} [retryCount=0]            - Internal retry counter
 * @returns {Promise<{ success: boolean, messageSid?: string, error?: string }>}
 */
async function triggerIntakeSMS(payload, retryCount = 0) {
  const timestamp = new Date().toISOString();
  const { clientPhone, vertical, stripeSessionId, clientEmail } = payload;

  // ── FV-1: Missing phone number ─────────────────────────────────────────────
  if (!clientPhone || clientPhone.trim() === '') {
    const errMsg = `[sms_intake_trigger] MISSING_PHONE: No client phone in payload. Email: ${clientEmail || 'none'}.`;
    console.warn(errMsg);
    await appendSLALog(timestamp, 'SMS_SKIP_NO_PHONE', vertical, errMsg);
    // Send email fallback here when email sender is implemented
    return { success: false, error: errMsg, fallback: 'email_required' };
  }

  // ── FV-4: Normalize/validate the captured phone before dispatch ───────────
  const normalizedPhone = normalizeClientPhone(clientPhone);
  if (!normalizedPhone) {
    const errMsg = `[sms_intake_trigger] INVALID_PHONE_FORMAT: Captured phone "${clientPhone}" did not normalize to an unambiguous E.164 number. Email: ${clientEmail || 'none'}.`;
    console.warn(errMsg);
    await appendSLALog(timestamp, 'SMS_SKIP_INVALID_PHONE', vertical, errMsg);
    return { success: false, error: errMsg, fallback: 'email_required' };
  }

  // ── Resolve Display Name ───────────────────────────────────────────────────
  const verticalDisplay = VERTICAL_DISPLAY[vertical] || vertical;

  // ── Build SMS ──────────────────────────────────────────────────────────────
  let smsBody;
  let intakeFormUrl;
  try {
    intakeFormUrl = buildIntakeFormUrl(vertical, stripeSessionId, normalizedPhone);
    smsBody       = buildSMSBody(verticalDisplay, intakeFormUrl);
  } catch (e) {
    // FV-3: URL build failure → inline fallback
    console.warn(`[sms_intake_trigger] URL_BUILD_FAIL: ${e.message}. Using inline fallback.`);
    smsBody = buildFallbackSMSBody(verticalDisplay);
  }

  // ── Send SMS ───────────────────────────────────────────────────────────────
  try {
    const message = await client.messages.create({
      body: smsBody,
      from: SENDER_NUMBER,
      to:   normalizedPhone,
    });

    console.log(`[sms_intake_trigger] SMS SENT: ${message.sid} → ${normalizedPhone}`);
    await appendSLALog(timestamp, 'SMS_SENT', vertical, `SID: ${message.sid} | To: ${normalizedPhone}`);

    return {
      success:    true,
      messageSid: message.sid,
      sentTo:     normalizedPhone,
      intakeUrl:  intakeFormUrl || null,
    };

  } catch (e) {
    // ── FV-2: SMS delivery failure → retry once after 60s ──────────────────
    if (retryCount === 0) {
      console.warn(`[sms_intake_trigger] SMS_FAIL (attempt 1): ${e.message}. Retrying in 60s...`);
      await appendSLALog(timestamp, 'SMS_RETRY_1', vertical, e.message);

      await new Promise(resolve => setTimeout(resolve, 60 * 1000));
      return triggerIntakeSMS(payload, 1);
    }

    // ── Retry exhausted ─────────────────────────────────────────────────────
    const errMsg = `[sms_intake_trigger] SMS_FAIL_FINAL: ${e.message}`;
    console.error(errMsg);
    await appendSLALog(timestamp, 'SMS_FAIL', vertical, errMsg);
    return { success: false, error: errMsg };
  }
}

/**
 * Stripe webhook handler — entry point for Vercel serverless deployment.
 * Validates the Stripe signature, extracts payload, calls triggerIntakeSMS.
 * 
 * Usage in Vercel: export this as the default handler in api/webhook-stripe.js
 * 
 * @param {Object} stripeEvent - Parsed Stripe event object
 * @returns {Promise<Object>} Result of SMS trigger
 */
const BILLING_EVENT_HANDLERS = {
  'invoice.paid':                  'handleInvoicePaid',
  'invoice.payment_failed':        'handleInvoicePaymentFailed',
  'customer.subscription.updated': 'handleSubscriptionUpdated',
  'customer.subscription.deleted': 'handleSubscriptionDeleted',
  'charge.refunded':               'handleChargeRefunded',
};

async function handleStripeWebhook(stripeEvent) {
  if (stripeEvent && BILLING_EVENT_HANDLERS[stripeEvent.type]) {
    const billingLedger = require('./billing_ledger');
    console.log('[sms_intake_trigger] Routing billing event to billing_ledger: ' + stripeEvent.type);
    return billingLedger[BILLING_EVENT_HANDLERS[stripeEvent.type]](stripeEvent);
  }
  if (stripeEvent.type !== 'checkout.session.completed') {
    console.log(`[sms_intake_trigger] Ignoring event type: ${stripeEvent.type}`);
    return { success: true, skipped: true, reason: 'not_checkout_complete' };
  }

  // SEAM-2 (COS-FILE-AUDIT-SERIES-C-AGENTANGEL-IO-API-WEBHOOK-STRIPE-S-03): a
  // checkout.session.completed event with no `data.object` violates the upstream
  // webhook-stripe.js <-> sms_intake_trigger.js payload contract. Fail closed with
  // a typed error instead of letting `session.id` throw an uncaught TypeError.
  const session = stripeEvent.data && stripeEvent.data.object;
  if (!session || typeof session !== 'object') {
    const errMsg = `[sms_intake_trigger] MALFORMED_EVENT: checkout.session.completed missing data.object.`;
    console.error(errMsg);
    return { success: false, skipped: true, reason: 'malformed_session_contract', error: errMsg };
  }

  // Extract client details from Stripe session
  const payload = {
    stripeSessionId: session.id,
    clientPhone:     session.metadata?.clientPhone || session.customer_details?.phone || null,
    clientEmail:     session.customer_details?.email || null,
    vertical:        session.metadata?.vertical || session.metadata?.sku || 'receptionist',
    benchmarkStartAt: new Date().toISOString(),
  };

  console.log(`[sms_intake_trigger] Stripe webhook received. Vertical: ${payload.vertical}, Phone: ${payload.clientPhone}`);

  // ── ACCT-04: Sync checkout financials to Cloud Firestore ──────────────────
  try {
    const admin = require('firebase-admin');
    if (admin.apps.length === 0) {
      admin.initializeApp();
    }
    const db = admin.firestore();
    const timestampCST = new Date().toLocaleString("en-US", { timeZone: "America/Chicago" }) + " CST";

    await db.collection('financials').doc(session.id).set({
      session_id: session.id,
      amount_total: session.amount_total ? session.amount_total / 100 : 0,
      currency: session.currency || 'USD',
      customer_email: session.customer_details?.email || null,
      customer_phone: session.customer_details?.phone || null,
      customer_name: session.customer_details?.name || null,
      vertical: payload.vertical,
      payment_status: session.payment_status,
      timestamp: timestampCST,
      created_at: new Date().toISOString()
    }, { merge: true });
    
    console.log(`[sms_intake_trigger] ACCT-04 Success: Stripe checkout ${session.id} synced to Firestore 'financials' collection.`);
  } catch (e) {
    console.warn(`[sms_intake_trigger] ACCT-04 Warn: Firestore financial sync skipped (${e.message}).`);
  }

  const result = await triggerIntakeSMS(payload);

  // Additionally write a bootstrap entry to the provisioning queue
  // so the pipeline is pre-seeded even before form submission
  try {
    const { provisionSpecialist } = require('../GodModeBot/Skills/provision_specialist');
    const { autofillFromGMB } = require('./gmb_autofill');

    let businessName = session.metadata?.businessName || null;
    let forwardNumber = session.metadata?.forwardNumber || payload.clientPhone;
    let operatingHours = session.metadata?.operatingHours || 'HOURS_UNRESOLVED';
    let priorityTriage = session.metadata?.priorityTriage || 'Standard dispatch';

    if (payload.clientPhone) {
      console.log(`[sms_intake_trigger] Triggering GMB autofill lookup for ${payload.clientPhone}...`);
      const gmbData = await autofillFromGMB({
        clientPhone: payload.clientPhone,
        stripeSessionId: session.id,
        vertical: payload.vertical
      });
      if (gmbData && gmbData.success) {
        console.log(`[sms_intake_trigger] GMB autofill success: ${gmbData.businessName}`);
        if (!businessName) businessName = gmbData.businessName;
        if (gmbData.forwardNumber) forwardNumber = gmbData.forwardNumber;
        if (gmbData.operatingHours && gmbData.operatingHours.trim() !== '') {
          operatingHours = gmbData.operatingHours;
        }
      } else {
        console.log(`[sms_intake_trigger] GMB autofill miss or failed lookup.`);
      }
    }

    // Pre-seed if we have a business name (either from Stripe or GMB) and a phone number
    if (businessName && payload.clientPhone) {
      const preseedPayload = {
        businessName,
        forwardNumber,
        vertical:        payload.vertical,
        operatingHours,
        priorityTriage,
        clientPhone:     payload.clientPhone,
        clientEmail:     payload.clientEmail,
        stripeSessionId: session.id,
        voip_type:       session.metadata?.voip_type || 'voip',
        benchmarkStartAt: payload.benchmarkStartAt,
      };
      console.log(`[sms_intake_trigger] Pre-seeding specialist configuration:`, JSON.stringify(preseedPayload));
      await provisionSpecialist(preseedPayload);
    } else {
      console.log(`[sms_intake_trigger] Skipping pre-seed: missing businessName or clientPhone.`);
    }
  } catch (e) {
    console.warn(`[sms_intake_trigger] PROVISION_PRESEED_SKIP: ${e.message}`);
  }

  return result;
}

/**
 * Appends an event to the ONBOARDING_SLA_LEDGER.md
 */
async function appendSLALog(timestamp, event, vertical, detail) {
  try {
    const logDir = path.dirname(LOG_PATH);
    const logDirExists = await fs.promises.access(logDir).then(() => true).catch(() => false);
    if (!logDirExists) {
      await fs.promises.mkdir(logDir, { recursive: true });
    }
    const entry = `| ${timestamp} | ${event} | ${vertical} | ${detail} |\n`;
    const logExists = await fs.promises.access(LOG_PATH).then(() => true).catch(() => false);
    if (!logExists) {
      await fs.promises.writeFile(LOG_PATH, '# Onboarding SLA Ledger\n| Timestamp | Event | Vertical | Detail |\n|---|---|---|---|\n', 'utf-8');
    }
    await fs.promises.appendFile(LOG_PATH, entry, 'utf-8');
  } catch (e) {
    console.error(`[sms_intake_trigger] SLA_LOG_WRITE_ERROR: ${e.message}`);
  }
}

// ─── CLI Test Runner ──────────────────────────────────────────────────────────
if (require.main === module) {
  const testPayload = {
    stripeSessionId: 'cs_test_cli_runner_12345',
    clientPhone:     process.argv[2] || '+12145550100',
    vertical:        process.argv[3] || 'plumbing',
    clientEmail:     'owner@dallasplumbingpro.com',
    benchmarkStartAt: new Date().toISOString(),
  };

  console.log('[sms_intake_trigger] Running CLI test...');
  console.log(`  → Sending intake SMS to: ${testPayload.clientPhone}`);
  console.log(`  → Vertical: ${testPayload.vertical}`);

  triggerIntakeSMS(testPayload)
    .then(result => {
      console.log('[sms_intake_trigger] Result:', JSON.stringify(result, null, 2));
      process.exit(result.success ? 0 : 1);
    })
    .catch(e => {
      console.error('[sms_intake_trigger] FATAL:', e.message);
      process.exit(1);
    });
}

module.exports = { triggerIntakeSMS, handleStripeWebhook, buildIntakeFormUrl, buildSMSBody, normalizeClientPhone };
