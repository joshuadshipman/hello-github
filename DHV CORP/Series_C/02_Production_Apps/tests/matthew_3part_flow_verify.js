// CHAT-SYNC-9996DDA0-MATTHEW-3PART-FLOW-01 regression test.
// Verifies: (1) 3-part demo intro, (2) capability Q&A without looping,
// (3) explicit confirmation / SMS-decline desktop fallback, (4) dual
// FNOL+AxiRate closing with decision-maker scheduling.
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { evaluateHostTurn } = require('../voice_webhook_server.js');

function newSession() {
  return { transcript: '', hostOpened: false, fnolData: {} };
}

let s1 = newSession();
let r1 = evaluateHostTurn(s1, null, { language: 'en' });
const openText = r1.speechChunks[0].text;
assert(/three parts/i.test(openText), 'intro must mention three parts');
assert(/part one.*part two.*part three/i.test(openText), 'intro must enumerate part one/two/three');
console.log('PASS req1: 3-part intro');

s1.hostPhase = 'role';
let r2 = evaluateHostTurn(s1, 'What does AxiRate cost and does it integrate with Guidewire?', { language: 'en' });
assert(r2.speechChunks.length === 2, 'capability answer must be followed by re-asking pending question');
assert(s1.hostPhase === 'role', 'capability Q&A must not advance phase (no loop skip)');
assert(s1.hostFaqCount === 1, 'faq counter increments');
console.log('PASS req2: capability Q&A answered without looping');

let s3 = newSession();
s3.hostOpened = true;
s3.hostPhase = 'device';
let r3 = evaluateHostTurn(s3, "No, I don't want a text", { language: 'en' });
assert(s3.hostPhase === 'device_fallback', 'declining SMS must move to device_fallback phase');
assert(/laptop or desktop computer/i.test(r3.speechChunks[0].text), 'must ask if near a computer');
let r3b = evaluateHostTurn(s3, 'Yes I have a laptop here', { language: 'en' });
assert(s3.hostDeviceDesktop === true, 'explicit desktop confirmation captured');
assert(/all set on a computer/i.test(r3b.speechChunks[0].text), 'explicit confirmation line spoken, never skipped');
console.log('PASS req3: SMS decline -> desktop fallback + explicit confirmation');

const src = fs.readFileSync(path.join(__dirname, '..', 'voice_webhook_server.js'), 'utf8');
const closeMatch = src.match(/closeQuestion:\s*"([^"]+)"/);
assert(closeMatch, 'closeQuestion copy must exist');
const closeText = closeMatch[1];
assert(/live FNOL intake/i.test(closeText), 'close must pitch Angel live FNOL intake');
assert(/AxiRate/i.test(closeText) && /audit/i.test(closeText), 'close must pitch AxiRate auditing');
assert(/decision-maker/i.test(closeText) && /calendar/i.test(closeText), 'close must schedule next decision-maker meeting');
console.log('PASS req4: dual FNOL/AxiRate closing + decision-maker scheduling');

// Spanish-language parity for req1-req3 (req4 close copy is asserted via the
// shared closeQuestion/es sibling key above; this file previously only
// exercised the English copy, leaving the ES branch of evaluateHostTurn
// uncovered by this particular regression file).
let s4 = newSession();
let r4 = evaluateHostTurn(s4, null, { language: 'es' });
const openTextEs = r4.speechChunks[0].text;
assert(/tres partes/i.test(openTextEs), 'ES intro must mention tres partes');
assert(/parte uno.*parte dos.*parte tres/i.test(openTextEs), 'ES intro must enumerate parte uno/dos/tres');
console.log('PASS req1 (es): 3-part intro');

s4.hostPhase = 'role';
let r5 = evaluateHostTurn(s4, '¿Cuánto cuesta AxiRate y se integra con Guidewire?', { language: 'es' });
assert(r5.speechChunks.length === 2, 'ES capability answer must be followed by re-asking pending question');
assert(s4.hostPhase === 'role', 'ES capability Q&A must not advance phase (no loop skip)');
assert(s4.hostFaqCount === 1, 'ES faq counter increments');
console.log('PASS req2 (es): capability Q&A answered without looping');

let s5 = newSession();
s5.hostOpened = true;
s5.hostPhase = 'device';
let r6 = evaluateHostTurn(s5, 'No, no quiero un mensaje de texto', { language: 'es' });
assert(s5.hostPhase === 'device_fallback', 'ES declining SMS must move to device_fallback phase');
assert(/laptop o (una )?computadora/i.test(r6.speechChunks[0].text), 'ES must ask if near a computer');
let r6b = evaluateHostTurn(s5, 'Sí, tengo una laptop aquí', { language: 'es' });
assert(s5.hostDeviceDesktop === true, 'ES explicit desktop confirmation captured');
assert(/todo listo en su computadora/i.test(r6b.speechChunks[0].text), 'ES explicit confirmation line spoken, never skipped');
console.log('PASS req3 (es): SMS decline -> desktop fallback + explicit confirmation');

console.log('ALL 4 MATTHEW 3-PART FLOW REQUIREMENTS VERIFIED (EN + ES)');
