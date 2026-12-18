'use strict';
/**
 * billing_ledger.js
 * ======================
 * Series C | AgentAngel.io | Billing Lifecycle — Stripe subscription events
 *
 * Handles the events webhook-stripe.js forwards beyond checkout.session.completed:
 *   invoice.paid, invoice.payment_failed, customer.subscription.updated,
 *   customer.subscription.deleted, charge.refunded
 *
 * Every event: (1) is deduped by Stripe event id, (2) updates the customer
 * record, (3) appends an immutable ledger receipt.
 *
 * GRACE POLICY (past_due):
 *   day 0   invoice.payment_failed -> status=past_due, full service continues
 *   day 1,3,6  reminder sent (service still full)
 *   day 8   bot drops to message-only (never dead air — still responds, no voice)
 *   day 30  subscription cancelled, service stops
 */

const fs = require('fs');
const path = require('path');

function getDataDir() {
  return process.env.BILLING_LEDGER_DATA_DIR || path.resolve(__dirname, '../04_Infrastructure_Logs');
}
function getCustomersPath() {
  return path.join(getDataDir(), 'billing_customers.json');
}
function getLedgerPath() {
  return path.join(getDataDir(), 'BILLING_LEDGER.jsonl');
}

const DATA_DIR       = getDataDir();
const CUSTOMERS_PATH = getCustomersPath();
const LEDGER_PATH    = getLedgerPath();

const GRACE_REMINDER_DAYS    = [1, 3, 6];
const GRACE_MESSAGE_ONLY_DAY = 8;
const GRACE_CANCEL_DAY       = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

function ensureDataDir() {
  const dir = getDataDir();
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function loadCustomers() {
  ensureDataDir();
  const p = getCustomersPath();
  if (!fs.existsSync(p)) return {};
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    console.error(`[billing_ledger] CUSTOMERS_READ_ERROR: ${e.message}`);
    return {};
  }
}

function saveCustomers(customers) {
  ensureDataDir();
  fs.writeFileSync(getCustomersPath(), JSON.stringify(customers, null, 2), 'utf8');
}

function getEventObject(stripeEvent) {
  if (!stripeEvent || !stripeEvent.data || !stripeEvent.data.object) return null;
  return stripeEvent.data.object;
}

function getCustomerKey(stripeEvent) {
  const obj = getEventObject(stripeEvent) || {};
  return obj.customer || obj.id || 'unknown_customer';
}

function getOrCreateCustomer(customers, customerId) {
  if (!customers[customerId]) {
    customers[customerId] = {
      customer_id: customerId,
      status: 'unknown',
      processed_event_ids: [],
      service_level: 'full',
      grace_period_start: null,
      grace_period_end: null,
      reminders_sent: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }
  return customers[customerId];
}

function appendLedgerReceipt(entry) {
  ensureDataDir();
  const receipt = { written_at: new Date().toISOString(), ...entry };
  fs.appendFileSync(getLedgerPath(), JSON.stringify(receipt) + '\n', 'utf8');
  return receipt;
}

function markProcessedIfNew(customer, eventId) {
  if (!eventId) return true;
  if (customer.processed_event_ids.includes(eventId)) return false;
  customer.processed_event_ids.push(eventId);
  if (customer.processed_event_ids.length > 200) {
    customer.processed_event_ids = customer.processed_event_ids.slice(-200);
  }
  return true;
}

function withCustomer(stripeEvent, mutateFn) {
  // SEAM: adversarial/noisy webhook deliveries (interrupted mid-sentence
  // transcripts, garbled roadside-audio relays) can arrive with no usable
  // data.object. Fail closed instead of throwing or corrupting ledger state.
  if (!getEventObject(stripeEvent)) {
    return {
      success: false,
      reason: 'malformed_event_contract',
      customerId: null,
      detail: 'stripeEvent.data.object missing or null',
    };
  }

  const customers = loadCustomers();
  const customerId = getCustomerKey(stripeEvent);
  const customer = getOrCreateCustomer(customers, customerId);

  if (!markProcessedIfNew(customer, stripeEvent.id)) {
    console.log(`[billing_ledger] DUPLICATE_EVENT skipped: ${stripeEvent.id} (${stripeEvent.type})`);
    return { success: true, skipped: true, reason: 'duplicate_event', customerId };
  }

  const result = mutateFn(customer, stripeEvent);
  customer.updated_at = new Date().toISOString();
  customers[customerId] = customer;
  saveCustomers(customers);

  const receipt = appendLedgerReceipt({
    event_id: stripeEvent.id || null,
    event_type: stripeEvent.type,
    customer_id: customerId,
    status: customer.status,
    service_level: customer.service_level,
    detail: result && result.detail ? result.detail : null,
  });

  return { success: true, customerId, status: customer.status, serviceLevel: customer.service_level, ledgerReceipt: receipt, ...(result || {}) };
}

function handleInvoicePaid(stripeEvent) {
  return withCustomer(stripeEvent, (customer) => {
    customer.status = 'active';
    customer.service_level = 'full';
    customer.grace_period_start = null;
    customer.grace_period_end = null;
    customer.reminders_sent = [];
    customer.last_invoice_id = stripeEvent.data.object.id;
    return { detail: 'invoice_paid: service restored to full' };
  });
}

function handleInvoicePaymentFailed(stripeEvent) {
  return withCustomer(stripeEvent, (customer) => {
    customer.status = 'past_due';
    customer.service_level = 'full'; // day 0-7: full service through grace period
    customer.grace_period_start = new Date().toISOString();
    customer.grace_period_end = new Date(Date.now() + 7 * DAY_MS).toISOString();
    customer.reminders_sent = [];
    customer.last_failed_invoice_id = stripeEvent.data.object.id;
    return { detail: 'invoice_payment_failed: 7-day grace period started, full service' };
  });
}

function handleSubscriptionUpdated(stripeEvent) {
  return withCustomer(stripeEvent, (customer) => {
    const sub = stripeEvent.data.object;
    customer.status = sub.status || customer.status;
    if (customer.status === 'active') {
      customer.service_level = 'full';
      customer.grace_period_start = null;
      customer.grace_period_end = null;
    }
    customer.subscription_id = sub.id;
    return { detail: `subscription_updated: status=${customer.status}` };
  });
}

function handleSubscriptionDeleted(stripeEvent) {
  return withCustomer(stripeEvent, (customer) => {
    customer.status = 'cancelled';
    customer.service_level = 'none';
    customer.subscription_id = stripeEvent.data.object.id;
    return { detail: 'subscription_deleted: service cancelled' };
  });
}

function handleChargeRefunded(stripeEvent) {
  return withCustomer(stripeEvent, (customer) => {
    const charge = getEventObject(stripeEvent);
    const currency = (charge.currency || 'usd').toLowerCase();
    customer.last_refund = {
      charge_id: charge.id,
      amount_refunded: charge.amount_refunded,
      currency,
      refunded_at: new Date().toISOString(),
    };
    return { detail: `charge_refunded: ${charge.amount_refunded} ${currency} on ${charge.id}` };
  });
}

function computeGraceAction(customer, now = new Date()) {
  if (customer.status !== 'past_due' || !customer.grace_period_start) {
    return { action: 'none', day: null };
  }
  const elapsedDays = Math.floor((now.getTime() - new Date(customer.grace_period_start).getTime()) / DAY_MS);

  if (elapsedDays >= GRACE_CANCEL_DAY) return { action: 'cancel', day: elapsedDays };
  if (elapsedDays >= GRACE_MESSAGE_ONLY_DAY) return { action: 'message_only', day: elapsedDays };
  if (GRACE_REMINDER_DAYS.includes(elapsedDays) && !customer.reminders_sent.includes(elapsedDays)) {
    return { action: 'reminder', day: elapsedDays };
  }
  return { action: 'none', day: elapsedDays };
}

function applyGraceAction(customerId, now = new Date()) {
  const customers = loadCustomers();
  const customer = customers[customerId];
  if (!customer) return { success: false, error: 'customer_not_found' };

  const { action, day } = computeGraceAction(customer, now);
  if (action === 'none') return { success: true, action, day };

  if (action === 'reminder') {
    customer.reminders_sent.push(day);
  } else if (action === 'message_only') {
    customer.service_level = 'message_only';
  } else if (action === 'cancel') {
    customer.status = 'cancelled';
    customer.service_level = 'none';
  }
  customer.updated_at = now.toISOString();
  customers[customerId] = customer;
  saveCustomers(customers);

  const receipt = appendLedgerReceipt({
    event_id: null,
    event_type: `grace_sweep.${action}`,
    customer_id: customerId,
    status: customer.status,
    service_level: customer.service_level,
    detail: `grace day ${day}: ${action}`,
  });

  return { success: true, action, day, ledgerReceipt: receipt };
}

module.exports = {
  get CUSTOMERS_PATH() { return getCustomersPath(); },
  get LEDGER_PATH() { return getLedgerPath(); },
  GRACE_REMINDER_DAYS,
  GRACE_MESSAGE_ONLY_DAY,
  GRACE_CANCEL_DAY,
  handleInvoicePaid,
  handleInvoicePaymentFailed,
  handleSubscriptionUpdated,
  handleSubscriptionDeleted,
  handleChargeRefunded,
  computeGraceAction,
  applyGraceAction,
  loadCustomers,
  saveCustomers,
  getEventObject,
};
