/**
 * CHARTER-COO-CADENCE-01 self-test: Twilio inbound-SMS hardening.
 *
 * Hardening added to sms_inbound_engine.js (signature validation on this
 * webhook is opt-in, so these are defense-in-depth checks that apply
 * regardless of SMS_VALIDATE_SIGNATURE):
 *   1. Body is hard-capped at SMS_BODY_MAX_CHARS (default 1600, Twilio's own
 *      SMS concatenation ceiling) before it is stored or handed to any
 *      downstream LLM/coaching pipeline that re-reads meta.body — bounds
 *      token cost per inbound message regardless of what a forged or
 *      misbehaving sender puts in Body.
 *   2. From must be a plausible E.164 number before it is trusted to key
 *      into session/claim matching (findActiveSession / findRecentCall) —
 *      a forged webhook can't use garbage From to attach itself to an
 *      arbitrary live call or claim.
 */
'use strict';

process.env.SMS_MEDIA_STORE = 'local'; // self-test: no GCS/network calls, zero spend

const assert = require('assert');
const os = require('os');
const fs = require('fs');
const path = require('path');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
  console.log('  PASS: ' + msg);
}

console.log('=== CHARTER-COO-CADENCE-01: Twilio Inbound SMS Hardening Test Suite ===\n');

const engine = require('../sms_inbound_engine');

(async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sms-hardening-test-'));

  // --- 1. Token-efficiency hardening: oversized Body is capped, not passed through ---
  const hugeBody = 'A'.repeat(5000);
  const r1 = await engine.handleInboundSms(
    { From: '+12145550101', To: '+18005551234', Body: hugeBody, MessageSid: 'SM_HUGE_BODY_1' },
    { activeSessions: new Map(), transcriptDir: tmpDir }
  );
  ok(r1.status === 200, 'oversized Body message still gets a 200 TwiML reply');
  ok(r1.meta.bodyTruncated === true, 'oversized Body is flagged bodyTruncated=true');
  ok(r1.meta.body.length === engine.SMS_BODY_MAX_CHARS, 'oversized Body is capped to SMS_BODY_MAX_CHARS (' + engine.SMS_BODY_MAX_CHARS + ') chars, was ' + hugeBody.length);
  ok(r1.meta.bodyOriginalLength === 5000, 'original (uncapped) length is recorded for audit: ' + r1.meta.bodyOriginalLength);

  // Normal-length body is untouched.
  const r2 = await engine.handleInboundSms(
    { From: '+12145550102', To: '+18005551234', Body: 'hello there', MessageSid: 'SM_NORMAL_BODY_1' },
    { activeSessions: new Map(), transcriptDir: tmpDir }
  );
  ok(r2.meta.bodyTruncated === false && r2.meta.body === 'hello there', 'normal-length Body passes through unmodified');

  // --- 2. E.164 sender validation ---
  ok(engine.isValidE164('+12145550101') === true, 'isValidE164 accepts a real-looking E.164 number');
  ok(engine.isValidE164('<script>alert(1)</script>') === false, 'isValidE164 rejects non-numeric garbage From');
  ok(engine.isValidE164('12145550101') === false, 'isValidE164 rejects a From missing the leading +');
  ok(engine.isValidE164('') === false, 'isValidE164 rejects empty From');

  // A live session exists for a *different, valid* number than the forged From.
  const activeSessions = new Map();
  activeSessions.set('CA_VICTIM_CALL', {
    callSid: 'CA_VICTIM_CALL', fromNumber: '+12145559999', claimRef: 'CLM-VICTIM-1',
    startTimestamp: Date.now(), fnolData: {},
  });
  const forged = await engine.handleInboundSms(
    { From: 'not-a-phone-number', To: '+18005551234', Body: 'hijack attempt', MessageSid: 'SM_FORGED_FROM_1' },
    { activeSessions, transcriptDir: tmpDir }
  );
  ok(forged.meta.fromTrusted === false, 'non-E.164 From is flagged fromTrusted=false');
  ok(forged.meta.matchedCallSid === null && forged.meta.matchedClaimRef === null,
    'non-E.164 From can never match/attach to another claimant\'s live session (fail safe)');

  // A genuine E.164 From still matches its own live session correctly (no regression).
  const legit = await engine.handleInboundSms(
    { From: '+12145559999', To: '+18005551234', Body: 'photo coming', MessageSid: 'SM_LEGIT_FROM_1' },
    { activeSessions, transcriptDir: tmpDir }
  );
  ok(legit.meta.fromTrusted === true && legit.meta.matchedCallSid === 'CA_VICTIM_CALL',
    'valid E.164 From still matches its own live session (no behavior regression)');

  // --- 3. Audio/SMS latency budget (pre-existing contract, still enforced) ---
  ok(typeof engine.TWILIO_SMS_LATENCY_BUDGET_MS === 'number' && engine.TWILIO_SMS_LATENCY_BUDGET_MS > 0 && engine.TWILIO_SMS_LATENCY_BUDGET_MS < 15000,
    'TWILIO_SMS_LATENCY_BUDGET_MS stays safely under Twilio\'s 15s webhook timeout: ' + engine.TWILIO_SMS_LATENCY_BUDGET_MS + 'ms');
  const t0 = Date.now();
  const r3 = await engine.handleInboundSms(
    { From: '+12145550103', To: '+18005551234', Body: 'text only, no media', MessageSid: 'SM_LATENCY_1' },
    { activeSessions: new Map(), transcriptDir: tmpDir }
  );
  const elapsedMs = Date.now() - t0;
  ok(r3.status === 200 && elapsedMs < engine.TWILIO_SMS_LATENCY_BUDGET_MS,
    'text-only webhook replies well inside the latency budget (' + elapsedMs + 'ms < ' + engine.TWILIO_SMS_LATENCY_BUDGET_MS + 'ms)');

  fs.rmSync(tmpDir, { recursive: true, force: true });

  console.log(`\nSELF-TEST PASS: ${pass}/${pass} assertions — Twilio Body cap (token efficiency), E.164 sender hardening, and latency budget all verified.`);
})().catch((err) => {
  console.error('SELF-TEST FAIL:', err && err.stack || err);
  process.exit(1);
});
