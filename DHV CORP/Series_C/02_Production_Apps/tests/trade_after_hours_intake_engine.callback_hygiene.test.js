'use strict';
/**
 * GL-VOICE-13 — Callback Placeholder Hygiene Remediation regression suite.
 * node trade_after_hours_intake_engine.callback_hygiene.test.js -> exit 0/1
 */
const assert = require('assert');
const {
  DeterministicFactService,
  sanitizeCallbackPhone,
  createAfterHoursSession,
  evaluateAfterHoursTurn,
} = require('./trade_after_hours_intake_engine');

let passed = 0;
function ok(name, cond) { assert.ok(cond, name); passed += 1; console.log(`  PASS ${name}`); }

// 1. sanitizeCallbackPhone unit behavior
ok('sanitizeCallbackPhone accepts valid E.164 number', sanitizeCallbackPhone('+12145550199') === '+12145550199');
ok('sanitizeCallbackPhone rejects null', sanitizeCallbackPhone(null) === null);
ok('sanitizeCallbackPhone rejects undefined', sanitizeCallbackPhone(undefined) === null);
ok('sanitizeCallbackPhone rejects carrier placeholder "your phone number"', sanitizeCallbackPhone('your phone number') === null);
ok('sanitizeCallbackPhone rejects carrier placeholder "this number"', sanitizeCallbackPhone('this number') === null);
ok('sanitizeCallbackPhone rejects too-short digit string', sanitizeCallbackPhone('12345') === null);

// 2. Session creation never stores a placeholder string as callbackPhone
const sessionNoPhone = createAfterHoursSession({ trade: 'plumbing' });
ok('session with no fromPhone has callbackPhone === null (not a placeholder string)', sessionNoPhone.callbackPhone === null);

const sessionWithPhone = createAfterHoursSession({ trade: 'plumbing', fromPhone: '+19725550123' });
ok('session with valid fromPhone stores sanitized number', sessionWithPhone.callbackPhone === '+19725550123');

// 3. Drive a session to Step 4 (Secure & Read Back) with NO verified callback phone
// and confirm the spoken confirmation + dispatch record never claim a placeholder
// string was "registered" as the caller's real number (token/latency-safe: single
// synchronous turn, no network/audio round-trip required).
function buildStep4Session(fromPhone) {
  const session = createAfterHoursSession({ trade: 'plumbing', fromPhone });
  session.step = 4;
  session.state = 'SECURE';
  session.address = '123 Main St, Plano, TX 75024';
  const factService = new DeterministicFactService();
  session.onCallStatus = factService.getOnCallStatus(session.trade, session.address);
  session.feePolicy = factService.getFeePolicy('verified', session.address);
  return { session, factService };
}

const { session: unverifiedSession, factService: fs1 } = buildStep4Session(undefined);
const unverifiedResult = evaluateAfterHoursTurn(unverifiedSession, 'yes please book it', fs1, { language: 'en' });
ok('no-callback-phone confirmation never leaks the literal placeholder "your phone number"', !unverifiedResult.speech.includes('your phone number'));
ok('no-callback-phone confirmation still produces a final, non-empty closing speech', unverifiedResult.isFinal === true && unverifiedResult.speech.length > 0);
ok('no-callback-phone dispatch record is explicitly flagged unverified (callbackPhoneVerified === false)', unverifiedResult.appointmentResult && unverifiedResult.appointmentResult.callbackPhoneVerified === false);
ok('no-callback-phone dispatch record does not store a placeholder string as callbackPhone', unverifiedResult.appointmentResult.callbackPhone === null);

const { session: verifiedSession, factService: fs2 } = buildStep4Session('+19725550123');
const verifiedResult = evaluateAfterHoursTurn(verifiedSession, 'yes please book it', fs2, { language: 'en' });
ok('verified-callback-phone confirmation speaks the real number', verifiedResult.speech.includes('+19725550123'));
ok('verified-callback-phone dispatch record is flagged verified (callbackPhoneVerified === true)', verifiedResult.appointmentResult.callbackPhoneVerified === true);
ok('verified-callback-phone dispatch record stores the real sanitized number', verifiedResult.appointmentResult.callbackPhone === '+19725550123');

// 4. Spanish-language parity for the same placeholder-hygiene guarantee
const { session: esSession, factService: fs3 } = buildStep4Session(undefined);
const esResult = evaluateAfterHoursTurn(esSession, 'si por favor agendelo', fs3, { language: 'es' });
ok('ES no-callback-phone confirmation never leaks a placeholder phone phrase', !esResult.speech.includes('your phone number') && !esResult.speech.includes('este teléfono'));

console.log(`SELF-TEST PASS: ${passed}/${passed} GL-VOICE-13 callback placeholder hygiene assertions.`);
process.exit(0);
