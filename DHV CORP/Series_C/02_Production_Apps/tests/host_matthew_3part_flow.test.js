/**
 * DHV CORP — Series C Tests
 * Regression test for CHAT-SYNC-9996DDA0-MATTHEW-3PART-FLOW-01 (Host Matthew
 * 3-Part Demo Intro, Open Q&A, Explicit Confirmation & Desktop Fallback +
 * Dual FNOL/AxiRate Closing). Promoted from a one-off scratch script
 * (_tmp_selftest_host_flow.js) into the permanent Series_C/tests/ suite so
 * this behavior is checked on every run, not just by hand.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const mod = require('../02_Production_Apps/voice_webhook_server.js');

function freshSession() {
  return { transcript: '', fnolData: {}, hostPhase: 'role' };
}

// Turn 1: opening must explain the 3-part demo structure up front.
const s = freshSession();
const r1 = mod.evaluateHostTurn(s, null, { language: 'en' });
const openText = r1.speechChunks.map(c => c.text).join(' ');
assert(/three parts/i.test(openText), 'opening must mention three-part structure');
assert(/part one/i.test(openText) && /part two/i.test(openText) && /part three/i.test(openText), 'opening must enumerate all 3 parts');

// Turn 2: caller answers name/company/role -> advances to device phase.
mod.evaluateHostTurn(s, 'Jordan Rivera, VP of Claims at Acme Insurance', { language: 'en' });
assert.strictEqual(s.hostPhase, 'device', 'role answer should advance to device phase');

// Turn 3: caller asks a detailed capability question instead of answering device -> must be
// answered directly (no repetitive loop) and then re-ask the SAME pending question.
const r3 = mod.evaluateHostTurn(s, 'does AxiRate audit our existing adjusters and CSRs?', { language: 'en' });
const faqText = r3.speechChunks.map(c => c.text).join(' ');
assert(/audits one hundred percent/i.test(faqText), 'capability question must get a substantive answer, not a loop');
assert(/mobile phone/i.test(faqText) || /laptop or desktop/i.test(faqText), 'must re-ask the pending device question after answering FAQ');

// Turn 4: caller says "no" to mobile SMS -> must explicitly fall back to asking about a computer.
const r4 = mod.evaluateHostTurn(s, 'no', { language: 'en' });
assert.strictEqual(s.hostPhase, 'device_fallback', 'a "no" to SMS must trigger the desktop fallback phase, never be skipped');
const fallbackText = r4.speechChunks.map(c => c.text).join(' ');
assert(/laptop or desktop computer/i.test(fallbackText), 'fallback must explicitly ask if caller is near a computer');

// Turn 5: caller confirms desktop -> explicit confirmation line, then handoff.
const r5 = mod.evaluateHostTurn(s, 'yes I have a desktop', { language: 'en' });
const confirmText = r5.speechChunks.map(c => c.text).join(' ');
assert(/all set on a computer/i.test(confirmText), 'explicit confirmation of the device branch must be spoken before handoff');
assert(/Connecting you now to Agent Angel/i.test(confirmText), 'must hand off to Agent Angel after confirmation');

// Closing copy: must pitch BOTH Angel live FNOL intake AND AxiRate auditing, plus schedule next meeting.
const serverSrc = fs.readFileSync(path.join(__dirname, '../02_Production_Apps/voice_webhook_server.js'), 'utf8');
assert(/Angel can run live FNOL intake for your claims line today, or AxiRate can start auditing your existing human adjusters and CSRs/i.test(serverSrc), 'closeQuestion must pitch both Angel FNOL intake and AxiRate adjuster/CSR auditing');
assert(/get your next decision-maker on the calendar/i.test(serverSrc), 'closing must schedule the next decision-maker meeting');

console.log('SELF_TEST_PASS: all 3-part intro / FAQ loop-break / explicit confirmation+fallback / dual closing assertions passed');
