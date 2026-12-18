// VOICE-DEFECT-GESCLOSE-DR-17 (engine-side enforcement, $0 local test).
// Root cause in claims_intake_engine.js: an explicit caller end ("eso es todo",
// "nada más", "that's all") set `callerEnded`, which short-circuited
// `isIntakeComplete` and went straight to the claim-registered close — the
// facts-of-loss summary was never recited or confirmed (the DEBUG-ES-CLOSE
// shape: "Su reclamo ha sido registrado..." with no summary ask).
'use strict';
const engine = require('../claims_intake_engine');
let passed = 0, failed = 0;
const ok = (c, m) => { if (c) { passed++; console.log('  PASS: ' + m); } else { failed++; console.log('  FAIL: ' + m); } };
const SUMMARY_ASK = /asegurarme de tener todos los detalles correctos|make sure I have all the facts/i;
const CLOSE = /ha sido registrado|has been filed/i;
const say = r => r.speechChunks.map(c => c.text).join(' ');

function midCall(id, lang) {
  const s = engine.createSession(id, '+17549990710');
  s.turnCount = 7; s.hasGreeted = true; s.narrativeHeard = true; s.lossType = 'collision';
  s.fnolData = {
    language: lang, callerName: 'Joshua Grace', policyNumber: 'POL-88392',
    dateOfLoss: '2026-09-15', timeOfLoss: 'afternoon',
    locationOfLoss: 'Main St & Elm St, Dallas, TX', lossDescription: 'Intersection collision',
    lossTypeText: lang === 'es' ? 'colisión' : 'collision', vehicleInfo: '2024 Ford F150',
    drivability: 'Drivable', injuryStatus: false, injuryDetails: 'No injuries'
  };
  s.askedSlots = ['narrative', 'policyNumber', 'location', 'vehicle', 'timeOfLoss', 'lossDetail', 'otherParty', 'injury'];
  s.pendingSlot = 'police';
  return s;
}

for (const [lang, endPhrase, yes] of [['es', 'No hubo policía, eso es todo.', 'Sí, es correcto.'], ['en', "No police. That's all.", 'Yes, that is correct.']]) {
  console.log(`[${lang}] caller explicitly ends before summaryConfirm was asked`);
  const s = midCall('DEBUG-' + lang.toUpperCase() + '-CLOSE-ENGINE', lang);
  const r1 = engine.evaluateTurn(s, endPhrase, { language: lang });
  ok(r1.isFinal === false, 'early end does NOT finalize the call');
  ok(SUMMARY_ASK.test(say(r1)), 'bot recites summary + asks to confirm: ' + say(r1).slice(0, 110));
  ok(!CLOSE.test(say(r1)), 'no claim-registered close before summary confirmation');
  ok(s.pendingSlot === 'summaryConfirm' && s.isComplete === false, 'pendingSlot=summaryConfirm, isComplete=false');
  s.turnCount++;
  const r2 = engine.evaluateTurn(s, yes, { language: lang });
  ok(s.summaryConfirmed === true, 'summaryConfirmed recorded after caller confirms');
  // Caller ends again: now the close is allowed (single summary ask, no loop).
  s.turnCount++;
  const r3 = r2.isFinal ? r2 : engine.evaluateTurn(s, lang === 'es' ? 'Eso es todo, adiós.' : "That's all, goodbye.", { language: lang });
  ok(r3.isFinal === true, 'call closes after summary confirmed + caller ends');
}

console.log('[es] caller ends again right after the summary ask — no interrogation loop');
{
  const s = midCall('DEBUG-ES-CLOSE-LOOP', 'es');
  engine.evaluateTurn(s, 'Eso es todo.', { language: 'es' });
  s.turnCount++;
  const r = engine.evaluateTurn(s, 'Adiós.', { language: 'es' });
  ok(r.isFinal === true, 'second explicit end closes (summary asked exactly once)');
  ok(s.askedSlots.filter(x => x === 'summaryConfirm').length === 1, 'summaryConfirm asked exactly once');
}

console.log('[es] early hangup with mandatory fields blank still takes the SMS pivot (DR-04 gate intact)');
{
  const s = engine.createSession('DEBUG-ES-EARLY', '+17549990710');
  s.turnCount = 3; s.hasGreeted = true; s.fnolData = { language: 'es' };
  const r = engine.evaluateTurn(s, 'Adiós.', { language: 'es' });
  ok(r.isFinal === true && r.triggerSms === true, 'SMS pivot still fires for early hangup');
}

console.log(`\n${passed} passed, ${failed} failed. exit=${failed ? 1 : 0}`);
process.exit(failed ? 1 : 0);
