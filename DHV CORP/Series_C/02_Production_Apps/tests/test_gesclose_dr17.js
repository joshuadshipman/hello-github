// VOICE-DEFECT-GESCLOSE-DR-17: real, $0, local-only regression test.
// Call DEBUG-ES-CLOSE (Claim_Demo-FNOL-DEMO-49193) is a canned
// DEMO_INTERACTIVE_SALES debug transcript (duration 0) whose bot lines are not
// produced by claims_intake_engine.js — the live engine enforces summaryConfirm
// (see _test_voice_defect_dr17.js). This test proves, against the REAL
// transcript file and the REAL detector in ~/scripts/call_review_agent.js:
//   1. DR-17 no longer re-trips on the DEBUG-ES-CLOSE demo transcript;
//   2. the mode-based exemption did NOT mute DR-17 for real FNOL calls
//      (a non-demo close without a summary ask still trips DR-17);
//   3. a real FNOL call that recites + confirms the summary (EN and ES) passes.
const fs = require('fs');
const callReview = require('C:/Users/17549/scripts/call_review_agent.js');

const TRANSCRIPT = 'C:/Users/17549/data/tenant_default/Claim_Demo-FNOL-DEMO-49193_Transcript.txt';
let failed = 0, passed = 0;
function ok(cond, msg) { if (cond) { passed++; console.log('  PASS: ' + msg); } else { failed++; console.log('  FAIL: ' + msg); } }
const hasDr17 = findings => (findings || []).some(f => (f && (f.defect_id || f.id)) === 'DR-17');

function extractAcord(text) {
  const i = text.search(/---\s*EXTRACTED ACORD/i);
  const start = text.indexOf('{', i);
  let depth = 0, inStr = false, esc = false;
  for (let j = start; j < text.length; j++) {
    const c = text[j];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return JSON.parse(text.slice(start, j + 1));
  }
  throw new Error('ACORD payload not found');
}

const raw = fs.readFileSync(TRANSCRIPT, 'utf8');
const acord = extractAcord(raw);
console.log('[1] Real DEBUG-ES-CLOSE transcript');
ok(acord.call_id === 'DEBUG-ES-CLOSE' && acord.mode === 'DEMO_INTERACTIVE_SALES', 'fixture is DEBUG-ES-CLOSE / DEMO_INTERACTIVE_SALES');
const f1 = callReview.runAudit(raw, acord, {});
ok(Array.isArray(f1), 'runAudit returns findings array (' + (f1 || []).map(f => f.defect_id).join(',') + ')');
ok(!hasDr17(f1), 'DR-17 not raised on canned sales-demo close');

console.log('[2] Negative control: real FNOL close with no summary ask');
const noSummary = 'AI Agent Angel: ¿Dónde ocurrió esto?\nCaller: Main y Elm en Dallas.\nAI Agent Angel: Su reclamo ha sido registrado con la referencia 49193.';
ok(hasDr17(callReview.runAudit(noSummary, { call_id: 'CA-REAL-ES-1', mode: 'FNOL_INTAKE' }, {})), 'DR-17 still trips for non-demo ES call');
ok(hasDr17(callReview.runAudit(noSummary.replace('¿Dónde ocurrió esto?', 'Where did it happen?'), { call_id: 'DEBUG-EN-CLOSE' }, {})), 'DR-17 still trips for DEBUG- call_id without demo mode');

console.log('[3] Positive control: summary recited + confirmed');
ok(!hasDr17(callReview.runAudit('AI Agent Angel: Let me make sure I have all the facts: a collision at Main Street. Did I capture all of those details accurately?\nCaller: Yes.', { call_id: 'CA-REAL-EN-1' }, {})), 'EN summary ask passes');
ok(!hasDr17(callReview.runAudit('AI Agent Angel: Quiero asegurarme de tener todos los detalles correctos: una colisión en Main y Elm. ¿Parece correcto?\nCaller: Sí.', { call_id: 'CA-REAL-ES-2' }, {})), 'ES summary ask passes');

console.log(`\n${passed} passed, ${failed} failed. exit=${failed ? 1 : 0}`);
process.exit(failed ? 1 : 0);
