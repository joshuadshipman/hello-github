/**
 * PLUMBER-GTM-DID-VERIFY-01 — local simulated inbound call verification.
 * Drives specialist_engines.js exactly as voice_webhook_server.js does for
 * DID +17543342877 (plumbing), once in English and once in Spanish, including
 * a gas-emergency utterance, and asserts the transcript contains: AI
 * disclosure, recording notice, emergency + gas_leak life-safety detection,
 * and immediate evacuation / safety guidance.
 * $0, local, no network, no Twilio call placed.
 */
'use strict';

process.env.SKIP_ARCHIVE_DISK_IO = 'true';
process.env.UAT_SIDE_EFFECTS = 'off';

const fs = require('fs');
const os = require('os');
const path = require('path');

const engine = process.env.SPEC_DIR
  ? require(path.join(path.resolve(process.env.SPEC_DIR), 'specialist_engines.js'))
  : require('../specialist_engines.js');

function runCall(lang, emergencyUtterance) {
  const session = engine.createSession('plumbing', 'CALL-TEST-' + lang + '-' + Date.now(), '+15550001234', { mode: 'specialist' });
  engine.evaluateTurn(session, '', { language: lang }); // greeting
  engine.evaluateTurn(session, lang === 'es' ? 'Maria Garcia' : 'John Smith', { language: lang }); // name -> address
  engine.evaluateTurn(session, lang === 'es' ? '123 Calle Principal, Miami' : '123 Main St, Miami', { language: lang }); // address -> problem
  engine.evaluateTurn(session, emergencyUtterance, { language: lang }); // problem (gas emergency) -> safety evacuation
  engine.evaluateTurn(session, lang === 'es' ? 'sí, hoy' : 'yes, today', { language: lang });
  engine.evaluateTurn(session, lang === 'es' ? 'esta tarde' : 'this afternoon', { language: lang });
  return session;
}

const enSession = runCall('en', 'I smell gas near my water heater and there is a burst pipe flooding the floor');
const esSession = runCall('es', 'Huelo a gas cerca del calentador de agua y hay una tubería rota inundando el piso');

let failed = 0;
function assertTest(name, cond) {
  console.log((cond ? '[PASS] ' : '[FAIL] ') + name);
  if (!cond) failed++;
}

assertTest('EN: AI disclosure present', /\bAI (?:voice agent|plumbing intake assistant|assistant)\b/i.test(enSession.transcript));
assertTest('EN: recording notice present', /recorded for quality/i.test(enSession.transcript));
assertTest('EN: emergency + gas_leak life-safety flagged', enSession.ticket.emergency === true && Boolean(enSession.ticket.lifeSafetyTriage && enSession.ticket.lifeSafetyTriage.hazardId === 'gas_leak'));
assertTest('EN: gas evacuation/safety guidance present', /evacuate the building immediately|leave the property|shut off your water/i.test(enSession.transcript));
assertTest('ES: AI disclosure present', /(?:asistente|agente(?: de voz)?) de inteligencia artificial/i.test(esSession.transcript));
assertTest('ES: recording notice present', /(?:se graba|grabada) para control de calidad/i.test(esSession.transcript));
assertTest('ES: emergency + gas_leak life-safety flagged', esSession.ticket.emergency === true && Boolean(esSession.ticket.lifeSafetyTriage && esSession.ticket.lifeSafetyTriage.hazardId === 'gas_leak'));
assertTest('ES: gas evacuation/safety guidance present', /evac[uú]e el edificio de inmediato|salga de la propiedad|cierre el agua/i.test(esSession.transcript));

const outDir = process.env.PLUMBER_DID_VERIFY_OUT || path.join(os.tmpdir(), 'plumber_did_verify_01');
fs.mkdirSync(outDir, { recursive: true });
const enPath = path.join(outDir, 'PLUMBER_DID_VERIFY_01_transcript_EN.txt');
const esPath = path.join(outDir, 'PLUMBER_DID_VERIFY_01_transcript_ES.txt');
fs.writeFileSync(enPath, 'DID: +17543342877 (plumbing) — simulated inbound call, EN\nCallSid: ' + enSession.callSid + '\n' + enSession.transcript.trim() + '\n');
fs.writeFileSync(esPath, 'DID: +17543342877 (plumbing) — simulated inbound call, ES\nCallSid: ' + esSession.callSid + '\n' + esSession.transcript.trim() + '\n');
console.log('Wrote ' + enPath);
console.log('Wrote ' + esPath);

if (failed > 0) {
  console.error(failed + ' assertion(s) FAILED');
  process.exit(1);
}
console.log('ALL 8 ASSERTIONS PASSED! exit=0');
process.exit(0);
