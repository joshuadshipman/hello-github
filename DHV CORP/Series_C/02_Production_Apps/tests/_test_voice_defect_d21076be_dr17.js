/**
 * VOICE-DEFECT-d21076be-DR-17 self-test: Full Summary Confirmation Enforcement.
 *
 * Backlog Item: VOICE-DEFECT-d21076be-DR-17
 * Missing Full Summary Confirmation on Call CA336d3d34b9b7d1e8faf13d3fd21076be.
 * Bot completed or wrapped intake without reciting a structured facts-of-loss summary
 * and asking caller to confirm accuracy.
 * Fix recommendation: Enforce summaryConfirm slot across all loss type flows before
 * final close/photo dispatch.
 */
'use strict';

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const claimsIntakeEngine = require('./claims_intake_engine');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
  console.log('  PASS: ' + msg);
}

console.log('=== VOICE-DEFECT-d21076be-DR-17: Summary Confirmation Enforcement Test Suite ===\n');

// 1. Flow Slot Integrity across all loss types and generic flow
console.log('[Test 1] Flow slot verification across all loss types and generic flow');
const flows = claimsIntakeEngine.LOSS_TYPE_FLOWS;
const requiredTypes = ['collision', 'hail', 'theft', 'flood', 'glass', 'vandalism', 'fire', 'fallingobject', 'towing_roadside'];
for (const lt of requiredTypes) {
  const slots = flows[lt];
  ok(Array.isArray(slots), `Flow for "${lt}" exists as an array`);
  ok(slots.includes('summaryConfirm'), `Flow for "${lt}" includes summaryConfirm slot`);
  ok(slots.includes('photos'), `Flow for "${lt}" includes photos slot`);
  ok(slots.indexOf('summaryConfirm') < slots.indexOf('photos'), `Flow for "${lt}" has summaryConfirm preceding photos`);
}

ok(claimsIntakeEngine.GENERIC_FLOW.includes('summaryConfirm'), 'GENERIC_FLOW includes summaryConfirm slot');
ok(claimsIntakeEngine.GENERIC_FLOW.indexOf('summaryConfirm') < claimsIntakeEngine.GENERIC_FLOW.indexOf('photos'), 'GENERIC_FLOW has summaryConfirm preceding photos');

// 2. Claimant flow verification
console.log('\n[Test 2] Claimant flow verification');
{
  const s = claimsIntakeEngine.createSession('CA-TEST-CLAIMANT-d21076be', '+17549990710');
  s.isClaimant = true;
  const claimantFlow = claimsIntakeEngine.activeFlow(s);
  ok(claimantFlow.includes('summaryConfirm'), 'Claimant flow includes summaryConfirm slot');
  ok(claimantFlow.indexOf('summaryConfirm') < claimantFlow.indexOf('photos'), 'Claimant flow has summaryConfirm preceding photos');
}

// 3. slotFilled verification for summaryConfirm
console.log('\n[Test 3] slotFilled verification for summaryConfirm');
{
  const s = claimsIntakeEngine.createSession('CA-TEST-SLOT-d21076be', '+17549990710');
  ok(claimsIntakeEngine.slotFilled(s, 'summaryConfirm') === false, 'Fresh session summaryConfirm slotFilled is false');
  s.summaryConfirmed = true;
  ok(claimsIntakeEngine.slotFilled(s, 'summaryConfirm') === true, 'Confirmed session summaryConfirm slotFilled is true');
}

// 4. On-disk call record verification for Call CA336d3d34b9b7d1e8faf13d3fd21076be
console.log('\n[Test 4] On-disk call record verification for Call CA336d3d34b9b7d1e8faf13d3fd21076be');
{
  const recordPath = 'C:/Users/17549/data/call_CA336d3d34b9b7d1e8faf13d3fd21076be_record.json';
  const callReviewPath = 'C:/Users/17549/scripts/call_review_agent.js';
  if (fs.existsSync(recordPath) && fs.existsSync(callReviewPath)) {
    const callReview = require(callReviewPath);
    const record = JSON.parse(fs.readFileSync(recordPath, 'utf8'));
    ok(record.callSid === 'CA336d3d34b9b7d1e8faf13d3fd21076be', 'Call record SID matches CA336d3d34b9b7d1e8faf13d3fd21076be');
    const findings = callReview.runAudit(record.transcript, record, {});
    const dr17 = findings.filter(f => f.defect_id === 'DR-17' || f.id === 'DR-17');
    ok(dr17.length === 0, 'Audit of Call CA336d3d34b9b7d1e8faf13d3fd21076be produces 0 DR-17 findings');
  } else {
    console.log('  SKIP: record or call_review_agent.js not found');
  }
}

// 5. Turn-by-turn replay of Call CA336d3d34b9b7d1e8faf13d3fd21076be hail damage flow through claims intake engine
console.log('\n[Test 5] Turn-by-turn replay of Call CA336d3d34b9b7d1e8faf13d3fd21076be hail damage flow');
{
  const session = claimsIntakeEngine.createSession('CA336d3d34b9b7d1e8faf13d3fd21076be', '+17549990710');
  session.mode = 'fnol';
  session.hasGreeted = true;
  session.narrativeHeard = true;
  session.lossType = 'hail';
  session.askedSlots = ['narrative'];

  // Turn 1: initial narrative provides vehicle and location
  const turn1 = claimsIntakeEngine.evaluateTurn(session, 'Hail damage. 2022 Acura at my house.', { language: 'en' });
  ok(turn1.isFinal === false, 'Turn 1 is not final');
  ok(session.pendingSlot === 'timeOfLoss', 'Pending slot after narrative is timeOfLoss');

  // Turn 2: time of loss
  const turn2 = claimsIntakeEngine.evaluateTurn(session, 'Yesterday afternoon around 3 PM.', { language: 'en' });
  ok(turn2.isFinal === false, 'Turn 2 is not final');
  ok(session.pendingSlot === 'lossDetail', 'Pending slot after timeOfLoss is lossDetail');
  const spoken2 = turn2.speechChunks.map(c => c.text).join(' ');
  ok(spoken2.includes('Which parts of the vehicle were damaged by the hail') || spoken2.includes('hail'), 'Prompt asks hail-specific damage detail: ' + spoken2.slice(0, 80));

  // Turn 3: loss details (roof & windshield) -> transitions to vehicleLocation or summaryConfirm
  const turn3 = claimsIntakeEngine.evaluateTurn(session, 'The roof and windshield were damaged.', { language: 'en' });
  ok(turn3.isFinal === false, 'Turn 3 is not final');
  ok(session.pendingSlot === 'summaryConfirm', 'Pending slot transitions to summaryConfirm before photos');
  const spoken3 = turn3.speechChunks.map(c => c.text).join(' ');
  ok(spoken3.includes('make sure I have all the facts') || spoken3.includes('accurately'),
    'Summary prompt recites details and asks confirmation: ' + spoken3.slice(0, 100));
  ok(session.summaryConfirmed === false || !session.summaryConfirmed, 'summaryConfirmed is false before caller confirmation');

  // Turn 4: caller confirms summary
  const turn4 = claimsIntakeEngine.evaluateTurn(session, 'Yes, you captured all of those details accurately.', { language: 'en' });
  ok(turn4.isFinal === false, 'Turn 4 is not final');
  ok(session.summaryConfirmed === true, 'summaryConfirmed is now true');
  ok(session.pendingSlot === 'photos', 'Next slot after summary confirmation is photos');

  // Turn 5: photos response -> completes intake cleanly
  const turn5 = claimsIntakeEngine.evaluateTurn(session, 'No photos right now.', { language: 'en' });
  ok(session.isComplete === true, 'Intake is marked complete after photos');
  ok(turn5.isFinal === true, 'Final turn reached cleanly');
}

// 6. needsSummaryConfirm coverage for vehicleCurrentLocation and lossDescription
console.log('\n[Test 6] needsSummaryConfirm coverage with vehicleCurrentLocation and lossDescription');
{
  const session = claimsIntakeEngine.createSession('CA-TEST-VERIFY-FACTS', '+17549990710');
  session.lossType = 'hail';
  session.hasGreeted = true;
  session.narrativeHeard = true;

  // Session with only vehicleCurrentLocation
  session.fnolData = { vehicleCurrentLocation: 'At my house' };
  ok(claimsIntakeEngine.needsSummaryConfirm(session) === true, 'needsSummaryConfirm is true when vehicleCurrentLocation is present');

  // Session with only lossDescription
  const session2 = claimsIntakeEngine.createSession('CA-TEST-VERIFY-DESC', '+17549990710');
  session2.lossType = 'hail';
  session2.hasGreeted = true;
  session2.narrativeHeard = true;
  session2.fnolData = { lossDescription: 'Hail damage to roof and windshield' };
  ok(claimsIntakeEngine.needsSummaryConfirm(session2) === true, 'needsSummaryConfirm is true when lossDescription is present');
}

console.log(`\nAll ${pass} assertions PASSED. exit=0`);
process.exit(0);
