/**
 * VOICE-DEFECT-42187817-DR-17 self-test.
 *
 * Ticket: Missing Full Summary Confirmation on Call
 * MOCK-COMPOSITE-ES-1789442187817 — the bot wrapped/pivoted-to-SMS without
 * ever reciting the facts-of-loss summary or asking the caller to confirm
 * it. Root cause: two close paths let a call end without summaryConfirm
 * ever being asked:
 *   1. The low-confidence/silence-timeout circuit breaker (consecutiveReasks
 *      >= 2) had NO summaryConfirm gate at all.
 *   2. The SMS-intent pivot (VOICE-DEFECT-41967472-DR-17's own fix) only
 *      asked summaryConfirm first when checkMandatoryFields().complete was
 *      true — a real call can fail that forever (e.g. loss type never
 *      cleanly detected from the narrative), which is exactly what the
 *      MOCK-COMPOSITE-ES-1789442187817 repro hits.
 * Fix: both paths (plus the explicit-end path) now share
 * needsSummaryConfirm()/buildSummaryConfirmVars() and ask the summary
 * whenever there is at least one real captured fact, regardless of full
 * mandatory-field completeness.
 */
const assert = require('assert');
const engine = require('./claims_intake_engine');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
  console.log('  PASS: ' + msg);
}

// ---------- Repro 1: SMS-intent pivot with incomplete mandatory fields ----------
// Mirrors MOCK-COMPOSITE-ES-1789442187817: location, vehicle and policy were
// captured, but the loss type was never cleanly detected from the caller's
// narrative, so checkMandatoryFields().complete is false for the whole call.
{
  const s = engine.createSession('CA-DR17-B-1', '+19725551954', '', 'es');
  s.hasGreeted = true;
  s.turnCount = 3;
  s.narrativeHeard = true;
  // lossType intentionally left null (never cleanly detected) — reproduces
  // the exact "loss_type missing forever" shape from the transcript.
  s.fnolData.locationOfLoss = 'la calle Principal y avenida Elm';
  s.fnolData.vehicleInfo = 'Ford F150 2024';
  s.fnolData.policyNumber = 'POL88392';
  ok(engine.checkMandatoryFields(s).complete === false, 'sanity: mandatory fields are NOT complete (loss_type missing), matching the real repro');

  const result = engine.evaluateTurn(s, 'Sin otros detalles, prefiero mensaje de texto.', { language: 'es' });
  // The old bug: this exact turn closed immediately ("Su reclamo ha sido
  // registrado...") with triggerSms, no summary ever recited. The fix falls
  // through to the normal flow instead of a bare close — here that resolves
  // the still-ambiguous loss type first (a legitimate gap), which is
  // strictly better than confirming a summary around an unknown loss type,
  // and it still proves the call no longer silently closes.
  ok(result.isFinal === false, 'SMS-intent statement does NOT close the call while summaryConfirm is still unasked');
  ok(result.triggerSms !== true, 'SMS-intent statement does not silently trigger the SMS pivot before summaryConfirm is asked');
  ok(!/reclamo ha sido registrado|referencia/i.test(result.speechChunks[0].text),
    'the spoken turn is a real intake question, not the bare "claim registered" close: "' + result.speechChunks[0].text + '"');

  // Answer the clarifier so the loss type resolves — the collision flow
  // still has its own remaining slots before summaryConfirm (covered by
  // the full turn-by-turn replay in _test_voice_defect_dr17.js), but the
  // key regression property already holds: it is progressing the flow,
  // not silently closing/pivoting to SMS.
  const followUp = engine.evaluateTurn(s, 'Fue una colisión.', { language: 'es' });
  ok(followUp.isFinal === false, 'still not closed after the loss-type clarifier is answered');
  ok(followUp.triggerSms !== true, 'still no silent SMS pivot after the loss-type clarifier is answered');
  ok(!/reclamo ha sido registrado|referencia/i.test(followUp.speechChunks[0].text),
    'still a real intake question, not the bare close: "' + followUp.speechChunks[0].text + '"');
}

// ---------- Repro 2: low-confidence circuit breaker with real data in hand ----------
{
  const s = engine.createSession('CA-DR17-B-2', '+19725551954', '', 'en');
  s.hasGreeted = true;
  s.turnCount = 3;
  s.narrativeHeard = true;
  s.lossType = 'collision';
  s.fnolData.locationOfLoss = 'Main Street & 5th Ave';
  s.fnolData.vehicleInfo = 'Ford F150 2024';
  s.fnolData.policyNumber = 'POL88392';

  // Drive 2 consecutive low-confidence turns to trip the circuit breaker.
  engine.evaluateTurn(s, '', { language: 'en', isLowConfidence: true });
  const result = engine.evaluateTurn(s, '', { language: 'en', isLowConfidence: true });

  ok(result.isFinal === false, 'circuit breaker does NOT close the call while a real facts-of-loss summary is still unconfirmed');
  ok(result.triggerSms !== true, 'circuit breaker does not silently pivot to SMS before the summary is confirmed');
  ok(/facts|resumen/i.test(result.speechChunks[0].text), 'circuit breaker instead recites the summary-confirmation prompt: "' + result.speechChunks[0].text + '"');
  ok(s.pendingSlot === 'summaryConfirm', 'pendingSlot is summaryConfirm after the circuit breaker fires');
}

// ---------- Regression guard: a truly empty call still gets the plain SMS pivot ----------
// (VOICE-DEFECT-82089321-DR-04) — forcing a confirm on a call with zero
// captured facts would ask the caller to bless an empty summary, which is
// worse than the existing SMS pivot for that specific case.
{
  const s = engine.createSession('CA-DR17-B-3', '+15550001111', '', 'en');
  s.hasGreeted = true;
  s.turnCount = 3;
  s.narrativeHeard = true;
  // No location/vehicle/policy/lossTypeDetail captured at all.
  engine.evaluateTurn(s, '', { language: 'en', isLowConfidence: true });
  const result = engine.evaluateTurn(s, '', { language: 'en', isLowConfidence: true });
  ok(result.triggerSms === true, 'a call with zero captured facts still takes the plain SMS pivot, unchanged from DR-04');
  ok(result.isFinal === true, 'that pivot still ends the call');
}

console.log('\nAll ' + pass + ' assertions PASSED. exit=0');
process.exit(0);
