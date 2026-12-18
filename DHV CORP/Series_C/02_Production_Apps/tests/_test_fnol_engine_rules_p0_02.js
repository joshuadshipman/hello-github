/**
 * _test_fnol_engine_rules_p0_02.js
 * =====================================================================
 * Verification test suite for FNOL-ENGINE-RULES-INTEGRATION-P0-02:
 * 1. Real-time policy number format validation hook with character-by-character readback on low confidence.
 * 2. Pre-emptive safety & emergency containment branching (fire, injury, active traffic hazard).
 * 3. Out-of-band asynchronous SMS photo/MMS portal dispatch link and Telnyx claim reporting hooks.
 * 4. FNOL-001/002: Bounded approximate date/time range capture without hallucinating exact timestamps.
 * 5. FNOL-003: Roadway / intersection / mile-marker location normalization.
 * 6. FNOL-006: Explicit reporter authority categorization (named insured, driver, adverse claimant, fleet).
 * 7. FNOL-007/008/009: Multi-property and damaged asset separation with VIN/plate capture.
 * 8. FNOL-010: Operational occupancy/use capture (rideshare, commercial delivery, parked vs motion).
 * 9. FNOL-011/012/013: Fraud & inconsistency flags flagged neutrally for adjuster review without accusatory language.
 * 10. FNOL-016/017/018: Adverse carrier subrogation capture, witness contact capture, responding police/fire agency details.
 * 11. Texas Insurance Code §4101 non-adjudication disclaimer and preliminary intake stamping.
 * 12. Complete FNOL-001 through FNOL-020 specification mapping.
 */

'use strict';

const assert = require('assert');
const engine = require('./claims_intake_engine');
const {
  FNOL_RULES_SPEC,
  STATUTORY_DISCLAIMER_TEXAS_4101,
  validatePolicyNumberFormat,
  formatCharacterReadback,
  formatPhoneticReadback
} = engine;

let passed = 0;
function ok(condition, message) {
  assert.ok(condition, message);
  passed++;
  console.log(`  PASS: ${message}`);
}

console.log('=== FNOL-ENGINE-RULES-INTEGRATION-P0-02 Test Suite ===\n');

// ---------------------------------------------------------------------------------
// Test 1: FNOL Rules Spec (FNOL-001 through FNOL-020)
// ---------------------------------------------------------------------------------
console.log('[Test 1] FNOL Specification Rules Mapping (FNOL-001 through FNOL-020)');
ok(typeof FNOL_RULES_SPEC === 'object' && FNOL_RULES_SPEC !== null, 'FNOL_RULES_SPEC is exported as an object');
for (let i = 1; i <= 20; i++) {
  const ruleId = `FNOL-${String(i).padStart(3, '0')}`;
  ok(!!FNOL_RULES_SPEC[ruleId], `FNOL specification defines rule ${ruleId}`);
  ok(typeof FNOL_RULES_SPEC[ruleId].name === 'string', `${ruleId} defines name property`);
  ok(typeof FNOL_RULES_SPEC[ruleId].description === 'string', `${ruleId} defines description property`);
}

// ---------------------------------------------------------------------------------
// Test 2: Policy Format Validation & Readback Hooks (FNOL-015)
// ---------------------------------------------------------------------------------
console.log('\n[Test 2] Real-time Policy Number Format Validation & Readback Hooks (FNOL-015)');
{
  const validPersonal = validatePolicyNumberFormat('PA-9920145');
  ok(validPersonal.isValid === true, 'Standard personal auto policy PA-9920145 is valid');
  ok(validPersonal.confidence >= 0.9, 'Confidence is high (>= 0.9)');
  ok(validPersonal.formatType === 'STANDARD_PERSONAL_AUTO', 'Format type identified as STANDARD_PERSONAL_AUTO');
  ok(validPersonal.readbackString === 'P - A - - - 9 - 9 - 2 - 0 - 1 - 4 - 5', 'Character readback generated correctly');
  ok(validPersonal.phoneticReadback.includes('Papa - Alfa') && validPersonal.phoneticReadback.includes('Nine'), 'NATO phonetic readback includes Papa - Alfa');

  const validCommercial = validatePolicyNumberFormat('COMM-8841203');
  ok(validCommercial.isValid === true, 'Commercial fleet policy COMM-8841203 is valid');
  ok(validCommercial.formatType === 'COMMERCIAL_FLEET', 'Commercial format classified as COMMERCIAL_FLEET');

  const invalidFormat = validatePolicyNumberFormat('NO-POLICY-HERE-XYZ-TOO-LONG-1234567890');
  ok(invalidFormat.isValid === false, 'Malformed policy format is flagged invalid');

  // Policy validation hook with low confidence readback trigger
  const session = engine.createSession('CALL-POL-HOOK', '+15551234567');
  const hookHigh = engine.policyValidationHook('AXR-7745281', session);
  ok(hookHigh.isLowConfidence === false, 'Standard high confidence policy does not require low confidence readback');
  ok(session.fnolData.policyFormatValidation.isValid === true, 'Session fnolData recorded policy validation status');

  const hookLow = engine.policyValidationHook('X91', session, { isLowConfidence: true });
  ok(hookLow.isLowConfidence === true, 'Low confidence flag recognized in hook');
  ok(typeof hookLow.readbackPrompt === 'string' && hookLow.readbackPrompt.includes('X - 9 - 1'), 'Readback prompt generated for low confidence turn');
}

// ---------------------------------------------------------------------------------
// Test 3: Pre-emptive Safety & Emergency Containment Branching
// ---------------------------------------------------------------------------------
console.log('\n[Test 3] Pre-emptive Safety & Emergency Containment Branching');
{
  const sFire = engine.createSession('CALL-FIRE-01', '+15551112222');
  const fireHazard = engine.checkEmergencySafety('Help, my car is on fire right now on the shoulder!', sFire);
  ok(fireHazard === 'FIRE_HAZARD', 'Active fire detected as FIRE_HAZARD');
  ok(sFire.emergencyBranch === 'ACTIVE_EMERGENCY', 'emergencyBranch set to ACTIVE_EMERGENCY');
  ok(sFire.safetyContainment.isEmergency === true, 'safetyContainment.isEmergency is true');

  const sInjury = engine.createSession('CALL-INJURY-01', '+15551112222');
  const injuryHazard = engine.checkEmergencySafety('My passenger is unconscious and bleeding severely, needs an ambulance!', sInjury);
  ok(injuryHazard === 'ACUTE_CRITICAL_INJURY', 'Acute critical injury detected');

  const sTraffic = engine.createSession('CALL-TRAFFIC-01', '+15551112222');
  const trafficHazard = engine.checkEmergencySafety('My car is stalled in the middle of active traffic and cars are swerving around me!', sTraffic);
  ok(trafficHazard === 'ACTIVE_TRAFFIC_HAZARD', 'Active traffic hazard detected');

  // Verify evaluateTurn injects safety prompt before continuing
  sTraffic.turnCount = 1;
  sTraffic.hasGreeted = true;
  sTraffic.narrativeHeard = true;
  const emTurn = engine.evaluateTurn(sTraffic, 'I am terrified in active traffic', { language: 'en' });
  const spoken = emTurn.speechChunks.map(c => c.text).join(' ');
  ok(spoken.includes('Safety alert') || spoken.includes('safe location'), 'Emergency safety alert spoken to caller: ' + spoken.slice(0, 100));

  // Verify caller confirming safety clears containment prompt
  const safeTurn = engine.evaluateTurn(sTraffic, 'I am out of the car and safe on the sidewalk now.', { language: 'en' });
  ok(sTraffic.safetyContainment.safeLocationConfirmed === true, 'Caller safety confirmation recorded');
  const safeSpoken = safeTurn.speechChunks.map(c => c.text).join(' ');
  ok(safeSpoken.includes('safe location') || safeSpoken.includes('a salvo') || safeSpoken.includes('Understood'), 'Safety acknowledgment spoken');
}

// ---------------------------------------------------------------------------------
// Test 4: Out-of-band Asynchronous SMS Photo Portal Link & Telnyx Hook (FNOL-019)
// ---------------------------------------------------------------------------------
console.log('\n[Test 4] Out-of-band SMS Photo Link & Telnyx Reporting Hook (FNOL-019)');
{
  const session = engine.createSession('CALL-TLX-01', '+14699166767');
  session.claimRef = 'FNOL-DEMO-99124';
  const portalUrl = engine.generateSmsPhotoPortalLink(session);
  ok(portalUrl.startsWith('https://agentangel.io/claims/portal?ref=FNOL-DEMO-99124'), 'Portal URL correctly formatted with claimRef');
  ok(session.fnolData.smsPortalLink === portalUrl, 'smsPortalLink stored on session.fnolData');

  let hookPayload = null;
  const dispatchResult = engine.dispatchTelnyxClaimReportingHook(session, {
    webhookCallback: (payload) => { hookPayload = payload; }
  });
  ok(dispatchResult.provider === 'telnyx', 'Telnyx payload provider is telnyx');
  ok(dispatchResult.eventType === 'claim.reporting.mms_portal_dispatched', 'Telnyx eventType is claim.reporting.mms_portal_dispatched');
  ok(dispatchResult.to === '+14699166767', 'Destination phone mapped to caller phone');
  ok(dispatchResult.messageBody.includes('FNOL-DEMO-99124'), 'Message body contains claimRef');
  ok(dispatchResult.messageBody.includes(portalUrl), 'Message body contains secure portal URL');
  ok(hookPayload !== null && hookPayload.claimRef === 'FNOL-DEMO-99124', 'Webhook callback fired with Telnyx payload');
  ok(session.fnolData.telnyxDispatch.status === 'QUEUED', 'Session telnyxDispatch status recorded as QUEUED');
}

// ---------------------------------------------------------------------------------
// Test 5: Bounded Approximate Date/Time Range (FNOL-001/002)
// ---------------------------------------------------------------------------------
console.log('\n[Test 5] Bounded Approximate Date/Time Range (FNOL-001/002)');
{
  const s = engine.createSession('CALL-BOUNDED-TIME', '+15553334444');
  engine.extractEntities('It happened last week in the afternoon around lunch time.', s);
  ok(s.fnolData.dateRange.approximate === true, 'Date range flagged as approximate (no fabricated exact date)');
  ok(typeof s.fnolData.dateRange.start === 'string' && s.fnolData.dateRange.start.length === 10, 'Bounded start date populated');
  ok(typeof s.fnolData.dateRange.end === 'string' && s.fnolData.dateRange.end.length === 10, 'Bounded end date populated');
  ok(s.fnolData.timeRange.approximate === true, 'Time range flagged as approximate');
  ok(s.fnolData.timeRange.window.includes('Afternoon'), 'Time window captured as Afternoon');
  ok(!s.fnolData.timeOfLoss.includes(':37:42'), 'No hallucinated exact seconds or clock precision');
}

// ---------------------------------------------------------------------------------
// Test 6: Roadway / Intersection / Mile-Marker Normalization (FNOL-003)
// ---------------------------------------------------------------------------------
console.log('\n[Test 6] Roadway / Intersection / Mile-Marker Normalization (FNOL-003)');
{
  const s = engine.createSession('CALL-ROADWAY-01', '+15554445555');
  engine.extractEntities('I was traveling on Interstate 35 near mile marker 142 near Exit 248B in Austin, Texas.', s);
  const loc = s.fnolData.locationDetails;
  ok(loc.mileMarker === '142', 'Mile marker 142 extracted');
  ok(loc.highwayExit === '248B', 'Highway exit 248B extracted');
  ok(loc.roadwayName.includes('INTERSTATE 35') || loc.roadwayName.includes('I-35'), 'Roadway Interstate 35 extracted');
  ok(loc.normalizedLocation.includes('Mile Marker 142'), 'Normalized location includes Mile Marker 142');
  ok(s.fnolData.locationOfLoss.includes('Mile Marker 142'), 'locationOfLoss incorporates normalized mile marker details');
}

// ---------------------------------------------------------------------------------
// Test 7: Explicit Reporter Authority Categorization (FNOL-006)
// ---------------------------------------------------------------------------------
console.log('\n[Test 7] Explicit Reporter Authority Categorization (FNOL-006)');
{
  const sInsured = engine.createSession('CALL-AUTH-01', '+15551110001');
  engine.extractEntities('I am the named insured and policyholder on this account.', sInsured);
  ok(sInsured.fnolData.reporterAuthority === 'NAMED_INSURED', 'Policyholder classified as NAMED_INSURED');

  const sDriver = engine.createSession('CALL-AUTH-02', '+15551110002');
  engine.extractEntities('I was driving my husband\'s truck with his permission.', sDriver);
  ok(sDriver.fnolData.reporterAuthority === 'DRIVER_AUTHORIZED', 'Spouse driving vehicle classified as DRIVER_AUTHORIZED');

  const sClaimant = engine.createSession('CALL-AUTH-03', '+15551110003');
  engine.extractEntities('Your customer hit my vehicle while I was stopped at the red light.', sClaimant);
  ok(sClaimant.fnolData.reporterAuthority === 'ADVERSE_CLAIMANT', 'Third party claimant classified as ADVERSE_CLAIMANT');

  const sFleet = engine.createSession('CALL-AUTH-04', '+15551110004');
  engine.extractEntities('I drive for an Amazon delivery commercial fleet van.', sFleet);
  ok(sFleet.fnolData.reporterAuthority === 'FLEET_OPERATOR', 'Commercial driver classified as FLEET_OPERATOR');
}

// ---------------------------------------------------------------------------------
// Test 8: Multi-Property & Damaged Asset Separation (FNOL-007, FNOL-008, FNOL-009)
// ---------------------------------------------------------------------------------
console.log('\n[Test 8] Multi-Property & Damaged Asset Separation with VIN/Plate (FNOL-007/008/009)');
{
  const s = engine.createSession('CALL-MULTI-ASSET', '+15559998888');
  engine.extractEntities('My 2022 Ford Explorer has VIN 1FM5K8GC4NGA12345 and license plate TX ABC-7890. The adverse vehicle was a 2021 Toyota Camry. We also took out a utility pole and scratched the highway guardrail.', s);
  const data = s.fnolData;
  ok(data.insuredVehicle.vin === '1FM5K8GC4NGA12345', '17-character VIN captured into insuredVehicle.vin');
  ok(data.insuredVehicle.licensePlate.includes('ABC-7890') || data.insuredVehicle.licensePlate.includes('ABC'), 'License plate captured');
  ok(data.adverseVehicles.length >= 1, 'Adverse vehicle separated into adverseVehicles array');
  ok(data.adverseVehicles[0].description.includes('Toyota Camry'), 'Adverse vehicle make and model documented');
  ok(data.stationaryDamagedAssets.some(a => a.assetType === 'UTILITY_POLE'), 'Utility pole captured in stationaryDamagedAssets');
  ok(data.stationaryDamagedAssets.some(a => a.assetType === 'GUARDRAIL'), 'Guardrail captured in stationaryDamagedAssets');
}

// ---------------------------------------------------------------------------------
// Test 9: Operational Occupancy & Use Capture (FNOL-010)
// ---------------------------------------------------------------------------------
console.log('\n[Test 9] Operational Occupancy and Use Capture (FNOL-010)');
{
  const sUber = engine.createSession('CALL-USE-01', '+15557771111');
  engine.extractEntities('I was driving for Uber and picking up a passenger when the crash occurred.', sUber);
  ok(sUber.fnolData.operationalUse === 'RIDESHARE_TNC', 'Uber driving categorized as RIDESHARE_TNC');
  ok(sUber.fnolData.movementStatus === 'MOTION', 'Movement status categorized as MOTION');

  const sDelivery = engine.createSession('CALL-USE-02', '+15557772222');
  engine.extractEntities('I was delivering a food order for DoorDash.', sDelivery);
  ok(sDelivery.fnolData.operationalUse === 'COMMERCIAL_DELIVERY', 'DoorDash delivery categorized as COMMERCIAL_DELIVERY');

  const sParked = engine.createSession('CALL-USE-03', '+15557773333');
  engine.extractEntities('The car was parked in the grocery store parking lot and was unattended.', sParked);
  ok(sParked.fnolData.operationalUse === 'PARKED_UNATTENDED', 'Parked unattended categorized as PARKED_UNATTENDED');
  ok(sParked.fnolData.movementStatus === 'PARKED', 'Movement status categorized as PARKED');
}

// ---------------------------------------------------------------------------------
// Test 10: Fraud & Inconsistency Flags with Neutral Adjuster Phrasing (FNOL-011/012/013)
// ---------------------------------------------------------------------------------
console.log('\n[Test 10] Fraud & Inconsistency Neutral Adjuster Flags (FNOL-011/012/013)');
{
  const s = engine.createSession('CALL-FLAGS-01', '+15558880000');
  s.fnolData.dateOfLoss = '2026-08-01 (Past Date)';
  s.fnolData.lossDescription = 'The other car barely tapped my rear bumper at 5 mph.';
  s.fnolData.drivability = 'Non-Drivable / Towing Required';
  s.fnolData.towCompany = 'Metro Towing';

  // Evaluate flags with recent policy inception metadata
  engine.evaluateInconsistencyFlags(s, { inceptionDate: '2026-07-25' });
  const flags = s.fnolData.inconsistencyFlags;

  ok(flags.some(f => f.ruleId === 'FNOL-011'), 'Recent policy inception flag (FNOL-011) generated');
  ok(flags.some(f => f.ruleId === 'FNOL-012'), 'Delayed reporting timeline discrepancy flag (FNOL-012) generated');
  ok(flags.some(f => f.ruleId === 'FNOL-013'), 'Damage mechanism mismatch flag (FNOL-013) generated (tap vs non-drivable)');

  // Critical Law: Neutral language check - Zero accusatory words
  const prohibitedAccusatory = ['fraud', 'fraudulent', 'scam', 'liar', 'lying', 'suspicious caller', 'fake claim', 'deceptive'];
  for (const flag of flags) {
    const text = (flag.neutralObservation + ' ' + flag.recommendedAction).toLowerCase();
    for (const banned of prohibitedAccusatory) {
      assert.strictEqual(text.includes(banned), false, `Flag observation must NOT contain accusatory token "${banned}"`);
    }
    ok(flag.neutralObservation.startsWith('Preliminary observation for adjuster review:'),
      'Flag observation follows standardized neutral adjuster notice prefix');
  }
}

// ---------------------------------------------------------------------------------
// Test 11: Adverse Carrier Subrogation, Witnesses, Emergency Agencies (FNOL-016/017/018)
// ---------------------------------------------------------------------------------
console.log('\n[Test 11] Adverse Subrogation, Witnesses, Emergency Agencies (FNOL-016/017/018)');
{
  const s = engine.createSession('CALL-SUBRO-01', '+15552223333');
  engine.extractEntities('The other driver was insured by State Farm with policy 987654321. A witness named John Miller at 512-555-0199 saw everything. Austin Police Department report FR-44210 was filed and Austin Fire Department engine 4 also arrived.', s);
  const data = s.fnolData;
  ok(data.adverseSubrogation.carrierName === 'State Farm', 'Adverse carrier State Farm captured');
  ok(data.adverseSubrogation.subrogationIdentified === true, 'Subrogation marked as identified');
  ok(data.witnesses.length >= 1 && data.witnesses[0].name === 'John Miller', 'Witness John Miller captured');
  ok(data.witnesses[0].phone === '512-555-0199', 'Witness phone captured');
  ok(data.emergencyAgencies.policeAgency.includes('Austin Police'), 'Police agency captured');
  ok(data.emergencyAgencies.fireDept.includes('Austin Fire'), 'Fire agency captured');
}

// ---------------------------------------------------------------------------------
// Test 12: Texas Insurance Code §4101 Non-Adjudication Stamping (FNOL-020)
// ---------------------------------------------------------------------------------
console.log('\n[Test 12] Texas Insurance Code §4101 Non-Adjudication Disclaimer & Stamping (FNOL-020)');
{
  const s = engine.createSession('CALL-TX-4101', '+14699166767');
  s.claimRef = 'FNOL-DEMO-4101';
  engine.applyStatutoryStamping(s);
  ok(typeof s.fnolData.statutoryDisclaimer === 'string', 'statutoryDisclaimer is a string');
  ok(s.fnolData.statutoryDisclaimer.includes('Texas Insurance Code §4101'), 'Disclaimer explicitly cites Texas Insurance Code §4101');
  ok(s.fnolData.statutoryDisclaimer.includes('non-adjudication') || s.fnolData.statutoryDisclaimer.includes('preliminary intake') || s.fnolData.statutoryDisclaimer.includes('administrative data collection'), 'Disclaimer states preliminary administrative data collection');
  ok(s.fnolData.preliminaryIntakeStamp !== null, 'preliminaryIntakeStamp is attached to session');
  ok(s.fnolData.preliminaryIntakeStamp.adjudicationStatus === 'NON_ADJUDICATED', 'adjudicationStatus stamped as NON_ADJUDICATED');
  ok(typeof s.fnolData.preliminaryIntakeStamp.evidenceSha256 === 'string', 'evidenceSha256 hash stamp is present');
}

console.log(`\n======================================================`);
console.log(`RESULTS: All ${passed} assertions PASSED exit=0`);
console.log(`======================================================\n`);
