'use strict';
/**
 * api/_lib/series_c_webhook_router.js
 * ===================================
 * Self-contained Vercel serverless lifecycle router for Stripe events:
 *   - checkout.session.completed (Series C tenant onboarding vs Series D fulfillment)
 *   - invoice.paid / invoice.payment_succeeded
 *   - invoice.payment_failed (Day 1/3/7/14/30/60 dunning staging in DRAFT_ONLY_GATE_3_HOLD)
 *   - customer.subscription.updated / customer.subscription.deleted (churn recovery staging)
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REPO = 'joshuadshipman/dhv-leads';
const FROZEN_ESTATE_DIDS = new Set(['+14699166767', '+19723099156', '+17543342877']);

function normalizeE164(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return digits.length >= 8 ? `+${digits}` : '';
}

async function persistRecord(relPath, prefix, record) {
  const localDir = process.env.LEADS_LOCAL_DIR;
  const safeName = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.json`;
  if (localDir) {
    fs.mkdirSync(localDir, { recursive: true });
    fs.writeFileSync(path.join(localDir, safeName), JSON.stringify(record, null, 2));
    return { stored: true, target: 'local_disk', file: safeName };
  }

  const token = process.env.LEADS_GITHUB_TOKEN;
  if (!token) {
    return { stored: false, target: 'ephemeral_log' };
  }

  try {
    const ghPath = `${relPath}/${safeName}`;
    const gh = await fetch(`https://api.github.com/repos/${REPO}/contents/${ghPath}`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'aaio-trades-webhook-router',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: `stripe-webhook: ${relPath} ${record.eventType || record.eventId || safeName}`,
        content: Buffer.from(JSON.stringify(record, null, 2), 'utf8').toString('base64')
      })
    });
    return { stored: gh.status === 201 || gh.status === 200, target: 'github_leads', status: gh.status };
  } catch (err) {
    return { stored: false, target: 'github_error', error: err.message };
  }
}

function buildDunningStage(inv) {
  const meta = inv.metadata || {};
  const daysPastDue = Number(meta.daysPastDue || 1);
  const amountUsd = Number(inv.amount_due || 19900) / 100;
  const tenantId = meta.tenantId || inv.customer || 'tnt_unknown';
  const biz = meta.businessName || tenantId;

  let stage = 'DUNNING_DAY_1_SOFT_REMINDER';
  let serviceState = 'active';
  let channel = 'email';
  let templateId = 'dunning_email_day1_gentle';

  if (daysPastDue >= 60) {
    stage = 'DUNNING_DAY_60_LEGAL_REFERRAL';
    serviceState = 'suspended';
    channel = 'legal_referral';
    templateId = 'dunning_legal_day60_referral';
  } else if (daysPastDue >= 30) {
    stage = 'DUNNING_DAY_30_DOWNGRADE';
    serviceState = 'downgraded_voicemail';
    channel = 'system_downgrade';
    templateId = 'dunning_notice_day30_downgrade';
  } else if (daysPastDue >= 14) {
    stage = 'DUNNING_DAY_14_PHONE_PROMPT';
    serviceState = 'grace_period';
    channel = 'voice';
    templateId = 'dunning_voice_day14_phone_pay';
  } else if (daysPastDue >= 7) {
    stage = 'DUNNING_DAY_7_PAUSE_WARNING';
    serviceState = 'active';
    channel = 'sms';
    templateId = 'dunning_sms_day7_card_update';
  } else if (daysPastDue >= 3) {
    stage = 'DUNNING_DAY_3_SECOND_NOTICE';
    serviceState = 'active';
    channel = 'email';
    templateId = 'dunning_email_day3_second_notice';
  }

  return {
    invoiceId: inv.id || 'in_unknown',
    customerId: inv.customer || null,
    tenantId,
    businessName: biz,
    daysPastDue,
    amountUsd,
    stage,
    serviceState,
    channel,
    templateId,
    gateStatus: 'DRAFT_ONLY_GATE_3_HOLD',
    quietHoursEnforced: '21:00-08:00',
    haltOnPaymentOrDispute: true,
    liveSendExecuted: false,
    billingPortalEndpoint: '/api/billing-portal'
  };
}

async function routeStripeEvent(event, opts = {}) {
  const type = event.type;
  const obj = (event.data && event.data.object) || {};

  if (type === 'checkout.session.completed') {
    const meta = obj.metadata || {};
    const series = String(meta.series || (meta.trade ? 'Series_C' : 'Series_D'));
    const sessionId = obj.id || `cs_${Date.now()}`;

    if (series === 'Series_C') {
      const trade = String(meta.trade || meta.vertical || 'plumbing').toLowerCase();
      const tier = String(meta.tier || 'standard_249');
      const businessName = String(meta.businessName || obj.customer_details?.name || 'Pending Trade Shop').trim();
      const assignedDid = normalizeE164(meta.assignedDid);
      const didBlocked = assignedDid && FROZEN_ESTATE_DIDS.has(assignedDid);
      const slug = businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'shop';
      const tenantId = `tnt_${trade}_${slug}_${crypto.createHash('sha256').update(sessionId).digest('hex').slice(0, 6)}`;

      const onboardingRecord = {
        eventId: event.id || null,
        eventType: type,
        ts: new Date().toISOString(),
        series: 'Series_C',
        tenantId,
        businessName,
        trade,
        tier,
        customerId: obj.customer || null,
        subscriptionId: obj.subscription || null,
        customerEmail: (obj.customer_details && obj.customer_details.email) || obj.customer_email || null,
        escalationPhone: normalizeE164(meta.escalationPhone || obj.customer_details?.phone),
        serviceZips: typeof meta.serviceZips === 'string' ? meta.serviceZips.split(',').filter(Boolean) : (meta.serviceZips || []),
        assignedDid: didBlocked ? null : (assignedDid || null),
        didViolationBlocked: Boolean(didBlocked),
        provisioningStatus: didBlocked ? 'EXCEPTION_FROZEN_DID_BLOCKED' : (assignedDid ? 'PROVISIONED_READY' : 'DEDICATED_DID_PENDING_PROVISIONING'),
        containerPath: `DHV CORP/Series_C/07_Client_Operations/Client_Containers/${tenantId}`
      };

      const persisted = await persistRecord('onboarding/trades', `onboard_${tenantId}`, onboardingRecord);

      let smsTriggerResult = null;
      if (typeof opts.onSmsIntake === 'function') {
        smsTriggerResult = await opts.onSmsIntake(event, onboardingRecord);
      }

      return {
        handled: true,
        series: 'Series_C',
        action: 'TENANT_ONBOARDING_STAGED',
        tenantId,
        provisioningStatus: onboardingRecord.provisioningStatus,
        didViolationBlocked: onboardingRecord.didViolationBlocked,
        persisted,
        smsTriggerResult
      };
    }

    const sdRecord = {
      eventId: event.id || null,
      eventType: type,
      ts: new Date().toISOString(),
      series: 'Series_D',
      sessionId,
      skuId: meta.sku_id || meta.skuId || 'unknown',
      customerEmail: (obj.customer_details && obj.customer_details.email) || obj.customer_email || null,
      creditVoucher: meta.credit_voucher_code || null,
      amountTotalCents: Number(obj.amount_total || 0)
    };
    const persisted = await persistRecord('fulfillment/series_d', `sd_${sdRecord.skuId}`, sdRecord);
    return {
      handled: true,
      series: 'Series_D',
      action: 'DIGITAL_FULFILLMENT_RECORDED',
      skuId: sdRecord.skuId,
      persisted
    };
  }

  if (type === 'invoice.paid' || type === 'invoice.payment_succeeded') {
    const paidRecord = {
      eventId: event.id || null,
      eventType: type,
      ts: new Date().toISOString(),
      invoiceId: obj.id || 'in_unknown',
      customerId: obj.customer || null,
      subscriptionId: obj.subscription || null,
      amountPaidCents: Number(obj.amount_paid || 0),
      currency: obj.currency || 'usd',
      dunningCleared: true
    };
    const persisted = await persistRecord('invoices/paid', `inv_paid_${paidRecord.invoiceId}`, paidRecord);
    return {
      handled: true,
      action: 'INVOICE_PAID_DUNNING_CLEARED',
      status: 'active',
      serviceLevel: 'full',
      invoiceId: paidRecord.invoiceId,
      amountPaidCents: paidRecord.amountPaidCents,
      persisted
    };
  }

  if (type === 'invoice.payment_failed') {
    const dunning = buildDunningStage(obj);
    const persisted = await persistRecord('invoices/dunning', `dunning_${dunning.invoiceId}`, {
      eventId: event.id || null,
      eventType: type,
      ts: new Date().toISOString(),
      ...dunning
    });
    return {
      handled: true,
      action: 'DUNNING_RECOVERY_STAGED',
      dunning,
      persisted
    };
  }

  if (type === 'customer.subscription.updated' || type === 'customer.subscription.deleted') {
    const isCancel = type === 'customer.subscription.deleted' || obj.cancel_at_period_end === true;
    const subRecord = {
      eventId: event.id || null,
      eventType: type,
      ts: new Date().toISOString(),
      subscriptionId: obj.id || 'sub_unknown',
      customerId: obj.customer || null,
      status: obj.status || (isCancel ? 'canceled' : 'active'),
      cancelAtPeriodEnd: Boolean(obj.cancel_at_period_end),
      churnRecoveryGate: isCancel ? 'DRAFT_ONLY_GATE_3_HOLD' : 'NONE'
    };
    const persisted = await persistRecord('subscriptions/trades', `sub_${subRecord.subscriptionId}`, subRecord);
    return {
      handled: true,
      action: isCancel ? 'CHURN_RECOVERY_STAGED' : 'SUBSCRIPTION_UPDATED',
      subscription: subRecord,
      persisted
    };
  }

  return {
    handled: false,
    action: 'IGNORED_UNHANDLED_EVENT_TYPE',
    eventType: type
  };
}

module.exports = {
  routeStripeEvent,
  buildDunningStage,
  normalizeE164,
  FROZEN_ESTATE_DIDS
};
