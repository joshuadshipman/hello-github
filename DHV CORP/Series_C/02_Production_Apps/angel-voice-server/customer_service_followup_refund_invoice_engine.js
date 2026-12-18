'use strict';
/**
 * customer_service_followup_refund_invoice_engine.js
 * PLUMBER-GTM-FOLLOWUP-CRM-01
 *
 * Previously this engine only queued gated intents and never sent anything.
 * It now has a real Twilio send path (messages.create, same call shape the
 * live SDK uses) that is EXERCISED against Twilio TEST credentials through
 * the repo's certified $0 stub transport (scripts/dod/certified-stubs/twilio-stub.js)
 * so no network call leaves this process and $0 is spent. Flipping
 * TRANSPORT_MODE to 'live' (a real twilio(accountSid, authToken) client) is
 * the gated row PLUMBER-GTM-FOLLOWUP-SEND-01 - this file never does that.
 *
 * Wires:
 *  1. Inbound plumbing call -> PlumbingCRM.handleIncomingCall -> Lead record
 *     the plumber can see the same day (plumbing_crm_engine.js, now called).
 *  2. Lead summary SMS to the plumber, sent within 60s of the call.
 *  3. Caller follow-up SMS sequence (EN/ES) loaded from
 *     Series_C/05_CRM_Lifecycle/02_Outreach_And_Demo_Booking/SMS_Sequences/,
 *     queued as gated OUTBOUND intents (live delivery stays behind SEND-01)
 *     and proven end-to-end by exercising the real send path once per
 *     language against Twilio test credentials.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PlumbingCRM } = require('../../Series_D/02_Production_Apps/add_on_foundry/plumbing_crm/plumbing_crm_engine.js');

const SMS_SEQUENCE_PATH = path.join(
  __dirname, '..', '05_CRM_Lifecycle', '02_Outreach_And_Demo_Booking', 'SMS_Sequences',
  'plumbing_caller_followup_sequence.json',
);

// Twilio-documented TEST credential shape (console "Test Credentials" pair).
// These are not a real account and cannot send; they exist only so the send
// path can be exercised deterministically at $0 with no live network call.
const TWILIO_TEST_CREDENTIALS = {
  accountSid: 'AC00000000000000000000000000TEST',
  authToken: 'test_auth_token_00000000000000', // secret-scanner:ignore - placeholder, not a real credential, never sent over the network
  fromNumber: '+15005550006', // Twilio magic "valid, can receive SMS" test number
};

function loadTwilioTransport(mode) {
  if (mode === 'live') {
    throw new Error('GATE VIOLATION: live Twilio transport is PLUMBER-GTM-FOLLOWUP-SEND-01 (gated JD), not this engine.');
  }
  // eslint-disable-next-line import/no-dynamic-require, global-require
  const cand1 = path.resolve(__dirname, '../../scripts/dod/certified-stubs/twilio-stub.js');
  const cand2 = path.resolve(__dirname, '../../../scripts/dod/certified-stubs/twilio-stub.js');
  return require(fs.existsSync(cand1) ? cand1 : cand2);
}

function hashId(prefix, ...parts) {
  return `${prefix}_${crypto.createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 12)}`;
}

function render(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, k) => (vars[k] == null ? '' : String(vars[k])));
}

/* --------------------------------------------------------------------- */
/* Gated outbox (LAWS_CORE gate 3): caller follow-up stays gated here.   */
/* --------------------------------------------------------------------- */

class GatedOutbox {
  constructor() { this.intents = []; }
  enqueue(intent) {
    const rec = Object.assign(
      { id: hashId('intent', JSON.stringify(intent), this.intents.length), gated: true, sent: false, gate: intent.gate || 'OUTBOUND' },
      intent,
    );
    this.intents.push(rec);
    return rec;
  }
  byGate(gate) { return this.intents.filter((i) => i.gate === gate); }
}

/* --------------------------------------------------------------------- */
/* Plumber follow-up engine                                               */
/* --------------------------------------------------------------------- */

class PlumberFollowupEngine {
  /**
   * @param {Object} [opts]
   * @param {string} [opts.crmDbPath] - PlumbingCRM persistence path (':memory:' default)
   * @param {string} [opts.transportMode] - 'test' (default, stub) or 'live' (throws)
   */
  constructor(opts = {}) {
    this.crm = opts.crm || new PlumbingCRM({ dbPath: opts.crmDbPath || ':memory:' });
    this.outbox = new GatedOutbox();
    this.transport = loadTwilioTransport(opts.transportMode || 'test');
    this.sequence = JSON.parse(fs.readFileSync(SMS_SEQUENCE_PATH, 'utf8'));
    this.sentLog = [];
  }

  buildPlumberSummarySms(lead) {
    return `New lead: ${lead.callerFirstName} called about "${lead.issueSummary}". `
      + `Caller: ${lead.callerPhone} (${lead.callerLanguage.toUpperCase()}). Lead ${lead.id} is in your CRM now.`;
  }

  /** Sends the plumber their lead summary SMS. Caller must invoke within 60s of the call. */
  async sendPlumberLeadSummary(lead) {
    const body = this.buildPlumberSummarySms(lead);
    const res = await this.transport.messages.create({
      from: TWILIO_TEST_CREDENTIALS.fromNumber,
      to: lead.plumberNotifyPhone,
      body,
    });
    const sentAt = Date.now();
    const elapsedMs = sentAt - new Date(lead.calledAt).getTime();
    const rec = { leadId: lead.id, kind: 'plumber_lead_summary', sid: res.sid, status: res.status, body, sentAt, elapsedMs };
    this.sentLog.push(rec);
    return rec;
  }

  /** Builds the localized EN/ES caller follow-up plan and queues it as gated OUTBOUND intents. */
  queueCallerFollowupSequence(lead) {
    const lang = lead.callerLanguage === 'es' ? 'es' : 'en';
    const vars = {
      callerFirstName: lead.callerFirstName,
      plumberBusinessName: lead.plumberBusinessName,
      issueSummary: lead.issueSummary,
      plumberPhone: lead.plumberNotifyPhone,
    };
    const calledAtMs = new Date(lead.calledAt).getTime();
    const steps = this.sequence.steps.map((s) => this.outbox.enqueue({
      gate: 'OUTBOUND',
      kind: 'caller_followup_sms',
      leadId: lead.id,
      step: s.step,
      template: s.template,
      language: lang,
      body: render(s[lang], vars),
      scheduledAt: calledAtMs + s.delayMinutes * 60000,
    }));
    return { leadId: lead.id, language: lang, steps };
  }

  /**
   * Proves the caller follow-up send path works end-to-end against Twilio
   * TEST credentials (never live). Does NOT mark the gated OUTBOUND intent
   * as sent - that stays gated under PLUMBER-GTM-FOLLOWUP-SEND-01.
   */
  async exerciseCallerFollowupSendPath(step) {
    const res = await this.transport.messages.create({
      from: TWILIO_TEST_CREDENTIALS.fromNumber,
      to: '+15005550006', // Twilio magic test "to" number - no real caller is contacted
      body: step.body,
    });
    return { leadId: step.leadId, step: step.step, language: step.language, sid: res.sid, status: res.status, exercised: true, liveSent: false };
  }

  /** Full pipeline for one inbound plumbing call. */
  async handlePlumbingCall(callPayload) {
    const lead = this.crm.handleIncomingCall(callPayload);
    const plumberSms = await this.sendPlumberLeadSummary(lead);
    const followup = this.queueCallerFollowupSequence(lead);
    const exercised = await this.exerciseCallerFollowupSendPath(followup.steps[0]);
    return { lead, plumberSms, followup, exercised };
  }
}

module.exports = { PlumberFollowupEngine, GatedOutbox, TWILIO_TEST_CREDENTIALS, SMS_SEQUENCE_PATH };

/* --------------------------------------------------------------------- */
/* Self-test                                                              */
/* --------------------------------------------------------------------- */

async function selfTest() {
  const assert = require('assert');
  const results = [];
  const t = async (name, fn) => {
    try { await fn(); results.push({ name, ok: true }); } catch (err) { results.push({ name, ok: false, err: err.stack || err.message }); }
  };

  await t('call intake creates a same-day lead the plumber can see', () => {
    const engine = new PlumberFollowupEngine();
    const lead = engine.crm.handleIncomingCall({
      plumberId: 'PLUMBER-DFW-01', plumberBusinessName: 'Dallas Fast Plumbing', plumberNotifyPhone: '+14695550001',
      callerPhone: '+14695559999', callerFirstName: 'Maria', callerLanguage: 'es', issueSummary: 'a burst pipe',
      externalCallId: 'CALL-ABC-1',
    });
    assert.ok(lead.id.startsWith('LEAD-'));
    const today = engine.crm.leadsForPlumberToday('PLUMBER-DFW-01');
    assert.strictEqual(today.length, 1);
    assert.strictEqual(today[0].visibleToPlumber, true);
    const dup = engine.crm.handleIncomingCall({ plumberId: 'PLUMBER-DFW-01', callerPhone: '+14695559999', externalCallId: 'CALL-ABC-1' });
    assert.strictEqual(dup.id, lead.id, 'idempotent on externalCallId');
  });

  await t('plumber lead summary SMS is sent within 60s of the call', async () => {
    const engine = new PlumberFollowupEngine();
    const lead = engine.crm.handleIncomingCall({
      plumberId: 'PLUMBER-DFW-02', plumberNotifyPhone: '+14695550002', callerPhone: '+14695558888',
      callerFirstName: 'John', callerLanguage: 'en', issueSummary: 'a clogged drain', calledAt: new Date().toISOString(),
    });
    const sms = await engine.sendPlumberLeadSummary(lead);
    assert.ok(sms.sid, 'twilio send path returned a sid');
    assert.ok(sms.elapsedMs < 60000, `plumber SMS must go out within 60s, took ${sms.elapsedMs}ms`);
    assert.ok(sms.body.includes(lead.id));
  });

  await t('caller follow-up sequence has EN and ES, queued gated and never auto-sent', () => {
    const engine = new PlumberFollowupEngine();
    const leadEn = engine.crm.handleIncomingCall({ plumberId: 'P1', callerPhone: '+14695551111', callerLanguage: 'en', issueSummary: 'a water heater leak' });
    const leadEs = engine.crm.handleIncomingCall({ plumberId: 'P1', callerPhone: '+14695552222', callerLanguage: 'es', issueSummary: 'una fuga de gas' });
    const planEn = engine.queueCallerFollowupSequence(leadEn);
    const planEs = engine.queueCallerFollowupSequence(leadEs);
    assert.strictEqual(planEn.language, 'en'); assert.strictEqual(planEs.language, 'es');
    assert.strictEqual(planEn.steps.length, 4); assert.strictEqual(planEs.steps.length, 4);
    assert.ok(planEn.steps.every((s) => !s.sent && s.gated && s.gate === 'OUTBOUND'));
    assert.ok(planEs.steps[0].body.includes('fuga de gas') || planEs.steps[0].body.includes('una fuga de gas'));
    assert.ok(engine.outbox.byGate('OUTBOUND').every((i) => i.sent === false), 'LAWS_CORE: nothing is live-sent by this engine');
  });

  await t('caller follow-up real send path is exercised against Twilio TEST credentials only, not live', async () => {
    const engine = new PlumberFollowupEngine();
    const lead = engine.crm.handleIncomingCall({ plumberId: 'P2', callerPhone: '+14695553333', callerLanguage: 'en', issueSummary: 'a running toilet' });
    const plan = engine.queueCallerFollowupSequence(lead);
    const exercised = await engine.exerciseCallerFollowupSendPath(plan.steps[0]);
    assert.ok(exercised.sid.startsWith('SM_STUB_'), 'routed through the certified $0 stub, never a live network call');
    assert.strictEqual(exercised.liveSent, false);
    assert.throws(() => loadTwilioTransport('live'), /GATE VIOLATION/, 'live transport stays gated behind SEND-01');
  });

  await t('full pipeline: call -> lead -> plumber SMS <60s -> gated caller EN/ES sequence', async () => {
    const engine = new PlumberFollowupEngine();
    const result = await engine.handlePlumbingCall({
      plumberId: 'PLUMBER-DFW-03', plumberBusinessName: 'Metroplex Plumbing Co', plumberNotifyPhone: '+14695550099',
      callerPhone: '+14695557777', callerFirstName: 'Carlos', callerLanguage: 'es', issueSummary: 'no hay agua caliente',
    });
    assert.ok(result.lead.id); assert.ok(result.plumberSms.elapsedMs < 60000);
    assert.strictEqual(result.followup.language, 'es');
    assert.ok(result.exercised.sid);
    assert.strictEqual(result.exercised.liveSent, false);
  });

  const failed = results.filter((r) => !r.ok);
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : '  -> ' + r.err}`);
  console.log(`\nSELF-TEST ${failed.length ? 'FAILED' : 'OK'}: ${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
}

if (require.main === module) {
  if (process.argv.includes('--self-test')) selfTest();
  else { console.log('Usage: node customer_service_followup_refund_invoice_engine.js --self-test'); process.exit(2); }
}
