#!/usr/bin/env node
// Regression probe for the parking-lot-backing-collision lossType gap documented
// in VERIFICATION.md. Drives the real claims_intake_engine.js (no mocks, same
// createSession/evaluateTurn loop as verify_parsing_gate.js) through the exact
// narrative that currently fails lossType extraction, and asserts the gap is
// still present in its exact known shape. Exits non-zero the day this starts
// extracting cleanly, so the action item (promote into CALL_SET_02.json) isn't
// silently forgotten.
'use strict';

const engine = require('../claims_intake_engine.js');

const call = {
  callId: 'HOLD2-15-PARKINGLOT-ATFAULT',
  narrative:
    "My name is Kevin Alvarez, under policy WA-552198. I drive a 2020 Kia Sorento. " +
    "I was backing out of a spot at the grocery store parking lot on Rainier Avenue " +
    "in Seattle, WA and I clipped another car that was parked behind me.",
  answers: {
    otherParty:
      "It was my fault, I backed into it. I left a note with my name and insurance " +
      "info on their windshield since no one was around.",
    injury: 'No, nobody was in either car, no injuries.',
    police: 'No, nobody called the police.',
    lossDetail: "Yes, I backed into the other car's front bumper.",
  },
};

function runFnolCall(c) {
  const session = engine.createSession(c.callId, '+15125550002', '', 'en');
  let result = engine.evaluateTurn(session, null);
  let nextInput = c.narrative;
  let turns = 0;
  while (!result.isFinal && turns < 25) {
    result = engine.evaluateTurn(session, nextInput);
    turns++;
    if (result.isFinal) break;
    const slot = session.pendingSlot;
    nextInput = (c.answers && c.answers[slot]) || "Yes, that's correct.";
  }
  return session;
}

let session;
let threw = null;
try {
  session = runFnolCall(call);
} catch (e) {
  threw = e;
}

console.log('=== known-gap probe: HOLD2-15-PARKINGLOT-ATFAULT lossType extraction ===');

if (threw) {
  console.log(`threw: ${threw.message}`);
  console.log('PROBE INCONCLUSIVE: engine threw before producing a lossType result.');
  process.exit(1);
}

const lossType = session.lossType;
const flagged = session.flaggedSlots || [];

console.log(`lossType extracted: ${JSON.stringify(lossType)} (expected gold: "collision")`);
console.log(`flaggedSlots: ${JSON.stringify(flagged)}`);

const gapStillPresent = lossType == null && flagged.includes('losstype');

if (gapStillPresent) {
  console.log(
    'KNOWN GAP CONFIRMED (matches VERIFICATION.md): engine does not classify this ' +
      'backing-collision narrative as lossType=collision and self-flags the losstype slot.'
  );
  process.exit(0);
}

console.log(
  'GAP NO LONGER REPRODUCES in its documented shape. Action item: re-run ' +
    'HOLD2-15-PARKINGLOT-ATFAULT against CALL_SET_02.json\'s gate and, if it is a ' +
    'true clean pass, promote it from this probe into CALL_SET_02.json.'
);
process.exit(2);
