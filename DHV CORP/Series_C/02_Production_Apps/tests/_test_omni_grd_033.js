'use strict';

const assert = require('assert');
const claimsIntakeEngine = require('./claims_intake_engine');
const voiceWebhookServer = require('./voice_webhook_server');

console.log('=== RUNNING OMNI-GRD-033 VERIFICATION TEST SUITE ===');

// 1. Verify claims_intake_engine.calculateAxiScore starts at 0 and calculates dynamically
{
  const emptySession = { fnolData: {} };
  const baseScore = claimsIntakeEngine.calculateAxiScore(emptySession);
  assert.strictEqual(baseScore, 0, 'calculateAxiScore on empty session must return 0, not start at 92');

  const partialSession = {
    callerRole: 'VP_CLAIMS',
    fnolData: {
      callerName: 'Jane Doe',
      policyNumber: 'TX-12345',
      lossDescription: 'Front fender impact at signal',
      vehicleInfo: '2021 Honda Civic'
    }
  };
  const partialScore = claimsIntakeEngine.calculateAxiScore(partialSession);
  assert.strictEqual(partialScore, 15 + 15 + 20 + 15 + 5, 'calculateAxiScore must calculate truthful field weights');
  console.log('PASS 1: claims_intake_engine.calculateAxiScore is truthful and starts at 0');
}

// 2. Verify claims_intake_engine.processWrap purges fabricated literals and tags simulated score
{
  const session = claimsIntakeEngine.createSession('TEST-CALL-001', '+14699166767');
  session.fnolData.callerName = 'Valued Customer';
  // Deliberately leave policyNumber, location, vehicle, policeReport empty

  const wrapResult = claimsIntakeEngine.processWrap(session, 'en', [
    { voice: 'agent', text: 'Closing summary test.' }
  ]);

  const d = session.fnolData;
  assert.strictEqual(d.policyNumber, null, 'Uncaptured policyNumber must be null (never PA-8849201-TX)');
  assert.strictEqual(d.locationOfLoss, null, 'Uncaptured locationOfLoss must be null (never Lamar Blvd)');
  assert.strictEqual(d.vehicleInfo, null, 'Uncaptured vehicleInfo must be null (never 2022 Acura MDX)');
  assert.strictEqual(d.policeReport, null, 'Uncaptured policeReport must be null (never Austin Police Report #402)');
  assert.strictEqual(d.policeReportNumber, null, 'Uncaptured policeReportNumber must be null (never APD-2026-0913-0402)');

  assert.ok(Array.isArray(d.not_captured), 'not_captured must be an array');
  assert.ok(d.not_captured.includes('policyNumber'), 'not_captured must include policyNumber');
  assert.ok(d.not_captured.includes('locationOfLoss'), 'not_captured must include locationOfLoss');
  assert.ok(d.not_captured.includes('vehicleInfo'), 'not_captured must include vehicleInfo');

  assert.strictEqual(d.simulated, true, 'fnolData must flag simulated: true');
  assert.strictEqual(d.quality_score_simulated, true, 'fnolData must flag quality_score_simulated: true');
  assert.strictEqual(d.simulated_quality_score, claimsIntakeEngine.calculateAxiScore(session), 'simulated_quality_score matches calculateAxiScore');
  assert.strictEqual(d.sms_link_sent, false, 'sms_link_sent must be false when no Twilio SMS was dispatched');
  assert.ok(d.completeness < 100, 'completeness must be truthful dynamic percentage, not fixed 100');
  console.log('PASS 2: claims_intake_engine.processWrap purges fabricated literals and tracks not_captured');
}

// 3. Verify voice_webhook_server.calculateDynamicAxiScore starts at 0
{
  const emptySession = { fnolData: {} };
  const baseScore = voiceWebhookServer.calculateDynamicAxiScore(emptySession);
  assert.strictEqual(baseScore, 0, 'calculateDynamicAxiScore must start at 0, not 92');

  const populatedSession = {
    callerRole: 'OPERATIONS_MANAGER',
    fnolData: {
      callerName: 'Alex Mercer',
      policyNumber: 'POL-991204',
      lossDescription: 'Rear ended at red light',
      vehicleInfo: '2023 Tesla Model Y',
      locationOfLoss: 'Plano, TX',
      dateOfLoss: '2026-10-05',
      policeReport: 'Report filed'
    }
  };
  const score = voiceWebhookServer.calculateDynamicAxiScore(populatedSession);
  assert.strictEqual(score, 15 + 15 + 20 + 15 + 15 + 10 + 5 + 5, 'Score correctly aggregates captured criteria');
  console.log('PASS 3: voice_webhook_server.calculateDynamicAxiScore calculates truthful score from 0');
}

// 4. Verify voice_webhook_server.buildACORDPayload purges all hardcoded literals and tracks not_captured
{
  const session = {
    callSid: 'CA-TEST-VERIFY-01',
    claimRef: 'FNOL-TEST-8812',
    startTimestamp: Date.now() - 30000,
    startTime: new Date().toISOString(),
    callerRole: 'VP_CLAIMS',
    inCallSmsDispatched: false,
    outboundSuppressed: false,
    fnolData: {
      callerName: 'Taylor Morgan',
      lossDescription: 'T-bone impact at intersection'
      // All other fields uncaptured
    }
  };

  const payload = voiceWebhookServer.buildACORDPayload(session);

  // Check uncaptured fields resolve to null
  assert.strictEqual(payload.acord_fields.insured.policy, null, 'insured.policy must be null (never POL-EXEC-88392)');
  assert.strictEqual(payload.acord_fields.insured.callback_permission, null, 'insured.callback_permission must be null (never Granted (Yes))');
  assert.strictEqual(payload.acord_fields.loss.location, null, 'loss.location must be null (never Main St & Elm Ave)');
  assert.strictEqual(payload.acord_fields.loss.damage_details, null, 'loss.damage_details must be null (never Front bumper collision & fender impact)');
  assert.strictEqual(payload.acord_fields.vehicles.description, null, 'vehicles.description must be null (never 2024 Fleet Sedan / Executive Vehicle)');
  assert.strictEqual(payload.acord_fields.vehicles.drivability, null, 'vehicles.drivability must be null (never Drivable)');
  assert.strictEqual(payload.acord_fields.police.report_filed, null, 'police.report_filed must be null (never Filed (Yes))');
  assert.strictEqual(payload.acord_fields.police.report_number, null, 'police.report_number must be null (never FR-99120)');
  assert.strictEqual(payload.acord_fields.police.jurisdiction, null, 'police.jurisdiction must be null (never Austin Police Dept)');

  // Check not_captured canonical list
  assert.ok(Array.isArray(payload.not_captured), 'payload.not_captured must be array');
  assert.ok(payload.not_captured.includes('insured.policy'), 'not_captured includes insured.policy');
  assert.ok(payload.not_captured.includes('loss.location'), 'not_captured includes loss.location');
  assert.ok(payload.not_captured.includes('vehicles.description'), 'not_captured includes vehicles.description');
  assert.ok(payload.not_captured.includes('police.report_number'), 'not_captured includes police.report_number');

  // Check SMS sent flag is strictly false because inCallSmsDispatched was false
  assert.strictEqual(payload.acord_fields.photos.sms_link_sent, false, 'sms_link_sent must be false when not dispatched');
  assert.strictEqual(payload.acord_fields.photos.photo_url, null, 'photo_url must be null when SMS not dispatched');

  // Check simulated markers
  assert.strictEqual(payload.simulated, true, 'payload.simulated must be true');
  assert.strictEqual(payload.simulated_axiscore, payload.axiscore, 'simulated_axiscore must equal axiscore');
  assert.strictEqual(payload.quality_score_simulated, true, 'quality_score_simulated must be true');

  // Check dynamic completeness
  assert.ok(payload.completeness < 100, 'completeness must not be hardcoded 100');
  console.log('PASS 4: voice_webhook_server.buildACORDPayload purges all hardcoded literals and tags simulated quality score');
}

// 5. Verify SMS sent flag is true ONLY when dispatched and not suppressed
{
  const sessionDispatched = {
    callSid: 'CA-TEST-VERIFY-02',
    claimRef: 'FNOL-TEST-8813',
    inCallSmsDispatched: true,
    outboundSuppressed: false,
    fnolData: { callerName: 'Sam' }
  };
  const payloadDispatched = voiceWebhookServer.buildACORDPayload(sessionDispatched);
  assert.strictEqual(payloadDispatched.acord_fields.photos.sms_link_sent, true, 'sms_link_sent is true when actually dispatched');
  assert.ok(typeof payloadDispatched.acord_fields.photos.photo_url === 'string', 'photo_url provided when SMS dispatched');

  const sessionSuppressed = {
    callSid: 'CA-TEST-VERIFY-03',
    claimRef: 'FNOL-TEST-8814',
    inCallSmsDispatched: true,
    outboundSuppressed: true,
    fnolData: { callerName: 'Sam' }
  };
  const payloadSuppressed = voiceWebhookServer.buildACORDPayload(sessionSuppressed);
  assert.strictEqual(payloadSuppressed.acord_fields.photos.sms_link_sent, false, 'sms_link_sent is false when outbound is suppressed');
  console.log('PASS 5: sms_link_sent flag accurately reflects Twilio outbound dispatch status');
}

// 6. Verify evaluateTurn final wrap-up sets not_captured, dynamic completeness, and simulated tags
{
  const session = claimsIntakeEngine.createSession('TEST-E2E-ALL-FILLED', '+14699166767');
  session.lossType = 'collision';
  claimsIntakeEngine.LOSS_TYPE_FLOWS.collision.forEach(slot => {
    session.askedSlots = session.askedSlots || [];
    session.askedSlots.push(slot);
  });
  session.fnolData.vehicleInfo = '2020 Honda Civic';
  session.fnolData.lossFacts.speed = '35 mph';
  session.fnolData.lossFacts.impactPoint = 'Front Bumper';
  session.fnolData.lossFacts.trafficSignal = 'Green';
  session.fnolData.otherPartyInfo = 'None';
  session.fnolData.otherPlate = 'N/A';
  session.fnolData.drivability = 'Drivable';
  session.fnolData.locationOfLoss = 'Dallas, TX';
  session.fnolData.photos = [];
  session.summaryConfirmed = true;
  session.pendingSlot = 'summaryConfirm';

  const res = claimsIntakeEngine.evaluateTurn(session, 'Yes everything is correct');
  assert.strictEqual(res.isFinal, true, 'evaluateTurn returns isFinal true at end of intake');
  assert.strictEqual(session.fnolData.policyNumber, null, 'Uncaptured policyNumber is null in evaluateTurn wrap');
  assert.ok(Array.isArray(session.fnolData.not_captured), 'not_captured is array in evaluateTurn wrap');
  assert.ok(session.fnolData.not_captured.includes('policyNumber'), 'not_captured includes policyNumber');
  assert.strictEqual(session.fnolData.simulated, true, 'simulated is true in evaluateTurn wrap');
  assert.ok(session.fnolData.completeness < 100, 'completeness is dynamic in evaluateTurn wrap');
  assert.strictEqual(typeof session.fnolData.simulated_quality_score, 'number', 'simulated_quality_score is number');
  console.log('PASS 6: claims_intake_engine.evaluateTurn wrap-up triggers truthful data resolution');
}

console.log('=== ALL 6 OMNI-GRD-033 TEST SUITES PASSED CLEANLY ===');
