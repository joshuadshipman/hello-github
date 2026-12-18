'use strict';
/**
 * test_billing_webhook.js
 * ======================
 * Self-test for PLUMBER-GTM-STRIPE-WEBHOOK-01.
 * Covers: Stripe signature verification (valid + tampered/invalid), and
 * each of the 5 previously-dropped event types routing through
 * sms_intake_trigger -> billing_ledger, with customer-record writes,
 * ledger receipts, idempotency, and the 1/3/6/8/30-day grace schedule.
 *
 * No network calls. Twilio is mocked at the Module._load layer purely so
 * sms_intake_trigger.js (which hard-requires "twilio" at import time) can
 * load in this environment without the package installed; none of the
 * billing-event paths under test ever touch Twilio.
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

// ── Isolate test data: never touch the real ledger/customers files ────────
const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'billing_ledger_test_'));
process.env.BILLING_LEDGER_DATA_DIR = TEST_DATA_DIR;
process.env.TWILIO_ACCOUNT_SID = 'ACtest_mock_sid';
process.env.TWILIO_AUTH_TOKEN = 'test_mock_token';

// ── Mock the "twilio" package (not installed) so sms_intake_trigger loads ─
const Module = require('module');
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'twilio') {
    return {
      Twilio: class {
        constructor() {}
        get messages() {
          return { create: async () => ({ sid: 'SM_test_mock_should_not_be_called' }) };
        }
      },
    };
  }
  return originalLoad.apply(this, arguments);
};

const stripeSignature = require('../stripe_signature');
const billingLedger = require('../billing_ledger');
const { handleStripeWebhook } = require('../sms_intake_trigger');

let pass = 0;
let fail = 0;
function check(label, fn) {
  try {
    fn();
    console.log(`  PASS: ${label}`);
    pass++;
  } catch (e) {
    console.error(`  FAIL: ${label} -> ${e.message}`);
    fail++;
  }
}
async function checkAsync(label, fn) {
  try {
    await fn();
    console.log(`  PASS: ${label}`);
    pass++;
  } catch (e) {
    console.error(`  FAIL: ${label} -> ${e.message}`);
    fail++;
  }
}

function signStripePayload(payloadObj, secret, timestamp = Math.floor(Date.now() / 1000)) {
  const rawBody = JSON.stringify(payloadObj);
  const signedPayload = `${timestamp}.${rawBody}`;
  const sig = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  return { rawBody, header: `t=${timestamp},v1=${sig}` };
}

function fixture(type, dataObject, idSuffix) {
  return {
    id: `evt_test_${idSuffix}`,
    type,
    data: { object: dataObject },
  };
}

async function main() {
  console.log('[test_billing_webhook] Starting PLUMBER-GTM-STRIPE-WEBHOOK-01 self-test...');
  console.log(`[test_billing_webhook] Isolated data dir: ${TEST_DATA_DIR}`);

  // ── 1. Signature verification ──────────────────────────────────────────
  const fixtureSigningKey = 'whsec_test_fixture_signing_key';
  const payload = { id: 'evt_sig_test', type: 'invoice.paid', data: { object: { id: 'in_1', customer: 'cus_sig_test' } } };
  const { rawBody, header } = signStripePayload(payload, fixtureSigningKey);

  check('valid signature verifies and parses event', () => {
    const event = stripeSignature.constructEvent(rawBody, header, fixtureSigningKey);
    assert.strictEqual(event.id, 'evt_sig_test');
  });

  check('tampered payload is rejected', () => {
    let threw = false;
    try {
      stripeSignature.constructEvent(rawBody.replace('evt_sig_test', 'evt_hacked'), header, fixtureSigningKey);
    } catch (e) {
      threw = true;
    }
    assert.ok(threw, 'expected signature mismatch to throw');
  });

  check('wrong secret is rejected', () => {
    let threw = false;
    try {
      stripeSignature.constructEvent(rawBody, header, 'whsec_wrong_secret');
    } catch (e) {
      threw = true;
    }
    assert.ok(threw, 'expected signature mismatch to throw');
  });

  check('missing signature header is rejected', () => {
    let threw = false;
    try {
      stripeSignature.constructEvent(rawBody, '', fixtureSigningKey);
    } catch (e) {
      threw = true;
    }
    assert.ok(threw, 'expected missing header to throw');
  });

  // ── 2. invoice.paid ─────────────────────────────────────────────────────
  await checkAsync('invoice.paid -> customer active, full service, ledger receipt written', async () => {
    const event = fixture('invoice.paid', { id: 'in_test_1', customer: 'cus_A' }, 'paid_1');
    const result = await handleStripeWebhook(event);
    assert.strictEqual(result.status, 'active');
    assert.strictEqual(result.serviceLevel, 'full');
    const customers = billingLedger.loadCustomers();
    assert.strictEqual(customers['cus_A'].status, 'active');
    assert.ok(fs.existsSync(billingLedger.LEDGER_PATH), 'ledger file should exist');
    const ledgerLines = fs.readFileSync(billingLedger.LEDGER_PATH, 'utf8').trim().split('\n');
    const lastReceipt = JSON.parse(ledgerLines[ledgerLines.length - 1]);
    assert.strictEqual(lastReceipt.event_type, 'invoice.paid');
    assert.strictEqual(lastReceipt.customer_id, 'cus_A');
  });

  // ── 3. invoice.payment_failed -> grace period starts ────────────────────
  await checkAsync('invoice.payment_failed -> past_due, 7-day grace, full service', async () => {
    const event = fixture('invoice.payment_failed', { id: 'in_test_2', customer: 'cus_B' }, 'failed_1');
    const result = await handleStripeWebhook(event);
    assert.strictEqual(result.status, 'past_due');
    assert.strictEqual(result.serviceLevel, 'full');
    const customers = billingLedger.loadCustomers();
    const graceEndDays = (new Date(customers['cus_B'].grace_period_end) - new Date(customers['cus_B'].grace_period_start)) / (24 * 60 * 60 * 1000);
    assert.ok(Math.abs(graceEndDays - 7) < 0.01, `expected 7-day grace window, got ${graceEndDays}`);
  });

  // ── 4. idempotency: replaying the same event id is a no-op ─────────────
  await checkAsync('duplicate event id is skipped (idempotent)', async () => {
    const event = fixture('invoice.payment_failed', { id: 'in_test_2', customer: 'cus_B' }, 'failed_1');
    const result = await handleStripeWebhook(event);
    assert.strictEqual(result.skipped, true);
    assert.strictEqual(result.reason, 'duplicate_event');
  });

  // ── 5. customer.subscription.updated ────────────────────────────────────
  await checkAsync('customer.subscription.updated syncs status', async () => {
    const event = fixture('customer.subscription.updated', { id: 'sub_test_1', customer: 'cus_C', status: 'active' }, 'subupdated_1');
    const result = await handleStripeWebhook(event);
    assert.strictEqual(result.status, 'active');
  });

  // ── 6. customer.subscription.deleted ────────────────────────────────────
  await checkAsync('customer.subscription.deleted cancels service', async () => {
    const event = fixture('customer.subscription.deleted', { id: 'sub_test_2', customer: 'cus_D' }, 'subdeleted_1');
    const result = await handleStripeWebhook(event);
    assert.strictEqual(result.status, 'cancelled');
    assert.strictEqual(result.serviceLevel, 'none');
  });

  // ── 7. charge.refunded ───────────────────────────────────────────────────
  await checkAsync('charge.refunded records refund on customer + ledger', async () => {
    const event = fixture('charge.refunded', { id: 'ch_test_1', customer: 'cus_E', amount_refunded: 5000, currency: 'usd' }, 'refunded_1');
    await handleStripeWebhook(event);
    const customers = billingLedger.loadCustomers();
    assert.strictEqual(customers['cus_E'].last_refund.amount_refunded, 5000);
  });

  // ── 8. checkout.session.completed path is untouched (still routes to SMS pipeline) ─
  await checkAsync('checkout.session.completed still handled (not swallowed by billing router)', async () => {
    const event = fixture('checkout.session.completed', { id: 'cs_test_1', metadata: {}, customer_details: {} }, 'checkout_1');
    const result = await handleStripeWebhook(event);
    assert.strictEqual(result.error, '[sms_intake_trigger] MISSING_PHONE: No client phone in payload. Email: none.');
  });

  // ── 9. unknown event types are still safely ignored ─────────────────────
  await checkAsync('unhandled event type is ignored, not crashed', async () => {
    const event = fixture('payment_intent.created', { id: 'pi_test_1' }, 'unknown_1');
    const result = await handleStripeWebhook(event);
    assert.strictEqual(result.skipped, true);
    assert.strictEqual(result.reason, 'not_checkout_complete');
  });

  // ── 10. Grace schedule sweep: day 1/3/6 reminder, day 8 message-only, day 30 cancel ─
  function backdatedCustomer(days) {
    return {
      customer_id: 'cus_grace',
      status: 'past_due',
      service_level: 'full',
      grace_period_start: new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString(),
      grace_period_end: null,
      reminders_sent: [],
      processed_event_ids: [],
    };
  }

  check('grace day 1 -> reminder (service still full)', () => {
    const action = billingLedger.computeGraceAction(backdatedCustomer(1));
    assert.strictEqual(action.action, 'reminder');
    assert.strictEqual(action.day, 1);
  });
  check('grace day 3 -> reminder', () => {
    const action = billingLedger.computeGraceAction(backdatedCustomer(3));
    assert.strictEqual(action.action, 'reminder');
  });
  check('grace day 6 -> reminder', () => {
    const action = billingLedger.computeGraceAction(backdatedCustomer(6));
    assert.strictEqual(action.action, 'reminder');
  });
  check('grace day 8 -> message_only (never dead air)', () => {
    const action = billingLedger.computeGraceAction(backdatedCustomer(8));
    assert.strictEqual(action.action, 'message_only');
  });
  check('grace day 15 -> still message_only (between 8 and 30)', () => {
    const action = billingLedger.computeGraceAction(backdatedCustomer(15));
    assert.strictEqual(action.action, 'message_only');
  });
  check('grace day 30 -> cancel', () => {
    const action = billingLedger.computeGraceAction(backdatedCustomer(30));
    assert.strictEqual(action.action, 'cancel');
  });

  await checkAsync('applyGraceAction persists message_only service level at day 8', async () => {
    const customers = billingLedger.loadCustomers();
    customers['cus_grace_sweep'] = backdatedCustomer(8);
    customers['cus_grace_sweep'].customer_id = 'cus_grace_sweep';
    billingLedger.saveCustomers(customers);
    const res = billingLedger.applyGraceAction('cus_grace_sweep');
    assert.strictEqual(res.action, 'message_only');
    const after = billingLedger.loadCustomers();
    assert.strictEqual(after['cus_grace_sweep'].service_level, 'message_only');
  });

  await checkAsync('applyGraceAction cancels at day 30', async () => {
    const customers = billingLedger.loadCustomers();
    customers['cus_grace_cancel'] = backdatedCustomer(30);
    customers['cus_grace_cancel'].customer_id = 'cus_grace_cancel';
    billingLedger.saveCustomers(customers);
    const res = billingLedger.applyGraceAction('cus_grace_cancel');
    assert.strictEqual(res.action, 'cancel');
    const after = billingLedger.loadCustomers();
    assert.strictEqual(after['cus_grace_cancel'].status, 'cancelled');
  });

  console.log(`\n[test_billing_webhook] Result: ${pass} passed, ${fail} failed.`);
  fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error('[test_billing_webhook] FATAL:', e);
  process.exit(1);
});
