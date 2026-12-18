#!/usr/bin/env node
'use strict';
/**
 * Self-test for post_call_link_sender.js (REDTEAM-TCPA-SMS-CONSENT-LEDGER-01).
 * No network calls are made — POSTCALL_SMS_ENABLED / consent / opt-out gates
 * are exercised directly so this never dials Twilio. Exits 0 on pass, 1 on fail.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const modulePath = path.join(__dirname, 'post_call_link_sender.js');
delete process.env.POSTCALL_SMS_ENABLED;
delete process.env.TWILIO_ACCOUNT_SID;
delete process.env.TWILIO_AUTH_TOKEN;
delete process.env.POSTCALL_SMS_FROM_NUMBER;
const sender = require(modulePath);

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'postcall-selftest-'));
}

(async () => {
  // ---- DoD 1: default-disabled -------------------------------------------------
  {
    const dir = tmpDir();
    const result = await sender.sendPostCallLink({ record: { callSid: 'CA1', from: '+15551234567', language: 'en' }, link: 'https://example.test/call/CA1', transcriptDir: dir });
    assert.strictEqual(result.sent, false, 'must not send when POSTCALL_SMS_ENABLED is unset');
    assert.ok(/POSTCALL_SMS_ENABLED/.test(result.reason), 'reason must name the disabled flag');
  }

  // ---- DoD 2: transactional-only copy — no promo/marketing language -----------
  {
    const body = sender.buildMessageBody('https://example.test/call/CA1', 'en');
    const bodyEs = sender.buildMessageBody('https://example.test/call/CA1', 'es');
    const banned = /\b(offer|discount|% off|save \$|sale|promo|free quote|sign up|upgrade|bonus|win|limited time)\b/i;
    assert.ok(!banned.test(body), 'EN body must contain no promotional copy: ' + body);
    assert.ok(!banned.test(bodyEs), 'ES body must contain no promotional copy: ' + bodyEs);
    assert.ok(/https:\/\/example\.test\/call\/CA1/.test(body), 'body must carry the transactional FNOL link');
    assert.ok(/STOP/.test(body) && /HELP/.test(body), 'body must carry opt-out/help instructions');
  }

  // ---- DoD 3: Consent Ledger — required fields persisted -----------------------
  {
    const dir = tmpDir();
    const entry = sender.recordConsent(dir, {
      from: '+15551234567', callSid: 'CA2', audioPointer: 'gs://bucket/calls/CA2/recording.wav',
      disclosureScript: 'By replying yes you agree to receive one text with your claim summary link.',
      affirmativeResponse: true, language: 'en',
    });
    assert.ok(entry.timestamp, 'ledger entry must carry a timestamp');
    assert.strictEqual(entry.from, '+15551234567');
    assert.strictEqual(entry.callSid, 'CA2');
    assert.strictEqual(entry.audioPointer, 'gs://bucket/calls/CA2/recording.wav');
    assert.ok(/agree to receive/.test(entry.disclosureScript), 'exact disclosure script must be persisted');
    assert.strictEqual(entry.affirmativeResponse, true);
    const onDisk = JSON.parse(fs.readFileSync(path.join(dir, sender.CONSENT_LEDGER_FILE), 'utf8'));
    assert.strictEqual(onDisk.length, 1, 'ledger file must persist the entry');
    assert.strictEqual(sender.hasAffirmativeConsent(dir, { callSid: 'CA2' }), true);
    assert.strictEqual(sender.hasAffirmativeConsent(dir, { callSid: 'CA-UNKNOWN' }), false, 'no consent for an unrelated call');
  }

  // ---- DoD 1+3 combined: enabled but NO consent logged => still skipped --------
  {
    const dir = tmpDir();
    process.env.POSTCALL_SMS_ENABLED = 'true';
    const result = await sender.sendPostCallLink({ record: { callSid: 'CA3', from: '+15551234567', language: 'en' }, link: 'https://example.test/call/CA3', transcriptDir: dir });
    assert.strictEqual(result.sent, false, 'must not send without a consent ledger entry');
    assert.ok(/consent/.test(result.reason), 'reason must name missing consent: ' + result.reason);
    delete process.env.POSTCALL_SMS_ENABLED;
  }

  // ---- DoD 4: STOP suppression — consent present but caller opted out ----------
  {
    const dir = tmpDir();
    sender.recordConsent(dir, { from: '+15559998888', callSid: 'CA4', audioPointer: 'gs://b/CA4.wav', disclosureScript: 'disclosure', affirmativeResponse: true });
    fs.writeFileSync(path.join(dir, sender.OPTOUT_FILE), JSON.stringify([{ from: '+15559998888', action: 'STOP', ts: new Date().toISOString() }]), 'utf8');
    assert.strictEqual(sender.isOptedOut(dir, '+15559998888'), true, 'STOP must be detected');
    process.env.POSTCALL_SMS_ENABLED = 'true';
    const result = await sender.sendPostCallLink({ record: { callSid: 'CA4', from: '+15559998888', language: 'en' }, link: 'https://example.test/call/CA4', transcriptDir: dir });
    assert.strictEqual(result.sent, false, 'must not send to an opted-out number even with consent + enabled');
    assert.ok(/opt-out/.test(result.reason), 'reason must name the STOP suppression: ' + result.reason);
    delete process.env.POSTCALL_SMS_ENABLED;
  }

  // ---- STOP then START un-suppresses (sms_inbound_engine.js convention) --------
  {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, sender.OPTOUT_FILE), JSON.stringify([
      { from: '+15550001111', action: 'STOP', ts: '2026-01-01T00:00:00.000Z' },
      { from: '+15550001111', action: 'START', ts: '2026-01-02T00:00:00.000Z' },
    ]), 'utf8');
    assert.strictEqual(sender.isOptedOut(dir, '+15550001111'), false, 'latest action START must un-suppress');
  }

  // ---- Fully-gated path: enabled + consent + not opted out, but NO Twilio
  // credentials configured => still refuses to send (never fabricates a send,
  // never contacts the network in this test run) -----------------------------
  {
    const dir = tmpDir();
    sender.recordConsent(dir, { from: '+15552223333', callSid: 'CA5', audioPointer: 'gs://b/CA5.wav', disclosureScript: 'disclosure', affirmativeResponse: true });
    process.env.POSTCALL_SMS_ENABLED = 'true';
    const result = await sender.sendPostCallLink({ record: { callSid: 'CA5', from: '+15552223333', language: 'en' }, link: 'https://example.test/call/CA5', transcriptDir: dir });
    assert.strictEqual(result.sent, false, 'must refuse without Twilio credentials configured');
    assert.ok(/Twilio credentials/.test(result.reason), 'reason must name missing credentials: ' + result.reason);
    const outbox = JSON.parse(fs.readFileSync(path.join(dir, sender.OUTBOX_FILE), 'utf8'));
    assert.ok(outbox.some(o => o.status === 'SKIPPED' && o.callSid === 'CA5'), 'outbox ledger must record the skipped attempt');
    delete process.env.POSTCALL_SMS_ENABLED;
  }

  // ---- Outbox route: fail-closed (404) with no token configured ---------------
  {
    const dir = tmpDir();
    delete process.env.POSTCALL_OUTBOX_TOKEN;
    let status = null, body = '';
    const res = { writeHead: (s) => { status = s; }, end: (b) => { body = b || ''; } };
    const handled = sender.handleOutboxRequest({ method: 'GET' }, res, { pathname: '/postcall/outbox', query: {} }, { transcriptDir: dir });
    assert.strictEqual(handled, true);
    assert.strictEqual(status, 404, 'outbox route must 404 when no token is configured');
  }

  // ---- Outbox route: correct token returns the ledger --------------------------
  {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, sender.OUTBOX_FILE), JSON.stringify([{ callSid: 'CA9', status: 'SKIPPED' }]), 'utf8');
    process.env.POSTCALL_OUTBOX_TOKEN = 'test-fixture-outbox-token'; // secret-scanner:ignore (test fixture, not a real credential)
    let status = null, body = '';
    const res = { writeHead: (s) => { status = s; }, end: (b) => { body = b || ''; } };
    sender.handleOutboxRequest({ method: 'GET' }, res, { pathname: '/postcall/outbox', query: { t: 'test-fixture-outbox-token' } }, { transcriptDir: dir });
    assert.strictEqual(status, 200);
    const parsed = JSON.parse(body);
    assert.strictEqual(parsed[0].callSid, 'CA9');
    delete process.env.POSTCALL_OUTBOX_TOKEN;
  }

  console.log('post_call_link_sender.selftest.js: ALL PASS (10 assertions blocks)');
  process.exit(0);
})().catch((e) => {
  console.error('post_call_link_sender.selftest.js: FAIL\n' + (e && e.stack || e));
  process.exit(1);
});
