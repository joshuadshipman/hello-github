/**
 * VOICE-DEFECT-42187817-DR-17 — cross-loss-type regression.
 *
 * The DoD for this row is "Enforce summaryConfirm slot across ALL loss type
 * flows before final close/photo dispatch." The original self-test
 * (_test_voice_defect_42187817_dr17.js) only exercised the collision flow.
 * This test drives the low-confidence circuit breaker for every entry in
 * LOSS_TYPE_FLOWS (plus the claimant flow) to prove needsSummaryConfirm()
 * gates the close on every one of them, not just collision.
 */
const assert = require('assert');
const engine = require('./claims_intake_engine');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
  console.log('  PASS: ' + msg);
}

const lossTypes = Object.keys(engine.LOSS_TYPE_FLOWS);
assert.ok(lossTypes.length > 0, 'sanity: LOSS_TYPE_FLOWS is non-empty');

for (const lt of lossTypes) {
  const flow = engine.LOSS_TYPE_FLOWS[lt];
  assert.ok(flow.includes('summaryConfirm'), `flow definition for '${lt}' includes summaryConfirm`);

  const s = engine.createSession('CA-DR17-ALLFLOWS-' + lt, '+19725551954', '', 'en');
  s.hasGreeted = true;
  s.turnCount = 3;
  s.narrativeHeard = true;
  s.lossType = lt;
  s.fnolData.locationOfLoss = 'Main Street & 5th Ave';
  s.fnolData.vehicleInfo = 'Ford F150 2024';

  engine.evaluateTurn(s, '', { language: 'en', isLowConfidence: true });
  const result = engine.evaluateTurn(s, '', { language: 'en', isLowConfidence: true });

  ok(result.isFinal === false, `[${lt}] circuit breaker does not close the call before summaryConfirm`);
  ok(result.triggerSms !== true, `[${lt}] circuit breaker does not silently pivot to SMS before summaryConfirm`);
  ok(s.pendingSlot === 'summaryConfirm', `[${lt}] pendingSlot is summaryConfirm after the circuit breaker fires`);
}

console.log('\nAll ' + pass + ' assertions PASSED across ' + lossTypes.length + ' loss-type flows. exit=0');
process.exit(0);
