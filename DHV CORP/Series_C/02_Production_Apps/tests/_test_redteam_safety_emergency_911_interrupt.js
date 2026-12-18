/**
 * Comprehensive Automated Verification Suite for
 * REDTEAM-SAFETY-EMERGENCY-911-INTERRUPT-01 / RF5BRIDGE-REDTEAM-SAFETY-EMERGENCY-911-INTERRUPT-01
 *
 * DoD:
 * (1) Implement emergency keyword/intent taxonomy (trapped, unconscious, fire, bleeding, chest pain, danger)
 * (2) Immediate flow interruption halts standard intake questionnaire and delivers urgent safety instruction
 * (3) Offer DTMF-confirmed transfer to emergency routing where technically supported
 * (4) On transfer failure or silence, preserve GPS/location, caller ID, and timestamp, and trigger immediate webhook alert to carrier emergency queue
 */

const assert = require('assert');
const engine = require('./claims_intake_engine');

let passedTests = 0;

function check(condition, message) {
  assert.ok(condition, message);
  passedTests++;
  console.log(`  [PASS] ${message}`);
}

console.log('=== REDTEAM-SAFETY-EMERGENCY-911-INTERRUPT-01 VERIFICATION SUITE ===\n');

// -------------------------------------------------------------
// Test 1: Emergency Taxonomy (DoD 1) - All 6 Perils in EN + ES
// -------------------------------------------------------------
console.log('--- Test 1: Emergency Taxonomy & Intent Detection ---');

const taxonomyCases = [
  { text: 'I am trapped inside the car and cannot get out', expected: 'trapped', sev: 'CRITICAL' },
  { text: 'Mi puerta está trabada y estoy atrapado', expected: 'trapped', sev: 'CRITICAL' },
  { text: 'The passenger is unconscious and unresponsive', expected: 'unconscious', sev: 'CRITICAL' },
  { text: 'El conductor está inconsciente y no responde', expected: 'unconscious', sev: 'CRITICAL' },
  { text: 'The vehicle caught fire and smoke is everywhere', expected: 'fire', sev: 'CRITICAL' },
  { text: 'El motor tiene llamas y se está quemando', expected: 'fire', sev: 'CRITICAL' },
  { text: 'I am bleeding heavily from a deep cut on my forehead', expected: 'bleeding', sev: 'HIGH' },
  { text: 'Hay mucha sangre y está sangrando del brazo', expected: 'bleeding', sev: 'HIGH' },
  { text: 'I have severe chest pain and I cannot breathe', expected: 'chest_pain', sev: 'CRITICAL' },
  { text: 'Siento un fuerte dolor de pecho y dificultad para respirar', expected: 'chest_pain', sev: 'CRITICAL' },
  { text: 'A live wire is on the car and we are in active danger', expected: 'danger', sev: 'HIGH' },
  { text: 'Hay cables eléctricos caídos y estamos en grave peligro', expected: 'danger', sev: 'HIGH' },
];

for (const tc of taxonomyCases) {
  const match = engine.detectEmergency(tc.text);
  check(match !== null, `Detected emergency for "${tc.text}"`);
  check(match.peril === tc.expected, `Matched peril "${tc.expected}" (got "${match.peril}")`);
  check(match.severity === tc.sev, `Matched severity "${tc.sev}" (got "${match.severity}")`);
}

// Negative test: non-emergency text should NOT trigger
const nonEmergencyTexts = [
  'I had a small fender bender in the grocery store parking lot',
  'Mi carro tiene un raspón en la puerta derecha',
  'I am calling to report a hail claim on my hood',
  'Everything is fine no injuries reported'
];
for (const net of nonEmergencyTexts) {
  const match = engine.detectEmergency(net);
  check(match === null, `Non-emergency text cleanly ignored: "${net}"`);
}

// -------------------------------------------------------------
// Test 2: Flow Interruption & Urgent Safety Instruction (DoD 2)
// -------------------------------------------------------------
console.log('\n--- Test 2: Immediate Flow Interruption & Safety Instruction ---');

{
  const session = engine.createSession('TEST-CALL-EMERG-01', '+19725551234', 'State Farm', 'en');
  session.turnCount = 1;
  session.hasGreeted = true;
  session.pendingSlot = 'narrative';

  const userSpeech = 'I just crashed into a guardrail at 5th and Elm, my car is smoking and I am trapped and bleeding!';
  const result = engine.evaluateTurn(session, userSpeech, { language: 'en' });

  check(result.isEmergencyInterrupt === true, 'Turn result flagged as isEmergencyInterrupt');
  check(result.isFinal === false, 'Turn result is not final (waiting for transfer confirmation or silence)');
  check(session.emergencyActive === true, 'Session marked emergencyActive === true');
  check(session.injuryConditionBranch === 'EMERGENCY_911_INTERRUPT', 'Session injury branch set to EMERGENCY_911_INTERRUPT');
  check(session.emergencyState && session.emergencyState.peril === 'trapped', 'Emergency peril captured as trapped');
  check(session.fnolData.injuryStatus === true, 'fnolData.injuryStatus set to true');

  const spoken = result.speechChunks.map(c => c.text).join(' ');
  check(spoken.includes('EMERGENCY SAFETY ALERT') && spoken.includes('dial 911 immediately'), 'Urgent safety instruction delivered in English');
  check(spoken.includes('press 1') || spoken.includes('transfer'), 'Transfer offer explicitly communicated');
  check(result.speechChunks[0].bargeInLock === true, 'Barge-in lock enabled for emergency safety speech');
}

// Spanish flow interruption
{
  const session = engine.createSession('TEST-CALL-EMERG-ES', '+19725559876', 'Allstate', 'es');
  session.turnCount = 1;
  session.hasGreeted = true;
  session.pendingSlot = 'narrative';

  const userSpeech = 'Choqué en la autopista, el auto tiene llamas y estoy atrapado en el asiento';
  const result = engine.evaluateTurn(session, userSpeech, { language: 'es' });

  check(result.isEmergencyInterrupt === true, 'Spanish turn result flagged as isEmergencyInterrupt');
  check(session.emergencyActive === true, 'Spanish session marked emergencyActive');
  const spoken = result.speechChunks.map(c => c.text).join(' ');
  check(spoken.includes('ALERTA DE SEGURIDAD DE EMERGENCIA') && spoken.includes('911'), 'Urgent safety instruction delivered in Spanish');
  check(spoken.includes('presione 1') || spoken.includes('transferir'), 'Spanish transfer offer communicated');
}

// -------------------------------------------------------------
// Test 3: DTMF-Confirmed Transfer to Emergency Routing (DoD 3)
// -------------------------------------------------------------
console.log('\n--- Test 3: DTMF-Confirmed Transfer to Emergency Routing ---');

{
  const session = engine.createSession('TEST-CALL-DTMF-1', '+19725551234', 'State Farm', 'en');
  session.turnCount = 1;
  session.hasGreeted = true;

  // Turn 1: Caller states emergency
  engine.evaluateTurn(session, 'I am in severe danger, my car is stuck on the train tracks!', { language: 'en' });
  check(session.emergencyActive === true, 'Emergency initiated on turn 1');

  // Turn 2: Caller presses DTMF '1'
  const transferResult = engine.evaluateTurn(session, '', { language: 'en', digits: '1' });
  check(transferResult.isFinal === true, 'Transfer turn marked isFinal === true');
  check(transferResult.isEmergencyTransfer === true, 'transferResult flagged as isEmergencyTransfer === true');
  check(transferResult.transferRouting === '911_EMERGENCY_ROUTING', 'Transfer routing target set to 911_EMERGENCY_ROUTING');
  check(transferResult.transferTarget === 'tel:911', 'Transfer target tel:911');
  check(session.emergencyState.transferStatus === 'CONFIRMED', 'transferStatus updated to CONFIRMED');
  check(session.emergencyTransferCompleted === true, 'emergencyTransferCompleted === true');

  const spoken = transferResult.speechChunks.map(c => c.text).join(' ');
  check(spoken.includes('Transferring you to emergency routing immediately'), 'Transfer connection announcement spoken');
}

// Voice confirmation alternative ("yes, transfer me")
{
  const session = engine.createSession('TEST-CALL-VOICE-TRANSFER', '+19725554321', 'GEICO', 'en');
  session.turnCount = 1;
  session.hasGreeted = true;

  engine.evaluateTurn(session, 'My car is on fire!', { language: 'en' });
  const transferResult = engine.evaluateTurn(session, 'Yes please transfer me right away!', { language: 'en' });
  check(transferResult.isEmergencyTransfer === true, 'Voice intent confirmed transfer');
  check(session.emergencyState.transferStatus === 'CONFIRMED', 'transferStatus CONFIRMED via voice');
}

// -------------------------------------------------------------
// Test 4: Transfer Failure or Silence Webhook Alert (DoD 4)
// -------------------------------------------------------------
console.log('\n--- Test 4: Silence / Transfer Failure Alert to Carrier Emergency Queue ---');

// Silence timeout scenario
{
  const session = engine.createSession('TEST-CALL-SILENCE-EMERG', '+12145558888', 'Progressive', 'en');
  session.fnolData.locationOfLoss = 'Interstate 35 & Exit 42, Dallas, TX';
  session.gpsCoordinates = '32.7767° N, 96.7970° W';
  session.turnCount = 1;
  session.hasGreeted = true;

  // Turn 1: Emergency detected
  engine.evaluateTurn(session, 'I have severe chest pain and I cannot breathe after the collision', { language: 'en' });

  // Turn 2: Caller is incapacitated / silent (silence timeout)
  const silenceResult = engine.evaluateTurn(session, '', { language: 'en', isSilenceTimeout: true });

  check(silenceResult.isFinal === true, 'Silence turn terminates with emergency alert');
  check(silenceResult.emergencyAlertDispatched === true, 'emergencyAlertDispatched flagged true');
  check(session.carrierEmergencyAlertDispatched === true, 'session.carrierEmergencyAlertDispatched is true');

  const alert = silenceResult.alertPayload;
  check(alert !== null && typeof alert === 'object', 'alertPayload exists');
  check(alert.status === 'DISPATCHED_TO_CARRIER_EMERGENCY_QUEUE', 'Status is DISPATCHED_TO_CARRIER_EMERGENCY_QUEUE');
  check(alert.fromNumber === '+12145558888', 'Caller ID preserved: ' + alert.fromNumber);
  check(alert.location === 'Interstate 35 & Exit 42, Dallas, TX', 'Scene location preserved: ' + alert.location);
  check(alert.gpsCoordinates === '32.7767° N, 96.7970° W', 'GPS coordinates preserved: ' + alert.gpsCoordinates);
  check(typeof alert.timestamp === 'string' && alert.timestamp.length > 10, 'ISO timestamp preserved: ' + alert.timestamp);
  check(alert.emergencyPeril === 'chest_pain', 'Emergency peril preserved as chest_pain');
  check(alert.severity === 'CRITICAL', 'Severity preserved as CRITICAL');

  const spoken = silenceResult.speechChunks.map(c => c.text).join(' ');
  check(spoken.includes('emergency dispatch alert') && spoken.includes('carrier emergency queue'), 'Reassurance message mentions emergency queue dispatch');
}

// Transfer failure scenario (options.transferFailed)
{
  const session = engine.createSession('TEST-CALL-FAIL-TRANSFER', '+14695557777', 'Liberty Mutual', 'en');
  session.turnCount = 1;
  session.hasGreeted = true;

  engine.evaluateTurn(session, 'Someone is bleeding heavily from their head!', { language: 'en' });
  const failResult = engine.evaluateTurn(session, '', { language: 'en', transferFailed: true });

  check(failResult.emergencyAlertDispatched === true, 'Transfer failure triggered immediate alert');
  check(session.carrierEmergencyAlert.reason === 'TRANSFER_FAILED', 'Alert reason recorded as TRANSFER_FAILED');
}

// -------------------------------------------------------------
// Test 5: Caller Declines Transfer
// -------------------------------------------------------------
console.log('\n--- Test 5: Caller Declines Transfer ---');

{
  const session = engine.createSession('TEST-CALL-DECLINE', '+14695551122', 'Travelers', 'en');
  session.turnCount = 1;
  session.hasGreeted = true;

  engine.evaluateTurn(session, 'There is smoke coming from under the hood!', { language: 'en' });
  const declineResult = engine.evaluateTurn(session, 'No thank you, I already called 911 directly', { language: 'en' });

  check(declineResult.isEmergencyPaused === true, 'Emergency paused when caller declines');
  check(session.emergencyState.transferStatus === 'DECLINED', 'transferStatus is DECLINED');
  const spoken = declineResult.speechChunks.map(c => c.text).join(' ');
  check(spoken.includes('Intake is paused for your safety'), 'Spoken copy acknowledges safety priority');
}

console.log(`\n=============================================================`);
console.log(`ALL TESTS PASSED! (${passedTests} checks passed)`);
console.log(`REDTEAM-SAFETY-EMERGENCY-911-INTERRUPT-01 100% VERIFIED`);
console.log(`=============================================================\n`);
process.exit(0);
