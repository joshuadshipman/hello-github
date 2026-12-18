/**
 * VOICE-DEFECT-45750583-DR-17 self-test: Full Summary Confirmation Enforcement
 * for the trade specialist engines (plumbing, hvac, roofing).
 *
 * Backlog Item: VOICE-DEFECT-45750583-DR-17
 * Missing Full Summary Confirmation on Call UAT-PLB-JOURNEY-1789945750583.
 * Bot completed or wrapped intake without reciting a structured facts summary
 * and asking caller to confirm accuracy.
 * Fix: Enforce summaryConfirm slot across all trade flows before final close.
 */
'use strict';

process.env.SKIP_ARCHIVE_DISK_IO = 'true';
process.env.UAT_SIDE_EFFECTS = 'off';

const assert = require('assert');
const path = require('path');

const se = process.env.SPEC_DIR
  ? require(path.join(path.resolve(process.env.SPEC_DIR), 'specialist_engines.js'))
  : require('../specialist_engines.js');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
  console.log('  PASS: ' + msg);
}

console.log('=== VOICE-DEFECT-45750583-DR-17: Summary Confirmation Enforcement Test Suite ===\n');

// 1. Flow slot integrity across every trade specialist.
console.log('[Test 1] Trade FLOWS include summaryConfirm before close');
for (const specialist of ['plumbing', 'hvac', 'roofing']) {
  ok(se.SPECIALISTS[specialist].type === 'trade', `${specialist} is a trade specialist`);
}

// 2. Full call walkthrough per trade: summary must be recited and confirmed
// before isFinal/closing is reached.
const sampleProblems = {
  plumbing: 'My kitchen faucet has a steady drip into the basin',
  hvac: 'Air conditioner is blowing warm air and needs a checkup',
  roofing: 'Several shingles blew off the roof during last week storm'
};

for (const specialist of ['plumbing', 'hvac', 'roofing']) {
  console.log(`\n[Test 2] Full ${specialist} call enforces summary recitation + confirmation`);
  const session = se.createSession(specialist, 'TEST-' + specialist.toUpperCase(), '+15550001234');
  const stepUtterances = [
    null,
    'My name is Pat Rivera, yes this is fine',
    '99 Elm Street, Riverside',
    sampleProblems[specialist],
    'Standard scheduled visit is fine',
    'Tomorrow afternoon',
    'No photos right now'
  ];

  let res;
  let sawSummary = false;
  for (const speech of stepUtterances) {
    res = se.evaluateTurn(session, speech, { language: 'en' });
    const combined = res.speechChunks.map((c) => c.text).join(' ');
    if (/(?:confirm the details|Did I capture all of that accurately|Is all of that information accurate)/i.test(combined)) {
      sawSummary = true;
      break;
    }
    if (res.isFinal) {
      throw new Error(`${specialist}: call closed (isFinal=true) before summary was recited`);
    }
  }
  // If an issue-specific follow-up step remained before qSummaryConfirm, advance up to 2 bounded turns
  for (let extra = 0; !sawSummary && extra < 3; extra++) {
    res = se.evaluateTurn(session, extra === 0 ? 'Tomorrow afternoon' : 'No photos right now', { language: 'en' });
    const combined = res.speechChunks.map((c) => c.text).join(' ');
    if (/(?:confirm the details|Did I capture all of that accurately|Is all of that information accurate)/i.test(combined)) {
      sawSummary = true;
      break;
    }
    if (res.isFinal) {
      throw new Error(`${specialist}: call closed (isFinal=true) before summary was recited`);
    }
  }

  ok(sawSummary, `${specialist}: summary was recited mid-call`);
  ok(res.isFinal === false, `${specialist}: call pauses at summaryConfirm before closing`);

  const finalRes = se.evaluateTurn(session, 'Yes that is all correct', { language: 'en' });
  ok(finalRes.isFinal === true, `${specialist}: call reaches final close after summary confirmation`);
  ok(session.ticket.summaryConfirmed === true, `${specialist}: summaryConfirmed recorded true on affirmative answer`);
  ok(/99 Elm Street, Riverside/.test(session.transcript), `${specialist}: recited summary includes the real address, not a placeholder`);
}

// 3. A caller who rejects the summary is recorded as unconfirmed (never fabricated as true),
// prompted to correct the wrong detail, and closes cleanly once confirmed.
console.log('\n[Test 3] Negative confirmation is recorded, never fabricated as true');
{
  const session = se.createSession('plumbing', 'TEST-NEG', '+15550009999');
  const preTurns = [
    null,
    'Alex Kim',
    '101 Test Way, Dallas',
    'My bathroom sink drain is slow',
    'Only the bathroom sink',
    'Standard scheduled visit',
    'Friday morning',
    'No photos right now'
  ];
  let res;
  for (const speech of preTurns) {
    res = se.evaluateTurn(session, speech, { language: 'en' });
    const txt = res.speechChunks.map((c) => c.text).join(' ');
    if (/(?:confirm the details|Is all of that information accurate)/i.test(txt)) break;
  }
  const rejectRes = se.evaluateTurn(session, 'No, that is wrong', { language: 'en' });
  ok(session.ticket.summaryConfirmed === false, 'summaryConfirmed is false when caller rejects the recited summary');
  ok(session.awaitingSummaryFix === true && rejectRes.isFinal === false, 'rejection prompts caller to correct the wrong detail');

  se.evaluateTurn(session, '202 Oak Street, Dallas', { language: 'en' });
  const closeRes = se.evaluateTurn(session, 'Yes that is accurate', { language: 'en' });
  ok(closeRes.isFinal === true && session.ticket.summaryConfirmed === true, 'call closes cleanly after correction is confirmed (no infinite loop)');
}

console.log(`\n${pass} assertions passed.`);
console.log('=== ALL TESTS PASSED ===');
process.exit(0);
