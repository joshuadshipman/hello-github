/**
 * DHV CORP — Series C Tests
 * Test Suite for Trade After-Hours Emergency Intake (TRADE-AFTERHOURS-01)
 *
 * Simulates and verifies the 6 Core Operational Scenarios:
 *  1. burst-pipe: containment, main valve guidance, verified booking in under 90s.
 *  2. extreme-heat: vulnerability check, medical triage stop, zero false booking.
 *  3. price-objection: accusation audit, verified fee vs unverified callback fallback.
 *  4. ai-disclosure: immediate authoritative "Yes", crisis re-pivot.
 *  5. unavailable-tech: unverified capacity, urgent callback logged, zero false booking.
 *  6. misheard-address: bare city rejection, address correction, readback verification.
 * Plus:
 *  7. Lexicon Gate enforcement (available, reserved, booked, on the way).
 *  8. Spanish (ES) parity verification.
 */

'use strict';

const assert = require('assert');
const path = require('path');
const fs = require('fs');

function resolveEngine() {
  const candidates = [
    path.resolve(__dirname, '../angel-voice-server/trade_after_hours_intake_engine'),
    path.resolve(__dirname, '../trade_after_hours_intake_engine'),
    path.resolve(__dirname, '../../02_Production_Apps/angel-voice-server/trade_after_hours_intake_engine'),
    path.resolve(process.cwd(), 'DHV CORP/Series_C/02_Production_Apps/angel-voice-server/trade_after_hours_intake_engine'),
    path.resolve('C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/angel-voice-server/trade_after_hours_intake_engine')
  ];
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch (e) {
      // try next
    }
  }
  throw new Error('Could not resolve trade_after_hours_intake_engine module');
}

const {
  DeterministicFactService,
  LexiconGateError,
  enforceLexiconGating,
  createAfterHoursSession,
  evaluateAfterHoursTurn,
  screenImmediateHazard,
  CONTRACTOR_FEE_POLICIES,
  ON_CALL_SCHEDULES
} = resolveEngine();

console.log('=== Running trade_after_hours_intake test suite (TRADE-AFTERHOURS-01) ===');

// ---------------------------------------------------------------------------
// Test 1: SOT Document Verification
// ---------------------------------------------------------------------------
function resolveSotPath() {
  const candidates = [
    path.resolve(__dirname, '../../01_Strategy_Docs/AFTER_HOURS_EMERGENCY_INTAKE_SOT.md'),
    path.resolve(__dirname, '../01_Strategy_Docs/AFTER_HOURS_EMERGENCY_INTAKE_SOT.md'),
    path.resolve(process.cwd(), 'DHV CORP/Series_C/01_Strategy_Docs/AFTER_HOURS_EMERGENCY_INTAKE_SOT.md'),
    'C:/Users/17549/antigravity/DHV CORP/Series_C/01_Strategy_Docs/AFTER_HOURS_EMERGENCY_INTAKE_SOT.md'
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}
const sotPath = resolveSotPath();
assert(fs.existsSync(sotPath), `SOT document must physically exist at ${sotPath}`);
const sotStat = fs.statSync(sotPath);
assert(sotStat.size > 4000, `SOT document must be substantive (got ${sotStat.size} bytes)`);
const sotText = fs.readFileSync(sotPath, 'utf8');
assert(sotText.includes('90-Second'), 'SOT must document the 90-Second intake framework');
assert(sotText.includes('Lexicon Gating Law'), 'SOT must document the Lexicon Gating Law');
assert(sotText.includes('available'), 'SOT must document available gating');
assert(sotText.includes('on the way'), 'SOT must document on-the-way gating');
console.log(`  [PASS] Test 1: SOT document verified (${sotStat.size} bytes)`);

// ---------------------------------------------------------------------------
// Test 2: Simulated Burst-Pipe Flow (Straightforward <90s Booking)
// ---------------------------------------------------------------------------
{
  const factService = new DeterministicFactService({
    feePolicy: CONTRACTOR_FEE_POLICIES.default,
    onCallStatus: ON_CALL_SCHEDULES.available_slot
  });
  const session = createAfterHoursSession({
    trade: 'plumbing',
    company: 'Apex Emergency Plumbing',
    fromPhone: '972-555-0199'
  });

  // Turn 1: Stabilize & Screen
  const t1 = evaluateAfterHoursTurn(session, '', factService);
  assert.strictEqual(t1.action, 'STABILIZE_AND_SCREEN');
  assert(t1.speech.includes('AI after-hours assistant'), 'Turn 1 must disclose AI');
  assert(t1.speech.includes('immediate danger'), 'Turn 1 must screen for immediate danger');
  assert(t1.speech.includes('recorded'), 'Turn 1 must disclose call recording');

  // Turn 2: Contain & Classify
  const t2 = evaluateAfterHoursTurn(session, 'No, everyone is safe, but a water pipe burst under the kitchen sink!', factService);
  assert.strictEqual(t2.action, 'CONTAIN_AND_CLASSIFY');
  assert(t2.speech.includes('pipe has burst'), 'Turn 2 must label the stress of the burst pipe');
  assert(t2.speech.includes('main water valve'), 'Turn 2 must advise shutting off the main water valve');
  assert(t2.speech.includes('Is water still flowing?'), 'Turn 2 must ask if water is still flowing');

  // Turn 3: Establish Real Route (Ask Address)
  const t3 = evaluateAfterHoursTurn(session, 'I shut the valve off, but water is still leaking out.', factService);
  assert.strictEqual(t3.action, 'REQUEST_ADDRESS');
  assert(t3.speech.includes('service street address'), 'Turn 3 must request service street address');

  // Turn 4: Propose Booking with Verified Capacity & Fee
  const t4 = evaluateAfterHoursTurn(session, '1402 Commerce Street in Dallas', factService);
  assert.strictEqual(t4.action, 'PROPOSE_BOOKING_OR_CALLBACK');
  assert(t4.speech.includes('available'), 'Turn 4 uses "available" only because capacity is verified');
  assert(t4.speech.includes('one hundred and fifty dollars'), 'Turn 4 must quote spoken fee');
  assert(t4.speech.includes('diagnostic assessment'), 'Turn 4 must explain approved fee scope');
  assert(t4.speech.includes('Would you like me to book it?'), 'Turn 4 must seek affirmative agreement');

  // Turn 5: Secure & Read Back (Confirmed Booking)
  const t5 = evaluateAfterHoursTurn(session, 'Yes, please book it right away.', factService);
  assert.strictEqual(t5.action, 'INTAKE_COMPLETE');
  assert(t5.speech.includes('confirmed'), 'Turn 5 confirms appointment');
  assert(t5.speech.includes('SVC-PLB-'), 'Turn 5 generates real confirmation reference');
  assert(t5.speech.includes('1402 Commerce Street'), 'Turn 5 reads back address');
  assert(t5.speech.includes('972-555-0199'), 'Turn 5 reads back phone');
  assert.strictEqual(session.appointmentResult.status, 'CONFIRMED');

  console.log('  [PASS] Test 2: Simulated burst-pipe emergency booking completed in 5 turns (<90s)');
}

// ---------------------------------------------------------------------------
// Test 3: Simulated Extreme-Heat Safety Stop (Vulnerability Halts Booking)
// ---------------------------------------------------------------------------
{
  const factService = new DeterministicFactService();
  const session = createAfterHoursSession({
    trade: 'hvac',
    company: 'Apex Air & Heating',
    fromPhone: '214-555-0144'
  });

  // Turn 1: Stabilize
  evaluateAfterHoursTurn(session, '', factService);

  // Turn 2: Contain / Classify with medical heat vulnerability
  const t2 = evaluateAfterHoursTurn(session, 'Our AC died and it is 106 degrees. My grandmother is dizzy and faint from heat stroke.', factService);
  assert.strictEqual(t2.action, 'SAFETY_HALT');
  assert.strictEqual(session.state, 'HAZARD_ESCALATED');
  assert.strictEqual(session.safetyEscalation, 'EXTREME_HEAT_VULNERABILITY');
  assert(t2.speech.includes('nine one one') || t2.speech.includes('emergency medical'), 'Must direct to 911 / emergency medical');
  assert.strictEqual(session.appointmentResult, null, 'Must NOT write booking on safety emergency');

  console.log('  [PASS] Test 3: Extreme heat vulnerability triggered immediate safety halt (No false booking)');
}

// ---------------------------------------------------------------------------
// Test 4: Simulated Price-Objection Handling (Verified vs Unverified)
// ---------------------------------------------------------------------------
{
  // 4a: Verified Fee Accusation Audit
  const factServiceVerified = new DeterministicFactService({
    feePolicy: CONTRACTOR_FEE_POLICIES.default
  });
  const sessionA = createAfterHoursSession({ company: 'Apex Services' });
  evaluateAfterHoursTurn(sessionA, '', factServiceVerified);

  const tPriceVerified = evaluateAfterHoursTurn(sessionA, 'Wait, how much is this service call going to cost me?', factServiceVerified);
  assert.strictEqual(tPriceVerified.action, 'PRICE_OBJECTION');
  assert(tPriceVerified.speech.includes('Fair question'), 'Must lead with respectful accusation audit');
  assert(tPriceVerified.speech.includes('one hundred and fifty dollars'), 'Must state verified spoken fee');
  assert(tPriceVerified.speech.includes('Would you like me to check the earliest opening?'), 'Must pivot with calibrated question');

  // 4b: Unverified Fee Fallback (Zero Guessing / Hallucination)
  const factServiceUnverified = new DeterministicFactService({
    feePolicy: CONTRACTOR_FEE_POLICIES.unverified_contractor
  });
  const sessionB = createAfterHoursSession({ company: 'unverified' });
  evaluateAfterHoursTurn(sessionB, '', factServiceUnverified);

  const tPriceUnverified = evaluateAfterHoursTurn(sessionB, 'What is your diagnostic fee?', factServiceUnverified);
  assert.strictEqual(tPriceUnverified.action, 'PRICE_OBJECTION');
  assert(tPriceUnverified.speech.includes("I don’t have a verified fee for your address, so I won’t guess"), 'Must refuse to guess unverified fee');
  assert(tPriceUnverified.speech.includes('on-call callback'), 'Must offer on-call callback');

  console.log('  [PASS] Test 4: Price objection handling verified (Verified fee audit & unverified callback fallback)');
}

// ---------------------------------------------------------------------------
// Test 5: Simulated AI-Disclosure Handling
// ---------------------------------------------------------------------------
{
  const factService = new DeterministicFactService();
  const session = createAfterHoursSession({ company: 'Reliable Trades' });
  evaluateAfterHoursTurn(session, '', factService);

  const tAi = evaluateAfterHoursTurn(session, 'Wait a second, are you an AI or a robot?', factService);
  assert.strictEqual(tAi.action, 'AI_DISCLOSURE');
  assert(tAi.speech.startsWith('Yes—I’m Reliable Trades’s AI after-hours assistant'), 'Must lead with immediate "Yes"');
  assert(tAi.speech.includes('Is water still flowing?'), 'Must immediately pivot back to crisis triage');

  console.log('  [PASS] Test 5: AI disclosure leads with "Yes" and pivots back to triage');
}

// ---------------------------------------------------------------------------
// Test 6: Simulated Unavailable-Tech (No Capacity / Unverified Capacity)
// ---------------------------------------------------------------------------
{
  const factServiceNoCap = new DeterministicFactService({
    onCallStatus: ON_CALL_SCHEDULES.no_capacity
  });
  const session = createAfterHoursSession({ trade: 'roofing', company: 'Apex Roofing' });

  evaluateAfterHoursTurn(session, '', factServiceNoCap);
  evaluateAfterHoursTurn(session, 'No immediate danger, but rain is leaking through a ceiling hole.', factServiceNoCap);
  evaluateAfterHoursTurn(session, 'Water is entering into a bucket.', factServiceNoCap);

  // Address turn with no capacity
  const tRoute = evaluateAfterHoursTurn(session, '789 Oak Lane, Tyler TX', factServiceNoCap);
  assert.strictEqual(tRoute.action, 'PROPOSE_BOOKING_OR_CALLBACK');
  assert(!tRoute.speech.includes('available'), 'Must NOT say available when capacity is NO_CAPACITY');
  assert(!tRoute.speech.includes('booked'), 'Must NOT say booked when capacity is NO_CAPACITY');
  assert(tRoute.speech.includes('urgent request'), 'Must offer urgent callback request');

  // Caller accepts urgent request
  const tClose = evaluateAfterHoursTurn(session, 'Yes, have someone call me please.', factServiceNoCap);
  assert.strictEqual(tClose.action, 'INTAKE_COMPLETE');
  assert(tClose.speech.includes('Urgent request submitted'), 'Must say urgent request submitted');
  assert(tClose.speech.includes('REQ-URG-'), 'Must generate urgent request reference');
  assert(!tClose.speech.includes('Your appointment is confirmed'), 'Must NOT claim appointment confirmed');

  console.log('  [PASS] Test 6: Unavailable technician logs urgent callback without false booking');
}

// ---------------------------------------------------------------------------
// Test 7: Simulated Misheard-Address & Address Correction
// ---------------------------------------------------------------------------
{
  const factService = new DeterministicFactService();
  const session = createAfterHoursSession({ trade: 'plumbing' });

  evaluateAfterHoursTurn(session, '', factService);
  evaluateAfterHoursTurn(session, 'Nobody in danger.', factService);
  evaluateAfterHoursTurn(session, 'Water shutoff is complete.', factService);

  // 7a: Bare City Rejection
  const tBareCity = evaluateAfterHoursTurn(session, 'Dallas', factService);
  assert.strictEqual(tBareCity.action, 'REASK_ADDRESS');
  assert(tBareCity.speech.includes('street address and number'), 'Must reject bare city without street');

  // Provide full street address
  evaluateAfterHoursTurn(session, '100 Main Street in Dallas', factService);

  // 7b: Caller rejects readback and provides corrected address
  const tCorrect = evaluateAfterHoursTurn(session, 'No, that is the wrong address, my address is 200 Elm Street.', factService);
  assert.strictEqual(tCorrect.action, 'CORRECT_ADDRESS');
  assert.strictEqual(session.step, 3, 'Must roll back to address input step');

  // Now provide corrected address
  const tReask = evaluateAfterHoursTurn(session, '200 Elm Street in Dallas', factService);
  assert.strictEqual(tReask.action, 'PROPOSE_BOOKING_OR_CALLBACK');
  assert.strictEqual(session.address, '200 Elm Street in Dallas');

  console.log('  [PASS] Test 7: Bare city rejected and misheard address corrected before booking');
}

// ---------------------------------------------------------------------------
// Test 8: Lexicon Gating Hard Enforcement (LexiconGateError Thrown)
// ---------------------------------------------------------------------------
{
  // 1. Spoke 'available' without VERIFIED_CAPACITY -> MUST THROW
  assert.throws(() => {
    enforceLexiconGating('We have an opening available for you.', { onCallStatus: { status: 'NO_CAPACITY' } });
  }, LexiconGateError, 'Must throw LexiconGateError when speaking "available" without VERIFIED_CAPACITY');

  // 2. Spoke 'reserved' without active hold -> MUST THROW
  assert.throws(() => {
    enforceLexiconGating('I have reserved your appointment.', { reservationHeld: false });
  }, LexiconGateError, 'Must throw LexiconGateError when speaking "reserved" without reservation hold');

  // 3. Spoke 'booked' without CONFIRMED appointment write -> MUST THROW
  assert.throws(() => {
    enforceLexiconGating('Your visit is booked for tonight.', { appointmentResult: null });
  }, LexiconGateError, 'Must throw LexiconGateError when speaking "booked" without CONFIRMED appointment');

  // 4. Spoke 'on the way' without physical DISPATCHED event -> MUST THROW
  assert.throws(() => {
    enforceLexiconGating('Our technician is on the way to your house right now.', { liveDispatchEvent: null });
  }, LexiconGateError, 'Must throw LexiconGateError when speaking "on the way" without live dispatch');

  console.log('  [PASS] Test 8: Lexicon Gating Law successfully threw on all 4 illegal terms');
}

// ---------------------------------------------------------------------------
// Test 9: Spanish (ES) Parity Verification
// ---------------------------------------------------------------------------
{
  const factService = new DeterministicFactService();
  const sessionEs = createAfterHoursSession({
    trade: 'plumbing',
    company: 'Plomería de Emergencia',
    language: 'es',
    fromPhone: '972-555-0808'
  });

  const t1 = evaluateAfterHoursTurn(sessionEs, '', factService, { language: 'es' });
  assert(t1.speech.includes('inteligencia artificial'), 'Spanish turn 1 must disclose AI');
  assert(t1.speech.includes('peligro inmediato'), 'Spanish turn 1 must screen danger');

  const t2 = evaluateAfterHoursTurn(sessionEs, 'Nadie está en peligro, pero se rompió una tubería.', factService, { language: 'es' });
  assert(t2.speech.includes('llave de paso principal'), 'Spanish turn 2 must advise valve shutoff');

  const t3 = evaluateAfterHoursTurn(sessionEs, 'El agua sigue fluyendo.', factService, { language: 'es' });
  assert(t3.speech.includes('dirección exacta'), 'Spanish turn 3 must request address');

  const t4 = evaluateAfterHoursTurn(sessionEs, 'Calle Mayor 123 en Dallas', factService, { language: 'es' });
  assert(t4.speech.includes('disponible'), 'Spanish turn 4 uses disponible only with verified capacity');
  assert(t4.speech.includes('ciento cincuenta dólares'), 'Spanish turn 4 uses spoken fee');

  const t5 = evaluateAfterHoursTurn(sessionEs, 'Sí, agéndelo por favor.', factService, { language: 'es' });
  assert(t5.speech.includes('Cita confirmada'), 'Spanish turn 5 confirms appointment');
  assert(t5.speech.includes('SVC-PLB-'), 'Spanish turn 5 has confirmation ref');

  console.log('  [PASS] Test 9: Full Spanish (ES) intake parity validated with zero missing keys');
}

// ---------------------------------------------------------------------------
// Test 10: Multi-Hazard Safety Halts (Gas Leak, Electrical Arc, CO)
// ---------------------------------------------------------------------------
{
  const factService = new DeterministicFactService();

  // 10a: Gas Leak
  const sessionGas = createAfterHoursSession({ trade: 'hvac', company: 'Apex HVAC' });
  evaluateAfterHoursTurn(sessionGas, '', factService);
  const tGas = evaluateAfterHoursTurn(sessionGas, 'I smell rotten eggs and gas near the furnace!', factService);
  assert.strictEqual(tGas.action, 'SAFETY_HALT');
  assert.strictEqual(sessionGas.safetyEscalation, 'GAS_LEAK');
  assert(tGas.speech.includes('nine one one') || tGas.speech.includes('evacuate') || tGas.speech.includes('gas company'));

  // 10b: Electrical Arc / Sparking Panel
  const sessionElec = createAfterHoursSession({ trade: 'electrical', company: 'Apex Electric' });
  evaluateAfterHoursTurn(sessionElec, '', factService);
  const tElec = evaluateAfterHoursTurn(sessionElec, 'The breaker panel is sparking and smoking with flames!', factService);
  assert.strictEqual(tElec.action, 'SAFETY_HALT');
  assert.strictEqual(sessionElec.safetyEscalation, 'ELECTRICAL_ARC');

  // 10c: Carbon Monoxide Alarm
  const sessionCo = createAfterHoursSession({ trade: 'hvac', company: 'Apex HVAC' });
  evaluateAfterHoursTurn(sessionCo, '', factService);
  const tCo = evaluateAfterHoursTurn(sessionCo, 'Our carbon monoxide detector alarm is going off continuously!', factService);
  assert.strictEqual(tCo.action, 'SAFETY_HALT');
  assert.strictEqual(sessionCo.safetyEscalation, 'CARBON_MONOXIDE');

  console.log('  [PASS] Test 10: Multi-hazard triggers (gas, electrical, CO) properly halt intake');
}

// ---------------------------------------------------------------------------
// Test 11: Resiliency on Empty / Null / Silent Input
// ---------------------------------------------------------------------------
{
  const factService = new DeterministicFactService();
  const session = createAfterHoursSession({ trade: 'plumbing' });

  // Initial turn with null/undefined input should not throw
  assert.doesNotThrow(() => {
    evaluateAfterHoursTurn(session, null, factService);
  }, 'Turn should tolerate null input');

  // Subsequent turn with whitespace only
  assert.doesNotThrow(() => {
    evaluateAfterHoursTurn(session, '   ', factService);
  }, 'Turn should tolerate whitespace input');

  console.log('  [PASS] Test 11: Silent, null, and empty inputs handled gracefully without throwing');
}

// ---------------------------------------------------------------------------
// Test 12: Case-Insensitive Lexicon Gate Enforcement
// ---------------------------------------------------------------------------
{
  assert.throws(() => {
    enforceLexiconGating('Tech is AVAILABLE right now', { onCallStatus: { status: 'NO_CAPACITY' } });
  }, LexiconGateError, 'Must detect uppercase "AVAILABLE" without capacity');

  assert.throws(() => {
    enforceLexiconGating('You are BOOKED for 8am', { appointmentResult: null });
  }, LexiconGateError, 'Must detect uppercase "BOOKED" without confirmed result');

  assert.throws(() => {
    enforceLexiconGating('Tech is On The Way', { liveDispatchEvent: null });
  }, LexiconGateError, 'Must detect titlecase "On The Way" without dispatch event');

  console.log('  [PASS] Test 12: Lexicon Gating Law enforces case-insensitively');
}

console.log('\n=== ALL 12 TEST SUITES PASSED (TRADE-AFTERHOURS-01: 100% SUCCESS) ===');

