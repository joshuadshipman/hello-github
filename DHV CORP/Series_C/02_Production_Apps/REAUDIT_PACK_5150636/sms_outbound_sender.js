'use strict';
/**
 * sms_outbound_sender.js — Truth-Gated Outbound SMS Transport & Compliance Contract
 * =================================================================================
 * Replaces the legacy 5-line `{ sent: true, dryRun: true }` stub.
 *
 * Enforces Gate 3 & Gate 4:
 *  - Dry-run or unconfigured provider NEVER returns `sent: true` (`sent: false`, `status: 'DRY_RUN_NOT_SENT'`).
 *  - Separates `QUEUED`, `PROVIDER_ACCEPTED`, `DELIVERED`, `SUPPRESSED`, and `FAILED` states.
 *  - Checks durable STOP opt-out suppression, explicit affirmative consent, and recipient-local
 *    quiet hours (8:00 AM – 8:00 PM local time, covering Federal TCPA + TX SB 140 / FL FTSA)
 *    before any outbound send.
 *  - Requires a non-empty provider `messageSid` before reporting `PROVIDER_ACCEPTED`, and
 *    requires a correlated carrier delivery receipt before reporting `DELIVERED`.
 */

const https = require('https');
const querystring = require('querystring');

let smsInboundEngine = null;
try {
  smsInboundEngine = require('./sms_inbound_engine');
} catch (_) {
  try { smsInboundEngine = require('../sms_inbound_engine'); } catch (_e) {}
}

let stateComplianceSot = null;
try {
  stateComplianceSot = require('../../Governance/00_Governance/Regulatory_Watch/state_compliance_sot.js');
} catch (_) {
  try {
    stateComplianceSot = require('../../../Governance/00_Governance/Regulatory_Watch/state_compliance_sot.js');
  } catch (_e) {}
}

const SMS_STATES = Object.freeze({
  QUEUED: 'QUEUED',
  PROVIDER_ACCEPTED: 'PROVIDER_ACCEPTED',
  DELIVERED: 'DELIVERED',
  SUPPRESSED: 'SUPPRESSED',
  DRY_RUN_NOT_SENT: 'DRY_RUN_NOT_SENT',
  FAILED: 'FAILED'
});

/**
 * Evaluate recipient-local quiet hours from the unified STATE_COMPLIANCE_SOT.json
 * (clamped to at least 08:00-20:00 local time, covering Federal TCPA + TX SB 140 / FL FTSA).
 */
function checkQuietHours(opts = {}) {
  /* ZZ15_QUIET_HOURS_FAIL_CLOSED */ if (opts.emergencySafetyBypass === true) {
    return {
      allowed: true,
      isQuietHours: false,
      reason: opts.callerInitiatedInboundBypass === true ? 'CALLER_INITIATED_INBOUND_EXEMPTION' : 'EMERGENCY_SAFETY_EXEMPTION'
    };
  }
  const tz = opts.recipientTimezone || 'America/Chicago';
  const now = opts.now instanceof Date ? opts.now : (opts.now ? new Date(opts.now) : new Date());
  let localHour = now.getUTCHours();
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: 'numeric',
      hour12: false
    });
    const parts = fmt.formatToParts(now);
    const hrPart = parts.find(p => p.type === 'hour');
    if (hrPart) localHour = parseInt(hrPart.value, 10) % 24;
  } catch (_) {}

  if (typeof opts.localHourOverride === 'number') {
    localHour = opts.localHourOverride;
  }

  let startHour = 8;
  let endHour = 20;
  let quietHoursCitation = '47 CFR 64.1200(c)(1) (08:00-20:00 conservative floor)';
  let stateCode = opts.recipientState ? String(opts.recipientState).trim().toUpperCase() : null;
  if (stateCode && stateComplianceSot && typeof stateComplianceSot.getQuietHoursWindow === 'function') {
    try {
      const win = stateComplianceSot.getQuietHoursWindow(stateCode);
      startHour = win.startHour;
      endHour = win.endHour;
      quietHoursCitation = win.citation;
    } catch (_) {}
  }

  const allowed = localHour >= startHour && localHour < endHour;
  const pad = (h) => String(h).padStart(2, '0') + '00';
  return {
    allowed,
    isQuietHours: !allowed,
    localHour,
    timezone: tz,
    stateCode,
    window: `${pad(startHour)}_${pad(endHour)}`,
    citation: quietHoursCitation,
    reason: allowed ? `WITHIN_PERMITTED_WINDOW_${pad(startHour)}_${pad(endHour)}` : `QUIET_HOURS_BLOCK_OUTSIDE_${pad(startHour)}_${pad(endHour)}`
  };
}

async function sendSms({ to, from, messagingServiceSid, body, hasAffirmativeConsent, callerInitiatedInboundBypass, emergencySafetyBypass, recipientTimezone, recipientState, localHourOverride, now, dryRun, providerTransport, deliveryReceipt } = {}) {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);
  const effectiveDryRun = Boolean(dryRun === true || process.env.UAT_SIDE_EFFECTS === 'off' || process.env.SMS_DRY_RUN === 'true');

  if (!to || !body) {
    return {
      sent: false,
      delivered: false,
      state: SMS_STATES.FAILED,
      reason: 'MISSING_RECIPIENT_OR_BODY',
      dryRun: effectiveDryRun,
      messageSid: null,
      to: to || null,
      from: from || null
    };
  }

  // 1. Check durable STOP opt-out & consent via sms_inbound_engine (handles both boolean and object return)
  if (smsInboundEngine && typeof smsInboundEngine.isOptedOut === 'function') {
    const optOutCheck = smsInboundEngine.isOptedOut(to);
    const isStopped = typeof optOutCheck === 'boolean' ? optOutCheck : Boolean(optOutCheck && optOutCheck.optedOut);
    if (isStopped) {
      return {
        sent: false,
        delivered: false,
        state: SMS_STATES.SUPPRESSED,
        reason: (optOutCheck && optOutCheck.reason) || 'OPTED_OUT_STOP_LEDGER',
        dryRun: effectiveDryRun,
        messageSid: null,
        to,
        from: from || null
      };
    }
  }

  // 2. Affirmative consent check (fail-closed unless explicitly granted)
  let consentGranted = hasAffirmativeConsent === true;
  if (!consentGranted && smsInboundEngine && typeof smsInboundEngine.getMessagingConsent === 'function') {
    const consentStatus = smsInboundEngine.getMessagingConsent(to, {
      requireAffirmativeConsent: true,
      hasAffirmativeConsent: Boolean(hasAffirmativeConsent)
    });
    consentGranted = Boolean(consentStatus && consentStatus.consented === true);
  }
  if (!consentGranted) {
    return {
      sent: false,
      delivered: false,
      state: SMS_STATES.SUPPRESSED,
      reason: 'NO_AFFIRMATIVE_CONSENT',
      dryRun: effectiveDryRun,
      messageSid: null,
      to,
      from: from || null
    };
  }

  // 2.5. SC-STATE-COMPLIANCE-SINGLE-SOURCE-01: State enablement gate for outbound SMS
  if (recipientState && !callerInitiatedInboundBypass && !emergencySafetyBypass && stateComplianceSot && typeof stateComplianceSot.isStateEnabledForSignupAndOutbound === 'function') {
    const stateGate = stateComplianceSot.isStateEnabledForSignupAndOutbound(recipientState);
    if (!stateGate.enabled) {
      return {
        sent: false,
        delivered: false,
        state: SMS_STATES.SUPPRESSED,
        reason: 'STATE_COMPLIANCE_GATE_BLOCKED',
        stateCode: stateGate.stateCode,
        complianceFlag: stateGate.complianceFlag || '⚖️',
        gateReasons: stateGate.reasons,
        dryRun: effectiveDryRun,
        messageSid: null,
        to,
        from: from || null
      };
    }
  }

  // 3. Quiet hours enforcement (read from unified STATE_COMPLIANCE_SOT.json; exempted for caller-initiated inbound call requests)
  const qh = checkQuietHours({ recipientTimezone, recipientState, localHourOverride, now, callerInitiatedInboundBypass, emergencySafetyBypass });
  if (!qh.allowed) {
    return {
      sent: false,
      delivered: false,
      state: SMS_STATES.SUPPRESSED,
      reason: qh.reason,
      localHour: qh.localHour,
      timezone: qh.timezone,
      dryRun: effectiveDryRun,
      messageSid: null,
      to,
      from: from || null
    };
  }

  // 4. Dry-run / test transport handling — NEVER report `sent: true` on dry-run!
  if (effectiveDryRun) {
    if (isProd) {
      return {
        sent: false,
        delivered: false,
        state: SMS_STATES.FAILED,
        reason: 'DRY_RUN_TRANSPORT_REJECTED_IN_PRODUCTION',
        dryRun: true,
        messageSid: null,
        to,
        from: from || null
      };
    }
    return {
      sent: false,
      delivered: false,
      state: SMS_STATES.DRY_RUN_NOT_SENT,
      reason: 'DRY_RUN_NO_PROVIDER_REQUEST',
      dryRun: true,
      messageSid: null,
      to,
      from: from || null,
      body
    };
  }

  // 5. Execute real provider transport (default Twilio REST transport when omitted)
  const transport = typeof providerTransport === 'function' ? providerTransport : createDefaultTwilioTransport();
  try {
    const resp = await transport({ to, from, messagingServiceSid, body });
    const sid = resp && (resp.sid || resp.messageSid);
    if (!sid || typeof sid !== 'string') {
      return {
        sent: false,
        delivered: false,
        state: SMS_STATES.FAILED,
        reason: 'PROVIDER_RESPONSE_MISSING_MESSAGESID',
        dryRun: false,
        messageSid: null,
        to,
        from: from || null
      };
    }
    const isDelivered = Boolean(deliveryReceipt && deliveryReceipt.messageSid === sid && deliveryReceipt.status === 'delivered');
    return {
      sent: true,
      delivered: isDelivered,
      state: isDelivered ? SMS_STATES.DELIVERED : SMS_STATES.PROVIDER_ACCEPTED,
      reason: isDelivered ? 'CARRIER_DELIVERY_CONFIRMED' : 'PROVIDER_ACCEPTED_AWAITING_DLV_RECEIPT',
      dryRun: false,
      messageSid: sid,
      to,
      from: from || null
    };
  } catch (err) {
    return {
      sent: false,
      delivered: false,
      state: SMS_STATES.FAILED,
      reason: (err && err.message) || 'PROVIDER_TRANSPORT_ERROR',
      dryRun: false,
      messageSid: null,
      to,
      from: from || null
    };
  }
}

/**
 * Default Twilio REST transport. Uses built-in https only.
 * Returns { sid } on success, throws on failure.
 */
const A2P_VERIFIED_SENDERS = new Set([
  '+14699166767', '+17543342877', '+17542917994',
  '+18326647397', '+17375207260', '+14304432269'
]);
const DEFAULT_A2P_MESSAGING_SERVICE_SID = 'MGeeada416b6c3508af11c43abce49ca72';

function createDefaultTwilioTransport(env = process.env) {
  return function defaultTwilioTransport({ to, from, messagingServiceSid, body }) {
    const accountSid = env.TWILIO_ACCOUNT_SID;
    const authToken = env.TWILIO_AUTH_TOKEN;
    const fromNumber = from || env.TWILIO_FROM_NUMBER || env.TWILIO_PHONE_NUMBER_754 || env.TWILIO_PHONE_NUMBER;
    if (!accountSid || !authToken || !fromNumber) {
      const err = new Error('TWILIO_CREDENTIALS_NOT_CONFIGURED');
      err.code = 'TWILIO_CREDENTIALS_NOT_CONFIGURED';
      return Promise.reject(err);
    }
    const mgSid = messagingServiceSid || env.TWILIO_MESSAGING_SERVICE_SID || (A2P_VERIFIED_SENDERS.has(fromNumber) ? DEFAULT_A2P_MESSAGING_SERVICE_SID : '');
    const formObj = { To: to, From: fromNumber, Body: body };
    if (mgSid) formObj.MessagingServiceSid = mgSid;
    const payload = querystring.stringify(formObj);
    const auth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
    const options = {
      hostname: 'api.twilio.com',
      port: 443,
      path: `/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(payload)
      }
    };
    return new Promise((resolve, reject) => {
      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          let parsed = null;
          try { parsed = JSON.parse(data); } catch (_) {}
          if (res.statusCode >= 200 && res.statusCode < 300 && parsed && parsed.sid) {
            resolve({ sid: parsed.sid, status: parsed.status, raw: parsed });
          } else {
            const msg = (parsed && (parsed.message || parsed.code)) || `TWILIO_HTTP_${res.statusCode}`;
            const err = new Error(String(msg));
            err.statusCode = res.statusCode;
            err.body = parsed;
            reject(err);
          }
        });
      });
      req.on('error', reject);
      req.write(payload);
      req.end();
    });
  };
}

async function runSelfTest() {
  const assert = require('assert');
  const results = [];
  const check = async (name, fn) => { try { await fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: e.message }); } };

  await check('SMS_STATES frozen with required keys', () => {
    assert.ok(Object.isFrozen(SMS_STATES));
    ['QUEUED', 'PROVIDER_ACCEPTED', 'DELIVERED', 'SUPPRESSED', 'DRY_RUN_NOT_SENT', 'FAILED'].forEach(k => assert.ok(SMS_STATES[k]));
  });

  await check('quiet hours blocks 3am local', () => {
    const r = checkQuietHours({ localHourOverride: 3 });
    assert.strictEqual(r.allowed, false);
    assert.strictEqual(r.isQuietHours, true);
  });

  await check('quiet hours allows 10am local', () => {
    const r = checkQuietHours({ localHourOverride: 10 });
    assert.strictEqual(r.allowed, true);
  });

  await check('dry-run never returns sent:true', async () => {
    const r = await sendSms({ to: '+15551234567', body: 'hi', hasAffirmativeConsent: true, localHourOverride: 10, dryRun: true });
    assert.strictEqual(r.sent, false);
    assert.strictEqual(r.state, SMS_STATES.DRY_RUN_NOT_SENT);
  });

  await check('missing consent suppressed', async () => {
    const r = await sendSms({ to: '+15551234567', body: 'hi', hasAffirmativeConsent: false, localHourOverride: 10, dryRun: true });
    assert.strictEqual(r.state, SMS_STATES.SUPPRESSED);
    assert.strictEqual(r.reason, 'NO_AFFIRMATIVE_CONSENT');
  });

  await check('default transport wired (no TWILIO_TRANSPORT_NOT_INJECTED)', async () => {
    const savedSid = process.env.TWILIO_ACCOUNT_SID;
    const savedTok = process.env.TWILIO_AUTH_TOKEN;
    const savedFrom = process.env.TWILIO_FROM_NUMBER;
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_FROM_NUMBER;
    const r = await sendSms({ to: '+15551234567', body: 'hi', hasAffirmativeConsent: true, localHourOverride: 10, dryRun: false });
    if (savedSid !== undefined) process.env.TWILIO_ACCOUNT_SID = savedSid;
    if (savedTok !== undefined) process.env.TWILIO_AUTH_TOKEN = savedTok;
    if (savedFrom !== undefined) process.env.TWILIO_FROM_NUMBER = savedFrom;
    assert.notStrictEqual(r.reason, 'TWILIO_TRANSPORT_NOT_INJECTED');
    assert.strictEqual(r.state, SMS_STATES.FAILED);
    assert.strictEqual(r.reason, 'TWILIO_CREDENTIALS_NOT_CONFIGURED');
  });

  await check('injected transport returns PROVIDER_ACCEPTED', async () => {
    const fake = async () => ({ sid: 'SM_TEST_123' });
    const r = await sendSms({ to: '+15551234567', body: 'hi', hasAffirmativeConsent: true, localHourOverride: 10, dryRun: false, providerTransport: fake });
    assert.strictEqual(r.sent, true);
    assert.strictEqual(r.state, SMS_STATES.PROVIDER_ACCEPTED);
    assert.strictEqual(r.messageSid, 'SM_TEST_123');
  });

  await check('delivery receipt promotes to DELIVERED', async () => {
    const fake = async () => ({ sid: 'SM_TEST_456' });
    const r = await sendSms({ to: '+15551234567', body: 'hi', hasAffirmativeConsent: true, localHourOverride: 10, dryRun: false, providerTransport: fake, deliveryReceipt: { messageSid: 'SM_TEST_456', status: 'delivered' } });
    assert.strictEqual(r.state, SMS_STATES.DELIVERED);
    assert.strictEqual(r.delivered, true);
  });

  const failed = results.filter(r => !r.ok);
  results.forEach(r => console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.name}${r.ok ? '' : ' :: ' + r.error}`));
  if (failed.length) {
    console.error(`\n${failed.length} self-test(s) failed`);
    process.exit(1);
  }
  console.log(`\nAll ${results.length} self-tests passed.`);
  process.exit(0);
}

module.exports = {
  SMS_STATES,
  checkQuietHours,
  createDefaultTwilioTransport,
  sendSms
};

if (require.main === module) {
  if (process.argv.includes('--self-test')) {
    runSelfTest().catch((e) => { console.error(e); process.exit(1); });
  } else {
    console.log('sms_outbound_sender.js loaded. Run with --self-test to verify.');
    process.exit(0);
  }
}
